// Loadout cards. Each player picks one before every round; a card can be used once per match
// (when all four are used, they all become available again).

export const CARDS = {
  sky: [
    { id: 'heavy', name: 'ヘビーボム', en: 'HEAVY', lines: ['爆風範囲 +35%', 'ボム威力 +25%'] },
    { id: 'boost', name: 'ブースター', en: 'BOOST', lines: ['移動速度 +25%', '反転した直後に急加速'] },
    { id: 'capa', name: 'キャパシター', en: 'CAPACITOR', lines: ['エネルギー回復 +50%', 'チャージ時間 -25%'] },
    { id: 'armor', name: 'アーマー', en: 'ARMOR', lines: ['受けるダメージ -20%'] },
  ],
  ground: [
    { id: 'rapid', name: 'ラピッド', en: 'RAPID', lines: ['連射間隔 -30%', '発熱 -25%'] },
    { id: 'jump', name: 'ハイジャンプ', en: 'JUMPER', lines: ['空中でもう一度ジャンプ', '移動速度 +10%'] },
    { id: 'reflect', name: 'リフレクター', en: 'REFLECTOR', lines: ['シールドの再使用 -40%', 'ジャスト防御の受付 2倍'] },
    { id: 'rail', name: 'レールガン', en: 'RAILGUN', lines: ['チャージ時間 -40%', 'チャージ砲の威力 +40%'] },
  ],
};

export function cardById(side, id) {
  return CARDS[side].find((c) => c.id === id) || null;
}

export function skyMods(id) {
  const m = { speed: 1, boost: false, regen: 1, charge: 1, blast: 1, bombDmg: 1, taken: 1 };
  if (id === 'heavy') { m.blast = 1.35; m.bombDmg = 1.25; }
  if (id === 'boost') { m.speed = 1.25; m.boost = true; }
  if (id === 'capa') { m.regen = 1.5; m.charge = 0.75; }
  if (id === 'armor') { m.taken = 0.8; }
  return m;
}

export function groundMods(id) {
  const m = {
    fire: 1, heat: 1, doubleJump: false, speed: 1,
    shieldCd: 1, perfect: 1, cannonCharge: 1, cannonDmg: 1, cannonR: 1, taken: 1,
  };
  if (id === 'rapid') { m.fire = 0.7; m.heat = 0.75; }
  if (id === 'jump') { m.doubleJump = true; m.speed = 1.1; }
  if (id === 'reflect') { m.shieldCd = 0.6; m.perfect = 2; }
  if (id === 'rail') { m.cannonCharge = 0.6; m.cannonDmg = 1.4; m.cannonR = 1.6; }
  return m;
}

// Cards still available in the current cycle (used ids are kept in pick order).
export function availableCards(side, used = []) {
  const all = CARDS[side].map((c) => c.id);
  const cycleStart = used.length - (used.length % all.length);
  const recent = used.slice(cycleStart);
  return all.filter((id) => !recent.includes(id));
}
