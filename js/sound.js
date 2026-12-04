// 一閃 — 音を鳴らす仕組み（Web Audio）
// ・消音モードでは何も作らない。音の出口（AudioContext）も開かないので、聴いている音楽に触らない
// ・普段モードでは、最初に画面を触った瞬間に出口を開き、効果音を裏で順に作っておく
// ・どの関数も、鳴らせない状態では何もしない（呼ぶ側は気にしなくてよい）
// ・ブラウザから離れて戻ると、音の出口が止まったままになる端末がある（iPhone に多い）。
//   出口が息をしているかを見張り、止まっていたら次に画面を触った瞬間に作り直す。
//   iPhone では「動いている」と言いながら音だけ出ないこともあり、これは見分けられないので、
//   戻ったあと最初に触った瞬間に必ず作り直す。
//   それでも出せない間は呼ぶ側に知らせる（擬音の文字で補ってもらう）
import { CUES, NAMES, render, impulse } from './synth.js';

const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
const dB = (v) => 10 ** (v / 20);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// iPhone・iPad・Safari（中身が WebKit のブラウザ）か。iPhone では Chrome なども中身は同じ
const UA = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
const FRAGILE = /AppleWebKit/.test(UA) && !/Chrome|Chromium|Android/.test(UA);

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
    this.cookT = 0; this.cooking = false;
    // 鳴らしっぱなしの音（風・張り詰めた空気）。want: 望む強さ、src: 鳴っている音源
    this.beds = { amb: { want: 0, src: null }, tense: { want: 0, src: null } };
    this.hushed = false;
    this.touchAt = -1e9;
    this.ran = false; // 音が一度でも出たか
    this.onBlocked = null; // 音を鳴らせない環境だと分かったときに呼ぶ関数（呼ぶ側が入れる）
    this.watchT = 0;
    // 出口の見張り
    this.health = 'ok'; // 'ok' 息をしている／'new' 作ったばかりで未確認／'bad' 止まっている（次に触られたときに作り直す）
    this.stale = false; // 裏から戻ったきり、まだ作り直していない（iPhone など。息をしていても、次に触られたときに作り直す）
    this.alive = false; // いまの出口が一度でも息をしたか
    this.miss = 0; // 続けて「息をしていない」と数えた回数
    this.probe = null; // 前に見たときの { at: 時刻, ct: 出口の中の時刻 }
    this.pulseT = 0; this.backT = [0, 0];
    this.fixAt = -1e9; // 出口を作り直した時刻
    this.fixN = 0; // 続けて作り直した回数（息を吹き返したら 0 に戻す）
    this.tried = false; // 触ってもらって作り直したが、まだ息を確かめられていない
    this.down = false; // 音を出せない状態が続いている（呼ぶ側に知らせてある）
    this.told = false; // そのことを、言葉でも知らせた
    this.downT = 0;
    // 音を出せなくなった（ok = false）・戻った（true）ときに呼ぶ関数（呼ぶ側が入れる）。
    // loud は言葉でも知らせるか。触れば直る見込みのうちは黙って擬音の文字だけ補い、触っても直らなかったときに知らせる
    this.onHealth = null;
    this.trace = null; // 検証用：配列を入れておくと、鳴らそうとした音が記録される
    if (!AC || typeof document === 'undefined') return;
    // ブラウザは「画面を触った瞬間」にしか音の出口を開かせてくれない
    const touch = () => { this.touchAt = performance.now(); this.wake(); };
    for (const ev of ['pointerup', 'touchend', 'mouseup', 'click', 'keydown']) addEventListener(ev, touch, { capture: true, passive: true });
    const back = () => {
      this.probe = null; this.miss = 0; // 離れていた間のことは数えない。戻ってから見張り直す
      for (const t of this.backT) clearTimeout(t);
      const c = this.ctx;
      if (!c) return;
      if (document.hidden) { c.suspend().catch(() => {}); return; } // 裏に回ったら止める（風が鳴り続けないように）
      if (!this.on) return;
      if (FRAGILE) this.stale = true;
      c.resume().catch(() => {});
      // 戻った直後は、いつもより早く確かめる（最初に触られるまでに、止まっているかどうかを知っておきたい）
      this.probe = { at: performance.now(), ct: c.currentTime };
      this.backT = [setTimeout(() => this.pulse(), 270), setTimeout(() => this.pulse(), 540)];
      if (this.health === 'bad') this.sick();
    };
    document.addEventListener('visibilitychange', back);
    addEventListener('pageshow', back);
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

  // 画面を触った処理の中で呼ばれる。出口を開く・再開する・（止まっていたら）作り直す
  wake() {
    if (!this.on) return;
    if (!this.ctx) this.open();
    const c = this.ctx;
    if (!c) {
      // 出口を作れなかった。一度も鳴っていないなら「鳴らせない環境」、鳴っていたなら一時的なもの
      if (this.ran) { this.tried = true; this.sick(); } else this.watch();
      return;
    }
    if (document.hidden) return;
    // 見張りの結論を待たずに、いま分かるなら決める：前に見たときから 0.15 秒たっても中の時刻が進んでいなければ、止まっている
    const p = this.probe;
    if (this.alive && this.health !== 'bad' && p && performance.now() - p.at > 150 && (c.state !== 'running' || c.currentTime - p.ct < 0.02)) this.sick();
    // 止まっているなら作り直す（再開を頼むだけでは直らない端末がある）。
    // iPhone では、裏から戻ったあとの最初の一回は、息をしていても作り直す（音だけ出ない止まり方は見分けられない）
    if ((this.health === 'bad' || this.stale) && this.mend()) return;
    if (c.state === 'running') return;
    c.resume().catch(() => {});
    if (!this.ran) this.watch();
  }

  // 出口を作り直す（作ってある音はそのまま使う）。続けて失敗するときは間隔をあける。作り直したら true
  mend() {
    const now = performance.now();
    if (now - this.fixAt < Math.min(15000, 700 * 2 ** this.fixN)) return false;
    this.fixN++;
    this.refresh();
    return true;
  }

  // 手で入れ直す（もう普段モードのときに「普段」を押した）。たったいま作り直したところなら、そのまま使う
  renew() {
    if (performance.now() - this.fixAt > 500) this.refresh();
  }

  // 出口を作り直す。画面を触った処理の中で呼ぶ
  refresh() {
    if (!this.on) return;
    const old = this.ctx;
    this.drop();
    if (old) this.close(old);
    this.fixAt = performance.now();
    this.tried = true;
    this.open();
    if (!this.ctx) this.sick();
  }

  close(c) {
    try { c.onstatechange = null; c.close().catch(() => {}); } catch (e) { /* noop */ }
  }

  // 出口が息をしているか（動いていて、中の時刻が進んでいるか）を 0.4 秒ごとに確かめる
  pulse() {
    const c = this.ctx;
    if (!this.on || !c || document.hidden) { this.probe = null; return; }
    const now = performance.now(), p = this.probe;
    if (p && now - p.at < 250) return;
    this.probe = { at: now, ct: c.currentTime };
    if (!p) return;
    if (c.state === 'running' && c.currentTime - p.ct > 0.05) { this.well(); return; }
    this.miss++;
    // 触らなくても直ることがあるので、頼むだけ頼む。
    // 「動いている」のに時刻が止まっているときは、いったん止めてから動かし直す
    if (c.state !== 'running') c.resume().catch(() => {});
    else c.suspend().then(() => (this.ctx === c && this.on && !document.hidden ? c.resume() : null)).catch(() => {});
    // 一度も音が出ていないうちは「鳴らせない環境」かどうかを watch() が見る。作ったばかりの出口は、動き出すまで少し待つ
    if (this.ran && this.health !== 'bad' && this.miss >= (this.alive ? 2 : 4)) this.sick();
  }

  // 息をしている
  well() {
    this.health = 'ok'; this.alive = true; this.ran = true;
    this.miss = 0; this.fixN = 0; this.tried = false;
    clearTimeout(this.downT); this.downT = 0;
    if (this.down) {
      const loud = this.told;
      this.down = false; this.told = false;
      if (this.onHealth) this.onHealth(true, loud);
    }
  }

  // 止まっている。しばらく直らなければ、呼ぶ側に知らせる
  sick() {
    this.health = 'bad';
    if (!this.downT && !(this.down && this.told)) this.arm();
  }
  // 2.5 秒たっても息を吹き返さなければ知らせる
  arm(ms = 2500) {
    clearTimeout(this.downT);
    this.downT = setTimeout(() => {
      this.downT = 0;
      if (!this.on || this.health === 'ok') return;
      if (document.hidden) return; // 戻ってきたときに back() が数え直す
      // まだ確かめている途中なら、もう少し待つ（一度も鳴っていないうちは、鳴らせない環境かどうかを watch() が見る）
      if (this.health === 'new') { if (this.ran) this.arm(600); return; }
      const loud = this.tried; // 触ってもらって作り直しても直らなかったときだけ、言葉でも知らせる
      if (this.down && (this.told || !loud)) return;
      this.down = true;
      if (loud) this.told = true;
      if (this.onHealth) this.onHealth(false, loud);
    }, ms);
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
    this.health = 'new'; this.alive = false; this.miss = 0; this.probe = null; this.stale = false;
    if (this.tried) this.arm(); // 作り直したところ：新しい出口が動くかどうかを見てから、だめなら知らせる
    clearInterval(this.pulseT);
    this.pulseT = setInterval(() => this.pulse(), 400);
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
    // 鳴らしっぱなしの音は、残響を通さずに混ぜる
    const amb = ctx.createGain(), tense = ctx.createGain();
    amb.gain.value = 0; tense.gain.value = 0;
    amb.connect(mix); tense.connect(mix);
    this.n = { mix, lp, clip, rev, conv, wet, amb, tense };
    for (const b of Object.values(this.beds)) b.src = null;
    this.hushed = false;
    this.live.clear(); this.last.clear();

    // iPhone：触った処理の中で一度（無音を）鳴らすと、出口が開く
    try {
      const s = ctx.createBufferSource();
      s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      s.connect(ctx.destination);
      s.start(0);
    } catch (e) { /* noop */ }

    try { if (ctx.state !== 'running') ctx.resume().catch(() => {}); } catch (e) { /* noop */ }

    this.prepare();
    for (const name of Object.keys(this.beds)) this.bed(name, this.beds[name].want);
  }

  // 出口につないだものを忘れる（作ってある音は残す）
  drop() {
    clearInterval(this.pulseT);
    for (const t of this.backT) clearTimeout(t);
    this.ctx = null; this.n = null;
    for (const b of Object.values(this.beds)) b.src = null;
    this.live.clear(); this.last.clear();
    this.hushed = false;
  }

  // 消音モードへ：鳴っている音を止め、出口を閉じる
  shut() {
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    clearTimeout(this.cookT); this.cooking = false;
    clearTimeout(this.watchT);
    clearTimeout(this.downT); this.downT = 0; this.down = false; this.told = false; this.tried = false;
    this.ran = false;
    this.health = 'ok'; this.stale = false; this.alive = false; this.miss = 0; this.probe = null; this.fixN = 0; this.fixAt = -1e9;
    const c = this.ctx;
    this.drop();
    if (c) this.close(c);
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) { /* noop */ }
  }

  openHz() { return Math.min(OPEN, this.ctx.sampleRate * 0.45); }

  // ---- 音を作る --------------------------------------------------------------
  prepare() {
    // 音の細かさは最初の出口に合わせて決め、あとで出口を作り直しても作り直さない（違っていても鳴らすときに合わせてくれる）
    if (!this.sr) this.sr = this.ctx.sampleRate;
    const sr = this.sr;
    if (this.ir) this.setIr(this.ir);
    if (this.worker || this.cooking) return; // もう作っている最中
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
    this.cooking = true;
    const step = () => {
      if (!this.on || !this.ctx) { this.cooking = false; return; }
      if (!this.ir) this.keep('@ir', impulse(this.sr), this.sr);
      else {
        const name = ORDER.find((n) => !this.buf.has(n));
        if (!name) { this.cooking = false; return; }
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
    if (name === '@ir') { this.ir = b; this.setIr(b); return; }
    this.buf.set(name, b);
    if (this.beds[name]) this.bed(name, this.beds[name].want);
  }

  // 別の出口で作った音を、いまの出口用に写し直す（そのまま使い回せない環境への備え）
  adopt(b) {
    const nb = this.ctx.createBuffer(b.numberOfChannels, b.length, b.sampleRate);
    for (let i = 0; i < b.numberOfChannels; i++) nb.getChannelData(i).set(b.getChannelData(i));
    return nb;
  }
  // 音源に音を載せる。断られたら写し直して載せる
  load(src, name) {
    const b = this.buf.get(name);
    try { src.buffer = b; } catch (e) { const nb = this.adopt(b); this.buf.set(name, nb); src.buffer = nb; }
  }
  // 残響の型をつなぐ。効果音と違って、出口と同じ細かさでないと受け付けられないので、
  // 作り直した出口の細かさが変わっていたら（イヤホンをつないだ、など）型も作り直す
  setIr(b) {
    const c = this.ctx;
    try {
      if (b.sampleRate !== c.sampleRate) {
        const ch = impulse(c.sampleRate);
        b = c.createBuffer(ch.length, ch[0].length, c.sampleRate);
        ch.forEach((x, i) => b.getChannelData(i).set(x));
        this.ir = b;
      }
      this.n.conv.buffer = b;
    } catch (e) { /* 残響なしで続ける */ }
  }

  // ---- 鳴らす ----------------------------------------------------------------
  // いま鳴らしてよいか。出口がまだ開いていないときは、触った直後だけ予約を受ける
  // （開くのを待っている間の音をためておくと、あとでまとめて鳴ってしまう）
  ok() {
    const c = this.ctx;
    if (!this.on || !c || document.hidden) return false;
    return c.state === 'running' || performance.now() - this.touchAt < 400;
  }

  // name の音を鳴らす。o: { gain: 音量の倍率, rate: 速さ（音程）, pan: 左右 -1〜1, delay: 何秒後か, send: 残響の量,
  //   offset: 音の途中（秒）から鳴らす, fadeIn: 出だしをなめらかにする秒数 }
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
    this.load(src, name);
    src.playbackRate.value = (o.rate || 1) * (cue.jit ? 1 + (Math.random() * 2 - 1) * cue.jit : 1);
    const g = ctx.createGain();
    const vol = dB(cue.g) * (o.gain ?? 1);
    const offset = clamp(o.offset || 0, 0, Math.max(0, src.buffer.duration - 0.02));
    const fadeIn = o.fadeIn ?? (offset > 0 ? 0.015 : 0);
    if (fadeIn > 0) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + fadeIn); } else g.gain.value = vol;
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
    src.start(t, offset);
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
  amb(level, sec = 1.6) { this.bed('amb', level, sec); }
  // 張り詰めた空気（細く鳴る風）。level 0 で消える、1 がいちばん強い
  tense(level, sec = 1.2) { this.bed('tense', level, sec); }

  // 鳴らしっぱなしの音の強さを変える。音がまだ出来ていなければ、出来たときに keep() がもう一度呼ぶ
  bed(name, level, sec = 1.6) {
    const bed = this.beds[name];
    bed.want = level;
    const c = this.ctx, n = this.n;
    if (!this.on || !c || !n) return;
    if (!bed.src && level > 0) {
      if (!this.buf.get(name)) return;
      const s = c.createBufferSource();
      this.load(s, name);
      s.loop = true;
      s.connect(n[name]);
      s.start();
      bed.src = s;
    }
    if (!this.hushed) n[name].gain.setTargetAtTime(dB(CUES[name].g) * level, c.currentTime, sec / 3);
  }

  // 閃の暗転：鳴っている音・残響・風をすっと消す。keep に入れた音だけは鳴らし続ける
  hush(keep = null) {
    const c = this.ctx, n = this.n;
    if (!c || !n) return;
    this.hushed = true;
    const t = c.currentTime;
    for (const v of [...this.live]) if (v !== keep) this.halt(v, 0.025);
    n.wet.gain.setTargetAtTime(0, t, 0.012);
    for (const name of Object.keys(this.beds)) n[name].gain.setTargetAtTime(0, t, 0.02);
  }

  // 残響をすぐ戻し、風は sec 秒かけて戻す
  unhush(sec = 1.5) {
    const c = this.ctx, n = this.n;
    if (!c || !n) return;
    this.hushed = false;
    const t = c.currentTime;
    n.wet.gain.setTargetAtTime(WET, t, 0.004);
    for (const [name, bed] of Object.entries(this.beds)) n[name].gain.setTargetAtTime(bed.src ? dB(CUES[name].g) * bed.want : 0, t, sec / 3);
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
