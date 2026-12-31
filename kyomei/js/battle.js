'use strict';
// ---------------- 演出エンジン（パーティクル・斬撃・数字） ----------------
const FX = (() => {
  let cv, c2, W = 0, H = 0, ps = [], raf = 0, last = 0, freezeUntil = 0, dpr = 1, extra = null;
  const lv = () => [0.4, 1, 1.5][CFG.fx] || 1;
  function attach(canvas, onFrame) { cv = canvas; c2 = cv.getContext('2d'); extra = onFrame; ps = []; resize(); if (!raf) raf = requestAnimationFrame(loop); }
  function detach() { cancelAnimationFrame(raf); raf = 0; ps = []; cv = null; }
  function resize() { if (!cv) return; const r = cv.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height; cv.width = Math.max(1, W * dpr); cv.height = Math.max(1, H * dpr); }
  function loop(ts) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (ts - last) / 1000 || 0); last = ts;
    try { if (extra) extra(ts); if (ts < freezeUntil || !cv) return; step(dt); draw(); } catch (e) { }
  }
  function step(dt) {
    for (const p of ps) {
      p.life += dt;
      if (p.t === 'spark' || p.t === 'dot' || p.t === 'text' || p.t === 'shard') { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.g || 0) * dt; if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; } if (p.t === 'text' && p.y > p.fy && p.vy > 0) { p.y = p.fy; p.vy *= -0.45; p.vx *= 0.6; } if (p.t === 'shard') p.rot += p.vr * dt; }
      else if (p.t === 'ring') p.r += p.vr * dt;
    }
    ps = ps.filter(p => p.life < p.max);
  }
  function draw() {
    c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, W, H);
    for (const p of ps) {
      const k = 1 - p.life / p.max; c2.globalAlpha = Math.max(0, Math.min(1, k * (p.fade || 1.6)));
      if (p.t === 'spark') { c2.strokeStyle = p.col; c2.lineWidth = p.size; c2.lineCap = 'round'; c2.beginPath(); c2.moveTo(p.x, p.y); c2.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035); c2.stroke(); }
      else if (p.t === 'dot') { c2.fillStyle = p.col; c2.beginPath(); c2.arc(p.x, p.y, p.size * (0.4 + k * 0.6), 0, 7); c2.fill(); }
      else if (p.t === 'shard') { c2.save(); c2.translate(p.x, p.y); c2.rotate(p.rot); c2.fillStyle = p.col; c2.beginPath(); c2.moveTo(-p.size, 0); c2.lineTo(0, -p.size * 0.6); c2.lineTo(p.size, p.size * 0.3); c2.closePath(); c2.fill(); c2.restore(); }
      else if (p.t === 'ring') { c2.strokeStyle = p.col; c2.lineWidth = p.lw * (0.3 + k); c2.beginPath(); c2.arc(p.x, p.y, Math.max(1, p.r), 0, 7); c2.stroke(); }
      else if (p.t === 'slash') {
        const pr = Math.min(1, p.life / (p.max * 0.25)), a = p.ang, dx = Math.cos(a) * p.len, dy = Math.sin(a) * p.len;
        const x0 = p.x - dx, y0 = p.y - dy, x1 = p.x - dx + dx * 2 * pr, y1 = p.y - dy + dy * 2 * pr, cx = p.x + Math.cos(a + 1.57) * p.len * 0.35, cy = p.y + Math.sin(a + 1.57) * p.len * 0.35;
        c2.lineCap = 'round'; c2.shadowColor = p.col; c2.shadowBlur = 24;
        c2.strokeStyle = p.col; c2.lineWidth = p.lw * k * 2.2; c2.beginPath(); c2.moveTo(x0, y0); c2.quadraticCurveTo(cx, cy, x1, y1); c2.stroke();
        c2.strokeStyle = '#fff'; c2.lineWidth = p.lw * k * 0.8; c2.beginPath(); c2.moveTo(x0, y0); c2.quadraticCurveTo(cx, cy, x1, y1); c2.stroke(); c2.shadowBlur = 0;
      }
      else if (p.t === 'wave') { c2.strokeStyle = p.col; c2.lineWidth = p.lw; c2.beginPath(); const w = p.w * (0.3 + (1 - k) * 0.9); for (let i = -w; i <= w; i += 4) { const y = p.y + Math.sin((i / p.wl) * 6.283 + p.life * 20) * p.amp * k; i === -w ? c2.moveTo(p.x + i, y) : c2.lineTo(p.x + i, y); } c2.stroke(); }
      else if (p.t === 'text') {
        const sc = 1 + (p.pop || 0.8) * Math.max(0, 1 - p.life * 7);
        c2.save(); c2.translate(p.x, p.y); c2.scale(sc, sc); c2.rotate(p.rot || 0); c2.font = `italic 900 ${p.size}px "Hiragino Kaku Gothic ProN","Yu Gothic",system-ui,sans-serif`; c2.textAlign = 'center'; c2.textBaseline = 'middle';
        c2.lineJoin = 'round'; c2.lineWidth = p.size * 0.22; c2.strokeStyle = p.stroke || '#000'; c2.strokeText(p.txt, 0, 0); c2.fillStyle = p.col; c2.fillText(p.txt, 0, 0); c2.restore();
      }
    }
    c2.globalAlpha = 1;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function sparks(x, y, n, o) { n = Math.round(n * lv()); for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), sp = rnd(o.sp * 0.3, o.sp); ps.push({ t: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + (o.up || 0), g: o.g || 0, drag: o.drag || 2, life: 0, max: rnd(o.life * 0.5, o.life), size: rnd(o.size * 0.5, o.size), col: o.cols[i % o.cols.length] }); } }
  function dots(x, y, n, o) { n = Math.round(n * lv()); for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), sp = rnd(0, o.sp); ps.push({ t: 'dot', x: x + rnd(-o.spread || 0, o.spread || 0), y: y + rnd(-o.spread || 0, o.spread || 0), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + (o.up || 0), g: o.g || 0, drag: 1, life: 0, max: rnd(o.life * 0.5, o.life), size: rnd(o.size * 0.4, o.size), col: o.cols[i % o.cols.length] }); } }
  function shards(x, y, n) { n = Math.round(n * lv()); for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), sp = rnd(100, 700); ps.push({ t: 'shard', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 150, g: 900, life: 0, max: rnd(0.6, 1.3), size: rnd(6, 22), rot: rnd(0, 6), vr: rnd(-12, 12), col: ['#08040a', '#ff1230', '#7ad8ff', '#fff'][i % 4] }); } }
  function ring(x, y, r, vr, lw, col, max, delay) { setTimeout(() => ps.push({ t: 'ring', x, y, r, vr, lw, col, life: 0, max: max || 0.5 }), (delay || 0) * TS); }
  function slash(x, y, len, lw, col, ang) { ps.push({ t: 'slash', x, y, len, lw, col, ang: ang === undefined ? rnd(-0.9, 0.9) + (Math.random() < 0.5 ? 0 : 3.14) : ang, life: 0, max: 0.32, fade: 2.5 }); }
  function wave(x, y, w, wl, amp, col) { ps.push({ t: 'wave', x, y, w, wl, amp, col, lw: 3, life: 0, max: 0.5 }); }
  function text(x, y, txt, o) { o = o || {}; ps.push({ t: 'text', x, y, fy: y + (o.fall || 30), vx: o.vx === undefined ? rnd(-70, 70) : o.vx, vy: o.vy === undefined ? -330 : o.vy, g: o.g === undefined ? 1100 : o.g, life: 0, max: o.max || 1.0, txt, size: o.size || 40, col: o.col || '#fff', stroke: o.stroke, pop: o.pop, rot: o.rot, fade: 2.2 }); }
  function hitstop(ms) { freezeUntil = performance.now() + ms * TS; return sleep(ms); }
  function flash(el, col, ms, str) { if (!el) return; const s = (str === undefined ? 0.8 : str) * [0.25, 1, 1][CFG.fx]; el.style.background = col; try { el.animate([{ opacity: s }, { opacity: 0 }], { duration: ms * TS + 1, easing: 'ease-out' }); } catch (e) { } }
  function shake(el, mag, ms) { if (!el) return; mag *= [0.2, 1, 1.6][CFG.fx]; const k = []; for (let i = 0; i < 8; i++) k.push({ transform: `translate(${rnd(-mag, mag) * (1 - i / 8)}px,${rnd(-mag, mag) * (1 - i / 8)}px)` }); k.push({ transform: 'none' }); try { el.animate(k, { duration: ms * TS + 1 }); } catch (e) { } }
  return { attach, detach, resize, sparks, dots, shards, ring, slash, wave, text, hitstop, flash, shake, size: () => [W, H] };
})();

// ---------------- 共鳴バトル ----------------
const Battle = (() => {
  const $ = s => document.querySelector(s);
  const TECHS = {
    slash: { name: '一閃', sub: '基本', desc: '基本の一太刀。いつでも撃てる', cd: 0, mul: 1 },
    shadow: { name: '影踏み', sub: '先制・離脱', desc: '必ず先制し、このターンの被ダメ−60％。小さい光なら必ず会心', cd: 3, mul: 1.25 },
    rewind: { name: '巻き戻し', sub: 'カウンター', desc: '敵の攻撃を無かったことにして撥ね返す。攻撃が来ないと空振り', cd: 3, mul: 0.3 },
    blood: { name: '血影', sub: '後半型', desc: 'HPを6％削る。使うたびに濃くなり、3回目から吸血', cd: 0, mul: 0.5 },
    y1: { name: '鈴結界', sub: 'ユラ', who: 'y', desc: '2ターン被ダメ半減＋回復', cd: 4, mul: 0.5 },
    y2: { name: '鳴神', sub: 'ユラ特別', who: 'y', desc: '大ダメージ。共鳴なら敵をすくませる', cd: 5, mul: 2.2 },
    r1: { name: '魅了ウィンク', sub: 'レナ', who: 'r', desc: '敵の攻撃力を下げ、見とれさせる（共鳴で高確率）', cd: 4, mul: 0.8 },
    r2: { name: 'レオパード・ラッシュ', sub: 'レナ特別', who: 'r', desc: '5連撃。共鳴なら一気にコンボが伸びる', cd: 5, mul: 0.45 },
    m1: { name: 'レーザー', sub: 'ミオ', who: 'm', desc: '耐性とガードを無視して貫く', cd: 3, mul: 1.3 },
    m2: { name: 'ノイズウォール', sub: 'ミオ特別', who: 'm', desc: '3ターン、不協和の反動と隙が消え、コンボも切れない', cd: 6, mul: 0.6 },
    s1: { name: '氷結', sub: 'シズク', who: 's', desc: '敵の溜めを止める。共鳴なら次の行動も凍らせる', cd: 4, mul: 0.9 },
    s2: { name: '零度の一点', sub: 'シズク特別', who: 's', desc: '凍った敵・弱った敵に2倍', cd: 5, mul: 1.6 }
  };
  const ENEMIES = [
    { name: '街灯のまたたき', kind: 'lamp', hp: 70, atk: 8, aff: [1.5, 1, 1], bg: 'shrine', tutorial: true },
    { name: '終電のこだま', kind: 'echo', hp: 330, atk: 15, aff: [1.5, 1, 0.6], bg: 'station' },
    { name: '湯気の残響', kind: 'steam', hp: 430, atk: 17, aff: [0.6, 1, 1.5], bg: 'ramen', drain: true },
    { name: '袖を通されなかった服', kind: 'manne', hp: 530, atk: 19, aff: [1, 1.5, 0.6], bg: 'furugi', jam: true },
    { name: '針飛び', kind: 'disc', hp: 630, atk: 22, aff: [1.5, 0.6, 1], bg: 'record', jam: true, shifty: true },
    { name: 'アンコール', kind: 'crowd', hp: 750, atk: 24, aff: [0.6, 1, 1.5], bg: 'live', drain: true },
    { name: 'ユラの影', kind: 'shade', hp: 870, atk: 26, aff: [1.5, 1, 0.6], bg: 'shrine', jam: true, drain: true },
    { name: '無音', kind: 'void', hp: 1450, atk: 26, aff: [1, 1.5, 0.6], bg: 'sea', jam: true, shifty: true, phases: [0.66, 0.33] }
  ];
  const LM = [0.75, 1, 1.4], LN = ['小', '中', '大'], PN = ['高', '中', '低'];
  const INT = { atk: '攻撃', charge: '溜め…', burst: '大技!!', shift: 'ずらし', jam: 'ノイズ', drain: '吸収', stun: 'すくみ' };
  const TUT = [['小さい光 × 高い音。縦に揃えて【放つ】', 0, 0], ['大きい光 × 低い音も「合う」。重くて遅いが強い', 2, 2], ['敵の弱点は「高」。大きい光 × 高い音で、あえて外すと…？', 2, 0], ['あとは自由に。共鳴でとどめを刺すと「調律」', -1, -1]];
  let B = null, S = null, onEnd = null, busy = false, prevT = 0, keyH = null;
  const rand = () => 0.93 + Math.random() * 0.14;

  function epos() { const s = $('#bstage').getBoundingClientRect(), e = $('#benemy').getBoundingClientRect(); return [e.left - s.left + e.width / 2, e.top - s.top + e.height / 2, e.width]; }
  function ppos() { const s = $('#bstage').getBoundingClientRect(), e = $('#phud').getBoundingClientRect(); return [e.left - s.left + e.width * 0.4, e.top - s.top - 10]; }
  function setPartner(ex) { if (B.partner === 'none') { $('#bpartner').innerHTML = ''; return; } if (B.pex === ex) return; B.pex = ex; $('#bpartner').innerHTML = Art.char(B.partner, ex); }
  function banner(txt, col, ms) { const b = $('#bbanner'); b.textContent = txt; b.style.color = col || '#fff'; try { b.animate([{ opacity: 0, transform: 'scale(2.2) skewX(-8deg)' }, { opacity: 1, transform: 'scale(1) skewX(-8deg)', offset: 0.18 }, { opacity: 1, transform: 'scale(1.04) skewX(-8deg)', offset: 0.8 }, { opacity: 0, transform: 'scale(1.3) skewX(-8deg)' }], { duration: (ms || 800) * TS + 1 }); } catch (e) { } }

  function techList() {
    const l = ['slash', 'shadow', 'rewind']; if (S.techs.includes('blood')) l.push('blood');
    const p = B.partner; if (p !== 'none') { if (S.techs.includes(p + '1')) l.push(p + '1'); if (S.techs.includes(p + '2') && S.aff[p] >= 8) l.push(p + '2'); }
    return l;
  }
  function start(idx, state, cb) {
    S = state; onEnd = cb; const def = ENEMIES[idx], day = Math.max(0, S.day);
    B = {
      idx, def, partner: S.partner || 'y', maxHp: 100 + day * 8, atk: 13 + day * 1.5, combo: 0, maxCombo: 0, gauge: 0, turn: 0, L: 0, P: 0, tech: 'slash', cd: {}, blood: 0, barrier: 0, wall: 0,
      nReso: 0, nDisso: 0, lastKind: '', lastTaken: 0, lock: null, exposed: false, phase: 0, over: false,
      resoMul: Math.min(1.5, 1.3 + S.reso * 0.006),
      e: { hp: def.hp, max: def.hp, atk: def.atk, aff: def.aff.slice(), habit: [1, 1, 1], intent: 'atk', charging: false, stun: 0, charm: 0, slow: 0, frozen: 0, lastInt: '', sinceCharge: 0, weakHits: 0 }
    };
    B.hp = B.maxHp; B.repP = -1; B.repN = 0;
    $('#battle').classList.remove('hide'); $('#bres').classList.add('hide'); $('#bcutin').classList.add('hide');
    $('#bbg').innerHTML = Art.bg(def.bg, idx === 7 ? 'night' : 'night'); $('#benemy').innerHTML = Art.enemy(def.kind); $('#benemy').style.opacity = 1; $('#benemy').style.transform = '';
    B.pex = ''; setPartner('normal');
    AudioSys.play(idx >= 6 ? 'boss' : 'battle');
    buildPanel(); FX.attach($('#bfx'), drawPrev); setTimeout(FX.resize, 50);
    B.e.intent = idx === 0 ? 'atk' : chooseIntent();
    render(); busy = false; $('#bpanel').classList.remove('lock');
    banner(def.name, '#ff1230', 1300);
    keyH = e => key(e); document.addEventListener('keydown', keyH);
  }
  function stop() { document.removeEventListener('keydown', keyH); FX.detach(); $('#battle').classList.add('hide'); }

  const WAVE = ['M2,12 q4,-12 8,0 t8,0 t8,0 t8,0 t8,0 t8,0', 'M2,12 q8,-14 16,0 t16,0 t16,0', 'M2,12 q12,-16 24,0 t24,0'];
  function buildPanel() {
    $('#rowL').innerHTML = '<span>光</span>' + [0, 1, 2].map(i => `<button class="sb" data-l="${i}"><kbd>${i + 1}</kbd><div class="orb" style="width:${[12, 22, 36][i]}px;height:${[12, 22, 36][i]}px"></div><em>${LN[i]}</em></button>`).join('');
    $('#rowP').innerHTML = '<span>音</span>' + [0, 1, 2].map(i => `<button class="sb" data-p="${i}"><kbd>${'QWE'[i]}</kbd><svg viewBox="0 0 52 24">${`<path d="${WAVE[i]}"/>`}</svg><em>${PN[i]}</em></button>`).join('');
    $('#rowL').onclick = e => { const b = e.target.closest('[data-l]'); if (b) pickL(+b.dataset.l); };
    $('#rowP').onclick = e => { const b = e.target.closest('[data-p]'); if (b) pickP(+b.dataset.p); };
    $('#btechs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) pickT(b.dataset.t); };
    $('#bgo').onclick = () => go();
  }
  function pickL(i) { if (busy || (B.lock && B.lock.t === 'L' && B.lock.i === i)) return; B.L = i; AudioSys.sfx('light', i); if (B.L === B.P) AudioSys.sfx('match'); render(); }
  function pickP(i) { if (busy || (B.lock && B.lock.t === 'P' && B.lock.i === i)) return; B.P = i; AudioSys.sfx('pitch', i); if (B.L === B.P) AudioSys.sfx('match'); render(); }
  function pickT(t) { if (busy) return; if (t !== 'ult' && (B.cd[t] || 0) > 0) return; if (t === 'ult' && B.gauge < 100) return; B.tech = t; AudioSys.sfx('ui'); render(); }
  function key(e) {
    if (!B || B.over || $('#battle').classList.contains('hide') || !$('#modal').classList.contains('hide')) return;
    const k = e.key.toLowerCase();
    if (!$('#bcutin').classList.contains('hide')) { if (k === ' ' || k === 'enter') { const p = $('#bcutin .push'); if (p) p.click(); e.preventDefault(); } return; }
    if ('123'.includes(k) && k) pickL(+k - 1); else if ('qwe'.includes(k) && k.length === 1) pickP('qwe'.indexOf(k));
    else if ('asdfgh'.includes(k) && k.length === 1) { const l = techList(), t = l['asdfgh'.indexOf(k)]; if (t) pickT(t); }
    else if (k === 'u') pickT('ult'); else if (k === ' ' || k === 'enter') { e.preventDefault(); go(); }
  }

  function render() {
    const e = B.e, d = Math.abs(B.L - B.P);
    document.querySelectorAll('#rowL .sb').forEach((b, i) => { b.classList.toggle('on', i === B.L); b.classList.toggle('locked', !!(B.lock && B.lock.t === 'L' && B.lock.i === i)); });
    document.querySelectorAll('#rowP .sb').forEach((b, i) => { b.classList.toggle('on', i === B.P); b.classList.toggle('locked', !!(B.lock && B.lock.t === 'P' && B.lock.i === i)); });
    document.querySelectorAll('#slink i').forEach((b, i) => b.classList.toggle('on', B.L === B.P && i === B.L));
    const tl = techList();
    $('#btechs').innerHTML = tl.map((t, i) => `<button class="tb${B.tech === t ? ' on' : ''}${(B.cd[t] || 0) > 0 ? ' cd' : ''}" data-t="${t}" data-cd="${B.cd[t] || ''}">${TECHS[t].name}${t === 'blood' && B.blood ? '×' + B.blood : ''}<small>${TECHS[t].sub}</small></button>`).join('') +
      (B.gauge >= 100 ? `<button class="tb ult${B.tech === 'ult' ? ' on' : ''}" data-t="ult">共鳴奥義「${Story.HERO[B.partner].ult}」</button>` : '');
    $('#btdesc').textContent = B.tech === 'ult' ? '共鳴ゲージを解き放つ。必ず共鳴する' : TECHS[B.tech].desc;
    const f = $('#bfore'); const af = e.aff[B.P] * e.habit[B.P];
    f.className = B.tech === 'ult' ? 'reso' : d === 0 ? 'reso' : d === 2 ? 'disso' : '';
    f.textContent = (B.tech === 'ult' ? '共鳴確定' : d === 0 ? '共鳴' : d === 2 ? '不協和' : 'ゆらぎ') + (af > 1.1 ? ' ▲' : af < 0.9 ? ' ▼' : '');
    $('#ehud').innerHTML = `<div class="en">${B.def.name}</div><div class="hpb"><u style="width:${e.hp / e.max * 100}%"></u><i style="width:${e.hp / e.max * 100}%"></i>${(B.def.phases || []).map(p => `<s style="left:${p * 100}%"></s>`).join('')}</div>
<div class="chips"><span class="intent ${e.intent}">${INT[e.intent]}</span>${[0, 1, 2].map(i => `<span class="chip ${e.aff[i] > 1 ? 'weak' : e.aff[i] < 1 ? 'res' : ''}${e.habit[i] < 1 ? ' hab' : ''}">${PN[i]}</span>`).join('')}${e.hp / e.max < 0.25 ? '<span class="tune">共鳴でとどめ→調律</span>' : ''}</div>`;
    const st = []; if (B.barrier > 0) st.push('結界' + B.barrier); if (B.wall > 0) st.push('壁' + B.wall); if (B.blood) st.push('血影' + B.blood); if (B.exposed) st.push('隙'); if (e.charm > 0) st.push('魅了'); if (e.frozen > 0) st.push('氷');
    $('#phud').innerHTML = `<div class="st">${st.map(s => `<span>${s}</span>`).join('')}</div>HP ${Math.ceil(B.hp)}/${B.maxHp}<div class="hpb"><u style="width:${B.hp / B.maxHp * 100}%"></u><i style="width:${B.hp / B.maxHp * 100}%"></i></div><div class="gb${B.gauge >= 100 ? ' full' : ''}"><i style="width:${Math.min(100, B.gauge)}%"></i></div>`;
    $('#bcombo').innerHTML = B.combo >= 2 ? `<b>${B.combo}</b><span>COMBO</span>` : '';
    // チュートリアル
    document.querySelectorAll('.sb.hl').forEach(b => b.classList.remove('hl')); $('#bgo').classList.remove('hl');
    if (B.def.tutorial) { const t = TUT[Math.min(B.turn, 3)]; $('#bhint').textContent = t[0]; if (t[1] >= 0) { const lb = document.querySelector(`[data-l="${t[1]}"]`), pb = document.querySelector(`[data-p="${t[2]}"]`); if (B.L !== t[1]) lb.classList.add('hl'); else if (B.P !== t[2]) pb.classList.add('hl'); else $('#bgo').classList.add('hl'); } }
    else $('#bhint').textContent = B.lock ? `ノイズで「${B.lock.t === 'L' ? '光：' + LN[B.lock.i] : '音：' + PN[B.lock.i]}」が封じられている` : '';
  }
  // 光の輪と音の波が「ぴったりはまる」様子を見せるプレビュー
  function drawPrev(ts) {
    const cv = $('#bprev'); if (!cv || !B) return; const c = cv.getContext('2d'), W = cv.width, H = cv.height, t = ts / 1000;
    c.clearRect(0, 0, W, H); const r = [22, 40, 62][B.L], wl = [44, 80, 124][B.P], d = Math.abs(B.L - B.P), cx = W / 2, cy = H / 2 - 8;
    const jit = d === 0 ? 0 : d * 3; const jx = (Math.random() - 0.5) * jit, jy = (Math.random() - 0.5) * jit;
    const pulse = 1 + Math.sin(t * (d === 0 ? 6 : 3)) * 0.05;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r * pulse); g.addColorStop(0, '#fff'); g.addColorStop(0.35, d === 0 ? '#ff8a9a' : '#ffb0b8'); g.addColorStop(1, 'rgba(255,18,48,0)');
    c.fillStyle = g; c.beginPath(); c.arc(cx + jx, cy + jy, r * pulse * 1.25, 0, 7); c.fill();
    c.strokeStyle = d === 0 ? '#fff' : '#ff1230'; c.lineWidth = d === 0 ? 4 : 2; c.beginPath(); c.arc(cx + jx, cy + jy, r * pulse, 0, 7); c.stroke();
    c.strokeStyle = d === 0 ? '#fff' : d === 2 ? '#7ad8ff' : '#ffb0b8'; c.lineWidth = 3; c.beginPath();
    for (let x = 0; x <= W; x += 3) { const y = cy + Math.sin(((x - cx) / wl) * 6.283 + (d === 0 ? 0 : t * 6 * d)) * (12 + B.L * 5) - jy; x === 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    if (d === 0) { c.strokeStyle = 'rgba(255,255,255,.5)'; c.lineWidth = 1.5; const rr = r + ((t * 60) % 40); c.beginPath(); c.arc(cx, cy, rr, 0, 7); c.stroke(); }
  }

  // ---- 敵AI ----
  function chooseIntent() {
    const e = B.e, d = B.def;
    if (e.stun > 0) { e.stun--; return 'stun'; }
    if (e.charging) return 'burst';
    e.sinceCharge++;
    const w = { atk: 5 + (B.hp / B.maxHp < 0.3 ? 3 : 0), charge: e.sinceCharge >= 3 ? 2 + (e.hp / e.max < 0.4 ? 2 : 0) + (B.idx >= 4 ? 1 : 0) : 0, shift: B.idx >= 1 ? (B.combo >= 3 ? 3.5 : 0.6) + (e.weakHits >= 2 ? 3 : 0) + (d.shifty ? 1.5 : 0) : 0, jam: d.jam ? 1.8 : 0, drain: d.drain && e.hp / e.max < 0.65 ? 2 : 0 };
    if (e.lastInt !== 'atk') w[e.lastInt] = 0;
    let tot = 0; for (const k in w) tot += w[k]; let r = Math.random() * tot;
    for (const k in w) { r -= w[k]; if (r <= 0) return k; } return 'atk';
  }
  function shiftAff() { const e = B.e, old = e.aff.join(); let n = 0; do { e.aff.sort(() => Math.random() - 0.5); } while (e.aff.join() === old && ++n < 20); e.habit = [1, 1, 1]; e.weakHits = 0; B.repN = 0; B.repP = -1; }

  // すくませる：まだ動いていなければこのターン、動いたあとなら次のターン
  function stunEnemy() { const e = B.e; if (e.intent === 'burst' || e.charging) return false; if (B.eActed) e.stun = 1; else e.intent = 'stun'; return true; }

  // ---- ターン進行 ----
  async function go() {
    if (busy || B.over) return; busy = true; $('#bpanel').classList.add('lock');
    try {
      const L = B.L, P = B.P, t = B.tech, e = B.e;
      B.rewinding = false; B.evade = false; B.turnL = L; B.took = 0; B.eActed = false;
      if (t === 'ult') { await ultimate(); }
      else {
        if (t === 'rewind') { B.rewinding = true; AudioSys.sfx('rewind'); banner('巻き戻し', '#7ad8ff', 500); B.cd.rewind = TECHS.rewind.cd + 1; await sleep(350); }
        if (t === 'shadow') B.evade = true;
        const pFirst = t === 'shadow' || t === 'rewind' || L !== 2;
        if (pFirst) { if (t !== 'rewind') await playerAct(L, P, t); if (e.hp > 0 && !(await checkPhase())) await enemyAct(L, P); }
        else { await enemyAct(L, P); if (B.hp > 0) { await playerAct(L, P, t); await checkPhase(); } }
      }
      if (e.hp <= 0) return win();
      if (B.hp <= 0) return lose();
      // ターン終了
      for (const k in B.cd) if (B.cd[k] > 0) B.cd[k]--;
      if (B.barrier > 0) B.barrier--; if (B.wall > 0) B.wall--; if (e.charm > 0) e.charm--; if (e.slow > 0) e.slow--; if (e.frozen > 0) e.frozen--;
      B.lastTaken = B.took; B.turn++;
      if (B.lock && B.lock.fresh) B.lock.fresh = false; else B.lock = null;
      if (B.lock) { if (B.lock.t === 'L' && B.L === B.lock.i) B.L = (B.L + 1) % 3; if (B.lock.t === 'P' && B.P === B.lock.i) B.P = (B.P + 1) % 3; }
      e.lastInt = e.intent; e.intent = chooseIntent();
      B.tech = 'slash'; setPartner('normal');
      busy = false; $('#bpanel').classList.remove('lock'); render();
    } catch (err) { console.error(err); busy = false; $('#bpanel').classList.remove('lock'); try { render(); } catch (e2) { } }
  }

  function hurtEnemy(dmg, o) {
    const e = B.e; dmg = Math.max(1, Math.round(dmg)); e.hp = Math.max(0, e.hp - dmg);
    const [x, y, w] = epos(), big = dmg > B.atk * 3;
    FX.text(x + (Math.random() - 0.5) * w * 0.4, y - w * 0.15, String(dmg), { size: Math.min(110, 34 + dmg * 0.55) * (o.crit ? 1.25 : 1), col: o.crit ? '#ffd24a' : o.kind === 'reso' ? '#fff' : o.kind === 'disso' ? '#7ad8ff' : '#ffd0d6', stroke: o.kind === 'reso' ? '#ff1230' : '#000', pop: big ? 1.4 : 0.8, fall: w * 0.25 });
    if (o.crit) FX.text(x, y - w * 0.42, '会心!', { size: 26, col: '#ffd24a', vy: -120, g: 0, vx: 0 });
    try { $('#benemy').animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(calc(-50% + ${14 + o.L * 10}px),calc(-50% - ${6 + o.L * 4}px)) rotate(${4 + o.L * 3}deg) scale(${0.96 - o.L * 0.02})`, filter: 'brightness(4)' }, { transform: 'translate(-50%,-50%)' }], { duration: (160 + o.L * 80) * TS + 1, easing: 'ease-out' }); } catch (er) { }
    return dmg;
  }
  async function strike(L, P, kind, dmg, crit, last) {
    const [x, y, w] = epos(), d = kind === 'reso' ? 0 : kind === 'disso' ? 2 : 1;
    const R = [w * 0.16, w * 0.3, w * 0.5][L], ox = (Math.random() - 0.5) * w * 0.3, oy = (Math.random() - 0.5) * w * 0.3;
    FX.slash(x + ox, y + oy, [w * 0.35, w * 0.5, w * 0.75][L], [5, 8, 14][L], kind === 'disso' ? '#7ad8ff' : '#ff1230');
    AudioSys.sfx('slash'); await sleep(70);
    AudioSys.sfx('hit', { L, P, d, crit });
    const done = hurtEnemy(dmg, { L, kind, crit });
    // 光：大きさ＝輪の大きさ　音：高さ＝火花の速さ・細さ
    FX.sparks(x + ox, y + oy, [10, 18, 30][L], { sp: [900, 600, 380][P], size: [2, 3.5, 6][P], life: [0.3, 0.45, 0.7][P], g: [0, 300, 900][P], up: [-120, 0, 60][P], cols: kind === 'disso' ? ['#7ad8ff', '#ff1230', '#fff'] : ['#ff1230', '#fff', '#ff8a9a'] });
    FX.wave(x, y, w * 0.6, [14, 30, 64][P], [8, 14, 22][L], kind === 'reso' ? '#fff' : '#ff8a9a');
    if (kind === 'reso') { FX.ring(x, y, R * 0.3, R * 3.2, 7, '#fff', 0.45); FX.ring(x, y, R * 0.3, R * 3.2, 5, '#ff1230', 0.45, 70); FX.ring(x, y, R * 0.3, R * 3.2, 3, '#fff', 0.45, 140); }
    else if (kind === 'disso') { FX.ring(x - 14, y + 6, R * 0.5, R * 2.4, 5, '#ff1230', 0.35); FX.ring(x + 16, y - 8, R * 0.3, R * 3.4, 4, '#7ad8ff', 0.4, 40); }
    else FX.ring(x, y, R * 0.4, R * 2.6, 5, '#ff8a9a', 0.4);
    FX.flash($('#bflash'), kind === 'disso' ? '#7ad8ff' : kind === 'reso' ? '#fff' : '#ff1230', 120 + L * 60, kind === 'reso' ? 0.5 + L * 0.15 : 0.25 + L * 0.1);
    FX.shake($('#bstage'), [4, 8, 16][L] * (crit ? 1.4 : 1) * (kind === 'disso' ? 1.3 : 1), 180 + L * 90);
    try { $('#bpulse').animate([{ opacity: 0.7 }, { opacity: 0.12 }], { duration: 400 * TS + 1 }); } catch (er) { }
    await FX.hitstop((last ? [50, 80, 130][L] : 35) + (crit ? 50 : 0) + (B.e.hp <= 0 ? 160 : 0));
    return done;
  }
  async function playerAct(L, P, tid) {
    const t = TECHS[tid], e = B.e, d = Math.abs(L - P), wall = B.wall > 0;
    const kind = d === 0 ? 'reso' : d === 2 ? 'disso' : 'flux';
    if (tid === 'blood') { const c = Math.round(B.maxHp * 0.06); B.hp = Math.max(1, B.hp - c); B.blood = Math.min(6, B.blood + 1); const [px, py] = ppos(); FX.text(px, py, '-' + c, { size: 24, col: '#ff1230' }); }
    let mul = t.mul; if (tid === 'blood') mul = 0.5 + 0.35 * B.blood;
    if (tid === 's2' && (e.frozen > 0 || e.hp < e.max * 0.35)) mul *= 2;
    const hits = tid === 'r2' ? 5 : 1;
    let aff = e.aff[P] * e.habit[P]; if (tid === 'm1') aff = Math.max(1, e.aff[P]);
    const rm = kind === 'reso' ? B.resoMul : kind === 'disso' ? 1.45 : 1;
    const guard = e.intent === 'shift' && tid !== 'm1' ? 0.7 : 1, open = e.intent === 'charge' ? 1.2 : 1;
    setPartner(kind === 'reso' ? 'joy' : kind === 'disso' ? 'sharp' : 'smile');
    try { $('#bpartner').animate([{ transform: 'none' }, { transform: 'translate(30px,-18px) rotate(3deg)' }, { transform: 'none' }], { duration: 260 * TS + 1 }); } catch (er) { }
    banner(kind === 'reso' ? '共鳴!' : kind === 'disso' ? '不協和' : t.name, kind === 'reso' ? '#fff' : kind === 'disso' ? '#7ad8ff' : '#ffb0b8', 520);
    if (tid !== 'slash') FX.text(FX.size()[0] / 2, FX.size()[1] * 0.3, t.name, { size: 30, col: '#ff1230', stroke: '#fff', vy: -40, g: 0, vx: 0, max: 0.9 });
    let total = 0;
    for (let i = 0; i < hits; i++) {
      const crit = (tid === 'shadow' && L === 0) || Math.random() < 0.08 + (B.partner === 's' && e.aff[P] > 1 ? 0.3 : 0);
      const cm = 1 + (B.partner === 'r' ? 0.085 : 0.06) * Math.min(B.combo, 8);
      const dmg = B.atk * mul * LM[L] * aff * rm * cm * rand() * (crit ? 1.5 : 1) * guard * open;
      if (kind === 'reso' || (kind === 'disso' && wall)) { B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo); }
      else if (kind === 'disso') B.combo = 0;
      total += await strike(L, P, kind, dmg, crit, i === hits - 1);
      $('#bcombo').innerHTML = B.combo >= 2 ? `<b>${B.combo}</b><span>COMBO</span>` : '';
      if (B.combo >= 2 && (kind === 'reso' || wall)) try { $('#bcombo').animate([{ transform: 'skewX(-8deg) scale(1.6)' }, { transform: 'skewX(-8deg) scale(1)' }], { duration: 200 * TS + 1 }); } catch (er) { }
      if (e.hp <= 0) break; if (hits > 1) await sleep(60);
    }
    B.lastKind = kind;
    if (aff > 1.1) e.weakHits++;
    // 同じ高さの音を続けると、敵の耳が慣れる
    if (P === B.repP) { B.repN++; e.habit[P] = Math.max(0.5, e.habit[P] * 0.8); } else { if (B.repP >= 0) e.habit[B.repP] = 1; B.repP = P; B.repN = 0; }
    const [px, py] = ppos();
    if (kind === 'reso') {
      B.nReso++; B.gauge = Math.min(100, B.gauge + (9 + Math.min(B.combo, 8) + S.reso * 0.15) * (B.partner === 'r' ? 1.2 : 1));
      heal(Math.round(B.maxHp * (B.partner === 'y' ? 0.05 : 0.02)));
    } else if (kind === 'flux') B.gauge = Math.min(100, B.gauge + 6);
    else { B.nDisso++; if (!wall) { const rc = Math.max(1, Math.round(total * 0.12 * (B.partner === 'm' ? 0.4 : 1))); B.hp = Math.max(0, B.hp - rc); B.took += rc; B.exposed = true; FX.text(px, py, '反動 -' + rc, { size: 24, col: '#7ad8ff' }); FX.shake($('#bpanel'), 6, 200); } else B.gauge = Math.min(100, B.gauge + 10); }
    if (tid === 'blood' && B.blood >= 3) heal(Math.round(total * 0.25));
    if (tid === 'y1') { B.barrier = 3; heal(Math.round(B.maxHp * 0.1)); AudioSys.sfx('guard'); FX.ring(px, py, 20, 300, 6, '#ff1230', 0.6); }
    if (tid === 'y2' && kind === 'reso') stunEnemy();
    if (tid === 'r1') { e.charm = 3; if (Math.random() < (kind === 'reso' ? 0.75 : 0.35) && stunEnemy()) { FX.text(epos()[0], epos()[1] - 60, '見とれている…', { size: 24, col: '#ff6aa8', vy: -60, g: 0, vx: 0 }); } }
    if (tid === 'm2') { B.wall = 4; AudioSys.sfx('jam'); }
    if (tid === 's1') { e.frozen = 3; if (e.charging || (!B.eActed && (e.intent === 'charge' || e.intent === 'burst'))) { e.charging = false; if (B.eActed) e.stun = 1; else e.intent = 'stun'; FX.text(epos()[0], epos()[1] - 60, '溜めが凍った!', { size: 26, col: '#7ad8ff', vy: -60, g: 0, vx: 0 }); } else if (kind === 'reso') stunEnemy(); else e.slow = 3; AudioSys.sfx('chime'); }
    if (t.cd) B.cd[tid] = t.cd + 1;
    renderLite(); await sleep(220);
  }
  function heal(n) { if (n <= 0 || B.hp <= 0) return; B.hp = Math.min(B.maxHp, B.hp + n); const [px, py] = ppos(); FX.text(px + 60, py, '+' + n, { size: 22, col: '#9dffb0', vy: -150, g: 200, vx: 0 }); }
  function renderLite() { const s = B.tech; render(); B.tech = s; }

  async function enemyAct(L, P) {
    const e = B.e, it = e.intent, [x, y, w] = epos(), en = $('#benemy'); B.eActed = true;
    if (B.rewinding && (it === 'stun' || it === 'charge' || it === 'shift')) FX.text(ppos()[0], ppos()[1], '空振り…', { size: 24, col: '#99a', vy: -60, g: 0, vx: 0 });
    if (it === 'stun') { FX.text(x, y - w * 0.4, 'すくんでいる', { size: 24, col: '#99a', vy: -60, g: 0, vx: 0 }); await sleep(350); return; }
    if (it === 'charge') { e.charging = true; e.sinceCharge = 0; AudioSys.sfx('charge'); banner('溜めている…', '#f5d', 600); FX.dots(x, y, 30, { sp: 40, spread: w * 0.6, life: 0.7, size: 5, cols: ['#f5d', '#ff1230'] }); FX.ring(x, y, w * 0.8, -w, 4, '#f5d', 0.6); await sleep(520); return; }
    if (it === 'shift') { shiftAff(); AudioSys.sfx('shift'); banner('ずらし', '#6cf', 600); try { en.animate([{ filter: 'hue-rotate(0)' }, { filter: 'hue-rotate(180deg) brightness(2)' }, { filter: 'hue-rotate(0)' }], { duration: 400 * TS + 1 }); } catch (er) { } renderLite(); await sleep(480); return; }
    let base = e.atk * (it === 'burst' ? 2.6 : it === 'jam' ? 0.6 : it === 'drain' ? 0.5 : 1) * rand();
    if (it === 'burst') e.charging = false;
    if (e.charm > 0 || e.slow > 0) base *= 0.6; if (B.exposed) base *= 1.3;
    try { en.animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(-80%,-40%) scale(${it === 'burst' ? 1.5 : 1.2})` }, { transform: 'translate(-50%,-50%)' }], { duration: 320 * TS + 1, easing: 'ease-in-out' }); } catch (er) { }
    if (it === 'burst') banner('大技!!', '#ff1230', 500);
    await sleep(170);
    const [px, py] = ppos();
    if (B.rewinding) {
      // 巻き戻し：受けるはずだった一撃を、音ごと逆再生して返す
      AudioSys.sfx('rewind'); FX.flash($('#bflash'), '#7ad8ff', 250, 0.5); banner('巻き戻し!!', '#7ad8ff', 700);
      FX.ring(px, py, 200, -500, 5, '#7ad8ff', 0.4); await sleep(260);
      const d = Math.abs(L - P), kind = d === 0 ? 'reso' : d === 2 ? 'flux' : 'flux';
      const dmg = base * 1.7 * e.aff[P] * (kind === 'reso' ? B.resoMul : 1) + B.atk * 0.5;
      if (kind === 'reso') { B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo); B.nReso++; B.gauge = Math.min(100, B.gauge + 22); }
      await strike(L, P, kind, dmg, it === 'burst', true); B.lastKind = kind;
      heal(Math.round(B.lastTaken * 0.5)); B.exposed = false; renderLite(); return;
    }
    if (B.evade) base *= 0.4; if (B.barrier > 0) base *= 0.5; if (B.turnL === 0) base *= 0.8;
    const dmg = Math.max(1, Math.round(base)); B.hp = Math.max(0, B.hp - dmg); B.took += dmg; B.exposed = false;
    AudioSys.sfx(it === 'burst' ? 'eburst' : 'eatk'); if (it === 'jam') AudioSys.sfx('jam');
    FX.text(px, py, '-' + dmg, { size: it === 'burst' ? 54 : 34, col: '#ff1230', stroke: '#fff' });
    if (B.evade || B.barrier > 0) FX.text(px + 80, py - 30, B.evade ? '離脱' : '結界', { size: 20, col: '#fff', vy: -80, g: 0, vx: 0 });
    FX.shake($('#battle'), it === 'burst' ? 22 : 9, it === 'burst' ? 450 : 220); FX.flash($('#bflash'), '#ff1230', 200, it === 'burst' ? 0.7 : 0.35);
    const st = $('#bstage'); st.classList.remove('hurt'); void st.offsetWidth; st.classList.add('hurt');
    setPartner('surprise');
    if (B.combo > 0 && it === 'burst' && !B.barrier && !B.evade) B.combo = Math.floor(B.combo / 2);
    if (it === 'jam') { B.lock = Math.random() < 0.5 ? { t: 'L', i: L, fresh: true } : { t: 'P', i: P, fresh: true }; }
    if (it === 'drain') { const h = Math.round(e.max * 0.07); e.hp = Math.min(e.max, e.hp + h); FX.text(x, y - w * 0.3, '+' + h, { size: 26, col: '#c8f', vy: -100, g: 0, vx: 0 }); }
    renderLite(); await FX.hitstop(it === 'burst' ? 120 : 50); await sleep(260);
  }
  async function checkPhase() {
    const ph = B.def.phases, e = B.e; if (!ph || e.hp <= 0) return false;
    const r = e.hp / e.max, np = r <= ph[1] ? 2 : r <= ph[0] ? 1 : 0;
    if (np <= B.phase) return false; B.phase = np;
    AudioSys.sfx('boom'); FX.flash($('#bflash'), '#000', 700, 1); FX.shake($('#battle'), 20, 600);
    banner(np === 1 ? '——無音が、かたちを変える' : '——なにも、きこえない', '#fff', 1400);
    shiftAff(); e.atk += 2; e.charging = false; e.intent = 'stun'; B.gauge = Math.min(100, B.gauge + 25);
    if (np === 2) $('#bbg').style.filter = 'brightness(.2) saturate(0)';
    renderLite(); await sleep(1300); return true;
  }

  // ---- 共鳴奥義：予告 → 暗転 → カットイン → 役物 → 確定 → 連撃 ----
  async function ultimate() {
    const cut = $('#bcutin'), p = B.partner, e = B.e; B.gauge = 0; S.stats.ult++;
    AudioSys.sfx('riser'); const st = $('#bstage');
    for (let i = 0; i < 4; i++) { FX.flash($('#bflash'), '#ff1230', 140, 0.5); FX.shake(st, 5 + i * 3, 140); await sleep(190); }
    cut.classList.remove('hide'); cut.innerHTML = '<div class="yoko">ざ わ ……</div>'; await sleep(600);
    AudioSys.sfx('boom');
    cut.innerHTML = `<div class="band"><div class="cname"><small>RESONANCE ARTS</small>${Story.HERO[p].ult}</div>${p !== 'none' ? `<div class="cface">${Art.char(p, p === 's' ? 'sharp' : 'joy')}</div>` : ''}</div>`;
    FX.shake($('#battle'), 14, 300); await sleep(1100);
    cut.innerHTML = `<div class="yaku" id="yaku">${Art.bellSVG}</div><button class="push">PUSH!</button>`;
    const yk = $('#yaku'); AudioSys.sfx('stamp');
    try { yk.animate([{ transform: 'translate(-50%,-110%)' }, { transform: 'translate(-50%,14%)', offset: 0.6 }, { transform: 'translate(-50%,2%)', offset: 0.8 }, { transform: 'translate(-50%,8%)' }], { duration: 520 * TS + 1, fill: 'forwards', easing: 'ease-in' }); } catch (er) { }
    await sleep(520); FX.shake($('#battle'), 18, 300); AudioSys.sfx('boom');
    await new Promise(res => { let done = false; const f = () => { if (done) return; done = true; res(); }; cut.querySelector('.push').onclick = f; setTimeout(f, 2600 * TS); });
    AudioSys.sfx('bigbell'); AudioSys.sfx('kakutei');
    try { yk.animate([{ transform: 'translate(-50%,8%) rotate(0)' }, { transform: 'translate(-50%,8%) rotate(-26deg)' }, { transform: 'translate(-50%,8%) rotate(22deg)' }, { transform: 'translate(-50%,8%) rotate(-14deg)' }, { transform: 'translate(-50%,8%) rotate(0)' }], { duration: 700 * TS + 1 }); } catch (er) { }
    const pb = cut.querySelector('.push'); if (pb) pb.remove();
    cut.insertAdjacentHTML('beforeend', '<div class="kaku">共鳴確定</div>');
    const fl = $('#flash'); for (let i = 0; i < (CFG.fx === 0 ? 1 : 4); i++) { FX.flash(fl, i % 2 ? '#ff1230' : '#fff', 150, 0.85); await sleep(140); }
    FX.shake($('#app'), 20, 500); await sleep(520);
    cut.classList.add('hide'); cut.innerHTML = '';
    setPartner(p === 's' ? 'sharp' : 'joy');
    const n = 7; for (let i = 0; i < n; i++) {
      const last = i === n - 1, L = last ? 2 : i % 3, P = L;
      B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo);
      const dmg = B.atk * (last ? 2.0 : 0.42) * B.resoMul * (1 + 0.06 * Math.min(B.combo, 8)) * rand() * Math.max(1, e.aff[P] * 0.9);
      await strike(L, P, 'reso', dmg, last, last); $('#bcombo').innerHTML = `<b>${B.combo}</b><span>COMBO</span>`;
      if (!last) await sleep(50);
    }
    B.nReso++; B.lastKind = 'reso'; heal(Math.round(B.maxHp * 0.15)); e.charging = false; if (e.intent === 'burst' || e.intent === 'charge') e.intent = 'stun';
    renderLite(); await sleep(300); await checkPhase();
  }

  async function win() {
    B.over = true; const tuned = B.lastKind === 'reso', [x, y, w] = epos(), en = $('#benemy');
    S.lastTuned = tuned; S.stats.reso += B.nReso; S.stats.disso += B.nDisso; S.stats.maxCombo = Math.max(S.stats.maxCombo, B.maxCombo); if (tuned) S.stats.tuned++; else S.stats.broken++;
    if (B.partner !== 'none') S.aff[B.partner] += 1;
    if (tuned) { AudioSys.sfx('ko'); for (let i = 0; i < 5; i++) FX.ring(x, y, 10, w * 1.6, 6 - i, i % 2 ? '#ff1230' : '#fff', 0.9, i * 110); FX.dots(x, y, 60, { sp: 60, spread: w * 0.4, up: -160, life: 1.6, size: 6, cols: ['#fff', '#ff8a9a', '#ffd24a'] }); try { en.animate([{ opacity: 1, filter: 'brightness(1)' }, { opacity: 0, filter: 'brightness(6) blur(8px)', transform: 'translate(-50%,-70%) scale(1.2)' }], { duration: 1100 * TS + 1, fill: 'forwards' }); } catch (er) { } }
    else { AudioSys.sfx('shatter'); FX.shards(x, y, 50); FX.flash($('#bflash'), '#7ad8ff', 300, 0.6); FX.shake($('#battle'), 18, 400); en.style.opacity = 0; }
    setPartner('joy'); await sleep(1300); AudioSys.play(null);
    const r = $('#bres'); r.classList.remove('hide');
    r.innerHTML = `<h2 class="${tuned ? '' : 'brk'}">${tuned ? '調 律' : '破 砕'}</h2><p>${tuned ? 'ずれ者は、ほどけて鐘に還った。' : 'ずれ者は砕けた。鎮まりはしたが、還らなかった。<br>（共鳴でとどめを刺すと「調律」になる）'}</p>
<div class="rs"><span>ターン<b>${B.turn + 1}</b></span><span>共鳴<b>${B.nReso}</b></span><span>不協和<b>${B.nDisso}</b></span><span>最大コンボ<b>${B.maxCombo}</b></span></div>
${B.partner !== 'none' ? `<p>${Story.HERO[B.partner].name}との絆が深まった</p>` : ''}<button class="btn" id="bresok">つぎへ</button>`;
    $('#bresok').onclick = () => { AudioSys.sfx('pick'); stop(); const cb = onEnd; B = null; cb(true); }; $('#bresok').focus();
  }
  async function lose() {
    B.over = true; AudioSys.sfx('lose'); AudioSys.play(null); setPartner('sad'); await sleep(700);
    const r = $('#bres'); r.classList.remove('hide');
    r.innerHTML = `<h2 class="brk">不 協 和</h2><p>音と光が、ほどけてしまった……。<br>敵の予告（攻撃／溜め）を見て、巻き戻しや小さい光でしのごう。</p><button class="btn" id="bresok">もう一度</button>`;
    $('#bresok').onclick = () => { AudioSys.sfx('pick'); const i = B.idx, cb = onEnd, s = S; stop(); B = null; start(i, s, cb); };
  }
  return { start, TECHS, ENEMIES, active: () => !!B, state: () => B, pickL, pickP, pickT, go, techList };
})();
