// Visual effects. There is no sound in this game, so every event gets a clear visual cue here:
// explosions, sparks, floating texts, screen shake and screen flashes.

import { FONT } from '../config.js';

const MAX_PARTICLES = 500;

export class Fx {
  constructor() {
    this.clear();
  }

  clear() {
    this.parts = [];
    this.rings = [];
    this.texts = [];
    this.shakeAmp = 0;
    this.flash = 0;
    this.flashColor = '255,51,85';
    this.time = 0;
  }

  explosion(x, y, radius, color = '#ffb02e', n = 18) {
    this.rings.push({ x, y, r0: radius * 0.25, r1: radius, life: 0.42, max: 0.42, color, width: 6 });
    this.rings.push({ x, y, r0: radius * 0.1, r1: radius * 0.75, life: 0.3, max: 0.3, color: '#fff6d8', width: 0, fill: true });
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = radius * (1.5 + Math.random() * 3.5);
      this._part(x, y, Math.cos(a) * sp, Math.sin(a) * sp - radius * 2, 0.35 + Math.random() * 0.45, 2 + Math.random() * 3.5, color, 900);
    }
  }

  spark(x, y, color = '#ffffff', n = 10, speed = 260) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random());
      this._part(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.2 + Math.random() * 0.3, 1.5 + Math.random() * 2.5, color, 300);
    }
  }

  ring(x, y, r0, r1, color, life = 0.35, width = 4) {
    this.rings.push({ x, y, r0, r1, life, max: life, color, width });
  }

  text(x, y, str, color = '#ffffff', size = 26, life = 0.9, rise = 46) {
    this.texts.push({ x, y, str, color, size, life, max: life, rise });
    if (this.texts.length > 30) this.texts.shift();
  }

  // Our own avatar got hurt: red flash + shake proportional to the damage.
  hurt(dmg) {
    this.flash = Math.min(0.55, 0.18 + dmg / 40);
    this.flashColor = '255,40,80';
    this.shake(Math.min(16, 4 + dmg * 0.6));
  }

  pulse(rgb, alpha) {
    this.flash = Math.max(this.flash, alpha);
    this.flashColor = rgb;
  }

  shake(amp) {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }

  shakeOffset() {
    if (this.shakeAmp < 0.3) return { x: 0, y: 0 };
    return { x: (Math.random() * 2 - 1) * this.shakeAmp, y: (Math.random() * 2 - 1) * this.shakeAmp };
  }

  _part(x, y, vx, vy, life, size, color, g) {
    if (this.parts.length >= MAX_PARTICLES) this.parts.shift();
    this.parts.push({ x, y, vx, vy, life, max: life, size, color, g });
  }

  update(dt) {
    this.time += dt;
    for (const p of this.parts) {
      p.life -= dt;
      p.vx *= 1 - 1.5 * dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const r of this.rings) r.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const t of this.texts) t.life -= dt;
    this.texts = this.texts.filter((t) => t.life > 0);
    this.shakeAmp *= Math.exp(-dt * 9);
    this.flash *= Math.exp(-dt * 5);
  }

  // Draw in field coordinates.
  draw(ctx) {
    ctx.save();
    for (const r of this.rings) {
      const k = 1 - r.life / r.max;
      const rad = r.r0 + (r.r1 - r.r0) * easeOut(k);
      ctx.globalAlpha = Math.max(0, r.life / r.max);
      if (r.fill) {
        ctx.fillStyle = r.color;
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.width * (1 - k * 0.6);
        ctx.beginPath();
        ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    for (const p of this.parts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.4));
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = 1 - t.life / t.max;
      const pop = k < 0.12 ? 0.7 + (k / 0.12) * 0.45 : 1.15 - Math.min(0.15, (k - 0.12) * 0.6);
      ctx.globalAlpha = Math.min(1, (t.life / t.max) * 2.2);
      ctx.font = `900 ${Math.round(t.size * pop)}px ${FONT}`;
      const y = t.y - t.rise * easeOut(k);
      ctx.lineWidth = Math.max(3, t.size / 6);
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.strokeText(t.str, t.x, y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, y);
    }
    ctx.restore();
  }
}

function easeOut(k) {
  return 1 - (1 - k) * (1 - k);
}
