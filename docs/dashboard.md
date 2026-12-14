# Dashboard AquaFlow (app/api_ui)

Dashboard membaca hasil `ml/inferensi.py` dari Firebase Realtime Database secara realtime, dan bisa mengirim perintah ke ESP32 bila dibuka dari laptop di Wi-Fi yang sama.

## Susunan file

| File | Isi |
| --- | --- |
| `config.js` | Alamat database, ID perangkat, batas riwayat |
| `firebase-source.js` | Membaca `terkini` (realtime), `riwayat`, `kejadian` lewat REST, hanya baca |
| `data-model.js` | Validasi dan normalisasi data |
| `cerita.js` | Menentukan keadaan saat ini, kalimat judul, langkah petugas, dan babak dari riwayat (tanpa DOM, diuji di `tests/cerita.test.mjs`) |
| `gambar.js` | SVG potongan saluran, gambar kecil babak, dan grafik bernomor babak |
| `esp32-control.js` | Kirim perintah ke `/api/cmd` ESP32 |
| `app.js` | Menyusun halaman dan memperbarui tiap detik |

## Sumber data

Dashboard hanya **membaca** path berikut lewat REST API Firebase (tanpa login, tanpa kunci):

| Path | Isi | Cara dibaca |
| --- | --- | --- |
| `sumbatan/<device>/terkini` | sensor, status perangkat, prediksi, alarm, nama model | realtime (Server-Sent Events) |
| `sumbatan/<device>/riwayat` | 1 record tiap 5 detik | diambil tiap 5 detik, 720 record terakhir |
| `sumbatan/<device>/kejadian` | perubahan status, prediksi, alarm | diambil tiap 5 detik, 200 record terakhir |

Aturan database yang dipakai (publik hanya boleh membaca `sumbatan/`, tidak ada yang boleh menulis dari browser):

```json
{"rules": {".read": false, ".write": false, "sumbatan": {".read": true, ".write": false}}}
```

Alamat database dan ID perangkat diatur di `app/api_ui/config.js`.

## Kontrol ESP32

Bagian **Alat → Kendali alat** mengirim `START`, `STOP`, `RESET`, pompa, dan pintu ke `http://<IP ESP32>/api/cmd`.

- Browser **memblokir** permintaan `http://` dari halaman `https://`. Jadi di website Netlify, tombol kontrol dimatikan dan diganti tombol **Buka halaman ESP32** (halaman kontrol bawaan firmware). Ini hanya berfungsi bila HP/laptop ada di Wi-Fi yang sama dengan ESP32.
- Supaya tombol kontrol di dashboard aktif, buka dashboard dari laptop lewat `http`:

```bat
python -m http.server 4173 --bind 127.0.0.1 --directory app/api_ui
```

lalu buka `http://127.0.0.1:4173`, isi alamat IP ESP32 (terlihat di Serial Monitor), dan tekan **Simpan**. Alamat hanya disimpan di browser itu.

Firmware tidak mengirim header CORS, sehingga balasan ESP32 tidak bisa dibaca. Hasil perintah terlihat dari data Firebase (mode, pompa, pintu) dalam 1–2 detik. Pengaman luap di ESP32 tetap bekerja apa pun perintahnya.

## Yang sengaja tidak ada di website

- Login, kunci service account, atau token apa pun.
- Alamat broker MQTT dan nama topik (broker publik tanpa password; mencantumkannya memudahkan orang mengirim data palsu).
- Mode simulasi dan data contoh.
- Alamat IP perangkat (diisi sendiri oleh pengguna di browsernya).

## Uji

```bat
node --test tests/firebase-source.test.mjs tests/cerita.test.mjs
```
