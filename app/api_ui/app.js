// AquaFlow v4: halaman bercerita yang digerakkan data Firebase (hanya baca) dan kendali ESP32 di Wi-Fi yang sama.
import {config} from './config.js?v=4.0';
import {LABELS} from './data-model.js?v=4.0';
import {createFirebaseSource} from './firebase-source.js?v=4.0';
import {bisaKontrolLangsung, hostValid, hostTersimpan, simpanHost, kirim} from './esp32-control.js?v=4.0';
import {keadaanSekarang, judul, langkah, gabung, babak, teksBabak, angka, jam, durasi, LIVE, MASALAH} from './cerita.js?v=4.0';
import {potongan, mini, grafik} from './gambar.js?v=4.0';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const num = v => typeof v === 'number' && Number.isFinite(v);
const el = (tag, cls, teks) => { const e = document.createElement(tag); if (cls) e.className = cls; if (teks != null) e.textContent = teks; return e; };
const tanggalJam = t => num(t) ? new Date(t).toLocaleString('id-ID', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit'}) : '—';
const pct = v => num(v) ? `${angka(v * 100, 0)}%` : '—';
const blank = () => ({latest: null, history: [], prediction: null, predictionHistory: [], logs: [], health: null, system: null, connected: null, errors: {}, reads: {}});
const sempit = matchMedia('(max-width: 640px)');

let state = blank(), rentang = 60, hal = 0, toastTimer, yLama = null;

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('tampil'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('tampil'), 3000); }

// ---------- bagian atas: judul dan potongan saluran ----------
function hero(k) {
  const r = state.latest || {}, j = judul(k, state), masalah = MASALAH.has(k), live = LIVE.has(k);
  document.body.classList.toggle('masalah', masalah);
  $('#bar-sinyal').hidden = k !== 'tersumbat';
  $('#kicker').textContent = j.kicker; $('#judul').textContent = j.judul; $('#lead').textContent = j.lead;
  document.title = `${k === 'tersumbat' ? 'Tersumbat' : k === 'normal' ? 'Normal' : k === 'aliran' ? 'Debit tinggi' : 'AquaFlow'} · AquaFlow`;

  // pita jujur bila angka yang tampil bukan angka langsung
  const pita = !live && r.timestamp ? `Data tidak diperbarui sejak ${jam(r.timestamp)} (${durasi(Date.now() - r.timestamp)} lalu). Gambar dan angka di halaman ini adalah keadaan terakhir.`
    : k === 'terputus' ? 'Halaman belum terhubung ke database. Mencoba lagi otomatis.' : '';
  $('#pita').hidden = !pita; $('#pita-teks').textContent = pita;

  const tinggiTampil = num(r.upstreamCm) && num(r.downstreamCm) && r.sensorValid !== false;
  const o = {hulu: tinggiTampil ? r.upstreamCm : null, hilir: tinggiTampil ? r.downstreamCm : null, sampah: k === 'tersumbat', sorot: masalah,
    redup: !live || k === 'nonaktif', sempit: sempit.matches,
    label: tinggiTampil ? `Potongan samping saluran: depan saringan ${angka(r.upstreamCm)} cm, belakang ${angka(r.downstreamCm)} cm${k === 'tersumbat' ? ', sampah menyangkut di saringan' : ''}.` : 'Potongan samping saluran tanpa angka sensor.'};
  const wadah = $('#potongan');
  wadah.innerHTML = potongan(o);
  // permukaan air bergeser halus dari posisi sebelumnya ke posisi baru
  const muka = [...wadah.querySelectorAll('.muka')];
  if (yLama && muka.length === 2) {
    muka.forEach((g, i) => { g.style.transition = 'none'; g.style.transform = `translateY(${yLama[i]}px)`; });
    wadah.getBoundingClientRect();
    muka.forEach(g => { g.style.transition = ''; g.style.transform = `translateY(${g.dataset.y}px)`; });
  }
  yLama = muka.length === 2 ? muka.map(g => g.dataset.y) : null;
  $('#potongan-ket').textContent = tinggiTampil
    ? `Potongan samping saluran, digambar sesuai skala dari angka sensor pukul ${jam(r.timestamp)}. Debit masuk ${angka(r.inletLpm, 2)} L/menit, keluar ${angka(r.outletLpm, 2)} L/menit.`
    : r.sensorValid === false ? 'Angka tinggi air tidak valid, jadi permukaan air tidak digambar.' : '';
  const ajak = $('#ajakan');
  ajak.hidden = !masalah;
  if (masalah) { ajak.replaceChildren(el('b', null, k === 'tersumbat' ? 'Untuk petugas kebersihan: ' : 'Sedang diawasi: '), document.createTextNode(k === 'tersumbat' ? 'angkat sampah di saringan titik 01. Langkahnya ada di bagian ' : 'belum perlu bergerak. Penjelasannya ada di bagian '), Object.assign(el('a', null, 'Tindakan'), {href: '#tindakan'}), document.createTextNode('.')); }
}

// ---------- kronologi ----------
function dalamRentang() {
  const akhir = Date.now(), awal = akhir - rentang * 60000;
  return {awal, akhir, rows: gabung(state.history, state.predictionHistory).filter(r => r.t >= awal && r.t <= akhir + 60000)};
}
function kronologi() {
  const {awal, akhir, rows} = dalamRentang();
  const semua = babak(rows);
  // babak terakhir dibiarkan terbuka sampai sekarang bila datanya masih mengalir
  if (semua.length && LIVE.has(keadaanSekarang(state, config.staleAfterMs))) semua.at(-1).selesai = Math.max(semua.at(-1).selesai, state.latest?.timestamp || 0);
  const daftar = semua.slice(-4), lewat = semua.length - daftar.length;
  const kata = ['Satu', 'Dua', 'Tiga', 'Empat'][daftar.length - 1];
  const teksRentang = rentang === 60 ? 'satu jam terakhir' : `${rentang} menit terakhir`;
  $('#judul-kronologi').textContent = daftar.length ? `${kata} babak dalam ${teksRentang}` : `Kronologi ${teksRentang}`;
  const ol = $('#babak'); ol.replaceChildren();
  if (!daftar.length) ol.append(el('li', 'kosong', state.errors.riwayat ? `Riwayat belum bisa dibaca: ${state.errors.riwayat}.` : 'Belum ada riwayat pada rentang ini. Babak muncul setelah alat berjalan beberapa menit.'));
  daftar.forEach((s, i) => {
    const prev = semua[lewat + i - 1], tb = teksBabak(s, prev, Date.now(), i === daftar.length - 1);
    const li = el('li', s.kunci === 'TERSUMBAT' ? 'sorot' : '');
    const div = el('div'); div.innerHTML = mini({...s, label: `${tb.judul}: ${tb.isi}`});
    li.append(el('div', 'no', `${i + 1} · ${jam(s.mulai)}`), div.firstElementChild, el('div', 'jdl', tb.judul), el('p', null, tb.isi));
    ol.append(li);
  });
  $('#legenda-babak').textContent = lewat ? `Angka di grafik sesuai nomor babak di atas. ${lewat} babak sebelumnya tidak ditampilkan.` : 'Angka di grafik sesuai nomor babak di atas.';
  $('#grafik').innerHTML = grafik(rows, daftar, {sempit: sempit.matches, mulai: Math.max(awal, rows[0]?.t ?? awal), selesai: akhir});
}
$$('[data-rentang]').forEach(b => b.onclick = () => {
  rentang = Number(b.dataset.rentang); hal = 0;
  $$('[data-rentang]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  kronologi(); data();
});

// ---------- bukti ----------
function bukti(k) {
  const r = state.latest || {}, p = state.prediction, sys = state.system, live = LIVE.has(k);
  const ada = num(r.upstreamCm) && num(r.downstreamCm) && r.sensorValid !== false, d = ada ? r.upstreamCm - r.downstreamCm : null;
  $('#selisih').textContent = ada ? `${angka(Math.abs(d))} cm` : '—';
  $('#selisih-teks').textContent = !ada ? 'Selisih tinggi air di depan dan di belakang saringan muncul saat kedua sensor terbaca.'
    : MASALAH.has(k) ? 'Selisih tinggi air di depan dan di belakang saringan. Saat aliran lancar, selisihnya mendekati 0 cm. Air masuk tetapi tertahan, jadi permukaan depan naik dan belakang turun.'
    : k === 'aliran' ? 'Selisih tinggi air di depan dan di belakang saringan. Debit tinggi menaikkan kedua sisi bersama, jadi selisihnya tetap kecil.'
    : `Selisih tinggi air di depan dan di belakang saringan${live ? '' : ' (angka terakhir)'}. Saat aliran lancar, selisihnya mendekati 0 cm; sumbatan membuatnya membesar.`;
  const wadah = $('#peluang'); wadah.replaceChildren();
  const prob = p?.probabilities || {};
  const urut = Object.keys(LABELS).map(kk => [kk, prob[kk]]).sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1));
  if (!p || !Object.keys(prob).length) {
    wadah.append(el('p', 'catatan', !p ? 'Belum ada hasil model. Model menilai saat alat dalam mode otomatis dan sensor valid.' : 'Peluang tiap keadaan belum tersedia.'));
  } else urut.forEach(([kk, v], i) => {
    const box = el('div', `peluang k-${kk}${i === 0 ? ' utama' : ''}`), baris = el('div', 'baris-p'), meter = el('div', 'meter'), isi = el('i');
    baris.append(el('span', null, LABELS[kk]), el('span', null, pct(v))); isi.style.width = `${num(v) ? v * 100 : 0}%`; meter.append(isi); box.append(baris, meter); wadah.append(box);
  });
  $('#model-teks').textContent = p && !live ? 'Hasil model terakhir, bukan keadaan saat ini.' : 'Model machine learning membaca 10 detik data terakhir, setiap detik, dan memilih satu dari tiga keadaan.';
  const dl = $('#model-rincian'); dl.replaceChildren();
  for (const [a, b] of [['Hasil', p ? LABELS[p.label] : '—'], ['Tersumbat beruntun', num(sys?.beruntun) ? `${sys.beruntun} detik` : '—'], ['Dinilai pukul', p ? new Date(p.timestamp).toLocaleTimeString('id-ID') : '—'], ['Model', sys?.model || '—']]) dl.append(el('dt', null, a), el('dd', null, b));
}

// ---------- tindakan ----------
function tindakan(k) {
  const ol = $('#langkah'); ol.replaceChildren();
  $('#judul-tindakan').textContent = k === 'tersumbat' ? 'Yang perlu dilakukan petugas' : 'Yang perlu dilakukan';
  const daftar = langkah(k);
  if (!daftar.length) ol.append(el('li', null, 'Tunggu sampai data terbaca.'));
  for (const [b, t] of daftar) { const li = el('li'), p = el('p'); p.append(el('b', null, b), document.createTextNode(` ${t}`)); li.append(p); ol.append(li); }
}

// ---------- catatan data ----------
const KEADAAN_BARIS = {TERSUMBAT: 'Tersumbat', NORMAL: 'Normal', ALIRAN_MASUK_TINGGI: 'Aliran tinggi'};
const STATUS_BARIS = {mengumpulkan_data: 'Mengumpulkan data', sensor_tidak_valid: 'Sensor tidak valid', sistem_tidak_aktif: 'Tidak memantau', data_kedaluwarsa: 'Data berhenti'};
function barisTersaring() {
  const v = $('#saring').value;
  return dalamRentang().rows.filter(r => v === 'all' || (v === 'valid' && r.valid === true) || (v === 'invalid' && r.valid === false));
}
function data() {
  const rows = barisTersaring().reverse(), per = 15, total = Math.max(1, Math.ceil(rows.length / per));
  hal = Math.min(Math.max(hal, 0), total - 1);
  $('#data-ket').textContent = state.errors.riwayat ? `Riwayat belum bisa dibaca: ${state.errors.riwayat}.` : `Satu baris tiap 5 detik, dari database. ${rows.length} baris dalam rentang yang dipilih.`;
  const hitung = k => rows.filter(r => r.status === 'ok' && r.kelas === k).length;
  const rk = $('#ringkasan'); rk.replaceChildren();
  for (const [k, n] of [['NORMAL', 'normal'], ['ALIRAN_MASUK_TINGGI', 'aliran tinggi'], ['TERSUMBAT', 'tersumbat']]) { const s = el('span'); s.append(el('b', null, String(hitung(k))), document.createTextNode(`baris ${n}`)); rk.append(s); }
  const tb = $('#riwayat'); tb.replaceChildren();
  const view = rows.slice(hal * per, hal * per + per);
  if (!view.length) { const tr = el('tr'), td = el('td', null, 'Tidak ada riwayat pada rentang ini.'); td.colSpan = 7; tr.append(td); tb.append(tr); }
  for (const r of view) {
    const tr = el('tr'), keadaan = r.status === 'ok' ? KEADAAN_BARIS[r.kelas] || '—' : STATUS_BARIS[r.status] || r.status || '—';
    [tanggalJam(r.t), angka(r.hulu), angka(r.hilir), angka(r.qin, 2), angka(r.qout, 2)].forEach(v => tr.append(el('td', null, v)));
    tr.append(el('td', r.kelas === 'TERSUMBAT' && r.status === 'ok' ? 'tersumbat' : '', keadaan), el('td', r.alarm ? 'tersumbat' : '', r.alarm ? 'Ya' : '—'));
    tb.append(tr);
  }
  $('#hal-info').textContent = `Halaman ${hal + 1} dari ${total}`;
  $('#sebelum').disabled = hal === 0; $('#sesudah').disabled = hal + 1 >= total; $('#unduh').disabled = !rows.length;
  const logs = state.logs.filter(l => l.timestamp >= Date.now() - rentang * 60000).slice().reverse().slice(0, 100);
  $('#log-ket').textContent = state.errors.kejadian ? `Log belum bisa dibaca: ${state.errors.kejadian}.` : 'Dicatat saat status, hasil model, atau alarm berubah.';
  const ol = $('#log'); ol.replaceChildren();
  if (!logs.length) ol.append(el('li', null, 'Tidak ada kejadian pada rentang ini.'));
  for (const l of logs) { const li = el('li', /alarm/i.test(l.level) ? 'alarm' : ''), t = el('time', null, jam(l.timestamp)); t.dateTime = new Date(l.timestamp).toISOString(); li.append(t, el('span', null, l.message)); ol.append(li); }
}
$('#saring').onchange = () => { hal = 0; data(); };
$('#sebelum').onclick = () => { hal--; data(); }; $('#sesudah').onclick = () => { hal++; data(); };
$('#unduh').onclick = () => {
  const rows = barisTersaring(); if (!rows.length) return;
  const q = v => { let s = String(v ?? ''); if (/^[=+@\-\t\r]/.test(s) && typeof v === 'string') s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };
  const kolom = ['waktu_iso', 'level_hulu_cm', 'level_hilir_cm', 'flow_in_lpm', 'flow_out_lpm', 'sensor_valid', 'status', 'kelas', 'alarm'];
  const csv = [kolom.join(','), ...rows.map(r => [new Date(r.t).toISOString(), r.hulu, r.hilir, r.qin, r.qout, r.valid, r.status, r.kelas || '', r.alarm ? 1 : 0].map(q).join(','))].join('\r\n');
  const u = URL.createObjectURL(new Blob(['﻿', csv], {type: 'text/csv;charset=utf-8'})), a = el('a'); a.href = u; a.download = `aquaflow-riwayat-${Date.now()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
};

// ---------- alat ----------
function alat(k) {
  const r = state.latest || {}, sys = state.system, umur = s => num(s) ? `${durasi(Date.now() - s)} lalu` : '';
  const fbOk = state.connected === true, infOk = !!sys && !['inferensi_berhenti', 'terputus'].includes(k) && sys && k !== 'memuat', espOk = LIVE.has(k);
  const rantai = [
    ['Database (Firebase)', fbOk ? 'Terhubung' : state.connected === false ? 'Terputus' : 'Menghubungkan', fbOk ? 'Halaman mendengarkan perubahan secara langsung.' : state.errors.terkini || 'Mencoba menghubungkan.', state.connected === false],
    ['Program pembaca di laptop', infOk ? 'Berjalan' : sys ? 'Berhenti' : 'Belum ada data', infOk ? `Pembaruan terakhir ${umur(sys.timestamp)}.` : sys ? `Terakhir pukul ${jam(sys.timestamp)}. Jalankan MULAI.bat.` : 'Belum pernah menulis ke database.', !!sys && !infOk],
    ['Alat ESP32', espOk ? 'Mengirim data' : infOk ? 'Tidak mengirim' : 'Tidak diketahui', espOk ? `Mode ${r.hardwareMode || '—'}, sinyal Wi-Fi ${angka(r.wifiRssi, 0)} dBm.` : infOk ? 'Periksa daya dan Wi-Fi alat.' : 'Status alat dibaca lewat program pembaca.', infOk && !espOk],
  ];
  const ol = $('#rantai'); ol.replaceChildren();
  for (const [n, s, d, gagal] of rantai) { const li = el('li', gagal ? 'gagal' : ''); li.append(el('div', 'nm', n), el('div', 'st', s), el('p', null, d)); ol.append(li); }
  const kini = num(r.gateOpenPct) ? Math.round(100 - r.gateOpenPct) : null;
  $$('[data-sumbatan]').forEach(b => b.setAttribute('aria-pressed', String(kini !== null && Number(b.dataset.sumbatan) === kini)));
  $('#sumbatan-kini').textContent = kini === null ? '' : `Sekarang: sumbatan ${kini}%${LIVE.has(k) ? '' : ' (angka terakhir)'}.`;
  const unit = (v, u, d = 0) => num(v) ? `${angka(v, d)} ${u}` : '—';
  const dl = $('#perangkat'); dl.replaceChildren();
  for (const [a, b] of [['Mode', r.hardwareMode || '—'], ['Kondisi firmware', r.hardwareCondition || '—'], ['Pompa', unit(r.pumpDutyPct, '%')], ['Pintu air', unit(r.gateOpenPct, '% terbuka')],
    ['Sinyal Wi-Fi', unit(r.wifiRssi, 'dBm')], ['Menyala selama', num(r.uptimeSec) ? durasi(r.uptimeSec * 1000) : '—'], ['Data terakhir', r.timestamp ? new Date(r.timestamp).toLocaleTimeString('id-ID') : '—']]) {
    const d = el('div'); d.append(el('dt', null, a), el('dd', null, b)); dl.append(d);
  }
}

let host = hostTersimpan();
function kontrolUI() {
  const langsung = bisaKontrolLangsung(), ok = hostValid(host);
  $('#host').value = host;
  $$('[data-cmd],[data-kirim],[data-sumbatan]').forEach(b => { b.disabled = !langsung || !ok; });
  $('#kontrol-catatan').textContent = langsung
    ? (ok ? 'Perintah dikirim langsung ke ESP32. Perangkat ini dan ESP32 harus di Wi-Fi yang sama.' : 'Isi alamat IP ESP32 (terlihat di Serial Monitor) agar tombol bisa dipakai.')
    : 'Halaman ini dibuka lewat https, jadi browser tidak mengizinkan perintah ke alat di Wi-Fi lokal. Pakai tautan "Buka halaman ESP32" saat berada di Wi-Fi yang sama, atau buka dashboard dari laptop lewat http.';
  const a = $('#esp-buka'); a.hidden = !ok; if (ok) a.href = `http://${host}/`;
}
$('#form-host').onsubmit = e => {
  e.preventDefault(); const v = $('#host').value.trim(), g = $('#host-galat');
  if (!hostValid(v)) { g.hidden = false; g.textContent = 'Alamat belum benar. Contoh: 192.168.1.50'; return; }
  g.hidden = true; host = v; simpanHost(v); kontrolUI(); toast('Alamat ESP32 disimpan di browser ini.');
};
$('#host').oninput = () => { $('#host-galat').hidden = true; };
$('#pompa').oninput = e => { $('#pompa-out').textContent = `${e.target.value} %`; };
async function perintah(c, label) {
  const u = $('#kontrol-umpan'); u.textContent = `Mengirim ${label}…`;
  try { await kirim(host, c); u.textContent = `${label} terkirim pukul ${jam(Date.now())}. Perubahan terlihat di halaman ini dalam 1–2 detik.`; }
  catch (e) { u.textContent = `${label} gagal: ${e.name === 'TimeoutError' || e.name === 'TypeError' ? 'ESP32 tidak dapat dijangkau. Periksa alamat IP dan Wi-Fi.' : e.message}`; }
}
$$('[data-cmd]').forEach(b => b.onclick = () => perintah(b.dataset.cmd, b.textContent.trim()));
$$('[data-kirim]').forEach(b => b.onclick = () => { const v = $('#pompa').value; perintah(`pump=${v}`, `Pompa ${v} %`); });
// tombol sumbatan: sumbatan x% = pintu terbuka (100 - x)%
$$('[data-sumbatan]').forEach(b => b.onclick = () => { const x = Number(b.dataset.sumbatan); perintah(`gate=${100 - x}`, `Sumbatan ${x}% (pintu terbuka ${100 - x}%)`); });
kontrolUI();

// ---------- status di kepala ----------
function kepala(k) {
  const r = state.latest, titik = $('#live-titik');
  titik.className = `titik${k === 'tersumbat' ? ' alarm' : LIVE.has(k) ? ' on' : ''}`;
  $('#live-teks').textContent = LIVE.has(k) && r ? `Data langsung, ${Math.max(0, Math.round((Date.now() - r.timestamp) / 1000))} detik lalu`
    : k === 'terputus' ? 'Tidak terhubung' : k === 'memuat' ? 'Menghubungkan' : r ? `Data berhenti ${jam(r.timestamp)}` : 'Belum ada data';
}

// ---------- jalankan ----------
function tiapDetik() { const k = keadaanSekarang(state, config.staleAfterMs); kepala(k); hero(k); bukti(k); tindakan(k); alat(k); }
function semua() { tiapDetik(); kronologi(); data(); }
let terakhirRiwayat = 0;
const source = createFirebaseSource();
semua();
source.start(next => {
  const riwayatBaru = next.reads?.riwayat !== terakhirRiwayat || next.reads?.kejadian !== state.reads?.kejadian;
  state = {...blank(), ...next};
  if (riwayatBaru) { terakhirRiwayat = next.reads?.riwayat; semua(); } else tiapDetik();
});
const jamDetik = setInterval(tiapDetik, 1000);
const jamMenit = setInterval(kronologi, 30000);
sempit.addEventListener('change', () => { yLama = null; semua(); });
window.addEventListener('pagehide', () => { source.stop(); clearInterval(jamDetik); clearInterval(jamMenit); });
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
