// 通信モジュールのテスト（ローカルブローカー使用）: node tools/test-net.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Room, digest, commitText } from '../js/net.js';

const port = 18000 + Math.floor(Math.random() * 1000);
const srv = spawn('node', ['tools/devserver.cjs', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ok) => srv.stdout.once('data', ok));
const open = `ws://localhost:${port}/mqtt`;
const brokers = [open, 'ws://localhost:1/never']; // 2つ目は落ちているサーバー
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 6000, label = '') {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return; await wait(30); }
  throw new Error('timeout: ' + label);
}
const rooms = [];
const mk = (o) => { const r = new Room({ brokers, ghostMs: 1500, ...o }); rooms.push(r); return r; };
const paired = (a, b) => a.status === 'paired' && b.status === 'paired' && a.oppId === b.id && b.oppId === a.id;
let n = 0;
const ok = (label) => console.log(`  ✓ ${++n}. ${label}`);

try {
  const host = mk({ code: '4321', role: 'h', name: 'ホスト', title: '初段' });
  await until(() => host.status === 'waiting', 6000, 'host waiting');
  const guest = mk({ code: '4321', role: 'g', name: 'ゲスト', title: '' });
  await until(() => paired(host, guest), 6000, 'paired');
  assert.equal(guest.opp.name, 'ホスト');
  assert.notEqual(host.id, guest.id);
  ok('ホストとゲストが組み合わさる（ID は入室ごとに新しい）');

  // 診断：使えるサーバーは「自分の声が戻る」、落ちているサーバーは失敗
  await until(() => host.relay.report()[0].echo && host.relay.report()[0].peer, 4000, 'echo');
  await until(() => host.relay.report()[1].state === 'fail', 4000, 'dead link fails');
  ok('中継サーバーごとの診断（自分の声・相手の声・失敗）');

  host.update({ rd: 0 });
  guest.update({ rd: 0 });
  await until(() => host.opp.rd === 0 && guest.opp.rd === 0, 4000, 'ready sync');
  const c = await digest(commitText(2, 'salt1', 0, 0, host.id));
  host.update({ m: 0, c: [c] });
  await until(() => guest.opp.c.length === 1, 4000, 'commit');
  host.update({ r: ['2.salt1'] });
  await until(() => guest.opp.r.length === 1, 4000, 'reveal');
  const [a, salt] = guest.opp.r[0].split('.');
  assert.equal(await digest(commitText(Number(a), salt, 0, 0, guest.oppId)), guest.opp.c[0]);
  ok('準備の同期とコミット・リビール');

  const third = mk({ code: '4321', role: 'g', name: '三人目', title: '' });
  await until(() => third.status === 'full', 6000, 'full');
  assert.equal(host.oppId, guest.id);
  ok('3人目は入れない');

  // 対戦前にゲストが退出 → ホストは部屋を開け直し、待っていた3人目と組む
  guest.close();
  await until(() => paired(host, third), 6000, 'host re-pairs with third');
  ok('対戦前にゲストが抜けたら、ホストは次の人と組み直す');

  // 同じ人が入り直す（再読み込み・入り直し）→ 新しい ID で必ず組み直せる
  third.close();
  await until(() => host.status === 'waiting', 6000, 'host waiting again');
  const again = mk({ code: '4321', role: 'g', name: '三人目', title: '' });
  await until(() => paired(host, again), 6000, 're-join');
  ok('入り直し・再読み込みしても組み直せる');

  // 退出を伝えずに消えたゲスト（電波が切れた・ページが落ちた）→ しばらくして開け直す
  again.relay.close(); clearInterval(again.beat);
  await until(() => host.status === 'waiting', 6000, 'ghost released');
  const fresh = mk({ code: '4321', role: 'g', name: '四人目', title: '' });
  await until(() => paired(host, fresh), 6000, 'pair after ghost');
  ok('応答が途絶えた相手は外して、次の人と組む');

  // 試合が始まった後の退出は「相手が部屋を出ました」
  host.inMatch = true; fresh.inMatch = true;
  fresh.close();
  await until(() => host.status === 'left', 4000, 'left during match');
  ok('試合が始まった後の退出は「退出」として伝わる');

  // 名前・合言葉つきのサーバー（shiftr.io と同じ方式）
  const authed = [`ws://public:public@localhost:${port}/mqtt-auth`];
  const h2 = mk({ code: '9876', role: 'h', name: 'H', title: '', brokers: authed });
  const g2 = mk({ code: '9876', role: 'g', name: 'G', title: '', brokers: authed });
  await until(() => paired(h2, g2), 6000, 'paired via auth broker');
  const nope = mk({ code: '9876', role: 'g', name: 'X', title: '', brokers: [`ws://localhost:${port}/mqtt-auth`] });
  await until(() => nope.relay.report()[0].refused > 0, 6000, 'refused without credentials');
  assert.equal(nope.links, 0);
  ok('名前・合言葉が必要なサーバーにつながる（ないと拒否される）');

  // 2台が別々のサーバーにしかつながらないと組めない／共通が1つあれば組める
  const onlyA = mk({ code: '5555', role: 'h', name: 'A', title: '', brokers: [open] });
  const onlyB = mk({ code: '5555', role: 'g', name: 'B', title: '', brokers: authed });
  await wait(1500);
  assert.equal(onlyA.status, 'waiting');
  assert.equal(onlyB.status, 'searching');
  const both = mk({ code: '5555', role: 'g', name: 'C', title: '', brokers: [open, ...authed] });
  await until(() => paired(onlyA, both), 6000, 'pair via common broker');
  ok('共通の中継サーバーが1つあれば組める');

  console.log('✓ net tests passed');
} finally {
  for (const r of rooms) r.close();
  await wait(400);
  srv.kill('SIGTERM');
}
process.exit(0);
