// Pengaturan dashboard. Hanya alamat publik; jangan menaruh kunci service account atau password di sini.
export const config = Object.freeze({
  deviceId: '8B7B8AC8',
  // Realtime Database yang diisi oleh ml/inferensi.py. Aturan database: publik hanya boleh MEMBACA path sumbatan/.
  databaseURL: 'https://iotxml-687fd-default-rtdb.asia-southeast1.firebasedatabase.app',
  historyLimit: 720,   // riwayat ditulis tiap 5 detik -> 720 record = 1 jam terakhir
  logLimit: 200,       // jumlah log kejadian terakhir yang dimuat
  pollMs: 5000,        // jarak pengambilan riwayat dan log baru
  staleAfterMs: 15000, // data dianggap kedaluwarsa bila lebih tua dari ini
});
