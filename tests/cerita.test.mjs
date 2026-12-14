import test from 'node:test';
import assert from 'node:assert/strict';
import {keadaanSekarang, babak, teksBabak, judul} from '../app/api_ui/cerita.js';
import {potongan, grafik} from '../app/api_ui/gambar.js';

const now = Date.now();
const dasar = (o = {}) => ({connected: true, latest: {timestamp: now - 1000, upstreamCm: 6.4, downstreamCm: 2.1, sensorValid: true},
  system: {timestamp: now - 500, status: 'ok', alarm: false, beruntun: 0}, prediction: {timestamp: now - 500, label: 'NORMAL'}, ...o});

test('keadaan saat ini dari data terkini', () => {
  assert.equal(keadaanSekarang({connected: null, latest: null}, 15000, now), 'memuat');
  assert.equal(keadaanSekarang({connected: false, latest: null, system: null}, 15000, now), 'terputus');
  assert.equal(keadaanSekarang(dasar(), 15000, now), 'normal');
  assert.equal(keadaanSekarang(dasar({prediction: {timestamp: now, label: 'TERSUMBAT'}}), 15000, now), 'curiga');
  assert.equal(keadaanSekarang(dasar({system: {timestamp: now, status: 'ok', alarm: true}}), 15000, now), 'tersumbat');
  assert.equal(keadaanSekarang(dasar({system: {timestamp: now, status: 'data_kedaluwarsa'}}), 15000, now), 'esp_berhenti');
  assert.equal(keadaanSekarang(dasar({system: {timestamp: now - 60000, status: 'ok'}}), 15000, now), 'inferensi_berhenti');
  assert.equal(keadaanSekarang(dasar({system: {timestamp: now, status: 'sistem_tidak_aktif'}}), 15000, now), 'nonaktif');
});

test('babak: riak pendek digabung, jeda menjadi babak terputus', () => {
  const rows = [];
  const tambah = (n, kelas, mulai) => { for (let i = 0; i < n; i++) rows.push({t: mulai + i * 5000, hulu: 3, hilir: 3, status: 'ok', kelas, alarm: false}); };
  tambah(10, 'NORMAL', 0); tambah(2, 'TERSUMBAT', 50000); tambah(10, 'NORMAL', 60000);
  tambah(10, 'TERSUMBAT', 200000); rows.at(-3).alarm = true;
  const b = babak(rows);
  assert.deepEqual(b.map(s => s.kunci), ['NORMAL', 'TERPUTUS', 'TERSUMBAT']);
  assert.equal(b[2].alarmPada, 235000);
  assert.match(teksBabak(b[2], b[1]).isi, /Alarm menyala 35 detik kemudian/);
});

test('judul memakai angka sensor', () => {
  assert.match(judul('tersumbat', dasar()).lead, /6,4 cm.*2,1 cm/);
});

test('gambar tetap aman tanpa angka', () => {
  assert.match(potongan({hulu: null, hilir: null}), /Tidak ada angka sensor/);
  assert.match(potongan({hulu: 6.4, hilir: 2.1, sampah: true, sorot: true}), /Selisih 4,3 cm/);
  assert.match(grafik([], []), /Belum ada riwayat/);
});
