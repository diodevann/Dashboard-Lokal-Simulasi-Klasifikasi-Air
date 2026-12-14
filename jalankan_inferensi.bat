@echo off
REM Jalankan inferensi model ke Firebase. Isi FIREBASE_DB_URL dulu.
cd /d %~dp0
set FIREBASE_DB_URL=ISI_URL_DATABASE_FIREBASE
set FIREBASE_KREDENSIAL=kredensial_firebase.json
:ulang
python ml\inferensi.py --model ml\hasil\notebook\model_sumbatan.joblib
echo Inferensi berhenti. Mulai ulang dalam 10 detik...
timeout /t 10
goto ulang
