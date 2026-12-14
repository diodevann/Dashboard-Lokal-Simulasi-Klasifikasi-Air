// Kirim perintah ke API HTTP ESP32 (/api/cmd) di jaringan Wi-Fi yang sama.
// Browser memblokir permintaan http:// dari halaman https:// (mixed content), jadi kontrol langsung hanya
// berfungsi saat dashboard dibuka lewat http:// dari laptop di Wi-Fi yang sama (lihat docs/dashboard.md).
const KUNCI = 'aquaflow-esp32-host';
const POLA_HOST = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?::\d{1,5})?$|^[a-z0-9-]{1,63}\.local(?::\d{1,5})?$/i;

export const bisaKontrolLangsung = () => location.protocol === 'http:' || location.protocol === 'file:';
export const hostValid = h => POLA_HOST.test(String(h || '').trim());
export function hostTersimpan() { try { return localStorage.getItem(KUNCI) || ''; } catch { return ''; } }
export function simpanHost(h) { try { localStorage.setItem(KUNCI, h.trim()); } catch {} }

const PERINTAH = /^(start|stop|reset|pump=(?:100|\d{1,2})|gate=(?:100|\d{1,2}))$/;

export async function kirim(host, perintah) {
  if (!bisaKontrolLangsung()) throw new Error('Halaman https tidak boleh mengirim ke alamat http lokal.');
  if (!hostValid(host)) throw new Error('Alamat IP ESP32 belum benar.');
  if (!PERINTAH.test(perintah)) throw new Error('Perintah tidak dikenal.');
  // Firmware tidak mengirim header CORS, jadi balasan tidak bisa dibaca (mode no-cors).
  // Hasilnya dicek dari data Firebase: mode / pompa / pintu berubah dalam 1–2 detik.
  await fetch(`http://${host.trim()}/api/cmd?c=${encodeURIComponent(perintah)}`,
    {mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(4000)});
}
