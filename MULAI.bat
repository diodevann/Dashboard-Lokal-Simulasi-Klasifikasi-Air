@echo off
title Deteksi Sumbatan - Menu
cd /d %~dp0

REM ================== PENGATURAN (ubah di sini bila perlu) ==================
set PY=.venv\Scripts\python.exe
set MODEL=ml\hasil\dua_tahap\model_sumbatan.joblib
set DB_URL=https://iotxml-687fd-default-rtdb.asia-southeast1.firebasedatabase.app
set KREDENSIAL=secrets\aquaflow-service-account.json
set ESP=http://192.168.100.31
REM ==========================================================================

if not exist "%PY%" (
  echo [!] Python .venv tidak ditemukan di folder ini: %CD%
  echo     Jalankan dulu:  py -3.12 -m venv .venv  lalu  .venv\Scripts\python -m pip install -r ml\requirements.txt scikit-learn==1.6.1
  pause & exit /b
)

:menu
cls
echo ==========================================================
echo        DETEKSI SUMBATAN - MENU   (folder: %CD%)
echo ==========================================================
echo   1. Jalankan model + Firebase   (alat harus menyala, START)
echo   2. Jalankan model TANPA Firebase (hanya rekam CSV)
echo   3. Uji model tanpa alat (putar ulang sesi 08)
echo   4. Hitung akurasi rekaman terakhir
echo   5. Buka dashboard di browser
echo   6. Buka halaman kontrol ESP32
echo   0. Keluar
echo ----------------------------------------------------------
echo   Saat model berjalan, tekan Ctrl+C lalu N untuk kembali ke menu.
echo ==========================================================
set pilih=
set /p pilih=Pilih nomor lalu Enter: 

if "%pilih%"=="1" goto firebase
if "%pilih%"=="2" goto lokal
if "%pilih%"=="3" goto putar
if "%pilih%"=="4" goto evaluasi
if "%pilih%"=="5" goto dashboard
if "%pilih%"=="6" goto esp
if "%pilih%"=="0" exit /b
goto menu

:firebase
if not exist "%KREDENSIAL%" (
  echo [!] File kunci Firebase tidak ditemukan: %KREDENSIAL%
  pause & goto menu
)
"%PY%" ml\inferensi.py --model "%MODEL%" --db-url %DB_URL% --kredensial "%KREDENSIAL%"
pause
goto menu

:lokal
"%PY%" ml\inferensi.py --model "%MODEL%" --tanpa-firebase
pause
goto menu

:putar
"%PY%" ml\inferensi.py --model "%MODEL%" --tanpa-firebase --putar-ulang data\raw\sesi_08.csv --kecepatan 20
pause
goto menu

:evaluasi
"%PY%" ml\evaluasi_rekaman.py
pause
goto menu

:dashboard
if not exist dashboard\index.html (
  echo [!] Folder dashboard\index.html tidak ditemukan.
  pause & goto menu
)
start "Server dashboard - jangan ditutup" "%PY%" -m http.server 8000 --directory dashboard
timeout /t 2 >nul
start "" http://localhost:8000
goto menu

:esp
start "" %ESP%
goto menu
