// 一閃 — CPU（勝ち抜き戦の8人）
import { resolve, legal, evaluate, S, P, F, X, N } from './rules.js';

// ---- 共通の道具 ----------------------------------------------------------

// 1手先読みの零和ゲームを regret matching で近似的に解く（side 視点の混合戦略）
export function equilibrium(st, side, cfg, iters = 220) {
  const A = legal(st, side, cfg), B = legal(st, 1 - side, cfg);
  const M = A.map((a) => B.map((b) => {
    const r = side === 0 ? resolve(st, a, b, cfg) : resolve(st, b, a, cfg);
    return evaluate(r.st, side, cfg);
  }));
  const ra = A.map(() => 0), rb = B.map(() => 0), sa = A.map(() => 0);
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
    A.forEach((_, i) => { ra[i] += ua[i] - va; sa[i] += pa[i]; });
    B.forEach((_, j) => { rb[j] += ub[j] - vb; });
  }
  const tot = sa.reduce((x, y) => x + y, 0);
  const out = {};
  A.forEach((a, i) => { out[a] = sa[i] / tot; });
  return out;
}

// プレイヤーの癖を学ぶモデル。
// 「その状況で合理的な手の配分（均衡）」と実際の手のズレを数え、
// ズレの傾向（全体・直前の手ごと）を今の状況の均衡に掛け合わせて予想する。
export class Model {
  constructor(cfg) {
    this.cfg = cfg;
    this.n = 0;
    this.act = { [S]: 0, [P]: 0, [F]: 0, [X]: 0 };
    this.exp = { [S]: 0, [P]: 0, [F]: 0, [X]: 0 };
    this.cAct = {}; // 直前の手 → 実際
    this.cExp = {}; // 直前の手 → 期待
    this.last = null;
    this.dev = 0;
  }
  observe(st, a) {
    const eq = equilibrium(st, 0, this.cfg, 160);
    const L = this.last;
    if (L !== null && !this.cAct[L]) { this.cAct[L] = { [S]: 0, [P]: 0, [F]: 0, [X]: 0 }; this.cExp[L] = { [S]: 0, [P]: 0, [F]: 0, [X]: 0 }; }
    for (const k in eq) {
      this.exp[k] += eq[k];
      if (L !== null) this.cExp[L][k] += eq[k];
    }
    if (a in this.act) {
      this.act[a] += 1;
      if (L !== null) this.cAct[L][a] += 1;
    }
    this.n++;
    this.last = a;
    let d = 0;
    for (const k in this.act) d += Math.abs(this.act[k] - this.exp[k]);
    this.dev = d / Math.max(1, this.n);
  }
  predict(st, strength = 1) {
    const eq = equilibrium(st, 0, this.cfg, 160);
    const out = {};
    let sum = 0;
    const L = this.last;
    for (const k in eq) {
      let b = Math.pow((this.act[k] + 1) / (this.exp[k] + 1), 1.2 * strength);
      if (L !== null && this.cAct[L]) b *= Math.pow((this.cAct[L][k] + 0.7) / (this.cExp[L][k] + 0.7), 1.0 * strength);
      out[k] = Math.max(1e-4, eq[k]) * b;
      sum += out[k];
    }
    for (const k in out) out[k] /= sum;
    return out;
  }
}

// 古い簡易版（履歴の頻度だけ）。序盤の CPU が使う。
export function predict(hist, st, cfg) {
  const acts = legal(st, 0, cfg);
  const cnt = { [S]: 1, [P]: 1, [F]: 1, [X]: 1 };
  hist.forEach((h) => { if (h.a in cnt) cnt[h.a] += 1; });
  const out = {};
  let sum = 0;
  for (const a of acts) { out[a] = cnt[a]; sum += cnt[a]; }
  for (const a of acts) out[a] /= sum;
  return out;
}

// 予想に対する期待値
export function values(st, cfg, pred) {
  const mine = legal(st, 1, cfg);
  const out = {};
  for (const a of mine) {
    let v = 0;
    for (const b in pred) v += pred[b] * evaluate(resolve(st, Number(b), a, cfg).st, 1, cfg);
    out[a] = v;
  }
  return out;
}

function softmax(vals, temp) {
  const ks = Object.keys(vals);
  const mx = Math.max(...ks.map((k) => vals[k]));
  const out = {};
  let sum = 0;
  for (const k of ks) { out[k] = Math.exp((vals[k] - mx) / temp); sum += out[k]; }
  for (const k of ks) out[k] /= sum;
  return out;
}

function mix(a, b, w) { // a*(1-w) + b*w
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = (a[k] || 0) * (1 - w) + (b[k] || 0) * w;
  return out;
}

function pick(dist, rnd) {
  let r = rnd();
  const ks = Object.keys(dist);
  for (const k of ks) { r -= dist[k]; if (r <= 0) return Number(k); }
  return Number(ks[ks.length - 1]);
}

function only(st, cfg, weights) { // 選べる手だけに絞って正規化
  const acts = legal(st, 1, cfg);
  const out = {};
  let sum = 0;
  for (const a of acts) { out[a] = weights[a] || 0; sum += out[a]; }
  if (sum <= 0) { for (const a of acts) out[a] = 1 / acts.length; return out; }
  for (const a of acts) out[a] /= sum;
  return out;
}

// その手に勝つ手
const BEATS = { [S]: P, [P]: X, [F]: S, [X]: S, [N]: S };

// ---- 8人 ------------------------------------------------------------------
// think(ctx) → 手。ctx = { st, cfg, hist(プレイヤーの手の履歴), model(癖の学習), rnd }
// tell(act, rnd) → { delay(ms), waver(回) }  … 相手に見える「迷い」

const plainTell = (lo, hi, wv) => (act, rnd) => ({ delay: lo + rnd() * (hi - lo), waver: Math.floor(rnd() * (wv + 1)) });

export const ROSTER = [
  {
    id: 'gonroku', name: '足軽 権六', title: '初段',
    quote: '先手必勝！ とにかく斬って斬って斬りまくるべ！',
    tip: '権六はとにかく斬りたがる。「受」で弾き返そう。',
    look: { hat: 'jingasa', scarf: '#6b7d3a', build: 1.0, height: 0.96 },
    timer: 20, tutor: true,
    think({ st, cfg, rnd }) {
      const me = st.p[1];
      if (me.ki >= 2 && rnd() < 0.3) return X;
      return pick(only(st, cfg, { [S]: 0.62, [P]: 0.12, [F]: 0.26 }), rnd);
    },
    tell: plainTell(500, 1300, 1),
  },
  {
    id: 'okata', name: '門番 お堅', title: '二段',
    quote: 'この門、一歩たりとも通しはせぬ。',
    tip: 'お堅は受けてばかり。受に回った相手の前で溜めると気が2つ貯まる。貯めた気で閃を叩き込もう。',
    look: { hat: 'armor', scarf: '#5a5f6b', build: 1.12, height: 0.98 },
    timer: 12,
    think({ st, cfg, hist, rnd }) {
      const me = st.p[1];
      const lastTwoGuard = hist.length >= 2 && hist[hist.length - 1].a === P && hist[hist.length - 2].a === P;
      if (lastTwoGuard && me.ki < cfg.kiMax) return rnd() < 0.7 ? F : P;
      if (me.ki >= 3 && rnd() < 0.35) return X;
      return pick(only(st, cfg, { [P]: 0.58, [S]: 0.17, [F]: 0.25 }), rnd);
    },
    tell: plainTell(700, 1800, 1),
  },
  {
    id: 'gotetsu', name: '豪鉄', title: '三段',
    quote: '溜めて溜めて、一撃で終いよ。小細工は要らん。',
    tip: '豪鉄は気が3つ貯まると必ず閃を撃つ。その瞬間に「斬」で見切れ。',
    look: { hat: 'bald', scarf: '#8a4b2a', build: 1.35, height: 1.04 },
    timer: 12,
    think({ st, cfg, rnd }) {
      const me = st.p[1];
      if (me.ki >= 3) return X;
      return pick(only(st, cfg, { [F]: 0.56, [S]: 0.2, [P]: 0.24 }), rnd);
    },
    tell: plainTell(600, 1500, 2),
  },
  {
    id: 'sayo', name: '燕返しの小夜', title: '四段',
    quote: '同じ手は、二度通じませんよ。',
    tip: '小夜はあなたが前のターンに出した手に「勝つ手」を出してくる。その手にさらに勝つ手で返そう。',
    look: { hat: 'ponytail', scarf: '#2f6f73', build: 0.86, height: 0.95 },
    timer: 12,
    think({ st, cfg, hist, rnd }) {
      const prev = hist.length ? hist[hist.length - 1].a : null;
      if (prev !== null && rnd() < 0.74) {
        let a = BEATS[prev];
        if (a === X && st.p[1].ki < 1) a = F;
        if (legal(st, 1, cfg).includes(a)) return a;
      }
      return pick(equilibrium(st, 1, cfg), rnd);
    },
    tell: plainTell(500, 1400, 1),
  },
  {
    id: 'kage', name: '影法師', title: '五段',
    quote: '……（あなたの影が、ゆらりと立ち上がった）',
    tip: '影法師はあなたが前のターンに出した手を真似る。自分の前の手に勝つ手を出そう。',
    look: { hat: 'hood', scarf: '#2b2b33', build: 1.0, height: 1.0, shadow: true },
    timer: 12,
    think({ st, cfg, hist, rnd }) {
      const prev = hist.length ? hist[hist.length - 1].a : null;
      if (prev !== null && prev !== N && rnd() < 0.78) {
        let a = prev;
        if (a === X && st.p[1].ki < 1) a = S;
        if (a === F && st.p[1].ki >= cfg.kiMax) a = X;
        if (legal(st, 1, cfg).includes(a)) return a;
      }
      return pick(equilibrium(st, 1, cfg), rnd);
    },
    tell: plainTell(900, 1600, 0),
  },
  {
    id: 'tamamo', name: '狐面の玉藻', title: '免許',
    quote: 'ふふ。迷っているのは、どちらかしら？',
    tip: '玉藻は迷った回数で手が決まっている。迷わず即決なら斬、1回で受、2回で溜、3回以上なら閃。',
    look: { hat: 'fox', scarf: '#c8452c', build: 0.9, height: 0.97 },
    timer: 12,
    think({ st, cfg, model, rnd }) {
      const eq = equilibrium(st, 1, cfg);
      const br = softmax(values(st, cfg, model.predict(st, 0.6)), 1.0);
      return pick(mix(eq, br, 0.3), rnd);
    },
    tell(act, rnd) {
      const waver = act === S ? 0 : act === P ? 1 : act === F ? 2 : 3 + Math.floor(rnd() * 2);
      return { delay: 900 + waver * 650 + rnd() * 500, waver };
    },
  },
  {
    id: 'ittetsu', name: '師範代 一徹', title: '皆伝',
    quote: 'お主の癖、手に取るように見えておるぞ。',
    tip: '一徹はあなたの癖を学習して突いてくる。同じ並びを繰り返さないこと。わざと癖を見せて、裏をかくのも手だ。',
    look: { hat: 'topknot-gray', scarf: '#3d4f7a', build: 1.08, height: 1.0, beard: true },
    timer: 12,
    think({ st, cfg, model, rnd }) {
      const eq = equilibrium(st, 1, cfg);
      const br = softmax(values(st, cfg, model.predict(st, 1)), 0.5);
      const w = Math.min(0.75, 0.2 + model.dev * 1.6);
      return pick(mix(eq, br, w), rnd);
    },
    tell: plainTell(700, 2400, 2),
  },
  {
    id: 'mumyo', name: '剣聖 無明', title: '剣聖',
    quote: '剣とは、相手の心を読むこと。……見せてみよ。',
    tip: '無明は隙のない混ぜ方をしつつ、あなたの癖も読む。毎ラウンド気1から始めるので、序盤の閃に注意。',
    look: { hat: 'longhair', scarf: '#e9e1cf', build: 1.0, height: 1.06, robe: true },
    timer: 12, boss: true,
    think({ st, cfg, model, rnd }) {
      const eq = equilibrium(st, 1, cfg, 400);
      const br = softmax(values(st, cfg, model.predict(st, 1.3)), 0.35);
      const w = Math.min(0.85, 0.1 + model.dev * 2.2);
      return pick(mix(eq, br, w), rnd);
    },
    tell: plainTell(800, 2600, 3),
  },
];
