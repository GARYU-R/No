// Mac side: the tank. The Mac is also the host and runs the match (phases, timers, scores).
// Hits are judged by the side that gets hit: the Mac decides whether bombs / lasers hit the tank,
// the iPhone decides whether bullets hit the UFO.

import { VERSION, FIELD, TANK, CRATE, ROUND, NET } from '../config.js';
import { randomSeed } from '../util.js';
import { GameBase, newStats } from './base.js';
import { Tank, UfoView } from './avatars.js';
import {
  projPos, laserPhase, circleRect, tankRect, tankCenter, rectsOverlap, crateRect, cratePos,
} from './world.js';

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

export const EMPTY_INPUT = Object.freeze({
  left: false, right: false, jump: false, fireDown: false, fireUp: false, fireHeld: false,
  shield: false, confirm: false, back: false, backHeld: false, leftEdge: false, rightEdge: false,
});

export class GroundGame extends GameBase {
  constructor(opts) {
    super({ ...opts, role: 'ground' });
    this.input = opts.input || null; // { poll(t, game) }
    this.autoStart = !!opts.autoStart; // practice: start as soon as the other side is ready
    this.tank = new Tank();
    this.ufo = new UfoView();
    this.guestReady = false;
    this.guestRtt = null;
    this.rematchRequested = false;
    this.paused = false;
    this.quitHold = 0;
    this.stats = newStats();
    this.ko = { ground: null, sky: null, decideAt: null };
    this.lastTankSend = 0;
  }

  // ------------------------------------------------------------------ lobby API (used by the UI)
  setSettings(s) {
    this.settings = { ...this.settings, ...s };
    this.send({ t: 'settings', s: this.settings });
    this.emit('change');
  }

  canStart() {
    return this.connected && this.guestReady && (this.phase === 'lobby' || this.phase === 'matchEnd');
  }

  startMatch() {
    if (!this.connected) return false;
    this.scores = { sky: 0, ground: 0 };
    this.used = { sky: [], ground: [] };
    this.round = 1;
    this.stats = newStats();
    this.rematchRequested = false;
    this.paused = false;
    this.pickCursor = null;
    this.matchResult = null;
    this._beginPick(this.now);
    return true;
  }

  backToLobby() {
    this.paused = false;
    this.projs.clear();
    this.setPhase('lobby');
    this._sendPhase();
  }

  // ------------------------------------------------------------------ network
  _onOpen() {
    this.guestReady = false;
  }

  _onClose() {
    this.guestReady = false;
    if (this.phase === 'pick' || this.phase === 'reveal' || this.phase === 'fight') this.paused = true;
  }

  _onMessage(m) {
    switch (m.t) {
      case 'hello':
        this.guestReady = !!m.ready;
        this.send({ t: 'welcome', v: VERSION, settings: this.settings });
        if (this.paused || this.phase === 'pick' || this.phase === 'reveal' || this.phase === 'fight') {
          // (re)connected in the middle of a round: play that round again
          this.paused = false;
          this._beginPick(this.now, true);
        } else {
          this._sendPhase();
        }
        this._maybeAutoStart();
        this.emit('change');
        break;
      case 'ping':
        this.send({ t: 'pong', a: m.a, h: performance.now() });
        break;
      case 'ready':
        this.guestReady = !!m.on;
        this._maybeAutoStart();
        this.emit('change');
        break;
      case 'rtt':
        this.guestRtt = m.ms;
        this.emit('change');
        break;
      case 'pick':
        if (this.phase === 'pick' && m.rk === this.rk) this._setPick('sky', m.card, this.now);
        break;
      case 'ufo':
        if (m.rk === this.rk) this.ufo.apply(m);
        break;
      case 'fire':
        if (m.rk === this.rk && this.phase === 'fight') this._remoteFire(m);
        break;
      case 'hit':
        if (m.rk === this.rk && (this.phase === 'fight' || this.phase === 'roundEnd')) this._ufoHit(m);
        break;
      case 'rematch':
        this.rematchRequested = true;
        if (this.autoStart && this.phase === 'matchEnd') this.startMatch();
        this.emit('change');
        break;
      default:
        break;
    }
  }

  _maybeAutoStart() {
    if (this.autoStart && this.guestReady && this.phase === 'lobby') this.startMatch();
  }

  _sendPhase() {
    const m = {
      t: 'phase', p: this.phase, rk: this.rk, round: this.round,
      scores: this.scores, used: this.used, settings: this.settings,
    };
    if (this.phase === 'pick') {
      m.deadline = this.pickDeadline;
      m.redo = !!this.redo;
      m.pst = { s: !!this.picks.sky, g: !!this.picks.ground };
    } else if (this.phase === 'reveal' || this.phase === 'fight') {
      m.p = 'reveal';
      Object.assign(m, { picks: this.picks, fightAt: this.fightAt, endAt: this.endAt, odAt: this.odAt, seed: this.seed });
    } else if (this.phase === 'roundEnd') {
      Object.assign(m, { result: this.roundResult, nextAt: this.nextAt, picks: this.picks });
    } else if (this.phase === 'matchEnd') {
      m.match = this.matchResult;
    }
    this.send(m);
  }

  // ------------------------------------------------------------------ frame update
  update(dt) {
    const t = this.now;
    if (this.connected && this.transport.kind !== 'loop' && performance.now() - this.lastRecv > NET.timeout * 1000) {
      this.transport.dropPeer();
    }
    const input = this.input ? this.input.poll(t, this) : EMPTY_INPUT;
    // hold Esc during a match to abandon it and go back to the lobby
    const inMatch = this.phase === 'pick' || this.phase === 'reveal' || this.phase === 'fight' || this.phase === 'roundEnd';
    if (inMatch && !this.paused && input.backHeld) {
      this.quitHold += dt;
      if (this.quitHold >= ROUND.quitHold) {
        this.quitHold = 0;
        this.backToLobby();
        return;
      }
    } else {
      this.quitHold = 0;
    }
    if (this.paused) {
      if (input.back) this.backToLobby();
    } else {
      switch (this.phase) {
        case 'lobby':
          if (input.confirm && this.canStart()) this.startMatch();
          break;
        case 'pick':
          this._updatePick(t, input);
          break;
        case 'reveal':
          if (t >= this.fightAt) this.setPhase('fight');
          break;
        case 'fight':
          this._updateFight(t, dt, input);
          break;
        case 'roundEnd':
          if (t >= this.nextAt) this._afterRound(t);
          break;
        case 'matchEnd':
          if (input.confirm && this.connected) this.startMatch();
          else if (input.back) this.backToLobby();
          break;
        default:
          break;
      }
    }
    this.ufo.updateDisplay(t, dt);
    if (this.fx) this.fx.update(dt);
  }

  // ------------------------------------------------------------------ card pick
  _beginPick(t, redo = false) {
    this.rk++;
    this.redo = redo;
    this.picks = { sky: null, ground: null };
    this.myPickConfirmed = false;
    this.oppPicked = false;
    this.pickDeadline = t + ROUND.pickTime;
    this.ensureCursor('ground');
    this.projs.clear();
    if (this.fx) this.fx.clear();
    this.ko = { ground: null, sky: null, decideAt: null };
    this.setPhase('pick');
    this._sendPhase();
  }

  _updatePick(t, input) {
    if (!this.myPickConfirmed) {
      this.ensureCursor('ground');
      if (input.leftEdge) this.moveCursor('ground', -1);
      if (input.rightEdge) this.moveCursor('ground', 1);
      if (input.fireDown || input.confirm || t >= this.pickDeadline) this._setPick('ground', this.pickCursor, t);
    }
    if (this.phase === 'pick' && !this.picks.sky && t >= this.pickDeadline + ROUND.pickGrace) {
      const avail = this.available('sky');
      this._setPick('sky', avail[Math.floor(Math.random() * avail.length)], t);
    }
  }

  _setPick(side, card, t) {
    if (this.picks[side]) return;
    const avail = this.available(side);
    if (!avail.includes(card)) card = avail[0];
    this.picks[side] = card;
    if (side === 'ground') this.myPickConfirmed = true;
    else this.oppPicked = true;
    this.send({ t: 'pst', rk: this.rk, s: !!this.picks.sky, g: !!this.picks.ground });
    if (this.picks.sky && this.picks.ground) this._beginReveal(t);
    this.emit('change');
  }

  _beginReveal(t) {
    this.fightAt = t + ROUND.reveal + ROUND.countdown;
    this.endAt = this.fightAt + this.settings.roundTime;
    this.odAt = this.fightAt + this.settings.roundTime * ROUND.odFrac;
    this.seed = randomSeed();
    this.prepareRound();
    this.setPhase('reveal');
    this._sendPhase();
  }

  onPrepareRound() {
    this.tank.reset(this.mods.ground, this.maxHp.ground);
    this.ufo.reset(this.startSeg, this.mods.sky, this.maxHp.sky, this.odAt);
    this.ko = { ground: null, sky: null, decideAt: null };
    this.lastTankSend = 0;
  }

  // ------------------------------------------------------------------ fight
  _updateFight(t, dt, input) {
    const active = t >= this.fightAt && t < this.endAt && this.ko.ground === null && this.ko.sky === null;
    const shots = this.tank.update(dt, t, input, this.odAt, active);
    if (shots.length) {
      for (const p of shots) {
        this.addProj(p);
        this.stats.ground.shots++;
        if (this.fx) this.fx.spark(p.x, p.y, '#a8f4ff', p.k === 'c' ? 16 : 4, p.k === 'c' ? 220 : 120);
      }
      this.send({ t: 'fire', rk: this.rk, ps: shots });
    }
    this._resolveSkyProjectiles(t);
    if (active) this._checkCratePickup(t);
    this.cleanupProjs(t);
    if (t - this.lastTankSend >= NET.tankRate) {
      this.lastTankSend = t;
      this.send({ t: 'tank', rk: this.rk, s: this.tank.snapshot(t) });
    }
    if (this.tank.hp <= 0 && this.ko.ground === null) {
      this.ko.ground = t;
      if (this.fx) this.fx.explosion(this.tank.x, this.tank.y - 14, 80, '#36e2ff', 40);
    }
    this._checkRoundEnd(t);
  }

  _remoteFire(m) {
    let first = null;
    for (const spec of m.ps || []) {
      const p = this.addProj(spec);
      if (p && !first) first = p;
    }
    if (!first) return;
    this.stats.sky.shots++;
    if (this.fx && first.k === 'm') this.fx.spark(first.x, first.y, '#ffd27a', 6, 90);
  }

  _ufoHit(m) {
    const p = this.projs.get(m.id);
    if (p) {
      p.done = true;
      p.doneAt = this.now;
    }
    this.ufo.hp = m.hp;
    this.stats.ground.hits++;
    this.stats.ground.dmg += m.dmg;
    if (this.fx) {
      this.fx.spark(m.x, m.y, '#ffa6ef', 12);
      this.fx.text(m.x, m.y - 30, `-${Math.round(m.dmg)}`, '#ffe14d', 26);
      if (p && p.k !== 'b') this.fx.explosion(m.x, m.y, 32, '#ff4fd8', 12);
    }
    if (m.hp <= 0 && this.ko.sky === null) {
      this.ko.sky = m.at;
      if (this.fx) this.fx.explosion(m.x, m.y, 95, '#ff4fd8', 44);
    }
  }

  _resolveSkyProjectiles(t) {
    for (const p of this.projs.values()) {
      if (p.o !== 's' || p.done) continue;
      if (p.k === 'm') this._stepBomb(p, t);
      else if (p.k === 'l') this._stepLaser(p, t);
    }
  }

  _stepBomb(p, t) {
    const end = Math.min(t, p.impact.t);
    if (end <= p.lastT) return;
    const tank = this.tank;
    const rect = tankRect(tank.x, tank.y);
    const c = tankCenter(tank.x, tank.y);
    const crates = this.liveCrates(t);
    const step = 1 / 240;
    let s = p.lastT;
    while (s < end) {
      s = Math.min(s + step, end);
      const q = projPos(p, s);
      if (tank.shieldActive(s)) {
        const dx = q.x - c.x;
        const dy = q.y - c.y;
        if (dx * dx + dy * dy <= (TANK.shieldR + p.r) ** 2) {
          this._bombResolve(p, tank.perfect(s) ? 'reflect' : 'block', q.x, q.y, s);
          return;
        }
      }
      if (circleRect(q.x, q.y, p.r, rect.x, rect.y, rect.w, rect.h)) {
        this._bombResolve(p, 'direct', q.x, q.y, s);
        return;
      }
      for (const { c: crate } of crates) {
        const pos = cratePos(crate, this.fightAt, s);
        if (!pos) continue;
        const cr = crateRect(pos);
        if (circleRect(q.x, q.y, p.r, cr.x, cr.y, cr.w, cr.h)) {
          this._bombResolve(p, 'air', q.x, q.y, s);
          return;
        }
      }
      if (s >= p.impact.t) {
        this._bombResolve(p, 'ground', p.impact.x, FIELD.GROUND_Y, s);
        return;
      }
    }
    p.lastT = end;
  }

  _bombResolve(p, how, x, y, at) {
    p.done = true;
    p.doneAt = at;
    const tank = this.tank;
    let res = 'miss';
    let dmg = 0;
    let rp = null;
    if (how === 'reflect') {
      res = 'reflect';
      rp = { id: p.id + 'r', o: 'g', k: 'r', t0: at, x: r1(x), y: r1(y), vx: 0, vy: -TANK.reflectSpeed, g: 0, r: 10, d: p.d };
      this.addProj(rp);
    } else if (how === 'block') {
      res = 'block';
    } else if (how === 'direct') {
      res = 'hit';
      dmg = p.d;
    } else {
      const rect = tankRect(tank.x, tank.y);
      if (circleRect(x, y, p.bl, rect.x, rect.y, rect.w, rect.h)) {
        if (tank.shieldActive(at)) res = 'block';
        else {
          res = 'hit';
          dmg = p.d;
        }
      }
    }
    if (res === 'hit') {
      dmg = r1(dmg * tank.mods.taken);
      tank.hp = Math.max(0, r1(tank.hp - dmg));
      this.stats.sky.hits++;
      this.stats.sky.dmg += dmg;
    }
    if (res !== 'reflect') this._blastCrates(x, y, p.bl, at);
    this.send({ t: 'boom', rk: this.rk, id: p.id, res, how, x: r1(x), y: r1(y), dmg, hp: tank.hp, at, rp });

    const fx = this.fx;
    if (!fx) return;
    if (res === 'reflect') {
      fx.ring(x, y, 12, 60, '#36e2ff', 0.35, 5);
      fx.spark(x, y, '#a8f4ff', 16, 300);
      fx.text(tank.x, tank.y - 70, 'REFLECT!', '#36e2ff', 30);
      return;
    }
    fx.explosion(x, y, how === 'block' ? 30 : p.bl, '#ffb02e');
    if (res === 'block') fx.text(tank.x, tank.y - 70, 'BLOCK', '#a8f4ff', 26);
    if (res === 'hit') {
      fx.hurt(dmg);
      fx.text(tank.x, tank.y - 64, `-${Math.round(dmg)}`, '#ff4466', 30);
    }
  }

  _stepLaser(p, t) {
    const ph = laserPhase(p, t);
    if (ph === 'done') {
      p.done = true;
      p.doneAt = t;
      return;
    }
    if (ph !== 'beam') return;
    for (const { c, pos } of this.liveCrates(t)) {
      if (Math.abs(pos.x - p.x) < p.w / 2 + CRATE.size / 2) this._destroyCrate(c, t, pos);
    }
    const tank = this.tank;
    if (Math.abs(tank.x - p.x) >= p.w / 2 + TANK.halfW * 0.75) return;
    if (tank.shieldActive(t)) {
      if (!p.blocked) {
        p.blocked = true;
        this.send({ t: 'boom', rk: this.rk, id: p.id, res: 'block', how: 'laser', x: r1(tank.x), y: r1(tank.y - 20), dmg: 0, hp: tank.hp, at: t });
        if (this.fx) this.fx.text(tank.x, tank.y - 70, 'BLOCK', '#a8f4ff', 26);
      }
      return;
    }
    const dmg = r1(p.d * tank.mods.taken);
    tank.hp = Math.max(0, r1(tank.hp - dmg));
    p.done = true;
    p.doneAt = t;
    this.stats.sky.hits++;
    this.stats.sky.dmg += dmg;
    this.send({ t: 'boom', rk: this.rk, id: p.id, res: 'hit', how: 'laser', x: r1(tank.x), y: r1(tank.y - 20), dmg, hp: tank.hp, at: t });
    if (this.fx) {
      this.fx.hurt(dmg);
      this.fx.text(tank.x, tank.y - 64, `-${Math.round(dmg)}`, '#ff4466', 32);
    }
  }

  // ------------------------------------------------------------------ crates
  _checkCratePickup(t) {
    const rect = tankRect(this.tank.x, this.tank.y);
    for (const { c, pos } of this.liveCrates(t)) {
      if (!rectsOverlap(rect, crateRect(pos))) continue;
      this.crateState.set(c.id, { by: 'g', at: t });
      this.tank.hp = Math.min(this.tank.maxHp, r1(this.tank.hp + CRATE.heal));
      this.tank.buffUntil = t + CRATE.buff;
      this.stats.ground.crates++;
      this.send({ t: 'crate', rk: this.rk, id: c.id, by: 'g', at: t, x: pos.x, y: pos.y });
      if (this.fx) {
        this.fx.ring(pos.x, pos.y, 10, 60, '#7dff8a', 0.4, 4);
        this.fx.text(pos.x, pos.y - 40, `+${CRATE.heal} HP`, '#7dff8a', 26);
        this.fx.text(pos.x, pos.y - 74, '連射アップ!', '#a8f4ff', 22, 1.2);
      }
    }
  }

  _blastCrates(x, y, r, at) {
    for (const { c, pos } of this.liveCrates(at)) {
      const cr = crateRect(pos);
      if (circleRect(x, y, r, cr.x, cr.y, cr.w, cr.h)) this._destroyCrate(c, at, pos);
    }
  }

  _destroyCrate(c, at, pos) {
    if (this.crateState.has(c.id)) return;
    this.crateState.set(c.id, { by: 's', at });
    this.stats.sky.crates++;
    this.send({ t: 'crate', rk: this.rk, id: c.id, by: 's', at, x: pos.x, y: pos.y });
    if (this.fx) {
      this.fx.explosion(pos.x, pos.y, 36, '#7dff8a', 14);
      this.fx.text(pos.x, pos.y - 40, '物資を破壊された', '#ffa6ef', 20, 1.2);
    }
  }

  // ------------------------------------------------------------------ round end
  _checkRoundEnd(t) {
    const ko = this.ko;
    if ((ko.ground !== null || ko.sky !== null) && ko.decideAt === null) ko.decideAt = t + ROUND.koGrace;
    if (ko.decideAt !== null) {
      if (t < ko.decideAt) return;
      let winner;
      if (ko.ground !== null && ko.sky !== null) {
        winner = Math.abs(ko.ground - ko.sky) <= ROUND.drawWindow ? 'draw' : ko.ground < ko.sky ? 'sky' : 'ground';
      } else {
        winner = ko.ground !== null ? 'sky' : 'ground';
      }
      this._endRound(winner, 'ko', t);
      return;
    }
    if (t >= this.endAt) {
      const g = this.tank.hp / this.tank.maxHp;
      const s = this.ufo.hp / this.ufo.maxHp;
      const winner = Math.abs(g - s) < 0.005 ? 'draw' : g > s ? 'ground' : 'sky';
      this._endRound(winner, 'time', t);
    }
  }

  _endRound(winner, reason, t) {
    if (winner !== 'draw') this.scores[winner]++;
    this.used.sky.push(this.picks.sky);
    this.used.ground.push(this.picks.ground);
    this.roundResult = {
      winner,
      reason,
      g: r2(Math.max(0, this.tank.hp) / this.tank.maxHp),
      s: r2(Math.max(0, this.ufo.hp) / this.ufo.maxHp),
      timeLeft: Math.max(0, this.endAt - t),
    };
    this.nextAt = t + ROUND.endPause;
    this.setPhase('roundEnd');
    this._sendPhase();
  }

  _afterRound(t) {
    const need = this.winsNeeded();
    if (this.scores.sky >= need || this.scores.ground >= need) {
      this.matchResult = {
        winner: this.scores.sky >= need ? 'sky' : 'ground',
        scores: { ...this.scores },
        stats: this.stats,
      };
      this.setPhase('matchEnd');
      this._sendPhase();
    } else {
      this.round++;
      this._beginPick(t);
    }
  }

  // ------------------------------------------------------------------ for the renderer
  tankState(t) {
    const k = this.tank;
    return {
      x: k.x, y: k.y, vx: k.vx, hp: k.hp, maxHp: k.maxHp, heat: k.heat, overheat: k.overheat,
      shield: k.shieldActive(t), perfect: k.perfect(t),
      shieldReadyIn: Math.max(0, k.shieldReady - t), shieldCd: TANK.shieldCd * k.mods.shieldCd,
      charge: k.charge(t), buff: k.buffed(t), facing: k.facing, dead: k.hp <= 0,
    };
  }

  ufoState(t) {
    const u = this.ufo;
    return {
      x: u.dispX, dir: u.dir, hp: u.hp, maxHp: u.maxHp, energy: u.energyAt(t),
      charge: u.chargeInfo(t), locked: t < u.lockUntil, dead: u.hp <= 0,
    };
  }

  aimPreview() {
    return null;
  }
}
