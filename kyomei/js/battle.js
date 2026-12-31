'use strict';
// ---------------- 共鳴バトル（リズム式） ----------------
// 1ターン＝技カードを1枚選ぶ → その譜面（攻め）→ 敵の譜面（受け）。
// 光は3列：高い音＝小さい光／中／低い音＝大きい光。拍にぴったり＝共鳴。
const Battle = (() => {
  const $ = s => document.querySelector(s);
  const ev = n => Array.from({ length: n }, (_, i) => i);
  const TECHS = {
    slash: { name: '一閃', sub: '基本', desc: '素直な8拍。いつでも使える', cd: 0, per: 0.3, beats: 8, chart: [[0, 1], [2, 1], [4, 0], [6, 1], [8, 2], [10, 1], [12, 0], [14, 2]] },
    shadow: { name: '影踏み', sub: '速攻・離脱', desc: '高い音の速い連打。このターンの被ダメ半減', cd: 2, per: 0.36, beats: 4, chart: [[0, 0], [1, 0], [2, 0], [4, 0], [5, 0], [6, 0]] },
    rewind: { name: '巻き戻し', sub: 'カウンター', desc: '敵の光を共鳴で弾くと、そのまま撥ね返す', cd: 2, per: 0.3, beats: 4, chart: [[0, 1, 1, 3], [4, 1]] },
    blood: { name: '血影', sub: '後半型', desc: 'HPを5％削る。使うたび音が増えて重くなり、3回目から吸血', cd: 0, per: 0.3, beats: 8, chart: [] },
    y1: { name: '鈴結界', sub: 'ユラ', who: 'y', desc: '2ターン被ダメ半減＋回復。長い光は押し続ける', cd: 3, per: 0.25, beats: 8, chart: [[0, 1, 1, 3], [4, 0], [8, 1, 1, 3], [12, 0]] },
    y2: { name: '鳴神', sub: 'ユラ特別', who: 'y', desc: '最後の雷が特大。雷を共鳴させると敵の番が消える', cd: 4, per: 0.4, beats: 8, chart: [[0, 2], [4, 2], [8, 2], [12, 2, 4]] },
    r1: { name: '魅了ウィンク', sub: 'レナ', who: 'r', desc: '敵の攻撃力を下げる。全部当てると見とれて動けない', cd: 3, per: 0.26, beats: 8, chart: [[0, 0], [3, 0], [6, 0], [8, 1], [11, 0], [14, 0]] },
    r2: { name: 'レオパード・ラッシュ', sub: 'レナ特別', who: 'r', desc: '12連打。コンボが一気に伸びる', cd: 4, per: 0.2, beats: 8, chart: ev(12).map(i => [i, i % 4 < 2 ? 0 : 1]) },
    m1: { name: 'レーザー', sub: 'ミオ', who: 'm', desc: 'わざと裏拍。むずかしいが一発が重い', cd: 2, per: 0.5, beats: 8, chart: [[1, 2], [3, 2], [5, 1], [7, 2], [9, 2], [11, 1], [13, 2], [15, 0]] },
    m2: { name: 'ノイズウォール', sub: 'ミオ特別', who: 'm', desc: '3ターン、外してもコンボが切れず反動もない', cd: 5, per: 0.32, beats: 8, chart: [[0, 2, 1, 3], [4, 1, 1, 3], [8, 2, 1, 3], [12, 1]] },
    s1: { name: '氷結', sub: 'シズク', who: 's', desc: '敵の大技・溜めを凍らせて止める。攻撃も鈍らせる', cd: 3, per: 0.28, beats: 8, chart: [[0, 0], [4, 0], [8, 1], [12, 0]] },
    s2: { name: '零度の一点', sub: 'シズク特別', who: 's', desc: 'たった一音。共鳴させれば特大', cd: 4, per: 0.5, beats: 8, chart: [[14, 2, 9]] }
  };
  const ENEMIES = [
    { name: '街灯のまたたき', kind: 'lamp', hp: 55, atk: 7, weak: 0, bg: 'shrine', tutorial: true },
    { name: '終電のこだま', kind: 'echo', gim: 'echo', hp: 170, atk: 13, weak: 0, bg: 'station' },
    { name: '湯気の残響', kind: 'steam', gim: 'fade', hp: 220, atk: 15, weak: 2, bg: 'ramen', drain: true },
    { name: '袖を通されなかった服', kind: 'manne', gim: 'feint', hp: 270, atk: 17, weak: 1, bg: 'furugi', jam: true },
    { name: '針飛び', kind: 'disc', gim: 'speed', hp: 320, atk: 19, weak: 0, bg: 'record', jam: true },
    { name: 'アンコール', kind: 'crowd', gim: 'chord', hp: 390, atk: 21, weak: 2, bg: 'live', drain: true },
    { name: 'ユラの影', kind: 'shade', gim: 'copy', hp: 450, atk: 23, weak: 0, bg: 'shrine', jam: true, drain: true },
    { name: '無音', kind: 'void', gim: 'all', hp: 780, atk: 23, weak: 1, bg: 'sea', jam: true, phases: [0.66, 0.33] }
  ];
  const LNM = ['高', '中', '低'], KEYS = ['A', 'S', 'D'];
  const GH = { echo: 'こだま：同じ列に二度ずつ響く', fade: '湯気：光が途中で消える。拍を信じて', feint: '紫の✕は「だまし」。叩いてはいけない', speed: '針飛び：急に速い光が混じる', chord: '二つ同時に来る。両手で', copy: '影は、あなたが直前に使った技を真似る', all: '無音：すべてが混ざる' };
  const KM = { a: 0, j: 0, arrowleft: 0, s: 1, k: 1, arrowdown: 1, d: 2, l: 2, arrowright: 2 };
  const INT = { atk: '攻撃', charge: '溜め…（好機）', burst: '大技!!', shift: 'ずらし（守り）', jam: 'ノイズ（光が消える）', drain: '吸収', stun: 'すくみ' };
  const TUT = ['カードを選ぶと光が流れてくる。線に重なる瞬間に、その列をタップ！', '小さい光は高い音、大きい光は低い音。拍にぴったり＝「共鳴」', '青い光は敵の攻撃。同じようにタップして弾く', '共鳴でとどめを刺すと「調律」'];
  let retry = 0, ptr = {}, keyU = null, B = null, S = null, onEnd = null, busy = false, keyH = null, hw = null, hc = null, HWs = [0, 0, 1];
  const rand = () => 0.94 + Math.random() * 0.12;
  const fast = () => TS < 0.1;
  const win = () => (CFG.easy ? [0.11, 0.2] : [0.075, 0.15]);
  const tnow = () => AudioSys.now() + (CFG.off || 0) / 1000;

  function epos() { const s = $('#bstage').getBoundingClientRect(), e = $('#benemy').getBoundingClientRect(); return [e.left - s.left + e.width / 2, e.top - s.top + e.height / 2, e.width]; }
  function ppos() { const s = $('#bstage').getBoundingClientRect(), e = $('#phud').getBoundingClientRect(); return [e.left - s.left + e.width * 0.4, e.top - s.top - 10]; }
  function setPartner(ex) { if (B.partner === 'none') { $('#bpartner').innerHTML = ''; return; } if (B.pex === ex) return; B.pex = ex; $('#bpartner').innerHTML = Art.char(B.partner, ex); }
  function banner(txt, col, ms) { const b = $('#bbanner'); b.textContent = txt; b.style.color = col || '#fff'; try { b.animate([{ opacity: 0, transform: 'scale(2.2) skewX(-8deg)' }, { opacity: 1, transform: 'scale(1) skewX(-8deg)', offset: 0.18 }, { opacity: 1, transform: 'scale(1.04) skewX(-8deg)', offset: 0.8 }, { opacity: 0, transform: 'scale(1.3) skewX(-8deg)' }], { duration: (ms || 800) * Math.max(TS, 0.3) + 1 }); } catch (e) { } }

  function techList() {
    const l = ['slash', 'shadow', 'rewind']; if (S.techs.includes('blood')) l.push('blood');
    const p = B.partner; if (p !== 'none') { if (S.techs.includes(p + '1')) l.push(p + '1'); if (S.techs.includes(p + '2') && S.aff[p] >= 8) l.push(p + '2'); }
    return l;
  }
  function chartOf(t) {
    if (t !== 'blood') return TECHS[t].chart;
    const n = Math.min(8, 3 + B.blood); return [0, 4, 8, 12, 2, 6, 10, 14].slice(0, n).sort((a, b) => a - b).map(s => [s, 2]);
  }
  function start(idx, state, cb) {
    S = state; onEnd = cb; const def = ENEMIES[idx], day = Math.max(0, S.day);
    B = {
      idx, def, partner: S.partner || 'y', maxHp: Math.round((100 + day * 8) * (1 + 0.2 * Math.min(4, retry))), atk: 13 + day * 1.5, combo: 0, maxCombo: 0, gauge: 0, turn: 0, cd: {}, blood: 0, barrier: 0, wall: 0,
      nPerf: 0, nGood: 0, nMiss: 0, lastRes: '', phase: 0, over: false, chart: null, pops: [], press: [0, 0, 0], tech: 'slash', per: 0.3, guardMul: 1,
      resoMul: Math.min(1.45, 1.25 + S.reso * 0.005),
      e: { hp: Math.round(def.hp * 1.38), max: Math.round(def.hp * 1.38), brk: 0, broken: 0, atk: def.atk, weak: def.weak, intent: 'atk', charging: false, stun: 0, charm: 0, slow: 0, frozen: 0, lastInt: '', sinceCharge: 0 }
    };
    B.hp = B.maxHp;
    $('#battle').classList.remove('hide'); $('#bres').classList.add('hide'); $('#bcutin').classList.add('hide');
    $('#bbg').innerHTML = Art.bg(def.bg, 'night'); $('#bbg').style.filter = ''; $('#benemy').innerHTML = Art.enemy(def.kind); $('#benemy').style.opacity = 1;
    B.pex = ''; setPartner('normal');
    AudioSys.play(idx >= 6 ? 'boss' : 'battle'); AudioSys.duck(1);
    hw = $('#bhw'); hc = hw.getContext('2d');
    ptr = {}; hw.onpointerdown = e => { e.preventDefault(); const r = hw.getBoundingClientRect(), l = Math.max(0, Math.min(2, Math.floor((e.clientX - r.left - HWs[0]) / HWs[2]))); ptr[e.pointerId] = l; try { hw.setPointerCapture(e.pointerId); } catch (er) { } tap(l); };
    hw.onpointerup = hw.onpointercancel = e => { const l = ptr[e.pointerId]; if (l !== undefined) { delete ptr[e.pointerId]; release(l); } };
    $('#bcards').onclick = e => { const b = e.target.closest('[data-t]'); if (b) pick(b.dataset.t); };
    FX.attach($('#bfx'), frame); setTimeout(() => { FX.resize(); sizeHW(); }, 50);
    B.e.intent = idx === 0 ? 'stun' : chooseIntent();
    render(); busy = false; showCards(true);
    banner(def.name, '#ff1230', 1300);
    keyH = e => key(e); document.addEventListener('keydown', keyH); keyU = e => { const l = KM[e.key.toLowerCase()]; if (l !== undefined) release(l); }; document.addEventListener('keyup', keyU);
  }
  function stop() { document.removeEventListener('keydown', keyH); document.removeEventListener('keyup', keyU); FX.detach(); AudioSys.duck(1); $('#battle').classList.add('hide'); }
  function sizeHW() { if (!hw) return; const r = hw.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1); hw.width = Math.max(1, r.width * d); hw.height = Math.max(1, r.height * d); const w = Math.min(r.width, 560); HWs = [(r.width - w) / 2, w, w / 3, r.width, r.height, d]; }
  function key(e) {
    if (!B || B.over || $('#battle').classList.contains('hide') || !$('#modal').classList.contains('hide')) return;
    const k = e.key.toLowerCase();
    if (!$('#bcutin').classList.contains('hide')) { if (k === ' ' || k === 'enter') { const p = $('#bcutin .push'); if (p) p.click(); e.preventDefault(); } return; }
    if (B.chart) { const l = KM[k]; if (l !== undefined && !e.repeat) { tap(l); e.preventDefault(); } return; }
    if (/^[1-9]$/.test(k)) { const b = $('#bcards').querySelectorAll('[data-t]')[+k - 1]; if (b) b.click(); }
  }

  // ---- 表示 ----
  function mini(ch) { return `<svg viewBox="0 0 102 30">${[6, 15, 24].map(y => `<path d="M2,${y} H100" stroke="#3a151b" stroke-width="1"/>`).join('')}${ch.map(n => (n[3] ? `<path d="M${6 + n[0] * 6},${[6, 15, 24][n[1]]} h${n[3] * 6}" stroke="#ff8a9a" stroke-width="3" stroke-linecap="round"/>` : '') + `<circle cx="${6 + n[0] * 6}" cy="${[6, 15, 24][n[1]]}" r="${[2.2, 3.2, 4.4][n[1]] * (n[2] > 1 ? 1.5 : 1)}" fill="${n[1] === B.e.weak ? '#ffd24a' : '#ff1230'}"/>`).join('')}</svg>`; }
  function showCards(on) {
    const c = $('#bcards'); c.classList.toggle('hide', !on); if (!on) return;
    const tl = techList();
    c.innerHTML = tl.map((t, i) => `<button class="tc${(B.cd[t] || 0) > 0 ? ' cd' : ''}" data-t="${t}" data-cd="${B.cd[t] || ''}"><kbd>${i + 1}</kbd><b>${TECHS[t].name}${t === 'blood' && B.blood ? '×' + B.blood : ''}</b><small>${TECHS[t].sub}</small>${mini(chartOf(t))}<em>${TECHS[t].desc}</em></button>`).join('') +
      (B.gauge >= 100 ? `<button class="tc ult" data-t="ult"><b>共鳴奥義「${Story.HERO[B.partner].ult}」</b><em>ゲージ解放。必ず共鳴する</em></button>` : '');
    $('#bhint').textContent = B.def.tutorial ? TUT[Math.min(B.turn, 3)] : B.turn === 0 ? (B.idx === 1 ? '金色の列＝弱点。叩くとBREAKゲージが溜まり、満タンで敵が崩れる' : GH[B.def.gim] || '') : B.turn === 1 && B.idx > 1 ? '★の光を共鳴させると、相棒が連携してくれる' : '';
  }
  function render() {
    const e = B.e;
    $('#ehud').innerHTML = `<div class="en">${B.def.name}</div><div class="hpb"><u style="width:${e.hp / e.max * 100}%"></u><i style="width:${e.hp / e.max * 100}%"></i>${(B.def.phases || []).map(p => `<s style="left:${p * 100}%"></s>`).join('')}</div><div class="brk${e.broken > 0 ? ' on' : ''}"><i style="width:${e.brk}%"></i><b>${e.broken > 0 ? 'BREAK!! ダメージ1.5倍' : 'BREAK'}</b></div>
<div class="chips"><span class="intent ${e.intent}">次：${INT[e.intent]}</span><span class="chip weak">${LNM[e.weak]}の列</span>${e.hp / e.max < 0.25 ? '<span class="tune">共鳴でとどめ→調律</span>' : ''}</div>`;
    const st = []; if (B.barrier > 0) st.push('結界' + B.barrier); if (B.wall > 0) st.push('壁' + B.wall); if (B.blood) st.push('血影' + B.blood); if (e.charm > 0) st.push('魅了'); if (e.frozen > 0) st.push('氷');
    $('#phud').innerHTML = `<div class="st">${st.map(s => `<span>${s}</span>`).join('')}</div>HP ${Math.max(0, Math.ceil(B.hp))}/${B.maxHp}<div class="hpb"><u style="width:${B.hp / B.maxHp * 100}%"></u><i style="width:${B.hp / B.maxHp * 100}%"></i></div><div class="gb${B.gauge >= 100 ? ' full' : ''}"><i style="width:${Math.min(100, B.gauge)}%"></i></div>`;
    combo(false);
  }
  function combo(bump) { const c = $('#bcombo'); c.innerHTML = B.combo >= 2 ? `<b>${B.combo}</b><span>COMBO</span>` : ''; if (bump && B.combo >= 2 && !fast()) try { c.animate([{ transform: 'skewX(-8deg) scale(1.5)' }, { transform: 'skewX(-8deg) scale(1)' }], { duration: 160 }); } catch (er) { } }
  function pop(l, txt, col) { B.pops.push({ l, txt, col, t: performance.now() }); if (B.pops.length > 12) B.pops.shift(); }

  // ---- 譜面レーンの描画（毎フレーム） ----
  function frame() {
    if (!B || !hc) return;
    const ch = B.chart, now = tnow();
    if (ch && !ch.end) {
      const gw = win()[1];
      for (const n of ch.notes) if (!n.done && now > n.t + gw) judge(n, 'm');
      for (const l in ch.holds) { const n = ch.holds[l]; if (now >= n.t + n.len) finishHold(n, true); }
      if (!ch.mid && now >= ch.tMid) { ch.mid = true; midTurn(); }
      if (now > ch.tEnd || B.e.hp <= 0 || B.hp <= 0) { ch.end = true; for (const l in ch.holds) finishHold(ch.holds[l], true); ch.res(); }
    }
    const [ox, W, lw, CW, CH, d] = HWs; if (!CW) return;
    const c = hc; c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, CW, CH);
    const hitY = CH * 0.78, g = AudioSys.grid(), ph = ((now - g.t0) / g.beat) % 1, pulse = Math.pow(1 - (ph < 0 ? ph + 1 : ph), 3);
    const R = [lw * 0.13, lw * 0.2, lw * 0.3].map(r => Math.min(r, CH * 0.16));
    for (let l = 0; l < 3; l++) {
      const x = ox + l * lw, weak = l === B.e.weak, pr = Math.max(0, 1 - (performance.now() - B.press[l]) / 160);
      c.fillStyle = weak ? `rgba(255,210,74,${0.07 + pr * 0.2})` : `rgba(255,18,48,${0.04 + pr * 0.22})`; c.fillRect(x + 2, 0, lw - 4, CH);
      c.strokeStyle = '#3a151b'; c.lineWidth = 2; c.strokeRect(x + 2, 0, lw - 4, CH);
      c.strokeStyle = weak ? '#ffd24a' : '#ff1230'; c.lineWidth = 2 + pulse * 3 + pr * 3; c.globalAlpha = 0.55 + pulse * 0.45; c.beginPath(); c.arc(x + lw / 2, hitY, R[l], 0, 7); c.stroke(); c.globalAlpha = 1;
      c.fillStyle = weak ? '#ffd24a' : '#9a8a8c'; c.font = '900 13px sans-serif'; c.textAlign = 'center';
      c.fillText(LNM[l] + (weak ? '・弱点' : ''), x + lw / 2, CH - 8); c.fillStyle = '#5a4a4c'; c.font = '700 10px sans-serif'; c.fillText(KEYS[l], x + lw / 2, 13);
    }
    c.strokeStyle = `rgba(255,255,255,${0.35 + pulse * 0.5})`; c.lineWidth = 2; c.beginPath(); c.moveTo(ox, hitY); c.lineTo(ox + W, hitY); c.stroke();
    if (ch) {
      const ap = ch.approach;
      for (const n of ch.notes) {
        if (n.done && !n.held) continue; const ap2 = ap * (n.ap || 1), dt = n.held ? 0 : n.t - now; if (dt > ap2) continue;
        const y = hitY - (dt / ap2) * hitY, x = ox + n.lane * lw + lw / 2, r = R[n.lane] * (n.mult > 1 ? 1.25 : 1);
        if (n.len) { const y2 = Math.max(-20, hitY - ((n.t + n.len - now) / ap) * hitY); c.fillStyle = n.held ? 'rgba(255,255,255,.75)' : 'rgba(255,90,110,.45)'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.roundRect(x - r * 0.55, y2, r * 1.1, Math.max(0, y - y2), r * 0.5); c.fill(); c.stroke(); }
        let al = 1; if (n.fade) al = Math.max(0.06, Math.min(1, (dt / ap - 0.3) * 3));
        c.globalAlpha = al;
        if (n.kind === 'a') {
          const gr = c.createRadialGradient(x, y, 0, x, y, r * 1.5); gr.addColorStop(0, '#fff'); gr.addColorStop(0.45, n.mult > 1 ? '#ffd24a' : '#ff5a6e'); gr.addColorStop(1, 'rgba(255,18,48,0)');
          c.fillStyle = gr; c.beginPath(); c.arc(x, y, r * 1.5, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
        } else {
          c.fillStyle = n.kind === 'f' ? '#1a0826' : '#04141c'; c.strokeStyle = n.kind === 'f' ? '#8a4ab8' : '#7ad8ff'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y - r * 1.15); c.lineTo(x + r * 1.15, y); c.lineTo(x, y + r * 1.15); c.lineTo(x - r * 1.15, y); c.closePath(); c.fill(); c.stroke();
          if (n.kind === 'f') { c.strokeStyle = '#c86aff'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - r * 0.45, y - r * 0.45); c.lineTo(x + r * 0.45, y + r * 0.45); c.moveTo(x + r * 0.45, y - r * 0.45); c.lineTo(x - r * 0.45, y + r * 0.45); c.stroke(); }
          else { c.fillStyle = '#cfeeff'; c.beginPath(); c.arc(x, y, r * 0.32, 0, 7); c.fill(); }
        }
        if (n.star) { c.strokeStyle = '#ffd24a'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, r * 1.3, 0, 7); c.stroke(); c.fillStyle = '#ffd24a'; c.font = '900 ' + Math.round(r * 0.9) + 'px sans-serif'; c.textAlign = 'center'; c.fillText('★', x, y + r * 0.32); }
        c.globalAlpha = 1;
      }
      if (now < ch.t0) { const left = Math.ceil((ch.t0 - now) / g.beat); c.fillStyle = '#fff'; c.font = 'italic 900 40px sans-serif'; c.textAlign = 'center'; c.fillText(left > 4 ? 'READY' : String(left), ox + W / 2, hitY * 0.45); }
      else if (!ch.mid && ch.hasDef && ch.tMid - now < g.beat * 2) { c.fillStyle = '#7ad8ff'; c.font = 'italic 900 22px sans-serif'; c.textAlign = 'center'; c.fillText('敵の番 ― 弾け！', ox + W / 2, 30); }
    }
    const pn = performance.now();
    for (const p of B.pops) { const a = (pn - p.t) / 520; if (a > 1) continue; c.globalAlpha = 1 - a * a; c.fillStyle = p.col; c.strokeStyle = '#000'; c.lineWidth = 4; c.font = `italic 900 ${22 + (1 - Math.min(1, a * 5)) * 12}px sans-serif`; c.textAlign = 'center'; const x = ox + p.l * lw + lw / 2, y = hitY - 34 - a * 26; c.strokeText(p.txt, x, y); c.fillText(p.txt, x, y); c.globalAlpha = 1; }
  }

  // ---- 敵AI ----
  function chooseIntent() {
    const e = B.e, d = B.def;
    if (e.broken > 0) return 'stun';
    if (e.stun > 0) { e.stun--; return 'stun'; }
    if (e.charging) return 'burst';
    e.sinceCharge++;
    const w = { atk: 5 + (B.hp / B.maxHp < 0.3 ? 3 : 0), charge: e.sinceCharge >= 3 ? 2 + (e.hp / e.max < 0.4 ? 2 : 0) + (B.idx >= 4 ? 1 : 0) : 0, shift: B.idx >= 2 ? (B.combo >= 12 ? 2.5 : 0.7) : 0, jam: d.jam ? 2 : 0, drain: d.drain && e.hp / e.max < 0.65 ? 2 : 0 };
    if (e.lastInt !== 'atk') w[e.lastInt] = 0;
    let tot = 0; for (const k in w) tot += w[k]; let r = Math.random() * tot;
    for (const k in w) { r -= w[k]; if (r <= 0) return k; } return 'atk';
  }
  function defChart(it) {
    const lv = B.idx; let st;
    if (it === 'burst') st = lv >= 4 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 4, 5, 6];
    else if (it === 'drain') st = [0, 3, 6]; else if (it === 'jam') st = [0, 2, 4, 6];
    else st = lv <= 1 ? [0, 2, 4, 6] : lv <= 3 ? [0, 2, 3, 4, 6] : lv <= 5 ? [0, 1, 2, 4, 6, 7] : [0, 1, 2, 4, 5, 6];
    if (B.e.slow > 0 || B.e.frozen > 0) st = st.filter((_, i) => i % 2 === 0);
    const lanes = lv === 0 ? [1] : lv <= 2 ? [0, 1] : [0, 1, 2]; let prev = -9, pl = 1;
    let out = st.map(s => { const l = s - prev === 1 ? pl : lanes[Math.floor(Math.random() * lanes.length)]; prev = s; pl = l; return [s, l]; });
    const g = B.def.gim, all = g === 'all', rl = () => Math.floor(Math.random() * 3);
    if (g === 'echo') out.forEach((n, i) => { if (i % 2) n[1] = out[i - 1][1]; });
    if (g === 'copy' && TECHS[B.tech]) { const seen = {}, cp = []; chartOf(B.tech).forEach(n => { const s8 = Math.floor(n[0] * 8 / (TECHS[B.tech].beats * 2)); if (!seen[s8]) { seen[s8] = 1; cp.push([s8, n[1]]); } }); if (cp.length >= 3) out = cp; }
    if (g === 'speed') out.forEach((n, i) => { if (i % 3 === 2) n[3] = 0.5; });
    if (g === 'chord' || (all && B.phase >= 1)) { let k = 0; out.slice().forEach((n, i) => { if (i % 3 === 1 && k < 2) { out.push([n[0], (n[1] + 1 + Math.floor(Math.random() * 2)) % 3]); k++; } }); }
    if (g === 'feint' || all) { const used = {}; out.forEach(n => used[n[0]] = 1); let k = 0; for (let s2 = 1; s2 < 8 && k < 3; s2++) if (!used[s2] && Math.random() < 0.6) { out.push([s2, rl(), 'f']); k++; } }
    return out;
  }

  // ---- ターン ----
  function pick(t) {
    if (busy || !B || B.over || B.chart) return; if (t !== 'ult' && (B.cd[t] || 0) > 0) return; if (t === 'ult' && B.gauge < 100) return;
    busy = true; AudioSys.sfx('pick'); showCards(false); $('#bhint').textContent = ''; runTurn(t).catch(err => { console.error(err); busy = false; B && (B.chart = null); showCards(true); });
  }
  async function runTurn(tid) {
    const e = B.e, it = e.intent;
    B.frozeCharge = false; B.tech = tid; B.rewinding = tid === 'rewind'; B.evade = tid === 'shadow'; B.aMiss = 0; B.bigPerf = false; B.cancelDef = false;
    if (tid === 'ult') await ultimate();
    else {
      const t = TECHS[tid], g = AudioSys.grid(), half = g.beat / 2;
      if (tid === 'blood') { const c = Math.round(B.maxHp * 0.05); B.hp = Math.max(1, B.hp - c); B.blood = Math.min(6, B.blood + 1); if (!fast()) FX.text(...ppos(), '-' + c, { size: 24, col: '#ff1230' }); }
      B.per = tid === 'blood' ? 0.3 + 0.06 * B.blood : t.per; B.guardMul = it === 'shift' ? 0.7 : it === 'charge' ? 1.25 : 1;
      if (t.cd) B.cd[tid] = t.cd + 1;
      const now = tnow(), k = Math.ceil((now + (fast() ? 0 : 1.0) - g.t0) / (2 * g.beat)), t0 = g.t0 + k * 2 * g.beat;
      const notes = chartOf(tid).map(n => ({ t: t0 + n[0] * half, lane: n[1], mult: n[2] || 1, kind: 'a', len: (n[3] || 0) * half }));
      if (B.partner !== 'none' && B.idx > 0) { const cand = notes.filter((n, i) => i > 0 && !n.len && n.mult === 1); if (cand.length) cand[Math.floor(Math.random() * cand.length)].star = true; }
      const tMid = t0 + t.beats * g.beat - half + win()[1] + 0.01; let tEnd = t0 + t.beats * g.beat - half + 0.3, hasDef = false;
      if (it === 'atk' || it === 'burst' || it === 'jam' || it === 'drain') {
        const dc = defChart(it), real = dc.filter(n => n[2] !== 'f').length || 1, fg = B.def.gim === 'fade' || (B.def.gim === 'all' && B.phase >= 2), tot = e.atk * 2.15 * (it === 'burst' ? 2.4 : it === 'jam' ? 0.7 : it === 'drain' ? 0.6 : 1) * rand();
        const td = t0 + t.beats * g.beat; hasDef = true; if (it === 'burst') e.charging = false;
        dc.forEach(n => notes.push({ t: td + n[0] * half, lane: n[1], mult: 1, kind: n[2] === 'f' ? 'f' : 'd', dmg: tot / real, fade: it === 'jam' || fg, ap: n[3] }));
        tEnd = td + 8 * half + 0.25;
      }
      B.chart = { notes, t0, tMid, tEnd, approach: g.beat * 3, hasDef, it, holds: {} };
      setPartner('sharp'); banner(t.name, '#ff1230', 700);
      if (fast()) simulate(); else await new Promise(res => { B.chart.res = res; });
      if (!B) return; B.chart = null; AudioSys.duck(1);
    }
    if (e.hp <= 0) return won();
    if (B.hp <= 0) return lost();
    await checkPhase();
    for (const k in B.cd) if (B.cd[k] > 0) B.cd[k]--;
    if (B.barrier > 0) B.barrier--; if (B.wall > 0) B.wall--; if (e.charm > 0) e.charm--; if (e.slow > 0) e.slow--; if (e.frozen > 0) e.frozen--;
    if (it === 'charge' && !B.frozeCharge && !(e.broken > 0)) { e.charging = true; e.sinceCharge = 0; }
    if (e.broken > 0) { e.broken--; if (e.broken === 0) e.brk = 0; }
    if (it === 'shift' || B.turn % 3 === 2) { e.weak = (e.weak + 1 + Math.floor(Math.random() * 2)) % 3; if (!fast()) { AudioSys.sfx('shift'); banner('弱点が「' + LNM[e.weak] + '」にずれた', '#ffd24a', 900); } }
    B.turn++; e.lastInt = it; e.intent = chooseIntent();
    setPartner('normal'); busy = false; render(); showCards(true);
  }
  function simulate() { const a = window.__acc || { p: 0.55, g: 0.3 }, ch = B.chart; for (const n of ch.notes) { if (B.e.hp <= 0 || B.hp <= 0) break; if (!ch.mid && n.kind === 'd') { ch.mid = true; midTurn(); } if (n.done || n.kind === 'f') continue; const r = Math.random(); judge(n, r < a.p ? 'p' : r < a.p + a.g ? 'g' : 'm'); if (n.held) finishHold(n, Math.random() < a.p + a.g); } if (!ch.mid) { ch.mid = true; midTurn(); } }

  // 攻めの譜面が終わった瞬間：技の効果が敵の番にかかる
  function midTurn() {
    const tid = B.tech, e = B.e, ch = B.chart, cancel = why => { ch.notes.forEach(n => { if (n.kind === 'd') n.done = true; }); if (ch.hasDef && !fast()) { banner(why, '#7ad8ff', 900); AudioSys.sfx('chime'); } ch.hasDef = false; ch.tEnd = Math.min(ch.tEnd, ch.tMid + 0.9); };
    if (tid === 'y1') { B.barrier = 3; heal(Math.round(B.maxHp * 0.1)); AudioSys.sfx('guard'); }
    if (tid === 'y2' && B.bigPerf) cancel('雷にすくんだ！');
    if (tid === 'r1') { e.charm = 3; if (B.aMiss === 0) cancel('見とれている…'); }
    if (tid === 'm2') { B.wall = 4; AudioSys.sfx('jam'); }
    if (tid === 's1') { e.frozen = 3; e.slow = 3; if (ch.it === 'burst') cancel('大技が凍った！'); else if (ch.it === 'charge') { B.frozeCharge = true; if (!fast()) banner('溜めが凍った！', '#7ad8ff', 900); } }
    if (ch.hasDef) {
      if (B.idx === 7 && B.phase >= 2) AudioSys.duck(0.04);
      if (!fast()) try { $('#benemy').animate([{ transform: 'translate(-50%,-50%)' }, { transform: 'translate(-50%,-44%) scale(1.25)' }, { transform: 'translate(-50%,-50%)' }], { duration: 500 }); } catch (er) { }
      if (ch.it === 'burst' && !fast()) banner('大技!!', '#ff1230', 600);
    }
  }
  function tap(l) {
    if (!B) return; B.press[l] = performance.now(); const ch = B.chart;
    if (!ch || ch.end) { AudioSys.sfx('tap', l); return; }
    const now = tnow(), [pw, gw] = win(); let best = null;
    for (const n of ch.notes) if (!n.done && n.lane === l && Math.abs(n.t - now) <= gw && (!best || Math.abs(n.t - now) < Math.abs(best.t - now))) best = n;
    if (!best) { AudioSys.sfx('tap', l); return; }
    judge(best, Math.abs(best.t - now) <= pw ? 'p' : 'g');
  }
  function takeDamage(d, big) {
    if (B.evade) d *= 0.5; if (B.barrier > 0) d *= 0.5; if (B.e.charm > 0) d *= 0.6;
    d = Math.max(1, Math.round(d)); B.hp = Math.max(0, B.hp - d);
    if (fast()) return;
    const [px, py] = ppos(); FX.text(px, py, '-' + d, { size: big ? 40 : 30, col: '#ff1230', stroke: '#fff' });
    AudioSys.sfx('eatk'); FX.shake($('#battle'), big ? 12 : 7, 200); const st = $('#bstage'); st.classList.remove('hurt'); void st.offsetWidth; st.classList.add('hurt'); setPartner('surprise');
  }
  function miss() { if (B.wall > 0) return; B.combo = 0; }
  function release(l) { const ch = B && B.chart; if (!ch || !ch.holds[l]) return; const n = ch.holds[l]; finishHold(n, tnow() >= n.t + n.len - win()[1]); }
  function finishHold(n, ok) {
    if (!n.held) return; n.held = false; delete B.chart.holds[n.lane]; const e = B.e, l = n.lane, q = fast();
    if (ok) { B.nPerf++; B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo); B.gauge = Math.min(100, B.gauge + 3); B.lastRes = 'p'; if (!q) pop(l, '共鳴', '#fff'); addBreak(l === e.weak ? 9 : 2); hitEnemy(l, 'p', B.atk * B.per * 1.5 * [0.85, 1, 1.25][l] * B.resoMul * (l === e.weak ? 1.5 : 1) * B.guardMul * rand(), false, true); }
    else { B.nMiss++; miss(); if (!q) { pop(l, 'はなした', '#7ad8ff'); AudioSys.sfx('miss'); } }
    if (!q) { combo(ok); render(); }
  }
  function addBreak(v) {
    const e = B.e; if (e.broken > 0 || e.hp <= 0) return; e.brk = Math.min(100, e.brk + v * (B.partner === 'm' ? 1.3 : 1)); if (e.brk < 100) return;
    e.broken = 2; e.charging = false; const ch = B.chart;
    if (ch) { ch.notes.forEach(n => { if (n.kind !== 'a') n.done = true; }); ch.hasDef = false; ch.tEnd = Math.min(ch.tEnd, Math.max(tnow() + 0.8, ch.tMid + 0.5)); }
    if (fast()) return; AudioSys.sfx('shatter'); AudioSys.sfx('boom'); banner('BREAK!!', '#ffd24a', 1000); const [x, y, w] = epos(); FX.shards(x, y, 24); FX.ring(x, y, 20, w * 1.4, 8, '#ffd24a', 0.5); FX.flash($('#bflash'), '#ffd24a', 200, 0.5); FX.hitstop(160); FX.shake($('#battle'), 14, 300);
  }
  function assist() {
    const p = B.partner, e = B.e; if (p === 'none' || e.hp <= 0) return;
    if (p === 'y') heal(Math.round(B.maxHp * 0.05)); if (p === 'r') { B.combo += 2; B.maxCombo = Math.max(B.maxCombo, B.combo); } if (p === 'm') addBreak(12);
    hitEnemy(1, 'p', B.atk * (p === 's' ? 1.5 : 0.9) * rand(), p === 's', true);
    if (!fast()) { banner(Story.HERO[p].name + 'の連携！', '#ffd24a', 700); AudioSys.sfx('chime'); const pe = $('#bpartner'); try { pe.animate([{ transform: 'none' }, { transform: 'translate(40px,-16px) scale(1.06)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); } catch (er) { } }
  }
  function judge(n, res) {
    if (n.done) return; n.done = true; const e = B.e, l = n.lane, q = fast();
    if (n.kind === 'f') { if (res !== 'm') { B.nMiss++; miss(); if (!q) pop(l, 'だまし！', '#c86aff'); takeDamage(e.atk * 0.5, false); if (!q) { combo(false); render(); } } return; }
    if (!q) pop(l, res === 'p' ? '共鳴' : res === 'g' ? 'ゆらぎ' : 'ずれ', res === 'p' ? '#fff' : res === 'g' ? '#ffb0b8' : '#7ad8ff');
    if (n.kind === 'a') {
      if (res === 'm') { B.nMiss++; B.aMiss++; miss(); if (B.partner !== 'm' && !(B.wall > 0)) B.hp = Math.max(1, B.hp - Math.max(1, Math.round(B.maxHp * 0.01))); if (!q) AudioSys.sfx('miss'); }
      else {
        const weak = l === e.weak, crit = res === 'p' && Math.random() < 0.05 + (B.partner === 's' && weak ? 0.35 : 0);
        B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo);
        const cm = 1 + (B.partner === 'r' ? 0.035 : 0.025) * Math.min(B.combo, 24);
        const dmg = B.atk * B.per * n.mult * [0.85, 1, 1.25][l] * (res === 'p' ? B.resoMul : 0.75) * cm * (weak ? 1.5 : 1) * (crit ? 1.6 : 1) * B.guardMul * rand();
        const done = hitEnemy(l, res, dmg, crit, n.mult > 1); addBreak(weak ? (res === 'p' ? 13 : 6) : (res === 'p' ? 3 : 1));
        if (n.len) { n.held = true; B.chart.holds[l] = n; }
        if (n.star && res === 'p') assist();
        if (res === 'p') { B.nPerf++; B.gauge = Math.min(100, B.gauge + 3.4 + S.reso * 0.04); if (B.partner === 'y') heal(Math.max(1, Math.round(B.maxHp * 0.012))); if (n.mult > 1) B.bigPerf = true; }
        else { B.nGood++; B.gauge = Math.min(100, B.gauge + 1.2); }
        if (B.tech === 'blood' && B.blood >= 3) heal(Math.round(done * 0.2));
        B.lastRes = res;
      }
    } else {
      let d = n.dmg;
      if (res === 'p') { B.nPerf++; B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo); B.gauge = Math.min(100, B.gauge + 2.4); addBreak(4); if (!q) { AudioSys.sfx('guard'); FX.ring(...ppos(), 10, 260, 5, '#7ad8ff', 0.3); } if (B.rewinding) { hitEnemy(l, 'p', d * 1.5 + B.atk * 0.3, false, true); B.lastRes = 'p'; if (!q) AudioSys.sfx('rewind'); } }
      else if (res === 'g') { B.nGood++; takeDamage(d * 0.45, false); if (B.rewinding) { hitEnemy(l, 'g', d * 0.6, false, false); B.lastRes = 'g'; } }
      else { B.nMiss++; miss(); takeDamage(d, B.chart && B.chart.it === 'burst'); if (B.chart && B.chart.it === 'drain') e.hp = Math.min(e.max, e.hp + Math.round(e.max * 0.03)); }
    }
    if (!q) { combo(res !== 'm'); render(); }
  }
  function hitEnemy(l, res, dmg, crit, big) {
    const e = B.e; dmg = Math.max(1, Math.round(dmg * (e.broken > 0 ? 1.5 : 1))); e.hp = Math.max(0, e.hp - dmg); if (fast()) return dmg;
    const [x, y, w] = epos(), ox = (Math.random() - 0.5) * w * 0.4, oy = (Math.random() - 0.5) * w * 0.4, R = [w * 0.14, w * 0.26, w * 0.44][l] * (big ? 1.4 : 1), perf = res === 'p';
    AudioSys.sfx('hit', { L: big ? 2 : l, P: l, d: perf ? 0 : 1, crit });
    FX.slash(x + ox, y + oy, [w * 0.3, w * 0.45, w * 0.7][l], [4, 7, 12][l], '#ff1230');
    FX.text(x + ox, y - w * 0.15, String(dmg), { size: Math.min(100, 30 + dmg * 0.9) * (crit ? 1.25 : 1), col: crit ? '#ffd24a' : perf ? '#fff' : '#ffd0d6', stroke: perf ? '#ff1230' : '#000', pop: big ? 1.4 : 0.8, fall: w * 0.25 });
    if (crit) FX.text(x, y - w * 0.42, '会心!', { size: 24, col: '#ffd24a', vy: -120, g: 0, vx: 0 });
    FX.sparks(x + ox, y + oy, [8, 13, 22][l], { sp: [900, 600, 380][l], size: [2, 3.5, 6][l], life: [0.3, 0.45, 0.7][l], g: [0, 300, 900][l], up: [-120, 0, 60][l], cols: ['#ff1230', '#fff', '#ff8a9a'] });
    if (perf) { FX.ring(x, y, R * 0.3, R * 3.2, 6, '#fff', 0.4); FX.ring(x, y, R * 0.3, R * 3.2, 4, '#ff1230', 0.4, 60); FX.wave(x, y, w * 0.6, [14, 30, 64][l], [8, 14, 22][l], '#fff'); }
    else FX.ring(x, y, R * 0.4, R * 2.4, 4, '#ff8a9a', 0.35);
    FX.flash($('#bflash'), perf ? '#fff' : '#ff1230', 110, (perf ? 0.16 : 0.08) + l * 0.06 + (big ? 0.3 : 0));
    FX.shake($('#bstage'), [3, 5, 10][l] * (crit || big ? 1.8 : 1), 140 + l * 50);
    try { $('#benemy').animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(calc(-50% + ${10 + l * 8}px),calc(-50% - ${4 + l * 4}px)) rotate(${3 + l * 3}deg)`, filter: 'brightness(4)' }, { transform: 'translate(-50%,-50%)' }], { duration: 130 + l * 60, easing: 'ease-out' }); } catch (er) { }
    if (big || crit || e.hp <= 0) FX.hitstop(e.hp <= 0 ? 200 : 70);
    setPartner(perf ? 'joy' : 'smile');
    return dmg;
  }
  function heal(n) { if (n <= 0 || B.hp <= 0) return; B.hp = Math.min(B.maxHp, B.hp + n); if (fast()) return; const [px, py] = ppos(); FX.text(px + 60, py, '+' + n, { size: 20, col: '#9dffb0', vy: -150, g: 200, vx: 0, max: 0.7 }); }

  async function checkPhase() {
    const ph = B.def.phases, e = B.e; if (!ph || e.hp <= 0) return;
    const r = e.hp / e.max, np = r <= ph[1] ? 2 : r <= ph[0] ? 1 : 0;
    if (np <= B.phase) return; B.phase = np;
    AudioSys.sfx('boom'); FX.flash($('#bflash'), '#000', 700, 1); FX.shake($('#battle'), 20, 600);
    banner(np === 1 ? '——無音が、かたちを変える' : '——音が、消えていく', '#fff', 1400);
    e.atk += 2; e.charging = false; e.stun = 1; B.gauge = Math.min(100, B.gauge + 25);
    if (np === 2) $('#bbg').style.filter = 'brightness(.2) saturate(0)';
    render(); await sleep(1300);
  }

  // ---- 共鳴奥義：予告 → 暗転 → カットイン → 役物 → 確定 → 連撃 ----
  async function ultimate() {
    const cut = $('#bcutin'), p = B.partner, e = B.e; B.gauge = 0; S.stats.ult++;
    AudioSys.sfx('riser'); const st = $('#bstage');
    for (let i = 0; i < 4; i++) { FX.flash($('#bflash'), '#ff1230', 140, 0.5); FX.shake(st, 5 + i * 3, 140); await sleep(190); }
    cut.classList.remove('hide'); cut.innerHTML = '<div class="yoko">ざ わ ……</div>'; await sleep(600);
    AudioSys.sfx('boom');
    cut.innerHTML = `<div class="band"><div class="cname"><small>RESONANCE ARTS</small>${Story.HERO[p].ult}</div>${p !== 'none' ? `<div class="cface">${Art.char(p, p === 's' || p === 'm' ? 'sharp' : 'joy', true)}</div>` : ''}</div>`;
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
    const n = 8; for (let i = 0; i < n; i++) {
      const last = i === n - 1, l = last ? 2 : i % 3; B.combo++; B.maxCombo = Math.max(B.maxCombo, B.combo);
      hitEnemy(l, 'p', B.atk * (last ? 2.2 : 0.5) * B.resoMul * (1 + 0.025 * Math.min(B.combo, 24)) * rand(), last, last); combo(true);
      await sleep(last ? 400 : 110);
    }
    B.nPerf++; B.lastRes = 'p'; heal(Math.round(B.maxHp * 0.15)); e.charging = false; if (e.intent === 'burst') e.intent = 'atk';
    render();
  }

  async function won() {
    B.over = true; const tuned = B.lastRes === 'p' || B.nPerf / Math.max(1, B.nPerf + B.nGood + B.nMiss) >= 0.6, [x, y, w] = epos(), en = $('#benemy');
    S.lastTuned = tuned; S.stats.reso += B.nPerf; S.stats.disso += B.nMiss; S.stats.maxCombo = Math.max(S.stats.maxCombo, B.maxCombo); if (tuned) S.stats.tuned++; else S.stats.broken++;
    if (B.partner !== 'none') S.aff[B.partner] += 1;
    if (tuned) { AudioSys.sfx('ko'); for (let i = 0; i < 5; i++) FX.ring(x, y, 10, w * 1.6, 6 - i, i % 2 ? '#ff1230' : '#fff', 0.9, i * 110); FX.dots(x, y, 60, { sp: 60, spread: w * 0.4, up: -160, life: 1.6, size: 6, cols: ['#fff', '#ff8a9a', '#ffd24a'] }); try { en.animate([{ opacity: 1, filter: 'brightness(1)' }, { opacity: 0, filter: 'brightness(6) blur(8px)', transform: 'translate(-50%,-70%) scale(1.2)' }], { duration: 1100 * TS + 1, fill: 'forwards' }); } catch (er) { } }
    else { AudioSys.sfx('shatter'); FX.shards(x, y, 50); FX.flash($('#bflash'), '#7ad8ff', 300, 0.6); FX.shake($('#battle'), 18, 400); en.style.opacity = 0; }
    setPartner('joy'); await sleep(1300); AudioSys.play(null);
    const tot = Math.max(1, B.nPerf + B.nGood + B.nMiss), acc = (B.nPerf + B.nGood * 0.5) / tot, rank = acc >= 0.88 ? 'S' : acc >= 0.72 ? 'A' : acc >= 0.5 ? 'B' : 'C', r = $('#bres'); r.classList.remove('hide');
    if (rank === 'S') { S.reso += 2; if (B.partner !== 'none') S.aff[B.partner] += 1; } else if (rank === 'A') S.reso += 1;
    r.innerHTML = `<h2 class="${tuned ? '' : 'brk'}">${tuned ? '調 律' : '破 砕'}</h2><p>${tuned ? 'ずれ者は、ほどけて鐘に還った。' : 'ずれ者は砕けた。鎮まりはしたが、還らなかった。<br>（とどめの一音を「共鳴」で当てるか、共鳴率6割以上で「調律」になる）'}</p>
<div class="rank r${rank}">${rank}</div><div class="rs"><span>共鳴<b>${B.nPerf}</b></span><span>ゆらぎ<b>${B.nGood}</b></span><span>ずれ<b>${B.nMiss}</b></span><span>共鳴率<b>${Math.round(B.nPerf / tot * 100)}%</b></span><span>最大コンボ<b>${B.maxCombo}</b></span></div>
<p>${B.partner !== 'none' ? Story.HERO[B.partner].name + 'との絆が深まった' : ''}${rank === 'S' ? '　／　Sランク：共鳴度+2' + (B.partner !== 'none' ? '・絆さらに+1' : '') : rank === 'A' ? '　／　Aランク：共鳴度+1' : ''}</p><button class="btn" id="bresok">つぎへ</button>`;
    $('#bresok').onclick = () => { AudioSys.sfx('pick'); stop(); const cb = onEnd; B = null; retry = 0; cb(true); }; $('#bresok').focus();
  }
  async function lost() {
    B.over = true; AudioSys.sfx('lose'); AudioSys.play(null); setPartner('sad'); await sleep(700);
    const r = $('#bres'); r.classList.remove('hide');
    r.innerHTML = `<h2 class="brk">不 協 和</h2><p>音と光が、ほどけてしまった……。<br>青い光（敵の攻撃）をタップで弾こう。むずかしければ、設定で「判定：やさしい」や「判定補正」を。<br>ユラの加護で、次はHPが増える。</p><button class="btn" id="bresok">もう一度</button>`;
    $('#bresok').onclick = () => { AudioSys.sfx('pick'); const i = B.idx, cb = onEnd, s = S; stop(); B = null; retry++; start(i, s, cb); };
  }
  window.addEventListener('resize', () => setTimeout(sizeHW, 60));
  return { start, TECHS, ENEMIES, active: () => !!B, state: () => B, pick, tap, techList };
})();
