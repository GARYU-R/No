// バランス調整用シミュレーション: node tools/sim.mjs
import { newMatch, resolve, legal, evaluate, cfgWith, S, P, F, X } from '../js/rules.js';

function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1手先読みの零和ゲームを regret matching で近似的に解く
export function solve(st, side, cfg, iters = 300, kiW = 0.45) {
  const A = legal(st, side, cfg), B = legal(st, 1 - side, cfg);
  const M = A.map((a) => B.map((b) => {
    const r = side === 0 ? resolve(st, a, b, cfg) : resolve(st, b, a, cfg);
    return evaluate(r.st, side, cfg, kiW);
  }));
  const ra = new Array(A.length).fill(0), rb = new Array(B.length).fill(0);
  const sa = new Array(A.length).fill(0), sb = new Array(B.length).fill(0);
  const strat = (reg) => {
    const pos = reg.map((r) => Math.max(0, r));
    const sum = pos.reduce((x, y) => x + y, 0);
    return sum > 0 ? pos.map((p) => p / sum) : reg.map(() => 1 / reg.length);
  };
  for (let t = 0; t < iters; t++) {
    const pa = strat(ra), pb = strat(rb);
    const ua = A.map((_, i) => B.reduce((s, _, j) => s + pb[j] * M[i][j], 0));
    const ub = B.map((_, j) => A.reduce((s, _, i) => s - pa[i] * M[i][j], 0));
    const va = ua.reduce((s, u, i) => s + u * pa[i], 0);
    const vb = ub.reduce((s, u, j) => s + u * pb[j], 0);
    for (let i = 0; i < A.length; i++) { ra[i] += ua[i] - va; sa[i] += pa[i]; }
    for (let j = 0; j < B.length; j++) { rb[j] += ub[j] - vb; sb[j] += pb[j]; }
  }
  const tot = sa.reduce((x, y) => x + y, 0);
  return { acts: A, probs: sa.map((x) => x / tot) };
}

function sample(acts, probs, rnd) {
  let r = rnd();
  for (let i = 0; i < acts.length; i++) { r -= probs[i]; if (r <= 0) return acts[i]; }
  return acts[acts.length - 1];
}

function runVariant(label, over, matches = 1500) {
  const kiW = over.kiW ?? 0.45;
  over = { ...over }; delete over.kiW;
  const cfg = cfgWith(over);
  const rnd = rng32(12345);
  const stat = {
    turns: 0, rounds: 0, matches: 0, acts: [0, 0, 0, 0, 0],
    xFinish: 0, comebackChances: 0, comebacks: 0, doubles: 0,
    roundLen: [], deathRounds: 0, matchComeback: 0, matchComebackChances: 0,
  };
  for (let m = 0; m < matches; m++) {
    let st = newMatch(cfg);
    let deficitMax = [0, 0];
    let roundTurns = 0;
    let firstRoundLoser = null;
    let reachedDeath = false;
    while (!st.over) {
      const a0 = sample(...Object.values(solve(st, 0, cfg, 300, kiW)), rnd);
      const a1 = sample(...Object.values(solve(st, 1, cfg, 300, kiW)), rnd);
      const { st: n, ev } = resolve(st, a0, a1, cfg);
      stat.acts[ev.acts[0]]++; stat.acts[ev.acts[1]]++;
      stat.turns++; roundTurns++;
      if (ev.death) reachedDeath = true;
      const hp0 = st.p[0].hp - ev.dmg[0], hp1 = st.p[1].hp - ev.dmg[1];
      deficitMax[0] = Math.max(deficitMax[0], hp1 - hp0);
      deficitMax[1] = Math.max(deficitMax[1], hp0 - hp1);
      if (ev.roundEnd) {
        stat.rounds++;
        stat.roundLen.push(roundTurns);
        if (reachedDeath) stat.deathRounds++;
        if (['xhit', 'guardbreak', 'xclash'].includes(ev.kind)) stat.xFinish++;
        if (ev.double) stat.doubles++;
        if (ev.roundWinner !== null) {
          for (let i = 0; i < 2; i++) {
            if (deficitMax[i] >= 3) {
              stat.comebackChances++;
              if (ev.roundWinner === i) stat.comebacks++;
            }
          }
          if (firstRoundLoser === null) firstRoundLoser = 1 - ev.roundWinner;
        }
        deficitMax = [0, 0];
        roundTurns = 0;
        reachedDeath = false;
      }
      st = n;
    }
    stat.matches++;
    if (firstRoundLoser !== null) {
      stat.matchComebackChances++;
      if (st.winner === firstRoundLoser) stat.matchComeback++;
    }
  }
  const tA = stat.acts.reduce((a, b) => a + b, 0);
  const pct = (x) => (100 * x).toFixed(1) + '%';
  const rl = stat.roundLen.sort((a, b) => a - b);
  const q = (p) => rl[Math.floor(p * (rl.length - 1))];
  const turnsPerMatch = stat.turns / stat.matches;
  console.log(`\n== ${label} ==`);
  console.log(`turns/round ${(stat.turns / stat.rounds).toFixed(2)} (p10 ${q(0.1)} / med ${q(0.5)} / p90 ${q(0.9)})  rounds/match ${(stat.rounds / stat.matches).toFixed(2)}  turns/match ${turnsPerMatch.toFixed(1)}  ≈ ${(turnsPerMatch * 6.5 / 60).toFixed(1)} min @6.5s/turn`);
  console.log(`acts 斬 ${pct(stat.acts[S] / tA)} 受 ${pct(stat.acts[P] / tA)} 溜 ${pct(stat.acts[F] / tA)} 閃 ${pct(stat.acts[X] / tA)} 隙 ${pct(stat.acts[4] / tA)}`);
  console.log(`閃で決着 ${pct(stat.xFinish / stat.rounds)}  死闘に突入 ${pct(stat.deathRounds / stat.rounds)}  相討ち ${pct(stat.doubles / stat.rounds)}`);
  console.log(`3点差から逆転 ${pct(stat.comebacks / Math.max(1, stat.comebackChances))}  1本目を落として逆転勝ち ${pct(stat.matchComeback / Math.max(1, stat.matchComebackChances))}`);
}

const variants = process.argv[2] === 'quick'
  ? [['default', {}]]
  : [
    ['A r2 hp8 bwX1 d9', { riposte: 2, backwaterX: 1, deathTurn: 9 }],
    ['B r2 hp8 bwX1 d10', { riposte: 2, backwaterX: 1, deathTurn: 10 }],
    ['C r2 hp7 bwX1 d9', { riposte: 2, backwaterX: 1, hp: 7, deathTurn: 9 }],
    ['D r2 hp8 bwX1 d10 pk0', { riposte: 2, backwaterX: 1, deathTurn: 10, parryKi: 0 }],
  ];
for (const [label, over] of variants) runVariant(label, over, Number(process.argv[3]) || 800);
