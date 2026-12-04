// 効果音を別スレッドで作る（作っている間も画面を止めないため）
// 受け取る: { sr, names }  返す: 1つ出来るごとに { name, ch, sr }、最後に { done: true }
import { CUES, render, impulse } from './synth.js';

onmessage = (e) => {
  const { sr, names } = e.data;
  for (const name of names) {
    let rate = sr, ch;
    if (name === '@ir') ch = impulse(sr);
    else {
      if (CUES[name].half) rate = Math.round(sr / 2);
      const x = render(name, rate);
      ch = Array.isArray(x) ? x : [x];
    }
    postMessage({ name, ch, sr: rate }, ch.map((c) => c.buffer));
  }
  postMessage({ done: true });
};
