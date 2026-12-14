import {config} from './config.js?v=3.0';
import {LABELS, freshness, metrics} from './data-model.js?v=3.0';
import {createFirebaseSource} from './firebase-source.js?v=3.0';
import {bisaKontrolLangsung, hostValid, hostTersimpan, simpanHost, kirim} from './esp32-control.js?v=3.0';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const fmt = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString('id-ID', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
const dt = t => Number.isFinite(t) ? new Date(t).toLocaleString('id-ID', {dateStyle: 'short', timeStyle: 'medium'}) : '—';
const tm = t => Number.isFinite(t) ? new Date(t).toLocaleTimeString('id-ID', {hour: '2-digit', minute: '2-digit'}) : '—';
const set = (id, v) => { $(id).textContent = v ?? '—'; };
const pct = v => Number.isFinite(v) ? `${fmt(v * 100, 1)}%` : '—';
const blank = () => ({latest: null, history: [], prediction: null, predictionHistory: [], logs: [], health: null, system: null, connected: null, errors: {}, reads: {}});
let state = blank(), range = 15, historyPage = 0, predPage = 0, toastTimer;

const STATUS_TEKS = {
  ok: 'Model berjalan', mengumpulkan_data: 'Mengumpulkan 10 detik data', sensor_tidak_valid: 'Sensor tidak valid',
  sistem_tidak_aktif: 'Alat tidak dalam mode AUTO', data_kedaluwarsa: 'Data ESP32 berhenti masuk',
};
const statusTeks = s => STATUS_TEKS[s] || s || '—';

function toast(msg) { set('#toast', msg); $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3000); }
function store(k, v) { try { localStorage.setItem(k, v); } catch {} }
function stored(k, v) { try { return localStorage.getItem(k) || v; } catch { return v; } }

// ---------- tema ----------
let theme = stored('aquaflow-v4-theme', 'light'), color = stored('aquaflow-v4-color', '#00adef');
function setTheme(v) { theme = v === 'dark' ? 'dark' : 'light'; document.documentElement.dataset.theme = theme; store('aquaflow-v4-theme', theme); $('#theme-toggle').setAttribute('aria-pressed', String(theme === 'light')); }
function setColor(v) { if (!/^#[\da-f]{6}$/i.test(v)) v = '#00adef'; color = v; document.documentElement.style.setProperty('--accent', v); document.documentElement.style.setProperty('--accent-rgb', [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16)).join(',')); $('#custom-color').value = v; $$('[data-color]').forEach(b => b.classList.toggle('selected', b.dataset.color === v)); store('aquaflow-v4-color', v); }
setTheme(theme); setColor(color);
$('#theme-toggle').onclick = $('#settings-theme').onclick = () => setTheme(theme === 'light' ? 'dark' : 'light');
$('#custom-color').oninput = e => setColor(e.target.value); $$('[data-color]').forEach(b => b.onclick = () => setColor(b.dataset.color));
$('#settings-open').onclick = () => $('#settings-dialog').showModal(); $$('.close-dialog').forEach(b => b.onclick = () => b.closest('dialog').close());

// ---------- navigasi ----------
const descriptions = {overview: 'Pembacaan sensor dan status perangkat secara realtime.', history: 'Riwayat pembacaan dan log kejadian yang tersimpan di Firebase.', predictions: 'Hasil klasifikasi model machine learning.', control: 'Kirim perintah ke ESP32 dan lihat status koneksi.'};
function navigate(id) { const b = $(`.nav-tab[data-tab="${id}"]`); if (!b) return; $$('.nav-tab').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-current', x === b ? 'page' : 'false'); }); $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === id)); set('h1', b.textContent.trim()); set('.page-heading p', descriptions[id]); $('#export-button').hidden = id !== 'history'; $('.toolbar-right').hidden = id === 'control'; try { window.history.replaceState(null, '', `#${id}`); } catch {} }
$$('.nav-tab').forEach(b => b.onclick = () => navigate(b.dataset.tab)); $('.brand').onclick = e => { e.preventDefault(); navigate('overview'); };
set('#date-label', new Date().toLocaleDateString('id-ID', {weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'}));
const windowed = rows => { const end = Date.now(); return rows.filter(x => x.timestamp >= end - range * 60000 && x.timestamp <= end + 60000); };
$$('[data-range]').forEach(b => b.onclick = () => { range = Number(b.dataset.range); historyPage = predPage = 0; $$('[data-range]').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); }); render(); });

// ---------- status ----------
const systemFresh = () => !!state.system && freshness(state.system, config.staleAfterMs) === 'fresh';
function sensorState() {
  if (!state.latest) return 'missing';
  if (!systemFresh()) return 'offline';
  if (state.system.status === 'data_kedaluwarsa' || freshness(state.latest, config.staleAfterMs) === 'stale') return 'stale';
  if (state.latest.sensorValid === false) return 'invalid';
  return 'fresh';
}
const predState = () => !state.prediction ? 'missing' : !systemFresh() || freshness(state.prediction, config.staleAfterMs) === 'stale' ? 'stale' : 'fresh';

function hardware() {
  const r = state.latest, sys = state.system, ss = sensorState(), m = metrics(r), lama = ss !== 'fresh' && ss !== 'invalid';
  const p = state.prediction, alarm = systemFresh() && sys?.alarm;
  const title = alarm ? 'Alarm sumbatan'
    : ss === 'missing' ? (state.connected === false ? 'Tidak terhubung' : 'Menunggu data')
    : ss === 'offline' ? 'Inferensi tidak berjalan'
    : sys?.status === 'ok' && predState() === 'fresh' ? LABELS[p.label] : statusTeks(sys?.status);
  const desc = alarm ? 'Model mendeteksi sumbatan beberapa detik berturut-turut. Periksa saluran.'
    : ss === 'missing' ? (state.connected === false ? `Gagal membaca Firebase: ${state.errors.terkini || 'koneksi terputus'}.` : 'Belum ada data di Firebase. Pastikan program inferensi di laptop sedang berjalan.')
    : ss === 'offline' ? 'Firebase tidak diperbarui. Program inferensi di laptop kemungkinan berhenti. Nilai di bawah adalah data terakhir.'
    : ss === 'stale' ? 'ESP32 berhenti mengirim data. Cek daya, Wi-Fi, dan koneksi MQTT alat.'
    : sys?.status === 'sistem_tidak_aktif' ? 'Model hanya menilai saat alat dalam mode AUTO. Tekan START di tab Kontrol.'
    : sys?.status === 'mengumpulkan_data' ? 'Model butuh 10 detik data berturut-turut sebelum menebak.'
    : sys?.status === 'sensor_tidak_valid' ? 'Level di luar 0–12 cm atau debit tidak terbaca. Periksa sensor.'
    : 'Kelas dari model machine learning, diperbarui tiap detik.';
  set('#condition-chip', alarm ? 'ALARM' : ss === 'fresh' ? 'LIVE' : ss === 'invalid' ? 'SENSOR' : ss === 'missing' ? 'MENUNGGU' : 'DATA TERAKHIR');
  set('#condition-title', title); set('#condition-description', desc);
  set('#prediction-meta', r ? `${lama ? 'DATA TERAKHIR' : 'WAKTU DATA'} · ${dt(r.timestamp)}` : 'Data pengukuran belum tersedia');
  $('#alarm-banner').hidden = !alarm;
  set('#efficiency-value', fmt(m.ratio, 0)); set('#inlet-value', fmt(r?.inletLpm)); set('#outlet-value', fmt(r?.outletLpm));
  set('#flow-delta', Number.isFinite(m.flowGap) ? `${fmt(m.flowGap)} L/mnt` : '—'); set('#upstream-value', fmt(r?.upstreamCm, 1)); set('#downstream-value', fmt(r?.downstreamCm, 1));
  set('#level-delta', Number.isFinite(m.levelGap) ? `${fmt(m.levelGap, 1)} cm` : '—');
  set('#pump-state', r?.pumpOn === true ? 'Menyala' : r?.pumpOn === false ? 'Mati' : 'Tidak tersedia');
  set('#pump-description', r?.pumpOn == null ? 'Status pompa belum diterima' : `Duty ${fmt(r.pumpDutyPct, 0)} % dari ESP32`);
  set('#balance-value', Number.isFinite(m.ratio) ? `${fmt(m.ratio, 0)}%` : '—'); set('#balance-inlet', `${fmt(r?.inletLpm)} L/mnt`); set('#balance-outlet', `${fmt(r?.outletLpm)} L/mnt`);
  const gaugeMax = Math.max(10, Math.ceil(Math.max(r?.upstreamCm || 0, r?.downstreamCm || 0) / 5) * 5);
  $$('.water-scale span').forEach((el, i) => el.textContent = fmt(gaugeMax * (1 - i / 4), gaugeMax % 4 ? 1 : 0));
  for (const [id, v] of [['#upstream-fill', r?.upstreamCm], ['#downstream-fill', r?.downstreamCm]]) $(id).style.height = `${Number.isFinite(v) ? Math.min(100, Math.max(0, v / gaugeMax * 100)) : 0}%`;
  const q = Number.isFinite(m.ratio) ? Math.min(100, Math.max(0, m.ratio)) : 0;
  $('#balance-donut').style.background = Number.isFinite(m.ratio) ? `conic-gradient(var(--accent) 0% ${q}%,var(--secondary) ${q}% 100%)` : 'var(--border)';
  $('#pump-dot').style.background = r?.pumpOn === true ? 'var(--accent)' : r?.pumpOn === false ? 'var(--amber)' : 'var(--muted)';
  for (const [id, key, d] of [['#kpi-inlet', 'inletLpm', 2], ['#kpi-outlet', 'outletLpm', 2], ['#kpi-upstream', 'upstreamCm', 1], ['#kpi-downstream', 'downstreamCm', 1]]) set(id, fmt(r?.[key], d));
  const unit = (v, u) => Number.isFinite(v) ? `${fmt(v, 0)} ${u}` : 'Tidak tersedia';
  set('#pump-duty', unit(r?.pumpDutyPct, '%')); set('#gate-open', unit(r?.gateOpenPct, '%')); set('#device-mode', r?.hardwareMode || 'Tidak tersedia'); set('#device-condition', r?.hardwareCondition || 'Tidak tersedia');
  set('#quality-chip', title); set('#device-status', statusTeks(sys?.status)); set('#device-timestamp', dt(r?.timestamp));
  set('#device-age', r ? `${Math.max(0, Math.floor((Date.now() - r.timestamp) / 1000))} detik` : '—');
  set('#device-valid', r?.sensorValid === true ? 'Valid' : r?.sensorValid === false ? 'Tidak valid' : 'Belum diketahui');
  set('#device-rssi', unit(r?.wifiRssi, 'dBm')); set('#device-uptime', unit(r?.uptimeSec, 'detik'));
  set('#device-completeness', r ? `${['inletLpm', 'outletLpm', 'upstreamCm', 'downstreamCm'].filter(k => Number.isFinite(r[k])).length}/4 sensor` : '—');
  set('#device-provenance', r ? 'ESP32 → inferensi.py → Firebase' : '—');
  set('#last-update', r ? `Data ${dt(r.timestamp)}` : 'Belum ada data sensor');
  set('#stream-label', alarm ? 'Alarm sumbatan' : ss === 'fresh' ? 'Live' : ss === 'invalid' ? 'Sensor tidak valid' : ss === 'offline' ? 'Inferensi berhenti' : ss === 'stale' ? 'ESP32 tidak mengirim' : state.connected === false ? 'Tidak terhubung' : 'Menunggu data');
  $('.live-dot').classList.toggle('paused', ss !== 'fresh');
  const live = state.connected === true;
  $('#source-label').lastChild.textContent = live ? (systemFresh() ? 'LIVE' : 'TERHUBUNG · TIDAK ADA DATA BARU') : state.connected === false ? 'TERPUTUS' : 'MENGHUBUNGKAN';
}

function chart(target, rows, keys, type) {
  const el = $(target), w = 360, h = 185, l = 35, r = 13, t = 14, b = 27, cw = w - l - r, ch = h - t - b;
  const vals = rows.flatMap(o => keys.map(k => o[k])).filter(Number.isFinite); const max = Math.max(type === 'level' ? 10 : 3, ...vals) * 1.05;
  let content = `<title>${type === 'level' ? 'Ketinggian air (cm)' : 'Debit air (L/menit)'}</title>`;
  for (let i = 0; i <= 3; i++) { const n = max * i / 3, y = t + ch - n / max * ch; content += `<line class="gridline" x1="${l}" x2="${w - r}" y1="${y}" y2="${y}"/><text x="${l - 7}" y="${y + 3}" text-anchor="end">${fmt(n, 1)}</text>`; }
  if (!vals.length) content += '<text x="180" y="95" text-anchor="middle">Tidak ada data dalam rentang ini</text>';
  else {
    const start = rows[0].timestamp, span = Math.max(1, rows.at(-1).timestamp - start), x = o => l + (rows.length === 1 ? cw / 2 : (o.timestamp - start) / span * cw), y = v => t + ch - v / max * ch;
    for (const [i, k] of keys.entries()) {
      let segment = []; const flush = () => { if (segment.length) { content += `<polyline points="${segment.join(' ')}" stroke="${i ? 'var(--secondary)' : 'var(--accent)'}" stroke-width="2.5" fill="none" ${i ? 'stroke-dasharray="5 3"' : ''}/>`; if (segment.length === 1) { const [cx, cy] = segment[0].split(','); content += `<circle cx="${cx}" cy="${cy}" r="3" fill="${i ? 'var(--secondary)' : 'var(--accent)'}"/>`; } segment = []; } };
      rows.forEach((o, j) => { if (!Number.isFinite(o[k]) || o.sensorValid === false) { flush(); return; } if (j && o.timestamp - rows[j - 1].timestamp > config.staleAfterMs) flush(); segment.push(`${x(o)},${y(o[k])}`); }); flush();
    }
    for (const j of [...new Set([0, Math.floor((rows.length - 1) / 2), rows.length - 1])]) content += `<text x="${x(rows[j])}" y="${h - 5}" text-anchor="${j === 0 ? 'start' : j === rows.length - 1 ? 'end' : 'middle'}">${tm(rows[j].timestamp)}</text>`;
  }
  el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" preserveAspectRatio="none">${content}</svg>`;
}
function spark(rows) { const values = rows.slice(-40).map(o => o.outletLpm).filter(Number.isFinite); if (!values.length) { $('#sparkline').replaceChildren(); return; } const lo = Math.min(...values) - .05, hi = Math.max(...values) + .05, points = values.map((v, i) => `${i / Math.max(1, values.length - 1) * 300},${56 - (v - lo) / (hi - lo) * 45}`).join(' '); $('#sparkline').innerHTML = `<polyline points="${points}" fill="none"/>`; }
function table(id, rows, columns, empty) { const body = $(id); body.replaceChildren(); if (!rows.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = columns; td.textContent = empty; tr.append(td); body.append(tr); return; } for (const row of rows) { const tr = document.createElement('tr'); for (const v of row) { const td = document.createElement('td'); td.textContent = v ?? '—'; tr.append(td); } body.append(tr); } }
function pager(rows, page, prefix) { const total = Math.max(1, Math.ceil(rows.length / 15)), p = Math.min(Math.max(page, 0), total - 1), pred = prefix === 'pred'; set(pred ? '#pred-page' : '#page-info', `Halaman ${p + 1} / ${total}`); $(pred ? '#pred-prev' : '#previous-page').disabled = p === 0; $(pred ? '#pred-next' : '#next-page').disabled = p + 1 >= total; return [rows.slice(p * 15, p * 15 + 15), p]; }

function filteredHistory() { const v = $('#history-validity').value; return windowed(state.history).filter(r => v === 'all' || (v === 'valid' && r.sensorValid === true) || (v === 'invalid' && r.sensorValid === false) || (v === 'unknown' && r.sensorValid == null)); }
function history() {
  const rows = filteredHistory().slice().reverse(), kelas = new Map(state.predictionHistory.map(p => [p.timestamp, p.label]));
  const [view, p] = pager(rows, historyPage, 'history'); historyPage = p;
  set('#record-count', `${rows.length} pembacaan`); set('#hist-total', rows.length); set('#hist-valid', rows.filter(r => r.sensorValid === true).length); set('#hist-invalid', rows.filter(r => r.sensorValid === false).length);
  set('#history-window', `${range} menit terakhir · ${rows.length} record`);
  set('#history-note', state.errors.riwayat ? `Riwayat belum dapat dibaca: ${state.errors.riwayat}` : 'Satu record tiap 5 detik dari Firebase.');
  table('#history-body', view.map(r => [dt(r.timestamp), fmt(r.inletLpm), fmt(r.outletLpm), fmt(r.upstreamCm, 1), fmt(r.downstreamCm, 1), r.sensorValid === true ? 'Valid' : r.sensorValid === false ? 'Tidak valid' : 'Belum diketahui', statusTeks(r.hardwareCondition), LABELS[kelas.get(r.timestamp)] || '—', r.alarm ? 'Ya' : '—']), 9, 'Tidak ada riwayat pada rentang ini.');
  const logs = windowed(state.logs).slice().reverse(); set('#hist-log-total', logs.length); set('#log-count', `${logs.length} log`);
  set('#log-note', state.errors.kejadian ? `Log belum dapat dibaca: ${state.errors.kejadian}` : 'Dicatat saat status, prediksi, atau alarm berubah.');
  table('#log-body', logs.slice(0, 100).map(l => [dt(l.timestamp), l.level, l.message]), 3, 'Tidak ada log pada rentang ini.');
  $('#export-button').disabled = !rows.length;
}
$('#history-validity').onchange = () => { historyPage = 0; history(); };

function predictions() {
  const p = state.prediction, ps = predState(), fresh = ps === 'fresh', sys = state.system;
  set('#ml-chip', fresh ? (sys?.alarm ? 'ALARM' : 'TERBARU') : ps === 'stale' ? 'DATA TERAKHIR' : 'MENUNGGU');
  set('#ml-label', p ? LABELS[p.label] || '—' : '—');
  set('#ml-note', !p ? (sys ? `Belum ada prediksi: ${statusTeks(sys.status).toLowerCase()}.` : 'Belum ada prediksi di Firebase.') : !fresh ? 'Hasil terakhir, bukan kondisi saat ini.' : 'Hasil model machine learning yang dijalankan di laptop.');
  set('#ml-confidence', pct(p?.confidence)); set('#ml-time', dt(p?.timestamp)); set('#ml-source-time', dt(p?.sourceTimestamp));
  set('#ml-streak', Number.isFinite(sys?.beruntun) ? `${sys.beruntun} detik` : '—'); set('#ml-model-name', sys?.model || '—');
  set('#ml-interpretation', !p ? 'Belum ada hasil model.' : !fresh ? 'Hasil terakhir tidak menggambarkan kondisi saat ini.' : ({NORMAL: 'Aliran normal: level hulu dan hilir seimbang, debit dalam batas biasa.', ALIRAN_MASUK_TINGGI: 'Aliran tinggi: debit masuk besar, tetapi air tidak tertahan. Bukan sumbatan.', TERSUMBAT: 'Tersumbat: air tertahan di hulu dan level hilir rendah. Alarm menyala bila bertahan 5 detik.'})[p.label]);
  const bar = (wadah, entri) => { wadah.replaceChildren(); for (const [name, teks, lebar] of entri) { const div = document.createElement('div'); div.className = 'class-row'; const title = document.createElement('span'), num = document.createElement('b'), meter = document.createElement('div'), fill = document.createElement('i'); title.textContent = name; num.textContent = teks; meter.className = 'meter'; fill.style.width = `${lebar}%`; meter.append(fill); div.append(title, num, meter); wadah.append(div); } };
  bar($('#probability-bars'), Object.entries(LABELS).map(([k, name]) => { const v = p?.probabilities?.[k]; return [name, pct(v), Number.isFinite(v) ? 100 * v : 0]; }));
  set('#probability-note', p && Object.keys(p.probabilities || {}).length ? 'Peluang dari prediksi terbaru.' : 'Peluang tersedia saat model sedang menilai (status ok).');
  const rows = windowed(state.predictionHistory).slice().reverse(); set('#ml-total', `${rows.length} prediksi`); set('#pred-count', `${rows.length} hasil`);
  bar($('#class-bars'), Object.entries(LABELS).map(([k, name]) => { const c = rows.filter(x => x.label === k).length, s = rows.length ? 100 * c / rows.length : 0; return [name, `${c} · ${fmt(s, 0)}%`, s]; }));
  const [view, pg] = pager(rows, predPage, 'pred'); predPage = pg;
  table('#prediction-body', view.map(x => [dt(x.timestamp), LABELS[x.label]]), 2, 'Riwayat klasifikasi belum tersedia.');
}

function connectivity() {
  const sys = state.system, fresh = systemFresh(), dataMasuk = fresh && sys.status !== 'data_kedaluwarsa';
  const kartu = [
    ['Firebase', state.connected === true ? ['Terhubung', 'ok'] : state.connected === false ? ['Terputus', 'bad'] : ['Menghubungkan', 'unknown'], state.errors.terkini || 'Dashboard mendengarkan perubahan data secara realtime.'],
    ['Inferensi ML (laptop)', fresh ? ['Berjalan', 'ok'] : sys ? ['Berhenti', 'bad'] : ['Belum ada data', 'unknown'], fresh ? `Pembaruan terakhir ${dt(sys.timestamp)}.` : 'Jalankan program inferensi di laptop (MULAI.bat).'],
    ['ESP32 → MQTT', dataMasuk ? ['Mengirim data', 'ok'] : fresh ? ['Tidak mengirim', 'bad'] : ['Belum terverifikasi', 'unknown'], dataMasuk ? `Mode ${state.latest?.hardwareMode || '—'}, RSSI ${fmt(state.latest?.wifiRssi, 0)} dBm.` : 'Status ESP32 dibaca dari program inferensi.'],
  ];
  set('#connection-mode', fresh ? 'LIVE' : 'TIDAK ADA DATA BARU');
  const grid = $('#connection-grid'); grid.replaceChildren();
  for (const [n, [status, kind], detail] of kartu) { const card = document.createElement('article'); card.className = 'card'; const top = document.createElement('div'); top.className = 'card-top'; const h = document.createElement('h2'), chip = document.createElement('span'); h.textContent = n; chip.className = 'chip'; chip.dataset.state = kind; chip.textContent = kind === 'ok' ? 'OK' : kind === 'bad' ? 'GANGGUAN' : 'MENUNGGU'; top.append(h, chip); const title = document.createElement('div'), p = document.createElement('p'); title.className = 'health-title'; title.textContent = status; p.className = 'muted'; p.textContent = detail; card.append(top, title, p); grid.append(card); }
  set('#footer-mode', fresh ? 'Data realtime dari Firebase' : 'Menampilkan data terakhir');
}

function render() { hardware(); const rows = windowed(state.history); chart('#flow-chart', rows, ['inletLpm', 'outletLpm'], 'flow'); chart('#level-chart', rows, ['upstreamCm', 'downstreamCm'], 'level'); spark(rows); history(); predictions(); connectivity(); }
$('#previous-page').onclick = () => { historyPage--; history(); }; $('#next-page').onclick = () => { historyPage++; history(); };
$('#pred-prev').onclick = () => { predPage--; predictions(); }; $('#pred-next').onclick = () => { predPage++; predictions(); };
$('#export-button').onclick = () => {
  const rows = filteredHistory(); if (!rows.length) return;
  const quote = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+@\-\t\r]/.test(s)) s = "'" + s; return `"${s.replaceAll('"', '""')}"`; };
  const kelas = new Map(state.predictionHistory.map(p => [p.timestamp, p.label]));
  const cols = ['waktu_iso', 'debit_masuk_lpm', 'debit_keluar_lpm', 'level_hulu_cm', 'level_hilir_cm', 'sensor_valid', 'status', 'kelas', 'alarm'];
  const csv = [cols.join(','), ...rows.map(r => [new Date(r.timestamp).toISOString(), r.inletLpm, r.outletLpm, r.upstreamCm, r.downstreamCm, r.sensorValid, r.hardwareCondition, kelas.get(r.timestamp) || '', r.alarm ? 1 : 0].map(quote).join(','))].join('\r\n');
  const u = URL.createObjectURL(new Blob(['﻿', csv], {type: 'text/csv;charset=utf-8'})); const a = document.createElement('a'); a.href = u; a.download = `aquaflow-riwayat-${Date.now()}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
};

// ---------- kontrol ESP32 ----------
let host = hostTersimpan();
function kontrolUI() {
  const langsung = bisaKontrolLangsung(), ok = hostValid(host);
  $('#esp-host').value = host;
  $$('[data-cmd],[data-send]').forEach(b => { b.disabled = !langsung || !ok; });
  set('#control-chip', !langsung ? 'HANYA LEWAT HALAMAN ESP32' : ok ? 'SIAP' : 'ISI ALAMAT IP');
  set('#control-note', langsung ? 'Perintah dikirim langsung ke ESP32. Laptop dan ESP32 harus di Wi-Fi yang sama.'
    : 'Website ini dibuka lewat https, sehingga browser tidak mengizinkan perintah ke ESP32 di Wi-Fi lokal. Pakai tombol “Buka halaman ESP32” (harus di Wi-Fi yang sama), atau buka dashboard dari laptop lewat http.');
  const link = $('#esp-open'); link.hidden = !ok; if (ok) link.href = `http://${host}/`;
}
$('#host-form').onsubmit = e => {
  e.preventDefault(); const v = $('#esp-host').value.trim();
  if (!hostValid(v)) { $('#host-error').hidden = false; set('#host-error', 'Alamat belum benar. Contoh: 192.168.1.50 (lihat Serial Monitor ESP32).'); return; }
  $('#host-error').hidden = true; host = v; simpanHost(v); kontrolUI(); toast('Alamat ESP32 disimpan di browser ini.');
};
$('#esp-host').oninput = () => { $('#host-error').hidden = true; };
$('#pump-range').oninput = e => set('#pump-out', `${e.target.value} %`); $('#gate-range').oninput = e => set('#gate-out', `${e.target.value} %`);
async function kirimPerintah(perintah, label) {
  set('#control-feedback', `Mengirim ${label}…`);
  try { await kirim(host, perintah); set('#control-feedback', `${label} terkirim ${tm(Date.now())}. Perubahan mode/pompa/pintu terlihat di tab Informasi Hardware dalam 1–2 detik.`); }
  catch (e) { set('#control-feedback', `${label} gagal: ${e.name === 'TimeoutError' || e.name === 'TypeError' ? 'ESP32 tidak dapat dijangkau. Cek alamat IP dan Wi-Fi.' : e.message}`); }
}
$$('[data-cmd]').forEach(b => b.onclick = () => kirimPerintah(b.dataset.cmd, b.textContent.trim()));
$$('[data-send]').forEach(b => b.onclick = () => { const pompa = b.dataset.send === 'pump', v = $(pompa ? '#pump-range' : '#gate-range').value; kirimPerintah(`${pompa ? 'pump' : 'gate'}=${v}`, `${pompa ? 'Pompa' : 'Pintu'} ${v} %`); });
kontrolUI();

// ---------- mulai ----------
const source = createFirebaseSource();
navigate(Object.hasOwn(descriptions, location.hash.slice(1)) ? location.hash.slice(1) : 'overview'); render();
source.start(next => { state = {...blank(), ...next}; render(); });
const clock = setInterval(() => { hardware(); predictions(); connectivity(); }, 1000);
window.addEventListener('pagehide', () => { source.stop(); clearInterval(clock); });
window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
