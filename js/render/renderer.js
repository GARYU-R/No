// Canvas renderer shared by both devices. It only reads game state.
// Layout: landscape (Mac) = field in the middle, SKY panel left, GROUND panel right.
//         portrait (iPhone) = SKY panel on top, field, GROUND panel + controls hint below.

import { FIELD, SKY, TANK, CRATE, COLORS, FONT, ROUND } from '../config.js';
import { projPos, laserPhase } from '../game/world.js';
import { CARDS, cardById } from '../game/cards.js';
import { PICK_HOLD, REMATCH_HOLD } from '../game/sky.js';
import { clamp, fmtTime, mulberry32 } from '../util.js';

const GY = FIELD.GROUND_Y;
const TAU = Math.PI * 2;
const LV_COLORS = ['#8b93b8', '#ffe14d', '#ff9a2e', '#ff3d6e'];
const LV_NAMES = ['', 'ボム', '拡散ボム', 'レーザー'];

// ------------------------------------------------------------------------------------------ utils
function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 700, baseline = 'middle') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

function outlined(ctx, str, x, y, size, color, align = 'center', weight = 900) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(3, size / 7);
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function fitText(ctx, str, maxW, size, weight = 700) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > 8 && ctx.measureText(str).width > maxW) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}

function bar(ctx, x, y, w, h, frac, color, ghost = null) {
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fill();
  if (ghost !== null && ghost > frac) {
    roundRect(ctx, x, y, Math.max(h, w * clamp(ghost, 0, 1)), h, h / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
  }
  if (frac > 0) {
    roundRect(ctx, x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function readSafeArea() {
  const probe = document.getElementById('safe-probe');
  if (!probe) return { top: 0, right: 0, bottom: 0, left: 0 };
  const cs = getComputedStyle(probe);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}

function computeLayout(w, h, safe, reserveRight = 0) {
  const portrait = w / h < 1.05;
  if (portrait) {
    const top = safe.top + clamp(h * 0.115, 70, 104);
    const bottom = safe.bottom + clamp(h * 0.165, 100, 156);
    const availW = w - safe.left - safe.right - 12;
    const availH = h - top - bottom - 8;
    let fw = availW;
    let fh = (fw * 4) / 3;
    if (fh > availH) {
      fh = availH;
      fw = (fh * 3) / 4;
    }
    const field = { x: (w - fw) / 2, y: top + 4 + (availH - fh) / 2, w: fw, h: fh };
    return {
      portrait: true,
      field,
      top: { x: safe.left + 10, y: safe.top + 6, w: w - safe.left - safe.right - 20 - reserveRight, h: top - safe.top - 10 },
      bottom: { x: safe.left + 10, y: field.y + fh + 8, w: w - safe.left - safe.right - 20, h: h - safe.bottom - (field.y + fh + 8) - 4 },
      u: clamp(w / 30, 11, 16),
    };
  }
  const topH = clamp(h * 0.075, 46, 66);
  const availH = h - safe.top - safe.bottom - topH - 12;
  let fh = availH;
  let fw = (fh * 3) / 4;
  const side = 220;
  if (w - fw < side * 2) {
    fw = Math.max(240, w - side * 2);
    fh = (fw * 4) / 3;
  }
  const field = { x: (w - fw) / 2, y: safe.top + topH + (availH - fh) / 2 + 4, w: fw, h: fh };
  const pw = Math.min(340, field.x - safe.left - 36);
  return {
    portrait: false,
    field,
    topBar: { x: field.x, y: safe.top, w: fw, h: topH },
    left: { x: field.x - 20 - pw, y: field.y, w: pw, h: fh },
    right: { x: field.x + fw + 20, y: field.y, w: pw, h: fh },
    u: clamp(h / 52, 12, 19),
  };
}

function makeStars(n) {
  const rnd = mulberry32(12345);
  const stars = [];
  for (let i = 0; i < n; i++) {
    stars.push({ x: rnd() * FIELD.W, y: rnd() * (GY - 120), r: 0.6 + rnd() * 1.6, tw: rnd() * TAU, sp: 0.6 + rnd() * 2 });
  }
  return stars;
}

function buildBackground(fw, fh, dpr, stars) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(fw * dpr));
  c.height = Math.max(1, Math.round(fh * dpr));
  const g = c.getContext('2d');
  g.scale(c.width / FIELD.W, c.height / FIELD.H);
  const sky = g.createLinearGradient(0, 0, 0, GY);
  sky.addColorStop(0, '#080c24');
  sky.addColorStop(0.55, '#16113f');
  sky.addColorStop(1, '#2b1547');
  g.fillStyle = sky;
  g.fillRect(0, 0, FIELD.W, GY);
  for (const s of stars) {
    g.globalAlpha = 0.35 + (s.r / 2.2) * 0.4;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(s.x, s.y, s.r * 0.7, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
  // distant hills
  g.fillStyle = '#1c0f36';
  g.beginPath();
  g.moveTo(0, GY);
  for (let x = 0; x <= FIELD.W; x += 20) {
    g.lineTo(x, GY - 40 - Math.sin(x * 0.012) * 22 - Math.sin(x * 0.031 + 1) * 12);
  }
  g.lineTo(FIELD.W, GY);
  g.closePath();
  g.fill();
  // ground
  const gr = g.createLinearGradient(0, GY, 0, FIELD.H);
  gr.addColorStop(0, '#123049');
  gr.addColorStop(1, '#060d18');
  g.fillStyle = gr;
  g.fillRect(0, GY, FIELD.W, FIELD.H - GY);
  g.strokeStyle = 'rgba(54,226,255,0.16)';
  g.lineWidth = 1;
  for (let i = -12; i <= 12; i++) {
    g.beginPath();
    g.moveTo(FIELD.W / 2 + i * 26, GY);
    g.lineTo(FIELD.W / 2 + i * 60, FIELD.H);
    g.stroke();
  }
  for (const yy of [GY + 14, GY + 32, GY + 54]) {
    g.beginPath();
    g.moveTo(0, yy);
    g.lineTo(FIELD.W, yy);
    g.stroke();
  }
  g.strokeStyle = 'rgba(54,226,255,0.75)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, GY);
  g.lineTo(FIELD.W, GY);
  g.stroke();
  return c;
}

// ------------------------------------------------------------------------------------------ renderer
export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.stars = makeStars(90);
    this.ghost = { sky: null, ground: null };
    this.label = { sky: 'iPhone', ground: 'Mac' };
    this.practice = false;
    this.demo = false;
    this.exitButton = false;
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', () => setTimeout(this.resize, 250));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', this.resize);
    this.resize();
  }

  resize() {
    const w = Math.max(1, Math.round(window.innerWidth));
    const h = Math.max(1, Math.round(window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.W && h === this.H && dpr === this.dpr) return;
    this.W = w;
    this.H = h;
    this.dpr = dpr;
    this.cv.width = Math.round(w * dpr);
    this.cv.height = Math.round(h * dpr);
    this.cv.style.width = `${w}px`;
    this.cv.style.height = `${h}px`;
    this.safe = readSafeArea();
    this.L = computeLayout(w, h, this.safe, this.exitButton ? 50 : 0);
    this.bg = buildBackground(this.L.field.w, this.L.field.h, dpr, this.stars);
  }

  // Leave room for the HTML exit button in the top-right corner (practice / demo).
  setExitButton(on) {
    this.exitButton = on;
    this.W = 0; // force a new layout
    this.resize();
  }

  render(game, dt) {
    if (window.innerWidth !== this.W || window.innerHeight !== this.H) this.resize();
    const ctx = this.ctx;
    const t = game.now;
    const { dpr, L } = this;
    const f = L.field;
    const s = f.w / FIELD.W;
    this._updateGhost(game, t, dt);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.W, this.H);

    const sh = game.fx ? game.fx.shakeOffset() : { x: 0, y: 0 };
    ctx.save();
    ctx.beginPath();
    ctx.rect(f.x, f.y, f.w, f.h);
    ctx.clip();
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (f.x + sh.x * s), dpr * (f.y + sh.y * s));
    ctx.drawImage(this.bg, 0, 0, FIELD.W, FIELD.H);
    this._drawStarsTwinkle(ctx, t);
    this._drawWorld(ctx, game, t);
    ctx.restore();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._drawFrame(ctx, game, t);
    // the pick and match-end screens cover everything: skip the HUD so it doesn't show through
    if (game.phase !== 'pick' && game.phase !== 'matchEnd') this._drawHud(ctx, game, t);
    this._drawFieldBanners(ctx, game, t);
    this._drawOverlay(ctx, game, t);
    this._drawFlash(ctx, game, t);
  }

  _updateGhost(game, t, dt) {
    for (const side of ['sky', 'ground']) {
      const st = side === 'sky' ? game.ufoState(t) : game.tankState(t);
      const hp = Math.max(0, st.hp);
      if (this.ghost[side] === null || hp > this.ghost[side] || game.phase === 'reveal') this.ghost[side] = hp;
      else this.ghost[side] = Math.max(hp, this.ghost[side] - st.maxHp * 0.35 * dt);
    }
  }

  // ---------------------------------------------------------------------------------- field
  _drawStarsTwinkle(ctx, t) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < this.stars.length; i += 6) {
      const st = this.stars[i];
      const a = 0.5 + 0.5 * Math.sin(t * st.sp + st.tw);
      ctx.globalAlpha = a * 0.8;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  _drawWorld(ctx, game, t) {
    const phase = game.phase;
    if (game.overdrive(t)) {
      ctx.fillStyle = `rgba(255,40,120,${0.05 + 0.03 * Math.sin(t * 6)})`;
      ctx.fillRect(0, 0, FIELD.W, FIELD.H);
    }
    if (phase !== 'fight' && phase !== 'roundEnd' && phase !== 'reveal') return;
    const crates = game.liveCrates(t);
    this._drawCrates(ctx, crates, t);
    this._drawBombMarkers(ctx, game, t);
    this._drawLasers(ctx, game, t, false);
    this._drawAim(ctx, game, t);
    const ts = game.tankState(t);
    const us = game.ufoState(t);
    this._drawTank(ctx, ts, t, game);
    this._drawUfo(ctx, us, t, game);
    this._drawProjectiles(ctx, game, t);
    this._drawLasers(ctx, game, t, true);
    if (game.fx) game.fx.draw(ctx);
    // "YOU" markers at the start of the round so nobody has to wonder which one they are
    const showYou = !this.demo && (phase === 'reveal' || (phase === 'fight' && t - game.fightAt < 2.5));
    if (showYou) {
      const a = phase === 'reveal' ? 1 : clamp((game.fightAt + 2.5 - t) / 0.8, 0, 1);
      ctx.globalAlpha = a;
      if (game.role === 'ground') this._youMarker(ctx, ts.x, ts.y - 92, COLORS.ground);
      else this._youMarker(ctx, us.x, SKY.y + 62, COLORS.sky, true);
      ctx.globalAlpha = 1;
    }
  }

  _youMarker(ctx, x, y, color, below = false) {
    const bob = Math.sin(performance.now() / 160) * 4;
    ctx.save();
    ctx.translate(x, y + bob);
    outlined(ctx, 'YOU', 0, below ? 18 : -14, 24, color);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (below) {
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, -14);
    } else {
      ctx.moveTo(-10, 0);
      ctx.lineTo(10, 0);
      ctx.lineTo(0, 14);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawCrates(ctx, crates, t) {
    for (const { pos } of crates) {
      const blink = pos.landed && pos.left < 2 ? (Math.sin(t * 22) > 0 ? 1 : 0.35) : 1;
      if (!pos.landed) {
        // landing spot arrow
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 8);
        ctx.fillStyle = COLORS.crate;
        ctx.beginPath();
        ctx.moveTo(pos.x - 9, GY - 16);
        ctx.lineTo(pos.x + 9, GY - 16);
        ctx.lineTo(pos.x, GY - 4);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        // parachute
        ctx.strokeStyle = 'rgba(200,255,205,0.8)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pos.x - 22, pos.y - 34);
        ctx.lineTo(pos.x - 11, pos.y - 12);
        ctx.moveTo(pos.x + 22, pos.y - 34);
        ctx.lineTo(pos.x + 11, pos.y - 12);
        ctx.stroke();
        ctx.fillStyle = 'rgba(125,255,138,0.45)';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y - 34, 24, Math.PI, TAU);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = blink;
      const sz = CRATE.size;
      roundRect(ctx, pos.x - sz / 2, pos.y - sz / 2, sz, sz, 4);
      ctx.fillStyle = '#1d5a2a';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = COLORS.crate;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(pos.x - 2.5, pos.y - 8, 5, 16);
      ctx.fillRect(pos.x - 8, pos.y - 2.5, 16, 5);
      ctx.globalAlpha = 1;
    }
  }

  _drawBombMarkers(ctx, game, t) {
    for (const p of game.projs.values()) {
      if (p.k !== 'm' || p.done) continue;
      const tti = p.impact.t - t;
      if (tti < -0.3) continue;
      const k = clamp(1 - tti / 1.1, 0, 1);
      const x = p.impact.x;
      ctx.save();
      ctx.translate(x, GY + 3);
      ctx.scale(1, 0.28);
      ctx.globalAlpha = 0.25 + 0.6 * k;
      ctx.fillStyle = 'rgba(255,176,46,0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, p.bl, 0, TAU);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = COLORS.bomb;
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, p.bl * (1 - k)), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  _drawLasers(ctx, game, t, beamPass) {
    for (const p of game.projs.values()) {
      if (p.k !== 'l') continue;
      const ph = laserPhase(p, t);
      if (!beamPass && ph === 'warn') {
        const k = clamp((t - p.t0) / p.wa, 0, 1);
        const blink = Math.sin(t * 38) > 0 ? 1 : 0.45;
        const spread = p.w / 2 + (1 - k) * 70;
        ctx.fillStyle = `rgba(255,51,102,${0.07 + 0.1 * k})`;
        ctx.fillRect(p.x - p.w / 2, SKY.y + 20, p.w, GY - SKY.y - 20);
        ctx.strokeStyle = `rgba(255,80,120,${0.85 * blink})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.moveTo(p.x, SKY.y + 22);
        ctx.lineTo(p.x, GY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(255,120,150,${0.4 + 0.5 * k})`;
        ctx.beginPath();
        ctx.moveTo(p.x - spread, SKY.y + 30);
        ctx.lineTo(p.x - spread, GY);
        ctx.moveTo(p.x + spread, SKY.y + 30);
        ctx.lineTo(p.x + spread, GY);
        ctx.stroke();
        // warning sign on the ground
        ctx.globalAlpha = blink;
        ctx.fillStyle = COLORS.laser;
        ctx.beginPath();
        ctx.moveTo(p.x, GY - 44);
        ctx.lineTo(p.x + 17, GY - 14);
        ctx.lineTo(p.x - 17, GY - 14);
        ctx.closePath();
        ctx.fill();
        text(ctx, '!', p.x, GY - 25, 20, '#ffffff', 'center', 900);
        ctx.globalAlpha = 1;
      } else if (beamPass && ph === 'beam') {
        const k = (t - p.t0 - p.wa) / p.du;
        const wob = 1 + 0.08 * Math.sin(t * 70);
        const w = p.w * wob * (k < 0.15 ? k / 0.15 : k > 0.8 ? (1 - k) / 0.2 : 1);
        const grad = ctx.createLinearGradient(p.x - w / 2, 0, p.x + w / 2, 0);
        grad.addColorStop(0, 'rgba(255,40,110,0)');
        grad.addColorStop(0.25, 'rgba(255,60,130,0.85)');
        grad.addColorStop(0.5, 'rgba(255,240,250,1)');
        grad.addColorStop(0.75, 'rgba(255,60,130,0.85)');
        grad.addColorStop(1, 'rgba(255,40,110,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(p.x - w / 2, SKY.y + 14, w, GY - SKY.y - 14);
        ctx.fillStyle = 'rgba(255,90,150,0.45)';
        ctx.beginPath();
        ctx.ellipse(p.x, GY, w * 0.9, 14, 0, 0, TAU);
        ctx.fill();
      }
    }
  }

  _drawAim(ctx, game, t) {
    const aim = game.aimPreview(t);
    if (!aim) return;
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    if (aim.level === 3) {
      ctx.strokeRect(aim.laserX - 33, SKY.y + 30, 66, GY - SKY.y - 30);
    } else if (aim.level > 0) {
      for (const x of aim.xs) {
        ctx.save();
        ctx.translate(x, GY + 3);
        ctx.scale(1, 0.28);
        ctx.beginPath();
        ctx.arc(0, 0, aim.blast, 0, TAU);
        ctx.restore();
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawTank(ctx, st, t, game) {
    const { x, y } = st;
    ctx.save();
    ctx.translate(x, y);
    if (st.dead) {
      ctx.globalAlpha = 0.85;
      roundRect(ctx, -30, -18, 60, 18, 5);
      ctx.fillStyle = '#2b3442';
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.8 + i / 3) % 1;
        ctx.globalAlpha = 0.5 * (1 - ph);
        ctx.fillStyle = '#6b7388';
        ctx.beginPath();
        ctx.arc(Math.sin(i * 2 + t) * 6, -24 - ph * 50, 7 + ph * 12, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    if (st.buff) {
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 10);
      ctx.fillStyle = 'rgba(125,255,138,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 44, 9, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // treads
    roundRect(ctx, -32, -11, 64, 11, 5);
    ctx.fillStyle = '#16212e';
    ctx.fill();
    ctx.strokeStyle = 'rgba(168,244,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(168,244,255,0.55)';
    const roll = (x * 0.15) % 12;
    for (let i = -24; i <= 24; i += 12) {
      ctx.beginPath();
      ctx.arc(i + (roll > 6 ? 1 : 0), -5.5, 3, 0, TAU);
      ctx.fill();
    }
    // body
    const heatK = clamp(st.heat / 100, 0, 1);
    roundRect(ctx, -27, -25, 54, 15, 5);
    ctx.fillStyle = COLORS.ground;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-22, -23, 44, 3);
    // turret + barrel (glows with heat)
    const barrel = st.overheat ? (Math.sin(t * 30) > 0 ? '#ff4a3a' : '#ffb02e') : mixColor('#bff6ff', '#ff6a2a', heatK);
    ctx.fillStyle = barrel;
    roundRect(ctx, -4.5, -46, 9, 24, 3);
    ctx.fill();
    ctx.fillStyle = COLORS.groundLight;
    ctx.beginPath();
    ctx.arc(0, -24, 12, Math.PI, TAU);
    ctx.fill();
    if (st.overheat) {
      for (let i = 0; i < 3; i++) {
        const ph = (t * 1.6 + i / 3) % 1;
        ctx.globalAlpha = 0.55 * (1 - ph);
        ctx.fillStyle = '#9aa3b8';
        ctx.beginPath();
        ctx.arc(Math.sin(i * 3 + t * 3) * 5, -50 - ph * 40, 4 + ph * 9, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      outlined(ctx, 'OVERHEAT', 0, -96, 17, '#ff7a2e');
    }
    // cannon charge
    if (st.charge >= 0) {
      const full = st.charge >= 1;
      const r = 4 + 9 * st.charge + (full ? Math.sin(t * 30) * 2 : 0);
      ctx.fillStyle = full ? '#ffffff' : 'rgba(168,244,255,0.85)';
      ctx.beginPath();
      ctx.arc(0, -50, r, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = COLORS.ground;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -50, 16, -Math.PI / 2, -Math.PI / 2 + TAU * st.charge);
      ctx.stroke();
    }
    // shield dome
    if (st.shield) {
      ctx.fillStyle = st.perfect ? 'rgba(255,255,255,0.28)' : 'rgba(54,226,255,0.18)';
      ctx.strokeStyle = st.perfect ? '#ffffff' : 'rgba(168,244,255,0.95)';
      ctx.lineWidth = st.perfect ? 5 : 3;
      ctx.beginPath();
      ctx.arc(0, -TANK.h / 2, TANK.shieldR, Math.PI * 1.02, Math.PI * 1.98);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawUfo(ctx, st, t, game) {
    const x = st.x;
    const y = SKY.y;
    ctx.save();
    ctx.translate(x, y);
    if (st.dead) {
      ctx.rotate(0.35);
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#3b2d45';
      ctx.beginPath();
      ctx.ellipse(0, 4, 44, 12, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.9 + i / 3) % 1;
        ctx.globalAlpha = 0.5 * (1 - ph);
        ctx.fillStyle = '#6b6f88';
        ctx.beginPath();
        ctx.arc(x + Math.sin(i * 2 + t) * 8, y - 10 - ph * 50, 8 + ph * 12, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      return;
    }
    const info = st.charge;
    const lvColor = info ? LV_COLORS[info.level] : null;
    // beam glow underneath while charging
    if (info) {
      ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 20);
      ctx.fillStyle = lvColor;
      ctx.beginPath();
      ctx.moveTo(-18, 10);
      ctx.lineTo(18, 10);
      ctx.lineTo(34, 56);
      ctx.lineTo(-34, 56);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // dome
    ctx.fillStyle = 'rgba(255,190,245,0.85)';
    ctx.beginPath();
    ctx.ellipse(0, -5, 20, 17, 0, Math.PI, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.ellipse(-7, -12, 5, 4, -0.5, 0, TAU);
    ctx.fill();
    // saucer
    const grad = ctx.createLinearGradient(0, -8, 0, 16);
    grad.addColorStop(0, '#ff8ae6');
    grad.addColorStop(0.5, COLORS.sky);
    grad.addColorStop(1, '#6d1760');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 4, 46, 13, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = st.locked ? (Math.sin(t * 40) > 0 ? '#ff3d6e' : '#ffffff') : 'rgba(255,220,250,0.9)';
    ctx.lineWidth = st.locked ? 3 : 1.5;
    ctx.stroke();
    // rim lights
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI;
      const on = Math.floor(t * 8) % 7 === i;
      ctx.fillStyle = on ? '#ffffff' : '#ffd3f6';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 34, 6 + Math.sin(a) * 6, on ? 3 : 2, 0, TAU);
      ctx.fill();
    }
    // movement direction chevron (important for timing taps)
    if (!st.locked) {
      ctx.fillStyle = 'rgba(255,166,239,0.85)';
      const d = st.dir;
      ctx.beginPath();
      ctx.moveTo(d * 54, -6);
      ctx.lineTo(d * 66, 4);
      ctx.lineTo(d * 54, 14);
      ctx.closePath();
      ctx.fill();
    }
    // charge ring + level pips (visible to both players)
    if (info) {
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.beginPath();
      ctx.arc(0, 2, 60, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = lvColor;
      ctx.beginPath();
      ctx.arc(0, 2, 60, -Math.PI / 2, -Math.PI / 2 + TAU * (info.raw >= 3 ? 1 : info.progress));
      ctx.stroke();
      for (let i = 1; i <= 3; i++) {
        const filled = info.raw >= i;
        const ok = info.afford >= i;
        ctx.fillStyle = filled ? (ok ? LV_COLORS[i] : '#555b75') : 'rgba(255,255,255,0.2)';
        ctx.beginPath();
        ctx.arc((i - 2) * 18, 34, 6, 0, TAU);
        ctx.fill();
      }
      const label = info.level > 0 ? `Lv${info.level} ${LV_NAMES[info.level]}` : 'エネルギー不足';
      outlined(ctx, label, 0, -44, 17, info.level > 0 ? lvColor : '#aab2d6');
    } else if (st.locked) {
      outlined(ctx, 'LOCK', 0, -40, 15, '#ff6688');
    }
    ctx.restore();
  }

  _drawProjectiles(ctx, game, t) {
    for (const p of game.projs.values()) {
      if (p.done || p.k === 'l') continue;
      const q = projPos(p, t);
      if (p.k === 'b') {
        ctx.strokeStyle = 'rgba(54,226,255,0.6)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(q.x, q.y + 16);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.lineTo(q.x, q.y + 12);
        ctx.stroke();
      } else if (p.k === 'c' || p.k === 'r') {
        const col = p.k === 'c' ? 'rgba(54,226,255,0.35)' : 'rgba(255,176,46,0.4)';
        ctx.fillStyle = col;
        ctx.fillRect(q.x - p.r * 0.6, q.y, p.r * 1.2, 36);
        ctx.beginPath();
        ctx.arc(q.x, q.y, p.r * 1.8, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(q.x, q.y, p.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = p.k === 'c' ? COLORS.ground : COLORS.bomb;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (p.k === 'm') {
        const y = Math.min(q.y, GY - p.r);
        ctx.fillStyle = '#2a2433';
        ctx.beginPath();
        ctx.arc(q.x, y, p.r, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = COLORS.bomb;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = Math.sin(t * 30 + p.t0 * 7) > 0 ? '#ff4433' : '#ffe14d';
        ctx.beginPath();
        ctx.arc(q.x, y - p.r - 2, 2.6, 0, TAU);
        ctx.fill();
      }
    }
  }

  _drawFrame(ctx, game, t) {
    const f = this.L.field;
    const od = game.overdrive(t);
    ctx.lineWidth = 2;
    ctx.strokeStyle = od ? `rgba(255,60,130,${0.6 + 0.4 * Math.sin(t * 8)})` : 'rgba(140,150,220,0.35)';
    roundRect(ctx, f.x - 1, f.y - 1, f.w + 2, f.h + 2, 6);
    ctx.stroke();
    // low HP warning for our own side
    if (game.phase === 'fight') {
      const me = game.role === 'sky' ? game.ufoState(t) : game.tankState(t);
      if (me.hp > 0 && me.hp / me.maxHp < 0.25) {
        ctx.lineWidth = 6;
        ctx.strokeStyle = `rgba(255,40,80,${0.35 + 0.35 * Math.sin(t * 9)})`;
        ctx.strokeRect(3, 3, this.W - 6, this.H - 6);
      }
    }
  }

  _drawFlash(ctx, game) {
    if (!game.fx || game.fx.flash < 0.01) return;
    const g = ctx.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.25, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.75);
    g.addColorStop(0, `rgba(${game.fx.flashColor},${game.fx.flash * 0.25})`);
    g.addColorStop(1, `rgba(${game.fx.flashColor},${game.fx.flash})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.W, this.H);
  }

  // ---------------------------------------------------------------------------------- HUD
  _drawHud(ctx, game, t) {
    const L = this.L;
    if (L.portrait) {
      this._skyPanel(ctx, game, t, L.top.x, L.top.y, L.top.w, true);
      this._groundPanel(ctx, game, t, L.bottom.x, L.bottom.y, L.bottom.w, true);
      this._hint(ctx, game, t);
    } else {
      this._timerBlock(ctx, game, t, L.topBar.x + L.topBar.w / 2, L.topBar.y + L.topBar.h / 2, L.u);
      this._skyPanel(ctx, game, t, L.left.x, L.left.y, L.left.w, false);
      this._groundPanel(ctx, game, t, L.right.x, L.right.y, L.right.w, false);
    }
  }

  _badge(ctx, x, y, label, color, size) {
    ctx.font = `800 ${size}px ${FONT}`;
    const w = ctx.measureText(label).width + size;
    roundRect(ctx, x, y - size * 0.7, w, size * 1.4, size * 0.7);
    ctx.fillStyle = color;
    ctx.fill();
    text(ctx, label, x + w / 2, y + 0.5, size, '#0b0f1e', 'center', 900);
    return w;
  }

  _pips(ctx, x, y, wins, need, color, r, align) {
    for (let i = 0; i < need; i++) {
      const cx = align === 'right' ? x - i * (r * 2.6) : x + i * (r * 2.6);
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, TAU);
      if (i < wins) {
        ctx.fillStyle = color;
        ctx.fill();
      } else {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  _timerBlock(ctx, game, t, cx, cy, u) {
    const left = game.timeLeft(t);
    const urgent = game.phase === 'fight' && left <= 10;
    const col = urgent ? (Math.sin(t * 12) > 0 ? '#ff3d6e' : '#ffffff') : COLORS.text;
    text(ctx, fmtTime(left), cx, cy + u * 0.15, u * 1.9, col, 'center', 900);
    text(ctx, `ROUND ${Math.max(1, game.round)}`, cx, cy - u * 1.25, u * 0.72, COLORS.dim, 'center', 800);
    if (game.overdrive(t)) text(ctx, 'OVERDRIVE', cx, cy + u * 1.45, u * 0.72, '#ff5c9a', 'center', 900);
    const need = game.winsNeeded();
    this._pips(ctx, cx - u * 3.6, cy, game.scores.sky, need, COLORS.sky, u * 0.42, 'right');
    this._pips(ctx, cx + u * 3.6, cy, game.scores.ground, need, COLORS.ground, u * 0.42, 'left');
  }

  _sideTitle(ctx, game, side, x, y, size) {
    const isMe = game.role === side;
    const color = side === 'sky' ? COLORS.sky : COLORS.ground;
    const name = side === 'sky' ? 'SKY 空' : 'GROUND 地上';
    text(ctx, name, x, y, size, color, 'left', 900);
    ctx.font = `900 ${size}px ${FONT}`;
    let w = ctx.measureText(name).width + size * 0.45;
    const device = this.practice && !isMe ? 'CPU' : this.label[side];
    text(ctx, device, x + w, y + size * 0.08, size * 0.62, COLORS.dim, 'left', 700);
    ctx.font = `700 ${size * 0.62}px ${FONT}`;
    w += ctx.measureText(device).width + size * 0.45;
    if (!this.demo) this._badge(ctx, x + w, y, isMe ? 'YOU' : '相手', isMe ? color : '#5b6287', size * 0.55);
  }

  _cardChip(ctx, game, side, x, y, size, maxW) {
    const id = game.picks && game.picks[side];
    const card = id ? cardById(side, id) : null;
    if (!card || (game.phase !== 'fight' && game.phase !== 'reveal' && game.phase !== 'roundEnd')) return;
    const str = `CARD ${card.name}`;
    const s = fitText(ctx, str, maxW, size, 800);
    text(ctx, str, x, y, s, side === 'sky' ? COLORS.skyLight : COLORS.groundLight, 'left', 800);
  }

  _skyPanel(ctx, game, t, x, y, w, compact) {
    const st = game.ufoState(t);
    const u = this.L.u;
    const ghost = this.ghost.sky / st.maxHp;
    if (compact) {
      // row 1: title + timer block on the right
      const titleSize = u * 1.05;
      this._sideTitle(ctx, game, 'sky', x, y + titleSize * 0.7, titleSize);
      const left = game.timeLeft(t);
      const urgent = game.phase === 'fight' && left <= 10;
      text(ctx, fmtTime(left), x + w, y + titleSize * 0.7, u * 1.5, urgent && Math.sin(t * 12) > 0 ? '#ff3d6e' : COLORS.text, 'right', 900);
      ctx.font = `900 ${u * 1.5}px ${FONT}`;
      const tw = ctx.measureText(fmtTime(left)).width;
      const need = game.winsNeeded();
      const pr = u * 0.3;
      const step = pr * 2.6;
      const py = y + titleSize * 0.7;
      const gx = x + w - tw - u * 0.7 - pr - (need - 1) * step; // first (leftmost) ground pip
      const sepX = gx - pr - u * 0.4;
      this._pips(ctx, gx, py, game.scores.ground, need, COLORS.ground, pr, 'left');
      ctx.fillStyle = COLORS.dim;
      ctx.fillRect(sepX - 1, py - pr * 1.2, 2, pr * 2.4);
      this._pips(ctx, sepX - u * 0.4 - pr, py, game.scores.sky, need, COLORS.sky, pr, 'right');
      // row 2: HP
      const barY = y + titleSize * 1.55;
      const hpH = Math.max(10, u * 0.85);
      bar(ctx, x, barY, w - u * 3.2, hpH, Math.max(0, st.hp) / st.maxHp, COLORS.sky, ghost);
      text(ctx, `${Math.ceil(Math.max(0, st.hp))}`, x + w, barY + hpH / 2, u * 0.95, COLORS.text, 'right', 900);
      // row 3: energy
      const eY = barY + hpH + u * 0.45;
      this._energyBar(ctx, x, eY, w - u * 3.2, Math.max(6, u * 0.55), st.energy, u * 0.7);
      if (game.overdrive(t)) text(ctx, 'OVERDRIVE', x + w, eY + u * 0.3, u * 0.65, '#ff5c9a', 'right', 900);
      return;
    }
    const size = u * 1.25;
    let yy = y + size * 0.6;
    this._sideTitle(ctx, game, 'sky', x, yy, size);
    yy += size * 1.2;
    text(ctx, 'HP', x, yy + u * 0.5, u * 0.8, COLORS.dim, 'left', 800);
    bar(ctx, x + u * 2.2, yy, w - u * 5.6, u, Math.max(0, st.hp) / st.maxHp, COLORS.sky, ghost);
    text(ctx, `${Math.ceil(Math.max(0, st.hp))}`, x + w, yy + u * 0.5, u * 1.1, COLORS.text, 'right', 900);
    yy += u * 1.9;
    text(ctx, 'EN', x, yy + u * 0.35, u * 0.8, COLORS.dim, 'left', 800);
    this._energyBar(ctx, x + u * 2.2, yy, w - u * 5.6, u * 0.7, st.energy, u * 0.75);
    text(ctx, `${Math.floor(st.energy)}`, x + w, yy + u * 0.35, u * 0.95, COLORS.energy, 'right', 800);
    yy += u * 2.6;
    let status = '移動中';
    if (st.dead) status = '撃墜';
    else if (st.locked) status = 'レーザー発射中（停止）';
    else if (st.charge) status = st.charge.level > 0 ? `チャージ Lv${st.charge.level}` : 'チャージ（エネルギー不足）';
    text(ctx, `状態: ${status}`, x, yy, u * 0.9, st.charge && st.charge.level ? LV_COLORS[st.charge.level] : COLORS.text, 'left', 700);
    yy += u * 1.5;
    this._cardChip(ctx, game, 'sky', x, yy, u * 0.9, w);
    yy += u * 2;
    if (game.role === 'sky') this._controlsSky(ctx, x, yy, u, w);
    else if (game.guestRtt != null && !this.practice) text(ctx, `通信 ${game.guestRtt} ms`, x, y + this.L.field.h - u, u * 0.75, COLORS.dim, 'left', 600);
  }

  _energyBar(ctx, x, y, w, h, energy, labelSize) {
    bar(ctx, x, y, w, h, energy / SKY.energyMax, COLORS.energy);
    for (let lv = 1; lv <= 3; lv++) {
      const tx = x + (w * SKY.cost[lv]) / SKY.energyMax;
      ctx.fillStyle = energy >= SKY.cost[lv] ? '#0b0f1e' : 'rgba(255,255,255,0.6)';
      ctx.fillRect(tx - 1, y - 2, 2, h + 4);
      if (labelSize > 0) text(ctx, `Lv${lv}`, tx, y + h + labelSize * 0.75, labelSize * 0.8, energy >= SKY.cost[lv] ? LV_COLORS[lv] : COLORS.dim, 'center', 800);
    }
  }

  _groundPanel(ctx, game, t, x, y, w, compact) {
    const st = game.tankState(t);
    const u = this.L.u;
    const ghost = this.ghost.ground / st.maxHp;
    if (compact) {
      const titleSize = u * 1.05;
      this._sideTitle(ctx, game, 'ground', x, y + titleSize * 0.6, titleSize);
      const barY = y + titleSize * 1.35;
      const hpH = Math.max(10, u * 0.85);
      bar(ctx, x, barY, w - u * 3.2, hpH, Math.max(0, st.hp) / st.maxHp, COLORS.ground, ghost);
      text(ctx, `${Math.ceil(Math.max(0, st.hp))}`, x + w, barY + hpH / 2, u * 0.95, COLORS.text, 'right', 900);
      const hY = barY + hpH + u * 0.5;
      const half = (w - u * 3.2) * 0.55;
      bar(ctx, x, hY, half, Math.max(6, u * 0.5), st.heat / 100, st.overheat ? '#ff4a3a' : COLORS.heat);
      text(ctx, st.overheat ? 'OVERHEAT' : '熱', x + half + u * 0.4, hY + u * 0.25, u * 0.7, st.overheat ? '#ff7a2e' : COLORS.dim, 'left', 800);
      const shieldTxt = st.shieldReadyIn > 0 ? `盾 ${st.shieldReadyIn.toFixed(1)}s` : '盾 OK';
      text(ctx, shieldTxt, x + w, hY + u * 0.25, u * 0.7, st.shieldReadyIn > 0 ? COLORS.dim : COLORS.groundLight, 'right', 800);
      return;
    }
    const size = u * 1.25;
    let yy = y + size * 0.6;
    this._sideTitle(ctx, game, 'ground', x, yy, size);
    yy += size * 1.2;
    text(ctx, 'HP', x, yy + u * 0.5, u * 0.8, COLORS.dim, 'left', 800);
    bar(ctx, x + u * 2.2, yy, w - u * 5.6, u, Math.max(0, st.hp) / st.maxHp, COLORS.ground, ghost);
    text(ctx, `${Math.ceil(Math.max(0, st.hp))}`, x + w, yy + u * 0.5, u * 1.1, COLORS.text, 'right', 900);
    yy += u * 1.9;
    text(ctx, '熱', x, yy + u * 0.35, u * 0.8, COLORS.dim, 'left', 800);
    bar(ctx, x + u * 2.2, yy, w - u * 5.6, u * 0.7, st.heat / 100, st.overheat ? '#ff4a3a' : COLORS.heat);
    if (st.overheat) text(ctx, 'OVERHEAT', x + w, yy + u * 0.35, u * 0.8, '#ff7a2e', 'right', 900);
    yy += u * 1.7;
    const ready = st.shieldReadyIn <= 0;
    text(ctx, 'シールド', x, yy + u * 0.4, u * 0.8, COLORS.dim, 'left', 800);
    bar(ctx, x + u * 4.2, yy, w - u * 7.6, u * 0.6, ready ? 1 : 1 - st.shieldReadyIn / st.shieldCd, ready ? COLORS.groundLight : '#4b6a80');
    text(ctx, ready ? 'READY' : `${st.shieldReadyIn.toFixed(1)}s`, x + w, yy + u * 0.3, u * 0.8, ready ? COLORS.groundLight : COLORS.dim, 'right', 800);
    yy += u * 1.9;
    let status = '待機';
    if (st.dead) status = '撃破';
    else if (st.shield) status = st.perfect ? 'シールド（ジャスト!）' : 'シールド展開';
    else if (st.charge >= 1) status = 'チャージ完了 — 離して発射';
    else if (st.charge >= 0) status = 'チャージ中';
    else if (st.buff) status = '連射アップ中';
    text(ctx, `状態: ${status}`, x, yy, u * 0.9, COLORS.text, 'left', 700);
    yy += u * 1.5;
    this._cardChip(ctx, game, 'ground', x, yy, u * 0.9, w);
    yy += u * 2;
    if (game.role === 'ground') this._controlsGround(ctx, x, yy, u, w);
  }

  _controlsGround(ctx, x, y, u, w) {
    const rows = [
      ['← →', '移動'],
      ['↑', 'ジャンプ'],
      ['Space', '射撃（長押しでチャージ砲）'],
      ['↓', 'シールド（直前で受けると反射）'],
      ['Esc', '長押しで試合をやめてロビーへ'],
    ];
    text(ctx, '操作', x, y, u * 0.8, COLORS.dim, 'left', 800);
    let yy = y + u * 1.4;
    for (const [k, d] of rows) {
      ctx.font = `800 ${u * 0.8}px ${FONT}`;
      const kw = Math.max(u * 2.6, ctx.measureText(k).width + u);
      roundRect(ctx, x, yy - u * 0.65, kw, u * 1.3, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fill();
      text(ctx, k, x + kw / 2, yy, u * 0.8, COLORS.text, 'center', 800);
      const s = fitText(ctx, d, w - kw - u * 0.6, u * 0.85, 600);
      text(ctx, d, x + kw + u * 0.6, yy, s, COLORS.text, 'left', 600);
      yy += u * 1.65;
    }
  }

  _controlsSky(ctx, x, y, u, w) {
    text(ctx, '操作', x, y, u * 0.8, COLORS.dim, 'left', 800);
    const lines = ['タップ: 方向転換', '長押し→離す: 攻撃', 'Lv1 ボム / Lv2 拡散 / Lv3 レーザー'];
    let yy = y + u * 1.4;
    for (const l of lines) {
      const s = fitText(ctx, l, w, u * 0.85, 600);
      text(ctx, l, x, yy, s, COLORS.text, 'left', 600);
      yy += u * 1.4;
    }
  }

  // Bottom line on portrait screens
  _hint(ctx, game, t) {
    const b = this.L.bottom;
    const u = this.L.u;
    const y = b.y + b.h - u * 0.9;
    let str;
    if (game.role === 'sky') {
      str = 'タップ = 方向転換　／　長押し→離す = 攻撃';
    } else {
      str = '←→ 移動  ↑ ジャンプ  Space 射撃  ↓ シールド';
    }
    const s = fitText(ctx, str, b.w, u * 0.95, 800);
    roundRect(ctx, b.x, y - u * 0.95, b.w, u * 1.9, u * 0.95);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    text(ctx, str, b.x + b.w / 2, y, s, COLORS.text, 'center', 800);
  }

  // ---------------------------------------------------------------------------------- banners over the field
  _drawFieldBanners(ctx, game, t) {
    const f = this.L.field;
    const cx = f.x + f.w / 2;
    const cy = f.y + f.h * 0.45;
    const big = f.w * 0.2;
    if (game.phase === 'reveal') {
      const toFight = game.fightAt - t;
      if (toFight > ROUND.countdown) this._revealCards(ctx, game, t);
      else {
        const n = Math.ceil(toFight);
        const k = n - toFight;
        const scale = 1.4 - Math.min(0.4, k * 1.2);
        ctx.globalAlpha = 1 - Math.max(0, k - 0.7) / 0.3;
        outlined(ctx, String(n), cx, cy, big * scale, '#ffffff');
        ctx.globalAlpha = 1;
        text(ctx, game.role === 'sky' ? 'あなたは 空（UFO）' : 'あなたは 地上（戦車）', cx, cy + big * 0.85, f.w * 0.045, game.role === 'sky' ? COLORS.sky : COLORS.ground, 'center', 900);
      }
    } else if (game.phase === 'fight') {
      const since = t - game.fightAt;
      if (since < 0.8) {
        ctx.globalAlpha = clamp((0.8 - since) / 0.3, 0, 1);
        outlined(ctx, 'FIGHT!', cx, cy, big * 0.9, '#ffe14d');
        ctx.globalAlpha = 1;
      }
      const sinceOd = t - game.odAt;
      if (sinceOd >= 0 && sinceOd < 2) {
        ctx.globalAlpha = clamp((2 - sinceOd) / 0.5, 0, 1);
        outlined(ctx, 'OVERDRIVE', cx, cy, f.w * 0.11, '#ff5c9a');
        text(ctx, '速度・回復・ダメージ UP', cx, cy + f.w * 0.09, f.w * 0.04, '#ffffff', 'center', 800);
        ctx.globalAlpha = 1;
      }
      const left = game.endAt - t;
      if (left <= 5 && left > 0) {
        ctx.globalAlpha = 0.55;
        outlined(ctx, String(Math.ceil(left)), cx, f.y + f.h * 0.3, f.w * 0.16, '#ff3d6e');
        ctx.globalAlpha = 1;
      }
    } else if (game.phase === 'roundEnd' && game.roundResult) {
      this._roundEndBanner(ctx, game, t);
    }
  }

  _revealCards(ctx, game, t) {
    const f = this.L.field;
    const cx = f.x + f.w / 2;
    ctx.fillStyle = 'rgba(5,7,15,0.6)';
    ctx.fillRect(f.x, f.y, f.w, f.h);
    text(ctx, `ROUND ${game.round}`, cx, f.y + f.h * 0.3, f.w * 0.06, COLORS.dim, 'center', 900);
    const cw = f.w * 0.4;
    const ch = cw * 1.25;
    const y = f.y + f.h * 0.35;
    this._card(ctx, 'sky', game.picks.sky, cx - cw - f.w * 0.04, y, cw, ch, { selected: true, tiny: true });
    this._card(ctx, 'ground', game.picks.ground, cx + f.w * 0.04, y, cw, ch, { selected: true, tiny: true });
    outlined(ctx, 'VS', cx, y + ch / 2, f.w * 0.07, '#ffffff');
  }

  _roundEndBanner(ctx, game, t) {
    const f = this.L.field;
    const r = game.roundResult;
    const cx = f.x + f.w / 2;
    const cy = f.y + f.h * 0.45;
    ctx.fillStyle = 'rgba(5,7,15,0.72)';
    ctx.fillRect(f.x, cy - f.h * 0.14, f.w, f.h * 0.3);
    const col = r.winner === 'sky' ? COLORS.sky : r.winner === 'ground' ? COLORS.ground : '#ffffff';
    const title = r.winner === 'draw' ? 'DRAW' : `${r.winner === 'sky' ? 'SKY' : 'GROUND'} WIN`;
    outlined(ctx, title, cx, cy - f.h * 0.04, f.w * 0.12, col);
    let sub = r.reason === 'ko' ? 'KO' : `TIME UP（HP 空 ${Math.round(r.s * 100)}% / 地上 ${Math.round(r.g * 100)}%）`;
    if (r.winner === game.role) sub += '　あなたの勝ち！';
    else if (r.winner !== 'draw') sub += '　あなたの負け';
    const s = fitText(ctx, sub, f.w * 0.92, f.w * 0.045, 800);
    text(ctx, sub, cx, cy + f.h * 0.06, s, '#ffffff', 'center', 800);
  }

  // ---------------------------------------------------------------------------------- full-screen overlays
  _drawOverlay(ctx, game, t) {
    if (game.phase === 'pick') this._pickScreen(ctx, game, t);
    else if (game.phase === 'matchEnd') this._matchEnd(ctx, game, t);
    if (game.quitHold > 0) {
      const u = this.L.u;
      const w = u * 16;
      const x = this.W / 2 - w / 2;
      const y = this.H / 2;
      roundRect(ctx, x - u, y - u * 1.4, w + u * 2, u * 3, u * 0.6);
      ctx.fillStyle = 'rgba(5,7,15,0.9)';
      ctx.fill();
      text(ctx, 'Esc を押し続けるとロビーに戻ります', this.W / 2, y - u * 0.4, u * 0.9, '#ffffff', 'center', 800);
      bar(ctx, x, y + u * 0.6, w, u * 0.45, Math.min(1, game.quitHold / ROUND.quitHold), '#ff5c9a');
    }
    const lost = game.phase !== 'lobby' && (!game.connected || (game.isHost && game.paused));
    if (lost) {
      ctx.fillStyle = 'rgba(5,7,15,0.82)';
      ctx.fillRect(0, 0, this.W, this.H);
      const u = this.L.u;
      text(ctx, '接続が切れました', this.W / 2, this.H / 2 - u * 2, u * 1.8, '#ffffff', 'center', 900);
      const dots = '.'.repeat(1 + (Math.floor(t * 2) % 3));
      text(ctx, `再接続を待っています${dots}`, this.W / 2, this.H / 2 + u * 0.5, u * 1.1, COLORS.dim, 'center', 700);
      text(ctx, game.isHost ? 'iPhone側でページを開き直すと再接続します（Esc でロビーへ）' : 'Mac側の画面が開いているか確認してください', this.W / 2, this.H / 2 + u * 2.4, u * 0.85, COLORS.dim, 'center', 600);
    }
  }

  _pickScreen(ctx, game, t) {
    const W = this.W;
    const H = this.H;
    const u = this.L.u;
    const side = game.role;
    const other = side === 'sky' ? 'ground' : 'sky';
    ctx.fillStyle = 'rgba(5,7,15,0.86)';
    ctx.fillRect(0, 0, W, H);
    const portrait = this.L.portrait;
    const top = (this.safe.top || 0) + u * 2.2;
    text(ctx, `ROUND ${game.round}　カードを 1 枚選ぶ`, W / 2, top, u * 1.5, '#ffffff', 'center', 900);
    const need = game.winsNeeded();
    const sub = game.redo ? '通信が途切れたため、このラウンドをやり直します' : `空 ${game.scores.sky} - ${game.scores.ground} 地上　（${need} 本先取）`;
    const subSize = fitText(ctx, sub, W - u * 2, u * 0.95, 700);
    text(ctx, sub, W / 2, top + u * 1.8, subSize, game.redo ? '#ffe14d' : COLORS.dim, 'center', 700);

    const left = game.pickTimeLeft(t);
    const tbW = Math.min(W * 0.6, 420);
    bar(ctx, W / 2 - tbW / 2, top + u * 3, tbW, u * 0.45, left / ROUND.pickTime, left < 4 ? '#ff3d6e' : '#ffffff');
    text(ctx, `残り ${Math.ceil(left)} 秒`, W / 2, top + u * 4.3, u * 0.85, left < 4 ? '#ff7a9a' : COLORS.dim, 'center', 700);

    const cards = CARDS[side];
    const avail = game.available(side);
    const cols = portrait ? 2 : 4;
    const rows = Math.ceil(cards.length / cols);
    const gap = u * 0.8;
    const areaTop = top + u * 5.6;
    const areaH = H - areaTop - u * 7.5 - (this.safe.bottom || 0);
    let cw = Math.min(portrait ? (W - gap * 3) / 2 : (W - gap * 5) / 4, 230);
    let ch = cw * 1.28;
    if (ch * rows + gap * (rows - 1) > areaH) {
      ch = (areaH - gap * (rows - 1)) / rows;
      cw = ch / 1.28;
    }
    const totalW = cols * cw + (cols - 1) * gap;
    const x0 = W / 2 - totalW / 2;
    const y0 = areaTop + Math.max(0, (areaH - (rows * ch + (rows - 1) * gap)) / 2);
    let holdK = 0;
    if (side === 'sky' && game.pressing && !game.pressConsumed && !game.myPickConfirmed) holdK = clamp((t - game.pressAt) / PICK_HOLD, 0, 1);
    cards.forEach((card, i) => {
      const cx = x0 + (i % cols) * (cw + gap);
      const cy = y0 + Math.floor(i / cols) * (ch + gap);
      const used = !avail.includes(card.id);
      const selected = game.pickCursor === card.id;
      this._card(ctx, side, card.id, cx, cy, cw, ch, {
        used,
        selected,
        confirmed: selected && game.myPickConfirmed,
        hold: selected ? holdK : 0,
        t,
      });
    });

    // footer: instructions + opponent status
    const fy = H - (this.safe.bottom || 0) - u * 5.4;
    let instr;
    if (game.myPickConfirmed) instr = '決定しました。相手を待っています…';
    else if (side === 'sky') instr = 'タップ: 次のカード　／　長押し: 決定';
    else instr = '← → で選択　／　Space か Enter で決定';
    text(ctx, instr, W / 2, fy, u * 1.15, game.myPickConfirmed ? COLORS.groundLight : '#ffffff', 'center', 800);
    const oppTxt = game.oppPicked ? '相手: 決定済み ✓' : '相手: 選択中…';
    text(ctx, oppTxt, W / 2, fy + u * 1.7, u * 0.9, game.oppPicked ? '#7dff8a' : COLORS.dim, 'center', 700);
    const oppUsed = game.used[other].slice(game.used[other].length - (game.used[other].length % 4));
    const names = oppUsed.map((id) => (cardById(other, id) || {}).name).filter(Boolean);
    const usedTxt = `相手の使用済みカード: ${names.length ? names.join('・') : 'なし'}`;
    const s = fitText(ctx, usedTxt, W - u * 2, u * 0.8, 600);
    text(ctx, usedTxt, W / 2, fy + u * 3.2, s, COLORS.dim, 'center', 600);
  }

  _card(ctx, side, id, x, y, w, h, o = {}) {
    const card = cardById(side, id);
    if (!card) return;
    const color = side === 'sky' ? COLORS.sky : COLORS.ground;
    const light = side === 'sky' ? COLORS.skyLight : COLORS.groundLight;
    ctx.save();
    if (o.selected && !o.tiny) {
      ctx.translate(x + w / 2, y + h / 2);
      ctx.scale(1.04, 1.04);
      ctx.translate(-(x + w / 2), -(y + h / 2));
    }
    ctx.globalAlpha = o.used ? 0.32 : 1;
    roundRect(ctx, x, y, w, h, w * 0.08);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, side === 'sky' ? '#3a1640' : '#0f3346');
    g.addColorStop(1, '#0b0f1e');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = o.selected ? 4 : 1.5;
    ctx.strokeStyle = o.selected ? (o.confirmed ? '#7dff8a' : light) : 'rgba(255,255,255,0.2)';
    ctx.stroke();
    if (o.hold > 0) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h * 0.4, w * 0.3, -Math.PI / 2, -Math.PI / 2 + TAU * o.hold);
      ctx.stroke();
    }
    const pad = w * 0.08;
    text(ctx, card.en, x + w / 2, y + h * 0.09, w * 0.075, color, 'center', 900);
    const ns = fitText(ctx, card.name, w - pad * 2, w * 0.13, 900);
    text(ctx, card.name, x + w / 2, y + h * 0.2, ns, '#ffffff', 'center', 900);
    drawCardIcon(ctx, card.id, x + w / 2, y + h * 0.43, w * 0.2, color, light);
    let ly = y + h * 0.66;
    for (const line of card.lines) {
      const ls = fitText(ctx, line, w - pad * 2, w * 0.072, 700);
      text(ctx, line, x + w / 2, ly, ls, COLORS.text, 'center', 700);
      ly += h * 0.09;
    }
    if (o.used) text(ctx, '使用済み', x + w / 2, y + h * 0.9, w * 0.09, '#ffffff', 'center', 900);
    if (o.confirmed) {
      ctx.globalAlpha = 1;
      text(ctx, '決定 ✓', x + w / 2, y + h * 0.92, w * 0.09, '#7dff8a', 'center', 900);
    }
    ctx.restore();
  }

  _matchEnd(ctx, game, t) {
    const W = this.W;
    const H = this.H;
    const u = this.L.u;
    const m = game.matchResult;
    if (!m) return;
    ctx.fillStyle = 'rgba(5,7,15,0.9)';
    ctx.fillRect(0, 0, W, H);
    const win = m.winner;
    const col = win === 'sky' ? COLORS.sky : COLORS.ground;
    const contentH = u * 23;
    const top = Math.max((this.safe.top || 0) + u * 1.5, (H - contentH) / 2);
    text(ctx, 'WINNER', W / 2, top, u * 1.2, COLORS.dim, 'center', 900);
    const name = win === 'sky' ? `SKY 空（${this.practice && game.role !== 'sky' ? 'CPU' : this.label.sky}）` : `GROUND 地上（${this.practice && game.role !== 'ground' ? 'CPU' : this.label.ground}）`;
    const ns = fitText(ctx, name, W * 0.9, u * 2.6, 900);
    outlined(ctx, name, W / 2, top + u * 2.6, ns, col);
    const mine = win === game.role;
    if (!this.demo) outlined(ctx, mine ? 'YOU WIN!' : 'YOU LOSE', W / 2, top + u * 5.4, u * 2.2, mine ? '#ffe14d' : '#9aa3c8');
    text(ctx, `空 ${m.scores.sky} - ${m.scores.ground} 地上`, W / 2, top + u * 7.6, u * 1.3, '#ffffff', 'center', 900);

    // stats
    const st = m.stats;
    const rows = [
      ['攻撃回数', st.sky.shots, st.ground.shots],
      ['命中', st.sky.hits, st.ground.hits],
      ['命中率', pct(st.sky.hits, st.sky.shots), pct(st.ground.hits, st.ground.shots)],
      ['与えたダメージ', Math.round(st.sky.dmg), Math.round(st.ground.dmg)],
      ['補給物資', st.sky.crates, st.ground.crates],
    ];
    const tw = Math.min(W * 0.9, 460);
    const tx = W / 2 - tw / 2;
    let ty = top + u * 10;
    text(ctx, '空', tx + tw * 0.58, ty, u, COLORS.sky, 'center', 900);
    text(ctx, '地上', tx + tw * 0.86, ty, u, COLORS.ground, 'center', 900);
    ty += u * 1.6;
    for (const [label, a, b] of rows) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(tx, ty - u * 0.7, tw, u * 1.4);
      text(ctx, label, tx + u * 0.6, ty, u * 0.9, COLORS.dim, 'left', 700);
      text(ctx, String(a), tx + tw * 0.58, ty, u, '#ffffff', 'center', 800);
      text(ctx, String(b), tx + tw * 0.86, ty, u, '#ffffff', 'center', 800);
      ty += u * 1.6;
    }
    ty += u;
    if (this.demo) {
      text(ctx, 'まもなく次の試合が始まります　／　Esc: メニューへ', W / 2, ty + u * 1.8, u * 1.1, '#ffffff', 'center', 800);
    } else if (game.role === 'ground') {
      if (game.rematchRequested) text(ctx, '相手が再戦を希望しています！', W / 2, ty, u * 1.05, '#7dff8a', 'center', 900);
      text(ctx, 'Enter: もう一度　／　Esc: ' + (this.practice ? 'メニューへ' : 'ロビーへ'), W / 2, ty + u * 1.8, u * 1.1, '#ffffff', 'center', 800);
    } else {
      let holdK = 0;
      if (game.pressing && !game.pressConsumed && !game.rematchSent) holdK = clamp((t - game.pressAt) / REMATCH_HOLD, 0, 1);
      const msg = game.rematchSent ? '再戦をリクエストしました。相手を待っています…' : '長押しで再戦をリクエスト';
      text(ctx, msg, W / 2, ty, u * 1.05, game.rematchSent ? '#7dff8a' : '#ffffff', 'center', 800);
      if (holdK > 0) bar(ctx, W / 2 - u * 6, ty + u * 1.2, u * 12, u * 0.5, holdK, '#ffffff');
    }
  }
}

function pct(a, b) {
  return b > 0 ? `${Math.round((a / b) * 100)}%` : '-';
}

function mixColor(a, b, k) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift) => Math.round(((pa >> shift) & 255) * (1 - k) + ((pb >> shift) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function drawCardIcon(ctx, id, x, y, s, color, light) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = Math.max(2, s * 0.12);
  ctx.strokeStyle = light;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (id) {
    case 'heavy':
      ctx.beginPath();
      ctx.arc(0, s * 0.15, s * 0.7, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(s * 0.3, -s * 0.45);
      ctx.quadraticCurveTo(s * 0.6, -s * 0.9, s * 0.9, -s * 0.7);
      ctx.stroke();
      break;
    case 'boost':
      for (const dx of [-0.45, 0.2]) {
        ctx.beginPath();
        ctx.moveTo((dx - 0.25) * s, -s * 0.6);
        ctx.lineTo((dx + 0.3) * s, 0);
        ctx.lineTo((dx - 0.25) * s, s * 0.6);
        ctx.stroke();
      }
      break;
    case 'capa':
      roundRect(ctx, -s * 0.45, -s * 0.75, s * 0.9, s * 1.5, s * 0.12);
      ctx.stroke();
      ctx.fillRect(-s * 0.18, -s * 0.92, s * 0.36, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(s * 0.1, -s * 0.5);
      ctx.lineTo(-s * 0.2, s * 0.05);
      ctx.lineTo(s * 0.12, s * 0.05);
      ctx.lineTo(-s * 0.1, s * 0.55);
      ctx.stroke();
      break;
    case 'armor':
    case 'reflect':
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.8);
      ctx.lineTo(s * 0.65, -s * 0.5);
      ctx.quadraticCurveTo(s * 0.6, s * 0.45, 0, s * 0.85);
      ctx.quadraticCurveTo(-s * 0.6, s * 0.45, -s * 0.65, -s * 0.5);
      ctx.closePath();
      if (id === 'armor') ctx.fill();
      ctx.stroke();
      if (id === 'reflect') {
        ctx.beginPath();
        ctx.moveTo(-s * 0.9, s * 0.9);
        ctx.lineTo(-s * 0.1, -s * 0.05);
        ctx.lineTo(s * 0.9, s * 0.6);
        ctx.stroke();
      }
      break;
    case 'rapid':
      for (const dx of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(dx * s, s * 0.7);
        ctx.lineTo(dx * s, -s * 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(dx * s, -s * 0.65, s * 0.12, 0, TAU);
        ctx.fill();
      }
      break;
    case 'jump':
      ctx.beginPath();
      ctx.moveTo(0, s * 0.8);
      ctx.lineTo(0, -s * 0.7);
      ctx.moveTo(-s * 0.45, -s * 0.25);
      ctx.lineTo(0, -s * 0.75);
      ctx.lineTo(s * 0.45, -s * 0.25);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.6, s * 0.85);
      ctx.lineTo(s * 0.6, s * 0.85);
      ctx.stroke();
      break;
    case 'rail':
      ctx.fillRect(-s * 0.14, -s * 0.9, s * 0.28, s * 1.8);
      for (const dy of [-0.45, 0, 0.45]) {
        ctx.beginPath();
        ctx.ellipse(0, dy * s, s * 0.45, s * 0.14, 0, 0, TAU);
        ctx.stroke();
      }
      break;
    default:
      break;
  }
  ctx.restore();
}
