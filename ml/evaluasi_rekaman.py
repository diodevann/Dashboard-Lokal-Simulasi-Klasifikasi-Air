#!/usr/bin/env python3
"""
evaluasi_rekaman.py - menghitung akurasi uji langsung dari rekaman CSV inferensi.py.

Label sebenarnya diambil dari setelan alat (pompa & pintu) yang ikut terkirim di telemetri ESP32:
  pintu <= 10 %  -> tersumbat | pintu terbuka & pompa >= 43 % -> aliran_tinggi | lainnya -> normal
Seperti di notebook, 30 detik pertama setelah setelan berubah = fase transisi dan tidak dinilai
(pintu motor butuh +-11 s untuk bergerak penuh, air butuh waktu untuk stabil).

Cara pakai (dari folder utama):
  python ml/evaluasi_rekaman.py                                   # rekaman terbaru di rekaman_langsung/
  python ml/evaluasi_rekaman.py rekaman_langsung/inferensi_XXXX.csv
"""
import glob, os, sys

import pandas as pd
from sklearn.metrics import classification_report, confusion_matrix

TRANSISI_S = 30
KELAS = ["normal", "aliran_tinggi", "tersumbat"]


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else max(glob.glob("rekaman_langsung/inferensi_*.csv"), key=os.path.getmtime)
    d = pd.read_csv(path)
    d["waktu"] = pd.to_datetime(d.waktu, errors="coerce", utc=True)
    d = d.dropna(subset=["waktu"]).sort_values("waktu").reset_index(drop=True)
    setelan = d.pompa_pct.astype(str) + "|" + d.pintu_pct.astype(str) + "|" + d["mode"].astype(str)
    d["segmen"] = (setelan != setelan.shift()).cumsum()
    d["detik_sejak_ubah"] = d.groupby("segmen").cumcount()          # 1 baris telemetri = 1 detik

    print(f"Rekaman : {path}")
    print(f"Durasi  : {(d.waktu.iloc[-1] - d.waktu.iloc[0]).total_seconds() / 60:.1f} menit, {len(d)} baris")
    print("Status  :", d.status.value_counts().to_dict())

    nilai = d[(d.status == "ok") & d.label_dari_setelan.isin(KELAS)]
    for judul, x in [("SEMUA DETIK (termasuk transisi)", nilai),
                     (f"FASE STABIL (>= {TRANSISI_S} s setelah setelan berubah)", nilai[nilai.detik_sejak_ubah >= TRANSISI_S])]:
        print(f"\n=== {judul}: {len(x)} detik ===")
        if x.empty:
            print("tidak ada data"); continue
        lab = [k for k in KELAS if k in set(x.label_dari_setelan) | set(x.kelas)]
        print(pd.DataFrame(confusion_matrix(x.label_dari_setelan, x.kelas, labels=lab),
                           index=[f"aktual {k}" for k in lab], columns=[f"tebak {k}" for k in lab]).to_string())
        print(classification_report(x.label_dari_setelan, x.kelas, labels=lab, digits=3, zero_division=0))

    print("=== Alarm per segmen setelan ===")
    for _, g in d[d.label_dari_setelan.isin(KELAS)].groupby("segmen"):
        lab = g.label_dari_setelan.iloc[0]
        if g["mode"].iloc[0] != "AUTO" or len(g) < 15:
            continue
        nyala = g[g.alarm_sumbatan == 1]
        if not len(nyala):
            t_alarm = "tanpa alarm"
        elif nyala.detik_sejak_ubah.iloc[0] == 0:
            t_alarm = "alarm sisa sebelumnya"
        else:
            t_alarm = f"alarm setelah {nyala.detik_sejak_ubah.iloc[0]:.0f} s"
        hasil = "BENAR" if (len(nyala) > 0) == (lab == "tersumbat") else "SALAH"
        print(f"  {g.waktu.iloc[0].tz_convert('Asia/Jakarta'):%H:%M:%S}  pompa {g.pompa_pct.iloc[0]:>4.0f}%  "
              f"pintu {g.pintu_pct.iloc[0]:>4.0f}%  -> {lab:<13} {len(g):>4} s  {t_alarm:<20} {hasil}")


if __name__ == "__main__":
    main()
