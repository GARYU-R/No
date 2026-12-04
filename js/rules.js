// 一閃 — ルールエンジン（純粋関数・決定的）
// ブラウザ（ES module）と Node（シミュレーション/テスト）の両方で使う。

export const S = 0; // 斬  : 溜・閃・隙に勝つ / 受に負ける / 斬同士は相打ち
export const P = 1; // 受  : 斬を弾いて反撃 / 閃に崩される
export const F = 2; // 溜  : 気を溜める / 斬・閃をくらうと大ダメージ
export const X = 3; // 閃  : 気を全部使う大技。受・溜を叩き斬る / 斬に見切られる
export const N = 4; // 隙  : 時間切れ（何もしない）

export const ACTS = [S, P, F, X];
export const NAME = ['斬', '受', '溜', '閃', '隙'];

export const DEFAULT_CFG = Object.freeze({
  hp: 8,            // 体力
  kiMax: 5,         // 気の上限
  wins: 2,          // 先取本数
  xDmg: [0, 2, 3, 5, 6, 8], // 閃の威力（使った気の量ごと）
  strike: 1,        // 斬の相打ちダメージ
  riposte: 2,       // 受で弾いたときの反撃ダメージ
  counter: 2,       // 溜め・隙に斬が入ったとき（会心）
  interrupt: 2,     // 閃の出がかりを斬で潰したとき（見切り）
  parryKi: 1,       // 受で弾くと気が増える
  guardCharge: 1,   // 相手が受に回っている間に溜めると、さらに気+1
  backwater: 3,     // 体力がこれ以下で「背水」：溜めの効果が倍
  backwaterX: 1,    // 背水中は閃の威力がこれだけ上がる
  deathTurn: 10,    // このターン以降は「死闘」：全ダメージ+1
  loserKi: 1,       // ラウンドを落とした側は次のラウンドを気+1で始める
});

export function cfgWith(over = {}) {
  return Object.freeze({ ...DEFAULT_CFG, ...over });
}

export function newMatch(cfg = DEFAULT_CFG) {
  return {
    round: 1,
    turn: 1, // ラウンド内のターン番号（1始まり）
    total: 0, // 試合全体で解決済みのターン数
    p: [mkFighter(cfg, 0), mkFighter(cfg, 0)],
    over: false,
    winner: null,
    streak: [0, 0], // 連続で読み勝ちした回数（演出・記録用）
  };
}

function mkFighter(cfg, ki) {
  return { hp: cfg.hp, ki, wins: 0 };
}

export function clone(st) {
  return {
    ...st,
    p: [{ ...st.p[0] }, { ...st.p[1] }],
    streak: [...st.streak],
  };
}

// 選べる手（UI・CPU用）
export function legal(st, side, cfg = DEFAULT_CFG) {
  const f = st.p[side];
  const out = [S, P];
  if (f.ki < cfg.kiMax) out.push(F);
  if (f.ki >= 1) out.push(X);
  return out;
}

export function isBackwater(f, cfg = DEFAULT_CFG) {
  return f.hp <= cfg.backwater;
}

export function isDeath(st, cfg = DEFAULT_CFG) {
  return st.turn >= cfg.deathTurn;
}

export function xPower(ki, cfg = DEFAULT_CFG) {
  return cfg.xDmg[Math.max(0, Math.min(ki, cfg.xDmg.length - 1))];
}

function xDamage(f, cfg) {
  return xPower(f.ki, cfg) + (isBackwater(f, cfg) ? cfg.backwaterX : 0);
}

function effective(act, f, cfg) {
  if (act === X && f.ki < 1) return N;
  if (act === F && f.ki >= cfg.kiMax) return N;
  if (act !== S && act !== P && act !== F && act !== X) return N;
  return act;
}

// A（side0視点）と B の1回のぶつかり合い。
// 戻り値: { d:[A被ダメ,B被ダメ], g:[A気増,B気増], s:[A気消費,B気消費], kind, win }
// win: +1 = Aの読み勝ち / -1 = Bの読み勝ち / 0 = 互角
function clash(a, b, fa, fb, cfg) {
  const r = { d: [0, 0], g: [0, 0], s: [0, 0], kind: 'calm', win: 0 };
  const gain = (f, bonus = 0) => Math.min(cfg.kiMax - f.ki, (isBackwater(f, cfg) ? 2 : 1) + bonus);

  // 片側だけで決まるものを先に正規化するため、(a,b) を分岐で全列挙する
  if (a === S && b === S) { r.d = [cfg.strike, cfg.strike]; r.kind = 'trade'; return r; }
  if (a === P && b === P) { r.kind = 'standoff'; return r; }
  if (a === F && b === F) { r.g = [gain(fa), gain(fb)]; r.kind = 'bothcharge'; return r; }
  if (a === N && b === N) { r.kind = 'calm'; return r; }
  if (a === X && b === X) {
    r.s = [fa.ki, fb.ki];
    if (fa.ki === fb.ki) { r.d = [1, 1]; r.kind = 'xeven'; return r; }
    const hi = fa.ki > fb.ki ? 0 : 1;
    const dmg = Math.max(1, xDamage(hi === 0 ? fa : fb, cfg) - xDamage(hi === 0 ? fb : fa, cfg));
    r.d[1 - hi] = dmg;
    r.kind = 'xclash';
    r.win = hi === 0 ? 1 : -1;
    return r;
  }

  // ここから先は a !== b。B視点のものは入れ替えて再利用する。
  const swap = () => {
    const q = clash(b, a, fb, fa, cfg);
    return { d: [q.d[1], q.d[0]], g: [q.g[1], q.g[0]], s: [q.s[1], q.s[0]], kind: q.kind, win: q.win === 0 ? 0 : -q.win };
  };

  if (a === S) {
    if (b === P) { r.d = [cfg.riposte, 0]; r.g = [0, Math.min(cfg.parryKi, cfg.kiMax - fb.ki)]; r.kind = 'parry'; r.win = -1; return r; }
    if (b === F) { r.d = [0, cfg.counter]; r.kind = 'counter'; r.win = 1; return r; }
    if (b === X) { r.d = [0, cfg.interrupt]; r.s = [0, fb.ki]; r.kind = 'interrupt'; r.win = 1; return r; }
    if (b === N) { r.d = [0, cfg.counter]; r.kind = 'punish'; r.win = 1; return r; }
  }
  if (a === P) {
    if (b === S) return swap();
    if (b === F) { r.g = [0, gain(fb, cfg.guardCharge)]; r.kind = 'charge'; return r; }
    if (b === X) { r.d = [xDamage(fb, cfg), 0]; r.s = [0, fb.ki]; r.kind = 'guardbreak'; r.win = -1; return r; }
    if (b === N) { r.kind = 'standoff'; return r; }
  }
  if (a === F) {
    if (b === S || b === P) return swap();
    if (b === X) { r.d = [xDamage(fb, cfg), 0]; r.s = [0, fb.ki]; r.kind = 'xhit'; r.win = -1; return r; }
    if (b === N) { r.g = [gain(fa), 0]; r.kind = 'charge'; return r; }
  }
  if (a === X) {
    if (b === S || b === P || b === F) return swap();
    if (b === N) { r.d = [0, xDamage(fa, cfg)]; r.s = [fa.ki, 0]; r.kind = 'xhit'; r.win = 1; return r; }
  }
  if (a === N) return swap();
  return r;
}

// 1ターンを解決する。st は変更しない。
// 戻り値: { st: 次の状態, ev: 演出用の出来事 }
export function resolve(st, a0, a1, cfg = DEFAULT_CFG) {
  if (st.over) return { st, ev: null };
  const f0 = st.p[0], f1 = st.p[1];
  const acts = [effective(a0, f0, cfg), effective(a1, f1, cfg)];
  const c = clash(acts[0], acts[1], f0, f1, cfg);
  const death = isDeath(st, cfg);
  const backwater = [isBackwater(f0, cfg), isBackwater(f1, cfg)];
  const kiBefore = [f0.ki, f1.ki];
  const hpBefore = [f0.hp, f1.hp];
  const dmg = c.d.map((d) => (d > 0 && death ? d + 1 : d));

  const n = clone(st);
  for (let i = 0; i < 2; i++) {
    const f = n.p[i];
    f.ki = Math.max(0, Math.min(cfg.kiMax, f.ki - c.s[i] + c.g[i]));
    f.hp = Math.max(0, f.hp - dmg[i]);
  }
  n.total = st.total + 1;

  // 読み勝ちの連続
  if (c.win > 0) { n.streak = [st.streak[0] + 1, 0]; }
  else if (c.win < 0) { n.streak = [0, st.streak[1] + 1]; }
  else { n.streak = [...st.streak]; }

  const ko = [n.p[0].hp <= 0, n.p[1].hp <= 0];
  const ev = {
    acts,
    kind: c.kind,
    win: c.win, // +1: side0 / -1: side1
    dmg,
    gain: c.g,
    spent: c.s,
    kiBefore,
    hpBefore,
    death,
    backwater,
    streak: [...n.streak],
    round: st.round,
    turn: st.turn,
    ko,
    roundEnd: false,
    roundWinner: null,
    double: false,
    matchEnd: false,
    matchWinner: null,
  };

  if (ko[0] || ko[1]) {
    ev.roundEnd = true;
    let loser = null;
    if (ko[0] && ko[1]) {
      ev.double = true;
    } else {
      const w = ko[0] ? 1 : 0;
      ev.roundWinner = w;
      n.p[w].wins += 1;
      loser = 1 - w;
      if (n.p[w].wins >= cfg.wins) {
        n.over = true;
        n.winner = w;
        ev.matchEnd = true;
        ev.matchWinner = w;
      }
    }
    if (!n.over) {
      n.round += 1;
      n.turn = 1;
      for (let i = 0; i < 2; i++) {
        n.p[i].hp = cfg.hp;
        n.p[i].ki = i === loser ? Math.min(cfg.kiMax, cfg.loserKi) : 0;
      }
      n.streak = [0, 0];
    }
  } else {
    n.turn = st.turn + 1;
  }
  return { st: n, ev };
}

// 両者の手の列から試合を再現する（通信対戦で使う）。
export function replay(acts0, acts1, cfg = DEFAULT_CFG) {
  let st = newMatch(cfg);
  const evs = [];
  const len = Math.min(acts0.length, acts1.length);
  for (let i = 0; i < len && !st.over; i++) {
    const r = resolve(st, acts0[i], acts1[i], cfg);
    st = r.st;
    evs.push(r.ev);
  }
  return { st, evs };
}

// 状況評価（CPU・シミュレーション用）。side 視点。
export function evaluate(st, side, cfg = DEFAULT_CFG, kiW = 0.45) {
  const me = st.p[side], op = st.p[1 - side];
  if (st.over) return st.winner === side ? 100 : -100;
  const wins = (me.wins - op.wins) * 14;
  const hp = (me.hp - op.hp) * 1.0;
  const ki = (xPower(me.ki, cfg) - xPower(op.ki, cfg)) * kiW;
  return wins + hp + ki;
}
