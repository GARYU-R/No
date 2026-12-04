// Constants and balance values.
// This module has no browser dependencies so it can also be imported by the Node tests.

export const VERSION = '1.0.0';

// PeerJS IDs on the public signalling server are global, so prefix them.
export const ROOM_PREFIX = 'tenchi-sg-v1-';
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 5;

// Logical playfield (3:4). Everything in the simulation uses these units.
export const FIELD = { W: 600, H: 800, GROUND_Y: 736 };

// iPhone side: the UFO
export const SKY = {
  y: 118, halfW: 46, halfH: 18,
  minX: 58, maxX: 542,
  speed: 250, chargeSpeed: 105,
  hp: 100,
  energyMax: 100, energyRegen: 15, energyStart: 55,
  tapMax: 0.2, // a press shorter than this is a tap (= reverse)
  lv2: 0.85, // hold time for Lv2
  lv3: 1.6, // hold time for Lv3
  maxHold: 3.0, // auto release
  cost: [0, 15, 35, 60], // energy per level
  boostTime: 0.3, boostMul: 1.7, // BOOST card: burst after reversing
};

export const BOMB = { vy: 90, g: 900, inherit: 0.45, r: 9, blast: 56, dmg: 12 };
export const CLUSTER = { spread: 115, r: 8, blast: 44, dmg: 8 };
export const LASER = { warn: 0.55, dur: 0.35, width: 66, dmg: 24 };

// Mac side: the tank
export const TANK = {
  halfW: 32, h: 28,
  minX: 38, maxX: 562,
  speed: 290, accel: 2800, jumpV: 600, gravity: 1700,
  hp: 100,
  muzzle: 44, // bullets spawn this far above the tank's feet
  fireInterval: 0.15, bulletSpeed: 760, bulletR: 5, bulletDmg: 4, bulletHeat: 11,
  chargeDelay: 0.22, cannonCharge: 0.95, cannonSpeed: 1100, cannonR: 10, cannonDmg: 15, cannonHeat: 34,
  chargeMove: 0.55,
  heatMax: 100, heatCool: 30, heatCoolDelay: 0.3, overheatCool: 45,
  shieldDur: 0.5, shieldCd: 5.5, shieldPerfect: 0.16, shieldR: 50,
  reflectSpeed: 900,
};

export const CRATE = {
  first: 15, every: 20, endMargin: 10,
  speed: 100, stay: 6, size: 26,
  heal: 12, energy: 40, buff: 5, buffMul: 0.6,
};

export const ROUND = {
  pickTime: 15, pickGrace: 1.5,
  reveal: 1.8, countdown: 3,
  endPause: 3.5,
  odFrac: 2 / 3, // OVERDRIVE starts after this fraction of the round
  koGrace: 0.25, drawWindow: 0.12,
  quitHold: 1, // Mac: hold Esc this long to abandon a match
};

// OVERDRIVE multipliers
export const OD = { speed: 1.2, regen: 1.5, cool: 1.5, dmg: 1.3 };

export const NET = { tankRate: 1 / 30, ufoBeat: 0.25, timeout: 6, pingEvery: 1 };

export const SETTINGS_DEFAULT = { bestOf: 3, roundTime: 90, skyHp: 1, groundHp: 1 };
export const SETTING_CHOICES = {
  bestOf: [1, 3, 5],
  roundTime: [60, 90, 120],
  skyHp: [0.75, 1, 1.25, 1.5],
  groundHp: [0.75, 1, 1.25, 1.5],
};

export const COLORS = {
  sky: '#ff4fd8', skyLight: '#ffa6ef', skyDark: '#7a1f6b',
  ground: '#36e2ff', groundLight: '#a8f4ff', groundDark: '#0f5f73',
  bomb: '#ffb02e', laser: '#ff3366', energy: '#ffe14d', heat: '#ff7a2e',
  crate: '#7dff8a', text: '#eef2ff', dim: '#8b93b8', bg: '#05070f',
};

export const FONT = 'system-ui, -apple-system, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", sans-serif';
