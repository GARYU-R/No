// 2台の通信対戦を実際に操作して確認する: node tools/e2e-net.cjs [出力フォルダ]
// ローカルの中継サーバー（tools/devserver.cjs）を使う
// SOUND=1 を付けると、2台とも普段モード（音あり）で通し、通信対戦だけで鳴る音が鳴ったかも確かめる
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const out = process.argv[2] || path.join(__dirname, '..', 'shots');
fs.mkdirSync(out, { recursive: true });
const port = 18900 + Math.floor(Math.random() * 90);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = `http://localhost:${port}/?debug=1&broker=ws://localhost:${port}/mqtt`;
const SOUND = !!process.env.SOUND;

async function player(browser, name, errors) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${name}] [${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${name}] [pageerror] ${e.message}`));
  return page;
}
async function setName(page, name) {
  await page.waitForSelector('#m-name:not([hidden])');
  await page.fill('#name-input', name);
  if (SOUND) {
    await page.click('#m-name [data-mode="on"]');
    await page.evaluate(() => { window.__issen.sound.trace = []; });
  }
  await page.click('#b-name-ok');
}
const state = (page) => page.evaluate(() => {
  const b = window.__issen.battle;
  return b ? { round: b.st.round, turn: b.st.turn, hp: b.st.p.map((p) => p.hp), ki: b.st.p.map((p) => p.ki), wins: b.st.p.map((p) => p.wins), over: b.st.over, idx: b.idx } : null;
});
const resultShown = (page) => page.evaluate(() => !document.querySelector('#m-result').hidden);
const tilesReady = (page) => page.evaluate(() => [...document.querySelectorAll('.tile')].some((t) => !t.disabled));

async function playMatch(A, B, label) {
  let turns = 0;
  const rnd = (page) => page.evaluate(() => {
    const ok = [...document.querySelectorAll('.tile')].filter((t) => !t.disabled).map((t) => Number(t.dataset.a));
    return ok[Math.floor(Math.random() * ok.length)];
  });
  for (let guard = 0; guard < 80; guard++) {
    if ((await resultShown(A)) && (await resultShown(B))) break;
    // 両方が入力待ちになるのを待つ
    let ready = [false, false];
    for (let i = 0; i < 150 && !(ready[0] && ready[1]); i++) {
      ready = [await tilesReady(A), await tilesReady(B)];
      if ((await resultShown(A)) && (await resultShown(B))) break;
      if (!(ready[0] && ready[1])) await sleep(100);
    }
    if (!(ready[0] && ready[1])) {
      if ((await resultShown(A)) && (await resultShown(B))) break;
      console.log(label, 'stuck', JSON.stringify([await state(A), await state(B)]), ready);
      await A.screenshot({ path: path.join(out, `${label}-stuck-A.png`) });
      await B.screenshot({ path: path.join(out, `${label}-stuck-B.png`) });
      return false;
    }
    const [sa, sb] = [await state(A), await state(B)];
    // 両端末の状態は左右を入れ替えると一致するはず
    if (sa.hp[0] !== sb.hp[1] || sa.hp[1] !== sb.hp[0] || sa.ki[0] !== sb.ki[1] || sa.ki[1] !== sb.ki[0] || sa.round !== sb.round || sa.turn !== sb.turn) {
      console.log(label, 'DESYNC', JSON.stringify([sa, sb]));
      return false;
    }
    const a = await rnd(A), b = await rnd(B);
    // A は迷ってから決める（相手に「迷い」が伝わるか）
    const alt = a === 0 ? 1 : 0;
    await A.click(`.tile[data-a="${alt}"]`);
    await sleep(150);
    await A.click(`.tile[data-a="${a}"]`);
    await A.click(`.tile[data-a="${a}"]`);
    if (turns === 0) {
      await sleep(700);
      const waver = await B.evaluate(() => document.querySelectorAll('#op-waver i').length);
      const status = await B.evaluate(() => document.querySelector('#op-status').textContent);
      console.log(label, 'B sees A: waver', waver, 'status', status);
      await B.screenshot({ path: path.join(out, `${label}-B-sees-lock.png`) });
    }
    await B.click(`.tile[data-a="${b}"]`);
    await B.click(`.tile[data-a="${b}"]`);
    turns++;
    if (turns === 1) { await sleep(900); await A.screenshot({ path: path.join(out, `${label}-A-reveal.png`) }); }
    await sleep(300);
  }
  for (let i = 0; i < 80; i++) { if ((await resultShown(A)) && (await resultShown(B))) break; await sleep(150); }
  const [sa, sb] = [await state(A), await state(B)];
  const stamps = [await A.textContent('#res-stamp'), await B.textContent('#res-stamp')];
  console.log(label, 'turns', turns, 'final', JSON.stringify(sa), JSON.stringify(sb), 'stamps', stamps.join('/'));
  const ok = sa.over && sb.over && stamps[0] !== stamps[1] && sa.wins[0] === sb.wins[1] && sa.wins[1] === sb.wins[0];
  console.log(label, ok ? 'OK: both ended consistently' : 'NG: inconsistent end');
  return ok;
}

(async () => {
  const srv = spawn('node', [path.join(__dirname, 'devserver.cjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok) => srv.stdout.once('data', ok));
  const browser = await chromium.launch();
  const errors = [];
  let pass = true;
  try {
    const A = await player(browser, 'A', errors);
    const B = await player(browser, 'B', errors);
    await A.goto(base);
    await setName(A, '甲');
    await A.click('#b-online');
    await A.click('#b-create');
    await A.waitForFunction(() => /\d{4}/.test(document.querySelector('#room-code').textContent));
    const code = await A.textContent('#room-code');
    await sleep(500);
    await A.screenshot({ path: path.join(out, 'n1-host-waiting.png') });
    console.log('room', code);
    // B は招待リンクから入る
    await B.goto(`${base}&room=${code}`);
    await setName(B, '乙');
    await A.waitForFunction(() => !document.querySelector('#b-ready').disabled, null, { timeout: 15000 });
    await B.waitForFunction(() => !document.querySelector('#b-ready').disabled, null, { timeout: 15000 });
    // いったん出て、同じ番号で入り直しても組み直せる（以前はここで二度とつながらなかった）
    await B.click('#b-leave');
    await A.waitForFunction(() => document.querySelector('#b-ready').disabled, null, { timeout: 15000 });
    console.log('after B left, A says:', await A.textContent('#room-status'));
    await B.fill('#join-code', code.replace(/\d/g, (d) => String.fromCharCode(0xff10 + Number(d)))); // 全角で入れても通る
    await B.click('#b-join');
    await A.waitForFunction(() => !document.querySelector('#b-ready').disabled, null, { timeout: 15000 });
    await B.waitForFunction(() => !document.querySelector('#b-ready').disabled, null, { timeout: 15000 });
    console.log('re-joined OK');
    await B.click('#relay-line');
    await sleep(2300);
    await B.screenshot({ path: path.join(out, 'n2-guest-paired.png') });
    console.log('B relay:', (await B.textContent('#relay-sum')), '/', (await B.textContent('#relay-peer')));
    await B.click('#relay-line');
    await A.click('#b-ready');
    await sleep(400);
    await A.screenshot({ path: path.join(out, 'n3-host-ready.png') });
    await B.click('#b-ready');
    await A.waitForSelector('#s-battle:not([hidden])', { timeout: 10000 });
    await B.waitForSelector('#s-battle:not([hidden])', { timeout: 10000 });
    await sleep(2200);
    await A.screenshot({ path: path.join(out, 'n4-A-battle.png') });
    pass = (await playMatch(A, B, 'm1')) && pass;
    await A.screenshot({ path: path.join(out, 'n5-A-result.png') });
    // もう一戦
    await A.click('#res-buttons .btn-main');
    await sleep(300);
    await B.click('#res-buttons .btn-main');
    await A.waitForSelector('#s-battle:not([hidden])', { timeout: 10000 });
    await B.waitForSelector('#s-battle:not([hidden])', { timeout: 10000 });
    console.log('rematch started');
    pass = (await playMatch(A, B, 'm2')) && pass;
    // 退出が相手に伝わるか
    await A.click('#res-buttons .btn-ghost');
    await sleep(2500);
    const bScreen = await B.evaluate(() => ({ title: !document.querySelector('#s-title').hidden, status: document.querySelector('#room-status').textContent }));
    console.log('after A left, B:', JSON.stringify(bScreen));
    await B.screenshot({ path: path.join(out, 'n6-B-after-leave.png') });
    if (SOUND) {
      for (const [who, page] of [['A', A], ['B', B]]) {
        const s = await page.evaluate(() => {
          const snd = window.__issen.sound;
          const heard = {}, lost = {};
          for (const t of snd.trace) { const m = t.can ? heard : lost; m[t.name] = (m[t.name] || 0) + 1; }
          return { state: snd.ctx && snd.ctx.state, bufs: snd.buf.size, heard, lost };
        });
        const need = ['join', 'oppLock', 'select', 'lock', 'reveal', 'banner', 'hajime'].concat(who === 'B' ? ['drop'] : []);
        const miss = need.filter((n) => !s.heard[n]);
        const lostN = Object.keys(s.lost);
        console.log(`sound ${who}: ${s.state}, ${s.bufs} 種, 鳴った音 ${Object.keys(s.heard).length} 種 / ${Object.values(s.heard).reduce((a, b) => a + b, 0)} 回`);
        if (miss.length) { pass = false; console.log(`sound ${who} NG: 鳴っていない音 ${miss.join(' ')}`); }
        if (lostN.length) { pass = false; console.log(`sound ${who} NG: 鳴らしそこねた音 ${JSON.stringify(s.lost)}`); }
      }
    }
  } catch (e) {
    pass = false;
    console.log('ERROR', e.message.split('\n')[0]);
  } finally {
    console.log(errors.length ? errors.join('\n') : 'no console errors');
    console.log(pass ? 'NET E2E PASS' : 'NET E2E FAIL');
    await browser.close();
    srv.kill('SIGTERM');
  }
})();
