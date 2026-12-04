// 効果音を耳以外でも確かめる道具
//   node tools/sound-lab.mjs [出力フォルダ] [音の名前...]
//     すべての音を合成して、数値（長さ・大きさ・立ち上がり・帯域の配分）を表示し、
//     WAV と、波形＋スペクトログラムの一覧画像（PNG）を書き出す。
//   node tools/sound-lab.mjs 録音.wav [印.json]
//     実際に鳴った音の録音（tools/e2e-sound.cjs が書き出す）を、時間軸に沿った画像にする。
//     印.json は [{ t: 秒, name: 音の名前 }]。どの演出でどの音が鳴ったかを重ねて描く。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { render, NAMES, CUES } from '../js/synth.js';

let SR = Number(process.env.SR || 48000);
const args = process.argv.slice(2);
const wavIn = args[0] && args[0].endsWith('.wav') ? args.shift() : null;
const marksIn = wavIn && args[0] ? args.shift() : null;
const out = args[0] && !NAMES.includes(args[0]) ? args.shift() : null;
const names = args.length ? args : NAMES;

// ---- FFT -------------------------------------------------------------------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
const WIN = 1024, HOP = 256;
const hann = Float64Array.from({ length: WIN }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WIN));
function stft(x) {
  const frames = [];
  for (let s = -WIN / 2; s < x.length; s += HOP) {
    const re = new Float64Array(WIN), im = new Float64Array(WIN);
    for (let i = 0; i < WIN; i++) { const j = s + i; re[i] = j >= 0 && j < x.length ? x[j] * hann[i] : 0; }
    fft(re, im);
    const mag = new Float32Array(WIN / 2);
    for (let i = 0; i < WIN / 2; i++) mag[i] = Math.hypot(re[i], im[i]) / (WIN / 4);
    frames.push(mag);
  }
  return frames;
}

// ---- 数値 ------------------------------------------------------------------
const dB = (v) => (v > 1e-9 ? 20 * Math.log10(v) : -180);
function measure(x) {
  const n = x.length;
  let pk = 0, sum = 0;
  for (let i = 0; i < n; i++) { const v = Math.abs(x[i]); if (v > pk) pk = v; sum += x[i] * x[i]; }
  const w = Math.round(SR * 0.05);
  let best = 0, acc = 0;
  for (let i = 0; i < n; i++) { acc += x[i] * x[i]; if (i >= w) acc -= x[i - w] * x[i - w]; if (acc > best) best = acc; }
  let i5 = 0, i90 = 0;
  for (let i = 0; i < n; i++) if (Math.abs(x[i]) >= pk * 0.05) { i5 = i; break; }
  for (let i = 0; i < n; i++) if (Math.abs(x[i]) >= pk * 0.9) { i90 = i; break; }
  const frames = stft(x);
  const edges = [0, 200, 800, 3000, 8000, SR / 2];
  const band = [0, 0, 0, 0, 0];
  let cen = 0, tot = 0;
  for (const m of frames) for (let b = 1; b < m.length; b++) {
    const f = (b * SR) / WIN, e = m[b] * m[b];
    cen += f * e; tot += e;
    for (let j = 0; j < 5; j++) if (f >= edges[j] && f < edges[j + 1]) { band[j] += e; break; }
  }
  // スマホのスピーカー相当：500Hz より下を落として（2次）から測る
  const g = Math.tan((Math.PI * 500) / SR), kq = Math.SQRT2, a1 = 1 / (1 + g * (g + kq)), a2 = g * a1, a3 = g * a2;
  let c1 = 0, c2 = 0, pb = 0, pacc = 0;
  const hp = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v3 = x[i] - c2, v1 = a1 * c1 + a2 * v3, v2 = c2 + a2 * c1 + a3 * v3; c1 = 2 * v1 - c1; c2 = 2 * v2 - c2; hp[i] = x[i] - kq * v1 - v2; }
  for (let i = 0; i < n; i++) { pacc += hp[i] * hp[i]; if (i >= w) pacc -= hp[i - w] * hp[i - w]; if (pacc > pb) pb = pacc; }
  let end = 0;
  for (let i = Math.max(0, n - Math.round(SR * 0.002)); i < n; i++) end = Math.max(end, Math.abs(x[i]));
  // スマホで聞こえる分について：重心（低いほど重く聞こえる）と、音程のはっきり具合（高いほど「ポ」「ピ」と澄んで聞こえる）
  let pc = 0, pt = 0, crest = 0, cw = 0;
  for (const m of stft(hp)) {
    let e = 0, mx = 0;
    for (let b = 4; b < m.length; b++) { const v = m[b] * m[b]; e += v; if (v > mx) mx = v; pc += ((b * SR) / WIN) * v; }
    pt += e;
    if (e > 0) { crest += e * 10 * Math.log10(mx / (e / (m.length - 4))); cw += e; }
  }
  // 鳴っている長さ：最大値の 1/10 を超えている区間
  let a10 = 0, b10 = 0;
  for (let i = 0; i < n; i++) if (Math.abs(x[i]) >= pk * 0.1) { a10 = i; break; }
  for (let i = n - 1; i >= 0; i--) if (Math.abs(x[i]) >= pk * 0.1) { b10 = i; break; }
  return {
    dur: n / SR, peak: pk, rms: dB(Math.sqrt(sum / n)), loud: dB(Math.sqrt(best / Math.min(w, n))),
    phone: dB(Math.sqrt(pb / Math.min(w, n))), att: ((i90 - i5) / SR) * 1000, cen: tot ? cen / tot : 0, band: band.map((e) => Math.round((100 * e) / (tot || 1))), end: dB(end), frames,
    pcen: pt ? pc / pt : 0, tone: cw ? crest / cw : 0, len: ((b10 - a10) / SR) * 1000,
  };
}

// ---- PNG -------------------------------------------------------------------
const crcT = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcT[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const FONT = {
  a: '.#.#.#####.##.#', b: '##.#.###.#.###.', c: '.###..#..#...##', d: '##.#.##.##.###.', e: '####..##.#..###', f: '####..##.#..#..', g: '.###..#.##.#.##',
  h: '#.##.#####.##.#', i: '###.#..#..#.###', j: '..#..#..##.#.#.', k: '#.##.###.#.##.#', l: '#..#..#..#..###', m: '#.########.##.#', n: '##.#.##.##.##.#',
  o: '.#.#.##.##.#.#.', p: '##.#.###.#..#..', q: '.#.#.##.#.#...#', r: '##.#.###.#.##.#', s: '.###...#...###.', t: '###.#..#..#..#.', u: '#.##.##.##.####',
  v: '#.##.##.##.#.#.', w: '#.##.########.#', x: '#.##.#.#.#.##.#', y: '#.##.#.#..#..#.', z: '###..#.#.#..###',
  0: '####.##.##.####', 1: '.#.##..#..#.###', 2: '###..#####..###', 3: '###..####..####', 4: '#.##.####..#..#', 5: '####..###..####',
  6: '####..####.####', 7: '###..#..#..#..#', 8: '####.#####.####', 9: '####.####..####', '.': '.............#.', '-': '......###......', ' ': '...............',
};
for (const [c, g] of Object.entries(FONT)) if (g.length !== 15) throw new Error(`font ${c}: ${g.length}`);
class Img {
  constructor(w, h) { this.w = w; this.h = h; this.d = Buffer.alloc(w * h * 3, 14); }
  px(x, y, r, g, b) { if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const i = (y * this.w + x) * 3; this.d[i] = r; this.d[i + 1] = g; this.d[i + 2] = b; }
  text(s, x, y, c = [235, 230, 215]) {
    for (const ch of String(s).toLowerCase()) {
      const g = FONT[ch] || FONT[' '];
      for (let r = 0; r < 5; r++) for (let q = 0; q < 3; q++) if (g[r * 3 + q] === '#') for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) this.px(x + q * 2 + a, y + r * 2 + b, ...c);
      x += 8;
    }
  }
  save(file) { fs.writeFileSync(file, png(this.w, this.h, this.d)); }
}
function heat(v) { // 0〜1 → 黒・藍・紫・朱・黄・白
  const stops = [[0, 0, 0, 0], [0.25, 20, 24, 90], [0.5, 120, 30, 120], [0.72, 220, 70, 40], [0.9, 250, 200, 60], [1, 255, 255, 255]];
  v = Math.max(0, Math.min(1, v));
  for (let i = 1; i < stops.length; i++) if (v <= stops[i][0]) {
    const a = stops[i - 1], b = stops[i], t = (v - a[0]) / (b[0] - a[0]);
    return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
  }
  return [255, 255, 255];
}
const PXS = Number(process.env.PXS || 260); // 1秒あたりの画素
const SPEC_H = 150, WAVE_H = 34, PAD = 8, LABEL = 14, MAXW = 1500, F0 = 60, F1 = 20000;
function panel(img, x0, y0, name, x, m) {
  const w = Math.min(MAXW - 2 * PAD, Math.max(60, Math.round(Math.min(x.length / SR, 3.2) * PXS)));
  img.text(`${name} ${m.dur.toFixed(2)}s ${m.loud.toFixed(0)}db`, x0, y0);
  const wy = y0 + LABEL;
  for (let c = 0; c < w; c++) {
    const a = Math.floor((c / PXS) * SR), b = Math.min(x.length, Math.floor(((c + 1) / PXS) * SR));
    let lo = 0, hi = 0;
    for (let i = a; i < b; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
    for (let y = Math.round(WAVE_H / 2 - hi * (WAVE_H / 2)); y <= Math.round(WAVE_H / 2 - lo * (WAVE_H / 2)); y++) img.px(x0 + c, wy + y, 200, 190, 160);
  }
  const sy = wy + WAVE_H + 2;
  for (let c = 0; c < w; c++) {
    const fr = m.frames[Math.min(m.frames.length - 1, Math.round(((c / PXS) * SR) / HOP))];
    for (let r = 0; r < SPEC_H; r++) {
      const f = F0 * (F1 / F0) ** (1 - r / SPEC_H);
      const bin = Math.max(1, Math.min(WIN / 2 - 1, (f * WIN) / SR));
      const b0 = Math.floor(bin), v = fr ? fr[b0] + (fr[Math.min(WIN / 2 - 1, b0 + 1)] - fr[b0]) * (bin - b0) : 0;
      const col = heat((dB(v) + 84) / 84);
      img.px(x0 + c, sy + r, col[0], col[1], col[2]);
    }
  }
  for (const f of [100, 1000, 10000]) { const r = Math.round(SPEC_H * (1 - Math.log(f / F0) / Math.log(F1 / F0))); for (let c = 0; c < w; c += 4) img.px(x0 + c, sy + r, 90, 90, 90); }
  return w;
}

// ---- 実行 ------------------------------------------------------------------
function wav(file, chans) {
  const n = chans[0].length, c = chans.length, b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, chans[k][i])) * 32767), 44 + (i * c + k) * 2);
  fs.writeFileSync(file, b);
}
// 録音を時間軸に沿って描く（1段 12 秒）
function timeline(file, marksFile) {
  const b = fs.readFileSync(file);
  const ch = b.readUInt16LE(22), n = (b.length - 44) / (2 * ch);
  SR = b.readUInt32LE(24);
  const x = new Float32Array(n);
  let over = 0;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = 0; k < ch; k++) { const s = b.readInt16LE(44 + (i * ch + k) * 2); if (Math.abs(s) >= 32700) over++; v += s / 32768; }
    x[i] = v / ch;
  }
  const marks = marksFile ? JSON.parse(fs.readFileSync(marksFile, 'utf8')) : [];
  const m = measure(x);
  const SEC = 12, PX = 118, W = SEC * PX + PAD * 2, rows = Math.ceil(n / SR / SEC), LAB = 54, rowH = LAB + WAVE_H + SPEC_H + 14;
  const img = new Img(W, rows * rowH + PAD * 2);
  for (let r = 0; r < rows; r++) {
    const y0 = PAD + r * rowH, wy = y0 + LAB, sy = wy + WAVE_H + 2, t0 = r * SEC;
    for (let c = 0; c < SEC * PX; c++) {
      const a = Math.floor((t0 + c / PX) * SR), e = Math.min(n, Math.floor((t0 + (c + 1) / PX) * SR));
      if (a >= n) break;
      let lo = 0, hi = 0;
      for (let i = a; i < e; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
      for (let y = Math.round(WAVE_H / 2 - hi * (WAVE_H / 2)); y <= Math.round(WAVE_H / 2 - lo * (WAVE_H / 2)); y++) img.px(PAD + c, wy + y, 200, 190, 160);
      const fr = m.frames[Math.min(m.frames.length - 1, Math.round(a / HOP))];
      for (let q = 0; q < SPEC_H; q++) {
        const f = F0 * (F1 / F0) ** (1 - q / SPEC_H), bin = Math.max(1, Math.min(WIN / 2 - 1, (f * WIN) / SR)), b0 = Math.floor(bin);
        const col = heat((dB(fr[b0] + (fr[Math.min(WIN / 2 - 1, b0 + 1)] - fr[b0]) * (bin - b0)) + 84) / 84);
        img.px(PAD + c, sy + q, col[0], col[1], col[2]);
      }
    }
    for (let sec = 0; sec <= SEC; sec++) { const c = PAD + sec * PX; for (let y = sy + SPEC_H; y < sy + SPEC_H + 5; y++) img.px(c, y, 150, 150, 150); if (sec < SEC) img.text(String(t0 + sec), c + 3, sy + SPEC_H + 2, [150, 150, 150]); }
    let lane = 0;
    for (const k of marks.filter((v) => v.t >= t0 && v.t < t0 + SEC)) {
      const c = PAD + Math.round((k.t - t0) * PX), ly = y0 + (lane++ % 4) * 12;
      const col = k.can === false ? [120, 120, 120] : [240, 200, 90];
      for (let y = ly + 10; y < sy + SPEC_H; y += 2) img.px(c, y, ...col);
      img.text(k.name, c + 2, ly, col);
    }
  }
  const outFile = file.replace(/\.wav$/, '.png');
  img.save(outFile);
  console.log(`${path.basename(file)}: ${(n / SR).toFixed(1)}s @${SR}Hz  peak ${m.peak.toFixed(3)}  loudest 50ms ${m.loud.toFixed(1)}dB  whole ${m.rms.toFixed(1)}dB  full-scale samples ${over}  → ${outFile}`);
}
if (wavIn) { timeline(wavIn, marksIn); process.exit(0); }

if (out) fs.mkdirSync(out, { recursive: true });
console.log('name         dur   peak  loud phone  mix  pmix   att   centroid  <200 <800 <3k <8k 8k+  end   ms   pcen tone   len');
const rows = [];
let total = 0, totalMs = 0;
for (const name of names) {
  const t0 = performance.now();
  const r = render(name, SR);
  const ms = performance.now() - t0;
  const chans = Array.isArray(r) ? r : [r];
  const x = chans[0];
  const m = measure(x);
  const cue = CUES[name] || { g: 0 };
  total += m.dur; totalMs += ms;
  rows.push({ name, x, m });
  console.log(
    `${name.padEnd(12)} ${m.dur.toFixed(2).padStart(5)} ${m.peak.toFixed(2)} ${m.loud.toFixed(0).padStart(5)} ${m.phone.toFixed(0).padStart(5)} ${(m.loud + cue.g).toFixed(0).padStart(5)} ${(m.phone + cue.g).toFixed(0).padStart(5)} ` +
    `${m.att.toFixed(1).padStart(6)} ${m.cen.toFixed(0).padStart(7)}   ${m.band.map((v) => String(v).padStart(3)).join('  ')} ${m.end.toFixed(0).padStart(5)} ${ms.toFixed(0).padStart(4)} ${m.pcen.toFixed(0).padStart(6)} ${m.tone.toFixed(0).padStart(4)} ${m.len.toFixed(0).padStart(5)}`,
  );
  for (const c of chans) for (let i = 0; i < c.length; i++) if (!Number.isFinite(c[i])) { console.log(`  !! ${name}: non-finite sample at ${i}`); break; }
  if (out) wav(path.join(out, `${name}.wav`), chans);
}
console.log(`total ${total.toFixed(1)}s of audio, rendered in ${totalMs.toFixed(0)}ms @${SR}Hz`);

if (out) {
  // 一覧画像（1枚に入るだけ並べる）
  const rowH = LABEL + WAVE_H + SPEC_H + 12;
  let sheet = 0, img = null, cx = PAD, cy = PAD;
  const SHEET_H = Number(process.env.SHEET_H || rowH * 5 + PAD * 2);
  const flush = () => { if (img) { img.save(path.join(out, `sheet-${String(sheet).padStart(2, '0')}.png`)); sheet++; } img = null; };
  for (const { name, x, m } of rows) {
    const w = Math.min(MAXW - 2 * PAD, Math.max(60, Math.round(Math.min(x.length / SR, 3.2) * PXS)));
    const need = Math.max(w, (name.length + 14) * 8);
    if (img && cx + need > MAXW - PAD) { cx = PAD; cy += rowH; }
    if (img && cy + rowH > SHEET_H) flush();
    if (!img) { img = new Img(MAXW, SHEET_H); cx = PAD; cy = PAD; }
    panel(img, cx, cy, name, x, m);
    cx += need + 14;
  }
  flush();
  console.log(`wrote ${sheet} sheet(s) and ${rows.length} wav(s) to ${out}`);
}
