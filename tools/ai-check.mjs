// CPU の強さと「癖の攻略」が効くかの確認: node tools/ai-check.mjs
import { newMatch, resolve, legal, DEFAULT_CFG as cfg, S, P, F, X } from '../js/rules.js';
import { ROSTER, equilibrium, Model } from '../js/ai.js';

let seed = 99;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const pick = (dist) => { let r = rnd(); for (const k in dist) { r -= dist[k]; if (r <= 0) return Number(k); } return Number(Object.keys(dist).pop()); };
const BEATS = { [S]: P, [P]: X, [F]: S, [X]: S, 4: S };

function play(cpu, playerFn, n = 200) {
  let wins = 0, turns = 0;
  for (let m = 0; m < n; m++) {
    let st = newMatch(cfg);
    const hist = [];
    const model = new Model(cfg);
    if (cpu.boss) st.p[1].ki = 1;
    while (!st.over) {
      const c = cpu.think({ st, cfg, hist, model, rnd });
      const tell = cpu.tell(c, rnd);
      let a = playerFn({ st, hist, cpuAct: c, tell });
      if (!legal(st, 0, cfg).includes(a)) a = legal(st, 0, cfg)[0];
      const r = resolve(st, a, c, cfg);
      hist.push({ a, st });
      model.observe(st, a);
      st = r.st;
      if (cpu.boss && r.ev.roundEnd && !st.over) st.p[1].ki = Math.max(st.p[1].ki, 1);
      turns++;
    }
    if (st.winner === 0) wins++;
  }
  return { rate: wins / n, turns: turns / n };
}

const eqBot = ({ st }) => pick(equilibrium(st, 0, cfg));
const exploits = {
  gonroku: ({ st }) => (st.p[0].ki >= 2 && rnd() < 0.4 ? X : P),
  okata: ({ st }) => (st.p[0].ki >= 3 ? X : F),
  gotetsu: ({ st }) => (st.p[1].ki >= 3 ? S : st.p[0].ki >= 2 && rnd() < 0.3 ? X : rnd() < 0.5 ? S : P),
  sayo: ({ st, hist }) => {
    if (!hist.length) return P;
    let counter = BEATS[hist[hist.length - 1].a];
    let a = BEATS[counter];
    if (a === X && st.p[0].ki < 1) a = F;
    return a;
  },
  kage: ({ st, hist }) => {
    if (!hist.length) return P;
    let a = BEATS[hist[hist.length - 1].a];
    if (a === X && st.p[0].ki < 1) a = rnd() < 0.5 ? F : P;
    return a;
  },
  tamamo: ({ st, tell }) => {
    const guess = tell.waver === 0 ? S : tell.waver === 1 ? P : tell.waver === 2 ? F : X;
    let a = BEATS[guess];
    if (a === X && st.p[0].ki < 1) a = guess === P ? F : S;
    return a;
  },
};

// 癖のある人間っぽいプレイヤー（斬りがち・直前に負けた手を避ける）
const humanish = ({ st, hist }) => {
  const acts = legal(st, 0, cfg);
  const w = { [S]: 0.38, [P]: 0.27, [F]: 0.2, [X]: st.p[0].ki >= 2 ? 0.3 : 0.08 };
  if (hist.length && hist[hist.length - 1].a === S) w[S] += 0.15;
  const d = {}; let sum = 0;
  for (const a of acts) { d[a] = w[a]; sum += w[a]; }
  for (const a of acts) d[a] /= sum;
  return pick(d);
};
console.log('CPU                 | vs 均衡戦略 | vs 攻略法 | vs 癖のある人');
for (const cpu of ROSTER) {
  const a = play(cpu, eqBot);
  const ex = exploits[cpu.id];
  const b = ex ? play(cpu, ex) : null;
  const h = play(cpu, humanish);
  console.log(`${cpu.name.padEnd(10, '　')} | 勝率 ${(a.rate * 100).toFixed(0).padStart(3)}% (${a.turns.toFixed(0)}手) | ${b ? `勝率 ${(b.rate * 100).toFixed(0).padStart(3)}% (${b.turns.toFixed(0)}手)` : '      -       '} | 勝率 ${(h.rate * 100).toFixed(0).padStart(3)}%`);
}
