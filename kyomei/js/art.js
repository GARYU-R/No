'use strict';
// ---------------- キャラクター・敵・背景をすべてSVGで描く ----------------
const Art = (() => {
  const EX = {
    normal: { e: 'open', b: 0, m: 'sm' }, smile: { e: 'open', b: -3, m: 'smile', bl: 0.3 }, joy: { e: 'closed', b: -5, m: 'open', bl: 0.7, fx: 'spark' },
    shy: { e: 'open', b: -9, m: 'wavy', bl: 1, look: 4 }, angry: { e: 'open', b: 14, m: 'pout', bl: 0.3, fx: 'anger' }, sad: { e: 'half', b: -14, m: 'sadm' },
    surprise: { e: 'wide', b: -6, m: 'o', by: -6, fx: 'bang' }, sharp: { e: 'narrow', b: 12, m: 'flat', fx: 'glint' }
  };
  const CH = {
    y: { k: 'y', name: 'ユラ', skin: '#ffeae2', eye: ['#ff2a40', '#6a0012'], brow: '#b0a8b4', lid: 0 },
    r: { k: 'r', name: 'レナ', skin: '#f2c8a0', eye: ['#ff6aa8', '#6a2410'], brow: '#b08530', lid: 0.06, lash: 1 },
    m: { k: 'm', name: 'ミオ', skin: '#f7e8e4', eye: ['#d2d6de', '#30343e'], brow: '#15161c', lid: 0.3 },
    s: { k: 's', name: 'シズク', skin: '#fcefe9', eye: ['#9a86ff', '#261860'], brow: '#2a2140', lid: 0.08 }
  };
  const mir = d => `<g transform="translate(300,0) scale(-1,1)">${d}</g>`;

  function eye(cx, cy, c, x, id, flip) {
    if (x.e === 'closed') return `<path d="M${cx - 15},${cy + 4} Q${cx},${cy - 13} ${cx + 15},${cy + 4}" fill="none" stroke="#1a0a10" stroke-width="4.5" stroke-linecap="round"/>`;
    let h = 20, lid = c.lid || 0, pup = 1;
    if (x.e === 'wide') { h = 22; lid = 0; pup = 0.72; } if (x.e === 'half') lid = Math.max(lid, 0.36); if (x.e === 'narrow') lid = Math.max(lid, 0.4);
    const lk = x.look || 0, ty = -h + lid * 2 * h;
    return `<g transform="translate(${cx},${cy})"><clipPath id="${id}"><ellipse rx="16.5" ry="${h}"/></clipPath>
<ellipse rx="16.5" ry="${h}" fill="#fff"/><g clip-path="url(#${id})">
<ellipse cx="${lk}" cy="2" rx="${13 * pup}" ry="${17 * pup}" fill="url(#ir${c.k})"/><ellipse cx="${lk}" cy="4" rx="${6 * pup}" ry="${9 * pup}" fill="#16040a"/>
<ellipse cx="${lk}" cy="13" rx="9" ry="5" fill="${c.eye[0]}" opacity=".75"/>
<circle cx="${lk - 5}" cy="-7" r="5.2" fill="#fff"/><circle cx="${lk + 6}" cy="8" r="2.6" fill="#fff"/><circle class="tw" cx="${lk + 3}" cy="-12" r="1.7" fill="#fff"/>
<rect x="-20" y="${-h}" width="40" height="${lid * 2 * h + 9}" fill="rgba(50,5,25,.22)"/><rect x="-20" y="${-h - 3}" width="40" height="${lid * 2 * h + 3}" fill="${c.skin}"/>
${x.e === 'narrow' ? `<rect x="-20" y="${h - 7}" width="40" height="10" fill="${c.skin}"/>` : ''}</g>
<path d="M-19,${ty + 11} Q-9,${ty - 3} 2,${ty - 1} Q12,${ty - 1} 19,${ty + 9}" fill="none" stroke="#1a0a10" stroke-width="${c.lash ? 5.5 : 4.5}" stroke-linecap="round"/>
<path d="M${flip * 17},${ty + 6} l${flip * 6},-5" stroke="#1a0a10" stroke-width="3" stroke-linecap="round"/>
${c.lash ? `<path d="M${flip * 13},${ty + 2} l${flip * 5},-7" stroke="#1a0a10" stroke-width="2.5" stroke-linecap="round"/>` : ''}</g>`;
  }
  function mouth(t, c) {
    const lip = c.k === 'r' ? '#d8456e' : '#8a2030';
    const M = {
      sm: `<path d="M-6,0 Q0,5 6,0" fill="none" stroke="${lip}" stroke-width="2.6" stroke-linecap="round"/>`,
      smile: `<path d="M-11,-1 Q0,10 11,-1" fill="none" stroke="${lip}" stroke-width="3" stroke-linecap="round"/>`,
      open: `<path d="M-12,-3 Q0,17 12,-3 Z" fill="#a3122a" stroke="${lip}" stroke-width="2" stroke-linejoin="round"/><path d="M-6,6 Q0,11 6,6 Q0,3 -6,6" fill="#ff8a9a"/>`,
      o: `<ellipse rx="5" ry="7" cy="2" fill="#a3122a" stroke="${lip}" stroke-width="2"/>`,
      pout: `<path d="M-7,4 Q0,-4 7,4" fill="none" stroke="${lip}" stroke-width="3" stroke-linecap="round"/>`,
      flat: `<path d="M-7,1 L7,1" stroke="${lip}" stroke-width="3" stroke-linecap="round"/>`,
      wavy: `<path d="M-10,1 Q-5,-4 0,1 T10,1" fill="none" stroke="${lip}" stroke-width="2.8" stroke-linecap="round"/>`,
      sadm: `<path d="M-6,3 Q0,-2 6,3" fill="none" stroke="${lip}" stroke-width="2.6" stroke-linecap="round"/>`
    };
    return `<g transform="translate(150,226)">${M[t] || M.sm}</g>`;
  }
  function mark(f) {
    if (f === 'anger') return `<g transform="translate(222,96)" stroke="#ff1230" stroke-width="5" fill="none" stroke-linecap="round"><path d="M-12,-4 Q-4,-4 -4,-12 M4,-12 Q4,-4 12,-4 M12,4 Q4,4 4,12 M-4,12 Q-4,4 -12,4"/></g>`;
    if (f === 'bang') return `<g transform="translate(232,80) rotate(14)" fill="#ff1230"><path d="M-5,-26 L5,-26 L3,2 L-3,2Z"/><circle cy="12" r="5"/></g>`;
    if (f === 'spark') return `<g fill="#fff" class="tw"><path d="M60,110 l5,12 l12,5 l-12,5 l-5,12 l-5,-12 l-12,-5 l12,-5Z"/><path d="M244,150 l3,8 l8,3 l-8,3 l-3,8 l-3,-8 l-8,-3 l8,-3Z"/></g>`;
    if (f === 'glint') return `<g fill="#fff"><path class="tw" d="M206,172 l4,12 l12,4 l-12,4 l-4,12 l-4,-12 l-12,-4 l12,-4Z"/></g>`;
    return '';
  }
  const fur = (pts, r, fill, st) => pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${r + (i % 3) * 3}" fill="${fill}" stroke="${st}" stroke-width="2"/>`).join('');
  const FURL = [[60, 330], [70, 306], [84, 288], [102, 274], [122, 268], [96, 300], [78, 322]];
  const furBoth = (r, fill, st) => fur(FURL, r, fill, st) + mir(fur(FURL, r, fill, st));

  const PART = {
    y: {
      defs: `<linearGradient id="hy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfcfd"/><stop offset=".55" stop-color="#e6e0e8"/><stop offset=".8" stop-color="#ff6a74"/><stop offset="1" stop-color="#e10620"/></linearGradient>`,
      back: `<g class="sway"><path d="M80,160 Q70,56 150,54 Q230,56 220,160 L232,300 Q246,420 222,505 Q206,440 204,330 L198,230 L102,230 L96,330 Q94,440 78,505 Q54,420 68,300Z" fill="url(#hy)"/>
<g fill="#e10620"><circle cx="82" cy="330" r="8"/><circle cx="218" cy="330" r="8"/></g></g>`,
      body: `<path d="M40,520 L60,322 Q82,272 138,264 L162,264 Q218,272 240,322 L260,520Z" fill="#131013"/>
<path d="M60,322 Q40,400 36,520 L70,520 L84,330Z" fill="#1f1a1f"/>${mir('<path d="M60,322 Q40,400 36,520 L70,520 L84,330Z" fill="#1f1a1f"/>')}
<path d="M134,262 L150,304 L166,262" fill="none" stroke="#f6f2f2" stroke-width="8"/>
<path d="M122,264 L150,334 L178,264" fill="none" stroke="#e10620" stroke-width="11" stroke-linejoin="round"/>
<path d="M108,274 L96,520 M192,274 L204,520" stroke="#e10620" stroke-width="4" fill="none"/>
<rect x="92" y="416" width="116" height="46" fill="#e10620"/><path d="M92,438 H208" stroke="#ffd24a" stroke-width="4"/>
<g transform="translate(150,356)"><ellipse cx="-22" cy="-4" rx="22" ry="12" fill="#e10620" transform="rotate(-18)"/><ellipse cx="22" cy="-4" rx="22" ry="12" fill="#e10620" transform="rotate(18)"/><circle r="9" fill="#a30018"/>
<path d="M-4,8 L-12,44 M4,8 L12,44" stroke="#e10620" stroke-width="5"/><circle cx="-12" cy="50" r="7" fill="#ffd24a"/><circle cx="12" cy="50" r="7" fill="#ffd24a"/></g>`,
      fur: furBoth(13, '#f8f4f6', '#d8ccd4'), gloss: '#fff',
      front: `<path d="M86,166 Q82,90 150,84 Q218,90 214,166 Q208,134 197,162 Q190,122 173,158 Q162,120 149,158 Q138,120 125,160 Q114,126 103,162 Q95,136 86,166Z" fill="#f8f6f9"/>
<g class="sway2"><path d="M88,150 Q74,220 90,276 Q100,220 101,160Z" fill="#efeaf0"/><path d="M212,150 Q226,220 210,276 Q200,220 199,160Z" fill="#efeaf0"/></g>
<path d="M150,86 Q138,56 164,48 Q152,66 159,86Z" fill="#f8f6f9"/>`,
      acc: `<g class="jig"><path d="M198,106 q14,-16 28,0 q-14,16 -28,0Z" fill="#e10620"/><path d="M212,108 v8" stroke="#e10620" stroke-width="3"/><circle cx="212" cy="126" r="10" fill="#ffd24a" stroke="#a87a10" stroke-width="2"/><path d="M205,128 h14" stroke="#7a5200" stroke-width="2.5"/></g>`
    },
    r: {
      defs: `<linearGradient id="hr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0a0"/><stop offset="1" stop-color="#f0a820"/></linearGradient>
<pattern id="leo" width="34" height="30" patternUnits="userSpaceOnUse"><rect width="34" height="30" fill="#ff4f9a"/><path d="M6,6 q5,-5 9,0 q-1,7 -7,6Z M22,18 q6,-4 8,2 q-3,6 -8,3Z M4,22 q4,-2 5,3 q-4,3 -5,-3Z M24,3 q4,-1 4,4 q-4,1 -4,-4Z" fill="#2a0a14"/><circle cx="10" cy="8" r="2" fill="#ffb347"/><circle cx="25" cy="20" r="2" fill="#ffb347"/></pattern>`,
      back: `<g class="sway"><path d="M78,165 Q66,60 150,56 Q234,60 222,165 Q248,230 228,290 Q252,350 226,410 Q238,460 210,492 Q214,430 200,380 L196,230 L104,230 L100,380 Q86,430 90,492 Q62,460 74,410 Q48,350 72,290 Q52,230 78,165Z" fill="url(#hr)"/></g>`,
      body: `<path d="M48,520 L62,324 Q84,274 138,264 L162,264 Q216,274 238,324 L252,520Z" fill="url(#leo)"/>
<path d="M126,264 L150,352 L174,264Z" fill="#f2c8a0"/><path d="M126,264 L150,352 L174,264" fill="none" stroke="#2a0a14" stroke-width="3"/>
<path d="M132,276 Q150,312 168,276" fill="none" stroke="#ffd24a" stroke-width="3.5" stroke-dasharray="4 2.5"/><path class="tw" d="M150,300 l4,9 l-4,9 l-4,-9Z" fill="#fff"/>
<path d="M70,440 H230" stroke="#111" stroke-width="16"/><path d="M96,448 q26,34 52,6" fill="none" stroke="#ffd24a" stroke-width="3" stroke-dasharray="5 3"/><rect x="138" y="431" width="24" height="18" fill="none" stroke="#ffd24a" stroke-width="4"/>`,
      fur: furBoth(17, '#ffe3ee', '#ffb0cc'), gloss: '#fffbe0',
      front: `<path d="M86,168 Q80,88 150,84 Q220,88 214,168 Q208,122 172,106 Q132,112 110,150 Q98,164 86,168Z" fill="#fff0a0"/>
<g class="sway2"><path d="M88,150 Q66,230 92,310 Q84,240 101,170Z" fill="#ffe27a"/><path d="M212,150 Q236,230 208,310 Q216,240 199,170Z" fill="#ffe27a"/></g>`,
      acc: `<circle cx="86" cy="226" r="15" fill="none" stroke="#ffd24a" stroke-width="3.5"/><circle cx="214" cy="226" r="15" fill="none" stroke="#ffd24a" stroke-width="3.5"/><path class="tw" d="M196,96 l3,8 l8,3 l-8,3 l-3,8 l-3,-8 l-8,-3 l8,-3Z" fill="#fff"/>`
    },
    m: {
      defs: `<pattern id="zeb" width="26" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(18)"><rect width="26" height="40" fill="#f4f0f0"/><path d="M0,4 Q13,10 26,2 V10 Q13,18 0,12Z M0,24 Q13,30 26,22 V28 Q13,36 0,32Z" fill="#0c0c10"/></pattern>`,
      back: `<path d="M78,170 Q70,60 150,58 Q230,60 222,170 L228,252 Q200,266 190,242 L110,242 Q100,266 72,252Z" fill="#15161c"/>`,
      body: `<path d="M44,520 L58,326 Q82,274 138,264 L162,264 Q218,274 242,326 L256,520Z" fill="#0c0c10"/>
<path d="M118,268 L150,380 L182,268Z" fill="url(#zeb)"/><path d="M130,264 L150,316 L170,264Z" fill="#f7e8e4"/>
<rect x="137" y="248" width="26" height="9" fill="#0c0c10"/><circle cx="150" cy="260" r="5" fill="none" stroke="#d0d0d8" stroke-width="2.5"/>
<path d="M110,330 Q150,372 190,330" fill="none" stroke="#d0d0d8" stroke-width="3.5" stroke-dasharray="6 3"/><path d="M104,350 Q150,410 196,350" fill="none" stroke="#9a9aa6" stroke-width="3" stroke-dasharray="6 3"/>
<path d="M80,400 L96,520 M220,400 L204,520" stroke="#e10620" stroke-width="5"/><rect x="84" y="452" width="20" height="12" fill="#d0d0d8"/>`,
      fur: furBoth(20, '#2c2c36', '#4a4a58'), gloss: '#8a8fa8',
      front: `<path d="M84,166 Q80,88 150,84 Q220,88 216,166 Q150,152 84,166Z" fill="#1c1d25"/>
<path d="M84,150 L79,252 Q94,260 101,246 L101,160Z" fill="#15161c"/><path d="M216,150 L221,252 Q206,260 199,246 L199,160Z" fill="#15161c"/>
<g class="sway2"><path d="M84,188 L80,252 Q88,257 93,251 L93,188Z" fill="#e10620"/><path d="M216,188 L220,252 Q212,257 207,251 L207,188Z" fill="#e10620"/></g>`,
      acc: `<circle cx="84" cy="216" r="3" fill="#d0d0d8"/><circle cx="84" cy="226" r="3" fill="#d0d0d8"/><circle cx="216" cy="218" r="3" fill="#e10620"/>`
    },
    s: {
      defs: `<linearGradient id="hs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a2c5a"/><stop offset="1" stop-color="#1a1230"/></linearGradient>`,
      back: `<g class="sway"><path d="M78,165 Q68,58 150,56 Q232,58 222,165 L236,474 Q202,496 196,470 L196,230 L104,230 L104,470 Q98,496 64,474Z" fill="url(#hs)"/></g>`,
      body: `<path d="M66,334 Q84,274 138,264 L162,264 Q216,274 234,334 L240,400 L60,400Z" fill="#fcefe9"/>
<path d="M52,520 L64,338 Q108,298 150,312 Q192,298 236,338 L248,520Z" fill="#ece2e4"/>
<path d="M64,338 Q108,298 150,312 Q192,298 236,338" fill="none" stroke="#cfc0c6" stroke-width="7"/>
<g stroke="#d8cad0" stroke-width="2" opacity=".7"><path d="M90,340 V520 M112,326 V520 M134,318 V520 M156,316 V520 M178,322 V520 M200,334 V520 M222,350 V520"/></g>
<path d="M116,268 L106,322 M184,268 L194,322" stroke="#e10620" stroke-width="6"/><rect x="100" y="296" width="14" height="9" fill="#d0d0d8"/>
<path d="M60,470 H240" stroke="#111" stroke-width="12"/><path d="M190,470 l10,50" stroke="#111" stroke-width="9"/><rect x="186" y="464" width="16" height="12" fill="#d0d0d8"/>`,
      fur: '', gloss: '#9a86d8',
      front: `<path d="M84,172 Q80,86 150,82 Q220,86 216,172 Q212,150 204,168 Q196,142 186,166 Q150,150 120,168 Q110,150 104,174 Q96,152 84,172Z" fill="#33264f"/>
<g class="sway2"><path d="M86,150 Q76,262 92,346 Q100,262 101,165Z" fill="#2c2046"/><path d="M214,150 Q224,262 208,346 Q200,262 199,165Z" fill="#2c2046"/></g>`,
      acc: `<g fill="rgba(255,255,255,.08)" stroke="#e10620" stroke-width="3.2"><circle cx="121" cy="186" r="23"/><circle cx="179" cy="186" r="23"/></g><path d="M144,184 Q150,180 156,184" fill="none" stroke="#e10620" stroke-width="3"/>`
    }
  };

  const OL = '#2a0f18';
  const limb = (d, w, col, ol) => `<path d="${d}" fill="none" stroke="${ol || OL}" stroke-width="${w + 4.5}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  function hand(x, y, skin, type, r) {
    r = r || 12; let f = '';
    const fing = d => `<path d="${d}" stroke="${OL}" stroke-width="11" stroke-linecap="round" fill="none"/><path d="${d}" stroke="${skin}" stroke-width="7.5" stroke-linecap="round" fill="none"/>`;
    if (type === 'peace') f = fing(`M${x - 4},${y - 6} l-6,-22 M${x + 5},${y - 6} l8,-21`);
    if (type === 'open') f = fing(`M${x - 8},${y - 4} l-5,-15 M${x - 2},${y - 7} l-1,-18 M${x + 5},${y - 6} l4,-17 M${x + 10},${y - 1} l9,-11`);
    if (type === 'point') f = fing(`M${x - 3},${y - 5} l-12,-18`);
    return `${f}<circle cx="${x}" cy="${y}" r="${r}" fill="${skin}" stroke="${OL}" stroke-width="2"/>${type === 'fist' ? `<path d="M${x - 6},${y - 2} h12 M${x - 5},${y + 3} h10" stroke="${OL}" stroke-width="1.5" opacity=".5"/>` : ''}`;
  }
  const ARMS = {
    y(ex, sk) {
      const sl = `<path d="M64,316 Q34,380 28,452 Q62,480 96,458 Q98,380 100,326Z" fill="#17131a" stroke="${OL}" stroke-width="2"/><ellipse cx="62" cy="460" rx="31" ry="9" fill="#e10620" stroke="${OL}" stroke-width="2"/>${hand(62, 466, sk, '', 9)}`;
      const up = ['joy', 'angry', 'surprise'].includes(ex);
      const fr = up ? `<path d="M236,332 Q282,322 280,244 L242,232 Q236,288 206,312Z" fill="#17131a" stroke="${OL}" stroke-width="2"/><ellipse cx="261" cy="240" rx="20" ry="8" fill="#e10620" stroke="${OL}" stroke-width="2" transform="rotate(16 261 240)"/>${hand(260, 224, sk, ex === 'angry' ? 'fist' : 'open')}` : '';
      return { mid: sl + (up ? '' : mir(sl)), front: fr };
    },
    r(ex, sk) {
      const bangle = (x, y) => `<circle cx="${x}" cy="${y}" r="13" fill="none" stroke="#ffd24a" stroke-width="4"/>`;
      const hip = limb('M68,330 Q18,396 76,444', 20, sk) + bangle(46, 400) + hand(80, 446, sk, 'fist');
      const up = ['joy', 'smile', 'shy'].includes(ex);
      return { mid: hip + (up ? '' : limb('M232,330 Q268,400 240,472', 20, sk) + hand(238, 478, sk, 'fist')), front: up ? limb('M234,334 Q292,360 258,276', 20, sk) + bangle(275, 322) + hand(256, 266, sk, ex === 'shy' ? 'fist' : 'peace') : '' };
    },
    m(ex, sk) {
      const c = '#14141a', o = '#4a4a58';
      if (ex === 'angry' || ex === 'sharp') return { mid: limb('M62,338 Q52,428 186,412', 28, c, o) + limb('M238,338 Q250,440 112,430', 28, c, o) + hand(192, 410, sk, 'fist', 10) + hand(106, 432, sk, 'fist', 10), front: '' };
      const up = ['joy', 'surprise', 'smile'].includes(ex);
      const pk = '<path d="M74,452 l30,8 M226,452 l-30,8" stroke="#4a4a58" stroke-width="3"/>';
      return { mid: limb('M60,336 Q30,410 88,470', 28, c, o) + (up ? '' : limb('M240,336 Q270,410 212,470', 28, c, o)) + pk, front: up ? limb('M240,340 Q290,372 264,296', 28, c, o) + hand(262, 280, sk, 'open') : '' };
    },
    s(ex, sk) {
      const c = '#ece2e4', o = '#b8a8b0';
      if (ex === 'sharp') return { mid: limb('M70,350 Q52,420 78,486', 26, c, o), front: limb('M230,350 Q288,340 246,252', 26, c, o) + hand(238, 236, sk, 'point', 10) };
      if (ex === 'joy' || ex === 'surprise') return { mid: '', front: limb('M70,350 Q36,410 104,318', 26, c, o) + limb('M230,350 Q264,410 196,318', 26, c, o) + hand(108, 304, sk, 'fist', 10) + hand(192, 304, sk, 'fist', 10) };
      return { mid: limb('M70,350 Q46,432 130,424', 26, c, o) + limb('M230,350 Q254,432 170,424', 26, c, o) + hand(141, 420, sk, 'fist', 10) + hand(159, 420, sk, 'fist', 10), front: '' };
    }
  };
  const BIG = 'translate(150 264) scale(1.17) translate(-150 -264)';
  function char(k, ex, crop) {
    const c = CH[k], p = PART[k], x = EX[ex] || EX.normal, ar = ARMS[k](ex, c.skin);
    const by = 150 + (x.by || 0);
    const brow = (cx, s) => `<path d="M${cx - 14},${by} L${cx + 14},${by}" stroke="${c.brow}" stroke-width="4" stroke-linecap="round" transform="rotate(${s * x.b} ${cx} ${by})"/>`;
    const tilt = { shy: 'rotate(4 150 250)', angry: 'rotate(-3 150 250)', sad: 'rotate(-4 150 250) translate(0,4)', joy: 'translate(0,-5)', surprise: 'translate(0,-4)', sharp: 'rotate(-2 150 250)' }[ex] || '';
    const bl = x.bl ? `<g fill="#ff5a72" opacity="${0.55 * x.bl}"><ellipse cx="110" cy="206" rx="15" ry="8"/><ellipse cx="190" cy="206" rx="15" ry="8"/></g>${x.bl >= 1 ? '<g stroke="#ff5a72" stroke-width="2" opacity=".8"><path d="M102,203 l-4,7 M110,203 l-4,7 M118,203 l-4,7 M182,203 l-4,7 M190,203 l-4,7 M198,203 l-4,7"/></g>' : ''}` : '';
    return `<svg class="ch ch-${k}" viewBox="${crop ? '36 4 228 250' : '0 0 300 520'}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMax ${crop ? 'slice' : 'meet'}">
<defs><linearGradient id="ir${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.eye[1]}"/><stop offset="1" stop-color="${c.eye[0]}"/></linearGradient>${p.defs}</defs>
<g class="body"><g transform="${BIG}" stroke="${OL}" stroke-width="1.6" stroke-linejoin="round">${p.back}</g><rect x="138" y="236" width="24" height="34" fill="${c.skin}"/><path d="M138,252 Q150,262 162,252 V244 H138Z" fill="rgba(120,40,50,.18)"/><g stroke="${OL}" stroke-width="1.6" stroke-linejoin="round">${p.body}</g>${ar.mid}${p.fur}
<g transform="${BIG} ${tilt}"><path d="M88,170 Q86,232 150,254 Q214,232 212,170 Q212,102 150,102 Q88,102 88,170Z" fill="${c.skin}" stroke="${OL}" stroke-width="1.6"/>
<path d="M90,150 Q150,140 210,150 L210,180 Q150,160 90,180Z" fill="rgba(170,60,90,.16)"/>
${bl}<g class="eyes">${eye(121, 186, c, x, 'e' + k + x.e + 'l', -1)}${eye(179, 186, c, x, 'e' + k + x.e + 'r', 1)}</g>
<path d="M149,208 l2,3" stroke="rgba(120,40,50,.5)" stroke-width="2" stroke-linecap="round"/>${mouth(x.m, c)}
<g stroke="${OL}" stroke-width="1.6" stroke-linejoin="round">${p.front}</g>
<path d="M98,122 Q150,96 202,122 Q150,110 98,122Z" fill="${p.gloss}" opacity=".7"/><path d="M112,150 q4,-22 14,-34 M188,150 q-4,-22 -14,-34 M150,152 v-26" stroke="${OL}" stroke-width="1.2" fill="none" opacity=".28"/>
${brow(121, 1)}${brow(179, -1)}${p.acc}${mark(x.fx)}</g>${ar.front}</g></svg>`;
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
