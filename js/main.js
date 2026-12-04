// 一閃 — 画面遷移・対戦の進行
import { newMatch, resolve, legal, xPower, isBackwater, isDeath, DEFAULT_CFG as CFG, S, P, F, X, N } from './rules.js';
import { ROSTER, Model } from './ai.js';
import { Stage, drawPortrait, E } from './fx.js';
import { sound } from './sound.js';
import { Room, BROKERS, randomId, newRoomCode, digest, commitText, onNetBlocked } from './net.js';

{
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const params = new URLSearchParams(location.search);
  const brokers = params.get('broker') ? [params.get('broker')] : BROKERS;

  // ---- 保存 ----------------------------------------------------------------
  const KEY = 'issen.v1';
  const DEF = { name: '', haptic: true, lite: false, sound: false, cleared: 0, seenHowto: false, id: '', stats: { cpuW: 0, cpuL: 0, netW: 0, netL: 0, best: 0, issen: 0, maxHit: 0 } };
  const store = {
    d: structuredClone(DEF),
    load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) { const v = JSON.parse(raw); this.d = { ...structuredClone(DEF), ...v, stats: { ...DEF.stats, ...(v.stats || {}) } }; }
      } catch (e) { /* 保存できない環境でも遊べる */ }
      if (!this.d.id) { this.d.id = randomId(10); this.save(); }
    },
    save() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch (e) { /* noop */ } },
  };
  store.load();
  try {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches && !localStorage.getItem(KEY + '.lite-set')) store.d.lite = true;
  } catch (e) { /* noop */ }

  const rankOf = () => (store.d.cleared > 0 ? ROSTER[Math.min(store.d.cleared, ROSTER.length) - 1].title : '無段');
  const myName = () => store.d.name || '名無しの剣客';

  // ---- 振動 ------------------------------------------------------------------
  function buzz(pattern) {
    if (!store.d.haptic) return;
    try {
      if (navigator.vibrate) { navigator.vibrate(pattern); return; }
    } catch (e) { /* noop */ }
    try { $('#haptic-label').click(); } catch (e) { /* noop */ }
  }

  // ---- 和紙の質感 ------------------------------------------------------------
  (function paper() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const img = g.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = Math.random();
      if (n < 0.5) { img.data[i] = 90; img.data[i + 1] = 70; img.data[i + 2] = 45; img.data[i + 3] = (0.5 - n) * 34; }
      else { img.data[i] = 255; img.data[i + 1] = 252; img.data[i + 2] = 242; img.data[i + 3] = (n - 0.5) * 40; }
    }
    g.putImageData(img, 0, 0);
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(${Math.random() < 0.5 ? '110,85,55' : '255,250,235'},${0.06 + Math.random() * 0.08})`;
      g.lineWidth = 0.6 + Math.random();
      const x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * 6.3, l = 8 + Math.random() * 26;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.5) * l * 0.5, y + Math.sin(a + 0.5) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    c.toBlob((b) => { if (b) document.body.style.setProperty('--tex', `url(${URL.createObjectURL(b)})`); });
  })();

  // ---- 舞台 ------------------------------------------------------------------
  const stage = new Stage($('#stage'), $('#fx'));
  stage.lite = store.d.lite;

  // ---- 音 --------------------------------------------------------------------
  // 消音モード：音なし・擬音の文字あり ／ 普段モード：音あり・擬音の文字なし
  // 普段モードでも、音を出せない間（電話中・ブラウザから戻った直後に出口が止まったまま、など）は擬音の文字で補う
  const syncOno = () => { stage.ono = !sound.on || sound.down; };
  function setSound(on, o = {}) {
    sound.set(on, !o.boot);
    syncOno();
    for (const b of $$('[data-mode]')) {
      const act = (b.dataset.mode === 'on') === sound.on;
      b.classList.toggle('on', act);
      b.setAttribute('aria-pressed', String(act));
    }
    for (const el of $$('.mode-note')) el.textContent = sound.on ? '普段：音が鳴る。擬音の文字は出ない。聞こえないときは本体の音量とマナーモードを確認して、「普段」をもう一度押す' : '消音：音は鳴らない。擬音の文字で伝える';
    if (o.boot) return;
    store.d.sound = sound.on;
    store.save();
    sound.play('modeOn');
    toast(o.blocked ? 'この画面では音を鳴らせないので、消音モードに戻しました' : sound.on ? '普段モード：音あり・擬音の文字なし' : '消音モード：音なし・擬音の文字あり', o.blocked ? 4000 : 2200);
  }
  // 一度も音を鳴らせない環境で普段モードのままだと、音も擬音の文字もなくなる。消音モードに戻して知らせる
  sound.onBlocked = () => setSound(false, { blocked: true });
  // 鳴っていた音が出せなくなった：モードは変えず、直るまで擬音の文字で補う（触るたびに出口を作り直す。直れば文字は消える）。
  // 触れば直る見込みのうちは黙って補い、触っても直らなかったとき（loud）にだけ言葉で知らせる
  sound.onHealth = (ok, loud) => {
    syncOno();
    if (loud) toast(ok ? '音が戻りました' : '音が出せないので、いまは擬音の文字で伝えます', ok ? 1800 : 3600);
  };
  if (!sound.available) for (const el of $$('.mode, .mode-row')) el.hidden = true;
  for (const b of $$('[data-mode]')) {
    b.addEventListener('click', () => {
      const on = b.dataset.mode === 'on';
      if (on !== sound.on) { setSound(on); return; }
      if (!on) return;
      // もう普段モードのときに「普段」を押したら、音の出口を作り直す（音が出なくなったときの手動の直し方）
      sound.renew();
      sound.play('modeOn');
      toast('音を入れ直しました');
    });
  }
  // ボタンを押した音（札は対戦の中で鳴らすので除く。data-snd="off" は鳴らさない）
  document.addEventListener('click', (e) => {
    const el = e.target.closest ? e.target.closest('button, .switch') : null;
    if (!el || el.disabled || el.dataset.snd === 'off' || el.classList.contains('tile')) return;
    sound.play(el.classList.contains('btn-main') ? 'confirm' : 'tap');
  }, true);
  const ME_LOOK = { hat: 'topknot', scarf: '#c8372d' };
  const NET_LOOK = { hat: 'kasa', scarf: '#2d4a7a' };

  // ---- 画面 ------------------------------------------------------------------
  let current = 'title';
  function show(id) {
    current = id;
    for (const s of $$('.screen')) s.hidden = s.id !== 's-' + id;
    requestAnimationFrame(() => {
      if (id === 'title') { demoBusy = false; stage.setLooks(ME_LOOK, NET_LOOK); stage.resetFighters(); stage.death = 0; stage.setView('title', $('.title-gap')); }
      else if (id === 'battle') stage.setView('battle', $('#stage-box'));
      else stage.setView('backdrop');
    });
    sound.amb(id === 'battle' ? 1 : id === 'title' ? 0.7 : 0.5);
    if (id !== 'battle') sound.tense(0);
  }
  // 場の張り詰め（0〜）：どちらかの気が3つ以上になると、細い風が鳴りはじめる。気が増えるほど強く、
  // どちらかが背水なら少し、死闘ならさらに上乗せする。ki0・ki1 は、演出の途中の気の数を渡すときに使う
  function tension(st, ki0 = st.p[0].ki, ki1 = st.p[1].ki) {
    const k = Math.max(ki0, ki1);
    return (k >= 5 ? 1 : k === 4 ? 0.62 : k === 3 ? 0.34 : 0) + (st.p.some((p) => isBackwater(p, CFG)) ? 0.22 : 0) + (isDeath(st, CFG) ? 0.3 : 0);
  }
  function openModal(id) { $('#' + id).hidden = false; }
  function closeModal(id) { $('#' + id).hidden = true; }
  for (const b of $$('[data-close]')) b.addEventListener('click', () => { b.closest('.modal').hidden = true; onModalClose(); });
  for (const m of $$('.modal')) m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'm-name' && m.id !== 'm-result' && m.id !== 'm-confirm') { m.hidden = true; onModalClose(); } });
  for (const b of $$('[data-back]')) b.addEventListener('click', () => { leaveLobby(); show('title'); refreshTitle(); });
  function onModalClose() { if (battle) battle.paused = false; }

  let toastT = 0;
  function toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), ms);
  }
  function confirmBox(text) {
    return new Promise((res) => {
      $('#confirm-text').textContent = text;
      openModal('m-confirm');
      const done = (v) => { closeModal('m-confirm'); $('#confirm-yes').onclick = null; $('#confirm-no').onclick = null; res(v); };
      $('#confirm-yes').onclick = () => done(true);
      $('#confirm-no').onclick = () => done(false);
    });
  }

  // ---- タイトル --------------------------------------------------------------
  function refreshTitle() {
    $('#t-name').textContent = myName();
    $('#t-rank').textContent = rankOf();
  }
  $('#b-dojo').addEventListener('click', () => { buzz(10); openDojo(); });
  $('#b-online').addEventListener('click', () => { buzz(10); openLobby(); });
  $('#b-howto').addEventListener('click', () => { openModal('m-howto'); store.d.seenHowto = true; store.save(); });
  $('#b-settings').addEventListener('click', openSettings);

  let demoBusy = false;
  async function titleDemo() {
    if (current !== 'title' || demoBusy || !$('#m-name').hidden) return;
    demoBusy = true;
    const [L, R] = stage.fighters;
    await Promise.all([stage.pose(L, 'ready', 260), stage.pose(R, 'ready', 260)]);
    await stage.wait(350);
    if (current === 'title') {
      await Promise.all([stage.moveTo(L, 0.2, 150, E.in), stage.moveTo(R, -0.2, 150, E.in), stage.pose(L, 'clash', 150), stage.pose(R, 'clash', 150)]);
      const fr = stage.frame;
      const x = fr.x + fr.w / 2, y = stage.ground - stage.fh * 0.85;
      stage.sparks(x, y, 22, { power: 1.1 });
      stage.ring(x, y, { color: '#b08d3c', r1: stage.fh * 0.6, w: 4 });
      stage.text('キィン', x, y - stage.fh * 0.4, { size: 26, rot: -0.1 });
      sound.play('clash', { gain: 0.3 });
      stage.shake(3, 200);
      stage.hitstop(90);
      await stage.wait(420);
    }
    await Promise.all([stage.moveTo(L, 0, 600), stage.moveTo(R, 0, 600), stage.pose(L, 'idle', 600), stage.pose(R, 'idle', 600)]);
    demoBusy = false;
  }
  setInterval(titleDemo, 6500);

  // ---- 名前 ------------------------------------------------------------------
  function askName() {
    return new Promise((res) => {
      openModal('m-name');
      const inp = $('#name-input');
      inp.value = store.d.name;
      const ok = () => {
        store.d.name = inp.value.trim().slice(0, 10) || '名無しの剣客';
        store.save();
        closeModal('m-name');
        refreshTitle();
        res();
      };
      $('#b-name-ok').onclick = ok;
      inp.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    });
  }

  // ---- 設定 ------------------------------------------------------------------
  function openSettings() {
    $('#set-name').value = store.d.name;
    $('#set-haptic').checked = store.d.haptic;
    $('#set-lite').checked = store.d.lite;
    const st = store.d.stats;
    const rows = [
      ['称号', rankOf()], ['道場の勝敗', `${st.cpuW}勝 ${st.cpuL}敗`], ['通信対戦の勝敗', `${st.netW}勝 ${st.netL}敗`],
      ['最大連続読み勝ち', `${st.best}`], ['一閃（気5の閃）を決めた回数', `${st.issen}`], ['最大ダメージ', `${st.maxHit}`],
    ];
    const box = $('#set-stats');
    box.textContent = '';
    for (const [k, v] of rows) {
      const a = document.createElement('span'); a.textContent = k;
      const b = document.createElement('b'); b.textContent = v;
      box.append(a, b);
    }
    openModal('m-settings');
  }
  $('#set-name').addEventListener('change', (e) => { store.d.name = e.target.value.trim().slice(0, 10); store.save(); refreshTitle(); });
  $('#set-haptic').addEventListener('change', (e) => { store.d.haptic = e.target.checked; store.save(); if (e.target.checked) buzz(30); });
  $('#set-lite').addEventListener('change', (e) => {
    store.d.lite = e.target.checked; stage.lite = store.d.lite; store.save();
    try { localStorage.setItem(KEY + '.lite-set', '1'); } catch (er) { /* noop */ }
  });
  $('#b-reset').addEventListener('click', async () => {
    closeModal('m-settings');
    if (await confirmBox('道場の進み具合と戦績を消しますか？')) {
      store.d.cleared = 0; store.d.stats = structuredClone(DEF.stats); store.save(); refreshTitle(); toast('戦績を消しました');
    }
  });

  // ---- 道場 ------------------------------------------------------------------
  function openDojo() {
    show('dojo');
    $('#dojo-rank').textContent = `称号：${rankOf()}`;
    const ol = $('#ladder');
    ol.textContent = '';
    ROSTER.forEach((cpu, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      const locked = i > store.d.cleared;
      b.className = 'rung' + (i < store.d.cleared ? ' done' : i === store.d.cleared ? ' next' : ' locked');
      const cv = document.createElement('canvas');
      cv.width = 128; cv.height = 128;
      drawPortrait(cv, cpu.look, { locked });
      const mid = document.createElement('span');
      const nm = document.createElement('span'); nm.className = 'rung-name'; nm.textContent = locked ? '？？？' : cpu.name;
      const q = document.createElement('span'); q.className = 'rung-q'; q.textContent = locked ? `第${i + 1}陣　称号「${cpu.title}」` : cpu.quote;
      mid.append(nm, q);
      const tag = document.createElement('span'); tag.className = 'rung-tag';
      tag.textContent = i < store.d.cleared ? '撃破' : i === store.d.cleared ? '挑戦' : '未解放';
      b.append(cv, mid, tag);
      b.disabled = locked;
      b.addEventListener('click', () => { buzz(10); openIntro(i); });
      li.append(b);
      ol.append(li);
    });
    if (!store.d.seenHowto) { store.d.seenHowto = true; store.save(); setTimeout(() => openModal('m-howto'), 250); }
  }

  function openIntro(i) {
    const cpu = ROSTER[i];
    drawPortrait($('#intro-portrait'), cpu.look);
    $('#intro-no').textContent = `第${i + 1}陣　勝てば称号「${cpu.title}」`;
    $('#intro-name').textContent = cpu.name;
    $('#intro-quote').textContent = `「${cpu.quote}」`;
    $('#intro-note').textContent = cpu.tutor ? '指南つき：毎ターン、ヒントが出ます' : cpu.boss ? '毎ラウンド、気1から始める強敵' : '';
    openModal('m-intro');
    $('#b-fight').onclick = () => { closeModal('m-intro'); buzz([20, 40, 30]); startCpu(i); };
  }

  // ---- 対戦画面の表示 --------------------------------------------------------
  const hud = {
    side: (s) => (s === 0 ? 'me' : 'op'),
    hp(s, v) {
      const el = $(`#${this.side(s)}-hp`);
      const k = Math.max(0, v) / CFG.hp;
      el.querySelector('.cur').style.setProperty('--v', k);
      el.querySelector('.lag').style.setProperty('--v', k);
      const n = $(`#${this.side(s)}-hpn`);
      n.textContent = `${Math.max(0, v)}`;
      el.classList.toggle('low', v > 0 && v <= CFG.backwater);
      n.classList.toggle('low', v > 0 && v <= CFG.backwater);
    },
    ki(s, v, pop = false) {
      const el = $(`#${this.side(s)}-ki`);
      if (el.children.length !== CFG.kiMax) { el.textContent = ''; for (let i = 0; i < CFG.kiMax; i++) el.append(document.createElement('i')); }
      [...el.children].forEach((o, i) => {
        const on = i < v;
        if (on && !o.classList.contains('on') && pop) { o.classList.remove('pop'); void o.offsetWidth; o.classList.add('pop'); }
        o.classList.toggle('on', on);
      });
      el.classList.toggle('full', v >= CFG.kiMax);
      el.setAttribute('aria-label', `気 ${v}`);
    },
    wins(s, v) {
      const el = $(`#${this.side(s)}-wins`);
      el.textContent = '';
      for (let i = 0; i < CFG.wins; i++) { const o = document.createElement('i'); if (i < v) o.className = 'on'; el.append(o); }
    },
    back(s, on) { $(`#${this.side(s)}-back`).hidden = !on; },
    status(text, cls = '') { const el = $('#op-status'); el.textContent = text; el.className = 'chip ' + cls; },
    waver(n) {
      const el = $('#op-waver');
      while (el.children.length < Math.min(n, 8)) el.append(document.createElement('i'));
      while (el.children.length > n) el.lastChild.remove();
    },
    caption(text, tutor = false, ms = 2600) {
      const el = $('#caption');
      clearTimeout(this.capT);
      if (!text) { el.classList.remove('on'); return; }
      el.textContent = text;
      el.classList.toggle('tutor', tutor);
      el.classList.add('on');
      if (ms) this.capT = setTimeout(() => el.classList.remove('on'), ms);
    },
    sync(st) {
      for (const s of [0, 1]) {
        this.hp(s, st.p[s].hp); this.ki(s, st.p[s].ki); this.wins(s, st.p[s].wins); this.back(s, isBackwater(st.p[s], CFG));
        stage.fighters[s].ki = st.p[s].ki;
        stage.fighters[s].back = isBackwater(st.p[s], CFG);
      }
      $('#death-chip').hidden = !isDeath(st, CFG);
      const rk = ['', '壱', '弐', '参', '肆', '伍', '陸', '漆'][st.round] || st.round;
      $('#turn-label').textContent = `${rk}本目　第${st.turn}手`;
    },
  };

  const tiles = {
    els: $$('.tile'),
    set(st, enabled) {
      const ok = legal(st, 0, CFG);
      const me = st.p[0];
      for (const el of this.els) {
        const a = Number(el.dataset.a);
        el.classList.remove('sel', 'lock');
        el.disabled = !enabled || !ok.includes(a);
      }
      $('#tiles').classList.toggle('wait', !enabled);
      const pw = xPower(me.ki, CFG) + (isBackwater(me, CFG) && me.ki > 0 ? CFG.backwaterX : 0);
      $('#x-label').textContent = me.ki > 0 ? `大技・威力${pw}` : '大技';
      $('#x-hint').textContent = me.ki > 0 ? '受・溜に勝つ' : '気が必要';
      this.els[2].querySelector('.h').textContent = me.ki >= CFG.kiMax ? '気が満ちている' : isBackwater(me, CFG) ? '背水：気+2' : '気を貯める';
    },
    select(a) { for (const el of this.els) el.classList.toggle('sel', Number(el.dataset.a) === a); },
    lock(a) {
      for (const el of this.els) { el.classList.remove('sel'); el.classList.toggle('lock', Number(el.dataset.a) === a); el.disabled = true; }
      $('#tiles').classList.add('wait');
    },
  };
  for (const el of tiles.els) {
    el.addEventListener('click', () => battle && battle.tap(Number(el.dataset.a)));
  }
  $('#b-bhelp').addEventListener('click', () => { if (battle) battle.paused = battle.mode === 'cpu'; openModal('m-howto'); });
  $('#b-quit').addEventListener('click', async () => {
    if (!battle) return;
    if (battle.mode === 'cpu') battle.paused = true;
    const ok = await confirmBox(battle.mode === 'net' ? '部屋を出ますか？（相手には退出と伝わります）' : '勝負をやめて道場に戻りますか？');
    if (battle) battle.paused = false;
    if (!ok || !battle) return;
    const mode = battle.mode;
    battle.abort();
    battle = null;
    if (mode === 'net') { leaveLobby(); show('title'); refreshTitle(); } else openDojo();
  });

  const CAP = {
    trade: () => '相打ち！ 斬と斬は双方ダメージ',
    parry: (me) => (me ? '弾き返した！ 受は斬に勝つ' : '弾かれた… 受は斬に勝つ'),
    counter: (me) => (me ? '会心！ 溜めている相手は斬に弱い' : '溜めを斬られた… 溜めは斬に弱い'),
    punish: (me) => (me ? '隙を斬った！' : '時間切れの隙を斬られた…'),
    interrupt: (me) => (me ? '見切った！ 閃の出がかりは斬で潰せる' : '閃を見切られた… 気を失った'),
    guardbreak: (me) => (me ? '受けごと叩き斬った！ 閃は受を崩す' : '受けごと斬られた… 閃は受を崩す'),
    xhit: (me) => (me ? '閃が決まった！' : '閃をくらった…'),
    xclash: (me) => (me ? '閃の押し合いに勝った！ 気が多い方が勝つ' : '閃の押し合いに負けた… 気が多い方が勝つ'),
    xeven: () => '閃と閃が相殺した',
    standoff: () => 'にらみ合い……',
    charge: (me, ev) => {
      const g = ev.gain[me ? 0 : 1];
      const guarded = ev.acts[me ? 1 : 0] === P;
      if (me) return guarded ? `受けている隙に気が${g}つ貯まった！` : g >= 2 ? `気が${g}つ貯まった！` : '気を溜めた';
      return guarded ? `受けている間に気を${g}つ溜められた…` : g >= 2 ? `相手に気を${g}つ溜められた…` : '相手が気を溜めた';
    },
    bothcharge: () => '互いに気を溜めた',
    calm: () => '……',
  };

  function tutorHint(st, k) {
    const me = st.p[0], op = st.p[1];
    if (st.total === 0) return '権六は斬りたがる。「受」の札を2回タップして弾き返そう';
    if (isBackwater(me, CFG)) return '背水！ 溜めの効果が倍、閃の威力+1。逆転を狙え';
    if (op.ki >= 2) return `相手の気が${op.ki}つ。閃が来そうなら「斬」で見切れ`;
    if (me.ki >= 1 && k % 2 === 0) return `気が${me.ki}つ。「閃」は受・溜を叩き斬る（威力${xPower(me.ki, CFG)}）。ただし斬に弱い`;
    const tips = ['斬りたがる相手には「受」。弾けば2ダメージ', '相手が受けそうなら「溜」。気が2つ貯まる', '溜めている相手には「斬」で会心', '時間切れは「隙」になる。早めに決めよう'];
    return tips[k % tips.length];
  }

  // ---- 対戦の進行 ------------------------------------------------------------
  let battle = null;

  class CpuOpp {
    constructor(cpu) { this.cpu = cpu; this.hist = []; this.model = new Model(CFG); this.timers = []; }
    begin(st) {
      this.stop();
      this.locked = false;
      this.res = null;
      this.act = this.cpu.think({ st, cfg: CFG, hist: this.hist, model: this.model, rnd: Math.random });
      const tell = this.cpu.tell(this.act, Math.random);
      for (let i = 1; i <= tell.waver; i++) this.timers.push(setTimeout(() => this.onWaver && this.onWaver(i), (tell.delay * i) / (tell.waver + 1)));
      this.timers.push(setTimeout(() => { this.locked = true; if (this.onLock) this.onLock(); if (this.res) this.res(this.act); }, tell.delay));
    }
    waver() {}
    async commit() {}
    action() { return new Promise((res) => { if (this.locked) res(this.act); else this.res = res; }); }
    record(st, a) { this.hist.push({ a, st }); this.model.observe(st, a); }
    stop() { this.timers.forEach(clearTimeout); this.timers = []; }
  }

  class NetOpp {
    constructor(room, m) {
      this.room = room; this.m = m; this.salts = []; this.acts = []; this.idx = 0; this.pending = null; this.lockedShown = false; this.lastW = 0;
      room.update({ m, c: [], r: [], w: 0, wt: 0 });
    }
    begin(st, idx) {
      this.idx = idx; this.lockedShown = false; this.lastW = 0;
      this.room.update({ w: 0, wt: idx });
      this.check();
    }
    waver(n) { this.room.update({ w: n, wt: this.idx }); }
    async commit(act, idx) {
      const salt = randomId(8);
      this.salts[idx] = salt; this.acts[idx] = act;
      const h = await digest(commitText(act, salt, idx, this.m, this.room.id));
      const c = this.room.st.c.slice();
      c[idx] = h;
      this.room.update({ c });
      this.check();
    }
    action(idx) { return new Promise((res) => { this.pending = { idx, res }; this.check(); }); }
    async check() {
      const o = this.room.opp;
      if (!o || o.m !== this.m) return;
      const idx = this.idx;
      if (o.c.length > idx && !this.lockedShown) { this.lockedShown = true; if (this.onLock) this.onLock(); }
      if (o.c.length <= idx && o.wt === idx && o.w !== this.lastW) { this.lastW = o.w; if (this.onWaver) this.onWaver(o.w); }
      const me = this.room.st;
      if (o.c.length > idx && me.c.length > idx && me.r.length === idx && this.salts[idx]) {
        const r = me.r.slice();
        r[idx] = `${this.acts[idx]}.${this.salts[idx]}`;
        this.room.update({ r });
      }
      const p = this.pending;
      if (p && o.r.length > p.idx && o.c.length > p.idx) {
        const [aStr, salt] = String(o.r[p.idx]).split('.');
        const a = Number(aStr);
        const ok = (await digest(commitText(a, salt, p.idx, this.m, this.room.oppId))) === o.c[p.idx];
        if (this.pending !== p) return;
        this.pending = null;
        p.res([S, P, F, X, N].includes(a) && ok ? a : N);
        if (!ok) toast('相手の手を確認できませんでした（隙として扱います）');
      }
    }
    stop() {}
  }

  class Battle {
    constructor(o) {
      Object.assign(this, o);
      this.st = newMatch(CFG);
      this.aborted = false;
      this.paused = false;
      this.idx = 0;
      this.lockRes = null;
      this.stats = { reads: 0, lost: 0, best: 0, crit: 0, mikiri: 0, sen: 0, issen: 0, maxHit: 0, turns: 0 };
      this.opp.onLock = () => {
        if (this.aborted) return;
        hud.status('構えた', 'locked');
        stage.showCard(1, 'down');
        buzz(6);
        sound.play('oppLock', { pan: 0.3 });
      };
      this.opp.onWaver = (n) => { if (!this.aborted) { hud.waver(n); sound.play('drop', { pan: 0.3 }); } };
    }
    abort() {
      this.aborted = true;
      clearInterval(this.tick);
      clearInterval(this.watch);
      this.opp.stop();
      stage.cancel();
      this.lockRes = null;
    }
    async run() {
      show('battle');
      $('#me-name').textContent = myName();
      $('#op-name').textContent = this.oppName;
      $('#op-title').textContent = this.oppTitle || '';
      stage.setLooks(ME_LOOK, this.oppLook);
      stage.clearStains();
      stage.death = 0;
      stage.resetFighters();
      if (this.boss) this.st.p[1].ki = 1;
      hud.sync(this.st);
      hud.status('……'); hud.waver(0);
      tiles.set(this.st, false);
      hud.caption('');
      await sleep(80);
      stage.measure();
      await stage.roundIntro(1, { sub: this.intro });
      if (this.mode === 'net') this.watch = setInterval(() => this.watchNet(), 1000);
      let deathShown = false;
      while (!this.aborted && !this.st.over) {
        const st = this.st;
        hud.sync(st);
        sound.tense(tension(st));
        hud.status('思考中'); hud.waver(0);
        stage.showCard(0, null); stage.showCard(1, null);
        if (isDeath(st, CFG) && !deathShown) {
          deathShown = true;
          stage.tween(stage, 'death', 1, 600);
          stage.banner('死闘', { sub: 'ここからダメージ+1', bg: 'rgba(158,42,34,0.92)', dur: 1200 });
          sound.play('death');
          sound.amb(1.8, 0.9); // 風が強まる
          buzz([40, 60, 40]);
          await stage.wait(900);
        }
        if (this.tutor) hud.caption(tutorHint(st, this.idx), true, 0);
        this.opp.begin(st, this.idx);
        const a = await this.waitLock();
        if (this.aborted) return;
        if (this.tutor) hud.caption('');
        await this.opp.commit(a, this.idx);
        if (!this.opp.locked && this.mode === 'cpu') hud.status('思考中', 'wait');
        if (this.mode === 'net' && !this.opp.lockedShown) hud.status('構え待ち…', 'wait');
        const oa = await this.opp.action(this.idx);
        if (this.aborted) return;
        if (this.opp.record) this.opp.record(st, a);
        const pw = (s, act) => (act === X && st.p[s].ki > 0 ? xPower(st.p[s].ki, CFG) + (isBackwater(st.p[s], CFG) ? CFG.backwaterX : 0) : 0);
        hud.status('勝負', 'locked');
        await stage.reveal(a, oa, pw(0, a), pw(1, oa));
        if (this.aborted) return;
        const { st: next, ev } = resolve(st, a, oa, CFG);
        this.count(ev);
        const after = {
          hp: [0, 1].map((s) => Math.max(0, ev.hpBefore[s] - ev.dmg[s])),
          ki: [0, 1].map((s) => Math.max(0, Math.min(CFG.kiMax, ev.kiBefore[s] - ev.spent[s] + ev.gain[s]))),
        };
        await stage.play(ev, (kind, s) => {
          if (kind === 'hit') {
            hud.hp(s, after.hp[s]);
            buzz(s === 0 ? (ev.dmg[s] >= 4 ? [60, 30, 90] : 45) : (ev.dmg[s] >= 4 ? [30, 20, 50] : 20));
            const wasBack = isBackwater({ hp: ev.hpBefore[s] }, CFG);
            if (!wasBack && after.hp[s] > 0 && after.hp[s] <= CFG.backwater) {
              const f = stage.fighters[s];
              stage.fighters[s].back = true;
              hud.back(s, true);
              const c = stage.chest(f);
              stage.text('背水', c.x, c.y - stage.fh * 0.9, { size: 26, color: '#c8372d', font: 'brush', dur: 1100, rot: 0 });
              sound.play('backwater', { delay: 0.28, pan: stage.pan(c.x) }); // 斬られた音が抜けてから
            }
          } else {
            if (kind === 'gain') {
              // 増えた気の数だけ「シュボッ」と灯る。段が上がるほど明るく鋭い。相手の気は低く鳴る
              const from = Math.max(0, ev.kiBefore[s] - ev.spent[s]);
              for (let k = from + 1, i = 0; k <= after.ki[s]; k++, i++) {
                sound.play(`ki${k}`, { delay: i * 0.11 + (s === 0 ? 0 : 0.05), rate: s === 0 ? 1 : 0.75, gain: s === 0 ? 1 : 0.8, pan: s === 0 ? -0.25 : 0.25 });
              }
            }
            hud.ki(s, after.ki[s], kind === 'gain');
            stage.fighters[s].ki = after.ki[s];
            sound.tense(tension(st, stage.fighters[0].ki, stage.fighters[1].ki), 0.8);
          }
        });
        if (this.aborted) return;
        const cap = CAP[ev.kind];
        if (cap && !ev.roundEnd) hud.caption(cap(ev.win > 0 || (ev.win === 0 && ev.gain[0] > ev.gain[1]), ev) + (ev.death ? '（死闘 +1）' : ''), false, 2400);
        this.st = next;
        this.idx++;
        if (ev.roundEnd) {
          hud.wins(0, next.p[0].wins); hud.wins(1, next.p[1].wins);
          buzz(ev.roundWinner === 0 ? [30, 50, 30, 50, 120] : [120, 80, 60]);
          if (ev.matchEnd) break;
          await stage.wait(700);
          deathShown = false;
          stage.tween(stage, 'death', 0, 500);
          sound.amb(1);
          sound.tense(tension(next));
          if (this.boss) next.p[1].ki = Math.max(next.p[1].ki, 1);
          hud.sync(next);
          const sub = ev.double ? '相討ち　仕切り直し' : ev.roundWinner === 0 ? '相手は気1から（雪辱）' : '雪辱：気1から';
          await stage.roundIntro(next.round, { sub: this.boss && ev.roundWinner !== 1 ? sub + '／無明は気1' : sub });
        }
      }
      if (this.aborted) return;
      clearInterval(this.watch);
      sound.tense(0, 2); // 決着：張り詰めた空気がほどける
      await stage.wait(500);
      this.finish();
    }
    count(ev) {
      const s = this.stats;
      s.turns++;
      if (ev.win > 0) s.reads++;
      if (ev.win < 0) s.lost++;
      s.best = Math.max(s.best, ev.streak[0]);
      if ((ev.kind === 'counter' || ev.kind === 'punish') && ev.win > 0) s.crit++;
      if (ev.kind === 'interrupt' && ev.win > 0) s.mikiri++;
      if ((ev.kind === 'xhit' || ev.kind === 'guardbreak') && ev.win > 0) { s.sen++; if (ev.spent[0] >= CFG.kiMax) s.issen++; }
      s.maxHit = Math.max(s.maxHit, ev.dmg[1]);
    }
    waitLock() {
      return new Promise((res) => {
        this.lockRes = res;
        this.sel = null;
        this.wav = 0;
        tiles.set(this.st, true);
        $('#tiles-hint').textContent = '札をタップ → もう一度タップで決定';
        const total = this.timer * 1000;
        let left = total;
        let last = performance.now();
        let lastSec = -1;
        let beatAt = 0;
        const back = isBackwater(this.st.p[0], CFG);
        clearInterval(this.tick);
        const step = () => {
          const now = performance.now();
          // 裏に回っていた間（間隔が大きく空いた分）は数えない
          if (!this.paused) left -= Math.min(250, now - last);
          last = now;
          const sec = Math.max(0, Math.ceil(left / 1000));
          stage.timer = { frac: Math.max(0, left / total), sec };
          if (sec !== lastSec) { lastSec = sec; if (sec <= 3 && sec > 0) { buzz(8); sound.play('tick', { rate: 1 + (3 - sec) * 0.1 }); } }
          // 背水のあいだは鼓動が聞こえる。残り時間が少ないと速くなる
          if (back && !this.paused && left > 0 && now >= beatAt) { beatAt = now + (sec <= 3 ? 640 : 1000); sound.play('heart'); }
          if (left <= 0) this.lock(this.sel === null ? N : this.sel, true);
        };
        step();
        this.tick = setInterval(step, 100);
      });
    }
    tap(a) {
      if (!this.lockRes) return;
      if (!legal(this.st, 0, CFG).includes(a)) return;
      if (this.sel === a) { this.lock(a); return; }
      if (this.sel !== null) { this.wav++; this.opp.waver(this.wav); }
      this.sel = a;
      tiles.select(a);
      $('#tiles-hint').textContent = 'もう一度タップで決定（選び直しもできる）';
      buzz(8);
      sound.play('select'); // どの札でも同じ音（隣の相手に手がばれないように）
    }
    lock(a, timeout = false) {
      if (!this.lockRes) return;
      clearInterval(this.tick);
      stage.timer = null;
      const r = this.lockRes;
      this.lockRes = null;
      if (a === N) { tiles.lock(-1); $('#tiles-hint').textContent = '時間切れ……隙ができた'; }
      else { tiles.lock(a); $('#tiles-hint').textContent = timeout ? '時間切れ：選んでいた札で決定' : '決定。相手の手を待つ…'; }
      stage.showCard(0, 'down');
      buzz(a === N ? [20, 30, 20] : 25);
      sound.play(a === N ? 'timeout' : 'lock');
      r(a);
    }
    watchNet() {
      if (!this.room || this.aborted) return;
      if (this.room.status === 'left') {
        this.abort();
        battle = null;
        toast('相手が部屋を出ました', 3000);
        leaveLobby();
        show('title'); refreshTitle();
        return;
      }
      const gap = this.room.oppSeen();
      if (gap > 6000 && this.lockRes === null) hud.status('通信待ち…', 'wait');
      if (gap > 30000 && !this.askedLeave) {
        this.askedLeave = true;
        confirmBox('相手と通信できません。部屋を出ますか？').then((ok) => {
          if (ok && battle === this) { this.abort(); battle = null; leaveLobby(); show('title'); refreshTitle(); } else this.askedLeave = false;
        });
      }
    }
    finish() {
      const won = this.st.winner === 0;
      const s = this.stats;
      const d = store.d;
      d.stats.best = Math.max(d.stats.best, s.best);
      d.stats.issen += s.issen;
      d.stats.maxHit = Math.max(d.stats.maxHit, s.maxHit);
      let unlock = null;
      if (this.mode === 'cpu') {
        if (won) d.stats.cpuW++; else d.stats.cpuL++;
        if (won && this.cpuIndex === d.cleared) {
          d.cleared = Math.min(ROSTER.length, d.cleared + 1);
          unlock = ROSTER[this.cpuIndex];
        }
      } else if (won) d.stats.netW++; else d.stats.netL++;
      store.save();
      showResult(this, won, unlock);
    }
  }

  function showResult(b, won, unlock) {
    const stamp = $('#res-stamp');
    stamp.textContent = won ? '勝' : '敗';
    stamp.className = 'res-stamp' + (won ? '' : ' lose');
    $('#res-vs').textContent = `対 ${b.oppName}`;
    const s = b.stats;
    const box = $('#res-stats');
    box.textContent = '';
    const cells = [['読み勝ち', `${s.reads}/${s.turns}`], ['最大連続', `${s.best}`], ['最大ダメージ', `${s.maxHit}`], ['会心', `${s.crit}`], ['見切り', `${s.mikiri}`], ['閃', s.issen ? `${s.sen}（一閃${s.issen}）` : `${s.sen}`]];
    for (const [k, v] of cells) {
      const d = document.createElement('div');
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      d.append(dt, dd); box.append(d);
    }
    const ul = $('#res-unlock');
    if (unlock) {
      ul.hidden = false;
      ul.textContent = '';
      const t1 = document.createElement('div'); t1.textContent = '称号を得た';
      const t2 = document.createElement('b'); t2.textContent = `「${unlock.title}」`;
      const next = ROSTER[b.cpuIndex + 1];
      const t3 = document.createElement('div'); t3.textContent = next ? `次の相手：${next.name}` : '全ての剣客を倒した。天下無双。';
      ul.append(t1, t2, t3);
    } else ul.hidden = true;
    const tip = $('#res-tip');
    if (b.mode === 'cpu' && !won) { tip.hidden = false; tip.textContent = ROSTER[b.cpuIndex].tip; } else tip.hidden = true;
    const btns = $('#res-buttons');
    btns.textContent = '';
    const mk = (label, cls, fn) => {
      const x = document.createElement('button');
      x.className = 'btn ' + cls;
      const bb = document.createElement('b'); bb.textContent = label; x.append(bb);
      x.addEventListener('click', () => { closeModal('m-result'); fn(); });
      btns.append(x);
      return x;
    };
    if (b.mode === 'cpu') {
      const i = b.cpuIndex;
      if (won && i + 1 < ROSTER.length && i + 1 <= store.d.cleared) mk('次の相手', 'btn-main', () => openIntro(i + 1));
      mk('もう一度', won ? 'btn-ink' : 'btn-main', () => startCpu(i));
      mk('道場へ', 'btn-ghost', () => { battle = null; openDojo(); });
    } else {
      mk('もう一戦', 'btn-main', () => rematch(b.m + 1));
      mk('退出', 'btn-ghost', () => { battle = null; leaveLobby(); show('title'); refreshTitle(); });
    }
    openModal('m-result');
    buzz(won ? [40, 40, 40, 40, 160] : [160]);
    sound.play(won ? 'win' : 'lose');
    if (unlock) sound.play('unlock', { delay: 1.1 });
  }

  function startCpu(i) {
    if (battle) battle.abort();
    const cpu = ROSTER[i];
    battle = new Battle({
      mode: 'cpu', cpuIndex: i, opp: new CpuOpp(cpu), oppName: cpu.name, oppTitle: `第${i + 1}陣`, oppLook: cpu.look,
      timer: cpu.timer || 12, tutor: !!cpu.tutor, boss: !!cpu.boss, intro: cpu.tutor ? '指南つき' : cpu.boss ? '剣聖は気1から' : '',
    });
    battle.run();
  }

  // ---- 通信対戦 --------------------------------------------------------------
  let room = null;
  let lobbyMatch = 0;
  const digits = (v) => String(v || '').normalize('NFKC').replace(/\D/g, ''); // 全角の数字も半角にそろえる

  function openLobby(code) {
    show('lobby');
    $('#lobby-start').hidden = !!room;
    $('#lobby-room').hidden = !room;
    if (code) $('#join-code').value = code;
  }
  function leaveLobby() {
    if (room) { room.close(); room = null; }
    $('#lobby-start').hidden = false;
    $('#lobby-room').hidden = true;
  }
  function enterRoom(code, role) {
    leaveLobby();
    lobbyMatch = 0;
    room = new Room({ code, role, name: myName(), title: rankOf(), brokers, onChange: () => lobbyUpdate() });
    $('#lobby-start').hidden = true;
    $('#lobby-room').hidden = false;
    $('#room-code').textContent = code;
    $('#share-row').hidden = role !== 'h';
    $('#lb-me').textContent = myName();
    $('#lb-op').textContent = '……';
    $('#b-ready').disabled = true;
    $('#b-ready').querySelector('b').textContent = '準備OK';
    lobbyUpdate();
  }
  $('#b-create').addEventListener('click', () => { buzz(10); enterRoom(newRoomCode(), 'h'); });
  $('#b-join').addEventListener('click', () => {
    const code = digits($('#join-code').value);
    if (code.length !== 4) { toast('4桁の部屋番号を入れてください'); return; }
    buzz(10);
    enterRoom(code, 'g');
  });
  $('#join-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#b-join').click(); });
  $('#b-leave').addEventListener('click', () => { leaveLobby(); });
  const shareUrl = () => `${location.origin}${location.pathname}?room=${room.code}`;
  $('#b-share').addEventListener('click', async () => {
    if (!room) return;
    const url = shareUrl();
    const text = `一閃で勝負だ。部屋番号 ${room.code}`;
    try {
      if (navigator.share) { await navigator.share({ title: '一閃', text, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    copy(url);
  });
  $('#b-copy').addEventListener('click', () => room && copy(shareUrl()));
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('リンクをコピーしました'); }
    catch (e) { toast(text, 5000); }
  }
  $('#b-ready').addEventListener('click', () => {
    if (!room) return;
    buzz(15);
    room.update({ rd: lobbyMatch });
    $('#b-ready').disabled = true;
    lobbyUpdate();
  });

  // 外部につなげないページ（Claude アプリ内など）では、通信対戦の代わりに公開版へ案内する
  const framed = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
  function netOff() {
    setTimeout(() => {
      if (battle && battle.mode === 'net') return;
      if (room) leaveLobby();
      $('#net-off').hidden = false;
      $('#b-create').disabled = true;
      $('#b-join').disabled = true;
    }, 0);
  }
  onNetBlocked(netOff);

  function lobbyUpdate() {
    if (!room) return;
    if (battle && battle.mode === 'net') {
      if (battle.opp.check) battle.opp.check();
      if (!$('#m-result').hidden) {
        const again = $('#res-buttons .btn-main');
        if (room.status === 'left' && !battle.leftShown) {
          battle.leftShown = true;
          toast('相手が部屋を出ました', 3000);
          if (again) { again.disabled = true; again.querySelector('b').textContent = '相手不在'; }
        } else if (room.status === 'paired' && room.opp && room.opp.rd > battle.m && !battle.wantShown) {
          battle.wantShown = true;
          toast('相手がもう一戦を待っています', 3000);
          if (again) again.classList.add('beckon');
        }
      }
      return;
    }
    renderRelay();
    const o = room.opp;
    const st = room.status;
    if (st !== room.heard) { if (st === 'paired') sound.play('join'); room.heard = st; }
    const msg = {
      connecting: '中継サーバーに接続しています…',
      waiting: `相手を待っています。2台目で「対戦」→ 番号 ${room.code} を入れて「入る」`,
      searching: '部屋を探しています…',
      paired: '相手が来た！ 準備ができたら「準備OK」',
      full: 'この部屋にはほかの人がいます。少し待つか、番号を確かめてください',
      left: '相手が部屋を出ました',
    }[st] || '';
    let line = msg;
    if (st === 'connecting' && Date.now() - room.started > 9000) {
      if (framed && room.links === 0) { netOff(); return; }
      line = 'つながりにくいようです。通信環境を確認してください（そのまま待つこともできます）';
    }
    if (st === 'searching' && Date.now() - room.started > 12000) line = `部屋 ${room.code} が見つかりません。1台目の画面の番号と同じか確かめてください`;
    $('#room-status').textContent = line;
    $('#lb-op').textContent = o && st !== 'full' ? o.name : '……';
    const meReady = room.st.rd >= lobbyMatch;
    const opReady = o && o.rd >= lobbyMatch;
    $('#lb-me-st').textContent = meReady ? '準備OK' : '準備中';
    $('#lb-me-st').classList.toggle('ok', meReady);
    $('#lb-op-st').textContent = !o || st !== 'paired' ? '待機中' : opReady ? '準備OK' : '準備中';
    $('#lb-op-st').classList.toggle('ok', !!opReady && st === 'paired');
    $('#b-ready').disabled = st !== 'paired' || meReady;
    if (st === 'paired' && meReady && opReady && current === 'lobby') startNet(lobbyMatch);
    else if (st === 'paired' && meReady && !opReady) $('#room-status').textContent = '相手の準備を待っています…';
  }

  // 中継サーバーごとのつながり具合（つながらないときの手がかり）
  function renderRelay() {
    if (!room) return;
    const rep = room.relay.report();
    const okN = rep.filter((r) => r.state === 'ok').length;
    const peerN = rep.filter((r) => r.peer).length;
    const dots = $('#relay-dots');
    if (dots.children.length !== rep.length) { dots.textContent = ''; for (let i = 0; i < rep.length; i++) dots.append(document.createElement('i')); }
    rep.forEach((r, i) => { dots.children[i].className = r.peer ? 'peer' : r.state; });
    $('#relay-sum').textContent = `中継サーバー ${okN}/${rep.length}`;
    if ($('#relay-detail').hidden) return;
    const mark = (v, y, n, w) => { const td = document.createElement('td'); td.textContent = v === true ? y : v === false ? n : w; td.className = v === true ? 'y' : v === false ? 'n' : 'w'; return td; };
    const rows = $('#relay-rows');
    rows.textContent = '';
    const anyPeer = peerN > 0 || !!room.opp;
    for (const r of rep) {
      const tr = document.createElement('tr');
      const name = document.createElement('td'); name.textContent = r.name;
      const conn = r.state === 'ok' ? true : r.state === 'fail' ? false : null;
      tr.append(name, mark(conn, '○', r.refused ? `×(${r.refused})` : '×', '…'), mark(r.state === 'ok' ? r.echo : null, '○', '×', '―'), mark(anyPeer ? r.peer : null, '○', '×', '―'));
      rows.append(tr);
    }
    $('#relay-peer').textContent = peerN > 0 ? `相手の信号：届いています（${peerN}つのサーバー経由）` : '相手の信号：まだ届いていません';
  }
  $('#relay-line').addEventListener('click', () => {
    const d = $('#relay-detail');
    d.hidden = !d.hidden;
    $('#relay-line').setAttribute('aria-expanded', String(!d.hidden));
    renderRelay();
  });

  function startNet(m) {
    if (!room) return;
    room.inMatch = true;
    const o = room.opp;
    battle = new Battle({
      mode: 'net', room, m, opp: new NetOpp(room, m), oppName: o ? o.name : '相手', oppTitle: o ? o.title : '', oppLook: NET_LOOK, timer: 10, intro: '通信対戦',
    });
    battle.run();
  }

  function rematch(m) {
    if (!room || room.status !== 'paired') { toast('相手がいません'); battle = null; leaveLobby(); show('title'); refreshTitle(); return; }
    lobbyMatch = m;
    battle = null;
    room.update({ rd: m });
    show('lobby');
    $('#lobby-start').hidden = true;
    $('#lobby-room').hidden = false;
    $('#b-ready').querySelector('b').textContent = 'もう一戦';
    lobbyUpdate();
  }

  // ---- 起動 ------------------------------------------------------------------
  setSound(store.d.sound, { boot: true });
  refreshTitle();
  show('title');
  (async () => {
    if (!store.d.name) await askName();
    const code = digits(params.get('room')).slice(0, 4);
    if (code.length === 4) {
      openLobby(code);
      enterRoom(code, 'g');
    }
  })();
  // ズーム防止（iOS のダブルタップ・ピンチ）
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  addEventListener('beforeunload', () => { if (room) room.close(); });
  // iPhone では beforeunload が来ないことがあるので pagehide でも退出を伝える
  addEventListener('pagehide', () => { if (room) room.close(); });
  addEventListener('pageshow', (e) => {
    // 戻るボタンなどでページが復元されたとき、閉じた部屋に居続けないようにする
    if (e.persisted && room && room.closed) {
      if (battle) { battle.abort(); battle = null; }
      room = null;
      $('#lobby-start').hidden = false;
      $('#lobby-room').hidden = true;
      if (current === 'battle' || current === 'lobby') { openLobby(); toast('通信が切れました。もう一度入ってください', 3000); }
    }
  });
  // スマホで裏に回して戻ったとき、通信をすぐ立て直す
  document.addEventListener('visibilitychange', () => { if (!document.hidden && room) room.wake(); });
  addEventListener('online', () => { if (room) room.wake(); });
  if (document.fonts) document.fonts.ready.then(() => stage.measure());
  if (params.has('debug')) window.__issen = { stage, store, sound, get battle() { return battle; }, get room() { return room; } };
}
