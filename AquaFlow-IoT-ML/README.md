# AquaFlow — IoT × Machine Learning
Rancang Bangun Sistem Deteksi Sumbatan pada Miniatur Saluran Air. **Tahap 1 / Foundation**. Proyek UAS; belum sistem produksi.

## Mulai dari sini
- `docs/panduan_deployment.md`: langkah dari lokal, Firebase, hardware, hingga hosting.
- `docs/kontrak_data.md` dan `data/data_dictionary.md`: kontrak untuk Hardware/ML.
- `docs/IoT.pdf`, `docs/Panduan-UAS.pdf`, `docs/Panduan-Hardware.pdf`: sumber asli.

## Coba dashboard tanpa hardware
Dari root folder:
```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory app/api_ui
```
Buka http://127.0.0.1:4173. Mode demo default, data/label contoh bukan ML. Desain Aan (HTML/CSS dan interaksi UI) digunakan kembali, modul data/status direvisi; panel kontrol hanya preview terkunci.

## Coba integrasi setelah Firebase dan hardware disiapkan
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```
Isi `.env` sendiri berdasarkan panduan (tanpa membagikan kredensial).
```powershell
python -m scripts.test_firebase
python -m scripts.hardware_gateway --once
python -m scripts.hardware_gateway
```
Terminal lain: `python -m app.api_backend.main`. Dashboard live: isi web config, set source firebase, login operator. Data terbaru/riwayat langsung dari Firebase. Gateway lokal bersifat sementara sampai firmware langsung HTTPS siap. Tidak mengaktifkan perintah cloud.

## Struktur
`app/api_backend`: Flask, Admin SDK, validasi, endpoint dan stub ML/control. `app/api_ui`: dashboard statis untuk Netlify. `hardware`: firmware referensi dengan perubahan pengaman awal dan web command terkunci; pin, PWM, kalibrasi tidak diganti. `firebase`: rules dengan placeholder UID, contoh struktur bukan data nyata. `scripts`: gateway, cek koneksi dan ekspor. `artifacts`, `src`, `notebooks`: untuk hasil ML. `data`: raw/processed dipisahkan. `tests`: pengujian dasar. `docs`: panduan dan sumber.

## Pengujian lokal
```powershell
python -m unittest discover -s tests -p "test_*.py"
node --test tests/*.test.mjs
```
Node.js hanya perlu untuk tes JS; UI tidak butuh npm install. Tes Flask membutuhkan requirements terpasang.

## Batasan / keputusan
- Belum ada model ML, metadata atau fungsi fitur final. Tidak membuat artifact palsu. Kelas resmi mengikuti Bab I/II/IV: NORMAL, ALIRAN_MASUK_TINGGI, TERSUMBAT; Bab III perlu revisi kebocoran.
- Pengiriman snapshot dari gateway laptop, bukan ESP32 langsung; tidak ada replay otomatis, raw lokal tersedia. Tidak ada pengaman float switch pada source hardware; perlu verifikasi fisik. Validasi firmware awal belum diuji pada alat. Wi-Fi/heartbeat watchdog lokal dan kontrol cloud belum diimplementasikan.
- 512 MiB PythonAnywhere adalah kuota penyimpanan; backend tidak berjalan terus-menerus. Mekanisme trigger ML independen dirancang kemudian. Belum terhubung akun Firebase, belum deploy atau melakukan uji perangkat.
- Firebase rules hanya berlaku setelah UID diganti dan dipublish oleh pemilik akun. `.gitignore` tidak menghapus rahasia yang sudah pernah di-commit; jangan commit firmware dengan password nyata.
- Langkah berikutnya: buka UI demo, setup Firebase, uji satu snapshot dan cek latest/history sebelum mengaktifkan live. Konfirmasi dulu sebelum tahap selanjutnya.
