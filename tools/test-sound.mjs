// 効果音の合成を確かめる: node tools/test-sound.mjs
// 耳で聴く前に機械で分かること（壊れた音・音割れ・途切れ・名前の打ち間違い）を調べる。
import fs from 'node:fs';
import { CUES, NAMES, render, impulse } from '../js/synth.js';

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('NG', label); } };
const chans = (x) => (Array.isArray(x) ? x : [x]);
const stat = (x) => {
  let pk = 0, sum = 0, bad = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]; if (!Number.isFinite(v)) bad++; if (Math.abs(v) > pk) pk = Math.abs(v); sum += v; }
  return { pk, mean: sum / x.length, bad };
};

for (const sr of [44100, 48000]) {
  for (const name of NAMES) {
    const out = chans(render(name, sr));
    const loop = !!CUES[name].loop;
    const sec = out[0].length / sr;
    ok(out.every((c) => c instanceof Float32Array && c.length === out[0].length), `${name}@${sr}: 波形の形式`);
    ok(sec >= 0.05 && sec <= 11, `${name}@${sr}: 長さ ${sec.toFixed(2)}s`);
    const s = out.map(stat);
    ok(s.every((v) => v.bad === 0), `${name}@${sr}: 数値でない値が混じっている`);
    ok(Math.max(...s.map((v) => v.pk)) <= 0.9001 && Math.max(...s.map((v) => v.pk)) > 0.5, `${name}@${sr}: 最大値 ${Math.max(...s.map((v) => v.pk)).toFixed(3)}`);
    ok(s.every((v) => Math.abs(v.mean) < 0.01), `${name}@${sr}: 直流が残っている`);
    if (loop) {
      // つなぎ目：終わりから頭へ戻るときに段差がない
      ok(out.every((c) => Math.abs(c[0] - c[c.length - 1]) < 0.05), `${name}@${sr}: 繰り返しのつなぎ目に段差`);
    } else {
      // 終わりは無音まで消えている（途切れる「プツッ」がない）
      ok(out.every((c) => Math.abs(c[c.length - 1]) < 1e-3 && Math.abs(c[c.length - 2]) < 1e-2), `${name}@${sr}: 終わりが消えきっていない`);
    }
  }
}

// 同じ名前なら毎回同じ音になる（端末ごと・回ごとに音が変わらない）
for (const name of ['cut2', 'clash', 'xhit3', 'ki3', 'amb']) {
  const a = chans(render(name, 44100)), b = chans(render(name, 44100));
  ok(a.every((c, k) => c.every((v, i) => v === b[k][i])), `${name}: 作るたびに違う音になる`);
}

// 鳴らし方の表
ok(NAMES.every((n) => CUES[n]) && Object.keys(CUES).every((n) => NAMES.includes(n)), '音の一覧と、鳴らし方の表が食い違っている');
for (const [n, c] of Object.entries(CUES)) ok(c.g <= 0 && c.g >= -40 && c.send >= 0 && c.send <= 1 && (c.jit || 0) <= 0.1, `${n}: 鳴らし方の値が範囲外`);

// 残響の型
for (const sr of [44100, 48000]) {
  const ir = impulse(sr);
  ok(ir.length === 2 && ir.every((c) => c.length === Math.round(sr * 1.9) && stat(c).bad === 0 && stat(c).pk > 0.1), `残響の型@${sr}`);
  const tail = (c) => Math.max(...c.slice(-Math.round(sr * 0.05)).map(Math.abs));
  ok(ir.every((c) => tail(c) < stat(c).pk * 0.003), `残響の型@${sr}: 終わりが消えきっていない`);
}

// ゲームの中で鳴らしている名前が、すべて実在する
const used = new Set();
for (const f of ['js/fx.js', 'js/main.js', 'js/sound.js']) {
  const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  for (const m of src.matchAll(/sound\.play\(([^,)]+)/g)) {
    const arg = m[1];
    for (const q of arg.matchAll(/'([A-Za-z0-9]+)'/g)) used.add(q[1]);
    if (arg.includes('`ki${')) for (let i = 1; i <= 5; i++) used.add(`ki${i}`);
  }
  for (const m of src.matchAll(/cue: '([A-Za-z0-9]+)'/g)) used.add(m[1]);
  if (f === 'js/sound.js') for (const m of src.matchAll(/'([a-zA-Z0-9]+)'/g)) if (NAMES.includes(m[1])) used.add(m[1]);
}
for (const n of used) ok(NAMES.includes(n), `ゲームが鳴らそうとしている音「${n}」が無い`);
const unused = NAMES.filter((n) => !used.has(n));
ok(unused.length === 0, `作ってあるのに使っていない音: ${unused.join(' ')}`);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
