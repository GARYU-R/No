// Simple CPU opponents for practice / demo mode. They drive the games through the same inputs
// a human would use (press / release for the UFO, a key-state object for the tank).

import { SKY, TANK, FIELD, BOMB } from '../config.js';
import { clamp } from '../util.js';
import { segPos, bounce, laserPhase, projPos } from './world.js';

const FALL_T = 1.05; // rough time for a bomb to reach the ground

export class SkyBot {
  constructor() {
    this.pressing = false;
    this.pressStart = 0;
    this.targetLevel = 0;
    this.isTap = false;
    this.nextThink = 0;
    this.nextFlip = 0;
    this.pickAt = null;
  }

  _press(g, t, level) {
    this.pressing = true;
    this.pressStart = t;
    this.targetLevel = level;
    this.isTap = level === 0;
    g.onPress();
  }

  _release(g) {
    if (!this.pressing) return;
    this.pressing = false;
    g.onRelease();
  }

  update(t, g) {
    if (g.phase === 'lobby') {
      if (g.connected && g.synced && !g.ready) g.setReady(true);
      return;
    }
    if (g.phase === 'pick') {
      this._release(g);
      if (!g.myPickConfirmed) {
        if (this.pickAt === null) this.pickAt = t + 0.8 + Math.random() * 1.6;
        if (t >= this.pickAt) {
          const av = g.available('sky');
          g.confirmPick(av[Math.floor(Math.random() * av.length)]);
          this.pickAt = null;
        }
      }
      return;
    }
    if (g.phase === 'matchEnd') {
      this._release(g);
      return;
    }
    if (g.phase !== 'fight' || t < g.fightAt || g.ufo.hp <= 0) {
      this._release(g);
      return;
    }
    const u = g.ufo;
    if (this.pressing) {
      const held = t - this.pressStart;
      if (this.isTap) {
        if (held >= 0.05) this._release(g);
      } else if (u.holdLevel(t) >= this.targetLevel || held > 2.4) {
        this._release(g);
      }
      return;
    }
    if (t < this.nextThink) return;
    this.nextThink = t + 0.09 + Math.random() * 0.09;
    const pos = u.pos(t);

    if (this._danger(g, t, u, pos)) {
      this._press(g, t, 0);
      return;
    }

    const tank = g.tank.estimate(t);
    const ts = g.tankState(t);
    const e = u.energy;
    let want = 0;
    const r = Math.random();
    if (e >= SKY.cost[3] && (ts.overheat || ts.shieldReadyIn > 1) && r < 0.5) want = 3;
    else if (e >= SKY.cost[2] && r < 0.4) want = 2;
    else if (e >= SKY.cost[1] + 5) want = 1;
    if (want) {
      const hold = want === 3 ? SKY.lv3 * u.mods.charge : want === 2 ? SKY.lv2 * u.mods.charge : SKY.tapMax + 0.05;
      const moveDist = SKY.speed * u.mods.speed * SKY.tapMax + SKY.chargeSpeed * Math.max(0, hold - SKY.tapMax);
      const relX = bounce(pos.x, pos.dir, moveDist, SKY.minX, SKY.maxX);
      const predTank = clamp(tank.x + (g.tank.s.vx || 0) * 0.4, TANK.minX, TANK.maxX);
      let hitX = relX.x;
      let tol = 40;
      if (want < 3) {
        hitX = relX.x + relX.dir * SKY.speed * u.mods.speed * BOMB.inherit * FALL_T;
        tol = want === 2 ? 120 : 55;
      }
      if (Math.abs(hitX - predTank) < tol) {
        this._press(g, t, want);
        return;
      }
    }

    // keep moving towards the tank side with some randomness
    if (t > this.nextFlip) {
      this.nextFlip = t + 0.8 + Math.random() * 2.2;
      const towards = Math.sign(tank.x - pos.x) || 1;
      if (towards !== pos.dir && Math.random() < 0.7) this._press(g, t, 0);
      else if (Math.random() < 0.2) this._press(g, t, 0);
    }
  }

  _danger(g, t, u, pos) {
    for (const p of g.projs.values()) {
      if (p.o !== 'g' || p.done) continue;
      const q = projPos(p, t);
      if (q.y < SKY.y - 20) continue;
      const tt = (q.y - SKY.y) / -p.vy;
      if (tt < 0 || tt > 0.5) continue;
      const fut = segPos(u.seg, t + tt, u.odAt);
      const reach = SKY.halfW + p.r + 6;
      if (Math.abs(fut.x - q.x) < reach) {
        const rev = bounce(pos.x, -pos.dir, u.normalSpeed() * tt, SKY.minX, SKY.maxX);
        if (Math.abs(rev.x - q.x) >= reach && Math.random() < 0.85) return true;
      }
    }
    return false;
  }
}

export class GroundBot {
  constructor() {
    this.moveDir = 0;
    this.wantFire = false;
    this.prevFire = false;
    this.jumpReq = false;
    this.shieldReq = false;
    this.nextThink = 0;
    this.pickAt = null;
    this.aimErr = 0;
    this.nextErr = 0;
  }

  poll(t, g) {
    const out = {
      left: false, right: false, jump: false, fireDown: false, fireUp: false, fireHeld: false,
      shield: false, confirm: false, back: false, leftEdge: false, rightEdge: false,
    };
    if (g.phase === 'pick') {
      if (!g.myPickConfirmed) {
        if (this.pickAt === null) this.pickAt = t + 1 + Math.random() * 1.6;
        if (t >= this.pickAt) {
          const av = g.available('ground');
          g.pickCursor = av[Math.floor(Math.random() * av.length)];
          out.confirm = true;
          this.pickAt = null;
        }
      }
      return out;
    }
    if (g.phase !== 'fight' || t < g.fightAt) {
      this.prevFire = false;
      return out;
    }
    if (t >= this.nextThink) {
      this.nextThink = t + 0.05 + Math.random() * 0.07;
      this._think(t, g);
    }
    out.left = this.moveDir < 0;
    out.right = this.moveDir > 0;
    const fire = this.wantFire;
    out.fireDown = fire && !this.prevFire;
    out.fireUp = !fire && this.prevFire;
    out.fireHeld = fire;
    this.prevFire = fire;
    if (this.jumpReq) {
      out.jump = true;
      this.jumpReq = false;
    }
    if (this.shieldReq) {
      out.shield = true;
      this.shieldReq = false;
    }
    return out;
  }

  _think(t, g) {
    const tank = g.tank;
    let threat = null;
    for (const p of g.projs.values()) {
      if (p.o !== 's' || p.done) continue;
      if (p.k === 'm') {
        const tti = p.impact.t - t;
        const reach = p.bl + TANK.halfW + 12;
        if (tti > 0 && tti < 0.95 && Math.abs(p.impact.x - tank.x) < reach && (!threat || tti < threat.tti)) {
          threat = { x: p.impact.x, reach, tti };
        }
      } else if (p.k === 'l') {
        const ph = laserPhase(p, t);
        const reach = p.w / 2 + TANK.halfW + 8;
        if ((ph === 'warn' || ph === 'beam') && Math.abs(p.x - tank.x) < reach) {
          const tti = Math.max(0, p.t0 + p.wa - t);
          if (!threat || tti < threat.tti) threat = { x: p.x, reach, tti };
        }
      }
    }
    if (threat) {
      let dir = tank.x < threat.x ? -1 : 1;
      if ((dir < 0 && tank.x < TANK.minX + 50) || (dir > 0 && tank.x > TANK.maxX - 50)) dir = -dir;
      this.moveDir = dir;
      const need = (threat.reach - Math.abs(tank.x - threat.x)) / TANK.speed;
      if (need > threat.tti && threat.tti < 0.22 && t >= tank.shieldReady && Math.random() < 0.8) this.shieldReq = true;
      this.wantFire = !this.prevFire && !tank.overheat && tank.heat < 70;
      return;
    }
    if (t > this.nextErr) {
      this.nextErr = t + 0.6 + Math.random();
      this.aimErr = (Math.random() * 2 - 1) * 45;
    }
    let target;
    const crate = g.liveCrates(t).find(({ pos }) => pos.y > FIELD.GROUND_Y - 260);
    if (crate && Math.random() < 0.9) {
      target = crate.pos.x;
    } else {
      const travel = (tank.y - TANK.muzzle - SKY.y) / TANK.bulletSpeed;
      target = g.ufo.pos(t + travel).x + this.aimErr;
    }
    const dx = target - tank.x;
    this.moveDir = Math.abs(dx) > 14 ? Math.sign(dx) : 0;
    const aligned = Math.abs(dx) < 34;
    this.wantFire = aligned && !tank.overheat && tank.heat < 82 ? !this.prevFire : false;
    if (Math.random() < 0.008 && tank.onGround) this.jumpReq = true;
  }
}
