// Membaca keluaran ml/inferensi.py dari Firebase Realtime Database lewat REST API (hanya baca).
//   sumbatan/<device>/terkini   -> didengar realtime (Server-Sent Events), ditimpa tiap detik
//   sumbatan/<device>/riwayat   -> diambil berkala, satu record tiap 5 detik
//   sumbatan/<device>/kejadian  -> diambil berkala, perubahan status/prediksi/alarm
// Tidak memakai login dan tidak pernah menulis ke database.
import {config} from './config.js?v=4.0';
import {reading, prediction, log, timestamp} from './data-model.js?v=4.0';

const STATUS_VALID = {ok: true, mengumpulkan_data: true, sensor_tidak_valid: false};
const num = v => typeof v === 'number' && Number.isFinite(v);

function setAt(node, path, value) {
  const keys = String(path || '/').split('/').filter(Boolean);
  if (!keys.length) return value;
  const root = node && typeof node === 'object' ? {...node} : {};
  let cur = root;
  keys.forEach((k, i) => {
    if (i === keys.length - 1) { if (value === null) delete cur[k]; else cur[k] = value; return; }
    cur[k] = cur[k] && typeof cur[k] === 'object' ? {...cur[k]} : {};
    cur = cur[k];
  });
  return root;
}

export function fromTerkini(n) {
  if (!n || typeof n !== 'object') return {latest: null, prediction: null, health: null, system: null};
  const s = n.sensor || {}, p = n.perangkat || {}, pr = n.prediksi;
  const latest = reading({
    timestamp: n.waktu_data_terakhir || n.waktu_prediksi,
    inletLpm: s.flow_in_lpm, outletLpm: s.flow_out_lpm, upstreamCm: s.level_hulu_cm, downstreamCm: s.level_hilir_cm,
    pumpOn: num(p.pompa_pct) ? p.pompa_pct > 0 : undefined, hardwareMode: p.mode, hardwareCondition: p.kondisi_firmware,
    sensorValid: STATUS_VALID[n.status], pumpDutyPct: p.pompa_pct, gateOpenPct: p.pintu_pct,
    wifiRssi: p.wifi_rssi, uptimeSec: p.uptime_s, source: 'inferensi.py',
  });
  const pred = pr && typeof pr === 'object' ? prediction({
    timestamp: n.waktu_prediksi, sourceTimestamp: n.waktu_data_terakhir, label: pr.kelas,
    confidence: pr.keyakinan, probabilities: pr.probabilitas, modelVersion: n.model?.nama, source: 'inferensi.py',
  }, {confidenceUnit: 'fraction'}) : null;
  const t = timestamp(n.waktu_prediksi);
  const dataMasuk = n.status !== 'data_kedaluwarsa';
  return {
    latest, prediction: pred,
    health: t ? {timestamp: t, esp32Online: dataMasuk, mqttConnected: dataMasuk, inferenceOnline: true} : null,
    system: t ? {timestamp: t, status: typeof n.status === 'string' ? n.status : null, alarm: n.alarm_sumbatan === true,
      beruntun: num(n.detik_beruntun_tersumbat) ? n.detik_beruntun_tersumbat : null,
      umurData: num(n.umur_data_s) ? n.umur_data_s : null, model: typeof n.model?.nama === 'string' ? n.model.nama : null} : null,
  };
}

export function fromRiwayat(v) {
  if (!v || typeof v !== 'object') return {row: null, pred: null};
  const row = reading({
    timestamp: v.waktu, inletLpm: v.flow_in_lpm, outletLpm: v.flow_out_lpm, upstreamCm: v.level_hulu_cm,
    downstreamCm: v.level_hilir_cm, sensorValid: STATUS_VALID[v.status], hardwareCondition: v.status, source: 'inferensi.py',
  });
  const pred = v.kelas ? prediction({timestamp: v.waktu, sourceTimestamp: v.waktu, label: v.kelas, source: 'inferensi.py'}) : null;
  if (row) row.alarm = v.alarm_sumbatan === true;
  return {row, pred};
}

export const fromKejadian = v => v && typeof v === 'object' ? log({timestamp: v.waktu, message: v.pesan, level: v.jenis}) : null;

export function createFirebaseSource() {
  const base = `${config.databaseURL.replace(/\/$/, '')}/sumbatan/${encodeURIComponent(config.deviceId)}`;
  let cb, es, timer, active = false, terkini = null;
  const koleksi = {riwayat: new Map(), kejadian: new Map()};
  const state = {latest: null, history: [], prediction: null, predictionHistory: [], health: null, system: null,
    logs: [], connected: null, errors: {}, reads: {}};
  const emit = () => active && cb?.({...state, errors: {...state.errors}, reads: {...state.reads}});

  function applyTerkini() {
    Object.assign(state, fromTerkini(terkini));
    state.reads.terkini = Date.now(); delete state.errors.terkini; emit();
  }
  // Realtime lewat Server-Sent Events. Bila gagal (jaringan kampus, proxy, ekstensi browser), pindah ke
  // pengambilan biasa tiap detik supaya data tetap tampil.
  let gagal = 0, pollTerkini = null;
  async function ambilTerkini() {
    try {
      const r = await fetch(`${base}/terkini.json`, {cache: 'no-store'});
      if (!r.ok) throw new Error(r.status === 401 ? 'Akses baca ditolak oleh aturan database (401)' : `Firebase membalas HTTP ${r.status}`);
      terkini = await r.json(); state.connected = true; applyTerkini();
    } catch (e) {
      state.connected = false;
      state.errors.terkini = e instanceof TypeError ? 'Tidak bisa menghubungi Firebase (cek internet, firewall, atau pemblokir iklan)' : e.message;
      emit();
    }
  }
  function cadangan() {
    if (pollTerkini) return;
    es?.close(); ambilTerkini(); pollTerkini = setInterval(ambilTerkini, 1000);
  }
  function listen() {
    if (typeof EventSource === 'undefined') { cadangan(); return; }
    es = new EventSource(`${base}/terkini.json`);
    es.onopen = () => { gagal = 0; state.connected = true; emit(); };
    es.onerror = () => { if (es.readyState === EventSource.CLOSED || ++gagal >= 2) cadangan(); };
    const handle = patch => e => {
      try {
        const {path, data} = JSON.parse(e.data);
        if (patch) for (const [k, v] of Object.entries(data || {})) terkini = setAt(terkini, `${path}/${k}`, v);
        else terkini = setAt(terkini, path, data);
        gagal = 0; state.connected = true; applyTerkini();
      } catch { state.errors.terkini = 'Format data tidak dikenali'; emit(); }
    };
    es.addEventListener('put', handle(false));
    es.addEventListener('patch', handle(true));
    es.addEventListener('cancel', () => { state.connected = false; state.errors.terkini = 'Akses baca ditolak oleh aturan database'; emit(); es.close(); });
  }

  async function ambil(nama, limit) {
    const m = koleksi[nama], kunci = [...m.keys()].at(-1);
    const q = new URLSearchParams({orderBy: '"$key"'});
    if (kunci) { q.set('startAt', JSON.stringify(kunci)); q.set('limitToFirst', String(limit)); }
    else q.set('limitToLast', String(limit));
    const r = await fetch(`${base}/${nama}.json?${q}`, {cache: 'no-store'});
    if (!r.ok) throw new Error(r.status === 401 ? 'Akses baca ditolak' : `HTTP ${r.status}`);
    const data = await r.json();
    for (const k of Object.keys(data || {}).sort()) m.set(k, data[k]);
    while (m.size > limit) m.delete(m.keys().next().value);
  }
  async function poll() {
    await Promise.all([['riwayat', config.historyLimit], ['kejadian', config.logLimit]].map(async ([nama, limit]) => {
      try { await ambil(nama, limit); state.reads[nama] = Date.now(); delete state.errors[nama]; }
      catch (e) { state.errors[nama] = e.message; }
    }));
    if (!active) return;
    const hasil = [...koleksi.riwayat.values()].map(fromRiwayat);
    state.history = hasil.map(h => h.row).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);
    state.predictionHistory = hasil.map(h => h.pred).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);
    state.logs = [...koleksi.kejadian.values()].map(fromKejadian).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);
    emit();
  }

  return {
    start(next) { cb = next; active = true; listen(); poll(); timer = setInterval(poll, config.pollMs); },
    stop() { active = false; es?.close(); clearInterval(timer); clearInterval(pollTerkini); cb = null; },
  };
}
