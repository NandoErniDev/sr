import * as THREE from '../vendor/three.module.min.js';

export { THREE };

export const BLOCK = 120;
export const ROAD_W = 12;
export const VIEW_H = 86;
export const SKID_MAX = 700;

export const STORAGE = {
  cash: 'wanted3d.cash',
  best: 'wanted3d.best',
  owned: 'wanted3d.owned',
  car: 'wanted3d.car',
  mute: 'wanted3d.muted',
};

export const WANTED_STEPS = [0, 30, 80, 150, 250, 380];
export const TARGET_COPS = [2, 4, 5, 6, 7, 8];

export const CARS = [
  {
    id: 'pickup', name: 'PICKUP', tag: 'STARTER', kind: 'pickup',
    color: 0xf2b52b, accent: 0x25282a, price: 0,
    top: 28, accel: 12, grip: 7.5, health: 100,
  },
  {
    id: 'muscle', name: 'MUSCLE', tag: 'SCHNELL', kind: 'muscle',
    color: 0xef6a2a, accent: 0xfff0cf, price: 250,
    top: 34, accel: 15, grip: 6.0, health: 85,
  },
  {
    id: 'suv', name: '4X4', tag: 'ROBUST', kind: 'suv',
    color: 0x4c7d4a, accent: 0x1d2a1d, price: 600,
    top: 30, accel: 11.5, grip: 9.0, health: 150,
  },
  {
    id: 'interceptor', name: 'INTERCEPTOR', tag: 'POLIZEI', kind: 'interceptor',
    color: 0x20242a, accent: 0xf5f2ea, price: 1100,
    top: 37, accel: 16, grip: 7.0, health: 80,
  },
];

export const CAR_BY_ID = (id) => CARS.find((c) => c.id === id) || CARS[0];

function read(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value == null ? fallback : value;
  } catch (_) {
    return fallback;
  }
}

export const save = {
  cash: Math.max(0, Number(read(STORAGE.cash, '0')) || 0),
  best: Math.max(0, Number(read(STORAGE.best, '0')) || 0),
  owned: (() => {
    try {
      const list = JSON.parse(read(STORAGE.owned, '["pickup"]'));
      if (!Array.isArray(list) || !list.length) return ['pickup'];
      return [...new Set(['pickup', ...list.filter((id) => CARS.some((c) => c.id === id))])];
    } catch (_) {
      return ['pickup'];
    }
  })(),
  car: read(STORAGE.car, 'pickup'),
  muted: read(STORAGE.mute, '0') === '1',
};

if (!save.owned.includes(save.car)) save.car = 'pickup';

export function persist() {
  try {
    localStorage.setItem(STORAGE.cash, String(Math.floor(save.cash)));
    localStorage.setItem(STORAGE.best, String(Math.floor(save.best)));
    localStorage.setItem(STORAGE.owned, JSON.stringify(save.owned));
    localStorage.setItem(STORAGE.car, save.car);
    localStorage.setItem(STORAGE.mute, save.muted ? '1' : '0');
  } catch (_) {
    /* localStorage kann blockiert sein */
  }
}

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fd15c);

export const camera = new THREE.OrthographicCamera(-60, 60, 38, -38, 0.1, 500);
camera.position.set(50, 64, 50);
camera.lookAt(0, 0, 30);

export const G = {
  mode: 'menu',
  runTime: 0,
  score: 0,
  scoreShown: -1,
  cash: 0,
  wanted: 1,
  distance: 0,
  copsKilled: 0,
  propScore: 0,
  starScore: 0,
  hurt: 0,
  shake: 0,
  copTimer: 1.2,
  roadblockTimer: 14,
  overReason: null,
  overTimer: 0,
  bestAtStart: save.best,
  newBest: false,
  lastCash: 0,
  menuT: 0,
  zoom: VIEW_H,
  debugWanted: 0,
  started: false,
};

export const player = {
  x: 0,
  z: 40,
  yaw: Math.PI,
  vx: 0,
  vz: 0,
  speed: 0,
  steer: 0,
  mesh: null,
  activeTop: 28,
  rideName: 'PICKUP',
  rideKind: 'pickup',
  rideColor: 0xf2b52b,
  rideAccent: 0x25282a,
  onFoot: false,
  altitude: 0,
  landing: false,
  walkMesh: null,
  walkPhase: 0,
  dustT: 0,
  nearRide: null,
  nearRideName: null,
  stash: [],
  interactCd: 0,
  health: 100,
  maxHealth: 100,
  dead: false,
  hitCd: 0,
  stuck: 0,
  onRoad: true,
  dustT: 0,
  smokeT: 0,
  skidT: 0,
  wheelSpin: 0,
};

export const cops = [];
export const traffic = [];
export const airCops = [];
export const shells = [];
export const effects = [];
export const blocks = new Map();

export const skids = {
  index: 0,
  mesh: null,
  dummy: null,
  fill: 0,
};

export const heli = {
  group: null,
  rotor: null,
  tail: null,
  cone: null,
  spot: null,
  active: false,
  x: 0,
  z: 0,
};

export const roadGroup = new THREE.Group();
scene.add(roadGroup);

export const events = {
  onCopKilled: null,
  onWrecked: null,
  onArrested: null,
  onPickup: null,
  onDamage: null,
  onPropBreak: null,
  onRoadblock: null,
  onTrafficHit: null,
};

export const DOM = {
  canvas: document.getElementById('game'),
  hud: document.getElementById('hud'),
  hudScore: document.getElementById('hudScore'),
  hudCash: document.getElementById('hudCash'),
  hudStars: document.getElementById('hudStars'),
  hudHealth: document.getElementById('hudHealth'),
  hudHealthFill: document.getElementById('hudHealthFill'),
  healthLabel: document.querySelector('#hudHealth .health-label'),
  interact: document.getElementById('hudInteract'),
  interactText: document.getElementById('hudInteractText'),
  btnPause: document.getElementById('btnPause'),
  menu: document.getElementById('menu'),
  menuBest: document.getElementById('menuBest'),
  menuCash: document.getElementById('menuCash'),
  menuCar: document.getElementById('menuCar'),
  btnStart: document.getElementById('btnStart'),
  btnGarage: document.getElementById('btnGarage'),
  garage: document.getElementById('garage'),
  garageList: document.getElementById('garageList'),
  garageCash: document.getElementById('garageCash'),
  btnGarageClose: document.getElementById('btnGarageClose'),
  pause: document.getElementById('pause'),
  btnResume: document.getElementById('btnResume'),
  btnRestartPause: document.getElementById('btnRestartPause'),
  btnMenuPause: document.getElementById('btnMenuPause'),
  btnSound: document.getElementById('btnSound'),
  over: document.getElementById('over'),
  overTitle: document.getElementById('overTitle'),
  overSub: document.getElementById('overSub'),
  overBadge: document.getElementById('overBadge'),
  overScore: document.getElementById('overScore'),
  overCash: document.getElementById('overCash'),
  overDistance: document.getElementById('overDistance'),
  overBest: document.getElementById('overBest'),
  newBest: document.getElementById('newBest'),
  btnRetry: document.getElementById('btnRetry'),
  btnGarageOver: document.getElementById('btnGarageOver'),
  btnMenuOver: document.getElementById('btnMenuOver'),
  loading: document.getElementById('loading'),
  fatal: document.getElementById('fatal'),
  fatalMsg: document.getElementById('fatalMsg'),
  toast: document.getElementById('toast'),
  popups: document.getElementById('popups'),
  hurt: document.getElementById('hurt'),
};

export function showFatal(message) {
  try {
    DOM.fatal.classList.remove('hidden');
    DOM.fatalMsg.textContent = String(message || 'Unbekannter Fehler');
  } catch (_) {
    /* ignore */
  }
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const dist2 = (x1, z1, x2, z2) => {
  const dx = x1 - x2;
  const dz = z1 - z2;
  return dx * dx + dz * dz;
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function rngFor(cx, cz, salt = 17) {
  return mulberry32(hash2(cx, cz, salt));
}

export function randomRange(rng, min, max) {
  return min + rng() * (max - min);
}

export function disposeObject(root) {
  root.traverse((child) => {
    if (child.isMesh && child.userData.uniqueGeo && child.geometry) {
      child.geometry.dispose();
    }
  });
}

export function formatMoney(n) {
  return String(Math.max(0, Math.floor(n)));
}

export function setSelectedCar(id) {
  if (!save.owned.includes(id)) return false;
  save.car = id;
  persist();
  return true;
}
