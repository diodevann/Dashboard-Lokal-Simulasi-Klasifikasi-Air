"""
dua_tahap.py - model DUA TAHAP untuk Deteksi Sumbatan.

Tahap 1  : tersumbat atau tidak?          -> HANYA fitur level (hulu, hilir, selisih, kemiringan, fluktuasi).
           Debit sengaja TIDAK dipakai, agar model tidak mengambil jalan pintas "debit besar = aliran tinggi"
           (di data latih, sumbatan selalu direkam pada debit kecil).
Tahap 2  : bila tidak tersumbat -> normal atau aliran_tinggi? -> SEMUA 14 fitur, TERMASUK debit.

Peluang akhir:  P(tersumbat) = p1
                P(normal)    = (1 - p1) * P2(normal)
                P(aliran)    = (1 - p1) * P2(aliran_tinggi)
Kelas akhir (predict) mengikuti urutan tahap: tersumbat bila p1 >= 0,5; selain itu kelas pilihan tahap 2.
Antarmuka sama dengan model scikit-learn biasa (fit, predict, predict_proba, classes_), jadi dashboard tidak perlu
diubah; inferensi.py memakai predict() untuk kelas dan predict_proba() untuk peluang.

File ini HARUS ikut disimpan di folder ml/ karena model .joblib merujuk ke kelas di sini.
"""
import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

FITUR_LEVEL = ["hulu_mean", "hilir_mean", "dL_mean", "dL_std", "hulu_slope", "hilir_slope", "hulu_std", "hilir_std"]


def _pipa(C):
    return Pipeline([("isi_kosong", SimpleImputer(strategy="median")), ("skala", StandardScaler()),
                     ("m", LogisticRegression(C=C, class_weight="balanced", max_iter=3000))])


class DuaTahap:
    def __init__(self, fitur, fitur_tahap1=FITUR_LEVEL, C1=0.01, C2=0.01):
        self.fitur, self.fitur_tahap1, self.C1, self.C2 = list(fitur), list(fitur_tahap1), C1, C2

    def fit(self, X, y):
        X = pd.DataFrame(X, columns=self.fitur) if not isinstance(X, pd.DataFrame) else X
        y = np.asarray(y)
        self.tahap1 = _pipa(self.C1).fit(X[self.fitur_tahap1], (y == "tersumbat").astype(int))
        m = y != "tersumbat"
        self.tahap2 = _pipa(self.C2).fit(X.loc[m, self.fitur], y[m])
        self.classes_ = np.array(sorted(set(self.tahap2.classes_) | {"tersumbat"}))
        return self

    def predict_proba(self, X):
        X = pd.DataFrame(X, columns=self.fitur) if not isinstance(X, pd.DataFrame) else X
        p1 = self.tahap1.predict_proba(X[self.fitur_tahap1])[:, 1]
        p2 = pd.DataFrame(self.tahap2.predict_proba(X[self.fitur]), columns=self.tahap2.classes_)
        out = pd.DataFrame(0.0, index=range(len(X)), columns=self.classes_)
        for k in p2.columns:
            out[k] = (1 - p1) * p2[k].values
        out["tersumbat"] = p1
        return out[self.classes_].values

    def predict(self, X):
        X = pd.DataFrame(X, columns=self.fitur) if not isinstance(X, pd.DataFrame) else X
        p1 = self.tahap1.predict_proba(X[self.fitur_tahap1])[:, 1]
        return np.where(p1 >= 0.5, "tersumbat", self.tahap2.predict(X[self.fitur]))

    def get_params(self, deep=False):
        return dict(fitur=self.fitur, fitur_tahap1=self.fitur_tahap1, C1=self.C1, C2=self.C2)

    def set_params(self, **p):
        for k, v in p.items():
            setattr(self, k, v)
        return self

    def __repr__(self):
        return f"DuaTahap(tahap1=level {len(self.fitur_tahap1)} fitur C={self.C1}, tahap2=semua {len(self.fitur)} fitur C={self.C2})"
