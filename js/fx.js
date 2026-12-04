// 一閃 — 舞台と演出（canvas）
// #stage: 背景・剣客・墨の染み / #fx: 札・斬線・飛沫・描き文字・閃光（HUD より手前）
// 音は演出と同じ瞬間に鳴らす（sound.play）。待ち時間は音のために変えない。
import { S, P, F, X, N } from './rules.js';
import { sound } from './sound.js';
import { XCHARGE_PEAK } from './synth.js';

const INK = '#17140f';
const INK2 = '#2f2820';
const SHU = '#c8372d';
const AI = '#2d4a7a';
const KIN = '#b08d3c';
const PAPER = '#f6efdf';
const BRUSH = '"Yuji Syuku", "Hiragino Mincho ProN", "Yu Mincho", serif';
const SFX = '"Dela Gothic One", "Hiragino Sans", sans-serif';

const KANJI = ['斬', '受', '溜', '閃', '隙'];
const ACT_COLOR = [SHU, AI, KIN, INK, '#6b6153'];
const NUMK = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

export const E = {
  lin: (t) => t,
  out: (t) => 1 - (1 - t) ** 3,
  in: (t) => t * t * t,
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  back: (t) => { const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

export const POSES = {
  idle: { crouch: 0.16, lean: 0.06, arm: 0.6, sword: -0.62, step: 0.55, sheath: 0, back: 0 },
  ready: { crouch: 0.3, lean: 0.2, arm: 0.35, sword: -0.35, step: 0.8, sheath: 0, back: 0 },
  guard: { crouch: 0.3, lean: -0.05, arm: 0.05, sword: -1.42, step: 0.62, sheath: 0, back: 0 },
  charge: { crouch: 0.46, lean: 0.16, arm: 1.15, sword: 0.95, step: 0.78, sheath: 0, back: 0 },
  draw: { crouch: 0.56, lean: 0.36, arm: 1.3, sword: 0.4, step: 0.98, sheath: 1, back: 0 },
  strike: { crouch: 0.34, lean: 0.44, arm: -0.06, sword: 0.04, step: 1.05, sheath: 0, back: 0 },
  finish: { crouch: 0.62, lean: 0.52, arm: 0.28, sword: 0.38, step: 1.08, sheath: 0, back: 0 },
  clash: { crouch: 0.32, lean: 0.3, arm: -0.28, sword: -0.72, step: 0.92, sheath: 0, back: 0 },
  hit: { crouch: 0.22, lean: -0.42, arm: 0.85, sword: 0.85, step: 0.5, sheath: 0, back: 1 },
  bow: { crouch: 0.05, lean: 0.25, arm: 1.2, sword: 1.2, step: 0.25, sheath: 0, back: 0 },
};
const STANCE = { [S]: 'ready', [P]: 'guard', [F]: 'charge', [X]: 'draw', [N]: 'idle' };
// 閃の間（ミリ秒）。使う気が多いほど長く溜める：溜め（charge）→ 暗転の無音（dark）→ 抜き打ちから斬れるまで（hold）
const X_TIME = { charge: [320, 400, 500, 610, 760], dark: [170, 195, 225, 260, 320], hold: [400, 440, 500, 570, 700] };
const xTime = (spent) => { const i = clamp(Math.round(spent), 1, 5) - 1; return { charge: X_TIME.charge[i], dark: X_TIME.dark[i], hold: X_TIME.hold[i] }; };
const X_LEN = XCHARGE_PEAK; // 溜めの音（xCharge）が高まりきる位置（秒）。そこが暗転の瞬間に来るよう、途中から鳴らす

// ---------------------------------------------------------------------------
// 剣客の描画（足元が原点。+x が相手の方向。dir で左右反転）
// ---------------------------------------------------------------------------
function geo(H, p) {
  const c = p.crouch;
  const hip = { x: H * 0.05 * p.lean - H * 0.02, y: -H * (0.5 - 0.14 * c) };
  const L = H * 0.29;
  const s = Math.sin(p.lean), co = Math.cos(p.lean);
  const sh = { x: hip.x + s * L, y: hip.y - co * L };
  const neck = { x: sh.x + s * H * 0.035, y: sh.y - co * H * 0.035 };
  const head = { x: neck.x + s * H * 0.07, y: neck.y - co * H * 0.07 };
  const A = H * 0.25;
  const hand = { x: sh.x + Math.cos(p.arm) * A, y: sh.y + Math.sin(p.arm) * A };
  const sd = { x: Math.cos(p.sword), y: Math.sin(p.sword) };
  const fx = H * (0.1 + 0.15 * p.step), bx = -H * (0.08 + 0.15 * p.step);
  return { hip, sh, neck, head, hand, sd, fx, bx, lean: p.lean, r: H * 0.066 };
}

export function drawFighter(ctx, x, y, H, dir, pose, look, o = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  if (o.tremble) ctx.translate(rand(-1, 1) * o.tremble, rand(-0.5, 0.5) * o.tremble);
  const g = geo(H, pose);
  const ink = look.shadow ? 'rgba(23,20,15,0.86)' : INK;
  if (o.split) {
    const t = o.split;
    // 胴を斜めに両断：上半身を斬線に沿ってずらす
    const ax = g.hip.x - H * 0.4, ay = g.hip.y - H * 0.06;
    const bx = g.hip.x + H * 0.4, by = g.hip.y - H * 0.34;
    const nx = bx - ax, ny = by - ay, nl = Math.hypot(nx, ny);
    const ux = nx / nl, uy = ny / nl;
    for (const upper of [false, true]) {
      ctx.save();
      ctx.beginPath();
      const k = upper ? -1 : 1;
      ctx.moveTo(ax - ux * H, ay - uy * H);
      ctx.lineTo(bx + ux * H, by + uy * H);
      ctx.lineTo(bx + ux * H - uy * k * H * 3, by + uy * H + ux * k * H * 3);
      ctx.lineTo(ax - ux * H - uy * k * H * 3, ay - uy * H + ux * k * H * 3);
      ctx.closePath();
      ctx.clip();
      if (upper) {
        ctx.translate(ux * t * H * 0.32, uy * t * H * 0.32 + t * t * H * 0.25);
        ctx.rotate(-t * 0.35);
        ctx.globalAlpha *= 1 - t * 0.5;
      } else {
        ctx.globalAlpha *= 1 - t * 0.35;
      }
      body(ctx, H, pose, g, look, ink, o);
      ctx.restore();
    }
    if (t < 0.5) {
      ctx.strokeStyle = `rgba(255,252,240,${1 - t * 2})`;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
  } else {
    body(ctx, H, pose, g, look, ink, o);
  }
  ctx.restore();
}

function ribbon(ctx, x0, y0, len, w, base, t, wind, seg, color, phase = 0) {
  const pts = [{ x: x0, y: y0 }];
  let a = base, x = x0, y = y0;
  for (let i = 1; i <= seg; i++) {
    a = base + Math.sin(t * 0.009 + i * 0.75 + phase) * (0.18 + i * 0.05) * (0.6 + wind) - i * 0.04 * wind;
    x += Math.cos(a) * len / seg;
    y += Math.sin(a) * len / seg;
    pts.push({ x, y });
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const ww = w * (1 - i / pts.length);
    const p = pts[i];
    if (i === 0) ctx.moveTo(p.x, p.y - ww / 2); else ctx.lineTo(p.x, p.y - ww / 2);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const ww = w * (1 - i / pts.length);
    ctx.lineTo(pts[i].x, pts[i].y + ww / 2);
  }
  ctx.closePath();
  ctx.fill();
}

function body(ctx, H, p, g, look, ink, o) {
  const t = o.time || 0;
  const wind = o.wind || 0.5;
  const build = look.build || 1;
  const { hip, sh, head, hand, sd, fx, bx, r } = g;
  const s = Math.sin(g.lean), co = Math.cos(g.lean);
  const perp = { x: co, y: s }; // 胴に垂直（前向き）

  // 後ろ髪・鉢巻の尾（体の後ろ）
  const back = Math.PI + 0.25;
  if (look.hat === 'longhair') ribbon(ctx, head.x - r * 0.6, head.y - r * 0.2, H * 0.36, r * 1.5, back + 0.35, t, wind, 7, '#e9e3d6', 0.4);
  if (look.hat === 'ponytail') ribbon(ctx, head.x - r * 0.8, head.y - r * 0.7, H * 0.24, r * 0.9, back - 0.2, t, wind, 6, ink, 1.2);
  if (look.hat === 'fox') ribbon(ctx, head.x - r * 0.6, head.y, H * 0.28, r * 1.4, back + 0.3, t, wind, 6, ink, 0.2);
  ribbon(ctx, head.x - r * 0.85, head.y - r * 0.25, H * (0.34 + 0.1 * wind), H * 0.045, back, t, wind, 7, look.scarf || SHU, 0);
  ribbon(ctx, head.x - r * 0.85, head.y - r * 0.1, H * (0.24 + 0.08 * wind), H * 0.03, back + 0.25, t, wind, 6, look.scarf || SHU, 2.1);

  // 鞘（腰）
  const sayaA = { x: hip.x + H * 0.12, y: hip.y - H * 0.02 };
  const sayaB = { x: hip.x - H * 0.3, y: hip.y + H * 0.1 };
  ctx.strokeStyle = INK2; ctx.lineWidth = H * 0.026; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(sayaA.x, sayaA.y); ctx.quadraticCurveTo((sayaA.x + sayaB.x) / 2, sayaA.y + H * 0.02, sayaB.x, sayaB.y); ctx.stroke();

  // 袴
  const w = H * 0.09 * build;
  const crotchY = -H * (0.17 - 0.05 * p.crouch);
  const mid = (fx + bx) / 2;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(hip.x - w, hip.y);
  ctx.quadraticCurveTo(bx - H * 0.05, hip.y * 0.45, bx - H * 0.09 * build, 0);
  ctx.lineTo(bx + H * 0.06, 0);
  ctx.quadraticCurveTo(mid - H * 0.02, crotchY * 0.6, mid, crotchY);
  ctx.quadraticCurveTo(mid + H * 0.02, crotchY * 0.6, fx - H * 0.05, 0);
  ctx.lineTo(fx + H * 0.09 * build, 0);
  ctx.quadraticCurveTo(fx + H * 0.02, hip.y * 0.45, hip.x + w, hip.y);
  ctx.closePath();
  ctx.fill();
  // 袴のひだ
  ctx.strokeStyle = 'rgba(246,239,223,0.16)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(hip.x - w * 0.3, hip.y + 2); ctx.lineTo(bx - H * 0.01, -2);
  ctx.moveTo(hip.x + w * 0.4, hip.y + 2); ctx.lineTo(fx + H * 0.02, -2);
  ctx.stroke();
  // 足
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.ellipse(fx + H * 0.03, -H * 0.008, H * 0.045, H * 0.014, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(bx - H * 0.01, -H * 0.008, H * 0.045, H * 0.014, 0, 0, Math.PI * 2); ctx.fill();

  // 後ろの腕（柄を握る）
  const grip2 = { x: hand.x - sd.x * H * 0.05, y: hand.y - sd.y * H * 0.05 };
  const shB = { x: sh.x - perp.x * H * 0.05, y: sh.y - perp.y * H * 0.05 };
  ctx.strokeStyle = ink; ctx.lineWidth = H * 0.05;
  ctx.beginPath(); ctx.moveTo(shB.x, shB.y); ctx.quadraticCurveTo((shB.x + grip2.x) / 2, (shB.y + grip2.y) / 2 + H * 0.05, grip2.x, grip2.y); ctx.stroke();

  // 胴（着物）
  const bw = H * 0.085 * build;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.moveTo(hip.x - bw, hip.y + H * 0.02);
  ctx.lineTo(hip.x + bw * 0.95, hip.y + H * 0.02);
  ctx.quadraticCurveTo(sh.x + perp.x * bw * 1.4, (sh.y + hip.y) / 2, sh.x + perp.x * bw * 1.05, sh.y + perp.y * bw);
  ctx.lineTo(sh.x - perp.x * bw * 1.15, sh.y - perp.y * bw);
  ctx.quadraticCurveTo(hip.x - perp.x * bw * 1.5, (sh.y + hip.y) / 2, hip.x - bw, hip.y + H * 0.02);
  ctx.closePath();
  ctx.fill();
  if (look.robe) { // 長い羽織
    ctx.beginPath();
    ctx.moveTo(sh.x - perp.x * bw * 1.2, sh.y);
    ctx.quadraticCurveTo(hip.x - H * 0.2, hip.y + H * 0.1, bx - H * 0.12, -H * 0.06);
    ctx.lineTo(bx + H * 0.02, -H * 0.1);
    ctx.lineTo(hip.x, hip.y);
    ctx.closePath();
    ctx.fillStyle = '#2a2722';
    ctx.fill();
  }
  // 帯
  ctx.strokeStyle = look.obi || '#5a4630'; ctx.lineWidth = H * 0.028; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(hip.x - bw * 1.05, hip.y - H * 0.005); ctx.lineTo(hip.x + bw * 1.0, hip.y - H * 0.005); ctx.stroke();
  // 襟
  ctx.strokeStyle = 'rgba(246,239,223,0.75)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(g.neck.x + perp.x * r * 0.6, g.neck.y + perp.y * r * 0.6);
  ctx.lineTo(sh.x * 0.55 + hip.x * 0.45 + perp.x * bw * 0.4, sh.y * 0.55 + hip.y * 0.45);
  ctx.stroke();
  // 肩当て
  if (look.hat === 'armor') {
    ctx.fillStyle = '#3b3d45';
    ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(g.lean);
    ctx.fillRect(-bw * 1.5, -H * 0.01, bw * 1.1, H * 0.08);
    ctx.fillRect(bw * 0.4, -H * 0.01, bw * 1.0, H * 0.075);
    ctx.restore();
  }

  // 頭
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.arc(head.x, head.y, r, 0, Math.PI * 2); ctx.fill();
  hat(ctx, H, head, r, look, ink, g.lean, t);
  if (o.glint) {
    ctx.fillStyle = `rgba(255,250,236,${o.glint})`;
    ctx.beginPath(); ctx.ellipse(head.x + r * 0.55, head.y - r * 0.05, r * 0.32, r * 0.09, -0.15, 0, Math.PI * 2); ctx.fill();
  }

  // 刀
  if (p.sheath > 0.5) {
    // 居合：柄に手をかける
    const hilt = { x: sayaA.x + H * 0.03, y: sayaA.y - H * 0.01 };
    ctx.strokeStyle = INK2; ctx.lineWidth = H * 0.024;
    ctx.beginPath(); ctx.moveTo(sayaA.x, sayaA.y); ctx.lineTo(hilt.x + H * 0.07, hilt.y - H * 0.02); ctx.stroke();
    ctx.strokeStyle = ink; ctx.lineWidth = H * 0.052;
    ctx.beginPath(); ctx.moveTo(sh.x + perp.x * H * 0.03, sh.y + perp.y * H * 0.03); ctx.quadraticCurveTo(sh.x + H * 0.14, sh.y + H * 0.1, hilt.x + H * 0.05, hilt.y - H * 0.015); ctx.stroke();
  } else {
    const L = H * 0.5 * (look.blade || 1);
    const tip = { x: hand.x + sd.x * L, y: hand.y + sd.y * L };
    const tsuba = { x: hand.x + sd.x * H * 0.02, y: hand.y + sd.y * H * 0.02 };
    const pommel = { x: hand.x - sd.x * H * 0.1, y: hand.y - sd.y * H * 0.1 };
    // 柄
    ctx.strokeStyle = INK2; ctx.lineWidth = H * 0.024; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pommel.x, pommel.y); ctx.lineTo(tsuba.x, tsuba.y); ctx.stroke();
    // 刃（わずかに反る）
    const nx = -sd.y, ny = sd.x;
    const bend = H * 0.025;
    const bw2 = H * 0.012;
    ctx.fillStyle = '#f4efe3';
    ctx.strokeStyle = ink; ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(tsuba.x + nx * bw2, tsuba.y + ny * bw2);
    ctx.quadraticCurveTo((tsuba.x + tip.x) / 2 + nx * (bend + bw2), (tsuba.y + tip.y) / 2 + ny * (bend + bw2), tip.x, tip.y);
    ctx.quadraticCurveTo((tsuba.x + tip.x) / 2 + nx * bend * 0.6, (tsuba.y + tip.y) / 2 + ny * bend * 0.6, tsuba.x - nx * bw2 * 0.4, tsuba.y - ny * bw2 * 0.4);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // 鍔
    ctx.fillStyle = ink;
    ctx.save(); ctx.translate(tsuba.x, tsuba.y); ctx.rotate(p.sword);
    ctx.beginPath(); ctx.ellipse(0, 0, H * 0.012, H * 0.03, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (o.shine) {
      const k = (t * 0.004) % 1;
      const gx = lerp(tsuba.x, tip.x, k), gy = lerp(tsuba.y, tip.y, k);
      const gr = ctx.createRadialGradient(gx, gy, 0, gx, gy, H * 0.06);
      gr.addColorStop(0, 'rgba(255,255,250,0.95)'); gr.addColorStop(1, 'rgba(255,255,250,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(gx, gy, H * 0.06, 0, Math.PI * 2); ctx.fill();
    }
  }
  // 前の腕（袖つき）
  const shF = { x: sh.x + perp.x * H * 0.04, y: sh.y + perp.y * H * 0.04 };
  const target = p.sheath > 0.5 ? null : hand;
  if (target) {
    const el = { x: (shF.x + target.x) / 2, y: (shF.y + target.y) / 2 + H * 0.04 };
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(shF.x - H * 0.03, shF.y);
    ctx.lineTo(el.x, el.y - H * 0.01);
    ctx.lineTo(el.x - H * 0.03, el.y + H * 0.08);
    ctx.lineTo(shF.x - H * 0.06, shF.y + H * 0.08);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = ink; ctx.lineWidth = H * 0.052; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(shF.x, shF.y); ctx.quadraticCurveTo(el.x, el.y, target.x, target.y); ctx.stroke();
  }
}

function hat(ctx, H, h, r, look, ink, lean, t) {
  ctx.save();
  ctx.translate(h.x, h.y);
  ctx.rotate(lean * 0.6);
  ctx.fillStyle = ink;
  switch (look.hat) {
    case 'kasa':
      ctx.beginPath(); ctx.moveTo(-r * 2.7, r * 0.15); ctx.quadraticCurveTo(0, -r * 2.1, r * 2.7, r * 0.15); ctx.quadraticCurveTo(0, -r * 0.35, -r * 2.7, r * 0.15); ctx.fill();
      ctx.strokeStyle = 'rgba(246,239,223,0.18)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, -r * 0.95); ctx.lineTo(-r * 1.8, -r * 0.05); ctx.moveTo(0, -r * 0.95); ctx.lineTo(r * 1.8, -r * 0.05); ctx.stroke();
      break;
    case 'jingasa':
      ctx.beginPath(); ctx.moveTo(-r * 2.1, r * 0.05); ctx.lineTo(0, -r * 1.25); ctx.lineTo(r * 2.1, r * 0.05); ctx.quadraticCurveTo(0, -r * 0.4, -r * 2.1, r * 0.05); ctx.fill();
      ctx.fillStyle = '#7d8a4a'; ctx.beginPath(); ctx.arc(0, -r * 0.62, r * 0.22, 0, Math.PI * 2); ctx.fill();
      break;
    case 'bald':
      ctx.fillStyle = 'rgba(246,239,223,0.22)';
      ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.4, r * 0.35, 0, Math.PI * 2); ctx.fill();
      break;
    case 'hood':
      ctx.beginPath(); ctx.moveTo(-r * 1.2, r * 0.6); ctx.quadraticCurveTo(-r * 1.4, -r * 1.2, -r * 0.2, -r * 1.9 - Math.sin(t * 0.004) * r * 0.2); ctx.quadraticCurveTo(r * 1.2, -r * 1.1, r * 1.1, r * 0.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(200,55,45,0.9)';
      ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.05, r * 0.12, 0, Math.PI * 2); ctx.fill();
      break;
    case 'fox':
      ctx.beginPath(); ctx.moveTo(-r * 0.7, -r * 0.6); ctx.lineTo(-r * 0.45, -r * 1.65); ctx.lineTo(-r * 0.05, -r * 0.85); ctx.fill();
      ctx.beginPath(); ctx.moveTo(r * 0.15, -r * 0.85); ctx.lineTo(r * 0.55, -r * 1.65); ctx.lineTo(r * 0.8, -r * 0.55); ctx.fill();
      ctx.fillStyle = '#f7f1e4';
      ctx.beginPath(); ctx.ellipse(r * 0.35, r * 0.05, r * 0.85, r * 0.8, -0.1, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = SHU;
      ctx.beginPath(); ctx.ellipse(r * 0.55, -r * 0.15, r * 0.3, r * 0.07, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(r * 0.2, -r * 0.45, r * 0.08, r * 0.2, 0.2, 0, Math.PI * 2); ctx.fill();
      break;
    case 'ponytail':
      ctx.beginPath(); ctx.arc(-r * 0.6, -r * 0.65, r * 0.32, 0, Math.PI * 2); ctx.fill();
      break;
    case 'longhair':
      ctx.fillStyle = '#e9e3d6';
      ctx.beginPath(); ctx.arc(-r * 0.15, -r * 0.2, r * 1.02, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      break;
    case 'topknot-gray':
      ctx.fillStyle = '#8b857a';
      ctx.beginPath(); ctx.ellipse(-r * 0.1, -r * 1.05, r * 0.55, r * 0.2, -0.2, 0, Math.PI * 2); ctx.fill();
      break;
    case 'armor':
    case 'topknot':
    default:
      ctx.beginPath(); ctx.ellipse(-r * 0.05, -r * 1.05, r * 0.55, r * 0.2, -0.25, 0, Math.PI * 2); ctx.fill();
      break;
  }
  if (look.beard) {
    ctx.fillStyle = '#8b857a';
    ctx.beginPath(); ctx.moveTo(r * 0.2, r * 0.5); ctx.quadraticCurveTo(r * 0.9, r * 1.6, r * 0.25, r * 1.9); ctx.quadraticCurveTo(r * 0.1, r * 1.2, r * 0.2, r * 0.5); ctx.fill();
  }
  ctx.restore();
}

// 道場・対戦前の肖像
export function drawPortrait(canvas, look, opts = {}) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, Hc = canvas.height;
  ctx.clearRect(0, 0, W, Hc);
  ctx.fillStyle = '#e2d5b9'; ctx.fillRect(0, 0, W, Hc);
  if (!opts.locked) {
    const gr = ctx.createRadialGradient(W * 0.56, Hc * 0.38, 0, W * 0.56, Hc * 0.38, W * 0.42);
    gr.addColorStop(0, 'rgba(200,55,45,0.95)'); gr.addColorStop(0.92, 'rgba(200,55,45,0.85)'); gr.addColorStop(1, 'rgba(200,55,45,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(W * 0.56, Hc * 0.38, W * 0.42, 0, Math.PI * 2); ctx.fill();
  }
  const H = Hc * 1.12;
  ctx.save();
  if (opts.locked) ctx.globalAlpha = 0.55;
  drawFighter(ctx, W * 0.42, Hc * 1.24, H, 1, POSES.idle, opts.locked ? { ...look, scarf: '#5a5248', shadow: true } : look, { time: 600, wind: 0.6 });
  ctx.restore();
  if (opts.locked) {
    ctx.fillStyle = '#f6efdf'; ctx.font = `${Math.round(W * 0.32)}px ${BRUSH}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('？', W * 0.5, Hc * 0.48);
  }
}

// ---------------------------------------------------------------------------
// 舞台
// ---------------------------------------------------------------------------
export class Stage {
  constructor(bg, fx) {
    this.bg = bg; this.fx = fx;
    this.b = bg.getContext('2d');
    this.f = fx.getContext('2d');
    this.stain = document.createElement('canvas');
    this.s = this.stain.getContext('2d');
    this.dpr = 1;
    this.W = 0; this.H = 0;
    this.frame = { x: 0, y: 0, w: 1, h: 1 };
    this.frameEl = null;
    this.view = 'title';
    this.time = 0; this.real = 0;
    this.scale = 1; this.slowUntil = 0; this.stopUntil = 0;
    this.waiters = [];
    this.tweens = [];
    this.parts = []; this.wisps = []; this.petals = [];
    this.items = []; // 斬線・文字・印など
    this.cards = [null, null];
    this.flashA = 0; this.flashC = '#fff'; this.dark = 0;
    this.shakeMag = 0; this.shakeEnd = 0;
    this.lite = false;
    this.ono = true; // 擬音の文字（ガキィン!! など）を出すか。音が鳴るモードでは出さない
    this.death = 0;
    this.timer = null;
    this.mount = [];
    this.fighters = [this.mkFighter(0), this.mkFighter(1)];
    this.fxDirty = true;
    this.last = performance.now();
    this.resize();
    addEventListener('resize', () => this.resize());
    requestAnimationFrame((t) => this.loop(t));
  }

  mkFighter(side) {
    return {
      side, dir: side === 0 ? 1 : -1,
      look: side === 0 ? { hat: 'topknot', scarf: SHU } : { hat: 'kasa', scarf: AI },
      pose: { ...POSES.idle }, off: 0, alpha: 1, split: 0, ki: 0, back: false, glint: 0, shine: false, hidden: false, bob: Math.random() * 6,
    };
  }

  setLooks(l0, l1) { this.fighters[0].look = l0; this.fighters[1].look = l1; }

  setView(view, el) {
    this.view = view;
    this.frameEl = el || null;
    this.measure();
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = innerWidth; this.H = innerHeight;
    for (const c of [this.bg, this.fx]) {
      c.width = Math.round(this.W * this.dpr);
      c.height = Math.round(this.H * this.dpr);
    }
    const old = this.stain.width ? this.stain : null;
    const copy = old ? (() => { const c = document.createElement('canvas'); c.width = old.width; c.height = old.height; c.getContext('2d').drawImage(old, 0, 0); return c; })() : null;
    this.stain.width = Math.round(this.W * this.dpr);
    this.stain.height = Math.round(this.H * this.dpr);
    if (copy) this.s.drawImage(copy, 0, 0, this.stain.width, this.stain.height);
    this.measure();
  }

  measure() {
    if (this.frameEl) {
      const r = this.frameEl.getBoundingClientRect();
      this.frame = { x: r.left, y: r.top, w: Math.max(1, r.width), h: Math.max(1, r.height) };
    } else {
      this.frame = { x: 0, y: 0, w: this.W, h: this.H };
    }
    const fr = this.frame;
    // 遠山（2層）
    this.mount = [0.1, 0.17].map((alpha, k) => {
      const pts = [];
      const seed = k * 13.7 + 2;
      const base = fr.y + fr.h * (this.view === 'title' ? 0.72 : 0.7) + k * fr.h * 0.04;
      for (let i = 0; i <= 24; i++) {
        const x = fr.x - 20 + (fr.w + 40) * (i / 24);
        const n = Math.sin(i * 0.9 + seed) * 0.5 + Math.sin(i * 0.37 + seed * 2) * 0.8 + Math.sin(i * 2.1 + seed) * 0.18;
        pts.push([x, base - fr.h * (0.08 + 0.05 * k) - n * fr.h * 0.05]);
      }
      return { pts, alpha, base };
    });
  }

  get ground() { return this.frame.y + this.frame.h * (this.view === 'title' ? 0.86 : 0.83); }
  get fh() { // 剣客の身長
    const fr = this.frame;
    return this.view === 'title' ? Math.min(fr.h * 0.5, fr.w * 0.3) : Math.min(fr.h * 0.47, fr.w * 0.38);
  }
  homeX(side) {
    const fr = this.frame;
    const k = this.view === 'title' ? [0.22, 0.78] : [0.25, 0.75];
    return fr.x + fr.w * k[side];
  }
  fighterX(f) { return this.homeX(f.side) + f.off * this.frame.w; }
  chest(f) {
    const H = this.fh;
    return { x: this.fighterX(f) + f.dir * H * 0.06, y: this.ground - H * 0.62 };
  }

  // 音の左右（画面の横位置から。振りすぎると聞きづらいので控えめに）
  pan(x) { return clamp(((x - this.frame.x) / this.frame.w) * 2 - 1, -1, 1) * 0.45; }

  // ---- 時間 ----
  wait(ms) { return new Promise((res) => this.waiters.push({ t: this.time + ms, res })); }
  hitstop(ms) { this.stopUntil = Math.max(this.stopUntil, this.real + ms); }
  slowmo(scale, ms) { this.scale = scale; this.slowUntil = this.real + ms; }
  shake(mag, ms = 300) {
    const m = this.lite ? mag * 0.3 : mag;
    if (m > this.shakeMag * Math.max(0, (this.shakeEnd - this.real) / 300)) { this.shakeMag = m; this.shakeEnd = this.real + ms; this.shakeDur = ms; }
  }
  flash(color = '#fff', a = 0.8) { this.flashC = color; this.flashA = Math.max(this.flashA, this.lite ? a * 0.35 : a); }
  invert(ms = 90) {
    if (this.lite) return;
    document.body.classList.add('invert');
    clearTimeout(this.invT);
    this.invT = setTimeout(() => document.body.classList.remove('invert'), ms);
  }

  tween(obj, key, to, ms, ease = E.out) {
    const from = obj[key];
    return new Promise((res) => this.tweens.push({ obj, key, from, to, t0: this.time, ms: Math.max(1, ms), ease, res }));
  }
  // 進行中の tween を、その場で終わらせる（値はいまのまま）
  untween(obj, key) {
    this.tweens = this.tweens.filter((tw) => { if (tw.obj !== obj || tw.key !== key) return true; tw.res(); return false; });
  }
  pose(f, name, ms = 160, ease = E.out) {
    const tgt = POSES[name];
    return Promise.all(Object.keys(tgt).map((k) => this.tween(f.pose, k, tgt[k], ms, ease)));
  }
  moveTo(f, off, ms, ease = E.out) { return this.tween(f, 'off', off, ms, ease); }

  // ---- ループ ----
  loop(now) {
    const realDt = Math.min(50, now - this.last) * (this.debugScale || 1); // debugScale: 検証用のスロー再生
    this.last = now;
    this.real += realDt;
    if (this.real > this.slowUntil) this.scale = 1;
    const dt = this.real < this.stopUntil ? 0 : realDt * this.scale;
    this.time += dt;
    // tween
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      const k = clamp((this.time - tw.t0) / tw.ms, 0, 1);
      tw.obj[tw.key] = lerp(tw.from, tw.to, tw.ease(k));
      if (k >= 1) { this.tweens.splice(i, 1); tw.res(); }
    }
    for (let i = this.waiters.length - 1; i >= 0; i--) {
      if (this.time >= this.waiters[i].t) { const w = this.waiters.splice(i, 1)[0]; w.res(); }
    }
    this.update(dt, realDt);
    // 揺れ
    let sx = 0, sy = 0;
    if (this.real < this.shakeEnd) {
      const k = (this.shakeEnd - this.real) / this.shakeDur;
      sx = rand(-1, 1) * this.shakeMag * k; sy = rand(-1, 1) * this.shakeMag * k * 0.7;
    }
    if (sx !== this.sx || sy !== this.sy) {
      this.sx = sx; this.sy = sy;
      document.body.style.setProperty('--sx', sx.toFixed(1) + 'px');
      document.body.style.setProperty('--sy', sy.toFixed(1) + 'px');
    }
    this.drawBg();
    this.drawFx(sx, sy);
    requestAnimationFrame((t) => this.loop(t));
  }

  update(dt, realDt = dt) {
    const g = this.ground;
    const wind = 0.5 + this.death * 0.7;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      p.vy += (p.g || 0) * dt * 0.001;
      p.vx *= p.drag || 1; p.vy *= p.drag || 1;
      p.x += p.vx * dt * 0.06; p.y += p.vy * dt * 0.06;
      p.rot = (p.rot || 0) + (p.vr || 0) * dt * 0.06;
      if (p.type === 'ink') {
        // 地面に落ちた滴だけが染みになる（空中で消えた滴は残さない）
        if (p.y > g + 2) {
          const fr = this.frame;
          if (p.stain && p.x > fr.x && p.x < fr.x + fr.w) this.splat(p.x, Math.min(fr.y + fr.h - 4, g + rand(1, fr.h * 0.1)), p.size * rand(0.9, 1.7), p.color);
          this.parts.splice(i, 1);
        } else if (p.life <= (p.stain ? -1600 : 0)) this.parts.splice(i, 1);
        continue;
      }
      if (p.life <= 0) this.parts.splice(i, 1);
    }
    if (this.parts.length > 520) this.parts.splice(0, this.parts.length - 520);
    // 気のゆらめき
    for (const f of this.fighters) {
      if (f.hidden || f.split) continue;
      const k = f.ki + (f.charging ? 2 : 0);
      if (k > 0 && Math.random() < k * 0.05 * (dt / 16)) {
        const H = this.fh;
        this.wisps.push({ x: this.fighterX(f) + rand(-H * 0.18, H * 0.18), y: g - rand(0, H * 0.3), vy: -rand(0.5, 1.2), life: 900, max: 900, r: rand(3, 7) * (H / 150), hot: f.ki >= 3 || f.charging });
      }
    }
    for (let i = this.wisps.length - 1; i >= 0; i--) {
      const w = this.wisps[i];
      w.life -= dt; w.y += w.vy * dt * 0.06; w.x += Math.sin((w.life + i) * 0.01) * 0.3;
      if (w.life <= 0) this.wisps.splice(i, 1);
    }
    // 花びら
    if (this.view !== 'none') {
      const want = this.view === 'title' ? 12 : 7 + this.death * 8;
      if (this.petals.length < want && Math.random() < 0.05) {
        const fr = this.frame;
        this.petals.push({ x: fr.x - 10, y: fr.y + rand(0, fr.h * 0.7), vx: rand(0.6, 1.4), vy: rand(-0.1, 0.25), rot: rand(0, 6), vr: rand(-0.05, 0.05), s: rand(3, 6), c: Math.random() < 0.7 ? SHU : '#8a5a2b' });
      }
      for (let i = this.petals.length - 1; i >= 0; i--) {
        const p = this.petals[i];
        p.x += p.vx * wind * dt * 0.06; p.y += (p.vy + Math.sin((this.time + i * 300) * 0.002) * 0.2) * dt * 0.06; p.rot += p.vr * dt * 0.06;
        if (p.x > this.frame.x + this.frame.w + 20 || p.y > this.frame.y + this.frame.h + 20) this.petals.splice(i, 1);
      }
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += it.real ? 16 : dt;
      if (it.t >= it.dur) this.items.splice(i, 1);
    }
    this.flashA = Math.max(0, this.flashA - realDt * 0.0032); // 閃光は実時間で消す（スロー中も白く残りすぎない）
    this.fxDirty = true;
  }

  // ---- 背景（#stage） ----
  drawBg() {
    const c = this.b, d = this.dpr;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, this.W, this.H);
    if (this.view === 'none') return;
    const fr = this.frame;
    const back = this.view === 'backdrop';
    c.save();
    if (back) c.globalAlpha = 0.5;
    // 死闘の夕焼け
    if (this.death > 0) {
      const gr = c.createLinearGradient(0, fr.y, 0, fr.y + fr.h);
      gr.addColorStop(0, `rgba(170,40,30,${0.32 * this.death})`);
      gr.addColorStop(0.7, `rgba(200,80,40,${0.12 * this.death})`);
      gr.addColorStop(1, 'rgba(200,80,40,0)');
      c.fillStyle = gr; c.fillRect(fr.x, fr.y, fr.w, fr.h);
    }
    // 陽
    const sunR = Math.min(fr.w * 0.27, fr.h * 0.36) * (1 + this.death * 0.12);
    const sx = fr.x + fr.w * 0.5, sy = this.ground - this.fh * 0.95;
    const gr = c.createRadialGradient(sx, sy, sunR * 0.2, sx, sy, sunR);
    gr.addColorStop(0, this.death ? 'rgba(178,34,26,0.95)' : 'rgba(205,60,46,0.92)');
    gr.addColorStop(0.93, this.death ? 'rgba(160,30,24,0.88)' : 'rgba(200,55,45,0.82)');
    gr.addColorStop(1, 'rgba(200,55,45,0)');
    c.fillStyle = gr;
    c.beginPath(); c.arc(sx, sy, sunR, 0, Math.PI * 2); c.fill();
    // 遠山
    for (const m of this.mount) {
      c.fillStyle = `rgba(27,23,18,${m.alpha})`;
      c.beginPath();
      c.moveTo(m.pts[0][0], fr.y + fr.h);
      for (const [x, y] of m.pts) c.lineTo(x, y);
      c.lineTo(m.pts[m.pts.length - 1][0], fr.y + fr.h);
      c.closePath(); c.fill();
    }
    // 地面
    const g = this.ground;
    const gg = c.createLinearGradient(0, g - 4, 0, fr.y + fr.h);
    gg.addColorStop(0, 'rgba(27,23,18,0.22)'); gg.addColorStop(1, 'rgba(27,23,18,0.05)');
    c.fillStyle = gg; c.fillRect(fr.x, g - 2, fr.w, fr.y + fr.h - g + 2);
    c.strokeStyle = 'rgba(27,23,18,0.75)'; c.lineWidth = 2.2; c.lineCap = 'round';
    c.beginPath(); c.moveTo(fr.x + fr.w * 0.03, g); c.quadraticCurveTo(fr.x + fr.w * 0.5, g + 3, fr.x + fr.w * 0.97, g - 1); c.stroke();
    // 草
    c.strokeStyle = 'rgba(27,23,18,0.35)'; c.lineWidth = 1.2;
    c.beginPath();
    for (let i = 0; i < 18; i++) {
      const x = fr.x + fr.w * ((i * 0.618) % 1);
      const h = 6 + ((i * 7) % 5) * 2;
      const sway = Math.sin(this.time * 0.002 + i) * 2 * (0.5 + this.death);
      c.moveTo(x, g + 2); c.quadraticCurveTo(x + 1, g - h * 0.5, x + 3 + sway, g - h);
    }
    c.stroke();
    // 墨の染み
    if (!back) {
      c.globalAlpha = 0.92;
      c.drawImage(this.stain, 0, 0, this.W, this.H);
      c.globalAlpha = 1;
    }
    // 花びら
    for (const p of this.petals) {
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
      c.fillStyle = p.c; c.globalAlpha = back ? 0.35 : 0.7;
      c.beginPath(); c.ellipse(0, 0, p.s, p.s * 0.45, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    c.globalAlpha = back ? 0.5 : 1;
    if (this.view === 'battle' || this.view === 'title') this.drawFighters(c);
    c.restore();
    if (this.view === 'battle' && this.timer) this.drawTimer(c);
  }

  drawFighters(c) {
    const g = this.ground, H = this.fh;
    // 気の湯気
    for (const w of this.wisps) {
      const k = w.life / w.max;
      c.fillStyle = w.hot ? `rgba(200,55,45,${0.35 * k})` : `rgba(27,23,18,${0.22 * k})`;
      c.beginPath(); c.arc(w.x, w.y, w.r * (1.6 - k * 0.6), 0, Math.PI * 2); c.fill();
    }
    for (const f of this.fighters) {
      if (f.hidden) continue;
      const x = this.fighterX(f);
      // 影
      c.fillStyle = 'rgba(27,23,18,0.22)';
      c.beginPath(); c.ellipse(x, g + 2, H * 0.26, H * 0.035, 0, 0, Math.PI * 2); c.fill();
      // 気のオーラ
      if (f.ki >= 3 && !f.split) {
        const a = 0.12 + (f.ki - 3) * 0.08 + Math.sin(this.time * 0.01) * 0.04;
        const gr = c.createRadialGradient(x, g - H * 0.5, H * 0.1, x, g - H * 0.5, H * 0.6);
        gr.addColorStop(0, `rgba(200,55,45,${a})`); gr.addColorStop(1, 'rgba(200,55,45,0)');
        c.fillStyle = gr; c.beginPath(); c.arc(x, g - H * 0.5, H * 0.6, 0, Math.PI * 2); c.fill();
      }
      const breath = Math.sin(this.time * 0.003 + f.bob) * 0.012;
      const pose = { ...f.pose, crouch: f.pose.crouch + breath };
      const tremble = Math.max(f.back ? 0.8 : f.ki >= 5 ? 1.2 : 0, (f.tense || 0) * 2.2); // tense: 閃を溜めている間の力み
      drawFighter(c, x, g, H * (f.look.height || 1), f.dir, pose, f.look, {
        time: this.time + f.bob * 200, wind: 0.5 + this.death * 0.6 + Math.abs(f.vel || 0), alpha: f.alpha,
        split: f.split, tremble: this.lite ? 0 : tremble, glint: f.glint, shine: f.shine,
      });
    }
  }

  drawTimer(c) {
    const { frac, sec } = this.timer;
    const fr = this.frame;
    const x = fr.x + fr.w / 2, y = fr.y + Math.min(30, fr.h * 0.12), r = 19;
    const low = sec <= 3;
    c.save();
    c.fillStyle = 'rgba(246,239,223,0.85)';
    c.beginPath(); c.arc(x, y, r + 5, 0, Math.PI * 2); c.fill();
    c.strokeStyle = low ? SHU : INK;
    c.lineWidth = 4.5 + (low ? Math.sin(this.real * 0.02) * 1.2 : 0); c.lineCap = 'round';
    c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac); c.stroke();
    c.fillStyle = low ? SHU : INK;
    c.font = `${low ? 22 : 19}px ${BRUSH}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(sec), x, y + 1);
    c.restore();
  }

  splat(x, y, r, color = INK) {
    const s = this.s, d = this.dpr;
    s.setTransform(d, 0, 0, d, 0, 0);
    s.fillStyle = color === SHU ? 'rgba(160,36,28,0.5)' : 'rgba(23,20,15,0.42)';
    // 地面に寝た楕円（遠近）
    s.beginPath(); s.ellipse(x, y, r * 1.3, r * 0.42, 0, 0, Math.PI * 2); s.fill();
    for (let i = 0; i < 3; i++) {
      const a = rand(0, Math.PI * 2), dd = r * rand(0.9, 1.8);
      s.beginPath(); s.ellipse(x + Math.cos(a) * dd, y + Math.sin(a) * dd * 0.3, r * rand(0.2, 0.45), r * rand(0.08, 0.18), 0, 0, Math.PI * 2); s.fill();
    }
  }
  fadeStains(k = 0.5) {
    const s = this.s;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.globalCompositeOperation = 'destination-out';
    s.fillStyle = `rgba(0,0,0,${k})`;
    s.fillRect(0, 0, this.stain.width, this.stain.height);
    s.globalCompositeOperation = 'source-over';
  }

  // ---- 手前（#fx） ----
  drawFx(sx, sy) {
    const c = this.f, d = this.dpr;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.clearRect(0, 0, this.W, this.H);
    c.translate(sx, sy);
    if (this.dark > 0) {
      c.fillStyle = `rgba(10,8,6,${this.dark})`;
      c.fillRect(-20, -20, this.W + 40, this.H + 40);
    }
    for (let s = 0; s < 2; s++) if (this.cards[s]) this.drawCard(c, s, this.cards[s]);
    for (const it of this.items) if (it.layer !== 'top') this.drawItem(c, it);
    for (const p of this.parts) {
      const k = clamp(p.life / p.max, 0, 1);
      if (p.type === 'ink') {
        c.fillStyle = p.color; c.globalAlpha = 0.9;
        c.beginPath(); c.arc(p.x, p.y, p.size * (0.6 + 0.4 * k), 0, Math.PI * 2); c.fill();
      } else if (p.type === 'spark') {
        c.strokeStyle = p.color; c.globalAlpha = k; c.lineWidth = p.size; c.lineCap = 'round';
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2); c.stroke();
      } else if (p.type === 'shard') {
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = k;
        c.fillStyle = p.color;
        c.beginPath(); c.moveTo(0, -p.size); c.lineTo(p.size * 0.5, p.size * 0.6); c.lineTo(-p.size * 0.6, p.size * 0.3); c.closePath(); c.fill();
        c.restore();
      } else if (p.type === 'orb') {
        c.fillStyle = p.color; c.globalAlpha = k;
        c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
    }
    for (const it of this.items) if (it.layer === 'top') this.drawItem(c, it);
    if (this.flashA > 0.01) {
      c.globalAlpha = this.flashA; c.fillStyle = this.flashC;
      c.fillRect(-20, -20, this.W + 40, this.H + 40);
      c.globalAlpha = 1;
    }
  }

  drawCard(c, side, cd) {
    const f = this.fighters[side];
    const H = this.fh;
    const w = Math.max(46, H * 0.36), h = w * 1.4;
    const x = this.homeX(side) + (side === 0 ? -1 : 1) * w * 0.05;
    const yBase = this.ground - H * 1.18 - h / 2;
    const k = clamp((this.time - cd.t0) / 260, 0, 1);
    let y = yBase, scale = 1, alpha = 1, flipX = 1;
    if (cd.state === 'down') { y = yBase - (1 - E.back(k)) * 30; alpha = k; }
    if (cd.state === 'flip') {
      const ff = clamp((this.time - cd.t0) / 220, 0, 1);
      flipX = Math.abs(Math.cos(ff * Math.PI));
      cd.face = ff >= 0.5;
      scale = 1 + Math.sin(ff * Math.PI) * 0.25;
    }
    if (cd.state === 'up') { cd.face = true; scale = 1 + (1 - E.out(k)) * 0.15; }
    if (cd.state === 'out') { cd.face = true; alpha = 1 - k; y = yBase - k * 14; }
    if (f.hidden) alpha *= 0;
    c.save();
    c.globalAlpha = alpha;
    c.translate(x, y);
    c.scale(flipX * scale, scale);
    c.rotate(side === 0 ? -0.05 : 0.05);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
    if (!cd.face) {
      c.fillStyle = side === 0 ? SHU : AI;
      c.fillRect(-w / 2, -h / 2, w, h);
      c.strokeStyle = 'rgba(246,239,223,0.85)'; c.lineWidth = 2;
      c.strokeRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
      c.fillStyle = 'rgba(246,239,223,0.92)'; c.font = `${Math.round(w * 0.5)}px ${BRUSH}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('伏', 0, 2);
    } else {
      c.fillStyle = PAPER; c.fillRect(-w / 2, -h / 2, w, h);
      c.strokeStyle = INK; c.lineWidth = 2.5; c.strokeRect(-w / 2, -h / 2, w, h);
      c.fillStyle = ACT_COLOR[cd.act]; c.font = `${Math.round(w * 0.72)}px ${BRUSH}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(KANJI[cd.act], 0, 2);
      if (cd.act === X && cd.power) {
        c.fillStyle = INK; c.font = `700 ${Math.round(w * 0.2)}px ${BRUSH}`;
        c.fillText(`威力${cd.power}`, 0, h / 2 - w * 0.17);
      }
    }
    c.restore();
  }

  drawItem(c, it) {
    const k = clamp(it.t / it.dur, 0, 1);
    c.save();
    switch (it.kind) {
      case 'slash': {
        const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        const grow = E.out(clamp(k / 0.18, 0, 1));
        const dx = it.x2 - it.x1, dy = it.y2 - it.y1, len = Math.hypot(dx, dy);
        const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
        const ex = it.x1 + dx * grow, ey = it.y1 + dy * grow;
        const w = it.w * (1 - k * 0.5);
        c.globalAlpha = clamp(a, 0, 1);
        c.fillStyle = it.color;
        c.beginPath();
        c.moveTo(it.x1, it.y1);
        c.quadraticCurveTo((it.x1 + ex) / 2 + nx * w * 1.6, (it.y1 + ey) / 2 + ny * w * 1.6, ex, ey);
        c.quadraticCurveTo((it.x1 + ex) / 2 + nx * w * 0.2, (it.y1 + ey) / 2 + ny * w * 0.2, it.x1, it.y1);
        c.fill();
        if (it.core) {
          c.strokeStyle = it.core; c.lineWidth = Math.max(1.5, w * 0.18); c.lineCap = 'round';
          c.beginPath(); c.moveTo(it.x1 + ux * len * 0.05, it.y1 + uy * len * 0.05);
          c.quadraticCurveTo((it.x1 + ex) / 2 + nx * w * 0.9, (it.y1 + ey) / 2 + ny * w * 0.9, ex, ey); c.stroke();
        }
        break;
      }
      case 'line': { // 画面を横切る一閃
        const grow = E.out(clamp(k / 0.25, 0, 1));
        c.globalAlpha = 1 - clamp((k - 0.4) / 0.6, 0, 1);
        c.strokeStyle = it.color; c.lineWidth = it.w * (1 - k * 0.6); c.lineCap = 'round';
        c.beginPath(); c.moveTo(it.x1, it.y1); c.lineTo(lerp(it.x1, it.x2, grow), lerp(it.y1, it.y2, grow)); c.stroke();
        break;
      }
      case 'ring': {
        c.globalAlpha = 1 - k;
        c.strokeStyle = it.color; c.lineWidth = it.w * (1 - k);
        c.beginPath(); c.arc(it.x, it.y, it.r0 + (it.r1 - it.r0) * E.out(k), 0, Math.PI * 2); c.stroke();
        break;
      }
      case 'speed': {
        c.globalAlpha = (1 - k) * 0.85;
        c.strokeStyle = it.color; c.lineCap = 'round';
        for (const l of it.lines) {
          c.lineWidth = l.w;
          const r0 = it.r0 + (1 - k) * 0, r1 = l.r1;
          c.beginPath(); c.moveTo(it.x + Math.cos(l.a) * r0, it.y + Math.sin(l.a) * r0); c.lineTo(it.x + Math.cos(l.a) * r1, it.y + Math.sin(l.a) * r1); c.stroke();
        }
        break;
      }
      case 'text': {
        const pop = it.t < 120 ? E.back(it.t / 120) : 1;
        const fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
        c.globalAlpha = fade;
        c.font = `${Math.round(it.size)}px ${it.font === 'brush' ? BRUSH : SFX}`;
        // 画面の端からはみ出さないように寄せる
        if (it.w === undefined) it.w = c.measureText(it.text).width + it.size * 0.3;
        const x = clamp(it.x, 8 + it.w / 2, this.W - 8 - it.w / 2);
        c.translate(x + (it.jit ? rand(-1, 1) * it.jit * (1 - k) : 0), it.y - (it.rise || 0) * k);
        c.rotate(it.rot || 0);
        const sc = (it.from || 1.6) + (1 - (it.from || 1.6)) * pop;
        c.scale(sc, sc);
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineJoin = 'round';
        if (it.stroke) { c.strokeStyle = it.stroke; c.lineWidth = it.size * 0.16; c.strokeText(it.text, 0, 0); }
        c.fillStyle = it.color; c.fillText(it.text, 0, 0);
        break;
      }
      case 'stamp': {
        const pop = it.t < 140 ? E.back(it.t / 140) : 1;
        const fade = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
        c.globalAlpha = fade;
        const n = it.text.length;
        const fs = it.size;
        const one = n <= 3; // 3文字までは1行、4文字は2行（押し／勝ち）
        const w = one ? fs * 1.08 * n + fs * 0.42 : fs * 1.1 * Math.ceil(n / 2) + fs * 0.3;
        const h = one ? fs * 1.5 : fs * 2.4;
        c.translate(clamp(it.x, 8 + w / 2, this.W - 8 - w / 2), it.y);
        c.rotate(it.rot);
        const sc = 2.2 + (1 - 2.2) * pop;
        c.scale(sc, sc);
        c.fillStyle = it.color;
        c.beginPath();
        c.moveTo(-w / 2 + 4, -h / 2); c.lineTo(w / 2 - 3, -h / 2 + 2); c.lineTo(w / 2, h / 2 - 4); c.lineTo(-w / 2 + 2, h / 2); c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(255,246,234,0.6)'; c.lineWidth = 2; c.strokeRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10);
        c.fillStyle = '#fff6ea'; c.font = `${Math.round(fs)}px ${BRUSH}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        if (one) c.fillText(it.text, 0, 2);
        else { const half = Math.ceil(n / 2); c.fillText(it.text.slice(0, half), 0, -fs * 0.52); c.fillText(it.text.slice(half), 0, fs * 0.58); }
        break;
      }
      case 'num': {
        const pop = it.t < 150 ? E.back(it.t / 150) : 1;
        c.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
        c.translate(clamp(it.x, 8 + it.size * 0.6, this.W - 8 - it.size * 0.6), it.y - k * 12);
        const sc = 1.8 + (1 - 1.8) * pop; c.scale(sc, sc);
        c.font = `${Math.round(it.size)}px ${BRUSH}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineJoin = 'round'; c.strokeStyle = PAPER; c.lineWidth = it.size * 0.18; c.strokeText(it.text, 0, 0);
        c.fillStyle = it.color; c.fillText(it.text, 0, 0);
        break;
      }
      case 'banner': {
        const inK = E.out(clamp(it.t / 260, 0, 1));
        const outK = clamp((it.t - (it.dur - 300)) / 300, 0, 1);
        const fr = this.frame;
        const y = it.y;
        const bh = it.size * 1.6;
        c.globalAlpha = 1 - outK;
        c.fillStyle = it.bg;
        const bw = fr.w * inK;
        c.beginPath();
        c.moveTo(fr.x + fr.w / 2 - bw / 2, y - bh / 2 + 3); c.lineTo(fr.x + fr.w / 2 + bw / 2, y - bh / 2);
        c.lineTo(fr.x + fr.w / 2 + bw / 2 - 6, y + bh / 2); c.lineTo(fr.x + fr.w / 2 - bw / 2 + 4, y + bh / 2 - 2); c.closePath();
        c.fill();
        c.font = `${Math.round(it.size)}px ${BRUSH}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = it.color;
        c.globalAlpha = (1 - outK) * clamp((it.t - 120) / 160, 0, 1);
        c.fillText(it.text, fr.x + fr.w / 2 + (1 - inK) * 30, y + 2);
        if (it.sub) { c.font = `${Math.round(it.size * 0.36)}px ${BRUSH}`; c.fillText(it.sub, fr.x + fr.w / 2, y + bh / 2 + it.size * 0.35); }
        break;
      }
    }
    c.restore();
  }

  // ---- 部品 ----
  add(it) { it.t = 0; this.items.push(it); return it; }
  // 描き文字。筆文字（font: 'brush'）以外は擬音なので、音が鳴るモードでは出さない
  text(text, x, y, o = {}) {
    if (!this.ono && o.font !== 'brush') return null;
    return this.add({ kind: 'text', text, x, y, size: o.size || 34, color: o.color || INK, stroke: o.stroke === undefined ? PAPER : o.stroke, rot: o.rot ?? rand(-0.16, 0.08), dur: o.dur || 900, from: o.from || 1.7, jit: o.jit ?? 3, rise: o.rise || 0, font: o.font, layer: 'top' });
  }
  stamp(text, x, y, o = {}) {
    return this.add({ kind: 'stamp', text, x, y, size: o.size || 30, color: o.color || SHU, rot: o.rot ?? rand(-0.18, 0.12), dur: o.dur || 1100, layer: 'top' });
  }
  num(n, x, y, o = {}) { return this.add({ kind: 'num', text: String(n), x, y, size: o.size || 38, color: o.color || SHU, dur: o.dur || 900, layer: 'top' }); }
  banner(text, o = {}) {
    const fr = this.frame;
    return this.add({ kind: 'banner', text, sub: o.sub, y: o.y ?? fr.y + fr.h * 0.42, size: o.size || Math.min(64, fr.w * 0.15), color: o.color || PAPER, bg: o.bg || 'rgba(23,20,15,0.88)', dur: o.dur || 1300, layer: 'top' });
  }
  slash(x1, y1, x2, y2, o = {}) { return this.add({ kind: 'slash', x1, y1, x2, y2, w: o.w || 18, color: o.color || INK, core: o.core, dur: o.dur || 380 }); }
  line(x1, y1, x2, y2, o = {}) { return this.add({ kind: 'line', x1, y1, x2, y2, w: o.w || 6, color: o.color || '#fff', dur: o.dur || 420, layer: 'top' }); }
  ring(x, y, o = {}) { return this.add({ kind: 'ring', x, y, r0: o.r0 || 8, r1: o.r1 || 90, w: o.w || 8, color: o.color || INK, dur: o.dur || 420 }); }
  speed(x, y, o = {}) {
    const lines = [];
    const R = Math.hypot(this.W, this.H);
    for (let i = 0; i < (o.n || 26); i++) lines.push({ a: rand(0, Math.PI * 2), w: rand(1, 4), r1: R });
    return this.add({ kind: 'speed', x, y, r0: o.r0 || 70, lines, color: o.color || INK, dur: o.dur || 260 });
  }
  ink(x, y, n, o = {}) {
    const sz = (o.size || 1) * (this.fh / 150);
    for (let i = 0; i < n; i++) {
      const a = (o.dir ?? rand(0, Math.PI * 2)) + rand(-1, 1) * (o.spread ?? Math.PI);
      const v = rand(2, 7) * (o.power || 1);
      this.parts.push({ type: 'ink', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - rand(0, 2), g: 9, drag: 0.985, life: rand(400, 900), max: 900, size: rand(1.5, 5.5) * sz, color: o.color || INK, stain: Math.random() < (o.stain ?? 0.55) });
    }
  }
  sparks(x, y, n, o = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), v = rand(3, 9) * (o.power || 1);
      this.parts.push({ type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 3, drag: 0.94, life: rand(180, 420), max: 420, size: rand(1.5, 3), color: o.color || (Math.random() < 0.5 ? '#fff6d8' : KIN) });
    }
  }
  shards(x, y, n, color = SHU) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), v = rand(2, 8);
      this.parts.push({ type: 'shard', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, g: 6, drag: 0.97, life: rand(400, 800), max: 800, size: rand(4, 10), rot: rand(0, 6), vr: rand(-0.3, 0.3), color });
    }
  }
  orbs(f, n, inward = false) {
    const c = this.chest(f);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), r = this.fh * 0.5;
      if (inward) this.parts.push({ type: 'orb', x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r, vx: -Math.cos(a) * 3.2, vy: -Math.sin(a) * 3.2, drag: 0.96, life: 420, max: 420, size: rand(2, 4), color: SHU });
      else this.parts.push({ type: 'orb', x: c.x, y: c.y, vx: Math.cos(a) * rand(2, 6), vy: Math.sin(a) * rand(2, 6) - 2, g: 5, drag: 0.97, life: 700, max: 700, size: rand(2.5, 5), color: SHU });
    }
  }

  // ---- 札 ----
  showCard(side, state, act, power) {
    if (state === null) { this.cards[side] = null; return; }
    const cd = this.cards[side] || {};
    this.cards[side] = { ...cd, state, act: act ?? cd.act, power: power ?? cd.power, t0: this.time, face: state === 'up' || state === 'out' };
  }
  async reveal(a0, a1, p0, p1) {
    for (const s of [0, 1]) if (!this.cards[s] || this.cards[s].state !== 'down') this.showCard(s, 'down');
    this.cards[0].act = a0; this.cards[1].act = a1;
    this.cards[0].power = p0; this.cards[1].power = p1;
    sound.play('ready');
    await this.wait(260);
    this.showCard(0, 'flip'); this.showCard(1, 'flip');
    sound.play('flip');
    await this.wait(115);
    for (let s = 0; s < 2; s++) {
      const H = this.fh;
      const x = this.homeX(s), y = this.ground - H * 1.18 - H * 0.25;
      this.ink(x, y, 6, { power: 0.6, stain: 0 });
    }
    this.shake(3, 140);
    sound.play('reveal');
    await this.wait(140);
    this.showCard(0, 'up'); this.showCard(1, 'up');
    await this.wait(380);
    this.showCard(0, 'out'); this.showCard(1, 'out');
  }

  // ---- 1ターンの見せ場 ----
  // on(event, side): 'hit' | 'gain' | 'lose' … 体力・気の表示を更新するタイミング
  async play(ev, on = () => {}) {
    const [L, R] = this.fighters;
    const fs = this.fighters;
    const A = ev.acts;
    const H = this.fh;
    const W = this.frame.w;
    const mid = (this.homeX(0) + this.homeX(1)) / 2;
    const offAt = (f, x) => (x - this.homeX(f.side)) / W; // x座標 → off
    const big = (d) => (d >= 5 ? 3 : d >= 3 ? 2 : 1);
    const hitFx = (f, dmg, o = {}) => {
      const c = this.chest(f);
      const p = big(dmg);
      this.ink(c.x, c.y, 10 + dmg * 7, { power: 0.8 + p * 0.35, dir: f.dir === 1 ? Math.PI : 0, spread: 1.4, size: 1 + p * 0.2, color: o.red ? SHU : INK });
      if (o.red) this.ink(c.x, c.y, 8, { power: 1, color: INK });
      this.shake(4 + dmg * 2.2, 260 + dmg * 40);
      this.hitstop(70 + dmg * 22);
      this.num(dmg, c.x, c.y - H * 0.3, { size: Math.min(30 + dmg * 5, H * 0.5) });
      if (p >= 2) this.speed(c.x, c.y, { r0: H * 0.5 });
      // 斬られた音。o.cue で別の音に替えられる（null なら鳴らさない）
      if (o.cue !== null) sound.play(o.cue || (dmg >= 3 ? 'cut3' : dmg === 2 ? 'cut2' : 'cut1'), { pan: o.pan ?? this.pan(c.x) });
      on('hit', f.side);
      f.hurt = true;
    };
    for (const f of fs) f.charging = false;

    // 構え
    if (A[0] !== N || A[1] !== N) sound.play('step');
    await Promise.all([this.pose(L, STANCE[A[0]], 150), this.pose(R, STANCE[A[1]], 150)]);
    for (let s = 0; s < 2; s++) if (A[s] === F) fs[s].charging = true;
    await this.wait(90);

    const K = ev.kind;
    const winner = ev.win > 0 ? L : ev.win < 0 ? R : null;
    const loser = winner ? fs[1 - winner.side] : null;

    if (K === 'trade') {
      sound.play('dash');
      await Promise.all([
        this.moveTo(L, offAt(L, mid - H * 0.2), 130, E.in), this.moveTo(R, offAt(R, mid + H * 0.2), 130, E.in),
        this.pose(L, 'clash', 130), this.pose(R, 'clash', 130),
      ]);
      const y = this.ground - H * 0.85;
      this.sparks(mid, y, 26, { power: 1.3 });
      this.ring(mid, y, { color: KIN, r1: H * 0.7, w: 5 });
      this.text('ガキィン!!', mid, y - H * 0.45, { size: 40, color: INK, rot: -0.08 });
      sound.play('clash');
      this.flash('#fff8e0', 0.35);
      this.shake(7, 300); this.hitstop(120);
      await this.wait(60);
      hitFx(L, ev.dmg[0], { pan: 0 }); hitFx(R, ev.dmg[1], { cue: null }); // 斬られる音は二人で一つ
      await Promise.all([this.pose(L, 'hit', 120), this.pose(R, 'hit', 120), this.moveTo(L, -0.04, 200), this.moveTo(R, 0.04, 200)]);
    } else if (K === 'parry') {
      const att = A[0] === S ? L : R, def = fs[1 - att.side];
      const front = this.homeX(def.side) - def.dir * H * 0.38;
      sound.play('dash', { pan: this.pan(this.fighterX(att)) });
      await Promise.all([this.moveTo(att, offAt(att, front), 120, E.in), this.pose(att, 'strike', 120)]);
      const y = this.ground - H * 0.8;
      const cx = this.homeX(def.side) - def.dir * H * 0.12;
      this.sparks(cx, y, 22, { power: 1.1, color: '#fff6d8' });
      this.text('キンッ!', cx, y - H * 0.2, { size: 34, color: AI, rot: 0.1, dur: 520 });
      sound.play('parry', { pan: this.pan(cx) });
      this.shake(4, 160); this.hitstop(90);
      await this.wait(110);
      sound.play('swing', { pan: this.pan(cx) });
      await this.pose(def, 'strike', 80, E.in);
      const c = this.chest(att);
      this.slash(c.x - att.dir * H * 0.35, c.y - H * 0.35, c.x + att.dir * H * 0.3, c.y + H * 0.25, { w: H * 0.16, color: INK, core: '#fff6ea' });
      this.text('ズバッ!', c.x, c.y - H * 0.78, { size: 40, color: SHU, rot: -0.12 });
      this.stamp('弾き', this.chest(def).x - def.dir * H * 0.2, this.chest(def).y + H * 0.05, { size: 24, color: AI });
      hitFx(att, ev.dmg[att.side]);
      if (ev.gain[def.side] > 0) { this.orbs(def, 6, true); on('gain', def.side); }
      await Promise.all([this.pose(att, 'hit', 120), this.moveTo(att, att.side === 0 ? -0.05 : 0.05, 240, E.out)]);
    } else if (K === 'counter' || K === 'punish') {
      const str = A[0] === S ? L : R, tgt = fs[1 - str.side];
      if (K === 'punish') this.text('隙!', this.chest(tgt).x, this.chest(tgt).y - H * 0.6, { size: 30, color: INK, font: 'brush', rot: 0 });
      // 溜めはじめた気のうなりが、斬られた瞬間に途切れる
      const hum = K === 'counter' ? sound.play('charge1', { pan: this.pan(this.fighterX(tgt)), gain: 0.8 }) : null;
      await this.wait(K === 'counter' ? 140 : 80);
      const front = this.homeX(tgt.side) - tgt.dir * H * 0.34;
      sound.play('dash', { pan: this.pan(this.fighterX(str)) });
      await Promise.all([this.moveTo(str, offAt(str, front), 110, E.in), this.pose(str, 'strike', 110)]);
      const c = this.chest(tgt);
      if (hum) hum.stop(0.03);
      this.slash(c.x - tgt.dir * H * 0.4, c.y - H * 0.4, c.x + tgt.dir * H * 0.35, c.y + H * 0.3, { w: H * 0.2, color: SHU, core: '#fff6ea' });
      tgt.charging = false;
      this.flash('#ffd9cc', 0.55);
      this.text('ズバァッ!!', c.x, c.y - H * 0.8, { size: 46, color: SHU, rot: -0.14 });
      this.stamp('会心', c.x + tgt.dir * H * 0.05, c.y + H * 0.1, { size: 30 });
      hitFx(tgt, ev.dmg[tgt.side], { red: true, cue: 'crit' });
      await Promise.all([this.pose(tgt, 'hit', 110), this.moveTo(tgt, tgt.side === 0 ? -0.06 : 0.06, 260)]);
    } else if (K === 'interrupt') {
      const str = A[0] === S ? L : R, xer = fs[1 - str.side];
      const T = xTime(ev.spent[xer.side] || 1);
      xer.shine = false;
      // 閃の溜めが始まる（場が暗くなりかける）。高まりきる前に、斬って砕く
      this.tween(xer, 'glint', 1, 200);
      this.tween(this, 'dark', 0.24, 240, E.in);
      xer.tense = 0.6;
      this.orbs(xer, 10, true);
      this.text('来る…!', this.chest(xer).x, this.chest(xer).y - H * 0.7, { size: 22, color: INK, font: 'brush', rot: 0, jit: 0, dur: 600 });
      const rise = sound.play('xCharge', { pan: this.pan(this.fighterX(xer)), gain: 0.85, offset: X_LEN - T.charge / 1000 });
      await this.wait(240);
      const front = this.homeX(xer.side) - xer.dir * H * 0.32;
      sound.play('dash', { pan: this.pan(this.fighterX(str)) });
      await Promise.all([this.moveTo(str, offAt(str, front), 95, E.in), this.pose(str, 'strike', 95)]);
      const c = this.chest(xer);
      if (rise) rise.stop(0.02);
      this.untween(this, 'dark'); this.dark = 0;
      this.untween(xer, 'glint'); xer.tense = 0;
      sound.play('mikiri', { pan: this.pan(c.x) });
      this.slowmo(0.3, 520);
      this.slash(c.x - xer.dir * H * 0.45, c.y + H * 0.25, c.x + xer.dir * H * 0.4, c.y - H * 0.4, { w: H * 0.2, color: INK, core: '#fff6ea' });
      this.shards(c.x, c.y, 18, SHU);
      this.ring(c.x, c.y, { color: SHU, r1: H * 0.8, w: 6 });
      this.text('ザシュッ!!', c.x, c.y - H * 0.8, { size: 44, color: INK, rot: 0.1 });
      this.stamp('見切り', c.x, c.y + H * 0.05, { size: 26, color: SHU });
      xer.glint = 0;
      if (ev.spent[xer.side] > 0) { this.orbs(xer, 4 + ev.spent[xer.side] * 3); on('lose', xer.side); }
      hitFx(xer, ev.dmg[xer.side], { red: true });
      await Promise.all([this.pose(xer, 'hit', 120), this.moveTo(xer, xer.side === 0 ? -0.06 : 0.06, 260)]);
    } else if (K === 'guardbreak' || K === 'xhit') {
      const xer = A[0] === X ? L : R, tgt = fs[1 - xer.side];
      const spent = ev.spent[xer.side];
      const dmg = ev.dmg[tgt.side];
      const T = xTime(spent);
      // 待ちを重ねると1コマずつ遅れが積もって、音が高まりきる瞬間と暗転がずれる。溜めの始めから数えた時刻まで待つ
      const t0 = this.time;
      const at = (ms) => this.wait(Math.max(0, t0 + ms - this.time));
      // 溜め：気が刀に吸い込まれ、場がじわじわ暗くなる。気が多いほど長い
      this.tween(xer, 'glint', 1, T.charge, E.in);
      this.tween(this, 'dark', 0.3 + spent * 0.04, T.charge, E.in);
      this.tween(xer, 'tense', 1, T.charge, E.in);
      sound.play('xCharge', { pan: this.pan(this.fighterX(xer)), gain: 0.8 + spent * 0.08, offset: X_LEN - T.charge / 1000 });
      const hilt = { x: this.fighterX(xer) + xer.dir * H * 0.08, y: this.ground - H * 0.46 };
      const waves = Math.max(2, Math.round(T.charge / 150));
      for (let i = 0; i < waves; i++) {
        this.orbs(xer, 5 + spent * 2, true);
        if (i % 2 === 0) this.ring(hilt.x, hilt.y, { color: SHU, r0: H * (0.55 + 0.1 * spent), r1: H * 0.06, w: 3, dur: Math.min(420, T.charge / waves * 2) });
        await at(((i + 1) * T.charge) / waves);
        if (i === 0 && spent > 0) on('lose', xer.side);
      }
      // 暗転：音もすべて消える。息を止めたような無音の中で、鯉口を切る小さな音だけがする
      this.untween(this, 'dark'); this.untween(xer, 'tense');
      this.dark = 0.86;
      xer.tense = 0;
      sound.hush();
      await at(T.charge + T.dark * 0.55);
      this.ring(hilt.x, hilt.y, { color: '#fff', r0: 1, r1: H * 0.13, w: 2, dur: 170 });
      sound.play('xCock', { pan: this.pan(hilt.x) });
      await at(T.charge + T.dark);
      const c = this.chest(tgt);
      const beyond = this.homeX(tgt.side) - tgt.dir * H * 0.55;
      const startX = this.fighterX(xer);
      xer.off = offAt(xer, beyond);
      xer.vel = 2;
      await this.pose(xer, 'finish', 1);
      this.dark = 0;
      sound.unhush();
      sound.play('xDraw'); // 抜き打ちの「シャキィン」。このあとの静けさに刃鳴りだけが残る
      this.line(this.frame.x - 20, c.y - H * 0.05, this.frame.x + this.frame.w + 20, c.y + H * 0.02, { w: 5 + spent * 1.6, color: '#fff', dur: 520 });
      this.slash(startX, this.ground - H * 0.55, beyond, this.ground - H * 0.62, { w: H * 0.12, color: INK, dur: 420 });
      this.invert(spent >= 5 ? 160 : 90);
      this.shake(4, 120);
      this.text('……', mid, this.frame.y + this.frame.h * 0.25, { size: 30, color: INK, font: 'brush', rot: 0, jit: 0, dur: T.hold + 140, from: 1, stroke: null });
      await this.wait(T.hold);
      // 遅れて斬れる
      if (K === 'guardbreak') { this.shards(c.x, c.y - H * 0.1, 14, '#e8e2d2'); sound.play('guardCrack', { pan: this.pan(c.x) }); }
      sound.play(dmg >= 6 ? 'xhit3' : dmg >= 4 ? 'xhit2' : 'xhit1', { pan: this.pan(c.x) * 0.5 });
      if (spent >= 5) sound.play('issen');
      tgt.charging = false;
      this.flash(spent >= 5 ? '#fff' : '#ffe6dc', spent >= 5 ? 0.9 : 0.6);
      this.ring(c.x, c.y, { color: SHU, r1: H * (0.8 + spent * 0.15), w: 8 + spent });
      this.slash(c.x - tgt.dir * H * 0.5, c.y - H * 0.1, c.x + tgt.dir * H * 0.5, c.y + H * 0.05, { w: H * 0.22, color: SHU, core: '#fff', dur: 460 });
      const word = dmg >= 6 ? 'ズバァァァン!!!' : dmg >= 4 ? 'ズバァァッ!!' : 'ズバァッ!';
      this.text(word, mid, this.frame.y + this.frame.h * 0.22, { size: Math.min(this.frame.w / (word.length * 0.62), 40 + dmg * 3), color: SHU, rot: -0.07, dur: 1100 });
      if (spent >= 5) this.stamp('一閃', mid, this.ground - H * 0.32, { size: 48, color: INK, dur: 1500 });
      else this.stamp(K === 'guardbreak' ? '崩し' : '閃', c.x, c.y + H * 0.12, { size: 30 });
      hitFx(tgt, dmg, { red: true, cue: null });
      if (spent >= 3) this.slowmo(0.35, 400);
      xer.glint = 0; xer.vel = 0;
      await Promise.all([this.pose(tgt, 'hit', 120), this.moveTo(tgt, tgt.side === 0 ? -0.07 : 0.07, 300)]);
      await this.wait(120);
      this.slash(this.fighterX(xer), this.ground - H * 0.5, this.homeX(xer.side), this.ground - H * 0.5, { w: H * 0.06, color: 'rgba(23,20,15,0.5)', dur: 260 });
      xer.off = 0;
      if (!ev.roundEnd) sound.play('sheath', { pan: this.pan(this.homeX(xer.side)) }); // 納刀の「チン」
      await this.pose(xer, 'idle', 1);
    } else if (K === 'xclash' || K === 'xeven') {
      // 両者が溜める。音は激突の瞬間に高まりきるように鳴らす
      const TC = Math.round(xTime(Math.max(ev.spent[0], ev.spent[1])).charge * 0.8), DASH = 110;
      for (const f of fs) { this.tween(f, 'glint', 1, TC, E.in); this.tween(f, 'tense', 1, TC, E.in); }
      this.tween(this, 'dark', 0.34, TC, E.in);
      const rise = sound.play('xCharge', { gain: 1.1, offset: X_LEN - (TC + DASH) / 1000 });
      const t0 = this.time;
      this.orbs(L, 8, true); this.orbs(R, 8, true);
      await this.wait(TC / 2);
      on('lose', 0); on('lose', 1);
      this.orbs(L, 8, true); this.orbs(R, 8, true);
      await this.wait(Math.max(0, t0 + TC - this.time));
      for (const f of fs) { this.untween(f, 'tense'); f.tense = 0; }
      sound.play('dash');
      await Promise.all([
        this.moveTo(L, offAt(L, mid - H * 0.18), DASH, E.in), this.moveTo(R, offAt(R, mid + H * 0.18), DASH, E.in),
        this.pose(L, 'strike', DASH), this.pose(R, 'strike', DASH),
      ]);
      const y = this.ground - H * 0.65;
      if (rise) rise.stop(0.03);
      this.untween(this, 'dark'); this.dark = 0;
      this.flash('#fff', 0.85);
      this.ring(mid, y, { color: SHU, r1: H * 1.3, w: 12 });
      this.ring(mid, y, { color: INK, r1: H * 0.9, w: 6, dur: 520 });
      this.sparks(mid, y, 40, { power: 1.6 });
      this.speed(mid, y, { r0: H * 0.35 });
      this.text('ドォォン!!', mid, y - H * 0.85, { size: 46, color: INK, rot: -0.05 });
      sound.play('xClash');
      this.shake(12, 420); this.hitstop(160);
      L.glint = 0; R.glint = 0;
      await this.wait(60);
      if (K === 'xeven') {
        this.stamp('相殺', mid, y + H * 0.25, { size: 28, color: INK });
        hitFx(L, ev.dmg[0], { pan: 0 }); hitFx(R, ev.dmg[1], { cue: null });
        await Promise.all([this.pose(L, 'hit', 120), this.pose(R, 'hit', 120), this.moveTo(L, -0.07, 300), this.moveTo(R, 0.07, 300)]);
      } else {
        this.stamp('押し勝ち', this.chest(winner).x, this.ground - H * 0.22, { size: 24 });
        hitFx(loser, ev.dmg[loser.side], { red: true });
        await Promise.all([this.pose(loser, 'hit', 120), this.moveTo(loser, loser.side === 0 ? -0.1 : 0.1, 320)]);
      }
    } else if (K === 'charge' || K === 'bothcharge') {
      const who = K === 'bothcharge' ? [L, R] : [A[0] === F ? L : R];
      for (const f of who) {
        const c = this.chest(f);
        this.orbs(f, 8 + ev.gain[f.side] * 4, true);
        this.ring(c.x, this.ground - H * 0.4, { color: ev.gain[f.side] >= 2 ? SHU : INK, r0: H * 0.6, r1: H * 0.15, w: 4, dur: 380 });
        this.text(ev.gain[f.side] >= 2 ? 'ゴゴゴゴ…!' : 'ゴゴゴ…', c.x, c.y - H * 0.7, { size: ev.gain[f.side] >= 2 ? 30 : 24, color: ev.gain[f.side] >= 2 ? SHU : INK2, rot: 0.04, jit: 2, dur: 800 });
        sound.play(ev.gain[f.side] >= 2 ? 'charge2' : 'charge1', { pan: who.length > 1 ? 0 : this.pan(c.x) });
      }
      await this.wait(240);
      for (const f of who) on('gain', f.side);
      await this.wait(260);
    } else {
      // にらみ合い・何もなし
      for (let i = 0; i < 6; i++) this.petals.push({ x: this.frame.x - 10, y: this.frame.y + rand(0, this.frame.h * 0.8), vx: rand(2.5, 4), vy: rand(-0.2, 0.3), rot: rand(0, 6), vr: rand(-0.1, 0.1), s: rand(3, 6), c: SHU });
      this.text('……', mid, this.ground - H * 1.05, { size: 34, color: INK, font: 'brush', rot: 0, jit: 0, from: 1, dur: 900 });
      sound.play('wind');
      await this.wait(560);
    }
    for (const f of fs) f.charging = false;

    // 連続読み勝ち
    if (winner && !ev.roundEnd) {
      const n = ev.streak[winner.side];
      if (n >= 2) {
        const c = this.chest(winner);
        this.stamp(`${NUMK[Math.min(10, n)] || n}連`, c.x, c.y - H * 0.95, { size: 18 + Math.min(n, 6) * 4, color: winner.side === 0 ? SHU : AI, dur: 1000 });
        if (n >= 3) this.flash(winner.side === 0 ? '#ffd9cc' : '#d9e2f2', 0.25);
        sound.play('streak', { rate: 2 ** (Math.min(n - 2, 5) / 6), pan: this.pan(c.x) }); // 続くほど高くなる
      }
    }

    // 決着
    if (ev.roundEnd) {
      await this.koSequence(ev);
      return;
    }
    await this.wait(160);
    await Promise.all([this.moveTo(L, 0, 240), this.moveTo(R, 0, 240), this.pose(L, 'idle', 260), this.pose(R, 'idle', 260)]);
  }

  async koSequence(ev) {
    const fs = this.fighters;
    const H = this.fh;
    const dead = fs.filter((f) => ev.ko[f.side]);
    this.hitstop(240);
    this.slowmo(0.22, 1500);
    this.flash('#fff', 0.7);
    // スローの間は音をこもらせ、「一本」の印と同時に晴らす
    sound.play('ko');
    sound.muffle();
    for (const f of dead) {
      const c = this.chest(f);
      this.ink(c.x, c.y, 40, { power: 1.3, size: 1.4, stain: 0.8 });
      this.ink(c.x, c.y, 14, { power: 1, color: SHU, stain: 0.6 });
      this.line(c.x - H * 0.6, c.y + H * 0.15, c.x + H * 0.6, c.y - H * 0.25, { w: 4, color: '#fff', dur: 600 });
      this.tween(f, 'split', 1, 900, E.out);
      this.tween(f, 'alpha', 0.75, 900, E.out);
    }
    await this.wait(260);
    const mid = this.frame.x + this.frame.w / 2;
    const y = this.frame.y + this.frame.h * 0.36;
    this.shake(10, 500);
    sound.clear();
    sound.play(ev.double ? 'ippon' : ev.roundWinner === 0 ? 'ipponWin' : 'ipponLose');
    if (ev.double) this.stamp('相討ち', mid, y, { size: 44, color: INK, dur: 1700, rot: -0.08 });
    else this.stamp('一本', mid, y, { size: 56, color: SHU, dur: 1700, rot: -0.1 });
    await this.wait(380);
  }

  resetFighters() {
    for (const f of this.fighters) {
      f.split = 0; f.alpha = 1; f.off = 0; f.glint = 0; f.shine = false; f.charging = false; f.hurt = false; f.vel = 0; f.tense = 0;
      f.pose = { ...POSES.idle };
    }
  }

  async roundIntro(round, o = {}) {
    const name = ['', '壱本目', '弐本目', '参本目', '肆本目', '伍本目', '陸本目', '漆本目'][round] || `${round}本目`;
    this.resetFighters();
    if (round > 1) this.fadeStains(0.55);
    for (const f of this.fighters) f.alpha = 0;
    this.tween(this.fighters[0], 'alpha', 1, 300);
    this.tween(this.fighters[1], 'alpha', 1, 300);
    this.banner(name, { sub: o.sub, dur: 1100 });
    sound.play('banner');
    // 拍子木が詰まっていって「始め!」。待ち時間はそのままに、音だけ先に予約しておく
    [0.5, 0.66, 0.78, 0.87, 0.94].forEach((t, i) => sound.play('clack', { delay: t, gain: 0.45 + i * 0.12 }));
    await this.wait(1000);
    const fr = this.frame;
    this.text('始め!', fr.x + fr.w / 2, fr.y + fr.h * 0.42, { size: Math.min(58, fr.w * 0.15), color: SHU, font: 'brush', rot: -0.06, dur: 700, jit: 0 });
    this.shake(4, 160);
    sound.play('hajime');
    await this.wait(420);
  }

  // 進行中の演出を打ち切る（待っている非同期処理は二度と再開しない）
  cancel() {
    this.waiters = [];
    this.tweens = [];
    this.items = [];
    this.cards = [null, null];
    this.dark = 0;
    this.timer = null;
    this.scale = 1; this.slowUntil = 0; this.stopUntil = 0;
    this.resetFighters();
    sound.stopAll();
  }

  clearStains() { this.s.setTransform(1, 0, 0, 1, 0, 0); this.s.clearRect(0, 0, this.stain.width, this.stain.height); }
}
