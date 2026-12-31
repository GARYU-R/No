'use strict';
// 設定と時間倍率（テスト用に TS を小さくできる）
const CFG = { master: 0.8, music: 0.55, sfx: 0.9, mute: false, fx: 1, speed: 28, easy: false, off: 0, pad: 0 };
let TS = 1;
const sleep = ms => new Promise(r => setTimeout(r, ms * TS));

// ---------------- Web Audio：BGMも効果音もすべて生成 ----------------
const AudioSys = (() => {
  let ctx = null, master, musBus, sfxBus, noiseBuf, songBus = null, timer = null, step = 0, nextT = 0, curName = null, cur = null, gridT0 = 0;
  const beatCbs = [];
  const m2f = m => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    try {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
      master = ctx.createGain(); musBus = ctx.createGain(); sfxBus = ctx.createGain();
      musBus.connect(master); sfxBus.connect(master); master.connect(comp); comp.connect(ctx.destination);
      const len = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      apply();
      if (curName) { const n = curName; curName = null; play(n); }
    } catch (e) { ctx = null; }
  }
  function apply() { if (!ctx) return; master.gain.value = CFG.mute ? 0 : CFG.master; musBus.gain.value = CFG.music; sfxBus.gain.value = CFG.sfx; }

  function env(g, t, a, d, peak) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function osc(type, f, t, dur, peak, dest, o) {
    o = o || {};
    const os = ctx.createOscillator(), g = ctx.createGain(); os.type = type; os.frequency.setValueAtTime(Math.max(20, f), t);
    if (o.slide) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + (o.slideT || dur));
    if (o.det) os.detune.value = o.det;
    const a = o.a || 0.005; env(g, t, a, dur, peak);
    if (o.lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.setValueAtTime(o.lp, t); if (o.lpTo) fl.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur); fl.Q.value = o.q || 1; os.connect(fl); fl.connect(g); }
    else os.connect(g);
    g.connect(dest); os.start(t); os.stop(t + dur + a + 0.05);
  }
  function noise(t, dur, peak, dest, o) {
    o = o || {};
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = o.type || 'highpass'; f.frequency.setValueAtTime(o.f || 6000, t);
    if (o.fTo) f.frequency.exponentialRampToValueAtTime(o.fTo, t + dur); f.Q.value = o.q || 0.7;
    env(g, t, o.a || 0.002, dur, peak); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.1);
  }
  // ---- 楽器 ----
  const I = {
    kick(t, b, hard) { osc('sine', hard ? 190 : 140, t, hard ? 0.2 : 0.24, hard ? 1 : 0.8, b, { slide: 42, slideT: 0.09 }); if (hard) { osc('square', 110, t, 0.07, 0.22, b, { slide: 45, lp: 900 }); noise(t, 0.02, 0.25, b, { f: 3000 }); } },
    snare(t, b, v) { noise(t, 0.14, 0.35 * (v || 1), b, { type: 'bandpass', f: 1900 }); osc('triangle', 200, t, 0.08, 0.25 * (v || 1), b, { slide: 120 }); },
    clap(t, b) { for (let i = 0; i < 3; i++) noise(t + i * 0.012, 0.09, 0.22, b, { type: 'bandpass', f: 1400, q: 1.2 }); },
    hat(t, b, open, v) { noise(t, open ? 0.16 : 0.035, (v || 1) * 0.11, b, { f: 8500 }); },
    bass(m, t, dur, b, v) { osc('sawtooth', m2f(m), t, dur, 0.28 * (v || 1), b, { lp: 750, lpTo: 160, q: 4 }); osc('sine', m2f(m), t, dur, 0.2 * (v || 1), b); },
    pluck(m, t, dur, b, v) { osc('sawtooth', m2f(m), t, dur, 0.1 * (v || 1), b, { lp: 3600, lpTo: 500, q: 2 }); },
    piano(m, t, b, v) { const f = m2f(m); osc('triangle', f, t, 1.0, 0.2 * (v || 1), b); osc('sine', f * 2, t, 0.45, 0.06 * (v || 1), b); osc('sine', f * 3, t, 0.2, 0.02 * (v || 1), b); },
    guitar(m, t, dur, b, v) { const f = m2f(m); osc('sawtooth', f, t, dur, 0.075 * (v || 1), b, { lp: 2400, lpTo: 600, q: 1.5 }); osc('square', f * 1.004, t, dur * 0.8, 0.03 * (v || 1), b, { lp: 1800 }); },
    koto(m, t, b, v) { const f = m2f(m); osc('triangle', f * 1.03, t, 1.3, 0.24 * (v || 1), b, { slide: f, slideT: 0.05, a: 0.002 }); osc('sine', f * 2, t, 0.4, 0.07 * (v || 1), b); noise(t, 0.012, 0.07, b, { f: 3500 }); },
    pad(ms, t, dur, b, v) { ms.forEach((m, i) => osc(i % 2 ? 'triangle' : 'sine', m2f(m), t, dur, 0.07 * (v || 1), b, { a: dur * 0.3, det: (i - 1) * 6 })); },
    bell(m, t, b, v) { const f = m2f(m); osc('sine', f, t, 2.6, 0.2 * (v || 1), b, { a: 0.002 }); osc('sine', f * 2.76, t, 1.4, 0.07 * (v || 1), b); osc('sine', f * 5.4, t, 0.6, 0.03 * (v || 1), b); },
    stab(ms, t, b, v) { ms.forEach(m => { osc('sawtooth', m2f(m), t, 0.2, 0.06 * (v || 1), b, { lp: 3200, lpTo: 700, det: 12 }); osc('sawtooth', m2f(m), t, 0.2, 0.06 * (v || 1), b, { lp: 3200, lpTo: 700, det: -12 }); }); },
    acid(m, t, dur, b, cut) { osc('sawtooth', m2f(m), t, dur, 0.13, b, { lp: cut, lpTo: 220, q: 11 }); },
    lead(m, t, dur, b, v) { osc('triangle', m2f(m), t, dur, 0.13 * (v || 1), b, { a: 0.01 }); osc('square', m2f(m), t, dur, 0.035 * (v || 1), b, { lp: 2600, det: 7 }); }
  };

  // ---- 曲（すべてオリジナルのパターン） ----
  const DAILY_CH = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 60], [55, 59, 62, 65]], DAILY_RT = [45, 41, 36, 43], ARP = [0, 2, 1, 3, 2, 1, 3, 2];
  const DAILY_MEL = [[76, 0, 74, 72, 0, 69, 0, 72], [74, 0, 0, 72, 69, 0, 67, 0], [69, 0, 72, 76, 0, 79, 77, 0], [76, 0, 74, 0, 72, 74, 0, 0], [76, 0, 74, 72, 0, 69, 0, 72], [74, 0, 0, 72, 69, 0, 67, 0], [72, 0, 69, 67, 0, 64, 0, 67], [69, 0, 0, 0, 0, 0, 0, 0]];
  function daily(s, t, d, b, quiet) {
    const bar = Math.floor(s / 16), st = s % 16, c = bar % 4, sec = bar % 16;
    if (st % 2 === 0) I.guitar(DAILY_CH[c][ARP[st / 2]] + (quiet ? 0 : 12), t, d * 3, b, quiet ? 0.8 : 1);
    if (st === 0) I.bass(DAILY_RT[c], t, d * 6, b, 0.7); if (st === 10) I.bass(DAILY_RT[c], t, d * 3, b, 0.5);
    if (quiet) { if (st === 0) I.pad(DAILY_CH[c].map(m => m - 12), t, d * 16, b, 0.8); if (st % 2 === 0) { const m = DAILY_MEL[bar % 8][st / 2]; if (m) I.piano(m, t, b, 1); } return; }
    if (sec >= 8 && st % 2 === 0) { const m = DAILY_MEL[sec - 8][st / 2]; if (m) I.piano(m, t, b, 0.9); }
    if (sec >= 4) { if (st === 0 || st === 7 || st === 10) I.kick(t, b); if (st === 4 || st === 12) I.snare(t, b, 0.6); if (st % 2 === 0) I.hat(t, b, false, 0.6); }
  }
  const N_RT = [38, 34, 41, 36], N_CH = [[62, 65, 69], [58, 62, 65], [60, 65, 69], [60, 64, 67]], N_ARP = [0, 1, 2, 1, 0, 2, 1, 2];
  const N_LEAD = [[74, 0, 77, 76, 0, 74, 72, 0], [69, 0, 0, 72, 0, 74, 0, 0], [77, 0, 81, 79, 0, 77, 76, 0], [74, 0, 0, 0, 72, 69, 0, 0]];
  function night(s, t, d, b) {
    const bar = Math.floor(s / 16), st = s % 16, c = bar % 4, sec = bar % 16;
    if (st % 4 === 0) I.kick(t, b); if (st === 4 || st === 12) I.clap(t, b);
    if (st % 4 === 2) I.hat(t, b, true); else if (st % 2 === 1) I.hat(t, b, false, 0.5);
    if (st % 4 !== 0) I.bass(N_RT[c] + (st % 4 === 2 ? 12 : 0), t, d * 0.9, b, 0.75);
    if (sec >= 2) I.pluck(N_CH[c][N_ARP[st % 8]] + 12, t, d * 1.5, b, 0.6 + 0.3 * Math.sin(s / 20));
    if (bar % 2 === 1 && (st === 3 || st === 6 || st === 11 || st === 14)) I.stab(N_CH[c], t, b, 0.6);
    if (sec >= 8 && st % 2 === 0) { const m = N_LEAD[(sec - 8) % 4][st / 2]; if (m) I.lead(m, t, d * 2.5, b); }
  }
  const ACID = [0, 0, 12, 0, 1, 0, 13, 0, 0, 3, 0, 12, 1, 0, 15, 13], B_LEAD = [[76, 0, 76, 79, 0, 77, 76, 0], [72, 0, 71, 0, 76, 0, 0, 0], [76, 0, 76, 79, 0, 83, 81, 0], [79, 0, 77, 0, 76, 0, 0, 0]];
  function battle(s, t, d, b, boss) {
    const bar = Math.floor(s / 16), st = s % 16, sec = bar % 16, root = boss ? 38 : 40;
    const fill = sec % 8 === 7 && st >= 8;
    if (st % 4 === 0 && !fill) I.kick(t, b, true);
    if (fill) I.snare(t, b, 0.4 + (st - 8) * 0.08);
    if (st % 4 !== 0) I.bass(root, t, d * 0.8, b, 0.9);
    if (st % 4 === 2) I.hat(t, b, true, 1.1); else I.hat(t, b, false, 0.5);
    if (sec >= 2) I.acid(root + 12 + ACID[st], t, d * 0.9, b, 500 + 1500 * (0.5 + 0.5 * Math.sin(s / 28)));
    if (sec % 4 === 3 && (st === 0 || st === 3 || st === 6)) I.stab([root + 24, root + 27, root + 31], t, b, 1);
    if (sec >= 8 && st % 2 === 0) { const m = B_LEAD[(sec - 8) % 4][st / 2]; if (m) I.lead(m + (boss ? -2 : 0), t, d * 1.8, b, 0.9); }
    if (boss) { if (st === 0 && bar % 2 === 0) I.pad([62, 65, 69, 74], t, d * 32, b, 1.1); if (st === 0 && bar % 4 === 0) I.bell(50, t, b, 0.8); }
  }
  const Y_SC = [62, 63, 67, 69, 70, 74, 75, 79];
  const Y_K = [[0, -1, -1, 3, -1, -1, 4, -1, 3, -1, -1, -1, 1, -1, 0, -1], [2, -1, -1, -1, 3, -1, -1, 4, -1, -1, 5, -1, 4, -1, 3, -1], [5, -1, -1, 6, -1, -1, 5, -1, 4, -1, 3, -1, -1, -1, 2, -1], [3, -1, 1, -1, 0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]];
  function yura(s, t, d, b, full) {
    const bar = Math.floor(s / 16), st = s % 16, sec = bar % 16;
    const k = Y_K[bar % 4][st]; if (k >= 0) I.koto(Y_SC[k], t, b);
    if (st === 0 && bar % 2 === 0) I.pad(bar % 4 === 2 ? [34, 46, 53, 58] : [38, 50, 57, 62], t, d * 32, b, 1.3);
    if (full || sec >= 4) { if (st === 0 || st === 10) osc('sine', 90, t, 0.25, 0.45, b, { slide: 40, slideT: 0.12 }); if (st === 6 || st === 14) I.hat(t, b, false, 0.5); if ((s * 7) % 13 === 0) osc('sine', 1760, t, 0.04, 0.04, b); }
    if (st === 0 && bar % 4 === 0) I.bell(74, t, b, 0.5);
    if (full && st % 4 === 2) I.pluck(Y_SC[(bar + st) % 5] + 12, t, d * 2, b, 0.35);
  }
  const SONGS = {
    daily: { bpm: 92, fn: (s, t, d, b) => daily(s, t, d, b, false), title: '午後のずれ（日常）' },
    night: { bpm: 126, fn: night, title: '赤いロータリー（夜の街）' },
    battle: { bpm: 150, fn: (s, t, d, b) => battle(s, t, d, b, false), title: '共鳴戦（バトル）' },
    boss: { bpm: 158, fn: (s, t, d, b) => battle(s, t, d, b, true), title: '無音（決戦）' },
    yura: { bpm: 70, fn: (s, t, d, b) => yura(s, t, d, b, false), title: '朱鐘（ユラ）' },
    title: { bpm: 76, fn: (s, t, d, b) => yura(s, t, d, b, true), title: '真夜中の共鳴（タイトル）' },
    ending: { bpm: 78, fn: (s, t, d, b) => daily(s, t, d, b, true), title: '半拍おくれ（エンディング）' }
  };

  function tick() {
    if (!ctx || !cur) return;
    try {
      const d = 60 / cur.bpm / 4;
      if (nextT < ctx.currentTime - 0.3) { const nt = ctx.currentTime + 0.05; gridT0 += nt - nextT; nextT = nt; }
      while (nextT < ctx.currentTime + 0.14) {
        cur.fn(step, nextT, d, songBus);
        if (step % 4 === 0) { const b = step / 4, dl = Math.max(0, (nextT - ctx.currentTime) * 1000); setTimeout(() => beatCbs.forEach(f => { try { f(b); } catch (e) { } }), dl); }
        step++; nextT += d;
      }
    } catch (e) { }
  }
  function play(name) {
    if (name === curName) return; curName = name;
    if (!ctx) return;
    try {
      if (songBus) { const old = songBus; old.gain.setTargetAtTime(0, ctx.currentTime, 0.15); setTimeout(() => { try { old.disconnect(); } catch (e) { } }, 1500); }
      clearInterval(timer); cur = null; songBus = null;
      if (!name || !SONGS[name]) return;
      songBus = ctx.createGain(); songBus.gain.value = 0.0001; songBus.gain.setTargetAtTime(1, ctx.currentTime + 0.1, 0.2); songBus.connect(musBus);
      cur = SONGS[name]; step = 0; nextT = ctx.currentTime + 0.25; gridT0 = nextT; timer = setInterval(tick, 25);
    } catch (e) { }
  }

  // ---- 効果音 ----
  const PF = [1320, 587, 98];
  const S = {
    blip(p) { osc('square', 300 + (p || 0) * 90, ctx.currentTime, 0.03, 0.05, sfxBus, { lp: 2500 }); },
    ui() { osc('triangle', 880, ctx.currentTime, 0.05, 0.12, sfxBus); },
    pick() { const t = ctx.currentTime; osc('triangle', 660, t, 0.07, 0.15, sfxBus); osc('triangle', 990, t + 0.06, 0.12, 0.15, sfxBus); },
    heart() { const t = ctx.currentTime;[784, 988, 1175, 1568].forEach((f, i) => osc('sine', f, t + i * 0.06, 0.25, 0.13, sfxBus)); },
    down() { osc('triangle', 330, ctx.currentTime, 0.25, 0.12, sfxBus, { slide: 180 }); },
    unlock() { const t = ctx.currentTime;[523, 659, 784, 1047, 1319].forEach((f, i) => osc('square', f, t + i * 0.07, 0.2, 0.08, sfxBus, { lp: 3000 })); },
    light(L) { osc('sine', [1400, 700, 240][L], ctx.currentTime, [0.05, 0.09, 0.16][L], [0.1, 0.14, 0.2][L], sfxBus); },
    pitch(P) { osc('triangle', PF[P] * (P === 2 ? 2 : 1), ctx.currentTime, 0.16, 0.16, sfxBus); },
    match() { const t = ctx.currentTime; osc('sine', 1568, t, 0.2, 0.1, sfxBus); osc('sine', 2349, t + 0.04, 0.25, 0.08, sfxBus); },
    slash() { noise(ctx.currentTime, 0.12, 0.3, sfxBus, { type: 'bandpass', f: 7000, fTo: 900, q: 2 }); },
    hit(o) {
      const t = ctx.currentTime, P = o.P, L = o.L, f = PF[P], dur = [0.12, 0.25, 0.5][L], vol = [0.25, 0.34, 0.5][L];
      if (P === 0) { osc('triangle', f, t, dur, vol * 0.7, sfxBus); osc('sine', f * 2, t, dur * 0.7, vol * 0.3, sfxBus); }
      else if (P === 1) { osc('square', f, t, dur, vol * 0.3, sfxBus, { lp: 2400 }); osc('triangle', f / 2, t, dur, vol * 0.5, sfxBus); }
      else { osc('sine', f * 1.7, t, dur, vol, sfxBus, { slide: f * 0.5, slideT: dur * 0.6 }); noise(t, 0.09, vol * 0.5, sfxBus, { type: 'lowpass', f: 420 }); }
      noise(t, 0.05 + L * 0.03, 0.22, sfxBus, { type: 'bandpass', f: [5200, 2500, 900][L] });
      if (o.crit) osc('square', 2200, t, 0.08, 0.1, sfxBus, { slide: 4400 });
      if (o.d === 0) { const bf = f * (P === 2 ? 4 : 1);[1, 1.5, 2, 3].forEach((m, i) => osc('sine', bf * m, t + 0.045 * i, 0.5, 0.1, sfxBus)); }
      else if (o.d === 2) { osc('sawtooth', f * 1.06 * (P === 2 ? 3 : 1), t, 0.3, 0.12, sfxBus, { lp: 4000 }); osc('sawtooth', f * 1.414 * (P === 2 ? 3 : 1), t, 0.3, 0.12, sfxBus, { lp: 4000 }); noise(t, 0.22, 0.16, sfxBus, { type: 'bandpass', f: 3000, q: 6 }); }
    },
    heal() { const t = ctx.currentTime;[659, 880, 1319].forEach((f, i) => osc('sine', f, t + i * 0.05, 0.3, 0.09, sfxBus)); },
    guard() { const t = ctx.currentTime; osc('sine', 1175, t, 0.5, 0.15, sfxBus); osc('sine', 1760, t, 0.5, 0.1, sfxBus); noise(t, 0.1, 0.1, sfxBus, { f: 5000 }); },
    charge() { const t = ctx.currentTime; osc('sawtooth', 80, t, 0.7, 0.2, sfxBus, { slide: 400, lp: 1200, a: 0.3 }); },
    eatk() { const t = ctx.currentTime; osc('sawtooth', 180, t, 0.2, 0.3, sfxBus, { slide: 60, lp: 1500 }); noise(t, 0.15, 0.3, sfxBus, { type: 'lowpass', f: 1200 }); },
    eburst() { const t = ctx.currentTime; osc('sawtooth', 300, t, 0.6, 0.4, sfxBus, { slide: 40, lp: 2500 }); osc('square', 97, t, 0.5, 0.3, sfxBus, { lp: 800 }); noise(t, 0.5, 0.4, sfxBus, { type: 'lowpass', f: 2500, fTo: 200 }); },
    shift() { const t = ctx.currentTime; osc('sine', 500, t, 0.3, 0.15, sfxBus, { slide: 1500 }); osc('sine', 1500, t + 0.1, 0.3, 0.1, sfxBus, { slide: 400 }); },
    jam() { noise(ctx.currentTime, 0.3, 0.25, sfxBus, { type: 'bandpass', f: 2200, q: 9 }); },
    rewind() { const t = ctx.currentTime; osc('triangle', 200, t, 0.35, 0.2, sfxBus, { slide: 1800 }); noise(t, 0.35, 0.15, sfxBus, { type: 'bandpass', f: 600, fTo: 6000, q: 3 }); },
    ko() { const t = ctx.currentTime;[523, 659, 784, 1047, 1319, 1568].forEach((f, i) => { osc('sine', f, t + i * 0.09, 1.2, 0.12, sfxBus); osc('sine', f * 2, t + i * 0.09, 0.6, 0.04, sfxBus); }); },
    shatter() { const t = ctx.currentTime; noise(t, 0.6, 0.4, sfxBus, { f: 2500 }); osc('sawtooth', 200, t, 0.5, 0.2, sfxBus, { slide: 50 }); },
    lose() { const t = ctx.currentTime;[392, 330, 262, 196].forEach((f, i) => osc('triangle', f, t + i * 0.2, 0.5, 0.15, sfxBus)); },
    riser() { const t = ctx.currentTime; osc('sawtooth', 110, t, 1.0, 0.16, sfxBus, { slide: 1760, lp: 3000, a: 0.5 }); noise(t, 1.0, 0.18, sfxBus, { type: 'bandpass', f: 400, fTo: 8000, q: 2, a: 0.6 }); },
    boom() { const t = ctx.currentTime; osc('sine', 160, t, 0.8, 0.8, sfxBus, { slide: 30, slideT: 0.4 }); noise(t, 0.4, 0.4, sfxBus, { type: 'lowpass', f: 900 }); },
    stamp() { const t = ctx.currentTime; osc('square', 220, t, 0.12, 0.25, sfxBus, { lp: 1800 }); noise(t, 0.08, 0.3, sfxBus, { f: 1500 }); },
    bigbell() { const t = ctx.currentTime;[1, 2, 2.76, 4.1, 5.4].forEach((m, i) => osc('sine', 110 * m, t, 3.2 - i * 0.4, 0.3 / (i + 1), sfxBus, { a: 0.003 })); noise(t, 0.05, 0.3, sfxBus, { type: 'lowpass', f: 1500 }); },
    kakutei() { const t = ctx.currentTime;[523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) => { osc('square', f, t + i * 0.05, 0.5, 0.07, sfxBus, { lp: 4000 }); osc('sine', f * 1.5, t + i * 0.05, 0.5, 0.05, sfxBus); }); },
    tap(l) { osc('sine', [1320, 587, 110][l], ctx.currentTime, 0.05, 0.06, sfxBus); },
    miss() { const t = ctx.currentTime; osc('sawtooth', 140, t, 0.16, 0.16, sfxBus, { slide: 70, lp: 900 }); noise(t, 0.1, 0.12, sfxBus, { type: 'bandpass', f: 500, q: 3 }); },
    chime() { const t = ctx.currentTime; osc('sine', 2093, t, 0.6, 0.12, sfxBus); osc('sine', 3136, t + 0.02, 0.5, 0.06, sfxBus); }
  };
  function sfx(name, arg) { if (!ctx || !S[name]) return; try { S[name](arg); } catch (e) { } }
  const running = () => ctx && ctx.state === 'running';
  // いま耳に届いている時刻（出力の遅れを引く）。音が使えないときは普通の時計
  const now = () => running() ? ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) : performance.now() / 1000;
  const grid = () => running() && cur ? { t0: gridT0, beat: 60 / cur.bpm } : { t0: 0, beat: 0.4 };
  function duck(v) { try { if (songBus) songBus.gain.setTargetAtTime(v, ctx.currentTime, 0.12); } catch (e) { } }
  return { init, apply, play, sfx, now, grid, duck, onBeat: f => beatCbs.push(f), songs: () => Object.keys(SONGS).map(k => [k, SONGS[k].title]), cur: () => curName };
})();
