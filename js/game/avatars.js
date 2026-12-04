// The two player avatars.
//   Tank / Ufo          – authoritative simulation on the owning device
//   TankView / UfoView  – estimate of the opponent's avatar from network snapshots

import { FIELD, SKY, TANK, BOMB, CLUSTER, LASER, OD, CRATE } from '../config.js';
import { clamp } from '../util.js';
import { segPos } from './world.js';
import { skyMods, groundMods } from './cards.js';

const GY = FIELD.GROUND_Y;
const r1 = (v) => Math.round(v * 10) / 10;

// =============================================================================================
// Tank (Mac)
export class Tank {
  constructor() {
    this.seq = 0;
    this.reset(groundMods(null), TANK.hp);
  }

  reset(mods, maxHp) {
    this.mods = mods;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.x = FIELD.W / 2;
    this.y = GY;
    this.vx = 0;
    this.vy = 0;
    this.onGround = true;
    this.jumps = 0;
    this.facing = 1;
    this.heat = 0;
    this.overheat = false;
    this.lastShot = -99;
    this.lastHeat = -99;
    this.shieldStart = -99;
    this.shieldUntil = -99;
    this.shieldReady = 0;
    this.fireHeldAt = null;
    this.buffUntil = -99;
  }

  shieldActive(t) {
    return t >= this.shieldStart && t <= this.shieldUntil;
  }

  perfect(t) {
    return this.shieldActive(t) && t - this.shieldStart <= TANK.shieldPerfect * this.mods.perfect;
  }

  // Cannon charge progress 0..1, or -1 while not charging.
  charge(t) {
    if (this.fireHeldAt === null || this.overheat) return -1;
    const held = t - this.fireHeldAt - TANK.chargeDelay;
    if (held < 0) return -1;
    return Math.min(1, held / (TANK.cannonCharge * this.mods.cannonCharge));
  }

  buffed(t) {
    return t < this.buffUntil;
  }

  // input: { left, right, jump, fireDown, fireUp, fireHeld, shield }
  // Returns the projectile specs fired this frame.
  update(dt, t, input, odAt, active) {
    const out = [];
    const od = t >= odAt;
    if (active) {
      if (input.shield && t >= this.shieldReady) {
        this.shieldStart = t;
        this.shieldUntil = t + TANK.shieldDur;
        this.shieldReady = t + TANK.shieldCd * this.mods.shieldCd;
      }
      if (input.fireDown) {
        this.fireHeldAt = t;
        const interval = TANK.fireInterval * this.mods.fire * (this.buffed(t) ? CRATE.buffMul : 1);
        if (!this.overheat && t - this.lastShot >= interval - 1e-6) out.push(this._shot(t, od, false));
      }
      if (input.fireUp) {
        if (this.charge(t) >= 1) out.push(this._shot(t, od, true));
        this.fireHeldAt = null;
      } else if (!input.fireHeld && !input.fireDown) {
        this.fireHeldAt = null;
      }
    } else {
      this.fireHeldAt = null;
    }

    // heat
    const cool = od ? OD.cool : 1;
    if (this.overheat) {
      this.heat -= TANK.overheatCool * cool * dt;
      if (this.heat <= 0) {
        this.heat = 0;
        this.overheat = false;
      }
    } else if (t - this.lastHeat > TANK.heatCoolDelay) {
      this.heat = Math.max(0, this.heat - TANK.heatCool * cool * dt);
    }

    // movement
    const dir = active ? (input.right ? 1 : 0) - (input.left ? 1 : 0) : 0;
    const slow = this.charge(t) >= 0 ? TANK.chargeMove : 1;
    const target = dir * TANK.speed * this.mods.speed * slow;
    const dv = TANK.accel * dt;
    if (this.vx < target) this.vx = Math.min(target, this.vx + dv);
    else if (this.vx > target) this.vx = Math.max(target, this.vx - dv);
    this.x += this.vx * dt;
    if (this.x < TANK.minX) {
      this.x = TANK.minX;
      this.vx = 0;
    } else if (this.x > TANK.maxX) {
      this.x = TANK.maxX;
      this.vx = 0;
    }
    if (dir) this.facing = dir;

    if (active && input.jump) {
      if (this.onGround) {
        this.vy = -TANK.jumpV;
        this.onGround = false;
        this.jumps = 1;
      } else if (this.mods.doubleJump && this.jumps < 2) {
        this.vy = -TANK.jumpV * 0.9;
        this.jumps = 2;
      }
    }
    if (!this.onGround) {
      this.vy += TANK.gravity * dt;
      this.y += this.vy * dt;
      if (this.y >= GY) {
        this.y = GY;
        this.vy = 0;
        this.onGround = true;
        this.jumps = 0;
      }
    }
    return out;
  }

  _shot(t, od, cannon) {
    this.lastShot = t;
    const heatMul = this.mods.heat * (this.buffed(t) ? CRATE.buffMul : 1);
    this.heat += (cannon ? TANK.cannonHeat : TANK.bulletHeat) * heatMul;
    this.lastHeat = t;
    if (this.heat >= TANK.heatMax) {
      this.heat = TANK.heatMax;
      this.overheat = true;
      this.fireHeldAt = null; // overheating cancels the charge; press again
    }
    const dmgMul = od ? OD.dmg : 1;
    return {
      id: 'g' + ++this.seq,
      o: 'g',
      k: cannon ? 'c' : 'b',
      t0: t,
      x: r1(this.x),
      y: r1(this.y - TANK.muzzle),
      vx: 0,
      vy: -(cannon ? TANK.cannonSpeed : TANK.bulletSpeed),
      g: 0,
      r: cannon ? r1(TANK.cannonR * this.mods.cannonR) : TANK.bulletR,
      d: r1((cannon ? TANK.cannonDmg * this.mods.cannonDmg : TANK.bulletDmg) * dmgMul),
    };
  }

  snapshot(t) {
    return {
      t,
      x: r1(this.x),
      y: r1(this.y),
      vx: r1(this.vx),
      vy: r1(this.vy),
      hp: r1(this.hp),
      h: Math.round(this.heat),
      oh: this.overheat ? 1 : 0,
      ss: this.shieldStart,
      su: this.shieldUntil,
      sr: this.shieldReady,
      ch: Math.round(this.charge(t) * 100) / 100,
      bu: this.buffUntil,
      f: this.facing,
    };
  }
}

// What the iPhone knows about the tank: the latest snapshot, extrapolated to "now".
export class TankView {
  constructor() {
    this.reset(groundMods(null), TANK.hp);
  }

  reset(mods, maxHp) {
    this.mods = mods;
    this.maxHp = maxHp;
    this.s = { t: 0, x: FIELD.W / 2, y: GY, vx: 0, vy: 0, hp: maxHp, h: 0, oh: 0, ss: -99, su: -99, sr: 0, ch: -1, bu: -99, f: 1 };
    this.hp = maxHp;
    this.dispX = FIELD.W / 2;
    this.dispY = GY;
  }

  apply(s) {
    if (s.t < this.s.t) return;
    this.s = s;
    this.hp = s.hp; // the Mac is authoritative for the tank's HP
  }

  estimate(t) {
    const s = this.s;
    const dt = clamp(t - s.t, 0, 0.25);
    const x = clamp(s.x + s.vx * dt, TANK.minX, TANK.maxX);
    let y = s.y;
    if (s.y < GY || s.vy < 0) {
      y = s.y + s.vy * dt + 0.5 * TANK.gravity * dt * dt;
      if (y > GY) y = GY;
    }
    return { x, y };
  }

  updateDisplay(t, dt) {
    const e = this.estimate(t);
    const k = 1 - Math.exp(-dt * 25);
    if (Math.abs(e.x - this.dispX) > 140) this.dispX = e.x;
    else this.dispX += (e.x - this.dispX) * k;
    this.dispY = e.y;
  }

  shieldActive(t) {
    return t >= this.s.ss && t <= this.s.su;
  }
}

// =============================================================================================
// UFO (iPhone)
export class Ufo {
  constructor() {
    this.seq = 0;
    this.reset(0, skyMods(null), SKY.hp, 1, Infinity);
  }

  reset(t0, mods, maxHp, dir, odAt) {
    this.mods = mods;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.odAt = odAt;
    this.energy = SKY.energyStart;
    this.seg = { t0, x0: FIELD.W / 2, dir, sp: this.normalSpeed(), lu: 0, bu: 0, bs: 0 };
    this.segVer = 0;
    this.pressAt = null;
    this.charging = false;
    this.ignoreRelease = false;
    this.lockUntil = 0;
  }

  normalSpeed() {
    return SKY.speed * this.mods.speed;
  }

  pos(t) {
    return segPos(this.seg, t, this.odAt);
  }

  setSeg(seg) {
    this.seg = seg;
    this.segVer++;
  }

  locked(t) {
    return t < this.lockUntil;
  }

  // Raw charge level from the hold time (0 while it is still a tap).
  holdLevel(t) {
    if (this.pressAt === null) return 0;
    const h = t - this.pressAt;
    if (h < SKY.tapMax) return 0;
    if (h >= SKY.lv3 * this.mods.charge) return 3;
    if (h >= SKY.lv2 * this.mods.charge) return 2;
    return 1;
  }

  affordable() {
    const e = this.energy;
    if (e >= SKY.cost[3]) return 3;
    if (e >= SKY.cost[2]) return 2;
    if (e >= SKY.cost[1]) return 1;
    return 0;
  }

  // For the HUD: current level, raw level and progress towards the next level.
  chargeInfo(t) {
    if (this.pressAt === null || !this.charging) return null;
    return chargeInfoFrom(t - this.pressAt, this.mods.charge, this.affordable());
  }

  press(t) {
    if (this.pressAt !== null) return;
    if (this.locked(t)) {
      this.ignoreRelease = true;
      return;
    }
    this.pressAt = t;
    this.ignoreRelease = false;
  }

  // Returns { action, level, projs } or null.
  release(t) {
    if (this.ignoreRelease) {
      this.ignoreRelease = false;
      this.pressAt = null;
      this.charging = false;
      return null;
    }
    if (this.pressAt === null) return null;
    const held = t - this.pressAt;
    const lv = this.holdLevel(t);
    this.pressAt = null;
    if (held < SKY.tapMax && !this.charging) return this._reverse(t);
    return this._fire(t, Math.max(1, lv));
  }

  update(t, dt) {
    const regen = SKY.energyRegen * this.mods.regen * (t >= this.odAt ? OD.regen : 1);
    this.energy = Math.min(SKY.energyMax, this.energy + regen * dt);
    if (this.pressAt !== null && !this.charging && t - this.pressAt >= SKY.tapMax) {
      this.charging = true;
      const p = this.pos(t);
      this.setSeg({ t0: t, x0: r1(p.x), dir: p.dir, sp: SKY.chargeSpeed, lu: 0, bu: 0, bs: 0 });
    }
    if (this.pressAt !== null && t - this.pressAt >= SKY.maxHold) {
      const r = this._fire(t, this.holdLevel(t));
      this.pressAt = null;
      this.ignoreRelease = true;
      return r;
    }
    return null;
  }

  _reverse(t) {
    const p = this.pos(t);
    const sp = this.normalSpeed();
    const boost = this.mods.boost;
    this.setSeg({
      t0: t,
      x0: r1(p.x),
      dir: -p.dir,
      sp,
      lu: 0,
      bu: boost ? t + SKY.boostTime : 0,
      bs: boost ? sp * SKY.boostMul : 0,
    });
    return { action: 'reverse', level: 0, projs: [] };
  }

  _fire(t, rawLevel) {
    this.charging = false;
    const p = this.pos(t);
    const level = Math.min(rawLevel, this.affordable());
    const sp = this.normalSpeed();
    const x = r1(p.x);
    if (level <= 0) {
      this.setSeg({ t0: t, x0: x, dir: p.dir, sp, lu: 0, bu: 0, bs: 0 });
      return { action: 'fizzle', level: 0, projs: [] };
    }
    this.energy -= SKY.cost[level];
    const od = t >= this.odAt ? OD.dmg : 1;
    const id = 's' + ++this.seq;
    const baseVx = p.dir * SKY.speed * this.mods.speed * BOMB.inherit;
    const y = SKY.y + SKY.halfH + 4;
    const projs = [];
    if (level === 1) {
      projs.push({
        id, o: 's', k: 'm', t0: t, x, y, vx: r1(baseVx), vy: BOMB.vy, g: BOMB.g, r: BOMB.r,
        bl: r1(BOMB.blast * this.mods.blast), d: r1(BOMB.dmg * this.mods.bombDmg * od),
      });
      this.setSeg({ t0: t, x0: x, dir: p.dir, sp, lu: 0, bu: 0, bs: 0 });
    } else if (level === 2) {
      ['a', 'b', 'c'].forEach((suffix, i) => {
        projs.push({
          id: id + suffix, o: 's', k: 'm', t0: t, x, y, vx: r1(baseVx + (i - 1) * CLUSTER.spread), vy: BOMB.vy, g: BOMB.g,
          r: CLUSTER.r, bl: r1(CLUSTER.blast * this.mods.blast), d: r1(CLUSTER.dmg * this.mods.bombDmg * od),
        });
      });
      this.setSeg({ t0: t, x0: x, dir: p.dir, sp, lu: 0, bu: 0, bs: 0 });
    } else {
      this.lockUntil = t + LASER.warn + LASER.dur;
      projs.push({ id, o: 's', k: 'l', t0: t, x, y: SKY.y, vx: 0, vy: 0, w: LASER.width, wa: LASER.warn, du: LASER.dur, d: r1(LASER.dmg * od) });
      this.setSeg({ t0: t, x0: x, dir: p.dir, sp, lu: this.lockUntil, bu: 0, bs: 0 });
    }
    return { action: 'fire', level, projs };
  }
}

export function chargeInfoFrom(held, chargeMul, afford) {
  const l2 = SKY.lv2 * chargeMul;
  const l3 = SKY.lv3 * chargeMul;
  let raw;
  let progress;
  if (held >= l3) {
    raw = 3;
    progress = 1;
  } else if (held >= l2) {
    raw = 2;
    progress = (held - l2) / (l3 - l2);
  } else {
    raw = 1;
    progress = clamp((held - SKY.tapMax) / (l2 - SKY.tapMax), 0, 1);
  }
  return { raw, level: Math.min(raw, afford), afford, progress, held };
}

// What the Mac knows about the UFO: its current motion segment plus a few stats.
export class UfoView {
  constructor() {
    this.reset({ t0: 0, x0: FIELD.W / 2, dir: 1, sp: SKY.speed, lu: 0, bu: 0, bs: 0 }, skyMods(null), SKY.hp, Infinity);
  }

  reset(seg, mods, maxHp, odAt) {
    this.seg = seg;
    this.mods = mods;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.odAt = odAt;
    this.energy = SKY.energyStart;
    this.energyT = seg.t0;
    this.chargeAt = null;
    this.lockUntil = 0;
    this.dispX = seg.x0;
    this.dir = seg.dir;
  }

  apply(m) {
    if (m.seg) this.seg = m.seg;
    if (typeof m.hp === 'number') this.hp = m.hp;
    if (typeof m.en === 'number') {
      this.energy = m.en;
      this.energyT = m.et;
    }
    this.chargeAt = m.ca ?? null;
    if (typeof m.lk === 'number') this.lockUntil = m.lk;
  }

  pos(t) {
    return segPos(this.seg, t, this.odAt);
  }

  energyAt(t) {
    const regen = SKY.energyRegen * this.mods.regen * (t >= this.odAt ? OD.regen : 1);
    return Math.min(SKY.energyMax, this.energy + regen * Math.max(0, t - this.energyT));
  }

  chargeInfo(t) {
    if (this.chargeAt === null) return null;
    const e = this.energyAt(t);
    const afford = e >= SKY.cost[3] ? 3 : e >= SKY.cost[2] ? 2 : e >= SKY.cost[1] ? 1 : 0;
    return chargeInfoFrom(t - this.chargeAt, this.mods.charge, afford);
  }

  updateDisplay(t, dt) {
    const p = this.pos(t);
    const k = 1 - Math.exp(-dt * 22);
    if (Math.abs(p.x - this.dispX) > 150) this.dispX = p.x;
    else this.dispX += (p.x - this.dispX) * k;
    this.dir = p.dir;
  }
}
