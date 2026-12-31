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

