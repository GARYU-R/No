// iPhone side: the UFO. Follows the match flow decided by the Mac and judges hits on the UFO.
// Input is only two things: press and release (tap = reverse, hold = charge attack).

import { VERSION, SKY, TANK, CRATE, NET, BOMB, CLUSTER, LASER, CODE_ALPHABET } from '../config.js';
import { randomCode } from '../util.js';
import { GameBase } from './base.js';
import { Ufo, TankView, chargeInfoFrom } from './avatars.js';
import { projPos, circleEllipse, bombImpact } from './world.js';

const r1 = (v) => Math.round(v * 10) / 10;
export const PICK_HOLD = 0.55; // hold this long to confirm a card
export const REMATCH_HOLD = 0.8;

export class SkyGame extends GameBase {
  constructor(opts) {
    super({ ...opts, role: 'sky' });
    this.ufo = new Ufo();
    this.tank = new TankView();
    this.bot = opts.bot || null;
    this.cid = opts.cid || randomCode(10, CODE_ALPHABET);
    this.ready = false;
    this.welcomed = false;
    this.pressing = false;
    this.pressAt = 0;
    this.pressConsumed = false;
    this.lastPing = 0;
    this.pingBurst = 0;
    this.rttSentAt = 0;
    this.lastUfoSend = 0;
    this.sentSegVer = -1;
    this.sentCharge = null;
    this.rematchSent = false;
    this.preparedRk = -1;
  }

  get synced() {
    return this.clock.synced;
  }

  setReady(on) {
    this.ready = on;
    this.send({ t: 'ready', on });
    this.emit('change');
  }

  // ------------------------------------------------------------------ network
  _onOpen() {
    this.clock.reset();
    this.pingBurst = 6;
    this.lastPing = 0;
    this.welcomed = false;
    this.send({ t: 'hello', v: VERSION, cid: this.cid, ready: this.ready });
  }

  _onClose() {
    this.welcomed = false;
    this.pressing = false;
    if (this.ufo) {
      this.ufo.pressAt = null;
      this.ufo.charging = false;
    }
  }

  _onMessage(m) {
    switch (m.t) {
      case 'welcome':
        this.settings = m.settings || this.settings;
        this.welcomed = true;
        this.emit('change');
        break;
      case 'settings':
        this.settings = m.s;
        this.emit('change');
        break;
      case 'pong': {
        const wasSynced = this.clock.synced;
        this.clock.addSample(m.a, m.h, performance.now());
        if (this.clock.synced && performance.now() - this.rttSentAt > 2000) {
          this.rttSentAt = performance.now();
          this.send({ t: 'rtt', ms: Math.round(this.clock.rtt) });
        }
        if (!wasSynced && this.clock.synced) this.emit('change');
        break;
      }
      case 'phase':
        this._applyPhase(m);
        break;
      case 'pst':
        if (m.rk === this.rk) {
          this.oppPicked = !!m.g;
          this.emit('change');
        }
        break;
      case 'tank':
        if (m.rk === this.rk) this.tank.apply(m.s);
        break;
      case 'fire':
        if (m.rk === this.rk && this.phase === 'fight') {
          for (const spec of m.ps || []) this.addProj(spec);
        }
        break;
      case 'boom':
        if (m.rk === this.rk) this._onBoom(m);
        break;
      case 'crate':
        if (m.rk === this.rk) this._onCrate(m);
        break;
      default:
        break;
    }
  }

  _applyPhase(m) {
    if (m.settings) this.settings = m.settings;
    this.scores = m.scores || this.scores;
    this.used = m.used || this.used;
    this.round = m.round;
    const newRound = m.rk !== this.rk;
    this.rk = m.rk;
    switch (m.p) {
      case 'lobby':
        this.setPhase('lobby');
        break;
      case 'pick':
        if (newRound || this.phase !== 'pick') {
          this.picks = { sky: null, ground: null };
          this.myPickConfirmed = false;
          this.projs.clear();
          if (this.fx) this.fx.clear();
          this.pressConsumed = true; // a finger already down does not count as a pick gesture
        }
        this.pickDeadline = m.deadline;
        this.redo = !!m.redo;
        this.oppPicked = !!(m.pst && m.pst.g);
        this.ensureCursor('sky');
        this.setPhase('pick');
        break;
      case 'reveal':
        this.picks = m.picks;
        this.fightAt = m.fightAt;
        this.endAt = m.endAt;
        this.odAt = m.odAt;
        this.seed = m.seed;
        if (this.preparedRk !== m.rk) {
          this.preparedRk = m.rk;
          this.prepareRound();
        }
        this.setPhase(this.now >= this.fightAt ? 'fight' : 'reveal');
        break;
      case 'roundEnd':
        this.roundResult = m.result;
        this.nextAt = m.nextAt;
        if (m.picks) this.picks = m.picks;
        this.setPhase('roundEnd');
        break;
      case 'matchEnd':
        this.matchResult = m.match;
        this.rematchSent = false;
        this.setPhase('matchEnd');
        break;
      default:
        break;
    }
    this.emit('change');
  }

  onPrepareRound() {
    this.ufo.reset(this.fightAt, this.mods.sky, this.maxHp.sky, this.startDir, this.odAt);
    this.tank.reset(this.mods.ground, this.maxHp.ground);
    this.sentSegVer = -1;
    this.sentCharge = null;
    this.lastUfoSend = 0;
  }

  // ------------------------------------------------------------------ input (touch / bot)
  onPress() {
    if (this.pressing) return;
    const t = this.now;
    this.pressing = true;
    this.pressAt = t;
    this.pressConsumed = false;
    if (this.phase === 'fight' && t >= this.fightAt && t < this.endAt && this.ufo.hp > 0) this.ufo.press(t);
    this.emit('press');
  }

  onRelease() {
    if (!this.pressing) return;
    const t = this.now;
    this.pressing = false;
    if (this.phase === 'fight') {
      const r = this.ufo.release(t);
      if (r) this._ufoAction(r, t);
    } else if (this.phase === 'pick') {
      if (!this.myPickConfirmed && !this.pressConsumed && t - this.pressAt < PICK_HOLD) this.moveCursor('sky', 1);
    }
    this.pressConsumed = true;
    this.emit('release');
  }

  confirmPick(card) {
    if (this.myPickConfirmed || this.phase !== 'pick') return;
    if (card) this.pickCursor = card;
    this.ensureCursor('sky');
    this.myPickConfirmed = true;
    this.picks.sky = this.pickCursor;
    this.send({ t: 'pick', rk: this.rk, card: this.pickCursor });
    this.emit('change');
  }

  // ------------------------------------------------------------------ frame update
  update(dt) {
    const t = this.now;
    const pn = performance.now();
    if (this.connected) {
      if (this.transport.kind !== 'loop' && pn - this.lastRecv > NET.timeout * 1000) this.transport.dropPeer();
      const every = this.pingBurst > 0 ? 150 : NET.pingEvery * 1000;
      if (pn - this.lastPing >= every) {
        this.lastPing = pn;
        if (this.pingBurst > 0) this.pingBurst--;
        this.send({ t: 'ping', a: pn });
      }
    }
    if (this.bot) this.bot.update(t, this);
    switch (this.phase) {
      case 'pick':
        if (!this.myPickConfirmed) {
          this.ensureCursor('sky');
          if (this.pressing && !this.pressConsumed && t - this.pressAt >= PICK_HOLD) {
            this.pressConsumed = true;
            this.confirmPick();
          } else if (t >= this.pickDeadline) {
            this.confirmPick();
          }
        }
        break;
      case 'reveal':
        if (t >= this.fightAt) this.setPhase('fight');
        break;
      case 'fight':
        this._updateFight(t, dt);
        break;
      case 'matchEnd':
        if (this.pressing && !this.pressConsumed && !this.rematchSent && t - this.pressAt >= REMATCH_HOLD) {
          this.pressConsumed = true;
          this.rematchSent = true;
          this.send({ t: 'rematch' });
          this.emit('change');
        }
        break;
      default:
        break;
    }
    this.tank.updateDisplay(t, dt);
    if (this.fx) this.fx.update(dt);
  }

  _updateFight(t, dt) {
    const active = t >= this.fightAt && t < this.endAt && this.ufo.hp > 0;
    if (active) {
      const r = this.ufo.update(t, dt);
      if (r) this._ufoAction(r, t);
    }
    this._resolveGroundProjectiles(t);
    this.cleanupProjs(t);
    const chargeAt = this.ufo.charging ? this.ufo.pressAt : null;
    if (this.ufo.segVer !== this.sentSegVer || chargeAt !== this.sentCharge || t - this.lastUfoSend >= NET.ufoBeat) {
      this._sendUfo(t);
    }
  }

  _sendUfo(t) {
    const u = this.ufo;
    const chargeAt = u.charging ? u.pressAt : null;
    this.sentSegVer = u.segVer;
    this.sentCharge = chargeAt;
    this.lastUfoSend = t;
    this.send({ t: 'ufo', rk: this.rk, seg: u.seg, hp: u.hp, en: r1(u.energy), et: t, ca: chargeAt, lk: u.lockUntil });
  }

  _ufoAction(r, t) {
    const fx = this.fx;
    if (r.action === 'fire') {
      for (const p of r.projs) this.addProj(p);
      this.send({ t: 'fire', rk: this.rk, ps: r.projs, lv: r.level });
      if (fx) {
        const x = r.projs[0].x;
        if (r.level === 3) fx.text(x, SKY.y + 70, 'LASER!', '#ff6688', 24, 0.7, 20);
        else fx.spark(x, SKY.y + 22, '#ffd27a', 8, 120);
      }
    } else if (r.action === 'fizzle') {
      if (fx) fx.text(this.ufo.pos(t).x, SKY.y + 60, 'エネルギー不足', '#aab2d6', 20, 0.9, 20);
    } else if (r.action === 'reverse') {
      if (fx) fx.ring(this.ufo.pos(t).x, SKY.y, 20, 46, 'rgba(255,166,239,0.8)', 0.22, 3);
    }
    this._sendUfo(t);
  }

  _resolveGroundProjectiles(t) {
    const step = 1 / 240;
    for (const p of this.projs.values()) {
      if (p.o !== 'g' || p.done) continue;
      if (this.ufo.hp <= 0) break;
      let s = Math.max(p.lastT, this.fightAt);
      let hit = null;
      while (s < t) {
        s = Math.min(s + step, t);
        const q = projPos(p, s);
        if (q.y > SKY.y + 80) continue; // still far below the UFO
        const u = this.ufo.pos(s);
        if (circleEllipse(q.x, q.y, p.r, u.x, SKY.y, SKY.halfW, SKY.halfH)) {
          hit = { q, s };
          break;
        }
        if (q.y < -40) break;
      }
      p.lastT = Math.max(p.lastT, t);
      if (hit) this._ufoHit(p, hit.q, hit.s);
      else if (projPos(p, t).y < -40) {
        p.done = true;
        p.doneAt = t;
      }
    }
  }

  _ufoHit(p, q, s) {
    p.done = true;
    p.doneAt = s;
    const u = this.ufo;
    const dmg = r1(p.d * u.mods.taken);
    u.hp = Math.max(0, r1(u.hp - dmg));
    this.send({ t: 'hit', rk: this.rk, id: p.id, dmg, hp: u.hp, x: r1(q.x), y: r1(q.y), at: s });
    const fx = this.fx;
    if (fx) {
      fx.hurt(dmg);
      fx.spark(q.x, q.y, '#ffffff', 10);
      fx.text(q.x, SKY.y + 46, `-${Math.round(dmg)}`, '#ff4466', 28);
      if (p.k !== 'b') fx.explosion(q.x, q.y, 34, '#36e2ff', 10);
    }
    if (u.hp <= 0) {
      const pos = u.pos(s);
      u.setSeg({ t0: s, x0: r1(pos.x), dir: pos.dir, sp: 0, lu: 0, bu: 0, bs: 0 });
      u.pressAt = null;
      u.charging = false;
      if (fx) fx.explosion(pos.x, SKY.y, 95, '#ff4fd8', 44);
      this._sendUfo(s);
    }
  }

  _onBoom(m) {
    const p = this.projs.get(m.id);
    const t = this.now;
    if (p && p.k === 'm') {
      p.done = true;
      p.doneAt = t;
    }
    this.tank.hp = m.hp;
    if (m.res === 'reflect' && m.rp) this.addProj(m.rp);
    const fx = this.fx;
    if (!fx) return;
    if (p && p.k === 'm' && m.res !== 'reflect') fx.explosion(m.x, m.y, m.how === 'block' ? 30 : p.bl, '#ffb02e');
    if (m.res === 'hit') {
      fx.text(m.x, m.y - 40, `-${Math.round(m.dmg)}`, '#ffe14d', 30);
      fx.spark(m.x, m.y - 10, '#a8f4ff', 12);
    } else if (m.res === 'block') {
      fx.text(m.x, m.y - 46, 'BLOCK', '#a8f4ff', 24);
    } else if (m.res === 'reflect') {
      fx.ring(m.x, m.y, 12, 60, '#36e2ff', 0.35, 5);
      fx.text(m.x, m.y - 46, 'REFLECT!', '#36e2ff', 28);
    }
  }

  _onCrate(m) {
    this.crateState.set(m.id, { by: m.by, at: m.at });
    const u = this.ufo;
    const fx = this.fx;
    if (m.by === 's') {
      if (u.hp > 0) {
        u.hp = Math.min(u.maxHp, r1(u.hp + CRATE.heal));
        u.energy = Math.min(SKY.energyMax, u.energy + CRATE.energy);
        this._sendUfo(this.now);
      }
      if (fx) {
        fx.explosion(m.x, m.y, 36, '#7dff8a', 14);
        fx.text(m.x, m.y - 40, `+${CRATE.heal} HP / +${CRATE.energy} EN`, '#7dff8a', 22, 1.3);
      }
    } else if (fx) {
      fx.ring(m.x, m.y, 10, 60, '#7dff8a', 0.4, 4);
      fx.text(m.x, m.y - 40, '戦車が補給した', '#a8f4ff', 20, 1.2);
    }
  }

  // ------------------------------------------------------------------ for the renderer
  tankState(t) {
    const v = this.tank;
    const s = v.s;
    const shield = v.shieldActive(t);
    return {
      x: v.dispX, y: v.dispY, vx: s.vx, hp: v.hp, maxHp: v.maxHp, heat: s.h, overheat: !!s.oh,
      shield, perfect: shield && t - s.ss <= TANK.shieldPerfect * v.mods.perfect,
      shieldReadyIn: Math.max(0, s.sr - t), shieldCd: TANK.shieldCd * v.mods.shieldCd,
      charge: s.ch, buff: t < s.bu, facing: s.f, dead: v.hp <= 0,
    };
  }

  ufoState(t) {
    const u = this.ufo;
    const p = u.pos(t);
    return {
      x: p.x, dir: p.dir, hp: u.hp, maxHp: u.maxHp, energy: u.energy,
      charge: u.chargeInfo(t), locked: u.locked(t), dead: u.hp <= 0,
    };
  }

  // While charging, show where the attack would land if released now (only on the iPhone).
  aimPreview(t) {
    const u = this.ufo;
    if (!u.charging || u.pressAt === null) return null;
    const info = chargeInfoFrom(t - u.pressAt, u.mods.charge, u.affordable());
    const p = u.pos(t);
    if (info.level === 3) return { level: 3, laserX: p.x };
    if (info.level === 0) return { level: 0 };
    const baseVx = p.dir * SKY.speed * u.mods.speed * BOMB.inherit;
    const offsets = info.level === 2 ? [-1, 0, 1] : [0];
    const xs = offsets.map((k) => {
      const spec = {
        k: 'm', t0: 0, x: p.x, y: SKY.y + SKY.halfH + 4, vx: baseVx + k * CLUSTER.spread,
        vy: BOMB.vy, g: BOMB.g, r: info.level === 2 ? CLUSTER.r : BOMB.r,
      };
      return bombImpact(spec).x;
    });
    const blast = (info.level === 2 ? CLUSTER.blast : BOMB.blast) * u.mods.blast;
    return { level: info.level, xs, blast, laserW: LASER.width };
  }
}
