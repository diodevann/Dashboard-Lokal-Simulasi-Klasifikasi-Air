// Gambar SVG yang digerakkan data: potongan saluran, gambar kecil tiap babak, dan grafik cerita.
// Warna diatur lewat kelas CSS (styles.css), sehingga mode gelap ikut berubah.
import {angka, jam} from './cerita.js?v=4.0';

const num = v => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
const MAKS_CM = 12;

// Tumpukan sampah di depan saringan. Koordinat relatif terhadap kaki saringan (0,0), ke atas negatif.
function sampah(x, lantai, tinggi) {
  const k = clamp(tinggi / 140, 0.45, 1.25);
  return `<g class="sampah" transform="translate(${x} ${lantai}) scale(${k})">
<rect x="-34" y="-78" width="30" height="62" rx="9" class="plastik" transform="rotate(-12 -19 -47)"/>
<path d="M-56 -148 q22 -22 46 -4 q8 28 -8 52 q-26 6 -40 -14 q-8 -18 2 -34z" class="kantong"/>
<ellipse cx="-22" cy="-98" rx="18" ry="8" class="daun" transform="rotate(-30 -22 -98)"/>
<rect x="-50" y="-38" width="20" height="34" rx="3" class="kaleng"/>
<ellipse cx="-16" cy="-160" rx="13" ry="6" class="daun" transform="rotate(25 -16 -160)"/>
</g>`;
}

function panah(x, y, w) {
  return `<g class="panah"><path d="M${x} ${y} H${x + w}"/><path d="M${x + w - 12} ${y - 8} L${x + w} ${y} L${x + w - 12} ${y + 8}"/></g>`;
}

// Potongan samping saluran. o: {hulu, hilir, sampah, sorot, redup, sempit}
export function potongan(o) {
  const L = o.sempit
    ? {W: 560, H: 420, x0: 30, x1: 530, F: 330, s: 20, fsK: 17, fsB: 34, fsL: 16, sensorA: 'Sensor depan', sensorB: 'Sensor belakang'}
    : {W: 1032, H: 372, x0: 40, x1: 992, F: 330, s: 20, fsK: 13, fsB: 40, fsL: 13, sensorA: 'Sensor depan saringan', sensorB: 'Sensor belakang saringan'};
  const {W, H, x0, x1, F, s} = L;
  const sx = Math.round(x0 + (x1 - x0) * 0.455), sw = 24, ax = Math.round((x0 + sx) / 2), bx = Math.round(sx + sw + (x1 - sx - sw) * 0.55);
  const ada = num(o.hulu) && num(o.hilir);
  const yA = ada ? F - clamp(o.hulu, 0, MAKS_CM) * s : F, yB = ada ? F - clamp(o.hilir, 0, MAKS_CM) * s : F;
  const top = F - MAKS_CM * s - 10, kelasAir = o.redup ? 'air redup' : 'air';
  const p = [];
  // skala
  p.push(`<g class="skala" font-size="${L.fsK - 1}">${[0, 5, 10].map(c => `<text x="0" y="${F - c * s + 4}">${c}${c === 10 ? ' cm' : ''}</text><line x1="${x0 - 12}" y1="${F - c * s}" x2="${x0 - 4}" y2="${F - c * s}"/>`).join('')}</g>`);
  // air (permukaan bergeser halus lewat transform)
  if (ada) {
    p.push(`<clipPath id="kiri"><rect x="${x0}" y="${top}" width="${sx - x0}" height="${F - top}"/></clipPath><clipPath id="kanan"><rect x="${sx + sw + 2}" y="${top}" width="${x1 - sx - sw - 2}" height="${F - top}"/></clipPath>`);
    const muka = (x, w, y, clip) => `<g clip-path="url(#${clip})"><g class="muka" data-y="${y}" style="transform:translateY(${y}px)"><rect x="${x}" y="0" width="${w}" height="${F - top + 400}" class="${kelasAir}"/><line x1="${x}" y1="0" x2="${x + w}" y2="0" class="permukaan${o.redup ? ' redup' : ''}"/>` +
      `<path d="M${x + 40} 30 q20 -8 40 0 t40 0 M${x + w * 0.45} 58 q20 -8 40 0 t40 0" class="riak"/></g></g>`;
    p.push(muka(x0, sx - x0, yA, 'kiri'), muka(sx + sw + 2, x1 - sx - sw - 2, yB, 'kanan'));
    if (F - yA > 28) p.push(panah(x0 + 70, Math.round((yA + F) / 2) + 6, 70));
    if (F - yB > 22) p.push(panah(bx + 60, Math.round((yB + F) / 2) + 4, 40));
  }
  // dasar saluran dan saringan
  p.push(`<rect x="${x0}" y="${F}" width="${x1 - x0}" height="22" class="tanah"/><line x1="${x0}" y1="${F}" x2="${x1}" y2="${F}" class="garis-dasar"/>`);
  p.push(`<g class="jeruji">${[0, 8, 16, 24].map(d => `<line x1="${sx + d}" y1="${top + 18}" x2="${sx + d}" y2="${F}"/>`).join('')}</g><rect x="${sx - 8}" y="${top + 10}" width="40" height="10" class="tinta"/>`);
  if (o.sampah && ada) p.push(sampah(sx - 2, F - 4, F - yA));
  // sensor dan berkasnya
  for (const [x, y, nama] of [[ax, yA, L.sensorA], [bx, yB, L.sensorB]]) {
    p.push(`<rect x="${x - 35}" y="28" width="70" height="26" class="tinta"/><text x="${x}" y="20" font-size="${L.fsL}" font-weight="600" class="t-tinta" text-anchor="middle">${nama}</text>`);
    p.push(`<line x1="${x}" y1="54" x2="${x}" y2="${ada ? y - 4 : F - 4}" class="berkas"/>`);
  }
  if (!ada) {
    p.push(`<text x="${(x0 + x1) / 2}" y="${F - 60}" font-size="${L.fsL + 3}" text-anchor="middle" class="t-muted">Tidak ada angka sensor</text>`);
  } else {
    // angka besar di atas permukaan; bila terlalu tinggi, masuk ke dalam air
    const label = (x, y, teks, cls, anchor = 'start') => {
      const ty = y - 14 < 60 + L.fsB ? y + L.fsB + 8 : y - 14;
      return `<text x="${x}" y="${ty}" font-size="${L.fsB}" class="serif ${cls}" text-anchor="${anchor}">${esc(teks)}</text>`;
    };
    if (o.sempit) {
      // di HP angka besar ditaruh di bawah saluran supaya tidak bertabrakan dengan label selisih
      p.push(`<text x="${x0}" y="${F + 52}" font-size="15" class="t-muted">Depan</text><text x="${x0}" y="${F + 86}" font-size="${L.fsB}" class="serif ${o.sorot ? 't-aksen' : 't-tinta'}">${angka(o.hulu)} cm</text>`);
      p.push(`<text x="${x1}" y="${F + 52}" font-size="15" text-anchor="end" class="t-muted">Belakang</text><text x="${x1}" y="${F + 86}" font-size="${L.fsB}" text-anchor="end" class="serif t-tinta">${angka(o.hilir)} cm</text>`);
    } else {
      p.push(label(x0 + 20, yA, `${angka(o.hulu)} cm`, o.sorot ? 't-aksen' : 't-tinta'));
      p.push(label(x1 - 172, yB, `${angka(o.hilir)} cm`, 't-tinta'));
    }
    // selisih
    const d = o.hulu - o.hilir;
    if (Math.abs(d) >= 0.8) {
      const bxr = sx + sw + (o.sempit ? 22 : 26), y1 = Math.min(yA, yB) + 2, y2 = Math.max(yA, yB) - 2, cls = o.sorot ? 'kurung aksen' : 'kurung';
      p.push(`<line x1="${sx + sw + 4}" y1="${yA}" x2="${bxr + 12}" y2="${yA}" class="bantu"/>`);
      p.push(`<g class="${cls}"><line x1="${bxr}" y1="${y1}" x2="${bxr}" y2="${y2}"/><line x1="${bxr - 8}" y1="${y1}" x2="${bxr + 8}" y2="${y1}"/><line x1="${bxr - 8}" y1="${y2}" x2="${bxr + 8}" y2="${y2}"/></g>`);
      const ly = (y1 + y2) / 2 + 6;
      p.push(`<text x="${bxr + 16}" y="${ly}" font-size="${o.sempit ? 20 : 16}" font-weight="700" class="${o.sorot ? 't-aksen' : 't-tinta'}">Selisih ${angka(Math.abs(d))} cm</text>`);
      if (o.sorot && !o.sempit) p.push(`<text x="${bxr + 16}" y="${ly + 20}" font-size="13" class="t-teks">air tertahan oleh sampah</text>`);
    }
    if (o.sampah && !o.sempit) {
      const ty = top + 34;
      p.push(`<line x1="${sx - 12}" y1="${Math.max(yA + 4, ty + 40)}" x2="${sx + 48}" y2="${ty + 8}" class="tunjuk"/><text x="${sx + 54}" y="${ty}" font-size="15" font-weight="700" class="t-tinta">Sampah menyangkut</text><text x="${sx + 54}" y="${ty + 18}" font-size="13" class="t-teks">plastik, botol, daun</text>`);
    }
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="pt" role="img" aria-label="${esc(o.label || 'Potongan samping saluran')}">${p.join('')}</svg>`;
}

// Gambar kecil satu babak.
export function mini(s) {
  const F = 80, k = 5, sx = 105, h = num(s.hulu) ? F - clamp(s.hulu, 0, MAKS_CM) * k : null, b = num(s.hilir) ? F - clamp(s.hilir, 0, MAKS_CM) * k : null;
  const p = [];
  if (s.kunci === 'TERPUTUS' || h === null || b === null) {
    p.push(`<rect x="1" y="20" width="218" height="60" class="putus"/><text x="52" y="56" font-size="13" text-anchor="middle" class="t-muted">tidak ada</text><text x="166" y="56" font-size="13" text-anchor="middle" class="t-muted">data</text>`);
  } else {
    const cls = s.kunci === 'NONAKTIF' || s.kunci === 'SENSOR' ? 'air redup' : 'air';
    p.push(`<rect x="0" y="${h}" width="${sx}" height="${F - h}" class="${cls}"/><rect x="${sx + 8}" y="${b}" width="${220 - sx - 8}" height="${F - b}" class="${cls}"/>`);
    p.push(`<line x1="0" y1="${h}" x2="${sx}" y2="${h}" class="permukaan tipis"/><line x1="${sx + 8}" y1="${b}" x2="220" y2="${b}" class="permukaan tipis"/>`);
  }
  p.push(`<line x1="0" y1="${F}" x2="220" y2="${F}" class="garis-dasar tipis"/><rect x="${sx}" y="20" width="8" height="60" class="tinta"/>`);
  if (s.kunci === 'TERSUMBAT') p.push(`<g class="sampah tipis"><ellipse cx="96" cy="56" rx="8" ry="5" class="kantong"/><rect x="90" y="64" width="9" height="14" rx="3" class="plastik"/></g>`);
  return `<svg viewBox="0 0 220 90" role="img" aria-label="${esc(s.label || '')}">${p.join('')}</svg>`;
}

// Grafik tinggi air dengan nomor babak. rows: hasil gabung(); daftar: babak yang ditampilkan.
export function grafik(rows, daftar, {sempit = false, mulai, selesai} = {}) {
  const W = sempit ? 560 : 1032, H = sempit ? 330 : 290, l = sempit ? 34 : 40, r = sempit ? 8 : 32, t = 50, b = sempit ? 56 : 40, fs = sempit ? 16 : 12;
  const cw = W - l - r, ch = H - t - b;
  const vals = rows.flatMap(o => [o.hulu, o.hilir]).filter(num);
  const maks = Math.max(10, Math.ceil(Math.max(0, ...vals) / 5) * 5);
  const t0 = mulai ?? rows[0]?.t ?? Date.now() - 3600e3, t1 = Math.max(t0 + 60e3, selesai ?? rows.at(-1)?.t ?? Date.now());
  const X = v => l + (v - t0) / (t1 - t0) * cw, Y = v => t + ch - clamp(v, 0, maks) / maks * ch;
  const p = [];
  for (const sg of daftar) if (sg.kunci === 'TERSUMBAT') p.push(`<rect x="${X(Math.max(t0, sg.mulai))}" y="${t}" width="${Math.max(2, X(sg.selesai) - X(Math.max(t0, sg.mulai)))}" height="${ch}" class="sorot-area"/>`);
  p.push(`<g class="grid">${[0, maks / 2, maks].map(v => `<line x1="${l}" y1="${Y(v)}" x2="${W - r}" y2="${Y(v)}"/>`).join('')}</g>`);
  p.push(`<g class="skala" font-size="${fs}">${[0, maks / 2, maks].map(v => `<text x="0" y="${Y(v) + 4}">${angka(v, 0)}${v === maks ? ' cm' : ''}</text>`).join('')}</g>`);
  if (!vals.length) p.push(`<text x="${W / 2}" y="${t + ch / 2}" font-size="${fs + 2}" text-anchor="middle" class="t-muted">Belum ada riwayat pada rentang ini</text>`);
  // garis, terputus bila jarak data terlalu jauh
  const garis = (k, cls) => {
    let seg = [], out = '';
    const flush = () => { if (seg.length > 1) out += `<polyline points="${seg.join(' ')}" class="${cls}"/>`; seg = []; };
    rows.forEach((o, i) => { if (!num(o[k]) || o.valid === false) { flush(); return; } if (i && o.t - rows[i - 1].t > 15000) flush(); seg.push(`${X(o.t).toFixed(1)},${Y(o[k]).toFixed(1)}`); });
    flush(); return out;
  };
  p.push(garis('hilir', 'g-hilir'), garis('hulu', 'g-hulu'));
  // penanda babak
  const sumbu = [];
  daftar.forEach((sg, i) => {
    const x = X(Math.max(t0, sg.mulai)), cls = sg.kunci === 'TERSUMBAT' ? 't-aksen' : 't-tinta';
    p.push(`<line x1="${x}" y1="${t - 16}" x2="${x}" y2="${t + ch}" class="penanda"/><text x="${x + 6}" y="${t - 22}" font-size="${fs + 4}" class="serif ${cls}">${i + 1}</text>`);
    sumbu.push([x, jam(sg.mulai)]);
  });
  sumbu.push([W - r, jam(t1)]);
  let akhir = -1e9;
  for (const [x, teks] of sumbu) {
    const ujung = x >= W - r - 1;
    if (x - akhir < (sempit ? 64 : 52) && !ujung) continue;
    if (ujung && x - akhir < (sempit ? 64 : 52)) continue;
    p.push(`<text x="${x}" y="${H - (sempit ? 28 : 14)}" font-size="${fs}" text-anchor="${ujung ? 'end' : 'middle'}" class="t-muted">${teks}</text>`); akhir = x;
  }
  // label di ujung garis
  const last = [...rows].reverse().find(o => num(o.hulu) && num(o.hilir) && o.valid !== false);
  if (last && !sempit) {
    let ya = Y(last.hulu) - 10, yb = Y(last.hilir) + 20;
    if (last.hulu < last.hilir) { ya = Y(last.hulu) + 20; yb = Y(last.hilir) - 10; }
    p.push(`<text x="${W - r}" y="${ya}" font-size="13" font-weight="700" text-anchor="end" class="t-tinta">Depan ${angka(last.hulu)}</text><text x="${W - r}" y="${yb}" font-size="13" font-weight="700" text-anchor="end" class="t-link">Belakang ${angka(last.hilir)}</text>`);
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="grafik" role="img" aria-label="Grafik tinggi air depan dan belakang saringan">${p.join('')}</svg>`;
}
