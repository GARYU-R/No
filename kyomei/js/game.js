'use strict';
// ---------------- ゲーム本体：進行・会話・マップ・セーブ・設定 ----------------
const Game = (() => {
  const $ = s => document.querySelector(s);
  const TIME = ['day', 'eve', 'night'], TIMEJ = ['昼', '夕方', '夜'];
  // localStorage が使えない環境でも止まらないように
  const mem = {};
  const store = {
    get(k) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : (mem[k] || null); } catch (e) { return mem[k] || null; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  };
  let S = null, meta = store.get('mr_meta') || { cleared: false, ends: [], carry: [], read: {} };
  let V = null; // 会話の再生状態
  const typing = { timer: null, full: '', done: true };
  let auto = false, skip = false, autoT = null, log = [];

  function newState(name) {
    return { name, day: 0, slot: 0, step: 'pro', cur: 'prologue', aff: { y: 0, r: 0, m: 0, s: 0 }, stage: { y: 0, r: 0, m: 0, s: 0 }, trust: 0, reso: 0,
      techs: ['slash', 'shadow', 'rewind'].concat(meta.carry || []), partner: 'y', lastTuned: true, endPick: '', visits: { station: 0, live: 0, sea: 0 },
      stats: { reso: 0, disso: 0, maxCombo: 0, tuned: 0, broken: 0, ult: 0 }, ngp: meta.cleared ? 1 : 0 };
  }
  function toast(html) { const d = document.createElement('div'); d.innerHTML = html; $('#toast').appendChild(d); setTimeout(() => d.remove(), 2900); }
  function pop(txt, neg, i) { setTimeout(() => { const d = document.createElement('div'); d.className = 'pop' + (neg ? ' neg' : ''); d.style.top = (24 + i * 7) + '%'; d.textContent = txt; $('#app').appendChild(d); setTimeout(() => d.remove(), 1600); }, i * 160); }
  function showOnly(id) { ['vn', 'map', 'title', 'endscr'].forEach(k => $('#' + k).classList.toggle('hide', k !== id)); }

  // ---------- 背景・立ち絵 ----------
  let bgKey = '', spKey = '';
  function setBg(id, time, quiet) { time = time || TIME[Math.min(2, S ? S.slot : 2)]; const k = id + time; if (k === bgKey) return; bgKey = k; const b = $('#bg'); b.innerHTML = Art.bg(id, time); if (!quiet) { b.classList.remove('fade'); void b.offsetWidth; b.classList.add('fade'); } V && (V.bg = [id, time]); }
  function setSprite(who, ex, quiet) {
    const sp = $('#sprite'); if (!who) { sp.innerHTML = ''; spKey = ''; sp.classList.remove('side'); return; }
    const k = who + ex; sp.classList.remove('dim');
    if (k !== spKey) { const isNew = !spKey.startsWith(who); spKey = k; sp.innerHTML = Art.char(who, ex); if (!quiet) { sp.classList.remove('in', 'hop'); void sp.offsetWidth; sp.classList.add(isNew ? 'in' : 'hop'); } }
    else if (!quiet) { sp.classList.remove('in', 'hop'); void sp.offsetWidth; sp.classList.add('hop'); }
  }
  $('#sprite').addEventListener('click', e => { if (!spKey) return; e.stopPropagation(); const sp = $('#sprite'); sp.classList.remove('in', 'hop'); void sp.offsetWidth; sp.classList.add('hop'); AudioSys.sfx(spKey[0] === 'y' ? 'chime' : 'ui'); });

  // ---------- 会話エンジン ----------
  function startScene(id, resume) {
    S.cur = id; showOnly('vn'); $('#choices').innerHTML = '';
    V = { id, q: Story.scene(id, S).slice(), pos: 0, picks: [], bg: null };
    badge();
    if (resume) {
      const picks = resume.picks.slice(); let i = 0;
      while (i < resume.pos && i < V.q.length) {
        const c = V.q[i];
        if (typeof c === 'string') { const p = c.split('|'); if (p.length === 3) setSprite(p[0], p[1], true); }
        else if (c.ch) { const pk = picks.shift(); if (pk !== undefined && c.ch[pk]) { V.picks.push(pk); V.q.splice(i + 1, 0, ...c.ch[pk][2]); } }
        else applyCmd(c, true);
        i++;
      }
      V.pos = Math.min(resume.pos, V.q.length);
    } else { setSprite(null); }
    vnStep();
  }
  function badge() { $('#daybadge').innerHTML = S.day > 0 ? `DAY <b>${S.day}</b><span>${TIMEJ[Math.min(2, S.slot)]}</span>` : '<span>前夜</span>'; }
  function applyCmd(c, silent) {
    if (c.bg) setBg(c.bg, c.time, silent);
    if ('bgm' in c) AudioSys.play(c.bgm);
    if (c.hide) setSprite(null);
    if (silent) return;
    if (c.fx === 'flash') FX.flash($('#flash'), '#fff', 400, 0.8);
    if (c.fx === 'shake') { FX.shake($('#app'), 12, 400); AudioSys.sfx('boom'); }
    if (c.fx === 'bell') { FX.flash($('#flash'), '#ff1230', 900, 0.8); FX.shake($('#app'), 10, 700); AudioSys.sfx('bigbell'); }
    if (c.unlock && !S.techs.includes(c.unlock)) { S.techs.push(c.unlock); AudioSys.sfx('unlock'); toast(`新しい技 <b>「${Battle.TECHS[c.unlock].name}」</b>`); }
    if (c.add) effects(c.add);
  }
  function effects(e) {
    let i = 0;
    for (const k of ['y', 'r', 'm', 's']) if (e[k]) { S.aff[k] += e[k]; pop(`♥ ${Story.HERO[k].name} +${e[k]}`, false, i++); }
    if (e.tr) { S.trust += e.tr; pop(`信頼 +${e.tr}`, false, i++); }
    if (e.re) { S.reso += e.re; pop(`共鳴度 +${e.re}`, false, i++); }
    if (e.set) Object.assign(S, e.set);
    if (i > 0) AudioSys.sfx('heart');
  }
  function vnStep() {
    clearTimeout(autoT);
    while (V && V.pos < V.q.length) {
      const c = V.q[V.pos];
      if (typeof c === 'string') return showLine(c);
      if (c.ch) return showChoice(c);
      applyCmd(c, false); V.pos++;
    }
    endScene();
  }
  function showLine(c) {
    const p = c.split('|'); let name = '', text = c, who = null;
    if (p.length === 2) { name = p[0] === 'p' ? S.name : '？？？'; text = p[1]; $('#sprite').classList.toggle('dim', !!spKey); }
    else if (p.length === 3) { who = p[0]; name = Story.HERO[who].name; text = p[2]; setSprite(who, p[1]); }
    else { const sp = $('#sprite'); sp.classList.remove('dim', 'talk'); if (spKey && !skip) { void sp.offsetWidth; sp.classList.add('talk'); } }
    text = text.replace(/\{n\}/g, S.name);
    $('#tname').textContent = name; const tt = $('#ttext'); tt.classList.toggle('nar', !name);
    log.push([name, text]); if (log.length > 150) log.shift();
    const rk = V.id + '|' + c.slice(0, 18), wasRead = !!meta.read[rk]; meta.read[rk] = 1; V.lineRead = wasRead;
    typing.full = text; typing.done = false; $('#tnext').classList.remove('on'); clearInterval(typing.timer);
    if (skip && !wasRead) setSkip(false);
    if (skip) { tt.textContent = text; finishLine(); return; }
    let i = 0; tt.textContent = ''; const pitch = { y: 4, r: 6, m: 1, s: 8 }[who] || (p[0] === 'p' ? 3 : 0);
    typing.timer = setInterval(() => { i++; tt.textContent = text.slice(0, i); if (i % 3 === 1 && name) AudioSys.sfx('blip', pitch); if (i >= text.length) finishLine(); }, Math.max(4, CFG.speed * TS));
  }
  function finishLine() {
    clearInterval(typing.timer); $('#ttext').textContent = typing.full; typing.done = true; $('#tnext').classList.add('on');
    if (skip) autoT = setTimeout(next, 45 * TS); else if (auto) autoT = setTimeout(next, (900 + typing.full.length * 55) * TS);
  }
  function next() { if (!V || !$('#modal').classList.contains('hide')) return; if ($('#choices').children.length) return; if (!typing.done) return finishLine(); V.pos++; vnStep(); }
  function showChoice(c) {
    setSkip(false); const box = $('#choices'); $('#tnext').classList.remove('on'); $('#sprite').classList.add('side');
    box.innerHTML = c.ch.map((o, i) => `<button data-i="${i}"><i>${i + 1}</i>${o[0].replace(/\{n\}/g, S.name)}</button>`).join('');
    box.onclick = e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.i, o = c.ch[i]; box.innerHTML = ''; $('#sprite').classList.remove('side'); AudioSys.sfx('pick'); log.push(['▶', o[0]]); V.picks.push(i); effects(o[1] || {}); V.q.splice(V.pos + 1, 0, ...(o[2] || [])); V.pos++; vnStep(); };
  }
  function setSkip(v) { skip = v; $('#vbar [data-a=skip]').classList.toggle('on', v); if (v && typing.done) next(); else if (v) finishLine(); }
  function setAuto(v) { auto = v; $('#vbar [data-a=auto]').classList.toggle('on', v); clearTimeout(autoT); if (v && typing.done) autoT = setTimeout(next, 900 * TS); }
  $('#tbox').addEventListener('click', () => { AudioSys.init(); next(); });
  $('#bg').addEventListener('click', () => { if (!$('#vn').classList.contains('hide')) next(); });
  $('#vbar').addEventListener('click', e => {
    const a = e.target.dataset.a; if (!a) return; AudioSys.sfx('ui');
    if (a === 'auto') setAuto(!auto); else if (a === 'skip') setSkip(!skip); else if (a === 'log') openLog(); else if (a === 'save') openSaves('save'); else if (a === 'load') openSaves('load'); else if (a === 'cfg') openCfg();
  });
  function endScene() { store.set('mr_meta', meta); const id = V.id; V = null; $('#tnext').classList.remove('on'); afterScene(id); }

  // ---------- 進行 ----------
  function afterScene(id) {
    const a = id.split(':');
    if (id === 'prologue') { S.step = 'battle'; return runBattle(0); }
    if (id === 'prologue2') { S.day = 1; S.slot = 0; return toMap(); }
    if (a[0] === 'ev') { S.stage[a[1]] = Math.max(S.stage[a[1]], +a[2] + 1); return slotDone(); }
    if (a[0] === 'hang' || a[0] === 'solo') return slotDone();
    if (a[0] === 'n' && a[2] === 'pre') { S.step = 'battle'; return runBattle(S.day); }
    if (a[0] === 'n' && a[2] === 'post') { if (S.day >= 7) { S.step = 'final'; return startScene('final'); } S.day++; S.slot = 0; return toMap(); }
    if (id === 'final') { const e = Story.endingId(S); S.step = 'end'; S.endId = e; return startScene('end:' + e); }
    if (a[0] === 'end') return endScreen(a[1]);
    toMap();
  }
  function slotDone() { S.slot++; if (S.slot >= 2) { S.slot = 2; S.step = 'partner'; partnerSelect(); } else toMap(); }
  function runBattle(i) { setSprite(null); showOnly(''); setAuto(false); setSkip(false); Battle.start(i, S, () => { if (i === 0) { S.step = 'scene'; startScene('prologue2'); } else { S.step = 'scene'; startScene('n:' + S.day + ':post'); } }); }

  function toMap() {
    S.step = 'map'; S.cur = ''; setSprite(null); showOnly('map'); setAuto(false); setSkip(false); autosave();
    setBg('street', TIME[S.slot]); AudioSys.play('daily');
    const locs = Story.LOCS.filter(l => !l.from || S.day >= l.from);
    $('#map').innerHTML = `<div class="mh"><h1>DAY <b>${S.day}</b><span>${TIMEJ[S.slot]}</span></h1><div><p>どこへ行く？　夜にはずれ者が出る</p></div>
<div class="mbtns"><button data-a="save">SAVE</button><button data-a="load">LOAD</button><button data-a="cfg">設定</button><button data-a="title">TITLE</button></div></div>
<div class="grid">${locs.map((l, i) => {
      const w = l.who, st = w ? S.stage[w] : 0;
      return `<button class="loc${w && st === 0 ? ' new' : ''}" data-id="${l.id}" style="animation-delay:${i * 0.05}s"><div class="lbg">${Art.bg(l.id, TIME[S.slot])}</div><span class="lk">${i + 1}</span>
${w && (st > 0 || w === 'y') ? `<div class="lf">${Art.char(w, 'smile', true)}</div><div class="pips">${[0, 1, 2, 3].map(n => `<i class="${n < st ? 'on' : ''}"></i>`).join('')}</div>` : ''}
<div class="ln"><small>${l.sub}</small>${l.name}</div></button>`;
    }).join('')}</div>
<div class="stat">${['y', 'r', 'm', 's'].filter(k => S.stage[k] > 0 || k === 'y').map(k => `<div class="sbar">♥${Story.HERO[k].name}<u><i style="width:${Math.min(100, S.aff[k] / 16 * 100)}%"></i></u></div>`).join('')}
<div class="sbar">信頼<u><i style="width:${Math.min(100, S.trust / 12 * 100)}%"></i></u></div><div class="sbar">共鳴度<u><i style="width:${Math.min(100, S.reso / 30 * 100)}%"></i></u></div><div class="sbar">調律 ${S.stats.tuned}／破砕 ${S.stats.broken}</div></div>`;
    $('#map').onclick = e => {
      const b = e.target.closest('.loc'), a = e.target.dataset.a;
      if (a) { AudioSys.sfx('ui'); if (a === 'save') openSaves('save'); else if (a === 'load') openSaves('load'); else if (a === 'cfg') openCfg(); else if (a === 'title') showTitle(); return; }
      if (b) visit(b.dataset.id);
    };
  }
  function visit(id) {
    AudioSys.init(); AudioSys.sfx('pick'); const l = Story.LOCS.find(x => x.id === id); S.step = 'scene';
    if (l.who) { const st = S.stage[l.who]; startScene(st < 4 ? `ev:${l.who}:${st}` : `hang:${l.who}`); }
    else { const n = S.visits[id]++; startScene(`solo:${id}:${n}:${Story.top(S) || ''}`); }
  }
  function partnerSelect() {
    showOnly(''); setSprite(null); setBg('street', 'night'); AudioSys.play('night'); autosave();
    let ks = ['y', 'r', 'm', 's'].filter(k => k === 'y' || S.stage[k] > 0);
    if (S.day === 6) { ks = ks.filter(k => k !== 'y'); ks.push('none'); }
    const md = $('#modal'); md.classList.remove('hide');
    md.innerHTML = `<div class="mbox"><h2>DAY ${S.day}　夜<span style="font-size:14px;font-style:normal">誰と行く？</span></h2>${S.day === 6 ? '<p style="font-weight:700;color:#e8c8cc">今夜、ユラは鐘のそばを離れられない。</p>' : ''}
<div class="pcards">${ks.map(k => { const tl = k === 'none' ? [] : [k + '1', k + '2'].filter(t => S.techs.includes(t) && (t.endsWith('1') || S.aff[k] >= 8)); return `<button class="pcard" data-k="${k}">${k === 'none' ? '<div class="pf"></div>' : `<div class="pf">${Art.char(k, 'smile', true)}</div>`}<b>${Story.HERO[k].name}</b><small>${Story.HERO[k].pas}</small><em>${tl.length ? '技：' + tl.map(t => Battle.TECHS[t].name).join('・') : k === 'none' ? '' : '（まだ技を教わっていない）'}</em></button>`; }).join('')}</div></div>`;
    md.onclick = e => { const b = e.target.closest('.pcard'); if (!b) return; AudioSys.init(); AudioSys.sfx('pick'); S.partner = b.dataset.k; md.classList.add('hide'); md.onclick = null; S.step = 'scene'; startScene('n:' + S.day + ':pre'); };
    const f = md.querySelector('.pcard'); if (f) f.focus();
  }

  // ---------- セーブ／ロード ----------
  function snapshot() { return { S: JSON.parse(JSON.stringify(S)), vn: V ? { id: V.id, pos: V.pos, picks: V.picks.slice() } : null, date: new Date().toLocaleString('ja-JP'), label: `DAY ${S.day} ${TIMEJ[Math.min(2, S.slot)]}` }; }
  function autosave() { if (S) store.set('mr_save_auto', snapshot()); }
  function loadSnap(d) {
    if (!d || !d.S) return; hideModal(); S = d.S; bgKey = ''; spKey = ''; log = []; setSprite(null); $('#choices').innerHTML = ''; if (Battle.active()) { /* 戦闘中のロードは扱わない */ }
    $('#battle').classList.add('hide'); AudioSys.play(null);
    if (d.vn) { S.step = 'scene'; startScene(d.vn.id, d.vn); }
    else if (S.step === 'partner') partnerSelect(); else if (S.step === 'battle') { if (S.day === 0) startScene('prologue'); else startScene('n:' + S.day + ':pre'); }
    else toMap();
    toast('ロードしました');
  }
  function openSaves(mode) {
    if (mode === 'save' && (!S || Battle.active())) return;
    const slots = ['auto', 1, 2, 3, 4, 5];
    modal(`<h2>${mode === 'save' ? 'SAVE' : 'LOAD'}<button data-x>とじる</button></h2>` + slots.map(n => { const d = store.get('mr_save_' + n); return (mode === 'save' && n === 'auto') ? '' : `<button class="slot" data-n="${n}"><b>${n === 'auto' ? 'AUTO' : '0' + n}</b><div>${d ? `${d.label}　${d.S.name}<small>${d.date}</small>` : '<small>— 空き —</small>'}</div></button>`; }).join(''),
      e => { const b = e.target.closest('.slot'); if (!b) return; const n = b.dataset.n; if (mode === 'save') { store.set('mr_save_' + n, snapshot()); AudioSys.sfx('pick'); toast('セーブしました'); closeModal(); } else { const d = store.get('mr_save_' + n); if (d) { AudioSys.sfx('pick'); loadSnap(d); } } });
  }
  function modal(html, onclick) { const md = $('#modal'); md.classList.remove('hide'); md.innerHTML = `<div class="mbox">${html}</div>`; md.onclick = e => { if (e.target.dataset.x !== undefined || e.target === md) return closeModal(); onclick && onclick(e); }; }
  function hideModal() { const md = $('#modal'); md.classList.add('hide'); md.innerHTML = ''; md.onclick = null; md.oninput = null; }
  function closeModal() { hideModal(); }
  function openLog() { modal('<h2>BACKLOG<button data-x>とじる</button></h2>' + log.slice(-60).map(l => `<div class="logl"><b>${l[0]}</b>${l[1]}</div>`).join('')); const b = $('.mbox'); b.scrollTop = b.scrollHeight; }
  function openCfg() {
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, t]) => `<button data-k="${k}" data-v="${v}" class="${CFG[k] === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    const draw = () => modal(`<h2>設定<button data-x>とじる</button></h2>
<div class="mrow"><label>全体の音量</label><input type="range" min="0" max="100" value="${CFG.master * 100}" data-r="master"></div>
<div class="mrow"><label>BGM</label><input type="range" min="0" max="100" value="${CFG.music * 100}" data-r="music"></div>
<div class="mrow"><label>効果音</label><input type="range" min="0" max="100" value="${CFG.sfx * 100}" data-r="sfx"></div>
<div class="mrow"><label>ミュート</label>${seg('mute', [[false, 'OFF'], [true, 'ON']])}</div>
<div class="mrow"><label>演出の強さ</label>${seg('fx', [[0, '弱（揺れ・点滅を抑える）'], [1, '標準'], [2, '強']])}</div>
<div class="mrow"><label>文字の速さ</label>${seg('speed', [[50, 'ゆっくり'], [28, '標準'], [10, '速い']])}</div>
<div class="mrow"><label>リズム判定</label>${seg('easy', [[false, 'ふつう'], [true, 'やさしい']])}</div>
<div class="mrow"><label>判定補正<br><small id="offv">${CFG.off > 0 ? '+' : ''}${CFG.off}ms</small></label><input type="range" min="-200" max="200" step="10" value="${CFG.off}" data-o="off"></div>
<p style="font-size:12px;color:#c8b4b6;margin:-6px 0 8px 122px">早く叩いてしまう／音が遅れて聞こえる（Bluetooth等）ときは＋へ</p>
<div class="mrow"><label>画面下の余白</label>${seg('pad', [[0, 'なし'], [40, '小'], [90, '大']])}</div>
<p style="font-size:12px;color:#c8b4b6;margin:-6px 0 0 122px">スマホで画面の下が切れるときに</p>`,
      e => { const b = e.target.closest('[data-k]'); if (!b) return; let v = b.dataset.v; v = v === 'true' ? true : v === 'false' ? false : +v; CFG[b.dataset.k] = v; saveCfg(); AudioSys.sfx('ui'); draw(); });
    draw();
    $('#modal').oninput = e => { const r = e.target.dataset.r; if (r) { CFG[r] = e.target.value / 100; saveCfg(); } if (e.target.dataset.o) { CFG.off = +e.target.value; $('#offv').textContent = (CFG.off > 0 ? '+' : '') + CFG.off + 'ms'; saveCfg(); } };
  }
  function fit() { const v = window.visualViewport; document.documentElement.style.setProperty('--h', (v ? v.height : window.innerHeight) + 'px'); document.documentElement.style.setProperty('--pad', (CFG.pad || 0) + 'px'); setTimeout(() => window.dispatchEvent(new Event('resize')), 30); }
  function saveCfg() { store.set('mr_cfg', CFG); AudioSys.apply(); document.documentElement.style.setProperty('--pad', (CFG.pad || 0) + 'px'); }

  // ---------- タイトル・エンディング・おまけ ----------
  function showTitle() {
    S = null; V = null; showOnly('title'); setSprite(null); $('#battle').classList.add('hide'); AudioSys.play('title');
    const has = ['auto', 1, 2, 3, 4, 5].some(n => store.get('mr_save_' + n));
    $('#title').innerHTML = `<div class="rings"><i></i><i></i><i></i><i></i></div><div class="tch">${Art.char('y', 'smile')}</div>
<div class="logo"><div class="l1">ユラと</div><div class="l2">真夜中</div><div class="l3">の共鳴</div><div class="l4">MIDNIGHT RESONANCE</div></div>
<div class="menu"><button data-a="new">はじめから<small>${meta.cleared ? 'NEW GAME＋' : 'NEW GAME'}</small></button>${has ? '<button data-a="cont">つづきから<small>CONTINUE</small></button><button data-a="load">ロード<small>LOAD</small></button>' : ''}
${meta.cleared ? '<button data-a="omake">おまけ<small>EXTRA</small></button>' : ''}<button data-a="cfg">設定<small>CONFIG</small></button></div><div class="zebra"></div>`;
    $('#title').onclick = e => {
      const b = e.target.closest('[data-a]'); if (!b) return; AudioSys.init(); AudioSys.sfx('pick'); const a = b.dataset.a;
      if (a === 'new') askName(); else if (a === 'cont') loadSnap(store.get('mr_save_auto') || [1, 2, 3, 4, 5].map(n => store.get('mr_save_' + n)).find(Boolean)); else if (a === 'load') openSaves('load'); else if (a === 'cfg') openCfg(); else if (a === 'omake') openOmake();
    };
    const f = $('#title .menu button'); if (f) f.focus();
  }
  function askName() {
    modal(`<h2>あなたの名前<button data-x>もどる</button></h2><input type="text" id="nm" maxlength="8" value="がりゅう"><div style="text-align:right"><button class="btn" data-ok>これで始める</button></div>${meta.cleared ? '<p style="margin-top:12px;font-size:13px;color:#e8c8cc">周回：覚えた技と、少しの絆を引き継ぎます。</p>' : ''}`,
      e => { if (e.target.dataset.ok === undefined) return; begin(); });
    const i = $('#nm'); i.focus(); i.select(); i.onkeydown = e => { if (e.key === 'Enter') begin(); e.stopPropagation(); };
    function begin() { const n = ($('#nm').value || '').trim() || 'がりゅう'; $('#modal').classList.add('hide'); $('#modal').onclick = null; S = newState(n); if (meta.cleared) for (const k of ['y', 'r', 'm', 's']) S.aff[k] = 2; log = []; bgKey = ''; AudioSys.sfx('bigbell'); FX.flash($('#flash'), '#ff1230', 700, 0.9); startScene('prologue'); }
  }
  function endScreen(id) {
    meta.cleared = true; if (!meta.ends.includes(id)) meta.ends.push(id);
    meta.carry = S.techs.filter(t => !['slash', 'shadow', 'rewind'].includes(t)); store.set('mr_meta', meta);
    showOnly('endscr'); setSprite(null);
    $('#endscr').innerHTML = `<small>ENDING ${meta.ends.length} / 6</small><h1>${Story.END_TITLE[id]}</h1>
<div class="rs"><span>調律<b>${S.stats.tuned}</b></span><span>破砕<b>${S.stats.broken}</b></span><span>共鳴<b>${S.stats.reso}</b></span><span>不協和<b>${S.stats.disso}</b></span><span>最大コンボ<b>${S.stats.maxCombo}</b></span><span>奥義<b>${S.stats.ult}</b></span></div>
<p>${id === 'true' ? 'すべての音が、ずれたまま、合った。ありがとう。' : '別の誰かと、別の鳴らしかたで、結末は変わる。<br>覚えた技は次の周回に引き継がれ、「おまけ」でヒントと音楽室がひらく。'}</p><button class="btn" id="endok">タイトルへ</button>`;
    $('#endok').onclick = () => { AudioSys.sfx('pick'); showTitle(); };
  }
  function openOmake() {
    let vc = 'y', ve = 'smile';
    const draw = () => {
      modal(`<h2>おまけ<button data-x>とじる</button></h2><h3 style="color:var(--red);margin:6px 0">エンディング</h3><div class="omake">${Object.keys(Story.END_TITLE).map(k => `<div class="er${meta.ends.includes(k) ? ' got' : ''}">${meta.ends.includes(k) ? '◆ ' + Story.END_TITLE[k] : '◇ ？？？'}<small>${Story.END_HINT[k]}</small></div>`).join('')}</div>
<h3 style="color:var(--red);margin:14px 0 6px">音楽室</h3><div class="seg" style="flex-wrap:wrap">${AudioSys.songs().map(([k, t]) => `<button data-song="${k}" class="${AudioSys.cur() === k ? 'on' : ''}" style="flex:1 1 45%">${t}</button>`).join('')}</div>
<h3 style="color:var(--red);margin:14px 0 6px">ギャラリー</h3><div class="viewer"><div class="vf">${Art.char(vc, ve)}</div><div><div class="vb">${['y', 'r', 'm', 's'].map(k => `<button data-vc="${k}" class="${vc === k ? 'on' : ''}">${Story.HERO[k].name}</button>`).join('')}</div><div class="vb" style="margin-top:8px">${Object.keys(Art.EX).map(k => `<button data-ve="${k}" class="${ve === k ? 'on' : ''}">${k}</button>`).join('')}</div></div></div>`,
        e => { const d = e.target.dataset; if (d.song) AudioSys.play(d.song); else if (d.vc) vc = d.vc; else if (d.ve) ve = d.ve; else return; AudioSys.sfx('ui'); draw(); });
    };
    draw();
  }

  // ---------- キーボード ----------
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    const k = e.key.toLowerCase(), md = $('#modal');
    if (k === 'escape' && !md.classList.contains('hide') && !md.querySelector('.pcard')) return closeModal();
    if (!md.classList.contains('hide')) { if (/^[1-9]$/.test(k)) { const b = md.querySelectorAll('.pcard')[+k - 1]; if (b) b.click(); } return; }
    if (Battle.active()) return;
    if (!$('#vn').classList.contains('hide')) {
      const ch = $('#choices').children;
      if (ch.length) { if (/^[1-9]$/.test(k) && ch[+k - 1]) ch[+k - 1].click(); else if (k === 'arrowdown' || k === 'arrowup') { const i = [...ch].indexOf(document.activeElement); ch[(i + (k === 'arrowdown' ? 1 : ch.length - 1) + (i < 0 && k === 'arrowup' ? 1 : 0)) % ch.length].focus(); e.preventDefault(); } return; }
      if (k === ' ' || k === 'enter') { e.preventDefault(); next(); } else if (k === 'a') setAuto(!auto); else if (k === 's') setSkip(!skip); else if (k === 'l') openLog(); else if (k === 'control') setSkip(true);
    } else if (!$('#map').classList.contains('hide')) { if (/^[1-9]$/.test(k)) { const b = document.querySelectorAll('.loc')[+k - 1]; if (b) b.click(); } }
  });
  window.addEventListener('resize', () => FX.resize());
  window.addEventListener('error', e => { try { console.error(e.error || e.message); } catch (x) { } });
  AudioSys.onBeat(() => { if (!Battle.active() || CFG.fx === 0) return; try { $('#bpulse').animate([{ opacity: 0.38, transform: 'scale(1.06)' }, { opacity: 0.12, transform: 'scale(1)' }], { duration: 260 }); $('#bbg').animate([{ transform: 'scale(1.015)' }, { transform: 'scale(1)' }], { duration: 240 }); } catch (x) { } });

  // ---------- 起動 ----------
  function boot() {
    Object.assign(CFG, store.get('mr_cfg') || {}); fit(); if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { document.documentElement.style.setProperty('--h', window.visualViewport.height + 'px'); }); window.addEventListener('orientationchange', () => setTimeout(fit, 300));
    if (/[?&]fast/.test(location.search)) TS = 0.02;
    const fill = $('#ldfill'), txt = $('#ldtxt'); let p = 0;
    const steps = [() => Art.char('y', 'smile'), () => Art.char('r', 'smile'), () => Art.char('m', 'smile'), () => Art.char('s', 'smile'), () => Art.bg('shrine', 'night'), () => Art.enemy('void')];
    const tick = () => { try { steps[p](); } catch (e) { } p++; fill.style.width = (p / steps.length * 100) + '%'; if (p < steps.length) setTimeout(tick, 90 * TS); else { txt.textContent = 'TAP TO START'; txt.classList.add('go'); const go = () => { AudioSys.init(); $('#loading').classList.add('hide'); showTitle(); document.removeEventListener('keydown', go); }; $('#loading').onclick = go; document.addEventListener('keydown', go); } };
    setTimeout(tick, 150 * TS);
  }
  boot();
  return { state: () => S, vn: () => V, next, toMap, visit, meta: () => meta };
})();
