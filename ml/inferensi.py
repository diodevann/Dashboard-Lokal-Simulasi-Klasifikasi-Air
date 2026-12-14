#!/usr/bin/env python3
"""
inferensi.py - menjalankan model Deteksi Sumbatan secara langsung (real time) dan mengirim hasilnya
ke Firebase Realtime Database (untuk dashboard) serta ke MQTT (untuk ESP32 / dashboard lain).

Alur:
  ESP32 --MQTT telemetry--> inferensi.py --(jendela 10 s, fitur, model)--> Firebase + MQTT prediksi

Penanganan gangguan (syarat UAS):
  * data MQTT tidak datang > 5 s   -> status "data_kedaluwarsa", prediksi dikosongkan (tidak memakai prediksi lama)
  * sensor level tidak valid        -> status "sensor_tidak_valid", prediksi dikosongkan
  * ESP32 tidak sedang AUTO         -> status "sistem_tidak_aktif" (model hanya dilatih saat pompa berjalan)
  * Firebase putus                  -> program tetap jalan, menulis ulang otomatis saat tersambung lagi
  * Interlock keselamatan (luap) tetap di ESP32, TIDAK bergantung pada program ini.

Rekaman lokal: setiap telemetri (1 baris per detik) disimpan ke rekaman_langsung/inferensi_<tanggal_jam>.csv
berisi sensor, setelan pompa & pintu dari ESP32, prediksi + peluang, alarm, dan label_dari_setelan
(kondisi sebenarnya menurut setelan alat) sehingga akurasi uji langsung bisa dihitung. Matikan dengan --tanpa-csv.

Install:   pip install -r ml/requirements.txt
Jalankan (dari folder utama repository):
  python ml/inferensi.py --device 8B7B8AC8 --db-url https://NAMA-PROYEK-default-rtdb.asia-southeast1.firebasedatabase.app --kredensial kredensial_firebase.json
Uji tanpa Firebase & tanpa alat (memutar ulang data sesi 08):
  python ml/inferensi.py --tanpa-firebase --putar-ulang data/raw/sesi_08.csv --kecepatan 20
"""
import argparse, collections, csv, json, os, random, sys, threading, time
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import joblib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from latih_model import hitung_fitur          # fitur dihitung dengan fungsi yang SAMA seperti saat melatih

BROKER, PORT = "broker.emqx.io", 1883
DATA_BASI_S = 5
LEVEL_VALID_CM = (0.0, 12.0)
STATUS_TAHAN = 3          # perubahan status dicatat di log bila bertahan >= 3 pembaruan (hindari log berkedip)


def sekarang_iso():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def _angka(v):
    try:
        return None if v is None or v == "" else float(str(v).replace(",", "."))
    except ValueError:
        return None


def samakan(d):
    """Samakan nama/satuan telemetri (firmware lama mengirim mm)."""
    for pos in ("hulu", "hilir"):
        cm, mm = f"level_{pos}_cm", f"level_{pos}_mm"
        if d.get(cm) is None and d.get(mm) is not None:
            v = _angka(d[mm]); d[cm] = None if v is None else v / 10
        d[cm] = _angka(d.get(cm))
    for k in ("flow_in_lpm", "flow_out_lpm"):
        d[k] = _angka(d.get(k))
    return d


def valid(d):
    lv = [d.get("level_hulu_cm"), d.get("level_hilir_cm")]
    return all(v is not None and LEVEL_VALID_CM[0] <= v <= LEVEL_VALID_CM[1] for v in lv) \
        and d.get("flow_in_lpm") is not None and d.get("flow_out_lpm") is not None


# ============================ TUJUAN PENULISAN ============================
class TujuanLokal:
    """Pengganti Firebase untuk uji: menulis ke file JSON di ml/hasil_inferensi/."""
    def __init__(self, device):
        self.folder = os.path.join("ml", "hasil_inferensi"); os.makedirs(self.folder, exist_ok=True)
        self.dev = device
        self.f_riwayat = open(os.path.join(self.folder, "riwayat.jsonl"), "a", encoding="utf-8")
        self.f_kejadian = open(os.path.join(self.folder, "kejadian.jsonl"), "a", encoding="utf-8")

    def terkini(self, data):
        with open(os.path.join(self.folder, "terkini.json"), "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2, ensure_ascii=False)

    def riwayat(self, data):
        self.f_riwayat.write(json.dumps(data, ensure_ascii=False) + "\n"); self.f_riwayat.flush()

    def kejadian(self, data):
        self.f_kejadian.write(json.dumps(data, ensure_ascii=False) + "\n"); self.f_kejadian.flush()


class TujuanFirebase:
    """Firebase Realtime Database. Struktur:
       /sumbatan/<device>/terkini            -> keadaan terbaru (ditimpa tiap detik)
       /sumbatan/<device>/riwayat/<auto-id>  -> cuplikan tiap --riwayat-detik detik (untuk grafik)
       /sumbatan/<device>/kejadian/<auto-id> -> perubahan kondisi, alarm, gangguan (untuk log)"""
    def __init__(self, device, db_url, kredensial):
        import firebase_admin
        from firebase_admin import credentials, db
        if not os.path.exists(kredensial):
            sys.exit(f"File kredensial Firebase tidak ditemukan: {kredensial}\n"
                     "Unduh dari Firebase Console > Project settings > Service accounts > Generate new private key.")
        firebase_admin.initialize_app(credentials.Certificate(kredensial), {"databaseURL": db_url})
        self.ref = db.reference(f"sumbatan/{device}")
        self.antre = collections.deque(maxlen=2000)       # disimpan sementara bila Firebase putus
        threading.Thread(target=self._pekerja, daemon=True).start()

    def _pekerja(self):
        while True:
            if not self.antre:
                time.sleep(0.2); continue
            jenis, data = self.antre[0]
            try:
                if jenis == "terkini":
                    self.ref.child("terkini").set(data)
                else:
                    self.ref.child(jenis).push(data)
                self.antre.popleft()
            except Exception as e:                       # jaringan putus: coba lagi nanti
                print(f"\n  [FIREBASE] gagal menulis ({e.__class__.__name__}), coba lagi 3 s ...")
                time.sleep(3)

    def terkini(self, data):
        # hanya simpan keadaan terkini paling baru di antrean (tidak perlu mengirim yang lama)
        self.antre = collections.deque([x for x in self.antre if x[0] != "terkini"], maxlen=2000)
        self.antre.append(("terkini", data))

    def riwayat(self, data):
        self.antre.append(("riwayat", data))

    def kejadian(self, data):
        self.antre.append(("kejadian", data))


# ============================ REKAMAN CSV LOKAL ============================
KOLOM_CSV = ["waktu", "status", "mode", "kondisi_firmware", "pompa_pct", "pintu_pct",
             "level_hulu_cm", "level_hilir_cm", "flow_in_lpm", "flow_out_lpm",
             "kelas", "keyakinan", "p_aliran_tinggi", "p_normal", "p_tersumbat", "alarm_sumbatan",
             "label_dari_setelan"]


def label_dari_setelan(pompa, pintu):
    """Kondisi sebenarnya menurut setelan alat (dipakai untuk menghitung akurasi uji langsung).
    Pintu <= 10 % = tersumbat; pintu 11-89 % = sumbatan_sebagian (tidak dinilai);
    pintu terbuka + pompa >= 43 % = aliran_tinggi; selain itu normal.
    (ESP32 mengirim pompa sebagai duty*100/255 dibulatkan ke bawah: setelan 45 % terbaca 44 %, 40 % tetap 40 %.)"""
    if pompa is None or pintu is None:
        return ""
    if pintu <= 10:
        return "tersumbat"
    if pintu < 90:
        return "sumbatan_sebagian"
    return "aliran_tinggi" if pompa >= 43 else "normal"


class RekamanCSV:
    def __init__(self, folder):
        os.makedirs(folder, exist_ok=True)
        self.path = os.path.join(folder, f"inferensi_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv")
        self.f = open(self.path, "w", newline="", encoding="utf-8")
        self.w = csv.DictWriter(self.f, fieldnames=KOLOM_CSV)
        self.w.writeheader(); self.f.flush()

    def tulis(self, h):
        s, pr, pk = h.get("sensor") or {}, h.get("prediksi") or {}, h.get("perangkat") or {}
        prob = pr.get("probabilitas") or {}
        self.w.writerow(dict(
            waktu=h.get("waktu_data_terakhir") or h.get("waktu_prediksi"), status=h.get("status"),
            mode=pk.get("mode"), kondisi_firmware=pk.get("kondisi_firmware"),
            pompa_pct=pk.get("pompa_pct"), pintu_pct=pk.get("pintu_pct"),
            level_hulu_cm=s.get("level_hulu_cm"), level_hilir_cm=s.get("level_hilir_cm"),
            flow_in_lpm=s.get("flow_in_lpm"), flow_out_lpm=s.get("flow_out_lpm"),
            kelas=pr.get("kelas"), keyakinan=pr.get("keyakinan"),
            p_aliran_tinggi=prob.get("aliran_tinggi"), p_normal=prob.get("normal"), p_tersumbat=prob.get("tersumbat"),
            alarm_sumbatan=int(bool(h.get("alarm_sumbatan"))),
            label_dari_setelan=label_dari_setelan(pk.get("pompa_pct"), pk.get("pintu_pct"))))
        self.f.flush()                     # langsung tersimpan ke disk, aman bila program ditutup paksa


# ============================ MESIN INFERENSI ============================
class Mesin:
    def __init__(self, paket, tujuan, mqtt_pub, a):
        self.model, self.fitur = paket["model"], paket["fitur"]
        self.kelas = list(self.model.classes_)
        self.N = paket.get("panjang_jendela", 10)
        self.alarm_detik = a.alarm_detik
        self.info_model = dict(nama=paket.get("nama_model"), skema=paket.get("skema"),
                               dibuat=paket.get("dibuat"), sesi_latih=paket.get("sesi_latih"))
        self.tujuan, self.mqtt_pub, self.a = tujuan, mqtt_pub, a
        self.buf = collections.deque(maxlen=self.N)
        self.kunci = threading.Lock()
        self.t_terakhir = 0.0
        self.d_terakhir = None
        self.beruntun = 0
        self.alarm = False
        self.status_lalu, self.kelas_lalu = None, None
        self.calon_status, self.n_calon = None, 0     # status baru dicatat setelah bertahan STATUS_TAHAN kali
        self.t_riwayat = 0.0
        self.rekaman = None

    # ---------- dipanggil untuk setiap telemetri ----------
    def masuk(self, d, waktu=None):
        d = samakan(dict(d))
        with self.kunci:
            self.t_terakhir = waktu or time.time()
            self.d_terakhir = d
            ok = valid(d) and d.get("mode") == "AUTO"
            self.buf.append(dict(t=self.t_terakhir, ok=ok, level_hulu_cm=d.get("level_hulu_cm"),
                                 level_hilir_cm=d.get("level_hilir_cm"), flow_in_lpm=d.get("flow_in_lpm"),
                                 flow_out_lpm=d.get("flow_out_lpm")))
            hasil = self._nilai(d)
        self._kirim(hasil)

    def _nilai(self, d):
        prediksi = None
        if d.get("mode") != "AUTO":
            status = "sistem_tidak_aktif"; self.beruntun = 0
        elif not valid(d):
            status = "sensor_tidak_valid"; self.beruntun = 0
        elif len(self.buf) < self.N or not all(b["ok"] for b in self.buf) \
                or self.buf[-1]["t"] - self.buf[0]["t"] > (self.N + 3) * self.a.skala_waktu:
            status = "mengumpulkan_data"
        else:
            w = pd.DataFrame(list(self.buf))
            X = pd.DataFrame([hitung_fitur(w)])[self.fitur]
            prob = self.model.predict_proba(X)[0]
            kelas = str(self.model.predict(X)[0])          # predict() = aturan keputusan model (dua tahap: tahap 1 dulu)
            self.beruntun = self.beruntun + 1 if kelas == "tersumbat" else 0
            prediksi = dict(kelas=kelas, keyakinan=round(float(prob.max()), 3),
                            probabilitas={k: round(float(p), 3) for k, p in zip(self.kelas, prob)})
            status = "ok"
        alarm_baru = self.beruntun >= self.alarm_detik
        return self._paket(d, status, prediksi, alarm_baru)

    def _paket(self, d, status, prediksi, alarm_baru):
        umur = time.time() - self.t_terakhir if self.t_terakhir else None
        return dict(
            waktu_prediksi=sekarang_iso(),
            waktu_data_terakhir=datetime.fromtimestamp(self.t_terakhir).astimezone().isoformat(timespec="seconds")
            if self.t_terakhir else None,
            umur_data_s=None if umur is None else round(umur, 1),
            status=status,
            sensor=None if d is None else dict(level_hulu_cm=d.get("level_hulu_cm"), level_hilir_cm=d.get("level_hilir_cm"),
                                               flow_in_lpm=d.get("flow_in_lpm"), flow_out_lpm=d.get("flow_out_lpm")),
            perangkat=None if d is None else dict(mode=d.get("mode"), kondisi_firmware=d.get("kondisi"),
                                                  pompa_pct=_angka(d.get("pump_pct")), pintu_pct=_angka(d.get("gate_pct")),
                                                  wifi_rssi=_angka(d.get("wifi_rssi")), uptime_s=_angka(d.get("uptime_s"))),
            prediksi=prediksi,
            alarm_sumbatan=bool(alarm_baru) if status == "ok" else False,
            detik_beruntun_tersumbat=self.beruntun,
            model=self.info_model,
        )

    # ---------- watchdog: data berhenti datang ----------
    def jaga(self):
        while True:
            time.sleep(1)
            with self.kunci:
                basi = self.t_terakhir and (time.time() - self.t_terakhir) > DATA_BASI_S * self.a.skala_waktu
                if not basi:
                    continue
                self.beruntun = 0; self.buf.clear()
                hasil = self._paket(self.d_terakhir, "data_kedaluwarsa", None, False)
            self._kirim(hasil)

    # ---------- tulis ke Firebase / MQTT + catat kejadian ----------
    def _kirim(self, h):
        self.tujuan.terkini(h)
        if self.rekaman:
            try:
                self.rekaman.tulis(h)
            except Exception as e:
                print(f"\n  [CSV] gagal menulis: {e}")
        if self.mqtt_pub:
            self.mqtt_pub(json.dumps(dict(status=h["status"], kelas=(h["prediksi"] or {}).get("kelas"),
                                          keyakinan=(h["prediksi"] or {}).get("keyakinan"),
                                          alarm_sumbatan=h["alarm_sumbatan"], waktu=h["waktu_prediksi"])))
        now = time.time()
        if now - self.t_riwayat >= self.a.riwayat_detik * self.a.skala_waktu and h["status"] != "data_kedaluwarsa":
            self.t_riwayat = now
            self.tujuan.riwayat(dict(waktu=h["waktu_prediksi"], status=h["status"], **(h["sensor"] or {}),
                                     kelas=(h["prediksi"] or {}).get("kelas"), alarm_sumbatan=h["alarm_sumbatan"]))
        kelas = (h["prediksi"] or {}).get("kelas")
        catat = []
        if h["status"] == self.calon_status:
            self.n_calon += 1
        else:
            self.calon_status, self.n_calon = h["status"], 1
        segera = h["status"] == "data_kedaluwarsa"            # gangguan komunikasi dicatat langsung
        if h["status"] != self.status_lalu and (self.n_calon >= STATUS_TAHAN or segera):
            catat.append(("status", f"status {self.status_lalu} -> {h['status']}"))
            self.status_lalu = h["status"]
        if kelas and kelas != self.kelas_lalu:
            catat.append(("kondisi", f"prediksi berubah: {self.kelas_lalu} -> {kelas}"))
        if h["alarm_sumbatan"] != self.alarm:
            catat.append(("alarm", "ALARM SUMBATAN MENYALA" if h["alarm_sumbatan"] else "alarm sumbatan padam"))
            self.alarm = h["alarm_sumbatan"]
        for jenis, pesan in catat:
            self.tujuan.kejadian(dict(waktu=h["waktu_prediksi"], jenis=jenis, pesan=pesan, status=h["status"],
                                      kelas=kelas, sensor=h["sensor"]))
            print(f"\n  [KEJADIAN] {pesan}")
        if kelas:
            self.kelas_lalu = kelas
        s = h["sensor"] or {}
        f = lambda v, n=1: "  -  " if v is None else f"{v:5.{n}f}"
        print(f"\r  {h['status']:<18} | {str(kelas or '-'):<13} "
              f"{'ALARM' if h['alarm_sumbatan'] else '     '} | hulu {f(s.get('level_hulu_cm'))} hilir "
              f"{f(s.get('level_hilir_cm'))} cm | Qin {f(s.get('flow_in_lpm'), 2)} Qout {f(s.get('flow_out_lpm'), 2)}   ",
              end="", flush=True)


# ============================ SUMBER DATA ============================
def jalankan_mqtt(mesin, device):
    import paho.mqtt.client as mqtt
    topik_in = f"iotxml/sumbatan/{device}/telemetry"
    topik_out = f"iotxml/sumbatan/{device}/prediksi"
    cid = f"inferensi_{random.randint(0, 0xFFFFFF):06X}"
    try:
        c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=cid)
    except AttributeError:
        c = mqtt.Client(client_id=cid)

    def on_connect(client, userdata, *args):
        print(f"[MQTT] tersambung, subscribe {topik_in}, publish prediksi ke {topik_out}")
        client.subscribe(topik_in)

    def on_message(client, userdata, msg):
        try:
            mesin.masuk(json.loads(msg.payload.decode()))
        except Exception as e:
            print(f"\n  [MQTT] pesan dilewati: {e}")

    c.on_connect, c.on_message = on_connect, on_message
    c.reconnect_delay_set(1, 10)
    c.connect_async(BROKER, PORT, keepalive=30)
    mesin.mqtt_pub = lambda s: c.publish(topik_out, s)
    c.loop_forever()


def putar_ulang(mesin, path, kecepatan):
    """Uji tanpa alat: baris CSV rekaman dikirim satu per satu seolah-olah telemetri MQTT."""
    rows = list(csv.DictReader(open(path, encoding="utf-8")))
    rows = [r for r in rows if r.get("timestamp", "")[:2] == "20"]
    print(f"[PUTAR ULANG] {len(rows)} baris dari {path}, kecepatan x{kecepatan}")
    for r in rows:
        d = dict(r); d["kondisi"] = r.get("kondisi_fw")
        mesin.masuk(d)
        time.sleep(1.0 / kecepatan)
    print("\n[PUTAR ULANG] selesai; menunggu 3 detik agar penanda data kedaluwarsa teruji ...")
    time.sleep(DATA_BASI_S / kecepatan + 3)


def main():
    ap = argparse.ArgumentParser(description="Inferensi real time Deteksi Sumbatan -> Firebase & MQTT")
    ap.add_argument("--model", default="ml/hasil/skema_B/model_sumbatan.joblib")
    ap.add_argument("--device", default="8B7B8AC8", help="ID perangkat di topik MQTT")
    ap.add_argument("--db-url", default=os.environ.get("FIREBASE_DB_URL"), help="URL Realtime Database")
    ap.add_argument("--kredensial", default=os.environ.get("FIREBASE_KREDENSIAL", "kredensial_firebase.json"))
    ap.add_argument("--tanpa-firebase", action="store_true", help="tulis ke ml/hasil_inferensi/ (uji)")
    ap.add_argument("--putar-ulang", help="CSV rekaman untuk uji tanpa alat")
    ap.add_argument("--kecepatan", type=float, default=1.0, help="kecepatan putar ulang (x)")
    ap.add_argument("--alarm-detik", type=int, default=5, help="alarm bila 'tersumbat' sekian detik berturut-turut")
    ap.add_argument("--riwayat-detik", type=int, default=5, help="jarak cuplikan riwayat (detik)")
    ap.add_argument("--folder-csv", default="rekaman_langsung", help="folder rekaman CSV lokal")
    ap.add_argument("--tanpa-csv", action="store_true", help="jangan simpan rekaman CSV lokal")
    a = ap.parse_args()
    a.skala_waktu = 1.0 / a.kecepatan if a.putar_ulang else 1.0

    paket = joblib.load(a.model)
    print(f"[MODEL] {paket.get('nama_model')} (skema {paket.get('skema')}), fitur {len(paket['fitur'])}, "
          f"jendela {paket.get('panjang_jendela')} s, kelas {list(paket['model'].classes_)}")
    if a.tanpa_firebase:
        tujuan = TujuanLokal(a.device); print("[TUJUAN] lokal: ml/hasil_inferensi/")
    else:
        if not a.db_url:
            sys.exit("Isi --db-url (URL Realtime Database) atau pakai --tanpa-firebase untuk uji.")
        tujuan = TujuanFirebase(a.device, a.db_url, a.kredensial); print(f"[TUJUAN] Firebase {a.db_url}")
    mesin = Mesin(paket, tujuan, None, a)
    if not a.tanpa_csv:
        mesin.rekaman = RekamanCSV(a.folder_csv); print(f"[CSV] rekaman disimpan ke {mesin.rekaman.path}")
    threading.Thread(target=mesin.jaga, daemon=True).start()
    try:
        if a.putar_ulang:
            putar_ulang(mesin, a.putar_ulang, a.kecepatan)
        else:
            jalankan_mqtt(mesin, a.device)
    except KeyboardInterrupt:
        print("\nBerhenti.")
    time.sleep(1)


if __name__ == "__main__":
    main()
