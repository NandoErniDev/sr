import { THREE } from './state.js';

const matCache = new Map();
const boxCache = new Map();
const cylCache = new Map();
const geoCache = new Map();

export function mat(color, opts = {}) {
  const key = [
    color,
    opts.transparent ? 1 : 0,
    opts.opacity ?? 1,
    opts.side ?? 0,
    opts.depthWrite === false ? 0 : 1,
    opts.flatShading === false ? 0 : 1,
  ].join('|');
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshLambertMaterial({
    color,
    flatShading: opts.flatShading !== false,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite !== false,
  });
  matCache.set(key, m);
  return m;
}

export function boxGeo(w, h, d) {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  if (!boxCache.has(key)) boxCache.set(key, new THREE.BoxGeometry(w, h, d));
  return boxCache.get(key);
}

export function cylGeo(rt, rb, h, seg = 10) {
  const key = `${rt.toFixed(3)}|${rb.toFixed(3)}|${h.toFixed(3)}|${seg}`;
  if (!cylCache.has(key)) {
    cylCache.set(key, new THREE.CylinderGeometry(rt, rb, h, seg));
  }
  return cylCache.get(key);
}

export function addBox(parent, w, h, d, x, y, z, material, rotY = 0) {
  const mesh = new THREE.Mesh(boxGeo(w, h, d), material);
  mesh.position.set(x, y, z);
  if (rotY) mesh.rotation.y = rotY;
  parent.add(mesh);
  return mesh;
}

export function addCylinder(parent, rt, rb, h, x, y, z, material, seg = 10) {
  const mesh = new THREE.Mesh(cylGeo(rt, rb, h, seg), material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------ textures */

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finishTexture(c, repeat = [1, 1]) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 4;
  return tex;
}

const dotCanvas = canvas(64, 64);
{
  const ctx = dotCanvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 110; i++) {
    const r = Math.random() < 0.5 ? 0.06 : 0.035;
    ctx.fillStyle = Math.random() < 0.72 ? `rgba(20,40,10,${r})` : `rgba(255,255,255,${r + 0.015})`;
    ctx.fillRect(Math.random() * 64, Math.random() * 64, 1, 1);
  }
}
export const dotTexture = finishTexture(dotCanvas, [8, 8]);

const roadCanvas = canvas(128, 512);
{
  const ctx = roadCanvas.getContext('2d');
  ctx.fillStyle = '#3d4043';
  ctx.fillRect(0, 0, 128, 512);
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)';
    ctx.fillRect(Math.random() * 128, Math.random() * 512, 2, 2);
  }
  ctx.fillStyle = 'rgba(240,236,214,.9)';
  ctx.fillRect(8, 0, 5, 512);
  ctx.fillRect(115, 0, 5, 512);
  ctx.fillStyle = 'rgba(245,232,178,.9)';
  for (let y = -20; y < 512; y += 88) {
    ctx.fillRect(61, y, 6, 48);
  }
}
const roadTexV = finishTexture(roadCanvas, [1, 25]);

const roadCanvasH = canvas(512, 128);
{
  const ctx = roadCanvasH.getContext('2d');
  ctx.fillStyle = '#3d4043';
  ctx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)';
    ctx.fillRect(Math.random() * 512, Math.random() * 128, 2, 2);
  }
  ctx.fillStyle = 'rgba(240,236,214,.9)';
  ctx.fillRect(0, 8, 512, 5);
  ctx.fillRect(0, 115, 512, 5);
  ctx.fillStyle = 'rgba(245,232,178,.9)';
  for (let x = -20; x < 512; x += 88) {
    ctx.fillRect(x, 61, 48, 6);
  }
}
const roadTexH = finishTexture(roadCanvasH, [25, 1]);

const asphaltCanvas = canvas(128, 128);
{
  const ctx = asphaltCanvas.getContext('2d');
  ctx.fillStyle = '#3d4043';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.07)';
    ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
}
export const asphaltTex = finishTexture(asphaltCanvas, [2, 2]);

const facadeCanvas = canvas(128, 128);
{
  const ctx = facadeCanvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 8; y < 122; y += 25) {
    ctx.fillStyle = 'rgba(0,0,0,.12)';
    ctx.fillRect(0, y + 17, 128, 2);
  }
  for (let y = 10; y < 110; y += 25) {
    for (let x = 8; x < 118; x += 26) {
      const lit = Math.random() < 0.24;
      ctx.fillStyle = lit ? '#ffe9a5' : 'rgba(20,36,40,.9)';
      ctx.fillRect(x, y, 17, 13);
      ctx.fillStyle = 'rgba(255,255,255,.18)';
      ctx.fillRect(x + 2, y + 2, 13, 4);
    }
  }
}
export const facadeTex = finishTexture(facadeCanvas, [1, 1]);

const picketCanvas = canvas(128, 64);
{
  const ctx = picketCanvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 64);
  ctx.fillStyle = '#f7f4e8';
  for (let x = 4; x < 128; x += 21) {
    ctx.beginPath();
    ctx.moveTo(x, 60);
    ctx.lineTo(x, 12);
    ctx.lineTo(x + 5.5, 4);
    ctx.lineTo(x + 11, 12);
    ctx.lineTo(x + 11, 60);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#e4dfce';
  ctx.fillRect(0, 24, 128, 6);
  ctx.fillRect(0, 46, 128, 6);
}
const picketTex = finishTexture(picketCanvas, [1, 1]);

const shadowCanvas = canvas(64, 64);
{
  const ctx = shadowCanvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(0,0,0,.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,.38)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
}
const shadowTex = new THREE.CanvasTexture(shadowCanvas);
shadowTex.colorSpace = THREE.SRGBColorSpace;

const billCanvas = canvas(128, 64);
{
  const ctx = billCanvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#b9f08f');
  grad.addColorStop(1, '#52bd4a');
  ctx.fillStyle = grad;
  ctx.fillRect(2, 2, 124, 60);
  ctx.strokeStyle = '#174f1b';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 120, 56);
  ctx.strokeStyle = 'rgba(255,255,255,.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(12, 12, 104, 40);
  ctx.fillStyle = '#f1ffe8';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('$', 64, 34);
}
const billTex = finishTexture(billCanvas, [1, 1]);

const textCache = new Map();
function textTexture(text, color, bg) {
  const key = `${text}|${color}|${bg}`;
  if (textCache.has(key)) return textCache.get(key);
  const c = canvas(256, 64);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  if (bg) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 64);
  }
  ctx.font = '800 40px "Arial Narrow", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 34);
  const t = finishTexture(c, [1, 1]);
  textCache.set(key, t);
  return t;
}

function textPlane(text, color, bg, w = 1.7, h = 0.4) {
  const key = `plate|${text}|${color}|${bg}|${w}|${h}`;
  if (geoCache.has(key)) {
    return new THREE.Mesh(geoCache.get(key), new THREE.MeshBasicMaterial({
      map: textTexture(text, color, bg), transparent: true, side: THREE.DoubleSide, depthWrite: false,
    }));
  }
  const geo = new THREE.PlaneGeometry(w, h);
  geoCache.set(key, geo);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    map: textTexture(text, color, bg), transparent: true, side: THREE.DoubleSide, depthWrite: false,
  }));
}

/* ------------------------------------------------------------------ materials */

const materialCache = new Map();

export function groundMaterial(color) {
  const key = `ground|${color}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshLambertMaterial({
      color, map: dotTexture, flatShading: true,
    }));
  }
  return materialCache.get(key);
}

export function concreteMaterial(color = 0xd9d3c3) {
  const key = `concrete|${color}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshLambertMaterial({
      color, map: dotTexture, flatShading: true,
    }));
  }
  return materialCache.get(key);
}

export function roadMaterial(horizontal = false) {
  const key = `road|${horizontal ? 'h' : 'v'}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshLambertMaterial({
      map: horizontal ? roadTexH : roadTexV,
      color: 0xffffff,
      flatShading: true,
    }));
  }
  return materialCache.get(key);
}

export function asphaltMaterial() {
  if (!materialCache.has('asphalt')) {
    materialCache.set('asphalt', new THREE.MeshLambertMaterial({ map: asphaltTex, color: 0xffffff }));
  }
  return materialCache.get('asphalt');
}

const ribbonCanvas = canvas(128, 256);
{
  const ctx = ribbonCanvas.getContext('2d');
  ctx.fillStyle = '#3d4043';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.07)';
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 2, 2);
  }
  ctx.fillStyle = 'rgba(240,236,214,.9)';
  ctx.fillRect(7, 0, 4, 256);
  ctx.fillRect(117, 0, 4, 256);
  ctx.fillStyle = 'rgba(245,232,178,.9)';
  ctx.fillRect(61, 14, 6, 86);
}
const ribbonTex = finishTexture(ribbonCanvas, [1, 1]);

export function roadRibbonMaterial() {
  if (!materialCache.has('ribbon')) {
    materialCache.set('ribbon', new THREE.MeshLambertMaterial({
      map: ribbonTex, color: 0xffffff, flatShading: true,
    }));
  }
  return materialCache.get('ribbon');
}

export function facadeMaterial(color) {
  const key = `facade|${color}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshLambertMaterial({
      color, map: facadeTex, flatShading: true,
    }));
  }
  return materialCache.get(key);
}

export const roofMaterial = mat(0x656a63);
export const darkMaterial = mat(0x202325);
export const chromeMaterial = mat(0xb8b8ad);
export const tyreMaterial = mat(0x17191a);
export const hubMaterial = mat(0x9fa199);
export const glassMaterial = mat(0x1e2a30);
export const headlightMaterial = new THREE.MeshBasicMaterial({ color: 0xfff2bd });
export const taillightMaterial = new THREE.MeshBasicMaterial({ color: 0xd83226 });
export const redLightMaterial = new THREE.MeshBasicMaterial({ color: 0xff2418 });
export const blueLightMaterial = new THREE.MeshBasicMaterial({ color: 0x2b7bff });
export const shadowMaterial = new THREE.MeshBasicMaterial({
  map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false,
});

const shadowGeo = new THREE.PlaneGeometry(1, 1);

export function addShadow(parent, w, d, opacity = 0.48) {
  const mesh = new THREE.Mesh(shadowGeo, shadowMaterial);
  mesh.rotation.x = -Math.PI / 2;
  mesh.scale.set(w, d, 1);
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  mesh.userData.shadow = true;
  parent.add(mesh);
  return mesh;
}

/* ------------------------------------------------------------------ cars */

function addWheels(group, r, width, inset, zFront, zRear) {
  const spinners = [];
  const front = [];
  const tireGeo = cylGeo(r, r, width, 10);
  const hubGeo = cylGeo(r * 0.5, r * 0.5, width + 0.03, 8);
  const positions = [
    [-inset, zFront, true],
    [inset, zFront, true],
    [-inset, zRear, false],
    [inset, zRear, false],
  ];
  for (const [x, z, isFront] of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(x, r, z);
    const spin = new THREE.Group();
    const tyre = new THREE.Mesh(tireGeo, tyreMaterial);
    tyre.rotation.z = Math.PI / 2;
    spin.add(tyre);
    const hub = new THREE.Mesh(hubGeo, hubMaterial);
    hub.rotation.z = Math.PI / 2;
    spin.add(hub);
    pivot.add(spin);
    group.add(pivot);
    spinners.push(spin);
    if (isFront) front.push(pivot);
  }
  group.userData.spinners = spinners;
  group.userData.frontPivots = front;
  return group;
}

export function updateCarWheels(group, speed, dt, steer = 0) {
  const spinners = group?.userData?.spinners;
  if (!spinners) return;
  const spin = (speed * dt) / 0.45;
  for (const s of spinners) s.rotation.x += spin;
  const fronts = group.userData.frontPivots || [];
  for (const p of fronts) p.rotation.y = steer * 0.42;
}

function addLightbar(group, y, z) {
  const base = addBox(group, 1.0, 0.1, 0.3, 0, y, z, darkMaterial);
  base.renderOrder = 2;
  const red = addBox(group, 0.3, 0.14, 0.22, -0.28, y + 0.1, z, redLightMaterial);
  const blue = addBox(group, 0.3, 0.14, 0.22, 0.28, y + 0.1, z, blueLightMaterial);
  red.renderOrder = 3;
  blue.renderOrder = 3;
  group.userData.lights = [red, blue];
}

function addPoliceTrim(group, bodyColor, accent, label) {
  const trim = mat(bodyColor);
  const white = mat(accent);
  addBox(group, 2.08, 0.2, 1.2, 0, 1.02, 1.4, trim);
  addBox(group, 2.08, 0.18, 1.0, 0, 1.01, -1.5, trim);
  addBox(group, 2.1, 0.34, 0.08, 0, 0.84, 1.98, darkMaterial);
  addBox(group, 2.1, 0.34, 0.08, 0, 0.84, -1.98, darkMaterial);
  addBox(group, 2.08, 0.28, 2.3, 0, 0.83, -0.1, white);
  addBox(group, 1.82, 0.09, 2.0, 0, 1.6, -0.12, white);
  const leftPlate = textPlane(label, '#ffffff', '#111111', 1.5, 0.34);
  leftPlate.rotation.y = -Math.PI / 2;
  leftPlate.position.set(-1.06, 0.87, -0.12);
  group.add(leftPlate);
  const rightPlate = textPlane(label, '#ffffff', '#111111', 1.5, 0.34);
  rightPlate.rotation.y = Math.PI / 2;
  rightPlate.position.set(1.06, 0.87, -0.12);
  group.add(rightPlate);
  addLightbar(group, 1.66, 0.15);
  addBox(group, 0.08, 1.0, 0.08, 0.72, 1.2, -1.2, darkMaterial);
  addBox(group, 0.5, 0.16, 0.2, 0, 0.48, 2.28, darkMaterial);
  addBox(group, 0.16, 0.3, 0.16, -0.68, 0.74, 2.22, darkMaterial);
  addBox(group, 0.16, 0.3, 0.16, 0.68, 0.74, 2.22, darkMaterial);
}

function buildSedan(group, color, accent, kind) {
  const body = mat(color);
  addBox(group, 2.05, 0.52, 4.3, 0, 0.76, 0, body);
  addBox(group, 2.0, 0.18, 1.15, 0, 1.01, 1.42, body);
  addBox(group, 2.0, 0.16, 0.95, 0, 1.0, -1.55, body);
  addBox(group, 1.76, 0.58, 1.95, 0, 1.24, -0.15, glassMaterial);
  addBox(group, 1.8, 0.1, 2.0, 0, 1.57, -0.15, body);
  addBox(group, 2.1, 0.18, 0.22, 0, 0.55, 2.2, darkMaterial);
  addBox(group, 2.1, 0.18, 0.22, 0, 0.55, -2.2, darkMaterial);
  addBox(group, 0.46, 0.16, 0.1, -0.62, 0.83, 2.19, headlightMaterial);
  addBox(group, 0.46, 0.16, 0.1, 0.62, 0.83, 2.19, headlightMaterial);
  addBox(group, 0.4, 0.14, 0.09, -0.66, 0.83, -2.19, taillightMaterial);
  addBox(group, 0.4, 0.14, 0.09, 0.66, 0.83, -2.19, taillightMaterial);
  addBox(group, 0.14, 0.2, 0.34, -1.02, 1.1, 0.35, darkMaterial);
  addBox(group, 0.14, 0.2, 0.34, 1.02, 1.1, 0.35, darkMaterial);
  addWheels(group, 0.45, 0.34, 1.0, 1.4, -1.38);
  if (kind === 'police') addPoliceTrim(group, 0x111417, 0xf7f4ea, 'POLICE');
  if (kind === 'swat') addPoliceTrim(group, 0x0c0f11, 0x111417, 'SWAT');
  if (kind === 'interceptor') {
    addBox(group, 2.08, 0.22, 2.7, 0, 0.84, -0.1, mat(0xf6f1e3));
    addBox(group, 2.09, 0.08, 2.5, 0, 0.98, -0.1, mat(0x20242a));
  }
}

function buildPickup(group, color, accent) {
  const body = mat(color);
  addBox(group, 2.08, 0.6, 4.6, 0, 0.8, 0, body);
  addBox(group, 1.98, 0.2, 1.25, 0, 1.06, 1.45, body);
  addBox(group, 1.72, 0.62, 1.45, 0, 1.35, 0.22, glassMaterial);
  addBox(group, 1.78, 0.1, 1.5, 0, 1.7, 0.22, body);
  addBox(group, 0.16, 0.44, 1.85, -0.97, 1.1, -1.38, body);
  addBox(group, 0.16, 0.44, 1.85, 0.97, 1.1, -1.38, body);
  addBox(group, 1.94, 0.16, 0.16, 0, 1.1, -2.28, body);
  addBox(group, 1.76, 0.09, 1.7, 0, 0.98, -1.36, darkMaterial);
  addBox(group, 2.12, 0.2, 0.24, 0, 0.55, 2.3, darkMaterial);
  addBox(group, 2.12, 0.2, 0.24, 0, 0.55, -2.34, darkMaterial);
  addBox(group, 0.48, 0.18, 0.1, -0.62, 0.86, 2.3, headlightMaterial);
  addBox(group, 0.48, 0.18, 0.1, 0.62, 0.86, 2.3, headlightMaterial);
  addBox(group, 0.38, 0.16, 0.09, -0.68, 0.9, -2.36, taillightMaterial);
  addBox(group, 0.38, 0.16, 0.09, 0.68, 0.9, -2.36, taillightMaterial);
  addBox(group, 0.13, 0.22, 0.32, -1.03, 1.12, 0.6, darkMaterial);
  addBox(group, 0.13, 0.22, 0.32, 1.03, 1.12, 0.6, darkMaterial);
  addWheels(group, 0.46, 0.35, 1.0, 1.5, -1.5);
}

function buildMuscle(group, color, accent) {
  const body = mat(color);
  addBox(group, 2.12, 0.5, 4.55, 0, 0.72, 0, body);
  addBox(group, 2.06, 0.16, 1.55, 0, 0.96, 1.35, body);
  addBox(group, 1.68, 0.52, 1.7, 0, 1.2, -0.2, glassMaterial);
  addBox(group, 1.74, 0.1, 1.78, 0, 1.51, -0.2, body);
  addBox(group, 0.52, 0.1, 1.55, 0, 1.05, 1.35, mat(accent));
  addBox(group, 0.52, 0.1, 1.7, 0, 1.57, -0.2, mat(accent));
  addBox(group, 0.46, 0.18, 0.4, 0, 1.13, 1.05, darkMaterial);
  addBox(group, 1.94, 0.08, 0.5, 0, 1.24, -2.12, mat(accent));
  addBox(group, 0.1, 0.3, 0.1, -0.7, 1.08, -2.18, darkMaterial);
  addBox(group, 0.1, 0.3, 0.1, 0.7, 1.08, -2.18, darkMaterial);
  addBox(group, 2.16, 0.18, 0.22, 0, 0.52, 2.28, darkMaterial);
  addBox(group, 2.16, 0.18, 0.22, 0, 0.52, -2.28, darkMaterial);
  addBox(group, 0.44, 0.16, 0.1, -0.64, 0.8, 2.29, headlightMaterial);
  addBox(group, 0.44, 0.16, 0.1, 0.64, 0.8, 2.29, headlightMaterial);
  addBox(group, 0.42, 0.14, 0.09, -0.68, 0.8, -2.29, taillightMaterial);
  addBox(group, 0.42, 0.14, 0.09, 0.68, 0.8, -2.29, taillightMaterial);
  addWheels(group, 0.48, 0.38, 1.02, 1.43, -1.42);
}

function buildSUV(group, color, accent, kind) {
  const body = mat(color);
  addBox(group, 2.18, 0.78, 4.5, 0, 0.88, 0, body);
  addBox(group, 1.92, 0.8, 2.55, 0, 1.55, -0.1, glassMaterial);
  addBox(group, 1.98, 0.12, 2.6, 0, 1.99, -0.1, body);
  addBox(group, 2.2, 0.22, 0.28, 0, 0.54, 2.3, darkMaterial);
  addBox(group, 2.2, 0.22, 0.28, 0, 0.54, -2.3, darkMaterial);
  addBox(group, 0.5, 0.2, 0.1, -0.68, 0.95, 2.3, headlightMaterial);
  addBox(group, 0.5, 0.2, 0.1, 0.68, 0.95, 2.3, headlightMaterial);
  addBox(group, 0.4, 0.16, 0.09, -0.72, 0.95, -2.3, taillightMaterial);
  addBox(group, 0.4, 0.16, 0.09, 0.72, 0.95, -2.3, taillightMaterial);
  addBox(group, 0.08, 0.08, 2.2, -0.65, 2.1, -0.1, darkMaterial);
  addBox(group, 0.08, 0.08, 2.2, 0.65, 2.1, -0.1, darkMaterial);
  addBox(group, 1.8, 0.07, 0.3, 0, 2.1, -1.02, darkMaterial);
  addWheels(group, 0.55, 0.4, 1.04, 1.42, -1.42);
  if (kind === 'swat' || kind === 'army') {
    addLightbar(group, 2.04, 0.1);
    if (kind === 'army') {
      group.userData.lights = [];
      const star = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ color: 0xf4efd8 }));
      star.rotation.x = -Math.PI / 2;
      star.position.set(0, 1.04, 1.4);
      star.scale.setScalar(0.42);
      group.add(star);
    }
    const label = kind === 'swat' ? 'SWAT' : 'ARMY';
    const left = textPlane(label, '#f4f2e8', '#101314', 1.2, 0.3);
    left.rotation.y = -Math.PI / 2;
    left.position.set(-1.1, 1.0, -0.2);
    group.add(left);
    const right = textPlane(label, '#f4f2e8', '#101314', 1.2, 0.3);
    right.rotation.y = Math.PI / 2;
    right.position.set(1.1, 1.0, -0.2);
    group.add(right);
  }
}

function buildTank(group, color, accent) {
  const body = mat(color);
  const trim = mat(accent || 0x3f4a37);
  addBox(group, 2.0, 0.7, 3.8, 0, 0.85, 0, body);
  addBox(group, 0.65, 0.85, 4.3, -1.15, 0.5, 0, darkMaterial);
  addBox(group, 0.65, 0.85, 4.3, 1.15, 0.5, 0, darkMaterial);
  addBox(group, 1.7, 0.55, 1.7, 0, 1.45, -0.1, body);
  addBox(group, 0.5, 0.5, 0.5, 0, 1.9, -0.1, trim);
  const barrel = addCylinder(group, 0.11, 0.13, 2.8, 0, 1.5, 1.55, trim, 8);
  barrel.rotation.x = Math.PI / 2;
  addWheels(group, 0.55, 0.4, 1.3, 1.35, -1.35);
  group.userData.isTank = true;
}

function buildRally(group, color, accent) {
  const body = mat(color);
  const stripe = mat(accent);
  addBox(group, 1.9, 0.5, 3.9, 0, 0.82, 0, body);
  addBox(group, 1.84, 0.16, 1.35, 0, 1.08, 1.15, body);
  addBox(group, 0.5, 0.1, 1.9, 0, 1.1, -0.05, stripe);
  addBox(group, 1.56, 0.56, 1.55, 0, 1.3, -0.35, glassMaterial);
  addBox(group, 1.62, 0.1, 1.62, 0, 1.6, -0.35, body);
  addBox(group, 0.95, 0.14, 0.42, 0, 1.68, 0.15, mat(0x252b2e));
  addBox(group, 1.96, 0.16, 0.2, 0, 0.58, 1.96, darkMaterial);
  addBox(group, 1.96, 0.16, 0.2, 0, 0.58, -1.96, darkMaterial);
  addBox(group, 0.44, 0.16, 0.1, -0.58, 0.9, 1.97, headlightMaterial);
  addBox(group, 0.44, 0.16, 0.1, 0.58, 0.9, 1.97, headlightMaterial);
  addBox(group, 0.38, 0.14, 0.09, -0.6, 0.9, -1.97, taillightMaterial);
  addBox(group, 0.38, 0.14, 0.09, 0.6, 0.9, -1.97, taillightMaterial);
  addBox(group, 0.34, 0.32, 0.12, 0, 1.18, -1.72, mat(0xf7f2e0));
  addWheels(group, 0.52, 0.36, 1.0, 1.32, -1.32);
}

function buildMonster(group, color, accent) {
  const body = mat(color);
  const cage = mat(accent);
  addBox(group, 2.2, 0.62, 4.2, 0, 1.28, 0, body);
  addBox(group, 2.0, 0.2, 1.4, 0, 1.62, 1.2, body);
  addBox(group, 1.72, 0.62, 1.7, 0, 1.78, -0.3, glassMaterial);
  addBox(group, 1.78, 0.12, 1.78, 0, 2.13, -0.3, cage);
  addBox(group, 0.1, 0.66, 0.1, -0.72, 2.2, 0.6, cage);
  addBox(group, 0.1, 0.66, 0.1, 0.72, 2.2, 0.6, cage);
  addBox(group, 0.1, 0.66, 0.1, -0.72, 2.2, -1.1, cage);
  addBox(group, 0.1, 0.66, 0.1, 0.72, 2.2, -1.1, cage);
  addBox(group, 1.6, 0.1, 0.1, 0, 2.5, 0.6, cage);
  addBox(group, 0.26, 0.9, 0.26, -1.24, 0.8, 1.1, darkMaterial);
  addBox(group, 0.26, 0.9, 0.26, 1.24, 0.8, 1.1, darkMaterial);
  addBox(group, 0.26, 0.9, 0.26, -1.24, 0.8, -1.1, darkMaterial);
  addBox(group, 0.26, 0.9, 0.26, 1.24, 0.8, -1.1, darkMaterial);
  addBox(group, 2.24, 0.18, 0.24, 0, 0.9, 2.12, darkMaterial);
  addBox(group, 2.24, 0.18, 0.24, 0, 0.9, -2.12, darkMaterial);
  addBox(group, 0.5, 0.18, 0.1, -0.64, 1.18, 2.13, headlightMaterial);
  addBox(group, 0.5, 0.18, 0.1, 0.64, 1.18, 2.13, headlightMaterial);
  addBox(group, 0.4, 0.16, 0.09, -0.68, 1.18, -2.13, taillightMaterial);
  addBox(group, 0.4, 0.16, 0.09, 0.68, 1.18, -2.13, taillightMaterial);
  addWheels(group, 0.78, 0.58, 1.16, 1.32, -1.32);
}

function buildBus(group, color, accent) {
  const body = mat(color);
  const trim = mat(accent || 0x243037);
  addBox(group, 2.34, 1.55, 6.6, 0, 1.24, 0, body);
  addBox(group, 2.4, 0.4, 6.4, 0, 0.62, 0, trim);
  addBox(group, 2.3, 0.56, 0.08, 0, 1.62, 3.3, glassMaterial);
  addBox(group, 1.98, 0.52, 0.12, 0, 1.7, 3.31, glassMaterial);
  addBox(group, 0.08, 0.62, 5.6, -1.18, 1.62, -0.25, glassMaterial);
  addBox(group, 0.08, 0.62, 5.6, 1.18, 1.62, -0.25, glassMaterial);
  addBox(group, 2.38, 0.1, 6.62, 0, 2.06, 0, trim);
  addBox(group, 0.16, 1.1, 0.9, -1.2, 1.3, 2.2, mat(0x1c2226));
  addBox(group, 0.6, 0.3, 0.1, 0, 2.18, 3.24, mat(0x1a1a1a));
  addBox(group, 0.46, 0.18, 0.1, -0.7, 0.9, 3.31, headlightMaterial);
  addBox(group, 0.46, 0.18, 0.1, 0.7, 0.9, 3.31, headlightMaterial);
  addBox(group, 0.42, 0.18, 0.09, -0.72, 0.94, -3.31, taillightMaterial);
  addBox(group, 0.42, 0.18, 0.09, 0.72, 0.94, -3.31, taillightMaterial);
  addWheels(group, 0.54, 0.4, 1.12, 2.2, -2.2);
}

export function buildCarModel(kind = 'sedan', color = 0xffffff, accent = 0x222222) {
  const group = new THREE.Group();
  group.userData.kind = kind;
  group.userData.lights = [];
  const shadowSize = kind === 'bus' ? [8.2, 4.6] : kind === 'monster' || kind === 'tank' ? [6.2, 4.2] : [5.3, 3.2];
  addShadow(group, shadowSize[0], shadowSize[1], 0.45);
  if (kind === 'tank') buildTank(group, color, accent);
  else if (kind === 'pickup') buildPickup(group, color, accent);
  else if (kind === 'muscle') buildMuscle(group, color, accent);
  else if (kind === 'rally') buildRally(group, color, accent);
  else if (kind === 'monster') buildMonster(group, color, accent);
  else if (kind === 'bus') buildBus(group, color, accent);
  else if (kind === 'suv') buildSUV(group, color, accent, 'suv');
  else if (kind === 'swat') buildSUV(group, color, accent, 'swat');
  else if (kind === 'army') buildSUV(group, color, accent, 'army');
  else if (kind === 'police' || kind === 'interceptor' || kind === 'sedan') {
    buildSedan(group, kind === 'sedan' ? color : (kind === 'police' ? 0xf7f4ea : color), accent, kind);
  } else {
    buildSedan(group, color, accent, 'sedan');
  }
  return group;
}

export function buildPersonModel(jacket = 0xf2b52b) {
  const group = new THREE.Group();
  addShadow(group, 1.6, 1.15, 0.42);
  const skin = mat(0xe6b184);
  const top = mat(jacket);
  const pants = mat(0x26303c);
  const shoe = mat(0x15171a);
  const cap = mat(0x22252a);
  addBox(group, 0.7, 0.8, 0.42, 0, 1.25, 0, top);
  addBox(group, 0.56, 0.2, 0.4, 0, 0.86, 0, pants);
  addBox(group, 0.55, 0.08, 0.45, 0, 1.68, 0, mat(0x1b1e22));
  addBox(group, 0.5, 0.5, 0.48, 0, 1.9, 0, skin);
  addBox(group, 0.54, 0.14, 0.5, 0, 2.15, 0, cap);
  addBox(group, 0.36, 0.06, 0.5, 0, 2.08, 0.06, cap);
  const arms = [];
  const legs = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.45, 1.52, 0);
    group.add(arm);
    addBox(arm, 0.19, 0.62, 0.22, 0, -0.31, 0, top);
    addBox(arm, 0.16, 0.2, 0.2, 0, -0.66, 0, skin);
    arms.push(arm);

    const leg = new THREE.Group();
    leg.position.set(side * 0.18, 0.86, 0);
    group.add(leg);
    addBox(leg, 0.24, 0.66, 0.28, 0, -0.33, 0, pants);
    addBox(leg, 0.26, 0.15, 0.38, 0, -0.68, 0.08, shoe);
    legs.push(leg);
  }
  group.userData.limbs = { arms, legs };
  group.userData.radius = 0.5;
  return group;
}

export function buildHelicopterModel(bodyColor = 0xe0a23b, accent = 0x24282c) {
  const group = new THREE.Group();
  group.userData.kind = 'heli';
  const shadow = addShadow(group, 8, 8, 0.4);
  const body = mat(bodyColor);
  const trim = mat(accent);
  const dark = mat(0x23262a);

  addBox(group, 0.24, 0.16, 4.6, -1.08, 0.3, 0.1, trim);
  addBox(group, 0.24, 0.16, 4.6, 1.08, 0.3, 0.1, trim);
  for (const x of [-1.08, 1.08]) {
    addBox(group, 0.13, 0.72, 0.13, x, 0.68, 1.35, trim);
    addBox(group, 0.13, 0.72, 0.13, x, 0.68, -1.15, trim);
  }

  addBox(group, 2.5, 1.2, 3.7, 0, 1.62, 0, body);
  addBox(group, 1.5, 0.72, 0.8, 0, 1.5, 2.0, body);
  addBox(group, 1.2, 0.5, 0.24, 0, 1.68, 2.4, glassMaterial);
  addBox(group, 2.1, 0.56, 1.7, 0, 2.08, 0.45, glassMaterial);
  addBox(group, 2.16, 0.14, 1.82, 0, 2.4, 0.45, body);
  addBox(group, 0.08, 0.5, 1.5, -1.27, 1.7, 0.35, glassMaterial);
  addBox(group, 0.08, 0.5, 1.5, 1.27, 1.7, 0.35, glassMaterial);
  addBox(group, 2.54, 0.18, 3.4, 0, 1.48, 0, trim);

  addBox(group, 0.34, 0.42, 3.5, 0, 1.98, -3.45, body);
  addBox(group, 0.4, 0.5, 1.1, 0, 1.85, -1.85, body);
  addBox(group, 0.12, 1.15, 0.7, 0, 2.45, -5.0, trim);
  addBox(group, 0.12, 0.34, 1.1, 0, 1.98, -4.9, trim);

  const rotor = new THREE.Group();
  rotor.position.set(0, 2.72, 0);
  addBox(rotor, 9.6, 0.07, 0.3, 0, 0, 0, dark);
  addBox(rotor, 0.3, 0.07, 9.6, 0, 0, 0, dark);
  addBox(rotor, 0.16, 0.34, 0.16, 0, -0.2, 0, trim);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(4.8, 20),
    new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.01;
  rotor.add(disc);
  group.add(rotor);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.24, 2.45, -5.0);
  addBox(tailRotor, 0.08, 1.5, 0.14, 0, 0, 0, dark);
  addBox(tailRotor, 0.08, 0.14, 1.5, 0, 0, 0, dark);
  group.add(tailRotor);

  group.userData.rotor = rotor;
  group.userData.tailRotor = tailRotor;
  group.userData.shadowMesh = shadow;
  group.userData.radius = 2.6;
  return group;
}

/* ------------------------------------------------------------------ world props */

const icoGeo = new THREE.IcosahedronGeometry(1, 0);
const dodecaGeo = new THREE.DodecahedronGeometry(1, 0);
const coneGeo = new THREE.ConeGeometry(1, 3, 7);

export function createTree(scale = 1, type = 'round') {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(cylGeo(0.26, 0.32, 2.1, 6), mat(0x6d4b2d));
  trunk.position.y = 1.05;
  group.add(trunk);
  const greenA = mat(type === 'pine' ? 0x2f7b44 : 0x4f9d47);
  const greenB = mat(type === 'pine' ? 0x286a3b : 0x3d8539);
  if (type === 'pine') {
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(coneGeo, i % 2 ? greenA : greenB);
      const s = 1 - i * 0.24;
      cone.scale.set(1.1 * s, 1.15 * s, 1.1 * s);
      cone.position.y = 2.2 + i * 1.15;
      group.add(cone);
    }
  } else {
    const crownA = new THREE.Mesh(icoGeo, greenA);
    crownA.scale.set(1.7, 1.35, 1.7);
    crownA.position.y = 2.9;
    group.add(crownA);
    const crownB = new THREE.Mesh(icoGeo, greenB);
    crownB.scale.set(1.15, 1.05, 1.15);
    crownB.position.set(0.7, 3.55, -0.35);
    group.add(crownB);
    const crownC = new THREE.Mesh(icoGeo, greenA);
    crownC.scale.set(0.85, 0.8, 0.85);
    crownC.position.set(-0.75, 3.3, 0.45);
    group.add(crownC);
  }
  group.scale.setScalar(scale);
  group.userData.radius = 1.25 * scale;
  group.userData.height = (type === 'pine' ? 5.3 : 4.4) * scale;
  addShadow(group, 4.2, 4.2, 0.24);
  return group;
}

export function createBush(scale = 1) {
  const group = new THREE.Group();
  const a = new THREE.Mesh(icoGeo, mat(0x458f3e));
  a.scale.set(1.15, 0.9, 1.15);
  a.position.y = 0.75;
  group.add(a);
  const b = new THREE.Mesh(icoGeo, mat(0x357c33));
  b.scale.set(0.8, 0.7, 0.8);
  b.position.set(0.65, 0.6, -0.2);
  group.add(b);
  group.scale.setScalar(scale);
  group.userData.radius = 1.05 * scale;
  addShadow(group, 2.7, 2.3, 0.2);
  return group;
}

export function createRock(scale = 1) {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(dodecaGeo, mat(0x9c9a8d));
  mesh.scale.set(1.4 * scale, 0.9 * scale, 1.15 * scale);
  mesh.position.y = 0.65 * scale;
  mesh.rotation.set(0.2, Math.random() * 3, 0.1);
  group.add(mesh);
  const dark = new THREE.Mesh(dodecaGeo, mat(0x7b7a70));
  dark.scale.set(0.65 * scale, 0.5 * scale, 0.55 * scale);
  dark.position.set(0.8 * scale, 0.35 * scale, 0.3 * scale);
  group.add(dark);
  group.userData.radius = 1.3 * scale;
  addShadow(group, 3.6 * scale, 3 * scale, 0.25);
  return group;
}

export function createCactus(scale = 1) {
  const group = new THREE.Group();
  const green = mat(0x3a8a4c);
  const trunk = new THREE.Mesh(cylGeo(0.34, 0.4, 2.9, 7), green);
  trunk.position.y = 1.45;
  group.add(trunk);
  const armA = new THREE.Mesh(cylGeo(0.2, 0.24, 1.0, 6), green);
  armA.position.set(-0.58, 1.7, 0);
  armA.rotation.z = -0.9;
  group.add(armA);
  const armB = new THREE.Mesh(cylGeo(0.2, 0.24, 1.5, 6), green);
  armB.position.set(-0.65, 2.1, 0);
  group.add(armB);
  const armC = new THREE.Mesh(cylGeo(0.18, 0.22, 0.9, 6), green);
  armC.position.set(0.55, 1.4, 0);
  armC.rotation.z = 1.0;
  group.add(armC);
  group.scale.setScalar(scale);
  group.userData.radius = 0.8 * scale;
  addShadow(group, 2.2 * scale, 1.8 * scale, 0.2);
  return group;
}

export function createFencePanel() {
  const geo = new THREE.PlaneGeometry(2.6, 1.25);
  const material = new THREE.MeshBasicMaterial({
    map: picketTex, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = 0.63;
  return mesh;
}

export function createBarrel(color = 0xc7422f) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(cylGeo(0.52, 0.52, 1.25, 10), mat(color));
  body.position.y = 0.63;
  group.add(body);
  const ring = new THREE.Mesh(cylGeo(0.55, 0.55, 0.12, 10), mat(0x3a3a35));
  ring.position.y = 0.95;
  group.add(ring);
  const ring2 = new THREE.Mesh(cylGeo(0.55, 0.55, 0.12, 10), mat(0x3a3a35));
  ring2.position.y = 0.3;
  group.add(ring2);
  group.userData.radius = 0.62;
  return group;
}

export function createHouse() {
  const group = new THREE.Group();
  const wall = mat(0xf0e3c4);
  addBox(group, 12, 6.5, 13, 0, 3.25, 0, wall);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(8.6, 4.2, 4), mat(0xa94d38));
  roof.position.y = 8.55;
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 1.06;
  group.add(roof);
  addBox(group, 1.7, 3.2, 0.18, 0, 1.6, 6.56, mat(0x654b34));
  addBox(group, 1.3, 1.1, 0.12, -3.6, 4.2, 6.56, mat(0x263a40));
  addBox(group, 1.3, 1.1, 0.12, 3.6, 4.2, 6.56, mat(0x263a40));
  addBox(group, 1.3, 1.0, 0.12, 0, 4.4, -6.56, mat(0x263a40));
  group.userData.hw = 6;
  group.userData.hd = 6.5;
  addShadow(group, 15, 16, 0.22);
  return group;
}

export function createBill() {
  const group = new THREE.Group();
  const geo = new THREE.PlaneGeometry(1.8, 1.05);
  const material = new THREE.MeshBasicMaterial({
    map: billTex, side: THREE.DoubleSide, transparent: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = 1.15;
  group.add(mesh);
  const edge = addBox(group, 1.52, 0.9, 0.05, 0, 1.15, 0, mat(0x2a7a2d));
  edge.visible = false;
  group.userData.board = mesh;
  return group;
}

export const starGeo = (() => {
  const shape = new THREE.Shape();
  const points = 5;
  const outer = 1;
  const inner = 0.44;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
})();

export function createStarPickup() {
  const group = new THREE.Group();
  const back = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({
    color: 0xfff6d6, side: THREE.DoubleSide, depthWrite: false,
  }));
  back.scale.setScalar(1.28);
  back.rotation.x = -Math.PI / 2;
  back.position.y = 0.07;
  group.add(back);
  const gold = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({
    color: 0xffd23f, side: THREE.DoubleSide, depthWrite: false,
  }));
  gold.rotation.x = -Math.PI / 2;
  gold.position.y = 0.085;
  group.add(gold);
  group.userData.board = gold;
  return group;
}

export function createHealthPickup() {
  const group = new THREE.Group();
  addBox(group, 1.15, 0.8, 0.35, 0, 1.05, 0, mat(0x3ea34b));
  addBox(group, 0.72, 0.18, 0.38, 0, 1.05, 0, mat(0xf7fbef));
  addBox(group, 0.18, 0.7, 0.38, 0, 1.05, 0, mat(0xf7fbef));
  group.userData.radius = 1.2;
  return group;
}

export function createShieldPickup() {
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 1.02, 20),
    new THREE.MeshBasicMaterial({
      color: 0x6fe6ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  group.add(ring);
  const disc = new THREE.Mesh(cylGeo(0.62, 0.62, 0.2, 6), mat(0x2fb9dd));
  disc.position.y = 0.72;
  group.add(disc);
  const inner = new THREE.Mesh(cylGeo(0.36, 0.36, 0.26, 6), mat(0xd6f9ff));
  inner.position.y = 0.76;
  group.add(inner);
  group.userData.board = disc;
  group.userData.radius = 1.2;
  return group;
}
