// Menyusun "cerita" dari data: keadaan saat ini, judul halaman, dan babak-babak dari riwayat.
// Tanpa DOM, supaya bisa diuji dengan node --test.
import {freshness} from './data-model.js?v=4.0';

const num = v => typeof v === 'number' && Number.isFinite(v);
export const angka = (v, d = 1) => num(v) ? v.toLocaleString('id-ID', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
export const jam = t => num(t) ? new Date(t).toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'}).replace(':', '.') : '—';
export function durasi(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return `${Math.max(1, Math.round(ms / 1000))} detik`;
  if (m < 60) return `${m} menit`;
  const j = Math.floor(m / 60), s = m % 60;
  return s ? `${j} jam ${s} menit` : `${j} jam`;
}
const median = a => { const v = a.filter(num).sort((x, y) => x - y); if (!v.length) return null; const i = v.length >> 1; return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2; };

// ---------- keadaan saat ini ----------
// memuat | terputus | kosong | inferensi_berhenti | esp_berhenti | nonaktif | mengumpulkan | sensor
// | tersumbat (alarm menyala) | curiga (model bilang tersumbat, alarm belum) | aliran | normal
export function keadaanSekarang(s, staleMs, now = Date.now()) {
  if (s.connected === null && !s.latest) return 'memuat';
  if (!s.latest || !s.system) return s.connected === false ? 'terputus' : 'kosong';
  if (freshness(s.system, staleMs, now) !== 'fresh') return s.connected === false ? 'terputus' : 'inferensi_berhenti';
  const st = s.system.status;
  if (st === 'data_kedaluwarsa' || freshness(s.latest, staleMs, now) !== 'fresh') return 'esp_berhenti';
  if (st === 'sistem_tidak_aktif') return 'nonaktif';
  if (st === 'sensor_tidak_valid') return 'sensor';
  if (st === 'mengumpulkan_data' || !s.prediction) return 'mengumpulkan';
  if (s.system.alarm) return 'tersumbat';
  return {TERSUMBAT: 'curiga', ALIRAN_MASUK_TINGGI: 'aliran', NORMAL: 'normal'}[s.prediction.label] || 'mengumpulkan';
}
export const LIVE = new Set(['tersumbat', 'curiga', 'aliran', 'normal', 'mengumpulkan', 'nonaktif', 'sensor']);
export const MASALAH = new Set(['tersumbat', 'curiga']);

// Kalimat utama halaman untuk tiap keadaan.
export function judul(k, s, now = Date.now()) {
  const r = s.latest || {}, h = r.upstreamCm, b = r.downstreamCm;
  const sejak = num(s.system?.beruntun) && s.system.beruntun > 0 ? now - s.system.beruntun * 1000 : null;
  const pukul = `Pukul ${jam(now)}`;
  const terakhir = r.timestamp ? `Angka terakhir pukul ${jam(r.timestamp)}.` : '';
  switch (k) {
    case 'tersumbat': return {kicker: `${pukul} · tersumbat${sejak ? ` sejak ${jam(sejak)}` : ''}`,
      judul: 'Sampah menahan air di depan saringan.',
      lead: `Air di depan saringan naik sampai ${angka(h)} cm. Di belakangnya tinggal ${angka(b)} cm. Saat aliran lancar, dua angka itu hampir sama.`};
    case 'curiga': return {kicker: `${pukul} · diawasi`,
      judul: 'Air mulai tertahan di depan saringan.',
      lead: `Depan ${angka(h)} cm, belakang ${angka(b)} cm. Model membaca tanda sumbatan; alarm menyala bila bertahan 5 detik.`};
    case 'aliran': return {kicker: `${pukul} · debit tinggi`,
      judul: 'Debit sedang tinggi, air tetap mengalir.',
      lead: `Air masuk ${angka(r.inletLpm, 2)} L/menit. Depan saringan ${angka(h)} cm, belakang ${angka(b)} cm. Kedua sisi naik bersama, jadi ini bukan sumbatan.`};
    case 'normal': return {kicker: `${pukul} · normal`,
      judul: 'Air mengalir lancar melewati saringan.',
      lead: `Depan saringan ${angka(h)} cm, belakang ${angka(b)} cm. Selisihnya kecil, tidak ada yang menahan air.`};
    case 'mengumpulkan': return {kicker: `${pukul} · bersiap`,
      judul: 'Alat baru mulai membaca saluran.',
      lead: 'Model menunggu 10 detik data berturut-turut sebelum menilai. Angka sensor di bawah sudah langsung.'};
    case 'nonaktif': return {kicker: `${pukul} · pemantauan berhenti`,
      judul: 'Alat sedang tidak memantau.',
      lead: 'Alat tidak dalam mode otomatis, jadi model tidak menilai keadaan saluran. Angka sensor tetap masuk.'};
    case 'sensor': return {kicker: `${pukul} · sensor`,
      judul: 'Sensor memberi angka yang tidak masuk akal.',
      lead: 'Tinggi air di luar 0 sampai 12 cm atau debit tidak terbaca. Model menunda penilaian sampai angkanya wajar lagi.'};
    case 'esp_berhenti': return {kicker: `Data berhenti${r.timestamp ? ` pukul ${jam(r.timestamp)}` : ''}`,
      judul: 'Alat di saluran berhenti mengirim data.',
      lead: `Halaman ini tidak tahu keadaan saluran sekarang. ${terakhir}`};
    case 'inferensi_berhenti': return {kicker: `Pembaruan terakhir pukul ${jam(s.system.timestamp)}`,
      judul: 'Data tidak diperbarui.',
      lead: `Program pembaca di laptop berhenti, sehingga tidak ada angka baru. ${terakhir}`};
    case 'terputus': return {kicker: 'Tidak terhubung',
      judul: 'Halaman belum bisa membaca data.',
      lead: s.errors?.terkini ? `Penyebab: ${s.errors.terkini}.` : 'Koneksi ke database terputus. Halaman mencoba lagi otomatis.'};
    case 'kosong': return {kicker: 'Terhubung',
      judul: 'Belum ada data dari saluran.',
      lead: 'Database terhubung tetapi masih kosong. Data muncul setelah alat dan program pembaca dinyalakan.'};
    default: return {kicker: 'Menghubungkan', judul: 'Membaca keadaan saluran.', lead: 'Sebentar, data sedang diambil.'};
  }
}

// Langkah untuk orang yang membaca halaman.
export function langkah(k) {
  switch (k) {
    case 'tersumbat': return [
      ['Datangi saringan titik 01.', 'Air di depan saringan bisa naik lagi; pompa berhenti sendiri bila mencapai 8,5 cm.'],
      ['Angkat sampah yang menyangkut', 'dari sisi depan saringan, mulai dari bagian bawah.'],
      ['Lihat halaman ini.', 'Bila sumbatan hilang, kedua permukaan air kembali sejajar dan status berubah menjadi normal dalam sekitar 15 detik.']];
    case 'curiga': return [
      ['Belum perlu bergerak.', 'Tunggu beberapa detik. Alarm baru menyala bila tanda sumbatan bertahan.'],
      ['Siapkan petugas', 'bila permukaan depan terus naik sementara belakang turun.']];
    case 'aliran': return [
      ['Tidak ada yang perlu dibersihkan.', 'Debit tinggi membuat kedua sisi naik bersama.'],
      ['Perhatikan selisihnya.', 'Bila depan tetap tinggi sementara belakang turun, itu tanda sampah mulai menyangkut.']];
    case 'normal': return [['Tidak ada yang perlu dilakukan.', 'Halaman ini akan berubah sendiri bila ada sumbatan.']];
    case 'mengumpulkan': return [['Tunggu sekitar 10 detik.', 'Penilaian pertama muncul setelah datanya cukup.']];
    case 'nonaktif': return [['Untuk operator:', 'tekan START di bagian Alat (atau di halaman ESP32) agar pemantauan berjalan lagi.']];
    case 'sensor': return [
      ['Untuk operator:', 'periksa sensor ultrasonik dan sensor aliran, termasuk kabelnya.'],
      ['Pastikan tidak ada benda', 'di bawah sensor ultrasonik selain permukaan air.']];
    case 'esp_berhenti': return [
      ['Untuk operator:', 'periksa daya alat dan sambungan Wi-Fi.'],
      ['Bila alat menyala,', 'periksa koneksi alat ke broker MQTT.']];
    case 'inferensi_berhenti': return [['Untuk operator:', 'jalankan lagi program pembaca di laptop (MULAI.bat) dan pastikan laptop tersambung internet.']];
    case 'terputus': return [['Periksa internet perangkat ini.', 'Pemblokir iklan atau jaringan kampus kadang menutup akses ke database.']];
    default: return [];
  }
}

// ---------- babak dari riwayat ----------
export function gabung(history, predictionHistory) {
  const kelas = new Map(predictionHistory.map(p => [p.timestamp, p.label]));
  return history.map(r => ({t: r.timestamp, hulu: r.upstreamCm, hilir: r.downstreamCm, qin: r.inletLpm, qout: r.outletLpm,
    status: r.hardwareCondition, kelas: kelas.get(r.timestamp) || null, alarm: r.alarm === true, valid: r.sensorValid}));
}
function kunci(r) {
  if (r.status === 'ok' && r.kelas) return r.kelas;
  if (r.status === 'sistem_tidak_aktif') return 'NONAKTIF';
  if (r.status === 'sensor_tidak_valid') return 'SENSOR';
  if (r.status === 'data_kedaluwarsa') return 'TERPUTUS';
  return null; // mengumpulkan_data dan status lain ikut babak di sekitarnya
}
const ringkas = (k, rows, mulai, selesai) => ({kunci: k, mulai, selesai, n: rows.length,
  hulu: median(rows.map(r => r.hulu)), hilir: median(rows.map(r => r.hilir)), qin: median(rows.map(r => r.qin)),
  alarmPada: rows.find(r => r.alarm)?.t ?? null, rows});

export function babak(rows, {gapMs = 15000, minRows = 3} = {}) {
  const segs = [];
  let cur = null;
  const tutup = () => { if (cur) segs.push(cur); cur = null; };
  rows.forEach((r, i) => {
    if (i && r.t - rows[i - 1].t > gapMs) { tutup(); segs.push({kunci: 'TERPUTUS', mulai: rows[i - 1].t, selesai: r.t, rows: []}); }
    const k = kunci(r);
    if (cur && (k === null || k === cur.kunci || (cur.kunci === null))) { if (cur.kunci === null) cur.kunci = k; cur.rows.push(r); cur.selesai = r.t; return; }
    tutup(); cur = {kunci: k, mulai: r.t, selesai: r.t, rows: [r]};
  });
  tutup();
  // babak yang terlalu pendek (riak sesaat) digabung ke babak sebelumnya
  const bersih = [];
  for (const s of segs) {
    const pendek = s.kunci !== 'TERPUTUS' && s.rows.length < minRows;
    const prev = bersih.at(-1);
    if (s.kunci === null && prev) { prev.rows.push(...s.rows); prev.selesai = s.selesai; continue; }
    if (pendek && prev && prev.kunci !== 'TERPUTUS') { prev.rows.push(...s.rows); prev.selesai = s.selesai; continue; }
    if (prev && prev.kunci === s.kunci && s.kunci !== 'TERPUTUS') { prev.rows.push(...s.rows); prev.selesai = s.selesai; continue; }
    bersih.push({...s, rows: [...s.rows]});
  }
  return bersih.filter(s => s.kunci !== null).map(s => ringkas(s.kunci, s.rows, s.mulai, s.selesai));
}

export function teksBabak(s, prev, now = Date.now(), terakhir = false) {
  const h = angka(s.hulu), b = angka(s.hilir);
  switch (s.kunci) {
    case 'TERSUMBAT': return {judul: 'Sampah menyangkut', isi: `Depan ${h} cm, belakang ${b} cm.` +
      (s.alarmPada ? ` Alarm menyala ${Math.max(0, Math.round((s.alarmPada - s.mulai) / 1000))} detik kemudian.` : ' Alarm belum menyala.')};
    case 'ALIRAN_MASUK_TINGGI': return {judul: 'Debit naik', isi: `Depan ${h} cm, belakang ${b} cm. Kedua sisi naik bersama, bukan sumbatan.`};
    case 'NORMAL': return {judul: !prev ? 'Aliran normal' : prev.kunci === 'TERSUMBAT' ? 'Saringan bersih lagi' : 'Kembali normal',
      isi: `Air ${h} cm di depan dan ${b} cm di belakang saringan.`};
    case 'NONAKTIF': return {judul: 'Pemantauan berhenti', isi: 'Alat tidak dalam mode otomatis; model tidak menilai.'};
    case 'SENSOR': return {judul: 'Sensor terganggu', isi: 'Angka sensor di luar batas wajar.'};
    case 'TERPUTUS': return {judul: 'Data terputus', isi: `Tidak ada data selama ${durasi((terakhir ? now : s.selesai) - s.mulai)}.`};
    default: return {judul: 'Status lain', isi: ''};
  }
}
