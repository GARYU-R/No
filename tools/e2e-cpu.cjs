// 道場（CPU戦）を実際に操作して確認する: node tools/e2e-cpu.cjs [出力フォルダ]
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const out = process.argv[2] || path.join(__dirname, '..', 'shots');
fs.mkdirSync(out, { recursive: true });
const port = 18500 + Math.floor(Math.random() * 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const srv = spawn('node', [path.join(__dirname, 'devserver.cjs'), String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok) => srv.stdout.once('data', ok));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: Number(process.env.DSF || 1) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  const shot = async (name) => { await page.screenshot({ path: path.join(out, name + '.png') }); };
  try {
    await page.goto(`http://localhost:${port}/?debug=1&broker=ws://localhost:${port}/mqtt`);
    await page.waitForSelector('#m-name:not([hidden])');
    await page.fill('#name-input', '試し斬り');
    await page.click('#b-name-ok');
    await sleep(900);
    await shot('01-title');
    await page.click('#b-settings');
    await sleep(300);
    await shot('01b-settings');
    await page.click('#m-settings [data-close]');
    await page.click('#b-dojo');
    await sleep(600);
    await shot('02-howto');
    await page.click('#m-howto [data-close]');
    await sleep(300);
    await shot('03-dojo');
    await page.click('.rung.next');
    await sleep(500);
    await shot('04-intro');
    await page.click('#b-fight');
    await sleep(700);
    await shot('05-round-intro');
    await sleep(1600);
    await shot('06-battle');
    const plan = [1, 1, 2, 3, 0, 1, 2, 2, 3, 1, 0, 1, 2, 3, 1, 1, 0, 2, 3, 1, 1, 1, 0, 3];
    let n = 0;
    for (const a of plan) {
      const done = await page.evaluate(() => !document.querySelector('#m-result').hidden);
      if (done) break;
      // 入力待ちになるまで待つ
      let ready = false;
      for (let i = 0; i < 120 && !ready; i++) {
        ready = await page.evaluate(() => [...document.querySelectorAll('.tile')].some((t) => !t.disabled));
        if (!ready) {
          if (await page.evaluate(() => !document.querySelector('#m-result').hidden)) break;
          await sleep(100);
        }
      }
      if (!ready) {
        const dbg = await page.evaluate(() => { const b = window.__issen.battle; const s = window.__issen.stage; return b ? { st: b.st, idx: b.idx, aborted: b.aborted, lockRes: !!b.lockRes, waiters: s.waiters.length, tweens: s.tweens.length, time: s.time, result: !document.querySelector('#m-result').hidden } : 'no battle'; });
        console.log('not ready:', JSON.stringify(dbg));
        if (dbg.result) break;
        await shot('99-stuck');
        break;
      }
      const ok = await page.evaluate((a) => !document.querySelector(`.tile[data-a="${a}"]`).disabled, a);
      const before = await page.evaluate(() => { const b = window.__issen.battle; return b ? `R${b.st.round} T${b.st.turn} hp${b.st.p[0].hp}/${b.st.p[1].hp} ki${b.st.p[0].ki}/${b.st.p[1].ki} w${b.st.p[0].wins}-${b.st.p[1].wins}` : '-'; });
      console.log('turn', n + 1, before, 'play', ok ? a : 1);
      const act = ok ? a : 1;
      await page.click(`.tile[data-a="${act}"]`);
      if (n === 0) await shot('07-selected');
      await page.click(`.tile[data-a="${act}"]`);
      n++;
      if (n === 1) { await sleep(250); await shot('08-locked'); }
      if (n === 2) {
        // 対戦中に遊び方を開くと、道場ではタイマーが止まる
        for (let i = 0; i < 80 && !(await page.evaluate(() => [...document.querySelectorAll('.tile')].some((t) => !t.disabled))); i++) await sleep(100);
        const t0 = await page.evaluate(() => window.__issen.stage.timer && window.__issen.stage.timer.frac);
        await page.click('#b-bhelp');
        await sleep(1500);
        const t1 = await page.evaluate(() => window.__issen.stage.timer && window.__issen.stage.timer.frac);
        await page.click('#m-howto [data-close]');
        console.log('timer while help open:', t0 && t0.toFixed(3), '->', t1 && t1.toFixed(3), Math.abs(t1 - t0) < 0.02 ? 'paused OK' : 'NOT paused');
      }
      if (n <= 4) {
        await sleep(n === 1 ? 500 : 700);
        await shot(`09-turn${n}-reveal`);
        await sleep(450);
        await shot(`10-turn${n}-impact`);
      }
      await sleep(400);
    }
    for (let i = 0; i < 60; i++) {
      const done = await page.evaluate(() => !document.querySelector('#m-result').hidden);
      if (done) break;
      await sleep(200);
    }
    await sleep(600);
    await shot('11-result');
    const info = await page.evaluate(() => ({ title: document.title, stamp: document.querySelector('#res-stamp').textContent, stats: document.querySelector('#res-stats').innerText }));
    console.log('turns played:', n, JSON.stringify(info));
  } finally {
    console.log(errors.length ? errors.join('\n') : 'no console errors');
    await browser.close();
    srv.kill('SIGTERM');
  }
})();
