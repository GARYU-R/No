// ルールエンジンのテスト: node tools/test-rules.mjs
import assert from 'node:assert/strict';
import { newMatch, resolve, replay, legal, clone, S, P, F, X, N, DEFAULT_CFG as C } from '../js/rules.js';

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('✗', name); throw e; }
}
function st(over0 = {}, over1 = {}, extra = {}) {
  const s = newMatch();
  Object.assign(s.p[0], over0);
  Object.assign(s.p[1], over1);
  Object.assign(s, extra);
  return s;
}
const hp = (s) => [s.p[0].hp, s.p[1].hp];
const ki = (s) => [s.p[0].ki, s.p[1].ki];

t('斬 vs 斬 は相打ち', () => {
  const { st: n, ev } = resolve(st(), S, S);
  assert.deepEqual(hp(n), [7, 7]); assert.equal(ev.kind, 'trade'); assert.equal(ev.win, 0);
});
t('斬 vs 受 は弾かれて反撃2、受側は気+1', () => {
  const { st: n, ev } = resolve(st(), S, P);
  assert.deepEqual(hp(n), [6, 8]); assert.deepEqual(ki(n), [0, 1]); assert.equal(ev.kind, 'parry'); assert.equal(ev.win, -1);
});
t('受 vs 斬（左右反転）', () => {
  const { st: n, ev } = resolve(st(), P, S);
  assert.deepEqual(hp(n), [8, 6]); assert.deepEqual(ki(n), [1, 0]); assert.equal(ev.win, 1);
});
t('斬 vs 溜 は会心2、溜めは無効', () => {
  const { st: n, ev } = resolve(st(), S, F);
  assert.deepEqual(hp(n), [8, 6]); assert.deepEqual(ki(n), [0, 0]); assert.equal(ev.kind, 'counter');
});
t('斬 vs 閃 は見切り：閃側2ダメージ・気を全部失う', () => {
  const { st: n, ev } = resolve(st({}, { ki: 3 }), S, X);
  assert.deepEqual(hp(n), [8, 6]); assert.deepEqual(ki(n), [0, 0]); assert.equal(ev.kind, 'interrupt');
});
t('受 vs 溜 は溜め側が気+2', () => {
  const { st: n, ev } = resolve(st(), P, F);
  assert.deepEqual(ki(n), [0, 2]); assert.equal(ev.kind, 'charge');
});
t('溜 vs 溜 は両方気+1', () => {
  const { st: n } = resolve(st(), F, F);
  assert.deepEqual(ki(n), [1, 1]);
});
t('受 vs 閃(気3) は受けごと5ダメージ', () => {
  const { st: n, ev } = resolve(st({}, { ki: 3 }), P, X);
  assert.deepEqual(hp(n), [3, 8]); assert.deepEqual(ki(n), [0, 0]); assert.equal(ev.kind, 'guardbreak');
});
t('溜 vs 閃(気2) は3ダメージ、溜めは無効', () => {
  const { st: n, ev } = resolve(st({ ki: 1 }, { ki: 2 }), F, X);
  assert.deepEqual(hp(n), [5, 8]); assert.deepEqual(ki(n), [1, 0]); assert.equal(ev.kind, 'xhit');
});
t('閃同士は気の多い方が差分ダメージ', () => {
  const { st: n, ev } = resolve(st({ ki: 3 }, { ki: 1 }), X, X);
  assert.deepEqual(hp(n), [8, 5]); assert.deepEqual(ki(n), [0, 0]); assert.equal(ev.kind, 'xclash'); assert.equal(ev.win, 1);
});
t('閃同士で気が同じなら双方1', () => {
  const { st: n, ev } = resolve(st({ ki: 2 }, { ki: 2 }), X, X);
  assert.deepEqual(hp(n), [7, 7]); assert.equal(ev.kind, 'xeven');
});
t('気0の閃は隙になる', () => {
  const { ev } = resolve(st(), X, S);
  assert.deepEqual(ev.acts, [N, S]); assert.equal(ev.kind, 'punish'); assert.deepEqual(ev.dmg, [2, 0]);
});
t('気が満タンの溜は隙になる', () => {
  const { ev } = resolve(st({ ki: 5 }), F, P);
  assert.deepEqual(ev.acts, [N, P]);
});
t('背水：溜めが+2、閃が+1', () => {
  let { st: n } = resolve(st({ hp: 3 }), F, F);
  assert.deepEqual(ki(n), [2, 1]);
  ({ st: n } = resolve(st({ hp: 3, ki: 2 }), X, P));
  assert.deepEqual(hp(n), [3, 4]);
});
t('背水で受に溜めると+3（上限あり）', () => {
  let { st: n } = resolve(st({ hp: 2 }), F, P);
  assert.deepEqual(ki(n), [3, 0]);
  ({ st: n } = resolve(st({ hp: 2, ki: 4 }), F, P));
  assert.deepEqual(ki(n), [5, 0]);
});
t('死闘：10ターン目からダメージ+1', () => {
  const { st: n, ev } = resolve(st({}, {}, { turn: 10 }), S, S);
  assert.deepEqual(hp(n), [6, 6]); assert.equal(ev.death, true);
  const r9 = resolve(st({}, {}, { turn: 9 }), S, S);
  assert.deepEqual(hp(r9.st), [7, 7]); assert.equal(r9.ev.death, false);
});
t('KOでラウンド終了、敗者は気1から', () => {
  const { st: n, ev } = resolve(st({}, { hp: 2 }), S, F);
  assert.equal(ev.roundEnd, true); assert.equal(ev.roundWinner, 0);
  assert.equal(n.round, 2); assert.equal(n.turn, 1);
  assert.deepEqual(hp(n), [C.hp, C.hp]); assert.deepEqual(ki(n), [0, 1]);
  assert.equal(n.p[0].wins, 1);
});
t('相討ちは両者ポイントなし', () => {
  const { st: n, ev } = resolve(st({ hp: 1 }, { hp: 1 }), S, S);
  assert.equal(ev.double, true); assert.equal(ev.roundWinner, null);
  assert.deepEqual([n.p[0].wins, n.p[1].wins], [0, 0]); assert.deepEqual(ki(n), [0, 0]); assert.equal(n.round, 2);
});
t('2本先取で試合終了', () => {
  const s0 = st({ wins: 1 }, { hp: 1 });
  const { st: n, ev } = resolve(s0, S, F);
  assert.equal(ev.matchEnd, true); assert.equal(n.over, true); assert.equal(n.winner, 0);
  const again = resolve(n, S, S);
  assert.equal(again.ev, null);
});
t('legal: 気0では閃なし、満タンでは溜なし', () => {
  assert.deepEqual(legal(st(), 0), [S, P, F]);
  assert.deepEqual(legal(st({ ki: 5 }), 0), [S, P, X]);
  assert.deepEqual(legal(st({ ki: 2 }), 0), [S, P, F, X]);
});
t('読み勝ち連続カウント', () => {
  let s = st();
  s = resolve(s, S, F).st; s = resolve(s, S, F).st;
  assert.deepEqual(s.streak, [2, 0]);
  s = resolve(s, S, P).st;
  assert.deepEqual(s.streak, [0, 1]);
});
t('左右対称性（ランダムな状態・全組み合わせ）', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < 400; k++) {
    const s = st(
      { hp: 1 + Math.floor(rnd() * 8), ki: Math.floor(rnd() * 6), wins: Math.floor(rnd() * 2) },
      { hp: 1 + Math.floor(rnd() * 8), ki: Math.floor(rnd() * 6), wins: Math.floor(rnd() * 2) },
      { turn: 1 + Math.floor(rnd() * 12) },
    );
    const m = clone(s); m.p = [{ ...s.p[1] }, { ...s.p[0] }];
    for (const a of [S, P, F, X, N]) for (const b of [S, P, F, X, N]) {
      const r1 = resolve(s, a, b), r2 = resolve(m, b, a);
      assert.deepEqual(hp(r1.st), [r2.st.p[1].hp, r2.st.p[0].hp], `hp ${a}/${b}`);
      assert.deepEqual(ki(r1.st), [r2.st.p[1].ki, r2.st.p[0].ki], `ki ${a}/${b}`);
      assert.equal(r1.ev.win + r2.ev.win, 0, `win ${a}/${b}`);
      assert.equal(r1.ev.kind, r2.ev.kind, `kind ${a}/${b}`);
    }
  }
});
t('replay は逐次 resolve と一致', () => {
  const a0 = [F, F, X, S, P, F, X, S, S, P, F, F, X];
  const a1 = [P, S, P, F, S, F, S, X, S, F, P, X, S];
  let s = newMatch();
  for (let i = 0; i < a0.length && !s.over; i++) s = resolve(s, a0[i], a1[i]).st;
  const r = replay(a0, a1);
  assert.deepEqual(r.st, s);
});

console.log(`✓ ${passed} tests passed`);
