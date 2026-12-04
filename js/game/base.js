// State and logic shared by both sides of a match.
// GroundGame (Mac, host) and SkyGame (iPhone) extend this.

import { SETTINGS_DEFAULT, SKY, TANK, ROUND, FIELD } from '../config.js';
import { Emitter } from '../util.js';
import { Clock } from '../net/clock.js';
import { Fx } from '../render/fx.js';
import { bombImpact, crateSchedule, cratePos } from './world.js';
import { skyMods, groundMods, availableCards } from './cards.js';

export function newStats() {
  return {
    sky: { shots: 0, hits: 0, dmg: 0, crates: 0 },
    ground: { shots: 0, hits: 0, dmg: 0, crates: 0 },
  };
}

export class GameBase extends Emitter {
  constructor({ role, transport, headless = false }) {
    super();
    this.role = role; // 'ground' (Mac, host) | 'sky' (iPhone)
    this.isHost = role === 'ground';
    this.transport = transport;
    this.headless = headless;
    this.clock = new Clock(this.isHost);
    this.fx = headless ? null : new Fx();
    this.settings = { ...SETTINGS_DEFAULT };

    this.phase = 'lobby'; // lobby | pick | reveal | fight | roundEnd | matchEnd
    this.round = 0;
    this.rk = 0; // round key: changes every time a round (re)starts, used to drop stale messages
    this.scores = { sky: 0, ground: 0 };
    this.used = { sky: [], ground: [] };
    this.picks = { sky: null, ground: null };
    this.pickDeadline = 0;
    this.pickCursor = null;
    this.redo = false; // the current round is being replayed after a disconnect
    this.myPickConfirmed = false;
    this.oppPicked = false;
    this.fightAt = 0;
    this.endAt = 0;
    this.odAt = Infinity;
    this.seed = 1;
    this.roundResult = null;
    this.matchResult = null;
    this.nextAt = 0;
    this.mods = { sky: skyMods(null), ground: groundMods(null) };
    this.maxHp = { sky: SKY.hp, ground: TANK.hp };

    this.projs = new Map();
    this.crates = [];
    this.crateState = new Map(); // id -> { by: 'g' | 's', at }

    this.lastRecv = performance.now();
    this.netStatus = '';
    this.attach(transport);
  }

  // Wire a transport to this game (also used when the host has to switch to a new room code).
  attach(transport) {
    this.transport = transport;
    this.connected = !!transport.connected;
    transport.on('open', () => {
      this.connected = true;
      this.lastRecv = performance.now();
      this._onOpen();
      this.emit('change');
    });
    transport.on('close', () => {
      this.connected = false;
      this._onClose();
      this.emit('change');
    });
    transport.on('message', (m) => {
      this.lastRecv = performance.now();
      if (m && typeof m === 'object') this._onMessage(m);
    });
    transport.on('status', (s) => {
      this.netStatus = s;
      this.emit('net-status', s);
      this.emit('change');
    });
  }

  get now() {
    return this.clock.now();
  }

  send(m) {
    this.transport.send(m);
  }

  setPhase(p) {
    if (this.phase === p) return;
    const prev = this.phase;
    this.phase = p;
    this.emit('phase', p, prev);
    this.emit('change');
  }

  winsNeeded() {
    return Math.ceil(this.settings.bestOf / 2);
  }

  available(side) {
    return availableCards(side, this.used[side]);
  }

  // Set up everything that both devices derive from the reveal message.
  prepareRound() {
    this.mods = { sky: skyMods(this.picks.sky), ground: groundMods(this.picks.ground) };
    this.maxHp = {
      sky: Math.round(SKY.hp * this.settings.skyHp),
      ground: Math.round(TANK.hp * this.settings.groundHp),
    };
    this.crates = crateSchedule(this.seed, this.settings.roundTime);
    this.crateState.clear();
    this.projs.clear();
    this.roundResult = null;
    if (this.fx) this.fx.clear();
    this.startDir = this.seed & 1 ? 1 : -1;
    this.startSeg = {
      t0: this.fightAt,
      x0: FIELD.W / 2,
      dir: this.startDir,
      sp: SKY.speed * this.mods.sky.speed,
      lu: 0,
      bu: 0,
      bs: 0,
    };
    this.onPrepareRound();
  }

  onPrepareRound() {}

  addProj(spec) {
    if (this.projs.has(spec.id)) return null;
    const p = { ...spec, done: false, doneAt: 0, lastT: spec.t0 };
    if (p.k === 'm') p.impact = bombImpact(p);
    this.projs.set(p.id, p);
    return p;
  }

  // Remove finished projectiles a little after they resolve (so effects can finish).
  cleanupProjs(t) {
    for (const [id, p] of this.projs) {
      if (p.k === 'l') {
        if (t > p.t0 + p.wa + p.du + 0.4) this.projs.delete(id);
      } else if (p.done) {
        if (t - p.doneAt > 0.05) this.projs.delete(id);
      } else if (p.k === 'm') {
        if (t > p.impact.t + 1.5) this.projs.delete(id); // lost resolution: give up
      } else if (t - p.t0 > 3) {
        this.projs.delete(id);
      }
    }
  }

  // Crates that are visible now, for rendering and gameplay.
  liveCrates(t) {
    const out = [];
    if (this.phase !== 'fight' && this.phase !== 'roundEnd') return out;
    for (const c of this.crates) {
      if (this.crateState.has(c.id)) continue;
      const pos = cratePos(c, this.fightAt, t);
      if (!pos || pos.gone) continue;
      out.push({ c, pos });
    }
    return out;
  }

  // Remaining round time in seconds (for the HUD).
  timeLeft(t) {
    if (this.phase === 'fight') return Math.max(0, this.endAt - t);
    if (this.phase === 'roundEnd') return Math.max(0, (this.roundResult && this.roundResult.timeLeft) || 0);
    return this.settings.roundTime;
  }

  inFight(t) {
    return this.phase === 'fight' && t >= this.fightAt;
  }

  overdrive(t) {
    return (this.phase === 'fight' || this.phase === 'roundEnd') && t >= this.odAt;
  }

  // ---- hooks for subclasses ----
  _onOpen() {}
  _onClose() {}
  _onMessage() {}
  update() {}

  // Pick UI helpers shared by both devices
  ensureCursor(side) {
    const avail = this.available(side);
    if (!avail.includes(this.pickCursor)) this.pickCursor = avail[0];
    return avail;
  }

  moveCursor(side, delta) {
    const avail = this.ensureCursor(side);
    const i = avail.indexOf(this.pickCursor);
    this.pickCursor = avail[(i + delta + avail.length) % avail.length];
    this.emit('change');
  }

  pickTimeLeft(t) {
    return Math.max(0, this.pickDeadline - t);
  }

  revealProgress(t) {
    // 0..1 through the reveal banner, then countdown numbers
    return { toFight: this.fightAt - t, revealLeft: this.fightAt - ROUND.countdown - t };
  }
}
