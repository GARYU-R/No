// 通信モジュールのテスト（ローカルブローカー使用）: node tools/test-net.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Room, digest, commitText } from '../js/net.js';

const port = 18000 + Math.floor(Math.random() * 1000);
const srv = spawn('node', ['tools/devserver.cjs', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => srv.stdout.once('data', ok));
const brokers = [`ws://localhost:${port}/mqtt`, 'ws://localhost:1/never']; // 2つ目は落ちているサーバー
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 6000, label = '') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return; await wait(30); }
  throw new Error('timeout: ' + label);
}

try {
  const host = new Room({ code: '4321', role: 'h', id: 'hosta', name: 'ホスト', title: '初段', brokers });
  await until(() => host.status === 'waiting', 6000, 'host waiting');
  const guest = new Room({ code: '4321', role: 'g', id: 'guestb', name: 'ゲスト', title: '', brokers });
  await until(() => host.status === 'paired' && guest.status === 'paired', 6000, 'paired');
  assert.equal(host.oppId, 'guestb');
  assert.equal(guest.oppId, 'hosta');
  assert.equal(guest.opp.name, 'ホスト');

  // 状態の同期
  host.update({ rd: 0 });
  guest.update({ rd: 0 });
  await until(() => host.opp.rd === 0 && guest.opp.rd === 0, 4000, 'ready sync');

  // コミット・リビール
  const c = await digest(commitText(2, 'salt1', 0, 0, 'hosta'));
  host.update({ m: 0, c: [c] });
  await until(() => guest.opp.c.length === 1, 4000, 'commit');
  host.update({ r: ['2.salt1'] });
  await until(() => guest.opp.r.length === 1, 4000, 'reveal');
  const [a, salt] = guest.opp.r[0].split('.');
  assert.equal(await digest(commitText(Number(a), salt, 0, 0, guest.oppId)), guest.opp.c[0]);

  // 3人目は満員
  const third = new Room({ code: '4321', role: 'g', id: 'thirdc', name: '三人目', title: '', brokers });
  await until(() => third.status === 'full', 6000, 'full');
  assert.equal(host.oppId, 'guestb');

  // 退出
  guest.close();
  await until(() => host.status === 'left', 4000, 'left');
  host.close(); third.close();
  await wait(400);
  console.log('✓ net tests passed');
} finally {
  srv.kill('SIGTERM');
}
process.exit(0);
