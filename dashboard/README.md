# Dashboard "Penjaga Saluran"

Satu file `index.html`. Buka langsung di browser (klik dua kali) -> **mode demo** memutar rekaman sesi 08
beserta prediksi model terlatih. Isi `firebaseConfig` di bagian atas script -> **mode langsung** membaca
Firebase Realtime Database yang ditulis oleh `ml/inferensi.py`.

## Menyambungkan ke Firebase
1. Firebase Console > Project settings > Your apps > tambah **Web app** > salin `firebaseConfig`
   (apiKey, authDomain, databaseURL, projectId, appId) ke `index.html`. Nilai ini memang publik, aman ditaruh di halaman.
2. Realtime Database > Rules > tempel isi `database.rules.json` (dashboard hanya BISA MEMBACA;
   yang menulis hanya `ml/inferensi.py` lewat kunci service account, yang tidak terkena aturan ini).
3. Jalankan `python ml/inferensi.py --db-url <URL database>` lalu buka `index.html`.

## Isi dashboard (syarat UAS)
- Nilai sensor & satuan, waktu data terakhir, penanda data kedaluwarsa (> 5 s)
- Prediksi ML + keyakinan, alarm sumbatan (5 detik berturut-turut)
- Status perangkat, mode alat (AUTO/STOP/ALARM), status koneksi
- Riwayat level (grafik) dan log kejadian
- Gamifikasi: "Kalahkan AI", bar kesehatan saluran, lencana, respons alarm

## Memperbarui data demo
`python ml/buat_data_demo.py 08` lalu jalankan `python dashboard/rakit.py` (menyisipkan JSON ke index.html).
