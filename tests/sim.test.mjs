// Unit tests for the deterministic simulation (run: node --test tests/)
import test from 'node:test';
import assert from 'node:assert/strict';

import { FIELD, SKY, OD, CRATE } from '../js/config.js';
import { bounce, segPos, segDistance, projPos, bombImpact, laserPhase, circleRect, circleEllipse, crateSchedule, cratePos } from '../js/game/world.js';
import { availableCards, skyMods, groundMods } from '../js/game/cards.js';
import { Ufo, Tank } from '../js/game/avatars.js';
import { Clock } from '../js/net/clock.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('bounce reflects off both walls', () => {
  assert.deepEqual(bounce(100, 1, 50, 58, 542), { x: 150, dir: 1 });
  assert.deepEqual(bounce(530, 1, 30, 58, 542), { x: 524, dir: -1 });
  assert.deepEqual(bounce(60, -1, 10, 58, 542), { x: 66, dir: 1 });
  // a full round trip comes back to the start, same direction
  const L = 542 - 58;
  const r = bounce(300, 1, 2 * L, 58, 542);
  near(r.x, 300);
  assert.equal(r.dir, 1);
});

test('UFO segment: lock, boost and overdrive change the travelled distance', () => {
  const seg = { t0: 0, x0: 300, dir: 1, sp: 100, lu: 0, bu: 0, bs: 0 };
  near(segDistance(seg, 1), 100);
  near(segDistance({ ...seg, lu: 0.5 }, 1), 50);
  near(segDistance({ ...seg, bu: 0.5, bs: 200 }, 1), 150);
  near(segDistance(seg, 2, 1), 100 + 100 * OD.speed);
  assert.equal(segPos({ ...seg, lu: 5 }, 3).x, 300);
});

test('bomb lands on the ground at the computed time', () => {
  const b = { k: 'm', t0: 2, x: 300, y: 140, vx: 112.5, vy: 90, g: 900, r: 9 };
  const imp = bombImpact(b);
  near(projPos(b, imp.t).y, FIELD.GROUND_Y - b.r, 1e-6);
  assert.ok(imp.t > 2.9 && imp.t < 3.2);
  // bombs bounce off the side walls instead of leaving the field
  const wall = { ...b, x: 560, vx: 300 };
  const p = projPos(wall, bombImpact(wall).t);
  assert.ok(p.x >= wall.r && p.x <= FIELD.W - wall.r);
});

test('laser phases', () => {
  const l = { t0: 1, wa: 0.5, du: 0.3 };
  assert.equal(laserPhase(l, 0.9), 'pre');
  assert.equal(laserPhase(l, 1.2), 'warn');
  assert.equal(laserPhase(l, 1.6), 'beam');
  assert.equal(laserPhase(l, 1.9), 'done');
});

test('collision helpers', () => {
  assert.ok(circleRect(0, 0, 5, 3, -1, 10, 2));
  assert.ok(!circleRect(0, 0, 2, 3, -1, 10, 2));
  assert.ok(circleEllipse(40, 0, 5, 0, 0, 46, 18));
  assert.ok(!circleEllipse(0, 30, 5, 0, 0, 46, 18));
});

test('crate schedule is deterministic and fits in the round', () => {
  const a = crateSchedule(1234, 90);
  const b = crateSchedule(1234, 90);
  assert.deepEqual(a, b);
  assert.equal(a.length, 4);
  for (const c of a) assert.ok(c.x >= 70 && c.x <= FIELD.W - 70);
  assert.equal(crateSchedule(1, 60).length, 2);
  const c = a[0];
  assert.equal(cratePos(c, 0, c.at - 0.1), null);
  assert.equal(cratePos(c, 0, c.at + 100).gone, true);
  const landed = cratePos(c, 0, c.at + 9);
  assert.equal(landed.landed, true);
  assert.ok(landed.left > 0 && landed.left <= CRATE.stay);
});

test('cards: each one once per cycle', () => {
  assert.deepEqual(availableCards('sky', []), ['heavy', 'boost', 'capa', 'armor']);
  assert.deepEqual(availableCards('sky', ['boost']), ['heavy', 'capa', 'armor']);
  assert.deepEqual(availableCards('sky', ['boost', 'heavy', 'capa', 'armor']), ['heavy', 'boost', 'capa', 'armor']);
  assert.deepEqual(availableCards('ground', ['rapid', 'jump', 'rail', 'reflect', 'jump']), ['rapid', 'reflect', 'rail']);
  assert.equal(skyMods('armor').taken, 0.8);
  assert.equal(groundMods('jump').doubleJump, true);
});

test('UFO: tap reverses, hold fires by level, energy is spent', () => {
  const u = new Ufo();
  u.reset(0, skyMods(null), 100, 1, Infinity);
  u.energy = 100;
  // tap
  const before = u.pos(1.1).dir;
  u.press(1);
  const r1 = u.release(1.1);
  assert.equal(r1.action, 'reverse');
  assert.equal(u.seg.dir, -before);
  // hold for Lv2
  u.press(2);
  for (let t = 2; t <= 2 + SKY.lv2 + 0.05; t += 0.016) u.update(t, 0);
  const r2 = u.release(2 + SKY.lv2 + 0.05);
  assert.equal(r2.action, 'fire');
  assert.equal(r2.level, 2);
  assert.equal(r2.projs.length, 3);
  near(u.energy, 100 - SKY.cost[2]);
  // laser locks the UFO in place
  u.energy = 100;
  u.press(5);
  for (let t = 5; t <= 5 + SKY.lv3 + 0.05; t += 0.016) u.update(t, 0);
  const r3 = u.release(5 + SKY.lv3 + 0.05);
  assert.equal(r3.level, 3);
  assert.equal(r3.projs[0].k, 'l');
  const x = u.pos(5 + SKY.lv3 + 0.1).x;
  near(u.pos(5 + SKY.lv3 + 0.6).x, x);
  // without energy the attack fizzles
  u.energy = 0;
  u.lockUntil = 0;
  u.press(20);
  u.update(20.5, 0);
  assert.equal(u.release(20.5).action, 'fizzle');
});

test('Tank: firing heats up and overheats', () => {
  const k = new Tank();
  k.reset(groundMods(null), 100);
  const idle = { left: false, right: false, jump: false, fireDown: false, fireUp: false, fireHeld: false, shield: false };
  let shots = 0;
  let t = 0;
  for (let i = 0; i < 200 && !k.overheat; i++) {
    t += 0.16;
    shots += k.update(0.016, t, { ...idle, fireDown: true, fireHeld: true }, Infinity, true).length;
    k.update(0.016, t + 0.01, { ...idle, fireUp: true }, Infinity, true);
  }
  assert.ok(k.overheat, 'should overheat');
  assert.ok(shots >= 8 && shots <= 14, `shots ${shots}`);
  assert.equal(k.update(0.016, t + 0.2, { ...idle, fireDown: true, fireHeld: true }, Infinity, true).length, 0);
});

test('Clock converges to the host offset', () => {
  const c = new Clock(false);
  // host clock is 5000ms ahead, symmetric 40ms round trips
  for (let i = 0; i < 5; i++) {
    const sent = 1000 + i * 100;
    c.addSample(sent, sent + 20 + 5000, sent + 40);
  }
  assert.ok(c.synced);
  near(c.offsetMs, 5000, 1);
});
