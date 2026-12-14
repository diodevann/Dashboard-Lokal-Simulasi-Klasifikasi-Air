#!/usr/bin/env python3
"""
latih_dua_tahap.py - melatih model DUA TAHAP (lihat ml/dua_tahap.py) dan membandingkannya dengan model 1 tahap.

Data & aturan sama dengan notebook: semua kondisi skema B (S30-S70 tidak dipakai), fase stabil, valid == 1, mode AUTO,
jendela 10 s geser 2 s, 14 fitur. Pembagian per sesi: latih 01-05, 09, 10 | validasi 06-07 | uji 08.

Cara pakai (dari folder utama):  python ml/latih_dua_tahap.py
Hasil: ml/hasil/dua_tahap/model_sumbatan.joblib + ringkasan.json
"""
import json, os, sys, time, warnings
from datetime import datetime

import numpy as np
import pandas as pd
import joblib
import sklearn
from sklearn.metrics import confusion_matrix, f1_score, recall_score

warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from latih_model import FITUR, PANJANG_JENDELA, ambil_data, validasi, buat_jendela, jendela_berjalan
from dua_tahap import DuaTahap, FITUR_LEVEL, _pipa

S_LATIH, S_VAL, S_UJI = ["01", "02", "03", "04", "05", "09", "10"], ["06", "07"], ["08"]
KELAS = ["normal", "aliran_tinggi", "tersumbat"]
GRID_C = [0.001, 0.01, 0.1, 1]


def kelas_dari(cid):
    if cid.startswith("S100"): return "tersumbat"
    if cid.startswith("A"): return "aliran_tinggi"
    if cid.startswith("N"): return "normal"
    return None                                     # S30-S70: tidak dipakai (skema B)


class SatuTahap:                                    # pembanding: model yang dipakai sekarang
    def __init__(self, C=0.01): self.C = C
    def fit(self, X, y): self.m = _pipa(self.C).fit(X[FITUR], y); self.classes_ = self.m.classes_; return self
    def predict(self, X): return self.m.predict(X[FITUR])
    def predict_proba(self, X): return self.m.predict_proba(X[FITUR])


def skor(y, p):
    return dict(f1_makro=round(f1_score(y, p, average="macro"), 4),
                recall_tersumbat=round(recall_score(y, p, labels=["tersumbat"], average="macro", zero_division=0), 4))


def uji_jalan_pintas(model, j):
    """Jendela S100 asli; HANYA debitnya dinaikkan. Model yang memahami 'air tertahan' tetap menjawab tersumbat."""
    s = j[j.condition_id == "S100"]
    out = {}
    for q in [1.0, 2.5, 3.0, 4.0, 5.0]:
        x = s.copy(); fk = q / x.qin_mean
        for c in ["qin_mean", "qout_mean", "qin_std", "qout_std", "selisih_q"]:
            x[c] = x[c] * fk
        out[f"{q} L/min"] = round(float((model.predict(x) == "tersumbat").mean()), 3)
    return out


def uji_transisi(model, d, k=5):
    jb = jendela_berjalan(d[d.sesi.isin(S_UJI)])
    jb = jb[jb.condition_id.map(kelas_dari).notna()].reset_index(drop=True)
    jb["pred"] = model.predict(jb[FITUR])
    hasil = []
    for run, r in jb.groupby("run"):
        s = (r.pred == "tersumbat").astype(int)
        beruntun = s.groupby((s != s.shift()).cumsum()).cumsum()
        alarm = r.detik[beruntun >= k]
        hasil.append(dict(kondisi=r.condition_id.iloc[0], detik_alarm=float(alarm.iloc[0]) if len(alarm) else None))
    h = pd.DataFrame(hasil)
    s100 = h[h.kondisi.str.startswith("S100")]; lain = h[~h.kondisi.str.startswith("S100")]
    return dict(sumbatan_terdeteksi=f"{s100.detik_alarm.notna().sum()}/{len(s100)}",
                detik_alarm=[round(x, 1) for x in s100.detik_alarm.dropna()],
                alarm_palsu=f"{lain.detik_alarm.notna().sum()}/{len(lain)}",
                alarm_palsu_di=lain[lain.detik_alarm.notna()].kondisi.tolist())


def main():
    print("Membaca data ..."); d, _ = ambil_data("data/raw"); d, _ = validasi(d)
    j = buat_jendela(d); j["kelas"] = j.condition_id.map(kelas_dari); j = j[j.kelas.notna()].reset_index(drop=True)
    L, V, U = j.sesi.isin(S_LATIH), j.sesi.isin(S_VAL), j.sesi.isin(S_UJI)
    print(f"Jendela: latih {L.sum()}, validasi {V.sum()}, uji {U.sum()}")

    # --- tuning C pada data validasi (per sesi, tanpa mengintip uji)
    print("\nTuning (latih -> validasi):")
    kandidat = []
    for C1 in GRID_C:
        for C2 in GRID_C:
            m = DuaTahap(FITUR, C1=C1, C2=C2).fit(j[L], j.kelas[L])
            kandidat.append((skor(j.kelas[V], m.predict(j[V]))["f1_makro"], C1, C2))
    kandidat.sort(key=lambda x: (-x[0], -x[1], -x[2]))
    f1v, C1, C2 = kandidat[0]
    print(f"  terbaik: C1 = {C1}, C2 = {C2}, F1 validasi = {f1v}")

    hasil = {}
    for nama, buat in [("satu_tahap", lambda: SatuTahap(0.01)), ("dua_tahap", lambda: DuaTahap(FITUR, C1=C1, C2=C2))]:
        m_l = buat().fit(j[L], j.kelas[L])
        m_lv = buat().fit(j[L | V], j.kelas[L | V])
        cv = {}
        for s in ["01", "02", "03", "04", "05", "06", "07", "08"]:
            tr = j.sesi != s
            cv[s] = skor(j.kelas[~tr], buat().fit(j[tr], j.kelas[tr]).predict(j[~tr]))["f1_makro"]
        t0 = time.perf_counter(); [m_lv.predict_proba(j[U].iloc[[i]]) for i in range(50)]; t_ms = (time.perf_counter() - t0) / 50 * 1000
        hasil[nama] = dict(validasi=skor(j.kelas[V], m_l.predict(j[V])), uji_s08=skor(j.kelas[U], m_lv.predict(j[U])),
                           cv_per_sesi=cv, cv_rata2=round(float(np.mean(list(cv.values()))), 4),
                           cv_std=round(float(np.std(list(cv.values()), ddof=1)), 4),
                           jalan_pintas_tetap_tersumbat=uji_jalan_pintas(m_lv, j),
                           transisi_s08=uji_transisi(m_lv, d), prediksi_ms=round(t_ms, 2),
                           cm_uji=confusion_matrix(j.kelas[U], m_lv.predict(j[U]), labels=KELAS).tolist())
        if nama == "dua_tahap":
            final = m_lv
            hasil[nama]["koef_tahap1"] = dict(zip(FITUR_LEVEL, final.tahap1.named_steps["m"].coef_[0].round(3).tolist()))

    for nama, h in hasil.items():
        print(f"\n=== {nama} ===")
        for k, v in h.items():
            print(f"  {k}: {v}")

    paket = dict(model=final, fitur=FITUR, kelas=[str(k) for k in final.classes_], skema="B", panjang_jendela=PANJANG_JENDELA,
                 alarm_detik_beruntun=5, nama_model=f"Dua tahap: level -> debit (Regresi Logistik, C1={C1}, C2={C2})",
                 parameter=dict(C1=C1, C2=C2, fitur_tahap1=FITUR_LEVEL), dibuat=datetime.now().isoformat(),
                 satuan_level="cm", sesi_latih=S_LATIH, sesi_validasi=S_VAL, sesi_uji=S_UJI,
                 kondisi_dipakai="semua kondisi skema B", versi_scikit_learn=sklearn.__version__)
    out = "ml/hasil/dua_tahap"; os.makedirs(out, exist_ok=True)
    joblib.dump(paket, os.path.join(out, "model_sumbatan.joblib"))
    json.dump(dict(C1=C1, C2=C2, hasil=hasil), open(os.path.join(out, "ringkasan.json"), "w", encoding="utf-8"),
              indent=2, ensure_ascii=False, default=str)
    print(f"\nModel tersimpan: {out}/model_sumbatan.joblib  (scikit-learn {sklearn.__version__})")


if __name__ == "__main__":
    main()
