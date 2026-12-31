'use strict';
// ---------------- キャラクター・敵・背景をすべてSVGで描く ----------------
const Art = (() => {
  const EX = {
    normal: { e: 'open', b: 0, m: 'sm' }, smile: { e: 'open', b: -4, m: 'smile', bl: 0.5 }, joy: { e: 'closed', b: -8, m: 'open', bl: 0.85, fx: 'spark' },
    shy: { e: 'open', b: -11, m: 'wavy', bl: 1.3, look: 5, lookY: 3, lid: 0.12 }, angry: { e: 'open', b: 15, by: 3, m: 'pout', bl: 0.45, fx: 'anger', lid: 0.1 },
    sad: { e: 'open', lid: 0.3, b: -16, m: 'sadm', lookY: 4, tear: 1 }, surprise: { e: 'wide', b: -4, by: -7, m: 'o', fx: 'bang' },
    sharp: { e: 'open', lid: 0.24, low: 0.1, b: 13, by: 3, m: 'flat', fx: 'glint' }
  };
  // hair: [明, 影, 線, つや]  eye: [上の暗色, 中間, 下の明色]
  const CH = {
    y: { k: 'y', name: 'ユラ', skin: '#fff0e9', shade: '#f2c4c0', ol: '#a85a62', eye: ['#5a0014', '#e8122e', '#ff9aa0'], lash: '#3a1420', brow: '#b9a9b8', hair: ['url(#hy)', 'url(#hy2)', '#b9adc8', '#ffffff'], lid: 0, head: [150, 122, 1.3, 0], fang: 1 },
    r: { k: 'r', name: 'レナ', skin: '#f6cfa8', shade: '#e0a27c', ol: '#9a5a48', eye: ['#6a1438', '#ff4f9a', '#ffd0a0'], lash: '#3a1a14', brow: '#b9822c', hair: ['url(#hr)', 'url(#hr2)', '#b87a1a', '#fffbe0'], lid: 0.04, lash2: 1, head: [156, 105, 1.18, 3], lip: '#e0486e' },
    m: { k: 'm', name: 'ミオ', skin: '#fbeeea', shade: '#e6c2c2', ol: '#9a5f68', eye: ['#1c2030', '#8a93ad', '#e4e8f4'], lash: '#0e0f16', brow: '#2a2c38', hair: ['url(#hm)', 'url(#hm2)', '#06070b', '#7c86ad'], lid: 0.2, head: [147, 130, 1.26, 4] },
    s: { k: 's', name: 'シズク', skin: '#fff2ec', shade: '#f0c6c8', ol: '#a85e6c', eye: ['#1f1250', '#7a5cf0', '#d8c8ff'], lash: '#1c1230', brow: '#4a3a70', hair: ['url(#hs)', 'url(#hs2)', '#140d2a', '#9c88e0'], lid: 0.05, head: [150, 120, 1.3, -3] }
  };
  const r1 = n => Math.round(n * 10) / 10;
  const mir = (d, cx) => `<g transform="translate(${(cx || 150) * 2},0) scale(-1,1)">${d}</g>`;
  // 先のとがった毛束
  function lock(ax, ay, bx, by, w, bend, fill, ol, cls) {
    const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, h = w / 2;
    return `<path${cls ? ` class="${cls}"` : ''} d="M${r1(ax + nx * h)},${r1(ay + ny * h)} Q${r1(mx + nx * (bend + w * 0.46))},${r1(my + ny * (bend + w * 0.46))} ${bx},${by} Q${r1(mx + nx * (bend - w * 0.46))},${r1(my + ny * (bend - w * 0.46))} ${r1(ax - nx * h)},${r1(ay - ny * h)}Z" fill="${fill}" stroke="${ol}" stroke-width=".9" stroke-linejoin="round"/>`;
  }
  const locks = (list, c) => list.map(l => lock(l[0], l[1], l[2], l[3], l[4], l[5], l[6] === 2 ? l[7] : c.hair[l[6] ? 1 : 0], c.hair[2])).join('');
  const strands = (ds, c, op) => `<path d="${ds}" fill="none" stroke="${c.hair[2]}" stroke-width="1" stroke-linecap="round" opacity="${op || 0.45}"/>`;
  const CAP = 'M-58,4 C-65,-58 -36,-87 0,-87 C36,-87 65,-58 58,4 C56,-20 44,-37 0,-41 C-44,-37 -56,-20 -58,4Z';
  const gloss = c => `<path d="M-47,-42 Q-34,-56 -22,-47 Q-10,-58 0,-49 Q10,-58 22,-47 Q34,-56 47,-42 Q34,-48 22,-40 Q10,-50 0,-42 Q-10,-50 -22,-40 Q-34,-48 -47,-42Z" fill="${c.hair[3]}" opacity=".6"/>`;

  // ---- 目 ----
  function eye(c, x, side, uid) {
    if (x.e === 'closed') return `<g transform="scale(${side},1)"><path d="M-16,5 Q0,-13 16,4 L20,1 L17,7 Q0,-5 -15,7Z" fill="${c.lash}"/><path d="M12,-1 l5,-5 M7,-4 l3,-6" stroke="${c.lash}" stroke-width="1.6" stroke-linecap="round"/></g>`;
    let H = 18, is = 1; const lid = Math.max(c.lid || 0, x.lid || 0); if (x.e === 'wide') { H = 20; is = 0.8; }
    const ty = -H + lid * 2 * H, by = H - (x.low || 0) * 2 * H, lk = x.look || 0, ly = (x.lookY || 0) + 1;
    return `<clipPath id="${uid}a"><ellipse rx="14.6" ry="${H}"/></clipPath><clipPath id="${uid}b"><rect x="-22" y="${r1(ty)}" width="44" height="${r1(by - ty)}"/></clipPath>
<g clip-path="url(#${uid}b)"><g clip-path="url(#${uid}a)"><rect x="-22" y="-24" width="44" height="48" fill="#fffdfb"/>
<ellipse cx="${lk}" cy="${ly}" rx="${r1(12.5 * is)}" ry="${r1(15.5 * is)}" fill="url(#ir${c.k})" stroke="${c.eye[0]}" stroke-width="1.8"/>
<ellipse cx="${lk}" cy="${ly + 1}" rx="${r1(8 * is)}" ry="${r1(10.5 * is)}" fill="none" stroke="${c.eye[2]}" stroke-width="1" opacity=".45"/>
<ellipse cx="${lk}" cy="${ly + 1}" rx="${r1(4.6 * is)}" ry="${r1(6.6 * is)}" fill="#1a0612"/>
<path d="M${lk - 9 * is},${ly + 7 * is} Q${lk},${ly + 17 * is} ${lk + 9 * is},${ly + 7 * is} Q${lk},${ly + 11 * is} ${lk - 9 * is},${ly + 7 * is}Z" fill="${c.eye[2]}" opacity=".95"/>
<rect x="-22" y="${r1(ty)}" width="44" height="10" fill="url(#lsh)"/>
<circle cx="${lk - 5}" cy="${ly - 8}" r="${r1(4.7 * is)}" fill="#fff"/><ellipse cx="${lk + 5.5}" cy="${ly + 6}" rx="2.4" ry="1.9" fill="#fff"/><ellipse cx="${lk - 3}" cy="${ly + 10}" rx="2.6" ry="1.2" fill="#fff" opacity=".7"/>
<path class="tw" d="M${lk + 6},${ly - 12} l1,2.6 l2.6,1 l-2.6,1 l-1,2.6 l-1,-2.6 l-2.6,-1 l2.6,-1Z" fill="#fff"/></g></g>
<g transform="translate(0,${r1(ty + H)}) scale(${side},1)"><path d="M-17.5,-8 C-13,-20.5 7,-22.5 16.5,-11 L22.5,-15.5 L19.5,-7.5 L23.5,-8 L18.5,-4 C11,-17.6 -9,-17.8 -15.5,-5Z" fill="${c.lash}"/>
${c.lash2 ? `<path d="M9,-18 l3,-6 M14,-15 l5,-6" stroke="${c.lash}" stroke-width="1.8" stroke-linecap="round"/>` : ''}
<path d="M-12,-23 C-4,-28 8,-28 15,-21" fill="none" stroke="${c.lash}" stroke-width="1" opacity=".35" stroke-linecap="round"/></g>
<g transform="translate(0,${r1(by - H)}) scale(${side},1)"><path d="M-7,${H} C0,${H + 1.6} 9,${H} 14,${H - 6}" fill="none" stroke="${c.lash}" stroke-width="1.3" opacity=".7" stroke-linecap="round"/></g>`;
  }
  function mouth(t, c) {
    const lip = c.lip || '#a8384a';
    const M = {
      sm: `<path d="M-5,0 Q0,3.6 5,0" fill="none" stroke="${lip}" stroke-width="1.9" stroke-linecap="round"/>`,
      smile: `<path d="M-8,-1.5 Q0,7.5 8,-1.5" fill="none" stroke="${lip}" stroke-width="2" stroke-linecap="round"/>${c.fang ? '<path d="M4,2.2 l1.6,3.2 l1.6,-4.4Z" fill="#fff" stroke="' + lip + '" stroke-width=".7"/>' : ''}`,
      open: `<path d="M-9,-3 Q0,-1 9,-3 Q8,11 0,11 Q-8,11 -9,-3Z" fill="#b0283c" stroke="${lip}" stroke-width="1.6" stroke-linejoin="round"/><path d="M-7.6,-2 Q0,0 7.6,-2 L7,1 Q0,2.4 -7,1Z" fill="#fff"/><ellipse cy="8" rx="4.4" ry="2.4" fill="#ff8a9a"/>${c.fang ? '<path d="M4,1 l1.4,3.4 l1.6,-4Z" fill="#fff"/>' : ''}`,
      o: `<ellipse rx="3.6" ry="5" cy="1" fill="#b0283c" stroke="${lip}" stroke-width="1.5"/>`,
      pout: `<path d="M-5.5,2.5 Q0,-3.5 5.5,2.5" fill="none" stroke="${lip}" stroke-width="2" stroke-linecap="round"/>`,
      flat: `<path d="M-5,0.5 L5,0.5" stroke="${lip}" stroke-width="2" stroke-linecap="round"/>`,
      wavy: `<path d="M-7,0 q2.3,-3.4 4.6,0 t4.6,0 t4.6,0" fill="none" stroke="${lip}" stroke-width="1.9" stroke-linecap="round"/>`,
      sadm: `<path d="M-5,2 Q0,-1.6 5,2" fill="none" stroke="${lip}" stroke-width="1.9" stroke-linecap="round"/>`
    };
    return `<g transform="translate(0,43)">${M[t] || M.sm}</g>`;
  }
  function mark(f) {
    if (f === 'anger') return `<g transform="translate(58,-62)" stroke="#ff1230" stroke-width="4" fill="none" stroke-linecap="round"><path d="M-10,-3 Q-3,-3 -3,-10 M3,-10 Q3,-3 10,-3 M10,3 Q3,3 3,10 M-3,10 Q-3,3 -10,3"/></g>`;
    if (f === 'bang') return `<g transform="translate(66,-74) rotate(14)" fill="#ff1230" stroke="#fff" stroke-width="1"><path d="M-4,-22 L4,-22 L2.5,2 L-2.5,2Z"/><circle cy="10" r="4"/></g>`;
    if (f === 'spark') return `<g fill="#fff" class="tw"><path d="M-74,-50 l4,10 l10,4 l-10,4 l-4,10 l-4,-10 l-10,-4 l10,-4Z"/><path d="M74,-16 l2.5,7 l7,2.5 l-7,2.5 l-2.5,7 l-2.5,-7 l-7,-2.5 l7,-2.5Z"/></g>`;
    if (f === 'glint') return `<path class="tw" fill="#fff" d="M46,-6 l3,9 l9,3 l-9,3 l-3,9 l-3,-9 l-9,-3 l9,-3Z"/>`;
    return '';
  }

  // ---- 手（手首が原点、指は上向き） ----
  function hand(x, y, rot, type, c, sc, flip, nail) {
    const F = { relax: [[-10, 12], [-3, 14], [4, 13], [11, 10], [-58, 9]], open: [[-24, 13], [-9, 15.5], [6, 14.5], [21, 11.5], [-70, 10]], peace: [[-15, 16.5], [9, 16.5], 0, 0, 0], point: [[-3, 16.5], 0, 0, 0, 0], fist: [0, 0, 0, 0, 0] }[type || 'relax'];
    const bx = [-6, -2, 2, 6], seg = [];
    F.forEach((f, i) => { if (!f) return; const a = f[0] * Math.PI / 180, x0 = i < 4 ? bx[i] : -7, y0 = i < 4 ? -13 : -7; seg.push([x0, y0, r1(x0 + Math.sin(a) * f[1]), r1(y0 - Math.cos(a) * f[1])]); });
    const d = seg.map(s => `M${s[0]},${s[1]} L${s[2]},${s[3]}`).join(' ');
    const fold = F.map((f, i) => (!f && i < 4) ? `<path d="M${bx[i] - 2},-15.5 q2,-3 4,0" fill="${c.skin}" stroke="${c.ol}" stroke-width="1"/>` : '').join('');
    return `<g transform="translate(${x},${y}) rotate(${rot || 0}) scale(${(flip || 1) * (sc || 1) * 1.18},${(sc || 1) * 1.18})">${d ? `<path d="${d}" stroke="${c.ol}" stroke-width="6.6" stroke-linecap="round" fill="none"/>` : ''}
${type === 'fist' ? `<path d="M-7,0 Q-10,-8 -8,-13 Q-4,-19 2,-18 Q9,-17 9,-10 Q9,-4 6,0Z" fill="${c.skin}" stroke="${c.ol}" stroke-width="1.2" stroke-linejoin="round"/><path d="M-5,-15 q2,3 1,6 M-1,-16.500 q2,3 1,7 M3.500,-16 q2,3 0.500,6.500" fill="none" stroke="${c.ol}" stroke-width=".9" opacity=".7"/>` : `<path d="M-8,-1 Q-9.5,-12 -6,-16.5 Q0,-19 6.5,-16.5 Q9.5,-10 7,-1Z" fill="${c.skin}" stroke="${c.ol}" stroke-width="1.2" stroke-linejoin="round"/>${fold}`}
${d ? `<path d="${d}" stroke="${c.skin}" stroke-width="4.6" stroke-linecap="round" fill="none"/>` : ''}${nail ? seg.map(s => `<circle cx="${s[2]}" cy="${s[3]}" r="1.9" fill="${nail}"/>`).join('') : ''}
${F[4] === 0 && type !== 'fist' ? `<path d="M-7.5,-9 q4,4 9,1" fill="none" stroke="${c.ol}" stroke-width="1" opacity=".7"/>` : ''}</g>`;
  }
  const limb = (d, w, col, ol) => `<path d="${d}" fill="none" stroke="${ol}" stroke-width="${w + 3}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const puff = (pts, fill, ol) => pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${p[2] + 1.3}" fill="${ol}"/>`).join('') + pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${p[2]}" fill="${fill}"/>`).join('') + pts.map(p => `<path d="M${p[0] - p[2] * 0.5},${p[1] + p[2] * 0.3} q${p[2] * 0.5},${p[2] * 0.5} ${p[2]},0" fill="none" stroke="${ol}" stroke-width="1" opacity=".5"/>`).join('');
  const sh = (d, op) => `<path d="${d}" fill="#12040c" opacity="${op || 0.28}"/>`;
  const neck = (c, x, y, h) => `<path d="M${x - 13},${y} L${x - 15},${y + h} Q${x},${y + h + 7} ${x + 15},${y + h} L${x + 13},${y}Z" fill="${c.skin}" stroke="${c.ol}" stroke-width="1.2"/><path d="M${x - 13},${y + 6} Q${x},${y + 20} ${x + 13},${y + 6} L${x + 14},${y + 14} Q${x},${y + 27} ${x - 14},${y + 14}Z" fill="${c.shade}" opacity=".8"/>`;

  // ---- 髪（頭の座標系：顔の中心が原点） ----
  const HAIR = {
    y(c) {
      const o = c.hair[2];
      return {
        back: `<g class="sway"><path d="M-58,-10 C-72,40 -80,120 -72,200 C-68,250 -76,290 -88,320 C-66,308 -58,288 -55,262 C-51,294 -56,322 -66,342 C-42,322 -34,292 -33,262 L-30,110 L30,110 L33,262 C34,292 42,322 66,342 C56,322 51,294 55,262 C58,288 66,308 88,320 C76,290 68,250 72,200 C80,120 72,40 58,-10Z" fill="url(#hy)" stroke="${o}" stroke-width="1.2" stroke-linejoin="round"/>
${strands('M-62,60 C-70,140 -64,220 -72,300 M-50,90 C-54,170 -48,240 -54,300 M62,60 C70,140 64,220 72,300 M50,90 C54,170 48,240 54,300 M-42,120 C-44,190 -40,250 -42,300 M42,120 C44,190 40,250 42,300', c)}</g>`,
        side: `<g class="sway2">${lock(-57, -30, -55, 100, 17, -6, c.hair[0], o)}${lock(-62, -16, -68, 48, 12, -5, c.hair[1], o)}${lock(57, -30, 55, 100, 17, 6, c.hair[0], o)}${lock(62, -16, 68, 48, 12, 5, c.hair[1], o)}
<g fill="#e10620" stroke="#7a0010" stroke-width="1"><rect x="-62" y="58" width="13" height="7" rx="3"/><rect x="49" y="58" width="13" height="7" rx="3"/></g><g fill="#ffd24a"><circle cx="-55.500" cy="70" r="2.6"/><circle cx="55.500" cy="70" r="2.6"/></g></g>`,
        bangs: locks([[-44, -56, -57, 16, 26, -7, 1], [44, -56, 57, 16, 26, 7, 1], [-30, -64, -39, -13, 28, -5, 0], [30, -64, 39, -13, 28, 5, 0], [-13, -67, -19, -15, 28, -3, 1], [14, -67, 20, -15, 28, 3, 1], [0, -68, 1, -3, 24, 0, 0]], c)
          + strands('M-42,-48 Q-50,-20 -55,6 M-28,-56 Q-34,-36 -38,-20 M1,-58 Q1,-30 1,-10 M28,-56 Q34,-36 38,-20 M42,-48 Q50,-20 55,6', c, 0.3),
        top: `<path d="M-3,-84 C-10,-100 10,-104 16,-94 C8,-98 3,-93 5,-84Z" fill="${c.hair[0]}" stroke="${o}" stroke-width="1.1"/>`,
        acc: `<g class="jig" style="transform-origin:50px -56px"><path d="M50,-56 q-14,-13 -18,1 q4,11 18,-1Z M50,-56 q14,-13 18,1 q-4,11 -18,-1Z" fill="#e10620" stroke="#7a0010" stroke-width="1.1"/><path d="M48,-54 q-4,12 -8,18 M52,-54 q5,10 4,20" stroke="#e10620" stroke-width="2.2" fill="none"/><circle cx="50" cy="-55" r="3.4" fill="#a30018"/>
<circle cx="57" cy="-30" r="7.5" fill="url(#gold)" stroke="#8a5a00" stroke-width="1.1"/><path d="M51,-29 h12 M57,-29 v6" stroke="#6a4200" stroke-width="1.5"/><circle cx="54.500" cy="-33" r="1.8" fill="#fff" opacity=".9"/></g>`
      };
    },
    r(c) {
      const o = c.hair[2];
      return {
        back: `<g class="sway"><path d="M-60,-10 C-84,24 -62,66 -82,108 C-100,148 -72,186 -90,228 C-98,262 -80,286 -62,296 C-70,270 -58,250 -52,230 C-46,256 -52,280 -44,300 C-30,282 -32,256 -34,236 L-32,110 L32,110 L34,236 C32,256 30,282 44,300 C52,280 46,256 52,230 C58,250 70,270 62,296 C80,286 98,262 90,228 C72,186 100,148 82,108 C62,66 84,24 60,-10Z" fill="url(#hr)" stroke="${o}" stroke-width="1.2" stroke-linejoin="round"/>
${strands('M-66,30 C-80,70 -60,110 -76,150 C-88,186 -70,220 -78,262 M66,30 C80,70 60,110 76,150 C88,186 70,220 78,262 M-50,80 C-58,130 -46,170 -54,220 M50,80 C58,130 46,170 54,220', c)}</g>`,
        side: `<g class="sway2">${lock(-57, -28, -74, 78, 19, -12, c.hair[0], o)}${lock(-66, 56, -58, 128, 15, 12, c.hair[1], o)}${lock(57, -28, 74, 78, 19, 12, c.hair[0], o)}${lock(66, 56, 58, 128, 15, -12, c.hair[1], o)}</g>`,
        bangs: locks([[-44, -56, -58, 18, 24, -9, 1], [44, -58, 59, 20, 24, 9, 1], [-30, -64, -46, -12, 24, -7, 0], [30, -64, 47, -10, 28, 9, 0], [-14, -68, 6, -17, 30, 10, 1], [6, -68, 30, -15, 30, 10, 0]], c)
          + strands('M-6,-40 Q2,-30 5,-20 M12,-40 Q24,-30 28,-19 M-34,-38 Q-41,-26 -45,-15', c, 0.4),
        top: '',
        acc: `<g fill="none" stroke="url(#gold)" stroke-width="2.4"><circle cx="-55" cy="40" r="9"/><circle cx="56" cy="40" r="9"/></g><path d="M34,-52 c-5,-8 -15,-2 -8,6 l8,7 l8,-7 c7,-8 -3,-14 -8,-6Z" fill="#ff4f9a" stroke="#fff" stroke-width="1.2"/><path class="tw" d="M-40,-66 l2,6 l6,2 l-6,2 l-2,6 l-2,-6 l-6,-2 l6,-2Z" fill="#fff"/>`
      };
    },
    m(c) {
      const o = c.hair[2], red = '#e10620';
      return {
        back: `${lock(-40, 40, -52, 100, 14, -3, red, '#7a0010')}${lock(-24, 44, -30, 104, 14, -2, red, '#7a0010')}${lock(40, 40, 52, 100, 14, 3, red, '#7a0010')}${lock(24, 44, 30, 104, 14, 2, red, '#7a0010')}
<g class="sway"><path d="M-58,-8 C-68,30 -62,58 -72,80 C-58,78 -52,70 -48,58 C-47,72 -51,82 -56,92 C-40,84 -35,70 -34,54 L34,54 C35,70 40,84 56,92 C51,82 47,72 48,58 C52,70 58,78 72,80 C62,58 68,30 58,-8Z" fill="url(#hm)" stroke="${o}" stroke-width="1.2" stroke-linejoin="round"/></g>`,
        side: `<g class="sway2">${lock(-58, -24, -57, 62, 17, -5, c.hair[0], o)}${lock(-55, 14, -50, 70, 7, -2, red, '#7a0010')}${lock(58, -24, 59, 66, 17, 5, c.hair[0], o)}${lock(55, 14, 52, 74, 7, 2, red, '#7a0010')}</g>`,
        bangs: locks([[-44, -56, -58, 22, 26, -6, 1], [44, -56, 59, 24, 26, 7, 1], [-29, -64, -40, -8, 28, -4, 0], [30, -64, 42, -6, 28, 5, 0], [-12, -67, -16, -10, 28, -1, 1], [12, -67, 18, -12, 28, 3, 0], [0, -68, 2, 0, 22, 0, 1], [22, -66, 28, -4, 7, 2, 2, red]], c)
          + strands('M-42,-48 Q-51,-16 -56,12 M-28,-56 Q-35,-32 -39,-14 M1,-58 Q2,-30 2,-8 M30,-56 Q37,-30 41,-12', c, 0.6),
        top: '',
        acc: `<g stroke="#d6d8e2" stroke-width="1.6" fill="none"><path d="M62,36 v16"/><circle cx="62" cy="56" r="4"/></g>`
      };
    },
    s(c) {
      const o = c.hair[2];
      return {
        back: `<g class="sway"><path d="M-58,-10 C-66,90 -64,200 -76,286 C-56,300 -38,296 -31,276 L-30,110 L30,110 L31,276 C38,296 56,300 76,286 C64,200 66,90 58,-10Z" fill="url(#hs)" stroke="${o}" stroke-width="1.2" stroke-linejoin="round"/>
${strands('M-60,40 C-64,130 -62,210 -68,284 M-48,80 C-50,160 -48,230 -52,290 M-38,110 V288 M60,40 C64,130 62,210 68,284 M48,80 C50,160 48,230 52,290 M38,110 V288', c)}</g>`,
        side: `<g class="sway2"><path d="M-61,-30 C-65,0 -65,30 -63,54 L-47,56 C-50,26 -51,-4 -49,-34Z" fill="${c.hair[0]}" stroke="${o}" stroke-width="1.1"/><path d="M61,-30 C65,0 65,30 63,54 L47,56 C50,26 51,-4 49,-34Z" fill="${c.hair[0]}" stroke="${o}" stroke-width="1.1"/>
${lock(-58, 40, -56, 140, 14, -4, c.hair[1], o)}${lock(58, 40, 56, 140, 14, 4, c.hair[1], o)}${strands('M-56,-20 C-58,10 -58,30 -56,50 M56,-20 C58,10 58,30 56,50', c)}</g>`,
        bangs: `<path d="M-52,-52 C-54,-36 -53,-24 -50,-12 L-38,-16 L-35,-11 L-23,-16 L-20,-11 L-8,-16 L-4,-11 L7,-16 L10,-11 L22,-16 L25,-11 L37,-16 L40,-11 L50,-13 C53,-24 54,-36 52,-52 C30,-72 -30,-72 -52,-52Z" fill="${c.hair[0]}" stroke="${o}" stroke-width="1.1" stroke-linejoin="round"/>`
          + strands('M-38,-16 Q-40,-40 -35,-58 M-23,-16 Q-25,-42 -20,-62 M-8,-16 Q-9,-44 -7,-64 M7,-16 Q8,-44 7,-64 M22,-16 Q24,-42 20,-62 M37,-16 Q40,-40 35,-58', c, 0.5),
        top: `<path d="M2,-85 C-6,-102 8,-108 14,-98 C8,-100 5,-95 7,-85Z" fill="${c.hair[0]}" stroke="${o}" stroke-width="1.1"/>`,
        acc: `<g transform="translate(-50,-40) rotate(-14)"><path d="M0,0 l-10,-7 v14Z M0,0 l10,-7 v14Z" fill="#e10620" stroke="#7a0010" stroke-width="1"/><circle r="2.6" fill="#a30018"/></g>`
      };
    }
  };
  const GLASS = `<g><g fill="rgba(255,255,255,.1)" stroke="#e10620" stroke-width="2.4"><circle cx="-24" cy="11" r="21.500"/><circle cx="24" cy="11" r="21.500"/></g><path d="M-2.500,9 Q0,6 2.500,9 M-45.500,8 L-56,4 M45.500,8 L56,4" fill="none" stroke="#e10620" stroke-width="2.2" stroke-linecap="round"/>
<path d="M-38,0 l8,-8 M-35,6 l5,-5 M10,0 l8,-8" stroke="#fff" stroke-width="1.6" opacity=".7" stroke-linecap="round"/></g>`;

  function head(c, ex, x) {
    const k = c.k, h = HAIR[k](c), uid = 'e' + k + ex, by = -27 + (x.by || 0);
    const brow = side => `<path transform="translate(${side * 24},${by}) scale(${side},1) rotate(${-x.b})" d="M-12,2 C-5,-3.2 6,-3.600 13,-0.500 C6,-1 -5,-0.200 -12,2Z" fill="${c.brow}" stroke="${c.brow}" stroke-width="1" stroke-linejoin="round"/>`;
    const bl = x.bl ? `<g opacity="${Math.min(1, 0.6 * x.bl)}"><ellipse cx="-33" cy="28" rx="16" ry="10" fill="url(#blush)"/><ellipse cx="33" cy="28" rx="16" ry="10" fill="url(#blush)"/></g>${x.bl >= 1 ? '<g stroke="#ff6a84" stroke-width="1.3" opacity=".8" stroke-linecap="round"><path d="M-40,26 l-3,5 M-34,26 l-3,5 M-28,26 l-3,5 M28,26 l-3,5 M34,26 l-3,5 M40,26 l-3,5"/></g>' : ''}` : '';
    const tear = x.tear ? `<path d="M-37,24 q-3,6 0,8 q3,-2 0,-8Z M37,24 q-3,6 0,8 q3,-2 0,-8Z" fill="#cfeaff" stroke="#fff" stroke-width=".8" opacity=".9"/>` : '';
    return {
      back: h.back,
      front: `<path d="M-52,-8 C-52,-50 -30,-68 0,-68 C30,-68 52,-50 52,-8 C52,14 45,31 31,45 C19,56 8,61 0,61 C-8,61 -19,56 -31,45 C-45,31 -52,14 -52,-8Z" fill="url(#sk${k})" stroke="${c.ol}" stroke-width="1.3"/>
<path d="M-51,-30 H51 V-6 C30,2 -30,2 -51,-6Z" fill="${c.shade}" opacity=".55"/><path d="M-31,45 C-19,56 -8,61 0,61 C8,61 19,56 31,45 C20,52 8,56 0,56 C-8,56 -20,52 -31,45Z" fill="${c.shade}" opacity=".6"/>
${bl}<g class="${ex === 'shy' ? 'gaze' : ''}"><g transform="translate(-24,11) scale(1.16)"><g class="blink">${eye(c, x, -1, uid + 'l')}</g></g><g transform="translate(24,11) scale(1.16)"><g class="blink">${eye(c, x, 1, uid + 'r')}</g></g></g>${tear}
<path d="M0.500,30 q1.600,2.600 -0.600,4" fill="none" stroke="${c.ol}" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>${mouth(x.m, c)}
${h.side}${h.top}<clipPath id="hc${k}"><path d="M-64,36 C-71,-58 -36,-88 0,-88 C36,-88 71,-58 64,36Z"/></clipPath><g clip-path="url(#hc${k})">${h.bangs}</g><path d="${CAP}" fill="${c.hair[0]}"/><path d="M-58,4 C-65,-58 -36,-87 0,-87 C36,-87 65,-58 58,4" fill="none" stroke="${c.hair[2]}" stroke-width="1.2"/>${gloss(c)}<g opacity=".9">${brow(-1)}${brow(1)}</g>${k === 's' ? GLASS : ''}${h.acc}${mark(x.fx)}`
    };
  }

  // ---- 体・服・ポーズ（300x520） ----
  const BODY = {
    y(ex, c) {
      const K = '#18141c', KO = '#3a2c3a', R = '#e10620', up = ex === 'joy' || ex === 'surprise', cover = ex === 'shy', hips = ex === 'angry';
      const sleeveL = `<g class="sway3"><path d="M107,230 Q82,256 76,292 Q64,350 62,410 Q88,428 116,412 Q113,362 121,334 Q127,322 123,308 Q113,290 117,262 Q115,244 107,230Z" fill="url(#yk)" stroke="${KO}" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M62,410 Q88,428 116,412 Q90,402 62,410Z" fill="#b00018"/><g fill="none" stroke="url(#gold)" stroke-width="1.4" opacity=".75"><circle cx="86" cy="384" r="9"/><circle cx="86" cy="384" r="15"/><circle cx="104" cy="366" r="5"/></g>
${sh('M84,270 Q72,330 70,400 L80,404 Q80,330 94,280Z', 0.3)}<path d="M96,262 Q88,300 90,340 M110,300 Q102,350 104,400" fill="none" stroke="#000" stroke-width="1.2" opacity=".5"/></g>
<ellipse cx="121" cy="320" rx="6" ry="11" fill="#b00018" stroke="${KO}" stroke-width="1"/>${hand(118, 320, 98, 'fist', c, 0.95)}`;
      const sleeveR = `<g class="sway3"><path d="M194,228 Q220,252 223,290 Q232,350 228,406 Q202,424 176,406 Q181,360 180,324 Q170,302 172,284 Q186,264 185,244Z" fill="url(#yk)" stroke="${KO}" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M228,406 Q202,424 176,406 Q202,398 228,406Z" fill="#b00018"/><g fill="none" stroke="url(#gold)" stroke-width="1.4" opacity=".75"><circle cx="206" cy="380" r="9"/><circle cx="206" cy="380" r="15"/><circle cx="190" cy="362" r="5"/></g>
${sh('M214,268 Q226,330 222,398 L212,402 Q214,330 204,280Z', 0.3)}<path d="M200,262 Q208,300 206,340 M190,300 Q196,350 192,398" fill="none" stroke="#000" stroke-width="1.2" opacity=".5"/></g>
<ellipse cx="175" cy="288" rx="7" ry="10" fill="#b00018" stroke="${KO}" stroke-width="1" transform="rotate(30 175 288)"/>${hand(172, 286, -34, 'relax', c, 0.95, -1)}`;
      const sleeveUp = `<path d="M194,228 Q226,238 240,204 L262,212 Q272,274 248,330 Q226,320 206,296 Q196,262 186,246Z" fill="url(#yk)" stroke="${KO}" stroke-width="1.3" stroke-linejoin="round"/><path d="M262,212 Q272,274 248,330 Q258,270 250,216Z" fill="#b00018"/>
<path d="M214,250 Q232,270 240,310 M204,262 Q216,280 222,304" fill="none" stroke="#000" stroke-width="1.2" opacity=".5"/><ellipse cx="250" cy="208" rx="12" ry="6" fill="#b00018" stroke="${KO}" stroke-width="1" transform="rotate(20 250 208)"/>${hand(250, 204, 12, 'open', c, 1, -1)}`;
      const sleeveShy = `<path d="M194,230 Q224,258 221,294 Q226,340 216,384 Q192,396 172,376 Q176,300 168,236 L190,224Z" fill="url(#yk)" stroke="${KO}" stroke-width="1.3" stroke-linejoin="round"/><path d="M216,384 Q192,396 172,376 Q194,372 216,384Z" fill="#b00018"/>
<path d="M204,262 Q210,310 206,360 M188,250 Q192,310 188,366" fill="none" stroke="#000" stroke-width="1.2" opacity=".5"/><ellipse cx="179" cy="228" rx="12" ry="6" fill="#b00018" stroke="${KO}" stroke-width="1" transform="rotate(-24 179 228)"/>${hand(180, 226, -22, 'relax', c, 0.95, -1)}`;
      const furP = [[104, 238, 10], [110, 227, 11], [121, 219, 11], [133, 215, 9], [198, 238, 10], [192, 227, 11], [181, 219, 11], [169, 215, 9]];
      return {
        mid: `<g fill="url(#yr)" stroke="#5a0010" stroke-width="1.3"><path d="M114,316 Q70,286 60,322 Q62,356 114,336Z"/><path d="M190,316 Q234,286 244,322 Q242,356 190,336Z"/></g>
${neck(c, 150, 186, 28)}
<path d="M110,340 Q98,430 90,520 L216,520 Q206,430 194,340 Q150,352 110,340Z" fill="url(#yk)" stroke="${KO}" stroke-width="1.3"/>
<path d="M140,520 L152,462 L164,520Z" fill="#b00018"/><path d="M178,346 Q156,430 140,520" fill="none" stroke="#4a3848" stroke-width="1.6"/><path d="M178,346 Q160,430 152,462" fill="none" stroke="${R}" stroke-width="2.4"/>
${sh('M110,342 Q104,420 98,520 L112,520 Q116,430 124,348Z')}${sh('M194,342 Q200,420 208,520 L196,520 Q190,430 184,348Z')}
<g fill="none" stroke="url(#gold)" stroke-width="1.4" opacity=".7"><circle cx="118" cy="486" r="10"/><circle cx="118" cy="486" r="18"/><circle cx="118" cy="486" r="27"/><circle cx="192" cy="500" r="8"/><circle cx="192" cy="500" r="15"/></g>
<path d="M108,228 Q124,212 140,210 L160,210 Q176,212 192,227 Q197,262 191,302 L111,302 Q104,262 108,228Z" fill="${K}" stroke="${KO}" stroke-width="1.3"/>
<path d="M139,208 L150,246 L162,208Z" fill="${c.skin}"/><path d="M139,210 L150,248 L162,210" fill="none" stroke="#f6f0f2" stroke-width="6" stroke-linejoin="round"/>
<path d="M133,211 L151,264 L168,211" fill="none" stroke="${R}" stroke-width="5" stroke-linejoin="round"/>
<path d="M127,213 L156,286" stroke="#2c2432" stroke-width="10"/><path d="M173,212 L136,302" stroke="#2c2432" stroke-width="10"/><path d="M178,214 L141,302" stroke="url(#gold)" stroke-width="1.2" opacity=".8"/>
${sh('M111,250 Q108,280 112,302 L124,302 Q118,276 120,252Z')}${sh('M191,250 Q194,280 190,302 L178,302 Q184,276 182,252Z')}
<path d="M110,298 Q150,307 192,298 L195,344 Q150,354 109,344Z" fill="url(#yr)" stroke="#5a0010" stroke-width="1.3"/><path d="M110,300 Q150,309 192,300" fill="none" stroke="#ffe0e6" stroke-width="4.500"/>
<path d="M109,330 Q150,340 195,330 L195,338 Q150,348 109,338Z" fill="#7a0012" opacity=".6"/><path d="M109,321 Q150,331 195,321" fill="none" stroke="url(#gold)" stroke-width="3.2"/>
<g transform="translate(151,327)"><circle r="7" fill="url(#gold)" stroke="#8a5a00" stroke-width="1.1"/><path d="M-5,1 h10 M0,1 v5" stroke="#6a4200" stroke-width="1.4"/><circle cx="-2" cy="-3" r="1.600" fill="#fff"/></g>
${sleeveL}${hips ? mir(sleeveL, 151) : up || cover ? '' : sleeveR}${puff(furP, 'url(#fury)', '#c9b8c6')}`,
        front: up ? sleeveUp : cover ? sleeveShy : ''
      };
    },
    r(ex, c) {
      const O = '#5a2c10', peace = ex === 'joy' || ex === 'smile', cheek = ex === 'shy', gasp = ex === 'surprise', hips = ex === 'angry' || ex === 'sharp', nail = '#ff4f9a';
      const armL = limb('M120,224 Q98,250 90,286', 18, c.skin, c.ol) + limb('M88,268 Q72,326 108,350', 26, 'url(#leo)', O) + puff([[76, 262, 6], [86, 259, 6.500], [96, 261, 6], [104, 266, 5]], 'url(#furr)', '#d9b48c') + puff([[104, 346, 7], [110, 356, 7]], 'url(#furr)', '#d9b48c') + hand(112, 354, 96, 'fist', c, 1, 1, nail);
      const armRd = limb('M192,222 Q214,248 220,286', 18, c.skin, c.ol) + limb('M222,268 Q238,330 224,388', 26, 'url(#leo)', O) + puff([[206, 264, 5], [214, 259, 6], [224, 258, 6.500], [234, 262, 6]], 'url(#furr)', '#d9b48c') + puff([[220, 388, 7], [230, 390, 7]], 'url(#furr)', '#d9b48c') + hand(225, 396, 186, 'relax', c, 1, -1, nail);
      const armRu = (hx, hy, t, rot) => limb('M192,222 Q218,244 228,272', 18, c.skin, c.ol) + limb(`M228,262 Q258,312 ${hx + 2},${hy + 26}`, 25, 'url(#leo)', O) + puff([[214, 256, 5.500], [223, 252, 6.500], [233, 254, 6]], 'url(#furr)', '#d9b48c') + puff([[hx - 4, hy + 22, 7], [hx + 7, hy + 24, 7]], 'url(#furr)', '#d9b48c') + hand(hx, hy + 14, rot, t, c, 1, -1, nail);
      return {
        mid: `<path d="M100,246 Q82,330 88,424 Q102,434 116,426 Q108,340 118,262Z" fill="url(#leo)" stroke="${O}" stroke-width="1.3"/><path d="M206,242 Q226,330 220,422 Q206,434 194,426 Q200,340 194,258Z" fill="url(#leo)" stroke="${O}" stroke-width="1.3"/>
<path d="M98,448 Q96,490 102,520 L148,520 L149,456Z" fill="${c.skin}" stroke="${c.ol}" stroke-width="1.2"/><path d="M153,456 L158,520 L204,520 Q210,490 208,446Z" fill="${c.skin}" stroke="${c.ol}" stroke-width="1.2"/><path d="M149,460 L148,520 L138,520 Q144,490 140,462Z" fill="${c.shade}" opacity=".6"/>
${neck(c, 155, 162, 34)}
<path d="M112,214 Q132,199 147,197 L165,197 Q184,199 200,211 Q205,250 197,300 Q190,330 196,356 L108,358 Q118,330 114,300 Q107,250 112,214Z" fill="${c.skin}" stroke="${c.ol}" stroke-width="1.2"/>
<path d="M126,214 Q138,218 148,214 M164,214 Q174,218 186,213" fill="none" stroke="${c.ol}" stroke-width="1.2" opacity=".7" stroke-linecap="round"/>
<path d="M151,326 q1.500,5 0,9" fill="none" stroke="${c.ol}" stroke-width="1.500" stroke-linecap="round"/><path d="M132,306 Q138,330 132,352 M178,306 Q172,330 178,350" fill="none" stroke="${c.shade}" stroke-width="2" opacity=".8"/>
<path d="M111,246 Q131,232 154,246 Q178,232 200,243 Q205,276 196,302 Q154,314 115,302 Q106,276 111,246Z" fill="#141016" stroke="#3a2c3a" stroke-width="1.3"/>
<path d="M118,262 Q132,246 148,262 M160,262 Q176,246 192,260" fill="none" stroke="#5a4c5c" stroke-width="2.200" stroke-linecap="round"/>${sh('M115,286 Q154,300 196,286 L196,302 Q154,314 115,302Z', 0.5)}
<path d="M111,246 Q131,232 154,246 Q178,232 200,243" fill="none" stroke="url(#gold)" stroke-width="2.600" stroke-dasharray="1.500 4" stroke-linecap="round"/>
<path d="M138,202 Q155,236 172,201" fill="none" stroke="url(#gold)" stroke-width="1.600"/><path class="tw" d="M155,222 l3,6 l-3,6 l-3,-6Z" fill="#fff"/>
<path d="M106,352 Q150,364 196,350 Q212,400 216,452 Q150,470 84,452 Q94,400 106,352Z" fill="url(#rsk)" stroke="#5a0010" stroke-width="1.3"/>
<path d="M118,380 Q112,420 106,448 M184,378 Q194,420 198,448" fill="none" stroke="#ff8a9a" stroke-width="2.400" opacity=".6" stroke-linecap="round"/>${sh('M84,452 Q150,470 216,452 L214,438 Q150,456 88,438Z', 0.35)}
<path d="M105,354 Q150,366 197,352 L199,366 Q150,380 102,368Z" fill="#141016" stroke="#000" stroke-width="1"/><rect x="141" y="358" width="18" height="15" rx="2" fill="none" stroke="url(#gold)" stroke-width="3"/>
<path d="M112,370 Q130,404 158,374 M166,374 Q184,396 198,368" fill="none" stroke="url(#gold)" stroke-width="2.400" stroke-dasharray="4 2.500"/>
${armL}${hips ? mir(armL, 155) : peace || cheek || gasp ? '' : armRd}`,
        front: peace ? armRu(252, 196, 'peace', 10) : cheek ? armRu(206, 176, 'relax', -20) : gasp ? armRu(190, 164, 'open', -28) : ''
      };
    },
    m(ex, c) {
      const J = '#16171c', JO = '#454856', cross = ex === 'angry' || ex === 'sharp', yo = ex === 'joy' || ex === 'smile', gasp = ex === 'surprise', neckT = ex === 'shy';
      const hl = d => `<path d="${d}" fill="none" stroke="#8a8fa6" stroke-width="1.600" opacity=".5" stroke-linecap="round"/>`;
      const armL = limb('M103,246 Q72,322 106,394', 30, J, JO) + hl('M92,268 Q76,320 92,366') + `<path d="M92,384 l26,10" stroke="${JO}" stroke-width="5" stroke-linecap="round"/>`;
      const armR = limb('M205,260 Q234,332 198,398', 30, J, JO) + hl('M216,282 Q230,330 216,372') + `<path d="M212,388 l-26,10" stroke="${JO}" stroke-width="5" stroke-linecap="round"/>`;
      const armUp = (hx, hy, t, rot) => limb(`M205,260 Q250,350 ${hx},${hy + 24}`, 28, J, JO) + hl(`M222,290 Q246,330 ${hx + 6},${hy + 40}`) + `<path d="M${hx - 12},${hy + 22} h24" stroke="${JO}" stroke-width="6" stroke-linecap="round"/>` + hand(hx, hy + 16, rot, t, c, 1, -1, '#16171c');
      return {
        mid: `${neck(c, 148, 192, 30)}<path d="M137,207 Q148,213 159,207 L159,214 Q148,220 137,214Z" fill="#101116"/><circle cx="148" cy="216" r="3.400" fill="none" stroke="#d6d8e2" stroke-width="1.600"/>
<path d="M92,416 Q86,470 84,520 L214,520 Q214,470 210,416Z" fill="#23252c" stroke="#3b3d49" stroke-width="1.3"/><path d="M150,430 V520" stroke="#111" stroke-width="1.600"/>
<g fill="#2c2f38" stroke="#3b3d49" stroke-width="1.2"><path d="M92,452 h34 v44 h-36Z"/><path d="M178,456 h32 v44 h-32Z"/></g><path d="M92,462 h34 M178,466 h32" stroke="#3b3d49" stroke-width="1.2"/>
<path d="M186,420 Q196,470 190,520" fill="none" stroke="#e10620" stroke-width="5"/><rect x="183" y="446" width="12" height="8" fill="#d6d8e2"/><path d="M104,424 Q124,470 160,430" fill="none" stroke="#d6d8e2" stroke-width="2.400" stroke-dasharray="5 3"/>
<path d="M112,238 Q148,222 192,244 L196,420 L104,420Z" fill="url(#zeb)" stroke="#2a2a30" stroke-width="1.2"/><path d="M127,226 Q148,256 174,232 Q150,220 127,226Z" fill="${c.skin}" stroke="${c.ol}" stroke-width="1.1"/><path d="M134,234 q8,4 14,2 M156,238 q8,0 14,-5" fill="none" stroke="${c.ol}" stroke-width="1" opacity=".6"/>
${sh('M112,300 Q150,330 196,300 L196,420 L104,420Z', 0.25)}
<path d="M92,404 Q150,420 210,404 L212,424 Q150,440 90,424Z" fill="#101116" stroke="#000" stroke-width="1"/><g fill="#d6d8e2"><circle cx="110" cy="418" r="2.400"/><circle cx="126" cy="422" r="2.400"/><circle cx="174" cy="422" r="2.400"/><circle cx="192" cy="418" r="2.400"/></g><rect x="141" y="412" width="18" height="15" fill="none" stroke="#d6d8e2" stroke-width="3"/>
<path d="M101,240 Q118,222 137,222 L130,300 Q124,360 128,428 L82,430 Q80,330 101,240Z" fill="${J}" stroke="${JO}" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M172,232 Q190,238 207,258 Q222,340 216,432 L170,428 Q176,360 170,300Z" fill="${J}" stroke="${JO}" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M137,222 L116,270 L132,296 L141,242Z" fill="#23252c" stroke="${JO}" stroke-width="1.2" stroke-linejoin="round"/><path d="M172,232 L190,284 L172,306 L165,250Z" fill="#23252c" stroke="${JO}" stroke-width="1.2" stroke-linejoin="round"/>
<g fill="#d6d8e2"><circle cx="123" cy="268" r="2"/><circle cx="128" cy="280" r="2"/><circle cx="184" cy="284" r="2"/><circle cx="178" cy="294" r="2"/></g>
<path d="M130,304 V426 M171,310 V426" stroke="#d6d8e2" stroke-width="1.800" stroke-dasharray="2 2.500"/>${hl('M90,290 Q86,350 88,420')}${hl('M210,300 Q214,360 210,424')}
<path d="M98,246 l22,-12 l6,8 l-22,12Z" fill="#23252c" stroke="${JO}" stroke-width="1.1"/><circle cx="113" cy="244" r="2" fill="#d6d8e2"/>
${cross ? limb('M103,246 Q64,330 172,338', 30, J, JO) + limb('M205,260 Q240,350 128,362', 30, J, JO) + hl('M96,290 Q92,326 130,334') + hand(176, 336, 84, 'fist', c, 0.9, 1) + hand(122, 364, -96, 'fist', c, 0.9, -1) : armL + (yo || gasp || neckT ? '' : armR)}`,
        front: yo ? armUp(238, 238, 'peace', 6) : gasp ? armUp(236, 226, 'open', 10) : neckT ? armUp(196, 200, 'relax', -30) : ''
      };
    },
    s(ex, c) {
      const C = 'url(#sc)', CO = '#b99ea4', P = '#2a1838', fists = ex === 'joy' || ex === 'surprise', push = ex === 'sharp', cheeks = ex === 'shy';
      const paw = (x, y, rot, tips) => `<g transform="translate(${x},${y}) rotate(${rot})">${tips ? `<path d="M-5,-13 v-6 M0,-14 v-7 M5,-13 v-6" stroke="${c.ol}" stroke-width="5.800" stroke-linecap="round"/><path d="M-5,-13 v-6 M0,-14 v-7 M5,-13 v-6" stroke="${c.skin}" stroke-width="4" stroke-linecap="round"/>` : ''}<path d="M-13,6 Q-16,-12 0,-15 Q16,-12 13,6Z" fill="${C}" stroke="${CO}" stroke-width="1.3"/><path d="M-11,-7 Q0,-11 11,-7 M-12,-2 Q0,-6 12,-2" fill="none" stroke="${CO}" stroke-width="1"/></g>`;
      const rib = d => `<path d="${d}" fill="none" stroke="${CO}" stroke-width="1" opacity=".7"/>`;
      const armsRest = limb('M103,246 Q76,326 134,322', 28, C, CO) + limb('M197,246 Q224,326 166,322', 28, C, CO) + rib('M92,280 Q88,310 104,322 M208,280 Q212,310 196,322') + paw(140, 318, 60, 1) + paw(160, 318, -60, 1);
      const armUpL = limb('M103,246 Q70,330 112,238', 27, C, CO), armUpR = limb('M197,246 Q230,330 188,238', 27, C, CO);
      return {
        mid: `${neck(c, 150, 186, 30)}
<path d="M96,394 Q150,410 204,394 L222,520 L78,520Z" fill="${P}" stroke="#120a1c" stroke-width="1.3"/><g stroke="#120a1c" stroke-width="1.2"><path d="M112,402 L102,520 M130,405 L124,520 M150,407 V520 M170,405 L176,520 M188,402 L198,520"/></g>
<g fill="#3d2752"><path d="M112,402 L102,520 L114,520 L120,404Z"/><path d="M150,407 V520 H162 L158,407Z"/><path d="M188,402 L198,520 L210,520 L196,400Z"/></g><path d="M80,506 L220,506" stroke="#e10620" stroke-width="2.400" opacity=".9"/>
<path d="M134,212 L150,262 L166,212Z" fill="#fbf7f8" stroke="#cdbfc6" stroke-width="1"/><path d="M134,210 L128,232 L147,228Z M166,210 L172,232 L153,228Z" fill="#fff" stroke="#cdbfc6" stroke-width="1.1" stroke-linejoin="round"/>
<g transform="translate(150,234)"><path d="M0,0 l-14,-8 v16Z M0,0 l14,-8 v16Z" fill="#e10620" stroke="#7a0010" stroke-width="1"/><path d="M-3,3 l-5,18 M3,3 l5,18" stroke="#e10620" stroke-width="3.400" stroke-linecap="round"/><circle r="3.400" fill="#a30018"/></g>
<path d="M101,240 Q122,218 136,214 L150,268 L164,214 Q178,218 199,240 Q210,320 206,402 Q150,416 94,402 Q90,320 101,240Z" fill="${C}" stroke="${CO}" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M136,214 L150,268 L164,214" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="M136,214 L150,268 L164,214" fill="none" stroke="${CO}" stroke-width="1" stroke-linejoin="round" transform="translate(0,5)"/>
<path d="M150,270 V408" stroke="${CO}" stroke-width="1.500"/><g fill="#e10620" stroke="#7a0010" stroke-width=".8"><circle cx="155" cy="296" r="3"/><circle cx="155" cy="330" r="3"/><circle cx="155" cy="364" r="3"/></g>
${rib('M112,250 Q106,320 108,398 M124,236 Q120,320 122,402 M176,236 Q180,320 178,402 M188,250 Q194,320 192,398')}${sh('M94,402 Q150,416 206,402 L206,386 Q150,400 94,386Z', 0.14)}
<path d="M94,390 Q150,404 206,390 L206,402 Q150,416 94,402Z" fill="#fff" opacity=".5"/><g fill="#efe3e4" stroke="${CO}" stroke-width="1"><rect x="106" y="352" width="26" height="24" rx="3"/><rect x="170" y="352" width="26" height="24" rx="3"/></g>
${fists || cheeks ? '' : push ? limb('M103,246 Q80,330 150,338', 28, C, CO) + paw(156, 336, 70, 1) : armsRest}`,
        front: fists ? armUpL + armUpR + paw(112, 232, 8, 0) + paw(188, 232, -8, 0) : cheeks ? armUpL + armUpR + paw(110, 200, 14, 1) + paw(190, 200, -14, 1)
          : push ? limb('M197,246 Q244,320 220,190', 26, C, CO) + paw(220, 184, -14, 0) + hand(217, 174, -28, 'point', c, 0.85, -1) : ''
      };
    }
  };
  const DEFS = {
    y: `<linearGradient id="hy" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="340"><stop offset="0" stop-color="#ffffff"/><stop offset=".42" stop-color="#ebe5f1"/><stop offset=".7" stop-color="#f7a6ae"/><stop offset="1" stop-color="#e10620"/></linearGradient>
<linearGradient id="hy2" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="340"><stop offset="0" stop-color="#ebe6f0"/><stop offset=".3" stop-color="#d8d0e2"/><stop offset=".7" stop-color="#ee8e98"/><stop offset="1" stop-color="#c80018"/></linearGradient>
<linearGradient id="yk" gradientUnits="userSpaceOnUse" x1="0" y1="250" x2="0" y2="520"><stop offset="0" stop-color="#1b161f"/><stop offset=".5" stop-color="#1b121a"/><stop offset=".85" stop-color="#5c0614"/><stop offset="1" stop-color="#a00018"/></linearGradient>
<linearGradient id="yr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff2a44"/><stop offset="1" stop-color="#b00018"/></linearGradient>
<radialGradient id="fury" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e2d6de"/></radialGradient>`,
    r: `<linearGradient id="hr" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="300"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#f8c850"/><stop offset=".8" stop-color="#ffa07a"/><stop offset="1" stop-color="#ff4f9a"/></linearGradient>
<linearGradient id="hr2" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="300"><stop offset="0" stop-color="#f6d878"/><stop offset=".5" stop-color="#eaa830"/><stop offset="1" stop-color="#f04088"/></linearGradient>
<pattern id="leo" width="30" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(12)"><rect width="30" height="28" fill="#e9a85a"/><g fill="#c47a2a"><ellipse cx="8" cy="8" rx="4" ry="3"/><ellipse cx="23" cy="20" rx="4" ry="3.200"/><ellipse cx="20" cy="5" rx="2.600" ry="2"/><ellipse cx="6" cy="22" rx="2.600" ry="2"/></g>
<g fill="none" stroke="#2a120a" stroke-width="2.400" stroke-linecap="round"><path d="M3.500,7 q1,-5 6,-4.500 M12.500,8 q0,5 -5,4.500"/><path d="M18.500,19 q1,-5 6,-4.500 M27.500,21 q-1,4.500 -6,3.500"/><path d="M18,4 q2,-2.500 4.500,-1"/><path d="M4,21 q2,-2.500 4.500,-1 M5,25 q2,1 4,-0.500"/></g></pattern>
<radialGradient id="furr" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#fff6ea"/><stop offset="1" stop-color="#f0d2b0"/></radialGradient>
<linearGradient id="rsk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff2a44"/><stop offset=".5" stop-color="#d00a22"/><stop offset="1" stop-color="#8a0012"/></linearGradient>`,
    m: `<linearGradient id="hm" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="100"><stop offset="0" stop-color="#3a3d50"/><stop offset=".5" stop-color="#20212b"/><stop offset="1" stop-color="#14151c"/></linearGradient>
<linearGradient id="hm2" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="100"><stop offset="0" stop-color="#2a2c3a"/><stop offset="1" stop-color="#0e0f15"/></linearGradient>
<pattern id="zeb" width="30" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)"><rect width="30" height="44" fill="#f4f0f0"/><path d="M0,4 Q8,12 15,5 T30,3 V10 Q22,6 15,13 T0,12Z M0,26 Q8,34 15,27 T30,25 V32 Q22,28 15,35 T0,34Z" fill="#101016"/></pattern>`,
    s: `<linearGradient id="hs" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="290"><stop offset="0" stop-color="#55418a"/><stop offset=".4" stop-color="#3a2b62"/><stop offset="1" stop-color="#241840"/></linearGradient>
<linearGradient id="hs2" gradientUnits="userSpaceOnUse" x1="0" y1="-80" x2="0" y2="290"><stop offset="0" stop-color="#3d2e66"/><stop offset="1" stop-color="#1a1132"/></linearGradient>
<linearGradient id="sc" gradientUnits="userSpaceOnUse" x1="100" y1="0" x2="210" y2="0"><stop offset="0" stop-color="#e9dadb"/><stop offset=".45" stop-color="#fbf3f0"/><stop offset="1" stop-color="#e4d2d6"/></linearGradient>`
  };
  const TILT = { shy: 5, angry: -3, sad: -5, joy: 3, sharp: -2, smile: 2 };
  function char(k, ex, crop) {
    const c = CH[k], x = EX[ex] || EX.normal, b = BODY[k](ex, c), h = head(c, ex, x), [hx, hy, hs, hr] = c.head;
    const ht = `translate(${hx},${hy + (ex === 'sad' ? 3 : ex === 'surprise' || ex === 'joy' ? -3 : 0)}) rotate(${hr + (TILT[ex] || 0)} 0 50) scale(${hs})`;
    const hb = `translate(${hx},${hy}) rotate(${hr * 0.3}) scale(${hs})`;
    return `<svg class="ch ch-${k}" viewBox="${crop ? `${r1(hx - 80 * hs)} ${r1(hy + 24 - 104 * hs)} ${r1(160 * hs)} ${r1(176 * hs)}` : '0 0 300 520'}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMax ${crop ? 'slice' : 'meet'}">
<defs><linearGradient id="ir${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.eye[0]}"/><stop offset=".55" stop-color="${c.eye[1]}"/><stop offset="1" stop-color="${c.eye[2]}"/></linearGradient>
<radialGradient id="sk${k}" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="${c.skin}"/><stop offset=".7" stop-color="${c.skin}"/><stop offset="1" stop-color="${c.shade}"/></radialGradient>
<radialGradient id="blush"><stop offset="0" stop-color="#ff5a78" stop-opacity=".85"/><stop offset=".6" stop-color="#ff7a90" stop-opacity=".35"/><stop offset="1" stop-color="#ff8a9a" stop-opacity="0"/></radialGradient>
<linearGradient id="lsh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a0a20" stop-opacity=".5"/><stop offset="1" stop-color="#2a0a20" stop-opacity="0"/></linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0a8"/><stop offset=".5" stop-color="#ffd24a"/><stop offset="1" stop-color="#c8860a"/></linearGradient>${DEFS[k]}</defs>
<g class="body"><g transform="translate(0,24)"><g transform="${hb}">${h.back}</g>${b.mid}<g class="headg"><g transform="${ht}">${h.front}</g></g>${b.front}</g></g></svg>`;
  }

  // ---------------- 敵「ずれ者」 ----------------
  const EN = {
    lamp: `<path d="M140,290 L146,120 H154 L160,290Z"/><path d="M110,120 Q150,60 190,120Z"/><circle cx="150" cy="130" r="26"/>`,
    echo: `<rect x="60" y="70" width="180" height="90" rx="8"/><path d="M110,160 L96,290 H204 L190,160Z"/><path d="M90,100 H210 M90,125 H180"/>`,
    steam: `<path d="M150,290 Q70,260 96,200 Q60,150 110,120 Q96,60 150,40 Q204,60 190,120 Q240,150 204,200 Q230,260 150,290Z"/>`,
    manne: `<ellipse cx="150" cy="66" rx="26" ry="32" transform="rotate(14 150 66)"/><path d="M108,110 Q150,96 192,110 L204,210 Q150,230 96,210Z"/><path d="M146,220 L140,292 H160 L154,220Z"/><path d="M96,120 L60,200 M204,120 L244,90"/>`,
    disc: `<circle cx="150" cy="150" r="110"/><circle cx="150" cy="150" r="74"/><circle cx="150" cy="150" r="34"/><path d="M150,150 L236,72"/>`,
    crowd: `<path d="M20,290 Q30,210 60,214 L52,150 L74,150 L80,214 Q110,200 120,230 L116,120 L140,120 L144,226 Q170,196 186,228 L190,140 L212,140 L212,220 Q250,206 262,240 L266,170 L284,172 L280,290Z"/>`,
    shade: `<path d="M150,52 Q200,52 200,104 Q200,150 150,156 Q100,150 100,104 Q100,52 150,52Z"/><path d="M104,96 Q76,170 90,250 Q106,190 112,140Z"/><path d="M196,96 Q224,170 210,250 Q194,190 188,140Z"/><path d="M112,160 Q150,150 188,160 L214,292 H86Z"/><circle cx="206" cy="70" r="11"/>`,
    void: `<circle cx="150" cy="150" r="96"/>`
  };
  const EFACE = {
    lamp: `<circle cx="150" cy="130" r="9" fill="#ff1230"/>`,
    echo: `<circle cx="120" cy="108" r="8" fill="#ff1230"/><circle cx="180" cy="108" r="8" fill="#ff1230"/><path d="M110,136 Q150,150 190,136" stroke="#ff1230" stroke-width="5" fill="none"/>`,
    steam: `<ellipse cx="128" cy="140" rx="9" ry="14" fill="#ff1230"/><ellipse cx="172" cy="140" rx="9" ry="14" fill="#ff1230"/><ellipse cx="150" cy="190" rx="12" ry="16" fill="#ff1230" opacity=".7"/>`,
    manne: `<path d="M130,150 L170,170 M170,150 L130,170" stroke="#ff1230" stroke-width="6"/>`,
    disc: `<g class="spin"><path d="M150,40 A110,110 0 0 1 260,150" stroke="#ff1230" stroke-width="4" fill="none"/><path d="M150,96 A54,54 0 0 0 96,150" stroke="#ff1230" stroke-width="3" fill="none"/></g><circle cx="150" cy="150" r="10" fill="#ff1230"/>`,
    crowd: `<g fill="#ff1230"><circle cx="64" cy="250" r="6"/><circle cx="128" cy="256" r="6"/><circle cx="200" cy="252" r="6"/><circle cx="262" cy="262" r="5"/><circle cx="96" cy="264" r="5"/><circle cx="232" cy="266" r="5"/></g>`,
    shade: `<ellipse cx="132" cy="108" rx="8" ry="12" fill="#ff1230"/><ellipse cx="168" cy="108" rx="8" ry="12" fill="#ff1230"/><path d="M132,122 v26 M168,122 v34" stroke="#ff1230" stroke-width="3" opacity=".7"/><circle cx="206" cy="70" r="5" fill="#ffd24a"/>`,
    void: `<g class="spin"><circle cx="150" cy="150" r="112" fill="none" stroke="#ff1230" stroke-width="5" stroke-dasharray="40 18"/><circle cx="150" cy="150" r="128" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 14"/></g><ellipse cx="150" cy="150" rx="34" ry="10" fill="#ff1230"/><circle cx="150" cy="150" r="7" fill="#000"/>`
  };
  function enemy(kind) {
    const b = EN[kind] || EN.lamp;
    return `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg"><g class="gh1" fill="none" stroke="#ff1230" stroke-width="3" opacity=".8">${b}</g><g class="gh2" fill="none" stroke="#7ad8ff" stroke-width="2" opacity=".55">${b}</g>
<g fill="#08040a" stroke="#ff1230" stroke-width="3.5" stroke-linejoin="round">${b}</g>${EFACE[kind] || ''}</svg>`;
  }

  // ---------------- 背景 ----------------
  const SKY = { day: ['#efe2dc', '#cfa8a4', '#2a1a1e'], eve: ['#ff6a3a', '#5a0a18', '#120608'], night: ['#1c060a', '#050203', '#000'], dawn: ['#ffb890', '#d4213a', '#1a060a'] };
  const R = '#ff1230';
  const houses = c => `<g fill="${c}"><path d="M0,450 V300 L50,262 L100,300 V280 H170 V450Z M190,450 V250 H280 V310 L330,270 L380,310 V450Z M420,450 V290 H520 V230 H600 V450Z M620,450 V300 L680,256 L740,300 V270 H800 V450Z"/><path d="M150,450 V120 H158 V450Z M560,450 V100 H568 V450Z"/></g><path d="M0,150 Q80,170 154,128 Q360,190 564,108 Q700,170 800,140" fill="none" stroke="${c}" stroke-width="2"/><path d="M0,170 Q80,190 154,148 Q360,210 564,128 Q700,190 800,160" fill="none" stroke="${c}" stroke-width="2"/>`;
  const BG = {
    street: (s, t) => `${houses(s[2])}<rect x="230" y="340" width="40" height="80" fill="${R}"/><rect x="236" y="348" width="28" height="34" fill="#fff" opacity="${t === 'day' ? 0.5 : 0.9}"/><g fill="${t === 'day' ? s[2] : '#ffd24a'}" opacity=".9"><rect x="40" y="330" width="22" height="22"/><rect x="450" y="320" width="22" height="22"/><rect x="690" y="330" width="22" height="22"/><rect x="540" y="260" width="18" height="18"/></g><rect y="420" width="800" height="30" fill="#000"/>`,
    shrine: (s, t) => `<circle cx="640" cy="90" r="46" fill="${t === 'day' ? '#fff' : R}" opacity="${t === 'day' ? 0.6 : 0.9}"/><path d="M0,450 V250 Q60,150 120,240 Q160,170 220,260 V450Z M580,450 V260 Q660,160 720,250 Q760,200 800,260 V450Z" fill="${s[2]}"/>
<g fill="${R}"><rect x="250" y="150" width="24" height="300"/><rect x="526" y="150" width="24" height="300"/><path d="M210,120 Q400,90 590,120 L596,150 Q400,124 204,150Z"/><rect x="236" y="186" width="328" height="18"/><rect x="390" y="150" width="20" height="40"/></g>
<path d="M300,450 L340,330 H460 L500,450Z" fill="#1a1014"/><g stroke="#000" stroke-width="3"><path d="M312,420 H488 M322,390 H478 M332,360 H468"/></g>
<g><path d="M690,170 V230" stroke="${R}" stroke-width="5"/><path d="M660,230 Q660,200 690,196 Q720,200 720,230 L728,300 H652Z" fill="#2a2016" stroke="#6a5a30" stroke-width="3"/><path d="M690,300 V350" stroke="${R}" stroke-width="6"/></g>`,
    ramen: () => `<rect width="800" height="450" fill="#12080a"/><rect y="300" width="800" height="150" fill="#1e0c0e"/><rect y="286" width="800" height="18" fill="#4a1a12"/>
<g fill="${R}"><path d="M60,0 H740 V110 H650 V130 H560 V110 H470 V130 H380 V110 H290 V130 H200 V110 H110 V130 H60Z"/></g><text x="400" y="82" font-size="64" font-weight="900" text-anchor="middle" fill="#000" font-family="serif">深 夜 軒</text>
<g><rect x="690" y="150" width="60" height="90" rx="26" fill="${R}"/><rect x="700" y="160" width="40" height="70" rx="18" fill="#ffb347" opacity=".8"/></g>
<g fill="none" stroke="#fff" stroke-width="4" opacity=".25"><path d="M300,280 Q280,230 310,190 Q330,160 310,130"/><path d="M360,280 Q380,230 350,200 Q330,170 356,140"/></g><ellipse cx="330" cy="290" rx="70" ry="14" fill="#000"/><path d="M260,290 Q330,350 400,290Z" fill="#2a1014" stroke="${R}" stroke-width="3"/>
<g fill="#000"><rect x="80" y="304" width="14" height="146"/><rect x="560" y="304" width="14" height="146"/></g>`,
    furugi: () => `<rect width="800" height="450" fill="#14080c"/><rect y="380" width="800" height="70" fill="#000"/>
<path d="M40,120 H380 M430,150 H770" stroke="#d0d0d8" stroke-width="6"/>
${[['#ff4f9a', 60], [R, 110], ['#111', 160], ['#f4f0f0', 210], ['#ffb347', 260], [R, 310]].map(([c, x], i) => `<path d="M${x + 20},120 L${x},150 V${330 + (i % 2) * 30} H${x + 44} V150Z" fill="${c}" stroke="#000" stroke-width="3"/>`).join('')}
${[['#111', 450], [R, 500], ['#ff4f9a', 550], ['#2c2c36', 600], [R, 650], ['#f4f0f0', 700]].map(([c, x], i) => `<path d="M${x + 20},150 L${x},180 V${350 + (i % 2) * 20} H${x + 44} V180Z" fill="${c}" stroke="#000" stroke-width="3"/>`).join('')}
<g transform="translate(400,60) rotate(-4)"><rect x="-150" y="-36" width="300" height="72" fill="none" stroke="${R}" stroke-width="5"/><text y="22" font-size="60" font-weight="900" font-style="italic" text-anchor="middle" fill="${R}">RED TAG</text></g>
<rect y="372" width="800" height="14" fill="#ffb347"/><g fill="#2a0a14">${Array.from({ length: 20 }, (_, i) => `<circle cx="${i * 42 + 10}" cy="379" r="5"/>`).join('')}</g>`,
    record: () => `<rect width="800" height="450" fill="#0e0a0c"/>
${[0, 1, 2].map(r => `<rect x="30" y="${90 + r * 100}" width="740" height="8" fill="#3a2a22"/>` + Array.from({ length: 46 }, (_, i) => `<rect x="${36 + i * 16}" y="${20 + r * 100 + (i * 7 % 5)}" width="${10 + (i % 3)}" height="${70 - (i * 7 % 5)}" fill="${['#1a1a22', R, '#f4f0f0', '#2c2c36', '#7a0014', '#111'][(i * 5 + r) % 6]}"/>`).join('')).join('')}
<rect y="330" width="800" height="120" fill="#000"/><g><circle cx="150" cy="390" r="52" fill="#111" stroke="${R}" stroke-width="3"/><circle cx="150" cy="390" r="18" fill="${R}"/><circle cx="150" cy="390" r="36" fill="none" stroke="#333" stroke-width="2"/></g>
<text x="560" y="410" font-size="58" font-weight="900" text-anchor="middle" fill="${R}" font-style="italic">針と溝</text>`,
    live: () => `<rect width="800" height="450" fill="#060204"/>
<g stroke="${R}" stroke-width="4" opacity=".85"><path d="M400,0 L40,450 M400,0 L200,450 M400,0 L360,450 M400,0 L520,450 M400,0 L680,450 M400,0 L790,380"/></g>
<g stroke="#fff" stroke-width="1.5" opacity=".5"><path d="M120,0 L500,450 M700,0 L300,450"/></g><circle cx="400" cy="10" r="60" fill="${R}" opacity=".5"/>
<g fill="#000" stroke="#2a1014" stroke-width="3"><rect x="20" y="180" width="90" height="270"/><rect x="690" y="180" width="90" height="270"/></g><g fill="#1a0a0d" stroke="${R}" stroke-width="2"><circle cx="65" cy="240" r="30"/><circle cx="65" cy="340" r="34"/><circle cx="735" cy="240" r="30"/><circle cx="735" cy="340" r="34"/></g>
<text x="400" y="150" font-size="70" font-weight="900" font-style="italic" text-anchor="middle" fill="#fff" opacity=".9" letter-spacing="8">AKATSUKI</text>
<path d="M0,450 V400 Q30,360 60,400 Q90,350 130,400 L140,340 L150,400 Q190,360 230,404 Q260,366 300,400 L312,330 L322,400 Q360,370 400,404 Q440,360 480,400 Q520,370 560,404 L570,346 L580,400 Q620,360 660,400 Q700,366 740,404 Q770,380 800,400 V450Z" fill="#000"/>`,
    station: (s, t) => `<path d="M0,450 V230 H120 V180 H420 V140 H700 V230 H800 V450Z" fill="${s[2]}"/><rect x="140" y="200" width="260" height="50" fill="#000" stroke="${R}" stroke-width="3"/><text x="270" y="238" font-size="36" font-weight="900" text-anchor="middle" fill="${R}">戸 塚 駅 前</text>
<g fill="${t === 'day' ? '#8a6a6a' : '#ffd24a'}" opacity=".85"><rect x="450" y="170" width="40" height="30"/><rect x="510" y="170" width="40" height="30"/><rect x="570" y="170" width="40" height="30"/><rect x="630" y="170" width="40" height="30"/></g>
<rect x="60" y="270" width="10" height="180" fill="#000"/><circle cx="65" cy="262" r="14" fill="${R}"/><rect y="400" width="800" height="50" fill="#0a0406"/><ellipse cx="65" cy="424" rx="60" ry="8" fill="${R}" opacity=".5"/><ellipse cx="560" cy="430" rx="120" ry="8" fill="#ffd24a" opacity=".2"/>
<g stroke="#fff" stroke-width="1.5" opacity=".35">${Array.from({ length: 40 }, (_, i) => `<path d="M${(i * 97) % 800},${(i * 53) % 400} l-8,34"/>`).join('')}</g>`,
    sea: (s, t) => `<circle cx="400" cy="250" r="${t === 'night' ? 70 : 96}" fill="${t === 'night' ? '#14080c' : R}" ${t === 'night' ? `stroke="${R}" stroke-width="2"` : ''}/><rect y="250" width="800" height="200" fill="${t === 'night' ? '#060204' : '#3a0812'}"/>
<g stroke="${t === 'night' ? '#3a1018' : '#ff8a7a'}" stroke-width="3" opacity=".8"><path d="M300,270 H500 M240,295 H560 M330,320 H470 M180,350 H620 M280,385 H520 M100,420 H700"/></g>
<g><rect x="700" y="150" width="20" height="110" fill="#f4f0f0"/><rect x="694" y="140" width="32" height="16" fill="${R}"/><circle class="tw" cx="710" cy="134" r="8" fill="#fff"/></g><path d="M620,260 Q700,240 800,256 V270 H620Z" fill="#000"/>`,
    black: () => `<rect width="800" height="450" fill="#000"/>`
  };
  function bg(id, time) {
    const s = SKY[time] || SKY.night, f = BG[id] || BG.black;
    return `<svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="sky${time}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient></defs><rect width="800" height="450" fill="url(#sky${time})"/>${f(s, time)}</svg>`;
  }
  const bellSVG = `<svg viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg"><path d="M150,0 V40" stroke="#ff1230" stroke-width="12"/><path d="M80,250 Q70,90 150,40 Q230,90 220,250 L240,270 H60Z" fill="#2a2016" stroke="#ffd24a" stroke-width="6"/><path d="M84,200 H216 M90,150 H210" stroke="#ffd24a" stroke-width="4"/><circle cx="150" cy="120" r="16" fill="#ff1230"/><path d="M150,270 V296" stroke="#ff1230" stroke-width="10"/><g fill="#ffd24a"><circle cx="110" cy="226" r="6"/><circle cx="150" cy="226" r="6"/><circle cx="190" cy="226" r="6"/></g></svg>`;
  return { char, enemy, bg, CH, EX, bellSVG };
})();
