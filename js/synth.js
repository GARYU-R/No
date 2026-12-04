// 一閃 — 効果音の合成
// 音声ファイルは使わない。すべての音をここで計算して作る（ブラウザと Node の両方で動く純粋な関数）。
//   render(name, sr) → Float32Array（モノラル）または [左, 右]。値は -1〜1
// 素材は4つ：木（拍子木・札）・皮（太鼓）・鉄（刀）・絃（三味線）。そこに風切りと「裂ける」雑音を重ねる。
// 方針：小さな出来事（操作・札・気）は、旋律を持たない乾いた短い音にする。
//       鉄の響きと残響は大きな出来事（激突・会心・閃・一本）のために取っておき、その差で気持ちよさを出す。

const TAU = Math.PI * 2;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

// ---- 配列の小道具 ----------------------------------------------------------
function mix(dst, src, at = 0, g = 1) {
  const n = Math.min(src.length, dst.length - at);
  for (let i = 0; i < n; i++) dst[at + i] += src[i] * g;
  return dst;
}
function mul(x, e) {
  const n = Math.min(x.length, e.length);
  for (let i = 0; i < n; i++) x[i] *= e[i];
  for (let i = n; i < x.length; i++) x[i] = 0;
  return x;
}
function peak(x) { let m = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > m) m = v; } return m; }
function norm(x, to = 1) {
  const m = peak(x);
  if (m > 1e-9) { const g = to / m; for (let i = 0; i < x.length; i++) x[i] *= g; }
  return x;
}

class Kit {
  constructor(sr, seed) { this.sr = sr; this.rnd = rng(seed); this.cap = 10; }
  len(sec) { return Math.max(1, Math.round(sec * this.sr)); }
  at(sec) { return Math.max(0, Math.round(sec * this.sr)); }
  r(a, b) { return a + this.rnd() * (b - a); }

  noise(sec) {
    const o = new Float32Array(this.len(sec));
    for (let i = 0; i < o.length; i++) o[i] = this.rnd() * 2 - 1;
    return o;
  }
  // a → b へ指数で動く曲線。pow>1 で後半ほど急に動く
  glide(sec, a, b, pow = 1) {
    const n = this.len(sec), o = new Float32Array(n), r = Math.log(b / a);
    for (let i = 0; i < n; i++) o[i] = a * Math.exp(r * (i / n) ** pow);
    return o;
  }
  // 打撃の包絡：att 秒で立ち上がり、時定数 tau 秒で消える
  perc(sec, tau, att = 0.0005) {
    const n = this.len(sec), o = new Float32Array(n), r = Math.exp(-1 / (tau * this.sr)), na = att * this.sr;
    let e = 1;
    for (let i = 0; i < n; i++) { o[i] = i < na ? (i / na) * e : e; e *= r; }
    return o;
  }
  // 山なりの包絡（0 → 1 → 0）。pk は頂点の位置（0〜1）
  hill(sec, pk = 0.5, pow = 1) {
    const n = this.len(sec), o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const a = u < pk ? u / pk : (1 - u) / (1 - pk);
      o[i] = (a * a * (3 - 2 * a)) ** pow;
    }
    return o;
  }
  // 正弦波。f は数値か、1サンプルごとの周波数の配列
  sine(sec, f, ph = 0) {
    const n = this.len(sec), o = new Float32Array(n), k = TAU / this.sr;
    if (typeof f === 'number') { for (let i = 0; i < n; i++) o[i] = Math.sin(ph + k * f * i); return o; }
    let p = ph;
    const last = f.length - 1;
    for (let i = 0; i < n; i++) { o[i] = Math.sin(p); p += k * f[i < last ? i : last]; }
    return o;
  }
  // 減衰する正弦波の束（モード合成）。list: [周波数, 振幅, 時定数, 位相]
  modes(sec, list) {
    const n = this.len(sec), o = new Float32Array(n);
    for (const [f, a, tau, ph = 0] of list) {
      if (f >= this.sr * 0.47) continue;
      const w = (TAU * f) / this.sr, r = Math.exp(-1 / (tau * this.sr));
      const c = 2 * r * Math.cos(w), r2 = r * r;
      let y1 = (a / r) * Math.sin(ph - w), y2 = (a / r2) * Math.sin(ph - 2 * w);
      const m = Math.min(n, Math.ceil(tau * this.sr * 9));
      for (let i = 0; i < m; i++) { const y = c * y1 - r2 * y2; o[i] += y; y2 = y1; y1 = y; }
    }
    return o;
  }
  // 状態変数フィルタ。fc は数値か配列。type: 'lp' | 'bp' | 'hp'（bp は中心で等倍）
  filt(x, type, fc, q = 0.707) {
    const n = x.length, o = new Float32Array(n), kk = 1 / q, sr = this.sr;
    const arr = typeof fc !== 'number';
    const last = arr ? fc.length - 1 : 0;
    let g = 0, a1 = 0, a2 = 0, a3 = 0, ic1 = 0, ic2 = 0;
    const set = (f) => {
      g = Math.tan(Math.PI * Math.min(0.48, Math.max(8 / sr, f / sr)));
      a1 = 1 / (1 + g * (g + kk)); a2 = g * a1; a3 = g * a2;
    };
    set(arr ? fc[0] : fc);
    const mode = type === 'lp' ? 0 : type === 'bp' ? 1 : 2;
    for (let i = 0; i < n; i++) {
      if (arr && (i & 7) === 0) set(fc[i < last ? i : last]);
      const v3 = x[i] - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
      o[i] = mode === 0 ? v2 : mode === 1 ? kk * v1 : x[i] - kk * v1 - v2;
    }
    return o;
  }
  // 歪み（倍音を足して太くする。小さなスピーカーでも低音の存在が分かるように）
  drive(x, g) {
    const k = 1 / Math.tanh(g);
    for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g) * k;
    return x;
  }
}

// 重ね合わせ。fn は [開始秒, 音量, 波形] の並びを返す。
// fn の中で作る素材は、この音の長さ（k.cap）より先を計算しない
function lay(k, dur, fn) {
  const prev = k.cap;
  k.cap = Math.min(prev, dur);
  const parts = fn();
  k.cap = prev;
  const o = new Float32Array(k.len(dur));
  const nf = k.len(0.003);
  for (const [at, g, x] of parts) {
    if (x.length > nf * 2) for (let i = 0; i < nf; i++) x[x.length - 1 - i] *= i / nf; // 途中で切れる層の「プツッ」を防ぐ
    mix(o, x, k.at(at), g);
  }
  return o;
}

// ---- 素材 ------------------------------------------------------------------
// 素材はどれも最大値 1 にそろえて返す（重ねるときの音量を決めやすくするため）
// 鋭い立ち上がり（高域の雑音の一瞬）
function tick(k, tau = 0.0012, hz = 3200) {
  return norm(mul(k.filt(k.noise(tau * 8), 'hp', hz), k.perc(tau * 8, tau, 0.0002)));
}
// 帯域雑音の一打
function burst(k, sec, type, hz, q, tau, att = 0.0004) {
  const d = Math.min(k.cap, sec);
  return norm(mul(k.filt(k.noise(d), type, hz, q), k.perc(d, tau, att)));
}
// 木：拍子木・札
function wood(k, f, tau, { click = 0.5, body = 0 } = {}) {
  const dur = Math.min(k.cap, tau * 8 + 0.02);
  const o = k.modes(dur, [[f, 1, tau], [f * 2.71, 0.42, tau * 0.55], [f * 4.33, 0.2, tau * 0.36], [f * 6.1, 0.09, tau * 0.25]]);
  if (body) mix(o, k.modes(dur, [[f * 0.5, body, tau * 1.5]]));
  norm(o);
  if (click) mix(o, tick(k), 0, click);
  return norm(o);
}
// 板を叩く：音程を感じさせない木の一打（澄んだ「ポッ」にならないよう、雑音の鳴りと、消えるのが速い数本の鳴りで作る）。
// f は鳴りの中心。スマホのスピーカーでも重さが分かるよう、500Hz より上に置く
function knock(k, f, tau, { q = 2.2, hard = 0.4, low = 0.5, ring = 0.4 } = {}) {
  const dur = Math.min(k.cap, tau * 7 + 0.02);
  const o = burst(k, dur, 'bp', f, q, tau, 0.0003);
  if (ring) mix(o, norm(k.modes(dur, [[f * 0.93, 1, tau * 0.6, 0.3], [f * 1.37, 0.8, tau * 0.45, 1.1], [f * 1.94, 0.6, tau * 0.35, 2], [f * 2.71, 0.4, tau * 0.28, 0.6]])), 0, ring);
  if (low) mix(o, thump(k, f * 0.72, f * 0.34, { tp: tau * 0.8, tau: tau * 1.4, drv: 3 }), 0, low);
  if (hard) mix(o, burst(k, 0.02, 'bp', Math.min(4200, f * 3.1), 1.1, 0.0028, 0.0002), 0, hard);
  return norm(o);
}
// 低い一撃：音程が落ちる正弦波を歪ませる。
// 包絡を歪みの前後に半分ずつ掛ける（前だけだと、歪みで潰れて低音が鳴りっぱなしになる）
function thump(k, f0, f1, { tp = 0.02, tau = 0.08, drv = 2.5, att = 0.001, dur } = {}) {
  const d = Math.min(k.cap, dur ?? tau * 6 + 0.03), n = k.len(d), fr = new Float32Array(n);
  for (let i = 0; i < n; i++) fr[i] = f1 + (f0 - f1) * Math.exp(-(i / k.sr) / tp);
  const x = k.drive(mul(k.sine(d, fr), k.perc(d, tau * 2, att)), drv);
  return norm(mul(x, k.perc(d, tau * 2, 0.0001)));
}
// 皮：太鼓。叩いた瞬間に音程が下がる。knock は小さなスピーカーでも聞こえる高さの胴鳴り
function skin(k, f, tau, { slap = 0.9, stick = 0.35, bend = 0.9, drv = 1.8, knock = 0.75, body = 0.42 } = {}) {
  const dur = Math.min(k.cap, tau * 5 + 0.05), n = k.len(dur), sr = k.sr;
  const f1 = new Float32Array(n), f2 = new Float32Array(n), f3 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = f * (1 + bend * Math.exp(-(i / sr) / 0.02));
    f1[i] = v; f2[i] = v * 1.59; f3[i] = v * 2.14; // 丸い膜の振動の比
  }
  const o = mul(k.sine(dur, f1), k.perc(dur, tau * 2, 0.001));
  mix(o, mul(k.sine(dur, f2), k.perc(dur, tau * 0.9, 0.001)), 0, 0.4);
  mix(o, mul(k.sine(dur, f3), k.perc(dur, tau * 0.6, 0.001)), 0, 0.22);
  mul(k.drive(norm(o), drv), k.perc(dur, tau * 2, 0.0001));
  for (let i = 0; i < n; i++) o[i] *= body;
  if (knock) mix(o, thump(k, Math.min(520, f * 7), Math.min(320, f * 4.4), { tp: 0.025, tau: Math.min(0.14, tau * 0.35), drv: 2 }), 0, knock);
  if (slap) mix(o, norm(mul(k.filt(k.noise(0.12), 'lp', k.glide(0.12, 1900, 320, 0.6), 0.8), k.perc(0.12, 0.022, 0.0006))), 0, slap);
  if (stick) mix(o, burst(k, 0.02, 'bp', 2600, 1.2, 0.003, 0.0002), 0, stick);
  return norm(o);
}
// 鉄：刀。倍音が整数比にならない「キィン」。うなり（beat）で揺らぐ
function metal(k, base, { n = 9, tau = 0.3, beat = 0.004, tilt = 0.3, dur } = {}) {
  const R = [1, 1.19, 1.47, 1.73, 2.09, 2.38, 2.76, 3.21, 3.67, 4.15, 4.62, 5.2];
  const list = [];
  for (let i = 0; i < n; i++) {
    const f = base * R[i] * k.r(0.985, 1.015);
    const a = (1 / (1 + i * tilt)) * k.r(0.6, 1);
    const t = (tau / (1 + i * 0.2)) * k.r(0.8, 1.2);
    const ph = k.r(0, TAU);
    list.push([f, a * 0.6, t, ph], [f * (1 + beat * k.r(0.5, 1.5)), a * 0.4, t * 0.9, ph + 1]);
  }
  return norm(k.modes(Math.min(k.cap, dur ?? tau * 5 + 0.05), list));
}
// 砕ける：高い音の粒がばらばらに鳴る
function shatter(k, n, lo, hi, span, tLo = 0.015, tHi = 0.09) {
  const o = new Float32Array(k.len(span + tHi * 7));
  for (let j = 0; j < n; j++) {
    const f = lo * (hi / lo) ** k.rnd(), tau = k.r(tLo, tHi);
    mix(o, k.modes(tau * 7, [[f, k.r(0.4, 1), tau, k.r(0, TAU)], [f * 1.007, 0.4, tau * 0.8, 0]]), k.at(span * k.rnd() ** 1.5));
  }
  return norm(o);
}
// 鐘
function bell(k, f, tau = 1.3) {
  const R = [1, 2.0, 2.76, 3.41, 4.07, 5.43, 6.8], A = [1, 0.7, 0.5, 0.4, 0.28, 0.18, 0.1];
  const list = [];
  R.forEach((r, i) => {
    const t = tau / (1 + 0.4 * i);
    list.push([f * r, A[i] * 0.6, t, i], [f * r * 1.003, A[i] * 0.4, t * 0.9, i + 2]);
  });
  return norm(k.modes(Math.min(k.cap, tau * 4), list));
}
// 絃：琴。倍音ごとに消える速さが違う
function pluck(k, f, { tau = 0.6, bright = 1, pos = 0.23, pick = 0.4, dur } = {}) {
  const K = Math.min(22, Math.floor((k.sr * 0.45) / f));
  const list = [];
  for (let h = 1; h <= K; h++) {
    const fh = f * h * Math.sqrt(1 + 0.00016 * h * h);
    const a = Math.abs(Math.sin(Math.PI * h * pos)) / h ** (1.9 - 0.75 * bright);
    list.push([fh, a, tau / (1 + (0.28 / bright) * (h - 1) ** 1.25), h * 0.7]);
  }
  const o = norm(k.modes(Math.min(k.cap, dur ?? tau * 5 + 0.1), list));
  if (pick) mix(o, burst(k, 0.03, 'bp', Math.min(f * 4, 5000), 1, 0.005, 0.0003), 0, pick);
  return norm(o);
}
// 三味線：硬く明るい撥弦に、撥が皮を叩く音
function shami(k, f, tau = 0.45) {
  const o = pluck(k, f, { tau, bright: 1.45, pos: 0.12, pick: 0.7 });
  mix(o, burst(k, 0.05, 'bp', 950, 0.8, 0.012), 0, 0.5);
  return norm(o);
}
// 風切り：帯域を動かしながら山なりに鳴る雑音
function air(k, sec, f0, f1, { q = 2, pow = 1, pk = 0.5, type = 'bp', sharp = 1 } = {}) {
  return norm(mul(k.filt(k.noise(sec), type, k.glide(sec, f0, f1, pow), q), k.hill(sec, pk, sharp)));
}
// 裂ける：下がっていく帯域雑音に、不規則なざらつきを掛ける
function rip(k, sec, f0, f1, { q = 1, tau = 0.05, rough = 0.6, att = 0.002, pow = 0.7 } = {}) {
  const x = k.filt(k.noise(sec), 'bp', k.glide(sec, f0, f1, pow), q);
  const e = k.perc(sec, tau, att);
  if (rough) {
    const lf = k.filt(k.noise(sec), 'lp', 150, 0.7);
    const m = peak(lf) || 1;
    for (let i = 0; i < e.length; i++) e[i] *= 1 - rough + rough * Math.min(1, (Math.abs(lf[i]) / m) * 2.2);
  }
  return norm(mul(x, e));
}
// ばらばらに立つ小さな包絡（飛沫）
function grains(k, sec, n, t0, t1, tauLo, tauHi) {
  const o = new Float32Array(k.len(sec));
  for (let j = 0; j < n; j++) {
    const at = k.at(k.r(t0, t1)), tau = k.r(tauLo, tauHi), a = k.r(0.3, 1), m = Math.min(o.length - at, k.len(tau * 6));
    for (let i = 0; i < m; i++) o[at + i] += a * Math.exp(-(i / k.sr) / tau);
  }
  return o;
}
const splat = (k, sec, n, hz = 2300) => norm(mul(k.filt(k.noise(sec), 'hp', hz), grains(k, sec, n, 0, sec * 0.7, 0.004, 0.011)));

// ---- 組み立て --------------------------------------------------------------
// 音量の配分の方針：スマホのスピーカーは 400Hz より下がほとんど出ない。
// だから打撃の「芯」は 200〜600Hz と 1〜4kHz に置き、それより低い音はイヤホン向けの上乗せにする。

// 斬撃が肉を断つ音。s（0〜1）が大きいほど重く長い
function cut(k, s) {
  return k.drive(norm(lay(k, 0.42 + 0.3 * s, () => [
    [0, 0.7, burst(k, 0.05, 'hp', 5200, 0.7, 0.011, 0.0003)],                                             // シャ
    [0, 1.4, rip(k, 0.1 + 0.08 * s, 5200 - 900 * s, 620 - 200 * s, { q: 0.8, tau: 0.04 + 0.035 * s })],    // ズバ
    [0, 0.8, thump(k, 640 - 80 * s, 300 - 50 * s, { tp: 0.012, tau: 0.03 + 0.025 * s, drv: 3 })],          // 打撃の芯
    [0, 0.3 + 0.15 * s, thump(k, 172 - 30 * s, 64 - 12 * s, { tp: 0.02, tau: 0.06 + 0.07 * s, drv: 2.6 + s })], // 重み
    [0.03, 0.35, splat(k, 0.22, 12)],
  ])), 1.4);
}
// 閃が決まった音。s が大きいほど爆ぜる
function xhit(k, s) {
  return k.drive(norm(lay(k, 0.75 + 1.0 * s, () => {
    const parts = [
      [0, 1, tick(k, 0.004, 2500)],
      [0, 1.4, rip(k, 0.16 + 0.16 * s, 6500, 480 - 140 * s, { q: 0.8, tau: 0.075 + 0.1 * s, rough: 0.7 })],
      [0, 1.2, burst(k, 0.5, 'lp', 2300 - 500 * s, 0.7, 0.05 + 0.06 * s, 0.001)],                           // 中域の厚み
      [0, 0.9, burst(k, 0.16, 'bp', 2700 - 500 * s, 0.6, 0.03 + 0.025 * s, 0.0005)],                        // 破裂（小さなスピーカーでも大技と分かる帯域）
      [0, 0.8, thump(k, 560 - 80 * s, 260 - 40 * s, { tp: 0.02, tau: 0.05 + 0.05 * s, drv: 3.5 })],          // 芯
      [0, 0.2 + 0.08 * s, thump(k, 152 - 30 * s, 62 - 10 * s, { tp: 0.03, tau: 0.13 + 0.17 * s, drv: 3 + s })], // 重み（深すぎる低音は音量の余裕を食うだけなので入れない）
      [0.035, 0.35, splat(k, 0.3, 18, 2000)],
    ];
    if (s > 0.5) parts.push([0, 0.3 * s, burst(k, 0.9, 'lp', 520, 0.8, 0.16 + 0.2 * s, 0.002)]);
    if (s > 0.85) { // 「ァァァン」と尾を引く
      parts.push([0.01, 0.35, burst(k, 1.2, 'bp', 5200, 0.6, 0.3, 0.004)]);
      parts.push([0.01, 0.45, burst(k, 1.0, 'bp', 1400, 0.7, 0.25, 0.004)]);
      parts.push([0.01, 0.3, metal(k, 3600, { n: 10, tau: 0.55 })]);
    }
    return parts;
  })), 1.3 + 0.7 * s);
}
// 閃の溜めの音（xCharge）が高まりきる位置（秒）。鳴らす側は、暗転の瞬間がここに来るよう途中から鳴らす
export const XCHARGE_PEAK = 0.9;
// 気を溜める「ゴゴゴ…」。0.24秒で満ちる（演出で気が増える瞬間に合わせてある）
function charge(k, s) {
  const D = 0.56, n = k.len(D), sr = k.sr, T = 0.24;
  const rum = k.drive(norm(k.filt(k.noise(D), 'lp', 700, 1.3)), 2);
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = N.D3 * (1 + (0.25 + 0.2 * s) * Math.min(1, i / sr / T));
  const growl = k.drive(mix(k.sine(D, f), k.sine(D, f.map((v) => v * 1.5)), 0, 0.6), 3.5);
  const gather = norm(k.filt(k.noise(D), 'bp', k.glide(D, 600, 3800 + 1500 * s, 0.6), 2.2));
  const o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const e = t < T ? (t / T) ** 1.3 : Math.exp(-(t - T) / 0.1);
    const am = 0.5 + 0.5 * Math.sin(TAU * (17 + 5 * s) * t);
    const ge = t < T ? (t / T) ** 2 : Math.exp(-(t - T) / 0.02);
    o[i] = (rum[i] * 0.9 + growl[i] * 0.7) * am * e + gather[i] * 0.95 * ge;
  }
  return o;
}
const N = {
  D3: 146.83, D4: 293.66, Eb4: 311.13, G4: 392, A4: 440, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, B5: 987.77,
  D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760, D7: 2349.32,
};
// 気が増えた音：吸い込んで灯る「シュボッ」。旋律は持たせず、段が上がるほど明るく鋭くなる。
// 五つ目（満ちた）だけ、刃が光る細い鉄の音と重い一打が付く
function kiUp(k, lv) {
  const u = (lv - 1) / 4, top = lv >= 5;
  return lay(k, top ? 1.3 : 0.34, () => {
    const D = 0.09, at = D * 0.78;
    const suck = norm(mul(k.filt(k.noise(D), 'bp', k.glide(D, 900 + 500 * u, 2600 + 1900 * u, 1.3), 2.4), k.hill(D, 0.78, 1.3)));
    const parts = [
      [0, 0.6, suck],                                                                             // 吸い込む「シュ」
      [at, 1, knock(k, 700 + 330 * u, 0.02, { q: 1.5, hard: 0.35 + 0.25 * u, low: 0.45, ring: 0.25 })], // 灯る「ボッ」
      [at, 0.5, burst(k, 0.09, 'lp', 1500 + 900 * u, 0.8, 0.014, 0.0006)],
    ];
    if (top) {
      parts.push([at, 0.55, thump(k, 300, 96, { tp: 0.03, tau: 0.1, drv: 3.4 })]);                 // 重い一打
      parts.push([at, 0.7, burst(k, 0.16, 'bp', 620, 1.2, 0.04, 0.0005)]);
      parts.push([at + 0.02, 0.45, norm(k.modes(1.1, [[4186, 0.6, 0.32, 0.4], [4203, 0.35, 0.28, 1.3], [6270, 0.45, 0.22, 2], [8400, 0.25, 0.15, 0.7]]))]); // 刃が光る「キィン」
      parts.push([at + 0.02, 0.3, burst(k, 0.02, 'hp', 6000, 0.7, 0.004, 0.0002)]);
    }
    return parts;
  });
}
function ippon(k, extra) {
  return lay(k, 1.7, () => [
    [0, 1, skin(k, 64, 0.5)],
    [0, 0.55, wood(k, 1250, 0.06, { click: 0.8 })],
    [0.13, 1.1, skin(k, 59, 0.9, { drv: 2.2 })],
    ...extra(),
  ]);
}
// 風：帯域を2段でしぼって「サー」という雑音っぽさを減らす
function gust(k, sec, fc, q) {
  return k.filt(k.filt(k.noise(sec), 'bp', fc, q), 'bp', fc, q * 0.55);
}

// ---- 音の一覧 --------------------------------------------------------------
const RECIPES = {
  // 操作：どれも乾いた木と板の音。音程を感じさせないよう、鳴りはごく短くする
  // 小さなボタン：板を指で叩く「コッ」
  tap: (k) => knock(k, 640, 0.009, { hard: 0.3, low: 0.45 }),
  // 札を選ぶ：駒を盤に置く「パチ」。どの手でも同じ音
  select: (k) => lay(k, 0.16, () => [
    [0, 0.3, tick(k, 0.001, 2400)],
    [0, 1, knock(k, 780, 0.012, { q: 2.4, hard: 0.45, low: 0.6 })],
  ]),
  // 札を決める：叩きつける「ダン!」
  lock: (k) => k.drive(norm(lay(k, 0.36, () => [
    [0, 0.6, tick(k, 0.0014, 2000)],
    [0, 1, knock(k, 700, 0.024, { q: 1.5, hard: 0.5, low: 0.2 })],                                   // 盤ごと鳴る
    [0, 0.6, burst(k, 0.06, 'bp', 1500, 1, 0.01, 0.0002)],                                         // 叩きつけた「パ」
    [0, 0.45, thump(k, 420, 150, { tp: 0.016, tau: 0.05, drv: 3.5 })],
    [0, 0.25, norm(mul(k.filt(k.noise(0.12), 'lp', k.glide(0.12, 1700, 320, 0.6), 0.8), k.perc(0.12, 0.022, 0.0006)))],
  ])), 1.3),
  // 相手が決めた：同じ音が、少し遠くで鳴る
  oppLock: (k) => k.filt(lay(k, 0.36, () => [
    [0, 1, knock(k, 620, 0.026, { q: 1.5, hard: 0.3, low: 0.3 })],
    [0, 0.35, thump(k, 360, 140, { tp: 0.016, tau: 0.05, drv: 3 })],
    [0, 0.25, norm(mul(k.filt(k.noise(0.12), 'lp', k.glide(0.12, 1300, 300, 0.6), 0.8), k.perc(0.12, 0.024, 0.0008)))],
  ]), 'lp', 2400),
  // 相手が迷った：足の位置を直す「ザッ」
  drop: (k) => {
    const D = 0.11, e = k.hill(D, 0.25);
    const lf = k.filt(k.noise(D), 'lp', 220, 0.7), m = peak(lf) || 1;
    for (let i = 0; i < e.length; i++) e[i] *= 0.4 + 0.6 * Math.min(1, (Math.abs(lf[i]) / m) * 2.4);
    return mul(k.filt(k.noise(D), 'bp', k.glide(D, 2400, 900, 0.7), 0.9), e);
  },
  // 残り時間：拍子木の「カッ」
  tick: (k) => lay(k, 0.16, () => [
    [0, 1, wood(k, 1180, 0.012, { click: 0.8 })],
    [0, 0.8, knock(k, 760, 0.012, { hard: 0.5, low: 0.4, ring: 0.2 })],
  ]),
  timeout: (k) => lay(k, 0.6, () => [
    [0, 1, thump(k, 320, 150, { tp: 0.06, tau: 0.12, drv: 2.5 })],
    [0, 0.5, burst(k, 0.3, 'lp', 700, 0.8, 0.05, 0.002)],
  ]),
  // 大きなボタン：低く短い「ドッ」
  confirm: (k) => k.drive(norm(lay(k, 0.32, () => [
    [0, 1, knock(k, 640, 0.03, { q: 1.3, hard: 0.3, low: 0.25 })],                                   // 胴の鳴り（スマホでも聞こえる高さ）
    [0, 0.45, thump(k, 380, 130, { tp: 0.02, tau: 0.055, drv: 3.5 })],
    [0, 0.4, norm(mul(k.filt(k.noise(0.1), 'lp', k.glide(0.1, 1900, 340, 0.6), 0.8), k.perc(0.1, 0.016, 0.0005)))],
  ])), 1.3),
  // 音を入れた：拍子木と太鼓「カッ ドン」
  modeOn: (k) => lay(k, 0.75, () => [
    [0, 0.9, wood(k, 1320, 0.04, { click: 0.8 })],
    [0.1, 1, skin(k, 82, 0.22, { slap: 0.8, drv: 2 })],
  ]),
  // 相手が来た：拍子木ふたつ
  join: (k) => lay(k, 0.8, () => [
    [0, 0.7, wood(k, 1320, 0.04, { click: 0.8 })],
    [0.17, 1, wood(k, 1320, 0.05, { click: 0.9 })],
    [0.17, 0.6, skin(k, 96, 0.16, { slap: 0.6 })],
  ]),

  // 勝負の流れ
  // 両者が決めた：踏み込む「ドッ」から、息を吸い込むような音が札の公開まで高まって、ふっと止まる
  ready: (k) => lay(k, 0.4, () => {
    const D = 0.368, n = k.len(D);
    const sw = norm(k.filt(k.noise(D), 'bp', k.glide(D, 520, 2800, 1.6), 1.8));
    for (let i = 0; i < n; i++) { const u = i / n; sw[i] *= (0.06 + 0.94 * u ** 2.2) * Math.min(1, i / (0.02 * k.sr)) * (u > 0.97 ? (1 - u) / 0.03 : 1); }
    return [
      [0, 1, knock(k, 660, 0.026, { q: 1.3, hard: 0.3, low: 0.25 })],
      [0, 0.4, thump(k, 360, 120, { tp: 0.018, tau: 0.045, drv: 3.2 })],
      [0, 0.4, norm(mul(k.filt(k.noise(0.1), 'lp', k.glide(0.1, 1600, 320, 0.6), 0.8), k.perc(0.1, 0.018, 0.0006)))],
      [0, 0.8, sw],
    ];
  }),
  flip: (k) => air(k, 0.11, 900, 3600, { q: 1.3, pk: 0.75 }),
  // 札が叩きつけられる「パァン」
  reveal: (k) => k.drive(norm(lay(k, 0.42, () => [
    [0, 1, tick(k, 0.0012, 2400)],
    [0, 1, burst(k, 0.12, 'bp', 1500, 0.7, 0.02, 0.0003)],
    [0, 0.8, knock(k, 780, 0.022, { q: 1.4, hard: 0.5, low: 0.2 })],
    [0, 0.55, thump(k, 400, 150, { tp: 0.015, tau: 0.05, drv: 3.4 })],
    [0, 0.15, thump(k, 120, 52, { tp: 0.03, tau: 0.09, drv: 2.5 })],
  ])), 1.3),
  step: (k) => lay(k, 0.2, () => [
    [0, 1, norm(mul(k.filt(k.noise(0.14), 'lp', k.glide(0.14, 1800, 400, 0.6), 0.8), k.perc(0.14, 0.035, 0.006)))],
    [0, 0.25, thump(k, 240, 120, { tp: 0.02, tau: 0.04, drv: 1.5 })],
  ]),
  dash: (k) => lay(k, 0.24, () => [
    [0, 1, norm(mul(k.filt(k.noise(0.16), 'lp', k.glide(0.16, 2600, 450, 0.6), 0.8), k.perc(0.16, 0.045, 0.004)))],
    [0, 0.3, thump(k, 260, 120, { tp: 0.02, tau: 0.045 })],
    [0, 0.35, air(k, 0.12, 2500, 6500, { q: 1.2 })],
  ]),
  swing: (k) => lay(k, 0.16, () => [
    [0, 1, air(k, 0.14, 1400, 5200, { q: 2.6, pow: 0.8, pk: 0.62 })],
    [0, 0.4, air(k, 0.14, 600, 1800, { q: 1.5, pk: 0.55 })],
  ]),
  wind: (k) => {
    const D = 0.95, n = k.len(D), fc = new Float32Array(n);
    for (let i = 0; i < n; i++) fc[i] = 440 * 2 ** (0.9 * Math.sin((Math.PI * i) / n));
    return mul(gust(k, D, fc, 3.2), k.hill(D, 0.4));
  },

  // 激突
  clash: (k) => k.drive(norm(lay(k, 1.5, () => [
    [0, 1, burst(k, 0.1, 'bp', 900, 0.7, 0.03)],
    [0, 0.5, thump(k, 300, 130, { tp: 0.015, tau: 0.05, drv: 3.5 })],
    [0, 0.9, metal(k, 1180, { n: 8, tau: 0.11, tilt: 0.25 })],
    [0.012, 0.9, metal(k, 2950, { n: 10, tau: 0.42 })],
    [0.012, 0.5, tick(k)],
  ])), 1.5),
  // 弾き：激突の弟分。当たりの芯は同じで、鉄の鳴りを短く切り上げた「ガキッ」
  parry: (k) => k.drive(norm(lay(k, 0.8, () => [
    [0, 0.9, burst(k, 0.08, 'bp', 1150, 0.7, 0.02)],
    [0, 0.5, thump(k, 360, 160, { tp: 0.013, tau: 0.04, drv: 3.2 })],
    [0, 0.9, metal(k, 1560, { n: 8, tau: 0.07, tilt: 0.25 })],
    [0.008, 0.6, metal(k, 3350, { n: 8, tau: 0.15 })],
    [0.008, 0.5, tick(k)],
  ])), 1.4),
  cut1: (k) => cut(k, 0.25),
  cut2: (k) => cut(k, 0.55),
  cut3: (k) => cut(k, 0.9),
  crit: (k) => lay(k, 1.1, () => [
    [0, 1, norm(cut(k, 0.75))],
    [0, 0.4, air(k, 0.06, 2200, 9000, { q: 1.4 })],
    [0.004, 0.36, metal(k, 4300, { n: 6, tau: 0.3 })],
  ]),
  mikiri: (k) => lay(k, 1.0, () => {
    const D = 0.45, n = k.len(D), tone = k.sine(D, k.glide(D, 1700, 260, 0.8));
    for (let i = 0; i < n; i++) { const t = i / k.sr; tone[i] *= (1 + 0.5 * Math.sin(TAU * 27 * t)) * Math.min(1, t / 0.03) * Math.exp(-t / 0.16); }
    return [
      [0, 0.9, rip(k, 0.07, 6800, 2300, { q: 1.5, tau: 0.028, rough: 0.4 })],
      [0, 0.5, tick(k)],
      [0, 0.6, thump(k, 480, 220, { tp: 0.015, tau: 0.045, drv: 3 })],
      [0.01, 0.65, shatter(k, 16, 2600, 9500, 0.2)],
      [0.05, 0.3, norm(tone)], // 散っていく気
    ];
  }),

  // 閃
  // 溜め：低いうなりから「キュイィ」と高まりきる。0.9 秒の位置（XCHARGE_PEAK）で高まりきるように作ってあり、
  // 途中から鳴らせば短い溜めになる（鳴らす側が長さを決める）。そこから先は高まりきったまま少し続く：
  // 鳴らす側が暗転の瞬間に止めるので、画面の進みが少し遅れても「高まりきって、ぷつりと切れる」が崩れない
  xCharge: (k) => {
    const P = XCHARGE_PEAK, D = P + 0.16, n = k.len(D), sr = k.sr;
    const f = new Float32Array(n), fg = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const left = Math.max(0, P - i / sr); // 高まりきるまでの秒数
      f[i] = 4300 * 2 ** (-4.2 * left ** 0.85);
      fg[i] = 96 + 70 * Math.exp(-left / 0.45);
    }
    const res = norm(k.filt(k.noise(D), 'bp', f, 6));
    const tone = k.sine(D, f);
    const hiss = norm(k.filt(k.noise(D), 'bp', f.map((v) => Math.min(11000, v * 2.4 + 900)), 1.7));
    const growl = k.drive(mix(k.sine(D, fg), k.sine(D, fg.map((v) => v * 3.02)), 0, 0.7), 4); // うなり（三倍音で小さなスピーカーにも届かせる）
    const rum = norm(k.filt(k.noise(D), 'bp', 520, 1.1));
    const o = new Float32Array(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, left = Math.max(0, P - t), u = Math.min(1, t / P);
      const near = Math.exp(-left / 0.17);              // 終わり際に一気に立ち上がる
      const slow = 0.1 + 0.9 * u ** 1.3;                 // 長い溜めの土台：じわじわ大きくなる
      ph += (TAU * (11 + 44 * Math.exp(-left / 0.3))) / sr; // 震えは終わりに向かって速くなる
      const trem = 0.72 + 0.28 * Math.sin(ph);
      o[i] = (res[i] * 0.9 + tone[i] * 0.45) * near * trem
        + hiss[i] * 0.4 * near * near
        + (growl[i] * 0.55 + rum[i] * 0.5) * slow * (1 - 0.5 * near) * (0.55 + 0.45 * Math.sin(ph * 0.5));
    }
    return k.drive(norm(o), 1.5);
  },
  // 暗転の無音の中で、鯉口を切る小さな「チャッ」
  xCock: (k) => lay(k, 0.12, () => [
    [0, 0.6, tick(k, 0.0006, 3000)],
    [0, 1, norm(k.modes(0.08, [[2100, 1, 0.008, 0.3], [3350, 0.7, 0.006, 1.1], [5200, 0.45, 0.0045, 2]]))],
    [0.011, 0.5, norm(k.modes(0.06, [[1650, 1, 0.007, 0.8], [2700, 0.5, 0.005, 2]]))],
    [0, 0.4, thump(k, 280, 150, { tp: 0.008, tau: 0.014, drv: 2 })],
  ]),
  xDraw: (k) => lay(k, 1.1, () => [
    [0, 0.8, tick(k, 0.001, 6000)],
    [0, 0.9, rip(k, 0.08, 3600, 11500, { q: 1.7, tau: 0.03, rough: 0.2, pow: 1 })],
    [0, 0.55, norm(k.modes(1.05, [[5230, 0.5, 0.5, 0.3], [5251, 0.3, 0.45, 1], [6890, 0.45, 0.42, 2], [6925, 0.25, 0.4, 0], [8372, 0.35, 0.36, 1], [9870, 0.25, 0.28, 2], [11840, 0.15, 0.2, 0]]))],
    [0, 0.4, norm(k.modes(0.8, [[2610, 0.6, 0.1, 1], [3320, 0.5, 0.16, 2], [4180, 0.4, 0.2, 0]]))],
    [0, 0.1, k.modes(1.05, [[3136, 1, 0.55]])],
    [0, 0.4, thump(k, 260, 110, { tp: 0.015, tau: 0.04, drv: 2 })],
  ]),
  xhit1: (k) => xhit(k, 0.35),
  xhit2: (k) => xhit(k, 0.65),
  xhit3: (k) => xhit(k, 1),
  issen: (k) => lay(k, 2.4, () => [
    [0, 1, skin(k, 56, 0.9, { slap: 0.8, stick: 0.3, drv: 2.4, body: 0.32 })],
    [0, 0.5, wood(k, 1250, 0.08, { click: 0.8 })],
    [0, 0.5, bell(k, N.D5, 1.4)],
    [0, 0.18, norm(mul(k.filt(k.noise(0.8), 'hp', 6000), k.perc(0.8, 0.25, 0.002)))],
  ]),
  guardCrack: (k) => lay(k, 0.7, () => [
    [0, 1, burst(k, 0.08, 'bp', 1500, 0.8, 0.022)],
    [0, 0.8, wood(k, 520, 0.03, { click: 1, body: 0.4 })],
    [0.005, 0.7, shatter(k, 12, 1300, 5200, 0.14)],
  ]),
  sheath: (k) => lay(k, 0.45, () => [
    [0, 0.32, air(k, 0.17, 2600, 1300, { q: 2.2 })],
    [0.17, 1, k.modes(0.3, [[4700, 0.8, 0.05, 1], [7100, 0.5, 0.035, 2], [9400, 0.3, 0.02, 0]])],
    [0.17, 0.5, wood(k, 820, 0.009, { click: 0.6 })],
  ]),
  xClash: (k) => k.drive(norm(lay(k, 1.8, () => [
    [0, 1, tick(k, 0.003, 2500)],
    [0, 0.9, metal(k, 1700, { n: 11, tau: 0.5, tilt: 0.2 })],
    [0, 0.8, thump(k, 520, 240, { tp: 0.03, tau: 0.09, drv: 4 })],
    [0, 0.4, thump(k, 125, 36, { tp: 0.05, tau: 0.4, drv: 4 })],
    [0, 1.2, norm(mul(k.filt(k.noise(1.2), 'lp', k.glide(1.2, 5200, 300, 0.45), 0.8), k.perc(1.2, 0.22, 0.002)))],
    [0.08, 0.25, air(k, 0.4, 500, 2600, { q: 1 })],
  ])), 1.5),

  // 気
  charge1: (k) => charge(k, 0),
  charge2: (k) => charge(k, 1),
  ki1: (k) => kiUp(k, 1),
  ki2: (k) => kiUp(k, 2),
  ki3: (k) => kiUp(k, 3),
  ki4: (k) => kiUp(k, 4),
  ki5: (k) => kiUp(k, 5),

  // 節目
  // 連続読み勝ち：拍子木の「カカッ」に、短い一打
  streak: (k) => lay(k, 0.4, () => [
    [0, 0.7, wood(k, 1400, 0.011, { click: 0.8 })],
    [0.07, 1, wood(k, 1400, 0.014, { click: 0.9 })],
    [0.07, 0.8, knock(k, 720, 0.02, { q: 1.6, hard: 0.4, low: 0.4, ring: 0.2 })],
  ]),
  // 鼓動「ドクン」。低い音はスマホでは出ないので、胴の鳴りを聞こえる高さにも置く
  heart: (k) => lay(k, 0.5, () => [
    [0, 0.5, thump(k, 270, 150, { tp: 0.03, tau: 0.06, drv: 4 })],
    [0, 0.4, burst(k, 0.1, 'lp', 700, 0.8, 0.03, 0.002)],
    [0, 1, burst(k, 0.12, 'bp', 620, 1.3, 0.028, 0.002)],
    [0.15, 0.4, thump(k, 230, 128, { tp: 0.03, tau: 0.09, drv: 4 })],
    [0.15, 0.3, burst(k, 0.1, 'lp', 600, 0.8, 0.035, 0.002)],
    [0.15, 0.8, burst(k, 0.14, 'bp', 560, 1.3, 0.034, 0.002)],
  ]),
  // 背水：鼓動「ドクン」に、半音でぶつかる三味線の低い二音「ベベン」
  backwater: (k) => lay(k, 1.3, () => [
    [0, 0.6, thump(k, 270, 150, { tp: 0.03, tau: 0.06, drv: 4 })],
    [0, 0.5, burst(k, 0.1, 'lp', 700, 0.8, 0.03, 0.002)],
    [0.15, 0.5, thump(k, 230, 128, { tp: 0.03, tau: 0.09, drv: 4 })],
    [0, 0.8, shami(k, N.D4, 0.5)],
    [0.15, 0.9, shami(k, N.Eb4, 0.75)],
    [0, 0.35, air(k, 0.5, 500, 1900, { q: 2, pk: 0.85 })],
  ]),
  ko: (k) => lay(k, 1.45, () => {
    const D = 0.6, n = k.len(D), rise = k.drive(k.sine(D, k.glide(D, 100, 300, 1.5)), 2);
    for (let i = 0; i < n; i++) rise[i] *= (i / n) ** 2;
    const F = 1.3, m = k.len(F), fall = k.drive(k.sine(F, k.glide(F, 420, 110, 0.7)), 2); // 落ちていく音程＝時間が伸びる感じ
    for (let i = 0; i < m; i++) { const t = i / k.sr; fall[i] *= Math.min(1, t / 0.02) * Math.exp(-t / 0.5); }
    return [
      [0, 1, rip(k, 0.12, 9000, 1800, { q: 1.2, tau: 0.04, rough: 0.3 })],
      [0, 0.5, thump(k, 520, 240, { tp: 0.015, tau: 0.04, drv: 3 })],
      [0, 0.2, thump(k, 90, 30, { tp: 0.5, tau: 0.6, drv: 2.4, att: 0.02, dur: 1.45 })],
      [0, 0.22, fall],
      [0.02, 0.3, norm(mul(k.filt(k.noise(0.5), 'bp', k.glide(0.5, 2400, 500, 0.6), 0.9), k.perc(0.5, 0.16, 0.003)))],
      [0, 0.28, air(k, 1.4, 1700, 180, { q: 1.3, pk: 0.25 })],
      [0.82, 0.3, rise],
    ];
  }),
  ippon: (k) => ippon(k, () => []),
  ipponWin: (k) => ippon(k, () => [
    [0.13, 0.5, pluck(k, N.D5, { tau: 0.7 })], [0.14, 0.45, pluck(k, N.A5, { tau: 0.7 })], [0.15, 0.45, pluck(k, N.D6, { tau: 0.9 })],
  ]),
  ipponLose: (k) => ippon(k, () => [
    [0.13, 0.55, pluck(k, N.D3, { tau: 1.0, bright: 0.7 })], [0.13, 0.4, pluck(k, N.D3 * 1.0595, { tau: 0.9, bright: 0.7 })],
  ]),
  banner: (k) => lay(k, 0.9, () => [
    [0, 1, skin(k, 84, 0.36)],
    [0, 0.3, air(k, 0.28, 500, 1700, { q: 1, pk: 0.6 })],
  ]),
  clack: (k) => wood(k, 1320, 0.045, { click: 0.8 }),
  hajime: (k) => lay(k, 0.8, () => [
    [0, 1, wood(k, 1320, 0.07, { click: 1 })],
    [0.018, 0.8, wood(k, 1390, 0.07, { click: 0.8 })],
    [0, 0.7, skin(k, 100, 0.2, { slap: 0.6 })],
  ]),
  death: (k) => lay(k, 2.3, () => {
    const D = 2.3, n = k.len(D), sr = k.sr;
    const dr = k.sine(D, 73.42);
    mix(dr, k.sine(D, 77.78)); mix(dr, k.sine(D, 146.83), 0, 0.5);
    k.drive(norm(dr), 3);
    for (let i = 0; i < n; i++) { const t = i / sr; dr[i] *= Math.min(1, t / 0.3) * Math.exp(-Math.max(0, t - 0.7) / 0.6); }
    const hits = [[0, 0.45], [0.17, 0.55], [0.31, 0.65], [0.42, 0.75], [0.51, 0.85], [0.58, 0.95]];
    return [
      ...hits.map(([t, g]) => [t, g, skin(k, 72, 0.22, { slap: 0.8 })]),
      [0.68, 1.2, skin(k, 54, 1.0, { drv: 2.6 })],
      [0, 0.3, dr],
      [0, 0.25, air(k, 1.6, 300, 1200, { q: 2 })],
    ];
  }),

  // 決着
  win: (k) => lay(k, 2.3, () => [
    [0, 0.9, skin(k, 84, 0.3)],
    [0, 0.7, shami(k, N.D4)], [0, 0.8, shami(k, N.D5)],
    [0.13, 0.8, shami(k, N.G5)],
    [0.26, 0.85, shami(k, N.A5)],
    [0.44, 1, shami(k, N.D6, 0.9)],
    [0.44, 0.55, pluck(k, N.D4, { tau: 1.0 })], [0.455, 0.55, pluck(k, N.A4, { tau: 1.0 })], [0.47, 0.55, pluck(k, N.D5, { tau: 1.0 })],
    [0.44, 1, skin(k, 66, 0.6)], [0.44, 0.5, wood(k, 1320, 0.05, { click: 0.8 })],
    [0.6, 1, skin(k, 62, 0.9)],
    [0.62, 0.3, pluck(k, N.A6, { tau: 0.5 })], [0.7, 0.3, pluck(k, N.D7, { tau: 0.6 })],
  ]),
  lose: (k) => k.filt(lay(k, 2.6, () => [
    [0, 0.7, skin(k, 58, 0.9, { drv: 1.6 })],
    [0, 0.9, pluck(k, N.A4, { tau: 1.0, bright: 0.8 })],
    [0.3, 0.8, pluck(k, N.G4, { tau: 1.0, bright: 0.8 })],
    [0.62, 0.8, pluck(k, N.Eb4, { tau: 1.0, bright: 0.8 })],
    [1.0, 0.9, pluck(k, N.D4, { tau: 1.6, bright: 0.8 })], [1.0, 0.7, pluck(k, N.D3, { tau: 1.8, bright: 0.7 })],
  ]), 'lp', 3200),
  // 称号：拍子木が詰まっていって、太鼓と三味線の一撥
  unlock: (k) => lay(k, 1.7, () => [
    ...[0, 0.13, 0.23, 0.31, 0.37].map((t, i) => [t, 0.5 + 0.1 * i, wood(k, 1320, 0.03, { click: 0.8 })]),
    [0.45, 1, skin(k, 66, 0.6)],
    [0.45, 0.6, wood(k, 1320, 0.05, { click: 0.9 })],
    [0.45, 0.7, shami(k, N.D4, 0.7)], [0.46, 0.6, shami(k, N.A4, 0.7)], [0.47, 0.7, shami(k, N.D5, 0.8)],
    [0.62, 0.9, skin(k, 60, 0.8)],
  ]),

  // 場の空気：10秒で一周する風。強弱は一周の中で不規則に聞こえるよう3つの波を重ね、
  // つなぎ目が分からないように終わりを頭に重ねてある
  amb: (k) => {
    const T = 10, X = 0.6;
    const p1 = k.r(0, TAU), p2 = k.r(0, TAU), p3 = k.r(0, TAU), p4 = k.r(0, TAU);
    const one = (lag) => {
      const n = k.len(T + X), fc = new Float32Array(n), am = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const u = (TAU * i) / (T * k.sr) - lag;
        const g = 0.5 + 0.3 * Math.sin(u + p3) + 0.22 * Math.sin(2 * u + p4) + 0.16 * Math.sin(3 * u + p1); // 風の強さ（0〜1 付近）
        const a = Math.max(0, Math.min(1, g));
        fc[i] = 330 * 2 ** (0.9 * a + 0.2 * Math.sin(5 * u + p2));
        am[i] = 0.06 + 0.94 * a * a;
      }
      const x = mul(gust(k, T + X, fc, 2.6), am);
      const nT = k.len(T), nX = n - nT, o = x.slice(0, nT);
      for (let i = 0; i < nX; i++) { const w = (i / nX) * (Math.PI / 2); o[i] = x[i] * Math.sin(w) + x[nT + i] * Math.cos(w); }
      return o;
    };
    return [one(0), one(0.22)]; // 右は少し遅らせて、風が流れていくように
  },
  // 張り詰めた空気：すきま風のように細く鳴る「ヒュゥ…」。気が貯まるほど強く鳴らす（鳴らす側で決める）。
  // 高さの違う二本が、別々にゆっくり揺れる。8秒で一周
  tense: (k) => {
    const T = 8, X = 0.8, n = k.len(T + X), sr = k.sr;
    const p = [k.r(0, TAU), k.r(0, TAU), k.r(0, TAU), k.r(0, TAU), k.r(0, TAU)];
    const f1 = new Float32Array(n), f2 = new Float32Array(n), a1 = new Float32Array(n), a2 = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = (TAU * i) / (T * sr);
      f1[i] = 1480 * 2 ** (0.13 * Math.sin(2 * u + p[0]) + 0.05 * Math.sin(7 * u + p[1]));
      f2[i] = 2230 * 2 ** (0.1 * Math.sin(3 * u + p[2]) + 0.06 * Math.sin(5 * u + p[3]));
      a1[i] = 0.55 + 0.45 * Math.sin(u + p[4]) * Math.sin(3 * u + p[1]);
      a2[i] = 0.4 + 0.4 * Math.sin(2 * u + p[3]) * Math.sin(5 * u + p[0]);
    }
    const x = mul(norm(k.filt(k.filt(k.noise(T + X), 'bp', f1, 9), 'bp', f1, 5)), a1);
    mix(x, mul(norm(k.filt(k.filt(k.noise(T + X), 'bp', f2, 11), 'bp', f2, 6)), a2), 0, 0.55);
    mix(x, norm(k.filt(k.noise(T + X), 'lp', 420, 0.8)), 0, 0.2); // 底で鳴る低い風
    const nT = k.len(T), nX = n - nT, o = x.slice(0, nT);
    for (let i = 0; i < nX; i++) { const w = (i / nX) * (Math.PI / 2); o[i] = x[i] * Math.sin(w) + x[nT + i] * Math.cos(w); }
    return o;
  },
};

// 鳴らすときの設定。g: 音量（dB）／send: 残響へ送る量／jit: 鳴らすたびの音程のばらつき
// 音量は「スマホのスピーカーで聞こえる帯域」で測ってそろえてある（tools/sound-lab.mjs の pmix の列）。
// 小さい順に：操作音 → 札・足さばき → 斬撃 → 閃・一本
export const CUES = {
  // 操作・札・気：乾いた音。残響にはほとんど送らない
  tap: { g: -10, send: 0, jit: 0.04 },
  select: { g: -10.5, send: 0, jit: 0.03 },
  lock: { g: -9.5, send: 0.04 },
  oppLock: { g: -13, send: 0.06 },
  drop: { g: -17, send: 0.05, jit: 0.08 },
  tick: { g: -8, send: 0.04 },
  timeout: { g: -13, send: 0.08 },
  confirm: { g: -11, send: 0.03 },
  modeOn: { g: -8, send: 0.2 },
  join: { g: -10, send: 0.15 },
  ready: { g: -10, send: 0.05 },
  flip: { g: -19, send: 0.03 },
  reveal: { g: -8.5, send: 0.12 },
  step: { g: -16, send: 0.04, jit: 0.08 },
  dash: { g: -14, send: 0.06, jit: 0.06 },
  swing: { g: -14, send: 0.06, jit: 0.06 },
  wind: { g: -14, send: 0.2 },
  // 当たり：大きいほど残響が付く
  clash: { g: -7, send: 0.35, jit: 0.02 },
  parry: { g: -6, send: 0.25, jit: 0.03 },
  cut1: { g: -11, send: 0.1, jit: 0.05 },
  cut2: { g: -9, send: 0.14, jit: 0.04 },
  cut3: { g: -7, send: 0.22, jit: 0.03 },
  crit: { g: -5, send: 0.3, jit: 0.02 },
  mikiri: { g: -6, send: 0.35 },
  xCharge: { g: -10, send: 0.1 },
  xCock: { g: -10, send: 0 },
  xDraw: { g: -6, send: 0.45 },
  xhit1: { g: -5, send: 0.3 },
  xhit2: { g: -3.5, send: 0.35 },
  xhit3: { g: -2, send: 0.45 },
  issen: { g: -5, send: 0.5 },
  guardCrack: { g: -5, send: 0.3 },
  sheath: { g: -12, send: 0.2 },
  xClash: { g: -3, send: 0.45 },
  charge1: { g: -10, send: 0.1 },
  charge2: { g: -8, send: 0.14 },
  ki1: { g: -10.5, send: 0.04 },
  ki2: { g: -10, send: 0.04 },
  ki3: { g: -9.5, send: 0.04 },
  ki4: { g: -8, send: 0.04 },
  ki5: { g: -7, send: 0.2 },
  streak: { g: -8, send: 0.08 },
  heart: { g: -15, send: 0 },
  backwater: { g: -7, send: 0.2 },
  ko: { g: -8, send: 0.3 },
  ippon: { g: -4, send: 0.4 },
  ipponWin: { g: -4, send: 0.4 },
  ipponLose: { g: -4, send: 0.4 },
  banner: { g: -8, send: 0.25 },
  clack: { g: -12, send: 0.22 },
  hajime: { g: -7, send: 0.35 },
  death: { g: -6, send: 0.4 },
  win: { g: -5, send: 0.3 },
  lose: { g: -8, send: 0.35 },
  unlock: { g: -8, send: 0.3 },
  amb: { g: -27, send: 0, loop: true, half: true }, // half: 高い音がないので、半分の細かさで作る（軽くなる）
  tense: { g: -20, send: 0, loop: true, half: true },
};
export const NAMES = Object.keys(RECIPES);

function finish(k, x, loop) {
  if (!loop) {
    // 直流を取り除き、終わりをなめらかに消す
    const R = 1 - (TAU * 18) / k.sr;
    let px = 0, py = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i]; py = v - px + R * py; px = v; x[i] = py; }
    const n = Math.min(x.length, k.len(0.012));
    for (let i = 0; i < n; i++) { const w = i / n; x[x.length - 1 - i] *= w * w * (3 - 2 * w); }
  }
  return x;
}

export function render(name, sr = 44100) {
  const make = RECIPES[name];
  if (!make) throw new Error(`unknown sound: ${name}`);
  const k = new Kit(sr, hash(name));
  const loop = !!(CUES[name] && CUES[name].loop);
  const out = make(k);
  if (Array.isArray(out)) {
    const m = Math.max(...out.map(peak)) || 1;
    return out.map((c) => { finish(k, c, loop); for (let i = 0; i < c.length; i++) c[i] *= 0.9 / m; return c; });
  }
  return norm(finish(k, out, loop), 0.9);
}

// 残響の型（インパルス応答）。帯域ごとに消える速さを変えた雑音で、広い野外の響きを作る。
// 低い帯域は短く控えめにしてある（低音が長く残ると、当たりの音がこもって聞こえる）
export function impulse(sr, sec = 1.9) {
  const n = Math.round(sr * sec);
  const taps = [[[7, 0.5], [19, 0.35], [31, 0.28], [47, 0.2]], [[9, 0.45], [23, 0.36], [37, 0.25], [53, 0.2]]];
  return [0, 1].map((ch) => {
    const d = new Float32Array(n), rnd = rng(77 + ch * 13);
    const aLo = 1 - Math.exp((-TAU * 800) / sr), aMid = 1 - Math.exp((-TAU * 4500) / sr);
    const pre = Math.round(sr * 0.012);
    let lo = 0, md = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr, w = rnd() * 2 - 1;
      lo += aLo * (w - lo); md += aMid * (w - md);
      d[i] = (lo * 0.9 * Math.exp(-t / 0.15) + (md - lo) * 1.1 * Math.exp(-t / 0.21) + (w - md) * 0.7 * Math.exp(-t / 0.12)) * (1 - Math.exp(-t / 0.004));
    }
    for (const [ms, g] of taps[ch]) d[Math.round((sr * ms) / 1000)] += g * (ch ? -1 : 1) * (ms % 2 ? 1 : -1);
    return d;
  });
}
