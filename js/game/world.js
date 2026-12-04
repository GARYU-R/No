// Deterministic simulation math shared by both devices.
// Every moving thing is a closed-form function of (spawn parameters, time), so each device can
// compute the same positions from a few messages, whatever the network delay.

import { FIELD, SKY, TANK, CRATE, OD } from '../config.js';
import { clamp, mulberry32 } from '../util.js';

const GY = FIELD.GROUND_Y;

// ---------------------------------------------------------------------------------------------
// Bouncing between two walls, as a triangle wave over the travelled distance.
export function bounce(x0, dir, dist, minX, maxX) {
  const L = maxX - minX;
  if (L <= 0) return { x: minX, dir };
  const p = x0 - minX + dir * dist;
  const m = ((p % (2 * L)) + 2 * L) % (2 * L);
  if (m <= L) return { x: minX + m, dir };
  return { x: minX + 2 * L - m, dir: -dir };
}

// ---------------------------------------------------------------------------------------------
// UFO motion segment:
//   { t0, x0, dir, sp, lu (locked until), bu (boost until), bs (boost speed) }
// The UFO stays at x0 until max(t0, lu), then moves at sp (bs until bu), bouncing off the walls.
// After odAt (OVERDRIVE) every speed is multiplied by OD.speed.
export function segDistance(seg, t, odAt = Infinity) {
  const start = Math.max(seg.t0, seg.lu || 0);
  if (t <= start) return 0;
  const cuts = [start, t];
  if (seg.bu && seg.bu > start && seg.bu < t) cuts.push(seg.bu);
  if (odAt > start && odAt < t) cuts.push(odAt);
  cuts.sort((a, b) => a - b);
  let s = 0;
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i];
    const b = cuts[i + 1];
    const mid = (a + b) / 2;
    const base = seg.bu && mid < seg.bu ? seg.bs : seg.sp;
    s += base * (mid >= odAt ? OD.speed : 1) * (b - a);
  }
  return s;
}

export function segPos(seg, t, odAt = Infinity) {
  return bounce(seg.x0, seg.dir, segDistance(seg, t, odAt), SKY.minX, SKY.maxX);
}

export function segSpeed(seg, t, odAt = Infinity) {
  if (t < (seg.lu || 0)) return 0;
  const base = seg.bu && t < seg.bu ? seg.bs : seg.sp;
  return base * (t >= odAt ? OD.speed : 1);
}

// ---------------------------------------------------------------------------------------------
// Projectiles. Specs are plain JSON so they can be sent as they are:
//   { id, o: 'g'|'s' (owner), k: kind, t0, x, y, vx, vy, g, r, d (damage), bl (blast), ... }
// kinds: 'b' bullet, 'c' cannon shot, 'r' reflected bomb (all fly up, owner 'g')
//        'm' bomb (falls, owner 's'), 'l' laser (owner 's': x, w width, wa warn, du duration)
export function projPos(p, t) {
  const d = Math.max(0, t - p.t0);
  let x = p.x + p.vx * d;
  if (p.k === 'm' && p.vx !== 0) {
    x = bounce(p.x, Math.sign(p.vx), Math.abs(p.vx) * d, p.r, FIELD.W - p.r).x;
  }
  return { x, y: p.y + p.vy * d + 0.5 * (p.g || 0) * d * d };
}

// When and where a bomb reaches the ground.
export function bombImpact(p) {
  const h = GY - p.r - p.y;
  const a = 0.5 * p.g;
  const b = p.vy;
  let tau;
  if (a > 0) tau = (-b + Math.sqrt(b * b + 4 * a * h)) / (2 * a);
  else tau = b > 0 ? h / b : Infinity;
  const t = p.t0 + Math.max(0, tau);
  return { t, x: projPos(p, t).x };
}

export function laserPhase(p, t) {
  if (t < p.t0) return 'pre';
  if (t < p.t0 + p.wa) return 'warn';
  if (t < p.t0 + p.wa + p.du) return 'beam';
  return 'done';
}

// Upward projectiles leave the field once they pass the top.
export function upwardGone(p, t) {
  return projPos(p, t).y < -40;
}

// ---------------------------------------------------------------------------------------------
// Collision helpers
export function circleRect(cx, cy, r, x, y, w, h) {
  const nx = clamp(cx, x, x + w);
  const ny = clamp(cy, y, y + h);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}

export function circleEllipse(cx, cy, r, ex, ey, a, b) {
  const dx = (cx - ex) / (a + r);
  const dy = (cy - ey) / (b + r);
  return dx * dx + dy * dy <= 1;
}

export function tankRect(x, y) {
  return { x: x - TANK.halfW, y: y - TANK.h, w: TANK.halfW * 2, h: TANK.h };
}

export function tankCenter(x, y) {
  return { x, y: y - TANK.h / 2 };
}

export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

// ---------------------------------------------------------------------------------------------
// Supply crates: the schedule is derived from the round seed, so both devices agree on it.
export function crateSchedule(seed, roundTime) {
  const rnd = mulberry32(seed ^ 0x5bd1e995);
  const list = [];
  for (let at = CRATE.first, i = 0; at < roundTime - CRATE.endMargin; at += CRATE.every, i++) {
    list.push({ id: i, at, x: Math.round(70 + rnd() * (FIELD.W - 140)) });
  }
  return list;
}

const CRATE_START_Y = -30;
export const CRATE_LAND_Y = GY - CRATE.size / 2;

// Crate state at time t (centre position) or null before it spawns.
export function cratePos(c, fightAt, t) {
  const t0 = fightAt + c.at;
  if (t < t0) return null;
  const y = CRATE_START_Y + (t - t0) * CRATE.speed;
  if (y < CRATE_LAND_Y) return { x: c.x, y, landed: false, gone: false, left: Infinity };
  const landedAt = t0 + (CRATE_LAND_Y - CRATE_START_Y) / CRATE.speed;
  const expireAt = landedAt + CRATE.stay;
  return { x: c.x, y: CRATE_LAND_Y, landed: true, gone: t > expireAt, left: expireAt - t };
}

export function crateRect(pos) {
  const s = CRATE.size;
  return { x: pos.x - s / 2, y: pos.y - s / 2, w: s, h: s };
}
