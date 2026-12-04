// 一閃 — 音を鳴らす仕組み（Web Audio）
// ・消音モードでは何も作らない。音の出口（AudioContext）も開かないので、聴いている音楽に触らない
// ・普段モードでは、最初に画面を触った瞬間に出口を開き、効果音を裏で順に作っておく
// ・どの関数も、鳴らせない状態では何もしない（呼ぶ側は気にしなくてよい）
import { CUES, NAMES, render, impulse } from './synth.js';

const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
const dB = (v) => 10 ** (v / 20);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 作る順：すぐ要る操作音 → 勝負の始まり → それ以外
const FIRST = ['tap', 'modeOn', 'confirm', 'select', 'lock', 'tick', 'banner', 'clack', 'hajime', 'ready', 'flip', 'reveal', 'step', 'amb'];
const ORDER = [...FIRST, ...NAMES.filter((n) => !FIRST.includes(n))];
// まだ出来ていなくても、その場で作ってよい短い音（長い音をその場で作ると画面が一瞬止まる）
const QUICK = new Set(['tap', 'modeOn', 'confirm', 'select', 'lock', 'tick', 'flip', 'reveal', 'ready', 'step', 'drop', 'oppLock']);

const MASTER = 1.4; // 全体の音量
const WET = 2; // 残響の戻り（残響の部品は入力をかなり小さくして返すので、1 より大きくてよい）
const SPAN = 2; // 音割れ止めが受け止める大きさ（±SPAN を ±1 に丸める）
const OPEN = 18000; // こもらせていないときの上限（Hz）

// 音割れ止め：0.7 までは素通し、そこから先をなめらかに丸めて 1 を超えさせない
function softCurve(n = 2049) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * SPAN, a = Math.abs(x);
    c[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3));
  }
  return c;
}

class Sound {
  constructor() {
    this.available = !!AC;
    this.on = false; // 普段モード（音あり）か
    this.ctx = null;
    this.n = null; // つないである部品
    this.sr = 0; // 作ってある音の細かさ（Hz）
    this.buf = new Map(); // 名前 → 出来上がった音
    this.ir = null; // 残響の型
    this.live = new Set(); // 鳴っている音
    this.last = new Map(); // 名前 → 最後に鳴らした時刻（重なりよけ）
    this.worker = null;
    this.cookT = 0;
    this.ambWant = 0; this.ambSrc = null;
    this.hushed = false;
    this.touchAt = -1e9;
    this.ran = false; // 出口が一度でも開いたか
    this.onBlocked = null; // 音を鳴らせない環境だと分かったときに呼ぶ関数（呼ぶ側が入れる）
    this.watchT = 0;
    this.trace = null; // 検証用：配列を入れておくと、鳴らそうとした音が記録される
    if (!AC || typeof document === 'undefined') return;
    // ブラウザは「画面を触った瞬間」にしか音の出口を開かせてくれない
    const touch = () => { this.touchAt = performance.now(); this.wake(); };
    for (const ev of ['pointerup', 'touchend', 'mouseup', 'click', 'keydown']) addEventListener(ev, touch, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      const c = this.ctx;
      if (!c) return;
      if (document.hidden) c.suspend().catch(() => {}); // 裏に回ったら止める（風が鳴り続けないように）
      else if (this.on) c.resume().catch(() => {});
    });
  }

  // モードの切り替え。画面を触った処理の中から呼ぶ。
  // 起動時（まだ誰も触っていない）は now = false で呼び、最初に触られた瞬間に出口を開く
  set(on, now = true) {
    on = !!on && this.available;
    if (on === this.on) return;
    this.on = on;
    if (!on) this.shut();
    else if (now) this.wake();
  }

  wake() {
    if (!this.on) return;
    if (!this.ctx) this.open();
    const c = this.ctx;
    if (c && c.state === 'running') { this.ran = true; return; }
    if (c && !document.hidden) c.resume().catch(() => {});
    if (!this.ran) this.watch();
  }

  // 触ってもらったのに出口が開かない＝この環境では音を鳴らせない。
  // 普段モードのままだと「音も擬音の文字もない」状態になるので、呼ぶ側に知らせて消音モードへ戻してもらう。
  // 一度でも開いたことがあれば、あとで止まっても一時的なもの（電話・裏に回した）なので知らせない
  watch() {
    clearTimeout(this.watchT);
    this.watchT = setTimeout(() => {
      if (!this.on || this.ran || document.hidden) return;
      if (this.ctx && this.ctx.state === 'running') { this.ran = true; return; }
      if (this.onBlocked) this.onBlocked();
    }, 1500);
  }

  open() {
    let ctx;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) {
      try { ctx = new AC(); } catch (e2) { return; }
    }
    this.ctx = ctx;
    this.ran = ctx.state === 'running';
    ctx.onstatechange = () => { if (this.ctx === ctx && ctx.state === 'running') this.ran = true; };
    // iPhone：ほかのアプリの音楽を止めずに重ねて鳴らす種類の音だと伝える（本体のマナーモードにも従う）
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { /* noop */ }

    // 各音 → mix → こもり → 低音の底を切る → 音割れ止め → 出口
    //   └→ rev → 残響 → wet ┘      風 → air ┘
    // 音量をならす圧縮はかけない（大技も小技も同じ大きさに聞こえて、当たりの鋭さが鈍るため）
    const mix = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = this.openHz(); lp.Q.value = 0.6;
    const hp = ctx.createBiquadFilter(); // 聞こえないほど低い音は、音割れ止めの余裕を食うだけなので切る
    hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = 0.7;
    const pre = ctx.createGain();
    pre.gain.value = MASTER / SPAN;
    const clip = ctx.createWaveShaper();
    clip.curve = softCurve();
    mix.connect(lp); lp.connect(hp); hp.connect(pre); pre.connect(clip); clip.connect(ctx.destination);
    const rev = ctx.createGain();
    const conv = ctx.createConvolver();
    const wet = ctx.createGain();
    wet.gain.value = WET;
    rev.connect(conv); conv.connect(wet); wet.connect(mix);
    const air = ctx.createGain();
    air.gain.value = 0;
    air.connect(mix);
    this.n = { mix, lp, clip, rev, conv, wet, air };
    this.ambSrc = null; this.hushed = false;
    this.live.clear(); this.last.clear();

    // iPhone：触った処理の中で一度（無音を）鳴らすと、出口が開く
    try {
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      s.connect(ctx.destination);
      s.start(0);
    } catch (e) { /* noop */ }

    this.prepare();
    if (this.ambWant > 0) this.amb(this.ambWant);
  }

  // 消音モードへ：鳴っている音を止め、出口を閉じる
  shut() {
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    clearTimeout(this.cookT);
    clearTimeout(this.watchT);
    this.ran = false;
    const c = this.ctx;
    this.ctx = null; this.n = null; this.ambSrc = null;
    this.live.clear(); this.last.clear();
    if (c) c.close().catch(() => {});
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) { /* noop */ }
  }

  openHz() { return Math.min(OPEN, this.ctx.sampleRate * 0.45); }

  // ---- 音を作る --------------------------------------------------------------
  prepare() {
    const sr = this.ctx.sampleRate;
    if (sr !== this.sr) { this.sr = sr; this.buf.clear(); this.ir = null; }
    if (this.ir) this.n.conv.buffer = this.ir;
    const need = ORDER.filter((n) => !this.buf.has(n));
    if (!this.ir) need.unshift('@ir');
    if (!need.length) return;
    // 別スレッドで作る（画面を止めない）。使えない環境では、この場で少しずつ作る
    try {
      const w = new Worker(new URL('./synth-worker.js', import.meta.url), { type: 'module' });
      let got = 0;
      const fail = () => {
        clearTimeout(dog);
        if (this.worker !== w) return;
        w.terminate(); this.worker = null;
        this.cook();
      };
      const dog = setTimeout(() => { if (!got) fail(); }, 4000);
      w.onmessage = (e) => {
        got++;
        if (this.worker !== w) return;
        if (e.data.done) { w.terminate(); this.worker = null; return; }
        this.keep(e.data.name, e.data.ch, e.data.sr);
      };
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); fail(); };
      this.worker = w;
      w.postMessage({ sr, names: need });
    } catch (e) {
      this.worker = null;
      this.cook();
    }
  }

  cook() {
    clearTimeout(this.cookT);
    const step = () => {
      if (!this.on || !this.ctx) return;
      if (!this.ir) this.keep('@ir', impulse(this.sr), this.sr);
      else {
        const name = ORDER.find((n) => !this.buf.has(n));
        if (!name) return;
        this.make(name);
      }
      this.cookT = setTimeout(step, 50);
    };
    this.cookT = setTimeout(step, 50);
  }

  make(name) {
    const sr = CUES[name].half ? Math.round(this.sr / 2) : this.sr;
    const x = render(name, sr);
    this.keep(name, Array.isArray(x) ? x : [x], sr);
  }

  keep(name, ch, sr) {
    const c = this.ctx;
    if (!c) return;
    const b = c.createBuffer(ch.length, ch[0].length, sr);
    ch.forEach((x, i) => b.getChannelData(i).set(x));
    if (name === '@ir') { this.ir = b; this.n.conv.buffer = b; return; }
    this.buf.set(name, b);
    if (name === 'amb' && this.ambWant > 0) this.amb(this.ambWant);
  }

  // ---- 鳴らす ----------------------------------------------------------------
  // いま鳴らしてよいか。出口がまだ開いていないときは、触った直後だけ予約を受ける
  // （開くのを待っている間の音をためておくと、あとでまとめて鳴ってしまう）
  ok() {
    const c = this.ctx;
    if (!this.on || !c || document.hidden) return false;
    return c.state === 'running' || performance.now() - this.touchAt < 400;
  }

  // name の音を鳴らす。o: { gain: 音量の倍率, rate: 速さ（音程）, pan: 左右 -1〜1, delay: 何秒後か, send: 残響の量 }
  // 返り値は { stop(fade) }。鳴らせなかったときは null
  play(name, o = {}) {
    const can = this.ok();
    if (this.trace) this.trace.push({ at: Math.round(performance.now()), name, can, ...o });
    if (!can) return null;
    const cue = CUES[name], ctx = this.ctx;
    const t = ctx.currentTime + (o.delay || 0);
    const key = `${name}@${Math.round((o.rate || 1) * 4)}`; // 音程を大きく変えたものは別の音として扱う
    const prev = this.last.get(key);
    if (prev !== undefined && Math.abs(t - prev) < 0.025) return null; // 同じ音が同時に重なると濁る
    let buf = this.buf.get(name);
    if (!buf && QUICK.has(name)) { this.make(name); buf = this.buf.get(name); }
    if (!buf) return null;
    this.last.set(key, t);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (o.rate || 1) * (cue.jit ? 1 + (Math.random() * 2 - 1) * cue.jit : 1);
    const g = ctx.createGain();
    g.gain.value = dB(cue.g) * (o.gain ?? 1);
    src.connect(g);
    const nodes = [src, g];
    let tail = g;
    if (o.pan && ctx.createStereoPanner) {
      tail = ctx.createStereoPanner();
      tail.pan.value = clamp(o.pan, -1, 1);
      g.connect(tail);
      nodes.push(tail);
    }
    tail.connect(this.n.mix);
    const send = o.send ?? cue.send;
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      tail.connect(s); s.connect(this.n.rev);
      nodes.push(s);
    }
    const v = { name, src, g, nodes, stop: (fade) => this.halt(v, fade) };
    src.onended = () => { this.live.delete(v); for (const x of nodes) { try { x.disconnect(); } catch (e) { /* noop */ } } };
    this.live.add(v);
    src.start(t);
    return v;
  }

  halt(v, fade = 0.06) {
    const c = this.ctx;
    if (!c || !this.live.has(v)) return;
    const t = c.currentTime;
    try {
      v.g.gain.cancelScheduledValues(t);
      v.g.gain.setValueAtTime(v.g.gain.value, t);
      v.g.gain.linearRampToValueAtTime(0, t + fade);
      v.src.stop(t + fade + 0.02);
    } catch (e) { /* noop */ }
  }

  // 鳴っている音・予約した音をすべて止める（勝負を途中でやめたとき）。こもり・無音の仕掛けも戻す
  stopAll(fade = 0.08) {
    for (const v of [...this.live]) this.halt(v, fade);
    this.last.clear();
    this.clear(0.05);
    if (this.hushed) this.unhush(0.5);
  }

  // ---- 場の空気 --------------------------------------------------------------
  // 風。level 0 で止む、1 がふつう
  amb(level, sec = 1.6) {
    this.ambWant = level;
    const c = this.ctx, n = this.n;
    if (!this.on || !c || !n) return;
    if (!this.ambSrc && level > 0) {
      const b = this.buf.get('amb');
      if (!b) return; // 出来上がったら keep() がもう一度呼ぶ
      const s = c.createBufferSource();
      s.buffer = b; s.loop = true;
      s.connect(n.air);
      s.start();
      this.ambSrc = s;
    }
    if (!this.hushed) n.air.gain.setTargetAtTime(dB(CUES.amb.g) * level, c.currentTime, sec / 3);
  }

  // 閃の暗転：鳴っている音・残響・風をすっと消す
  hush() {
    const c = this.ctx, n = this.n;
    if (!c || !n) return;
    this.hushed = true;
    const t = c.currentTime;
    for (const v of [...this.live]) this.halt(v, 0.04);
    n.wet.gain.setTargetAtTime(0, t, 0.012);
    n.air.gain.setTargetAtTime(0, t, 0.02);
  }

  // 残響をすぐ戻し、風は sec 秒かけて戻す
  unhush(sec = 1.5) {
    const c = this.ctx, n = this.n;
    if (!c || !n) return;
    this.hushed = false;
    const t = c.currentTime;
    n.wet.gain.setTargetAtTime(WET, t, 0.004);
    n.air.gain.setTargetAtTime(this.ambSrc ? dB(CUES.amb.g) * this.ambWant : 0, t, sec / 3);
  }

  // 決着のスロー：全体をこもらせる（水の中のように）
  muffle(hz = 1000, sec = 0.4) { this.sweep(hz, sec); }
  // こもりを晴らす
  clear(sec = 0.03) { this.sweep(0, sec); }
  sweep(hz, sec) {
    const c = this.ctx, n = this.n;
    if (!c || !n) return;
    const f = n.lp.frequency, t = c.currentTime;
    try {
      f.cancelScheduledValues(t);
      f.setValueAtTime(clamp(f.value, 40, this.openHz()), t);
      f.exponentialRampToValueAtTime(hz || this.openHz(), t + sec);
    } catch (e) { /* noop */ }
  }
}

export const sound = new Sound();
