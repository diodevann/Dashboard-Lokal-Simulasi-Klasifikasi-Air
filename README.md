# AquaFlow
Sistem Deteksi Sumbatan pada Miniatur Saluran Air Berbasis Internet of Things (IoT) dan Machine Learning (ML).

> **Status proyek:** prototipe akademik UAS IoT & ML, 2026. Rancangan integrasi terbaru menggunakan MQTT, inferensi Python pada PythonAnywhere, Firebase Realtime Database, dan dashboard web monitoring-only. Repository snapshot v3 masih memerlukan sinkronisasi beberapa file operasional sebelum dapat menjalankan seluruh sistem secara mandiri.

## Pengenalan

AquaFlow dikembangkan oleh mahasiswa Program Studi Mekatronika dan Kecerdasan Buatan, Universitas Pendidikan Indonesia Kampus di Purwakarta, untuk memenuhi tugas akhir mata kuliah IoT & ML.

Dosen pengampu:
- Mahmudah Salwa Gianti, S.Si., M.Eng.
- Liptia Venica, S.T., M.T.

Proyek dikerjakan bersama oleh tiga divisi, yaitu Hardware, Machine Learning, dan Software, dengan anggota kelompok yang tercantum pada proposal proyek. Daftar anggota dan identitas akademik lengkap berada dalam dokumen kelompok; NIM dan informasi pribadi lainnya tidak disertakan dalam README publik.

## Pendahuluan

Sumbatan pada saluran air dapat menyebabkan air tertahan dan permukaan air di bagian hulu meningkat. Akan tetapi, kenaikan permukaan air juga dapat terjadi ketika debit air masuk meningkat tanpa adanya sumbatan. Oleh sebab itu, pengamatan pada satu titik ketinggian saja belum cukup untuk mengetahui penyebab perubahan tersebut.

AquaFlow dirancang untuk membedakan kondisi normal, aliran masuk tinggi tanpa sumbatan, dan saluran tersumbat menggunakan kombinasi dua sensor ketinggian air dan dua sensor debit. Sistem menggunakan miniatur saluran air dengan sirkulasi kembali menuju bak penampung serta mekanisme pintu untuk membuat kondisi percobaan yang terkontrol.

ESP32 mengakuisisi data sensor dan mengirimkannya menggunakan MQTT. Program Python menerima telemetri tersebut, membentuk jendela waktu, mengekstraksi fitur, dan melakukan klasifikasi dengan model Machine Learning. Keluaran pemrosesan serta hasil prediksi dikirim ke Firebase Realtime Database, kemudian ditampilkan melalui dashboard AquaFlow.

Dashboard digunakan untuk pemantauan, bukan pengendalian aktuator. Pengoperasian pompa dan pintu tetap dilakukan pada perangkat atau halaman kontrol ESP32 dalam jaringan lokal. Hasil klasifikasi merupakan informasi pendukung dan tidak menggantikan mekanisme pengaman fisik.

## Tujuan Pengembangan

- Membangun prototipe IoT yang mengakuisisi data ketinggian dan debit air secara berkala.
- Membedakan aliran masuk tinggi dan sumbatan menggunakan karakteristik fisik saluran serta Machine Learning klasik.
- Menyediakan komunikasi telemetri antarperangkat melalui MQTT.
- Menyimpan keluaran pemrosesan dan hasil prediksi pada basis data terpusat.
- Menampilkan informasi sensor, histori, klasifikasi, prediksi, dan status konektivitas pada dashboard web.
- Mengevaluasi model menggunakan data primer dari sesi percobaan yang dipisahkan dari data pelatihan.
- Mempertahankan mekanisme pengaman lokal ESP32 yang independen terhadap dashboard maupun prediksi ML.

## Fitur-Fitur Utama

### Khusus untuk pengguna dashboard (anggota kelompok, operator, dan dosen yang diberi akses)

Dashboard v4.0 adalah satu halaman yang **bercerita** (gaya editorial). Isinya berubah mengikuti keadaan saluran:

| Bagian | Fitur |
| --- | --- |
| **Judul dan potongan saluran** | Kalimat utama sesuai keadaan (normal, debit tinggi, diawasi, tersumbat, alat berhenti, data terhenti, terputus) dan gambar potongan samping saluran yang digambar sesuai skala dari level hulu/hilir. Permukaan air bergeser mengikuti data, sampah muncul saat alarm, dan selisih tinggi ditandai. Pita kuning muncul bila angka yang tampil bukan angka langsung. |
| **Kronologi** | Babak-babak dari riwayat Firebase (15 menit, 30 menit, atau 1 jam), masing-masing dengan gambar potongan kecil, plus grafik level hulu/hilir bernomor babak. Riak di bawah 15 detik digabung, jeda data menjadi babak "Data terputus". |
| **Bukti** | Selisih level sebagai angka utama, peluang tiap kelas dari model, detik tersumbat beruntun, waktu penilaian, dan nama model. |
| **Tindakan** | Langkah untuk petugas atau operator sesuai keadaan. |
| **Data** | Tabel riwayat (filter validitas, halaman, ekspor CSV), ringkasan jumlah tiap kelas, dan log kejadian. |
| **Alat** | Rantai status Firebase → program pembaca → ESP32, rincian perangkat, serta tombol START/STOP/RESET, pompa, dan pintu ke ESP32 di Wi-Fi yang sama (lihat `docs/dashboard.md`). |

Mode gelap mengikuti pengaturan perangkat. Font (Source Serif 4 dan Public Sans, lisensi OFL) disimpan di `app/api_ui/fonts/`, jadi halaman tidak memanggil server font luar.

Frontend v4.0 membaca langsung keluaran `ml/inferensi.py` (`terkini`, `riwayat`, `kejadian`) tanpa login dan tanpa data simulasi.

### Khusus untuk operator perangkat

- Mengoperasikan alat melalui tombol/perintah lokal atau halaman HTTP ESP32 dalam jaringan Wi-Fi yang sama (sesuai diagram firmware terbaru tim Hardware).
- Mengatur pompa dan pintu sumbatan dalam pengujian yang terkontrol.
- Menghentikan pengujian dan memeriksa alat ketika pengaman lokal aktif.
- Mencatat sesi pengambilan data dan kondisi fisik aktual.

Dashboard dapat mengirim START, STOP, RESET, pompa, dan pintu langsung ke `http://<IP ESP32>/api/cmd`, tetapi hanya bila dibuka lewat `http` dari laptop di Wi-Fi yang sama. Di website Netlify (`https`) browser memblokir permintaan tersebut, sehingga tersedia tautan ke halaman kontrol ESP32. Tidak ada perintah aktuator melalui Firebase atau broker MQTT publik, dan pembaruan firmware OTA tetap lewat halaman ESP32.

## Arsitektur Sistem

### Alur integrasi operasional terbaru

Diagram final dari tim Hardware dan ML menempatkan `inferensi.py` pada laptop. Dashboard membaca Firebase secara langsung lewat REST API realtime (Server-Sent Events), hanya baca. PythonAnywhere digunakan sebagai backend Flask opsional; bukan komponen yang wajib dilewati oleh telemetri atau tampilan realtime.

```mermaid
flowchart TD
    S["2 HC-SR04 + 2 YF-S201"] --> E["ESP32 DevKit V1"]
    E --> A["Pompa DC dan motor pintu"]
    E -->|"MQTT telemetri JSON"| M["EMQX MQTT Broker"]
    M -->|"Subscribe"| P["inferensi.py · laptop"]
    P -->|"Satu baris per pesan"| C["Rekaman CSV lokal"]
    P -->|"HTTPS · Firebase Admin SDK"| F["Firebase RTDB · keluaran Python"]
    F -->|"REST realtime · read-only"| D["AquaFlow Dashboard · Netlify"]
    P -.->|"Publish hasil prediksi"| M
    M -.->|"Prediksi belum dibaca ESP32"| E
    L["Halaman kontrol lokal ESP32"] -->|"HTTP · Wi-Fi lokal"| E
    F -.->|"Admin SDK · baca"| B["PythonAnywhere · Flask API opsional"]
    B -.->|"HTTPS REST API jika diperlukan"| D
```

Panah putus-putus menandai jalur tambahan: hasil prediksi yang menurut diagram sudah dipublikasikan tetapi belum digunakan oleh ESP32, serta REST API opsional. Status tersebut berasal dari diagram tim; source worker dan firmware yang menjalankannya masih perlu disertakan ke snapshot ini.

### 4-Layer Architecture

| Layer | Komponen | Fungsi |
| --- | --- | --- |
| **1. Perception** | ESP32, sensor, pompa, motor pintu | Mengukur keadaan air dan mengendalikan aktuator secara lokal. |
| **2. Network** | Wi-Fi, EMQX MQTT, HTTP lokal | Mengirim telemetri melalui MQTT dan menyediakan jalur kontrol/OTA lokal yang terpisah. |
| **3. Processing** | `inferensi.py`, Paho MQTT, model Joblib | Menerima data, melakukan validasi dan windowing, mengekstraksi fitur, menghasilkan prediksi/alarm, serta mengirim keluaran. |
| **4. Application** | Firebase RTDB, Firebase Web SDK, dashboard Netlify, Flask opsional | Penyimpanan keluaran, visualisasi realtime, riwayat dan pemantauan status. |

### Peran PythonAnywhere dan Netlify

- **PythonAnywhere:** hosting backend Python/Flask untuk endpoint informasi, autentikasi, dan REST API tambahan. Deployment Flask dilaporkan telah dilakukan oleh tim Software; URL serta kesesuaian versi yang aktif belum diverifikasi terhadap snapshot ini.
- **Laptop:** menjalankan subscriber MQTT dan inferensi secara kontinu sesuai diagram tim. Proses dapat tetap bekerja ketika dashboard ditutup selama laptop, jaringan, broker, dan layanan Firebase tersedia.
- **Netlify:** hosting frontend statis HTML, CSS, dan JavaScript; tidak menjalankan model Python. Deployment Netlify merupakan langkah berikutnya.
- **Firebase:** basis data terpusat untuk keluaran Python. Kuota disk PythonAnywhere gratis (512 MiB) bukan tempat penyimpanan riwayat proyek. Hosting gratis tidak dapat diasumsikan mendukung worker MQTT permanen; pemindahan inferensi dari laptop ke hosting memerlukan pengujian terpisah.

## Hardware dan Komunikasi

### Komponen berdasarkan diagram integrasi terbaru

| Komponen | Spesifikasi / fungsi |
| --- | --- |
| ESP32 | ESP32 DevKit V1, firmware v1.1.0 menurut diagram tim |
| Ultrasonik | 2 × HC-SR04 untuk level hulu dan hilir |
| Flow sensor | 2 × YF-S201 untuk debit masuk dan keluar |
| Pompa | Pompa DC melalui driver D4184 (PWM) |
| Mekanisme pintu | Motor JGA25 melalui driver TB6612FNG |
| Mode perangkat | AUTO, STOP, ALARM |
| Pengaman luap | Pompa dihentikan pada 8,5 cm menurut diagram terbaru |
| Akuisisi telemetri | 1 pesan JSON per detik menurut diagram terbaru |

**Catatan versi:** firmware yang berada di folder `hardware/Deteksi_Sumbatan/` pada ZIP v3 masih v1.0.2 (servo SG90, HTTP lokal, batas luap 100 mm dan kontrol web terkunci). File tersebut bukan firmware v1.1.0 pada diagram. Jangan mengunggah firmware referensi ke alat dengan konfigurasi motor JGA25 tanpa persetujuan tim Hardware dan pengujian ulang. Batas keselamatan di atas merupakan spesifikasi yang dilaporkan tim, bukan hasil verifikasi fisik dari repository.

### MQTT (Message Queuing Telemetry Transport)

MQTT menggunakan mekanisme publish–subscribe. ESP32 menjadi publisher telemetri, sedangkan proses inferensi Python menjadi subscriber. EMQX berperan sebagai broker yang meneruskan pesan; broker publik bukan basis data histori permanen.

| Parameter | Konfigurasi pengujian |
| --- | --- |
| Broker | `broker.emqx.io` |
| Port | `1883` (MQTT TCP tanpa TLS) |
| Filter subscribe yang dilaporkan | `iotxml/sumbatan/+/telemetry` |
| Format payload | JSON |
| Frekuensi target | 1 Hz |
| MQTT client pengujian | MQTTX |
| Python MQTT client | Paho MQTT |

Tanda `+` adalah wildcard satu level. ESP32 mempublikasikan ke topic konkret sesuai ID perangkat; subscriber menggunakan filter untuk menerima telemetri. Jalur publish prediksi ditampilkan dalam diagram tim, tetapi belum digunakan sebagai input kendali ESP32.

Broker ini digunakan untuk pengujian data sensor non-sensitif. Pesan pada broker publik tidak dapat dianggap berasal dari perangkat tepercaya tanpa autentikasi dan verifikasi tambahan. Untuk penggunaan di luar demonstrasi terkontrol, diperlukan broker privat, TLS, autentikasi, dan pembatasan akses topic.

### HTTP lokal

Diagram tim Hardware menyebut `/api/status`, `/api/cmd`, dan `/update` pada firmware terbaru. Jalur HTTP lokal digunakan oleh operator yang berada pada Wi-Fi yang sama, bukan oleh dashboard Netlify. Endpoint kendali dan OTA tidak boleh dibuka ke internet; autentikasi, proteksi pembaruan, dan pengaman lokal perlu diverifikasi pada firmware aktual.

## Machine Learning

### Data dan skenario percobaan

Notebook `notebooks/ML_Deteksi_Sumbatan.ipynb` mendokumentasikan data primer dari 10 sesi. Untuk model yang dikembangkan, tim memilih skema B dengan empat kondisi yang mewakili tiga kelas:

| Kondisi | Pengaturan dalam eksperimen notebook | Label |
| --- | --- | --- |
| N1 | Pintu terbuka, pompa 30% | `normal` |
| A1 | Pintu terbuka, pompa 45% | `aliran_tinggi` |
| A2 | Pintu terbuka, pompa 55% | `aliran_tinggi` |
| S100 | Pintu tertutup penuh, pompa 30% | `tersumbat` |

Kondisi lain dipertahankan untuk analisis atau pengujian di luar kondisi latih. S30, S50, dan S70 tidak dimasukkan pada pelatihan skema B karena data sensor pada konfigurasi tersebut belum dapat membedakannya secara andal dari kondisi normal. Persentase pompa merupakan pengaturan eksperimen notebook, bukan rekomendasi menjalankan alat tanpa pengawasan.

Pemisahan data dilakukan berdasarkan sesi, bukan secara acak per baris:

| Kelompok | Sesi |
| --- | --- |
| Training | 01, 02, 03, 04, 05, 09, 10 |
| Validation | 06, 07 |
| Testing akhir | 08 |

Label berasal dari kondisi percobaan yang diatur dan dicatat operator. Status firmware, posisi pintu, dan pengaturan pompa tidak digunakan sebagai fitur model untuk menghindari kebocoran label.

### Preprocessing dan feature extraction

- Sampling 1 Hz, jendela 10 sampel berurutan (sekitar 10 detik), stride pelatihan 2 detik.
- Jendela pelatihan tidak boleh melintasi kondisi percobaan yang berbeda atau memiliki data hilang di tengahnya.
- Model menggunakan 14 fitur dari empat sinyal utama. Urutan fitur harus sama pada training dan inferensi.
- Pipeline Regresi Logistik menggunakan `SimpleImputer` (median) dan `StandardScaler` sebelum klasifikasi.

| Kelompok fitur | Nama fitur |
| --- | --- |
| Rata-rata level | `hulu_mean`, `hilir_mean` |
| Selisih level | `dL_mean`, `dL_std` |
| Tren level | `hulu_slope`, `hilir_slope` |
| Variabilitas level | `hulu_std`, `hilir_std` |
| Debit rata-rata | `qin_mean`, `qout_mean` |
| Variabilitas debit | `qin_std`, `qout_std` |
| Perbandingan debit | `rasio_q`, `selisih_q` |

### Model final: Regresi Logistik dua tahap

Model satu tahap mengalami *shortcut learning*: debit tinggi dapat mendominasi keputusan sehingga sumbatan pada debit besar salah diprediksi sebagai aliran tinggi. Tim ML membandingkan model tersebut dengan pendekatan dua tahap.

| Tahap | Keputusan | Fitur |
| --- | --- | --- |
| 1 | Tersumbat atau bukan tersumbat | 8 fitur level; Regresi Logistik, `C1 = 0.001` |
| 2 | Normal atau aliran tinggi jika tahap 1 tidak menyatakan tersumbat | 14 fitur; Regresi Logistik, `C2 = 1` |

Artefak `artifacts/model.joblib` pada ZIP v3 merujuk kelas kustom `dua_tahap.DuaTahap`, sesuai model dua tahap pada diagram dan notebook. Versi scikit-learn yang tersimpan dalam artefak adalah 1.6.1. File modul `dua_tahap.py` yang dibutuhkan untuk deserialisasi belum disertakan; contoh definisinya ada dalam notebook, tetapi source operasional tim ML perlu digunakan agar kompatibilitas terjaga.

### Evaluasi berdasarkan artefak metadata

Angka berikut ditranskripsikan dari `artifacts/metadata.json`, bukan hasil pengujian ulang repository.

| Metrik | Regresi Logistik satu tahap | Regresi Logistik dua tahap |
| --- | ---: | ---: |
| F1-makro validasi | 0,9628 | 0,9557 |
| Recall tersumbat validasi | 0,9434 | 0,9434 |
| F1-makro pengujian S08 | 1,0000 | 0,9851 |
| Recall tersumbat pengujian S08 | 1,0000 | 1,0000 |
| F1-makro validasi silang antar sesi (rata-rata) | 0,8502 | 0,8540 |
| Simpangan baku F1 antar sesi | 0,1453 | 0,1842 |
| Deteksi sumbatan pada uji transisi S08 | 2/2 | 2/2 |
| Alarm palsu pada uji transisi S08 | 1/7 | 2/7 |

Notebook juga mencatat uji langsung tanggal 12 Desember: model dua tahap menghasilkan klasifikasi benar pada 8 dari 8 kondisi baru yang dicoba. Hasil tersebut dilaporkan oleh tim ML dan belum diuji ulang secara independen. Jumlah pengujian terbatas; skor S08 maupun uji langsung tidak menunjukkan jaminan akurasi pada semua kondisi.

### Real-time inference

Berdasarkan diagram final, proses operasional `inferensi.py` menerima satu pesan MQTT setiap detik, membentuk jendela 10 detik, menjalankan model dua tahap, memberikan alarm setelah kondisi tersumbat selama 5 detik berturut-turut, dan menandai data kedaluwarsa apabila tidak ada data lebih dari 5 detik. Keluaran prediksi dipublikasikan/dikirim sesuai jalur yang ditetapkan tim.

Alarm ML merupakan indikasi kondisi, bukan bukti bahwa ESP32 telah menerima perintah atau mematikan pompa. Prediksi lama tidak boleh ditampilkan sebagai kondisi terkini setelah data kedaluwarsa. Proses inference realtime tersebut perlu disinkronkan dengan file repository: `app/api_backend/inference.py` pada ZIP v3 baru menyediakan fungsi pemuatan model, ekstraksi fitur, prediksi, dan status; belum memuat worker MQTT maupun logika alarm dan penulisan Firebase.

## Firebase Realtime Database

Firebase menyimpan keluaran pemrosesan Python dan hasil prediksi. Sesuai arsitektur tim, payload MQTT mentah dicatat secara lokal dalam CSV (`rekaman_langsung/`, satu baris per pesan), bukan disalin seluruhnya ke Firebase. Nilai sensor yang sudah diteruskan atau diproses oleh Python boleh disajikan pada dashboard; statistik jendela harus diberi keterangan sebagai statistik, bukan pembacaan mentah.

### Frekuensi penyimpanan menurut diagram tim

| Jenis informasi | Frekuensi |
| --- | --- |
| Data terkini | Setiap pesan |
| Riwayat | Setiap 5 detik |
| Kejadian / alarm | Saat status berubah |

### Konfigurasi database pada frontend v4.0

`app/api_ui/config.js` berisi `databaseURL` dan `deviceId: '8B7B8AC8'`. Dashboard membaca path yang ditulis `ml/inferensi.py`:

```text
sumbatan/8B7B8AC8/
├── terkini    -> sensor, perangkat, prediksi, alarm, model (ditimpa tiap detik, dibaca realtime)
├── riwayat/   -> 1 record tiap 5 detik (dibaca 720 record terakhir)
└── kejadian/  -> perubahan status, prediksi, alarm (dibaca 200 record terakhir)
```

| Label model | Label dashboard |
| --- | --- |
| `normal` | Normal |
| `aliran_tinggi` | Aliran Tinggi |
| `tersumbat` | Tersumbat |

Dashboard tidak menulis data dan tidak menjalankan ulang model. Keyakinan dan peluang tiap kelas ditampilkan dari `prediksi.keyakinan` dan `prediksi.probabilitas`; nilai ini bukan akurasi model. Rincian ada di `docs/dashboard.md`.

## Backend Flask (PythonAnywhere)

Backend bersifat opsional pada jalur monitoring langsung. Endpoint yang tersedia dalam source v3:

| Method | Endpoint | Kondisi source v3 |
| --- | --- | --- |
| GET | `/health` | Health server; masih melaporkan nilai fase lama (`stage: 1`, `ml_enabled: false`) |
| GET | `/api/status` | Status sensor, ML, dan kontrol |
| GET | `/api/sensors/latest` | Membaca data terbaru |
| GET | `/api/sensors/history` | Membaca riwayat dengan `limit` 1–1000 |
| GET | `/api/predictions/latest` | Masih mengembalikan `data: null` |
| POST | `/api/predict` | Belum diaktifkan, HTTP 503 |
| POST | `/api/control` | Dinonaktifkan, HTTP 403 |

Selain `/health`, API membutuhkan Firebase ID Token akun operator yang diizinkan. File `app/api_backend/firebase_client.py` masih membaca root lama `devices/{DEVICE_ID}`; `.env.example` dan `config.py` masih memakai device lama `saluran-01`. Perubahan kontrak Firebase perlu diterapkan pada backend jika REST API digunakan. Untuk mode direct Firebase, frontend tidak membutuhkan Flask sebagai perantara.

## Teknologi yang Digunakan

| Bagian | Teknologi |
| --- | --- |
| Firmware | Arduino C++, ESP32 |
| Komunikasi IoT | MQTT, EMQX, MQTTX, Paho MQTT |
| Analisis dan model | Python, NumPy, Pandas, scikit-learn, Joblib, Jupyter Notebook |
| Visualisasi eksperimen | Matplotlib, Seaborn |
| Basis data | Firebase Realtime Database |
| Autentikasi | Firebase Authentication; Admin SDK pada server |
| Backend | Flask, PythonAnywhere |
| Frontend | HTML5, CSS3, JavaScript, Firebase Web SDK |
| Hosting frontend | Netlify |
| Version control | Git dan GitHub |

## Struktur Direktori

```text
AquaFlow-IoT-ML/
├── app/
│   ├── api_backend/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   ├── control.py
│   │   ├── data_validator.py
│   │   ├── firebase_client.py
│   │   ├── inference.py
│   │   └── main.py
│   └── api_ui/
│       ├── index.html
│       ├── styles.css
│       ├── app.js
│       ├── config.js
│       ├── data-model.js
│       ├── firebase-source.js
│       └── esp32-control.js
├── artifacts/
│   ├── metadata.json
│   └── model.joblib
├── data/
│   ├── raw/
│   ├── processed/
│   └── data_dictionary.md
├── docs/
│   └── hasil_uji_tahap_1.md
├── firebase/
│   └── database.example.json
├── hardware/
│   ├── Deteksi_Sumbatan/
│   │   └── Deteksi_Sumbatan.ino
│   └── kalibrasi_flow/
│       └── kalibrasi_flow.ino
├── notebooks/
│   └── ML_Deteksi_Sumbatan.ipynb
├── scripts/
│   ├── hardware_gateway.py
│   ├── export_dataset.py
│   └── test_*.py
├── src/
│   ├── __init__.py
│   ├── features.py
│   └── train.py
├── tests/
├── .env.example
├── .gitignore
├── netlify.toml
├── requirements.txt
└── README.md
```

`__init__.py` tambahan, `.gitkeep`, dan cache Python diabaikan pada ilustrasi. Folder `data/raw/` dan `data/processed/` tidak berisi dataset aktual dalam snapshot ini. `hardware_gateway.py` merupakan gateway HTTP pengujian lama, bukan worker MQTT final. `database.example.json` dan `data_dictionary.md` juga masih menggunakan kontrak awal; keduanya tidak boleh digunakan sebagai bukti struktur produksi.

## Instalasi dan Penggunaan

### 1. Persiapan

Siapkan Python (gunakan versi yang kompatibel dengan model dan dependensi tim ML), VS Code atau editor lain, serta Node.js jika ingin menjalankan unit test JavaScript. Arduino IDE dan MQTTX diperlukan untuk pengujian perangkat/protokol, bukan untuk menampilkan dashboard.

Setelah repository diperoleh, buka root project:

```powershell
cd AquaFlow-IoT-ML
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

`requirements.txt` v3 saat ini mencakup Flask, Firebase Admin SDK, python-dotenv, dan requests. Instalasi tersebut **belum cukup untuk backend ML** karena `inference.py` mengimpor NumPy dan Joblib. Tim ML perlu menambahkan dan mengunci dependensi yang sesuai, termasuk `numpy`, `joblib`, `scikit-learn==1.6.1`, `pandas` apabila dibutuhkan oleh `dua_tahap.py`, serta `paho-mqtt` untuk worker MQTT. Dependensi training/notebook juga mencakup Matplotlib dan Seaborn. Gunakan source dan versi yang telah diuji oleh tim; jangan melakukan training ulang dengan konfigurasi berbeda hanya untuk menjalankan dashboard.

### 2. Menjalankan dashboard

Website Netlify langsung menampilkan data realtime selama program inferensi di laptop berjalan dan menulis ke Firebase. Tidak perlu login.

Untuk menjalankan dari laptop (dan mengaktifkan tombol kontrol ESP32):

```powershell
python -m http.server 4173 --bind 127.0.0.1 --directory app/api_ui
```

Buka `http://127.0.0.1:4173/`, lalu di tab **Kontrol & Koneksi** isi alamat IP ESP32 dan tekan **Simpan**. Laptop dan ESP32 harus berada di Wi-Fi yang sama.

### 3. Menjalankan backend lokal (opsional)

Siapkan `.env` secara privat:

```powershell
Copy-Item .env.example .env
```

Isi konfigurasi Firebase dan path kredensial Service Account secara lokal, tidak melalui README atau GitHub. Sesuaikan `FRONTEND_ORIGIN` untuk origin frontend yang digunakan. Setelah dependensi dan modul model lengkap, jalankan:

```powershell
python -m app.api_backend.main
```

Buka `http://127.0.0.1:8000/health` untuk memeriksa apakah Flask merespons. Respons ini tidak membuktikan bahwa MQTT maupun ML berjalan. Endpoint yang membutuhkan akun operator menggunakan Bearer ID Token.

### 4. Menjalankan inferensi aktual (setelah source operasional diterima)

Minta firmware v1.1.0, worker `inferensi.py`, modul `dua_tahap.py`, dependensi, serta contoh struktur Firebase dari tim Hardware dan ML. Tempatkan sesuai struktur proyek yang disepakati, lalu jalankan worker sesuai panduan tim. Worker harus dapat memuat Joblib, subscribe MQTT, menulis CSV lokal, dan mengirim keluaran ke Firebase. Jangan menggunakan `scripts/hardware_gateway.py` versi lama sebagai pengganti worker final, karena script tersebut menulis snapshot HTTP ke root lama.

Tidak diperlukan retraining untuk demonstrasi apabila artefak final sudah dapat dimuat. Apabila melakukan reproduksi eksperimen, gunakan dataset asli, definisi model, split sesi, dan versi library yang sama. `src/train.py` masih berisi pipeline pemilihan model satu tahap dan dapat menimpa `artifacts/model.joblib`; jangan menjalankannya untuk mengganti model dua tahap tanpa revisi dan konfirmasi tim ML.

### 5. Deployment Netlify

Netlify hanya menyajikan folder frontend, bukan seluruh repository sebagai halaman publik.

| Build setting | Nilai |
| --- | --- |
| Base directory | Root repository |
| Build command | Kosong |
| Publish directory | `app/api_ui` |
| Framework | Static HTML/CSS/JavaScript |
| Branch | Branch yang dipilih untuk rilis |

Konfigurasi tersebut sudah tersedia pada `netlify.toml`, termasuk Content-Security-Policy yang hanya mengizinkan koneksi ke Firebase Realtime Database. Sebelum deploy, pastikan Security Rules tetap `".write": false` dan publik hanya membaca `sumbatan/`. Setiap push ke branch rilis akan dideploy ulang otomatis oleh Netlify.

## Keamanan, Privasi, dan Pengaman Sistem

- Dashboard monitoring tidak mengirim perintah untuk mengaktifkan pompa atau menggerakkan pintu.
- Pengaman luap dan keputusan keselamatan harus berada di ESP32, independen dari Python, model, broker, dan dashboard. Verifikasi fisik dilakukan oleh tim Hardware.
- Broker publik port 1883 tidak memiliki TLS; jangan mengirim kredensial, data sensitif, atau perintah aktuator. Status prediksi pada MQTT belum menjadi input pengendalian ESP32.
- Jangan memasukkan password Wi-Fi, password Firebase, Service Account JSON, private key, token autentikasi atau refresh token ke repository.
- Firebase Web API key yang memang dibuat untuk Firebase umumnya merupakan konfigurasi klien, bukan kredensial Admin; batasi penggunaannya sesuai kebutuhan. Security Rules dan autentikasi tetap menentukan izin akses data.
- Database tidak dibuka untuk penulisan publik. Akun dashboard hanya diberi akses baca yang diperlukan; worker menggunakan identitas dengan izin yang sesuai. Rules aktual tidak tersedia dalam ZIP v3 dan harus diverifikasi melalui Firebase Console.
- Simpan dataset primer asli dan CSV operasional secara terpisah, jangan menimpa rekaman dengan fitur atau prediksi.
- Jangan menyajikan hasil demo atau data contoh sebagai pengukuran perangkat.
- Pastikan file, notebook, data eksperimen, nama anggota, dan materi dosen yang akan dipublikasikan telah mendapat persetujuan pemiliknya. Tidak ada NIM atau kredensial yang perlu ditambahkan pada README.

Pengecekan sebelum commit:

```powershell
git check-ignore -v .env .venv/
git ls-files -- .env .venv/ secrets/
git add --dry-run .
```

Jalankan dari repository Git. Perintah kedua seharusnya tidak menampilkan file sensitif yang terlacak. Periksa juga JSON kredensial dengan nama lain, notebook dan output-nya, firmware, CSV lokal, serta file cache. Jangan mempublikasikan `.git` history lama yang mengandung rahasia; jika kredensial pernah terunggah, cabut/ganti kredensial dan bersihkan riwayat sesuai prosedur GitHub.

## Pengujian dan Status Integrasi

Hasil pemeriksaan statis ZIP v3 (13 Desember 2026):

| Pemeriksaan | Hasil |
| --- | --- |
| Integritas ZIP (CRC) | Lulus; 69 file non-direktori |
| Sintaks Python | 22 file berhasil diparse |
| Sintaks JavaScript | 8 file `.js`/`.mjs` lulus `node --check` |
| JSON/notebook | 5 file berhasil diparse |
| JavaScript unit test | 2 file test gagal karena masih mengimpor fungsi frontend lama |
| Python unit test terbaru | Belum dijalankan dalam audit ini; tes lama masih mengasumsikan ML dinonaktifkan |
| Pemuatan model dua tahap | Belum dapat diverifikasi; modul `dua_tahap.py` tidak tersedia |
| Kredensial | `.env` dan `.venv` sudah tidak ada; pemindaian pola umum tidak menemukan private key atau token aktif yang tertanam |
| Kompilasi firmware v1.1.0 | Belum diuji; source yang tersedia masih v1.0.2 |
| Firebase realtime / REST API | Belum diverifikasi menggunakan akun dan database aktual |
| Deployment Netlify | Belum diverifikasi |

### Checklist sinkronisasi sebelum rilis final

| File / komponen | Tindakan |
| --- | --- |
| `hardware/Deteksi_Sumbatan/Deteksi_Sumbatan.ino` | Ganti dengan firmware MQTT v1.1.0 sesuai diagram, tanpa kredensial. |
| Worker `inferensi.py` aktual | Masukkan source subscriber, alarm, CSV, dan penulisan Firebase dari tim ML. |
| `dua_tahap.py` | Tambahkan modul dengan import path yang kompatibel dengan Joblib. |
| `artifacts/` dan `src/train.py` | Pastikan training dan metadata merepresentasikan model dua tahap; jangan menimpa artefak final tanpa sengaja. |
| `requirements.txt` | Lengkapi dan verifikasi versi dependensi runtime. |
| `app/api_ui/config.js` | Sudah membaca `sumbatan/8B7B8AC8/terkini`, `riwayat`, `kejadian`; ubah hanya bila ID perangkat atau database berganti. |
| `firebase_client.py`, backend `config.py`, `main.py` | Selaraskan root dan endpoint jika REST API digunakan. |
| `.gitignore` / isi staging | Pastikan cache `__pycache__`, rekaman CSV lokal, kredensial dan data privat tidak ikut. |
| `firebase/database.example.json`, dokumentasi frontend, data dictionary | Perbarui kontrak lama berdasarkan data producer aktual. |
| `tests/` | Uji frontend: `node --test tests/firebase-source.test.mjs`. Sesuaikan uji Python dengan model dua tahap. |

## Pembagian Tanggung Jawab

| Divisi | Tanggung jawab |
| --- | --- |
| Hardware | Perancangan mekanik/elektronik, kalibrasi sensor, firmware ESP32, aktuator, telemetri MQTT dan pengaman lokal. |
| Machine Learning | Protokol eksperimen bersama Hardware, data primer, pengolahan, pelatihan/evaluasi, model dua tahap, worker MQTT, serta pengiriman keluaran inferensi ke Firebase. |
| Software | Konfigurasi Firebase dan autentikasi, kontrak data, frontend monitoring, backend Flask jika diperlukan, deployment dan pengujian integrasi, serta pengamanan repository. |
| Seluruh anggota | Pengambilan data, pencatatan sesi, validasi sistem dan dokumentasi akademik. |

## Keterbatasan dan Pengembangan Selanjutnya

AquaFlow merupakan prototipe miniatur yang diuji pada kondisi terkontrol, bukan sistem drainase skala nyata. Model tidak diklaim mampu mendeteksi seluruh bentuk sumbatan, terutama sumbatan sebagian yang tidak menimbulkan perubahan level yang dapat dibedakan. Jumlah uji langsung model dua tahap masih terbatas dan hasil antar sesi bervariasi.

Proses inferensi membutuhkan koneksi aktif dan worker yang tetap berjalan. Firebase yang tersambung tidak otomatis membuktikan hardware atau MQTT sehat. Pengujian akhir harus memeriksa data kedaluwarsa, sensor invalid, koneksi terputus, restart perangkat, konsistensi timestamp, label, dan keandalan pengaman lokal.

Pengembangan selanjutnya difokuskan pada penyelarasan source operasional dengan repository, penambahan dataset sumbatan pada debit besar, verifikasi model baru, pembatasan akses database, pengujian end-to-end, dan deployment dashboard Netlify.

## Referensi dan Dokumentasi

- Notebook eksperimen: [`notebooks/ML_Deteksi_Sumbatan.ipynb`](notebooks/ML_Deteksi_Sumbatan.ipynb)
- Metadata model: [`artifacts/metadata.json`](artifacts/metadata.json)
- Source ekstraksi fitur: [`src/features.py`](src/features.py)
- Dokumentasi frontend: [`app/api_ui/README.md`](app/api_ui/README.md) (masih perlu sinkronisasi path terbaru)
- Dokumentasi pengujian fondasi: [`docs/hasil_uji_tahap_1.md`](docs/hasil_uji_tahap_1.md)
- Proposal proyek dan diagram integrasi final tim Hardware/ML (dokumen kelompok, tidak disertakan dalam ZIP v3).
- [Firebase Realtime Database](https://firebase.google.com/docs/database)
- [Firebase API keys](https://firebase.google.com/docs/projects/api-keys)
- [PythonAnywhere free accounts](https://help.pythonanywhere.com/pages/FreeAccountsFeatures/)
- [PythonAnywhere always-on tasks](https://help.pythonanywhere.com/pages/AlwaysOnTasks/)
- [MQTTX](https://mqttx.app/)
- [Scikit-learn](https://scikit-learn.org/)
- [Netlify Documentation](https://docs.netlify.com/)

---

AquaFlow — Proyek akademik UAS IoT & Machine Learning, Universitas Pendidikan Indonesia, 2026. Penggunaan kode dan data oleh pihak lain mengikuti persetujuan kelompok dan ketentuan publikasi yang berlaku. Snapshot v3 belum memuat lisensi distribusi; publikasi repository tidak otomatis memberikan lisensi penggunaan ulang.
