// Entry point: decides which device this is, builds the lobby screens and runs the game loop.
//
// URL parameters
//   (none)            Mac → host lobby, phone → join screen
//   ?join=CODE        join a room as the iPhone (what the QR code opens)
//   ?host             force the host (Mac) screen
//   ?practice=ground  CPU practice as the tank      ?practice=sky  CPU practice as the UFO
//   ?demo             CPU vs CPU
//   ?net=peer         ignore the local server and use WebRTC (testing)

import { CODE_ALPHABET, CODE_LEN, SETTING_CHOICES } from './config.js';
import { randomCode } from './util.js';
import { PeerHostTransport, PeerGuestTransport, WsTransport, createLoopPair } from './net/transports.js';
import { GroundGame } from './game/ground.js';
import { SkyGame } from './game/sky.js';
import { SkyBot, GroundBot } from './game/bots.js';
import { Renderer } from './render/renderer.js';
import { KeyInput } from './input/keys.js';
import { PressInput } from './input/press.js';

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

const app = {
  games: [],
  rendered: null,
  renderer: null,
  press: null,
  keys: null,
  last: performance.now(),
};
window.__tenchi = app; // handy for debugging / automated tests

// ------------------------------------------------------------------------------------------ helpers
function showScreen(name) {
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== `screen-${name}`;
}

function isPhoneLike() {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const fine = window.matchMedia('(any-pointer: fine)').matches;
  return coarse && !fine;
}

function baseUrl() {
  return `${location.origin}${location.pathname}`;
}

// Keep test-only PeerServer parameters when building links.
function passThroughParams() {
  const keep = new URLSearchParams();
  for (const k of ['peerhost', 'peerport', 'peerpath', 'peersecure', 'net']) {
    if (params.get(k) !== null) keep.set(k, params.get(k));
  }
  const s = keep.toString();
  return s ? `&${s}` : '';
}

async function detectLocalServer() {
  if (params.get('net') === 'peer') return null;
  if (location.protocol === 'file:') return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch('api/info', { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const info = await res.json();
    return info && info.mode === 'local' ? info : null;
  } catch {
    return null;
  }
}

let wakeLock = null;
let wantWake = false;
async function keepAwake() {
  wantWake = true;
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    }
  } catch {
    /* not supported or not allowed: the player's taps keep the screen on anyway */
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && wantWake) keepAwake();
});

function drawQr(canvas, url) {
  const qr = window.qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 3;
  const cell = Math.max(2, Math.floor(480 / (n + quiet * 2)));
  const size = cell * (n + quiet * 2);
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#05070f';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * cell, (r + quiet) * cell, cell, cell);
    }
  }
}

function setStatus(el, textContent, kind) {
  el.querySelector('.txt').textContent = textContent;
  el.dataset.kind = kind; // ok | wait | error
}

function settingsSummary(s) {
  const hp = [];
  if (s.skyHp !== 1) hp.push(`空HP×${s.skyHp}`);
  if (s.groundHp !== 1) hp.push(`地上HP×${s.groundHp}`);
  return `${s.bestOf}本勝負（${Math.ceil(s.bestOf / 2)}本先取）／ 1ラウンド${s.roundTime}秒 ／ ハンデ: ${hp.length ? hp.join('・') : 'なし'}`;
}

function updateLayers() {
  const g = app.rendered;
  const inGame = !!g && g.phase !== 'lobby';
  document.body.classList.toggle('in-game', inGame);
  if (app.press) app.press.enabled = inGame;
}

// ------------------------------------------------------------------------------------------ loop
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - app.last) / 1000));
  app.last = now;
  for (const g of app.games) {
    try {
      g.update(dt);
    } catch (err) {
      console.error(err);
    }
  }
  if (app.rendered && app.renderer && document.body.classList.contains('in-game')) {
    app.renderer.render(app.rendered, dt);
  }
  requestAnimationFrame(frame);
}

function run(games, rendered) {
  app.games = games;
  app.rendered = rendered;
  app.renderer = new Renderer($('game'));
  rendered.on('phase', updateLayers);
  updateLayers();
  requestAnimationFrame((t) => {
    app.last = t;
    frame(t);
  });
  return app.renderer;
}

// ------------------------------------------------------------------------------------------ host (Mac)
function startHost(local) {
  showScreen('host');
  const keys = (app.keys = new KeyInput());
  const stored = sessionStorage.getItem('tenchi-code');
  let code = stored && stored.length === CODE_LEN ? stored : randomCode(CODE_LEN, CODE_ALPHABET);
  let idRetries = 0;

  const makeTransport = () => (local ? new WsTransport('host', code) : new PeerHostTransport(code));
  let transport = makeTransport();
  const game = new GroundGame({ transport, input: keys });
  const renderer = run([game], game);
  renderer.label = { sky: 'iPhone', ground: 'Mac' };

  const statusEl = $('host-status');
  const startBtn = $('btn-start');

  function joinUrl() {
    if (local) {
      const lan = local.urls && local.urls[0];
      return `${lan || baseUrl()}?join=${code}`;
    }
    return `${baseUrl()}?join=${code}${passThroughParams()}`;
  }

  function showRoom() {
    sessionStorage.setItem('tenchi-code', code);
    $('room-code').textContent = code;
    const url = joinUrl();
    $('join-url').textContent = url;
    drawQr($('qr'), url);
    document.body.dataset.joinUrl = url;
    $('mode-label').textContent = local
      ? 'ローカル版（同じ Wi-Fi 内で通信）'
      : 'オンライン版（P2P 通信）';
    const lanList = $('lan-list');
    if (local && local.urls && local.urls.length > 1) {
      lanList.hidden = false;
      lanList.textContent = `iPhone で開けない場合は別のアドレスを試してください: ${local.urls.slice(1).join(' / ')}`;
    }
    if (local && (!local.urls || !local.urls.length)) {
      lanList.hidden = false;
      lanList.textContent = 'LAN の IP アドレスが見つかりません。Mac が Wi-Fi に接続しているか確認してください。';
    }
  }
  showRoom();

  // If the PeerJS server says the room code is taken, pick a new one.
  function watchTransport(tr) {
    tr.on('status', (s) => {
      if (s !== 'id-taken') return;
      idRetries++;
      tr.destroy();
      setTimeout(() => {
        if (idRetries > 2 || !stored) code = randomCode(CODE_LEN, CODE_ALPHABET);
        transport = makeTransport();
        game.attach(transport);
        watchTransport(transport);
        showRoom();
      }, idRetries <= 2 && stored ? 2000 : 0);
    });
  }
  watchTransport(transport);

  function renderLobby() {
    const s = game.settings;
    for (const seg of document.querySelectorAll('#screen-host .seg')) {
      const key = seg.dataset.key;
      for (const b of seg.querySelectorAll('button')) b.classList.toggle('on', Number(b.dataset.value) === s[key]);
    }
    const net = game.netStatus;
    if (!game.connected) {
      if (net === 'server-error') {
        setStatus(statusEl, local ? 'ローカルサーバーに接続できません。server.js が動いているか確認してください' : '接続サーバーにつながりません。ネット接続を確認するか、README のローカル版を使ってください', 'error');
      } else if (net === 'no-webrtc') {
        setStatus(statusEl, 'このブラウザは WebRTC に対応していません', 'error');
      } else if (net === 'ready' || net === 'connecting' || net === '') {
        setStatus(statusEl, net === 'ready' ? 'iPhone の参加を待っています' : '準備中…', 'wait');
      } else if (net === 'reconnecting') {
        setStatus(statusEl, '接続サーバーに再接続しています…', 'wait');
      }
      startBtn.textContent = 'iPhone の参加を待っています';
    } else if (!game.guestReady) {
      setStatus(statusEl, `iPhone が接続しました${game.guestRtt != null ? `（通信 ${game.guestRtt}ms）` : ''}。iPhone の「準備OK」を待っています`, 'wait');
      startBtn.textContent = 'iPhone の準備を待っています';
    } else {
      setStatus(statusEl, `iPhone 準備OK${game.guestRtt != null ? `（通信 ${game.guestRtt}ms）` : ''}`, 'ok');
      startBtn.textContent = '対戦開始！（Enter）';
    }
    startBtn.disabled = !game.canStart();
  }

  for (const seg of document.querySelectorAll('#screen-host .seg')) {
    const key = seg.dataset.key;
    seg.innerHTML = '';
    for (const v of SETTING_CHOICES[key]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.value = String(v);
      b.textContent = key === 'bestOf' ? `${v}本` : key === 'roundTime' ? `${v}秒` : `×${v}`;
      b.addEventListener('click', () => {
        game.setSettings({ [key]: v });
        b.blur();
      });
      seg.appendChild(b);
    }
  }
  startBtn.addEventListener('click', () => {
    startBtn.blur();
    if (game.canStart()) game.startMatch();
  });
  $('btn-practice').addEventListener('click', () => {
    location.href = `${baseUrl()}?practice=ground`;
  });
  $('btn-demo').addEventListener('click', () => {
    location.href = `${baseUrl()}?demo`;
  });

  game.on('change', renderLobby);
  game.on('net-status', renderLobby);
  renderLobby();
}

// ------------------------------------------------------------------------------------------ guest (iPhone)
function startGuest(code, local) {
  showScreen('guest');
  $('guest-code').textContent = code;
  let cid = sessionStorage.getItem('tenchi-cid');
  if (!cid) {
    cid = randomCode(10, CODE_ALPHABET);
    sessionStorage.setItem('tenchi-cid', cid);
  }
  const transport = local ? new WsTransport('guest', code) : new PeerGuestTransport(code);
  const game = new SkyGame({ transport, cid });
  const renderer = run([game], game);
  renderer.label = { sky: 'iPhone', ground: 'Mac' };

  const press = (app.press = new PressInput($('game-layer')));
  press.on('down', () => game.onPress());
  press.on('up', () => game.onRelease());
  updateLayers();

  const statusEl = $('guest-status');
  const readyBtn = $('btn-ready');
  readyBtn.addEventListener('click', () => {
    if (!game.connected || !game.synced) return;
    game.setReady(!game.ready);
    keepAwake();
  });

  function renderLobby() {
    const net = game.netStatus;
    if (!game.connected) {
      if (net === 'not-found') setStatus(statusEl, '部屋が見つかりません。Mac の画面の QR コードを読み直してください（再試行中…）', 'error');
      else if (net === 'server-error') setStatus(statusEl, local ? 'Mac のサーバーにつながりません。同じ Wi-Fi か確認してください' : '接続サーバーにつながりません。電波状況を確認してください（再試行中…）', 'error');
      else if (net === 'timeout') setStatus(statusEl, 'Mac とつながりません。再試行しています…', 'error');
      else if (net === 'no-webrtc') setStatus(statusEl, 'このブラウザは WebRTC に対応していません', 'error');
      else setStatus(statusEl, 'Mac に接続しています…', 'wait');
      readyBtn.disabled = true;
      readyBtn.textContent = '接続を待っています…';
      readyBtn.classList.remove('on');
    } else if (!game.synced) {
      setStatus(statusEl, '接続しました。同期中…', 'wait');
      readyBtn.disabled = true;
      readyBtn.textContent = '同期中…';
    } else {
      setStatus(statusEl, `Mac と接続中（通信 ${Math.round(game.clock.rtt)}ms）`, 'ok');
      readyBtn.disabled = false;
      readyBtn.classList.toggle('on', game.ready);
      readyBtn.textContent = game.ready ? '準備OK！ Mac が開始するのを待っています' : 'タップして準備OK';
    }
    $('guest-settings').textContent = settingsSummary(game.settings);
  }
  game.on('change', renderLobby);
  game.on('net-status', renderLobby);
  renderLobby();
}

// ------------------------------------------------------------------------------------------ join screen
function showJoin() {
  showScreen('join');
  const input = $('join-code');
  $('join-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length < 4) {
      input.focus();
      return;
    }
    location.href = `${baseUrl()}?join=${code}${passThroughParams()}`;
  });
  input.addEventListener('input', () => {
    input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
  });
  $('btn-practice-sky').addEventListener('click', () => {
    location.href = `${baseUrl()}?practice=sky`;
  });
}

// ------------------------------------------------------------------------------------------ CPU modes
function exitToMenu() {
  location.href = baseUrl();
}

function startPractice(role) {
  const [a, b] = createLoopPair(35);
  const exitBtn = $('btn-exit');
  if (role === 'ground') {
    const keys = (app.keys = new KeyInput());
    const ground = new GroundGame({ transport: a, input: keys, autoStart: true });
    const sky = new SkyGame({ transport: b, bot: new SkyBot(), headless: true });
    const renderer = run([ground, sky], ground);
    renderer.practice = true;
    ground.on('phase', (p) => {
      if (p === 'lobby') exitToMenu();
    });
  } else {
    const ground = new GroundGame({ transport: a, input: new GroundBot(), autoStart: true, headless: true });
    const sky = new SkyGame({ transport: b });
    const renderer = run([ground, sky], sky);
    renderer.practice = true;
    const press = (app.press = new PressInput($('game-layer')));
    press.on('down', () => sky.onPress());
    press.on('up', () => sky.onRelease());
    sky.on('change', () => {
      if (sky.connected && sky.synced && !sky.ready) sky.setReady(true);
    });
    keepAwake();
  }
  exitBtn.hidden = false;
  app.renderer.setExitButton(true);
  const stop = (e) => e.stopPropagation();
  exitBtn.addEventListener('touchstart', stop, { passive: true });
  exitBtn.addEventListener('touchend', (e) => {
    e.stopPropagation();
    e.preventDefault();
    exitToMenu();
  });
  exitBtn.addEventListener('mousedown', stop);
  exitBtn.addEventListener('click', exitToMenu);
  updateLayers();
}

function startDemo() {
  const [a, b] = createLoopPair(35);
  const ground = new GroundGame({ transport: a, input: new GroundBot(), autoStart: true });
  const sky = new SkyGame({ transport: b, bot: new SkyBot(), headless: true });
  const renderer = run([ground, sky], ground);
  renderer.practice = true;
  renderer.demo = true;
  renderer.label = { sky: 'CPU', ground: 'CPU' };
  // keep the demo running: start a new match a few seconds after each one ends
  ground.on('phase', (p) => {
    if (p === 'matchEnd') setTimeout(() => ground.phase === 'matchEnd' && ground.startMatch(), 6000);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') exitToMenu();
  });
  const exitBtn = $('btn-exit');
  exitBtn.hidden = false;
  renderer.setExitButton(true);
  exitBtn.addEventListener('click', exitToMenu);
}

// ------------------------------------------------------------------------------------------ boot
async function boot() {
  if (params.has('demo')) return startDemo();
  const practice = params.get('practice');
  if (practice === 'ground' || practice === 'sky') return startPractice(practice);
  const local = await detectLocalServer();
  const join = (params.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (join) return startGuest(join, local);
  if (params.has('host') || !isPhoneLike()) return startHost(local);
  return showJoin();
}

boot();
