import test from 'node:test';
import assert from 'node:assert/strict';
import {fromTerkini, fromRiwayat, fromKejadian} from '../app/api_ui/firebase-source.js';

const iso = ms => new Date(ms).toISOString().replace('Z', '+00:00');
const now = Date.now();
const terkini = {
  waktu_prediksi: iso(now), waktu_data_terakhir: iso(now - 1000), umur_data_s: 1, status: 'ok',
  sensor: {level_hulu_cm: 6.2, level_hilir_cm: 2.1, flow_in_lpm: 4.8, flow_out_lpm: 0.9},
  perangkat: {mode: 'AUTO', kondisi_firmware: 'NORMAL', pompa_pct: 70, pintu_pct: 0, wifi_rssi: -50, uptime_s: 120},
  prediksi: {kelas: 'tersumbat', keyakinan: 0.91, probabilitas: {aliran_tinggi: 0.05, normal: 0.04, tersumbat: 0.91}},
  alarm_sumbatan: true, detik_beruntun_tersumbat: 6, model: {nama: 'Dua tahap'},
};

test('terkini dipetakan ke sensor, prediksi, dan status', () => {
  const r = fromTerkini(terkini);
  assert.equal(r.latest.upstreamCm, 6.2); assert.equal(r.latest.inletLpm, 4.8); assert.equal(r.latest.pumpOn, true);
  assert.equal(r.latest.sensorValid, true); assert.equal(r.latest.gateOpenPct, 0);
  assert.equal(r.prediction.label, 'TERSUMBAT'); assert.equal(r.prediction.confidence, 0.91);
  assert.equal(r.prediction.probabilities.ALIRAN_MASUK_TINGGI, 0.05);
  assert.equal(r.system.alarm, true); assert.equal(r.system.beruntun, 6); assert.equal(r.system.model, 'Dua tahap');
});
test('tanpa prediksi saat alat tidak AUTO', () => {
  const r = fromTerkini({...terkini, status: 'sistem_tidak_aktif', prediksi: null, alarm_sumbatan: false});
  assert.equal(r.prediction, null); assert.equal(r.latest.sensorValid, null);
});
test('data kedaluwarsa menandai ESP32 tidak mengirim', () => {
  assert.equal(fromTerkini({...terkini, status: 'data_kedaluwarsa'}).health.esp32Online, false);
});
test('riwayat dan kejadian', () => {
  const {row, pred} = fromRiwayat({waktu: iso(now), status: 'sensor_tidak_valid', level_hulu_cm: -0.7, level_hilir_cm: 0.2, flow_in_lpm: 1.3, flow_out_lpm: 0, kelas: null, alarm_sumbatan: false});
  assert.equal(row.upstreamCm, null); assert.equal(row.sensorValid, false); assert.equal(pred, null);
  assert.equal(fromRiwayat({waktu: iso(now), status: 'ok', level_hulu_cm: 2, level_hilir_cm: 2, flow_in_lpm: 1, flow_out_lpm: 1, kelas: 'normal'}).pred.label, 'NORMAL');
  assert.equal(fromKejadian({waktu: iso(now), jenis: 'alarm', pesan: 'ALARM SUMBATAN MENYALA'}).message, 'ALARM SUMBATAN MENYALA');
});
test('data kosong tidak membuat nilai palsu', () => {
  assert.deepEqual(fromTerkini(null), {latest: null, prediction: null, health: null, system: null});
});
