// 音まわりを実際に操作して確かめる: node tools/e2e-sound.cjs [出力フォルダ]
//  1. 消音モード … 音の出口（AudioContext）を一度も開かない。擬音の文字が出る
//  2. 普段モード … 音が鳴る。擬音の文字は出ない。筋書きどおりの勝負で、決めた音がすべて鳴る
//  3. モードは保存される。開き直したあとも、最初に触るまで音の出口を開かない
//  4. 音を作っている間に画面が止まらない（遅い端末を想定）
//  5. 音を鳴らせない環境では、消音モードに戻って知らせる
// 鳴った音は録音して、WAV と時間軸の画像（どの瞬間にどの音が鳴ったか）を出力フォルダに書き出す。
const { chromium, devices } = require('playwright');
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const out = process.argv[2] || path.join(__dirname, '..', 'shots');
fs.mkdirSync(out, { recursive: true });
const port = 18100 + Math.floor(Math.random() * 100);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [S, P, F, X, N] = [0, 1, 2, 3, 4];
const KANJI = ['斬', '受', '溜', '閃', '隙'];
let fails = 0;
const check = (ok, label, extra = '') => { console.log(`${ok ? 'OK ' : 'NG '} ${label}${extra ? '  ' + extra : ''}`); if (!ok) fails++; };

(async () => {
  const srv = spawn('node', [path.join(__dirname, 'devserver.cjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok) => srv.stdout.once('data', ok));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  // 音の出口が何回作られたかを数える
  await ctx.addInitScript(() => {
    const A = window.AudioContext;
    window.__ac = 0;
    if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); window.__ac++; } };
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  const url = `http://localhost:${port}/?debug=1&broker=ws://localhost:${port}/mqtt`;
  const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') });
  const snd = () => page.evaluate(() => { const s = window.__issen.sound; return { on: s.on, ctx: s.ctx ? s.ctx.state : null, made: window.__ac, bufs: s.buf.size, ono: window.__issen.stage.ono, live: s.live.size }; });

  // 描き文字を記録する（筆文字かどうかも）
  const watchTexts = () => page.evaluate(() => {
    const s = window.__issen.stage;
    window.__texts = [];
    if (s.__add) return;
    s.__add = s.add;
    s.add = (it) => { if (it.kind === 'text') window.__texts.push({ text: it.text, brush: it.font === 'brush' }); return s.__add(it); };
  });
  const texts = () => page.evaluate(() => window.__texts.splice(0));

  const state = () => page.evaluate(() => {
    const b = window.__issen.battle;
    return b ? { round: b.st.round, turn: b.st.turn, hp: b.st.p.map((p) => p.hp), ki: b.st.p.map((p) => p.ki), wins: b.st.p.map((p) => p.wins), idx: b.idx, over: b.st.over, waiting: !!b.lockRes } : null;
  });
  const resultShown = () => page.evaluate(() => !document.querySelector('#m-result').hidden);
  const waitInput = async () => {
    for (let i = 0; i < 300; i++) {
      const s = await state();
      if (s && s.waiting) return s;
      if (await resultShown()) return null;
      await sleep(50);
    }
    throw new Error('入力待ちにならない');
  };
  // 1ターン進める。mine が 'timeout' なら何も選ばずに時間切れを待つ
  const turn = async (mine, theirs, note = '') => {
    const s = await waitInput();
    if (!s) throw new Error('勝負が終わっている');
    await page.evaluate((b) => { window.__issen.battle.opp.act = b; }, theirs);
    if (mine === 'timeout') {
      for (let i = 0; i < 400 && (await state()).waiting; i++) await sleep(50);
    } else {
      await page.click(`.tile[data-a="${mine}"]`);
      await sleep(120);
      await page.click(`.tile[data-a="${mine}"]`);
    }
    for (let i = 0; i < 400; i++) {
      const n = await state();
      if (!n || n.idx > s.idx || n.over) break;
      await sleep(50);
    }
    console.log(`  R${s.round} T${s.turn} hp${s.hp.join('/')} 気${s.ki.join('/')}  ${mine === 'timeout' ? '（時間切れ）' : KANJI[mine]} 対 ${KANJI[theirs]}  ${note}`);
  };
  // 次のラウンドの状態を書き換える（仕切りの演出のあいだに）
  const atRound = async (round, fn, arg) => {
    for (let i = 0; i < 400; i++) {
      const s = await state();
      if (s && s.round === round && !s.waiting) break;
      await sleep(40);
    }
    await page.evaluate(fn, arg);
  };
  const startFight = async (set) => {
    await page.click('#b-fight');
    await page.evaluate(set);
  };

  // 録音：最後の出口の手前から横取りする
  const capStart = () => page.evaluate(() => {
    const s = window.__issen.sound, c = s.ctx;
    const sp = c.createScriptProcessor(4096, 2, 2);
    const cap = { sp, L: [], R: [], sr: c.sampleRate, p0: performance.now() };
    sp.onaudioprocess = (e) => { cap.L.push(e.inputBuffer.getChannelData(0).slice()); cap.R.push(e.inputBuffer.getChannelData(1).slice()); };
    s.n.clip.connect(sp); sp.connect(c.destination);
    s.trace = [];
    window.__cap = cap;
  });
  const capStop = async (name) => {
    const r = await page.evaluate(() => {
      const c = window.__cap, s = window.__issen.sound;
      c.sp.disconnect(); c.sp.onaudioprocess = null;
      const n = c.L.reduce((a, x) => a + x.length, 0);
      const pcm = new Int16Array(n * 2);
      let i = 0, peak = 0;
      for (let k = 0; k < c.L.length; k++) for (let j = 0; j < c.L[k].length; j++) {
        const l = c.L[k][j], r = c.R[k][j];
        peak = Math.max(peak, Math.abs(l), Math.abs(r));
        pcm[i++] = Math.max(-1, Math.min(1, l)) * 32767; pcm[i++] = Math.max(-1, Math.min(1, r)) * 32767;
      }
      const u8 = new Uint8Array(pcm.buffer);
      let bin = '';
      for (let j = 0; j < u8.length; j += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(j, j + 0x8000));
      const trace = s.trace; s.trace = null;
      return { sr: c.sr, peak, b64: btoa(bin), p0: c.p0, trace };
    });
    const pcm = Buffer.from(r.b64, 'base64');
    const head = Buffer.alloc(44);
    head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
    head.writeUInt32LE(r.sr, 24); head.writeUInt32LE(r.sr * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
    const wav = path.join(out, `${name}.wav`), marks = path.join(out, `${name}.json`);
    fs.writeFileSync(wav, Buffer.concat([head, pcm]));
    fs.writeFileSync(marks, JSON.stringify(r.trace.map((t) => ({ t: (t.at - r.p0) / 1000 + (t.delay || 0), name: t.name, can: t.can }))));
    console.log('  ' + execFileSync('node', [path.join(__dirname, 'sound-lab.mjs'), wav, marks]).toString().trim());
    return r;
  };

  try {
    if (process.env.MIX) {
      // 音量の調整用：短い勝負（相打ち → 弾き → 溜め → 一閃で一本）だけを録る
      await page.goto(url);
      await page.waitForSelector('#m-name:not([hidden])');
      await page.click('#m-name [data-mode="on"]');
      await page.click('#b-name-ok');
      for (let i = 0; i < 200 && (await snd()).bufs < 56; i++) await sleep(50);
      await page.click('#b-dojo');
      await sleep(500);
      await page.click('#m-howto [data-close]');
      await page.click('.rung.next');
      await sleep(300);
      await capStart();
      await startFight(() => { const b = window.__issen.battle; b.st.p[0].ki = 3; b.st.p[1].ki = 1; });
      await turn(S, S, '相打ち');
      await turn(P, S, '弾き');
      await turn(F, F, '互いに溜め');
      await turn(X, P, '一閃 → 一本');
      await waitInput();
      await sleep(400);
      await capStop(process.env.MIX);
      return;
    }
    // ---- 1. 消音モード（初期設定） ------------------------------------------
    console.log('1. 消音モード');
    await page.goto(url);
    await page.waitForSelector('#m-name:not([hidden])');
    await shot('s1-first-run');
    await page.fill('#name-input', '試し斬り');
    await page.click('#b-name-ok');
    await sleep(500);
    await shot('s2-title-silent');
    await watchTexts();
    await page.click('#b-dojo');
    await sleep(500);
    await page.click('#m-howto [data-close]');
    await page.click('.rung.next');
    await startFight(() => {});
    await turn(S, S, '相打ち');
    await turn(P, S, '弾き');
    await turn(F, P, '溜め');
    await waitInput();
    const t1 = await texts();
    const sfx1 = t1.filter((t) => !t.brush).map((t) => t.text);
    const s1 = await snd();
    check(s1.on === false && s1.ctx === null && s1.made === 0, '音の出口を一度も開いていない', JSON.stringify(s1));
    check(['ガキィン!!', 'キンッ!', 'ズバッ!'].every((w) => sfx1.includes(w)) && sfx1.some((w) => w.startsWith('ゴゴゴ')), '擬音の文字が出る', sfx1.join(' '));
    await shot('s3-battle-silent');
    await page.click('#b-quit');
    await page.click('#confirm-yes');
    await sleep(300);
    await page.click('#s-dojo [data-back]');
    await sleep(400);

    // ---- 2. 普段モード --------------------------------------------------------
    console.log('2. 普段モード');
    const t0 = Date.now();
    await page.click('#s-title [data-mode="on"]');
    await sleep(200);
    await shot('s4-title-sound');
    let s2 = await snd();
    check(s2.on && s2.ctx === 'running' && s2.made === 1 && s2.ono === false, '切り替えた瞬間に音の出口が開く', JSON.stringify(s2));
    for (let i = 0; i < 200 && (await snd()).bufs < 56; i++) await sleep(50);
    s2 = await snd();
    check(s2.bufs === 56, `効果音 56 種の用意ができる（${Date.now() - t0}ms）`);
    await page.click('#b-settings');
    await sleep(300);
    await shot('s5-settings-sound');
    await page.click('#m-settings [data-close]');

    // 勝負A：勝つ筋書き。気4から始めて、演出を一通り通る
    await page.click('#b-dojo');
    await sleep(400);
    await page.click('.rung.next');
    await sleep(300);
    await capStart();
    await texts();
    await startFight(() => { const b = window.__issen.battle; b.st.p[0].ki = 4; b.st.p[1].ki = 1; });
    console.log(' 勝負A');
    await turn(S, S, '相打ち');
    await turn(P, S, '弾き → 気5');
    await turn(S, F, '会心 → 相手が背水');
    await turn(S, X, '見切り');
    await turn(P, P, 'にらみ合い');
    await turn(X, P, '崩し（気5の一閃）→ 一本');
    await turn(F, F, '互いに溜め');
    await turn(X, X, '閃の押し合い（負け）');
    await turn(F, P, '受けの隙に溜め +2');
    await turn(F, F, '互いに溜め → 気3');
    await turn(X, F, '閃（威力5）→ 納刀・相手が背水');
    await turn(F, F, '互いに溜め（背水の相手は +2）');
    await turn(X, P, '崩し（威力2）');
    await turn(S, X, '見切り → 一本・勝ち');
    for (let i = 0; i < 100 && !(await resultShown()); i++) await sleep(100);
    await sleep(3200);
    await shot('s6-result-sound');
    const a = await capStop('mix-a');
    const ta = await texts();

    // 勝負B：負ける筋書き。背水の鼓動・時間切れ・死闘・相討ち
    await capStart();
    await page.evaluate(() => { [...document.querySelectorAll('#res-buttons .btn')].find((b) => b.textContent.includes('もう一度')).click(); });
    await page.evaluate(() => { const b = window.__issen.battle; b.st.p[0].hp = 4; b.st.p[1].ki = 3; });
    console.log(' 勝負B');
    await turn(F, S, '溜めを斬られる → 背水');
    await turn('timeout', F, '鼓動・残り3秒の刻み・時間切れ');
    await turn(P, X, '崩される → 一本を取られる');
    await turn(S, N, '隙を斬る');
    await turn(X, F, '閃（威力2）');
    await turn(F, F, '互いに溜め');
    await turn(X, X, '相殺');
    await waitInput();
    await page.evaluate(() => { window.__issen.battle.st.turn = 9; });
    await turn(P, P, 'にらみ合い → 次から死闘');
    await turn(P, S, '死闘の弾き（3ダメージ）→ 一本');
    await atRound(3, () => { const b = window.__issen.battle; b.st.p[0].hp = 1; b.st.p[1].hp = 1; });
    await turn(S, S, '相討ち');
    await atRound(4, () => { window.__issen.battle.st.p[0].hp = 2; });
    await turn(F, S, '斬られて負け');
    for (let i = 0; i < 100 && !(await resultShown()); i++) await sleep(100);
    await sleep(3200);
    const b = await capStop('mix-b');
    const tb = await texts();

    const all = [...ta, ...tb];
    const sfx2 = all.filter((t) => !t.brush).map((t) => t.text);
    check(sfx2.length === 0, '擬音の文字が出ない', sfx2.join(' '));
    check(['隙!', '来る…!', '……', '始め!', '背水'].every((w) => all.some((t) => t.text === w)), '筆文字（擬音でない言葉）は出る', [...new Set(all.map((t) => t.text))].join(' '));
    const trace = [...a.trace, ...b.trace];
    const count = {};
    for (const t of trace) count[t.name] = (count[t.name] || 0) + 1;
    const want = ['confirm', 'banner', 'clack', 'hajime', 'select', 'lock', 'oppLock', 'ready', 'flip', 'reveal', 'step', 'dash', 'swing', 'wind', 'clash', 'parry', 'cut1', 'cut2', 'cut3', 'crit', 'mikiri',
      'xCharge', 'xDark', 'xDraw', 'xhit1', 'xhit2', 'xhit3', 'issen', 'guardCrack', 'sheath', 'xClash', 'charge1', 'charge2', 'ki1', 'ki2', 'ki3', 'ki4', 'ki5', 'streak', 'heart', 'backwater',
      'ko', 'ippon', 'ipponWin', 'ipponLose', 'tick', 'timeout', 'death', 'win', 'lose', 'unlock'];
    const missing = want.filter((n) => !count[n]);
    check(missing.length === 0, '筋書きの演出で、決めた音がすべて鳴る', missing.length ? '鳴らなかった: ' + missing.join(' ') : `${trace.length} 回`);
    const dropped = trace.filter((t) => !t.can).map((t) => t.name);
    check(dropped.length === 0, '鳴らせずに捨てた音がない', dropped.join(' '));
    check(a.peak <= 1 && b.peak <= 1 && a.peak > 0.2, '音割れしない・無音でもない', `最大値 A ${a.peak.toFixed(3)} / B ${b.peak.toFixed(3)}`);
    console.log('  鳴った回数: ' + Object.entries(count).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}×${v}`).join(' '));

    // ---- 3. 保存と、開き直したときのふるまい --------------------------------
    console.log('3. 開き直し');
    await page.reload();
    await sleep(900);
    let s3 = await snd();
    check(s3.on && s3.ctx === null && s3.made === 0 && s3.ono === false, '普段モードが保存されている。触るまで音の出口は開かない', JSON.stringify(s3));
    await page.click('#b-settings');
    await sleep(300);
    s3 = await snd();
    check(s3.ctx === 'running' && s3.made === 1, '最初に触った瞬間に開く', JSON.stringify(s3));
    await page.click('#m-settings [data-mode="off"]');
    await sleep(300);
    s3 = await snd();
    check(!s3.on && s3.ctx === null && s3.ono === true, '消音に戻すと出口を閉じ、擬音の文字に戻る', JSON.stringify(s3));
    await shot('s7-settings-silent');
    await page.reload();
    await sleep(600);
    s3 = await snd();
    check(!s3.on && s3.made === 0, '消音モードも保存されている', JSON.stringify(s3));

    // ---- 4. 音を作る速さと、画面の止まり具合（スマホ相当に CPU を 4 倍遅くして測る） ----
    console.log('4. 音を作る間の画面の止まり（CPU 4倍遅い条件）');
    for (const mode of ['別スレッド', '別スレッドが使えない環境']) {
      const c2 = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
      if (mode !== '別スレッド') await c2.addInitScript(() => { window.Worker = class { constructor() { throw new Error('no worker'); } }; });
      const p2 = await c2.newPage();
      const errs = [];
      p2.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
      p2.on('pageerror', (e) => errs.push(e.message));
      await p2.goto(url);
      await p2.waitForSelector('#m-name:not([hidden])');
      const cdp = await c2.newCDPSession(p2);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await p2.evaluate(() => {
        window.__gap = 0; let last = performance.now();
        const f = (t) => { window.__gap = Math.max(window.__gap, t - last); last = t; requestAnimationFrame(f); };
        requestAnimationFrame(f);
      });
      await sleep(500);
      await p2.evaluate(() => { window.__gap = 0; });
      const t1 = Date.now();
      await p2.click('#m-name [data-mode="on"]');
      let n = 0;
      for (let i = 0; i < 600 && (n = await p2.evaluate(() => window.__issen.sound.buf.size)) < 56; i++) await sleep(50);
      const gap = await p2.evaluate(() => Math.round(window.__gap));
      check(n === 56 && errs.length === 0, `${mode}：56 種がそろうまで ${Date.now() - t1}ms、画面が止まった最長 ${gap}ms`, errs.join(' | '));
      await c2.close();
    }

    // ---- 5. 音を鳴らせない環境 ---------------------------------------------------
    // 普段モードのままだと「音も擬音の文字もない」状態になる。消音モードに戻って、そう知らせること
    console.log('5. 音を鳴らせない環境');
    const blocked = {
      '出口が開かない': () => {
        const Real = window.AudioContext;
        window.AudioContext = class extends Real {
          get state() { return 'suspended'; }
          resume() { return Promise.reject(new Error('blocked')); }
        };
      },
      '出口を作れない': () => { window.AudioContext = class { constructor() { throw new Error('no audio'); } }; },
    };
    for (const [label, init] of Object.entries(blocked)) {
      const c3 = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
      await c3.addInitScript(init);
      const p3 = await c3.newPage();
      const errs = [];
      p3.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
      p3.on('pageerror', (e) => errs.push(e.message));
      await p3.goto(url);
      await p3.waitForSelector('#m-name:not([hidden])');
      await p3.click('#m-name [data-mode="on"]');
      const peek = () => p3.evaluate(() => ({
        on: window.__issen.sound.on, ono: window.__issen.stage.ono, saved: window.__issen.store.d.sound,
        pressed: document.querySelector('#m-name [data-mode="off"]').getAttribute('aria-pressed'),
        toast: document.querySelector('#toast').textContent, shown: document.querySelector('#toast').classList.contains('on'),
      }));
      const before = await peek();
      await sleep(2000);
      const after = await peek();
      check(before.on === true && after.on === false && after.ono === true && after.saved === false && after.pressed === 'true' && after.shown && after.toast.includes('鳴らせない') && errs.length === 0,
        `${label}：消音モードに戻り、擬音の文字が出るようになる`, JSON.stringify(after) + (errs.length ? ' ' + errs.join(' | ') : ''));
      await c3.close();
    }
  } catch (e) {
    fails++;
    console.log('ERROR', e.message.split('\n')[0]);
    await shot('s99-error').catch(() => {});
  } finally {
    // 録音に使う部品が古い、という警告はこの確認用スクリプトのもの（ゲーム本体のものではない）
    const real = errors.filter((e) => !e.includes('ScriptProcessorNode'));
    check(real.length === 0, 'コンソールにエラーが出ていない', real.join(' | '));
    console.log(fails ? `SOUND E2E FAIL (${fails})` : 'SOUND E2E PASS');
    await browser.close();
    srv.kill('SIGTERM');
    process.exitCode = fails ? 1 : 0;
  }
})();
