import { player, cops, traffic, airCops, blocks, BLOCK, ROAD_W } from './state.js';
import { HELIPAD, helipadReady } from './helipad.js';

const SIZE = 180;
const RANGE = 96;

let canvas = null;
let ctx = null;
let dpr = 1;
let timer = 0;

export function initMinimap() {
  canvas = document.getElementById('minimap');
  if (!canvas) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(SIZE * dpr);
  canvas.height = Math.round(SIZE * dpr);
  ctx = canvas.getContext('2d');
}

export function updateMinimap(dt) {
  if (!ctx) return;
  timer -= dt;
  if (timer > 0) return;
  timer = 0.08;

  const c = ctx;
  const half = SIZE / 2;
  const k = (half - 7) / RANGE;
  const sx = (x) => half + (x - player.x) * k;
  const sz = (z) => half + (z - player.z) * k;
  const near = (x, z) => (x - player.x) ** 2 + (z - player.z) ** 2 < RANGE * RANGE;

  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, SIZE, SIZE);
  c.save();
  c.beginPath();
  c.arc(half, half, half - 2, 0, Math.PI * 2);
  c.clip();

  c.fillStyle = '#22301d';
  c.fillRect(0, 0, SIZE, SIZE);

  for (const block of blocks.values()) {
    const bx = block.cx * BLOCK;
    const bz = block.cz * BLOCK;
    if (bx + BLOCK < player.x - RANGE || bx > player.x + RANGE) continue;
    if (bz + BLOCK < player.z - RANGE || bz > player.z + RANGE) continue;
    c.fillStyle = block.biome === 'desert'
      ? '#4a4530'
      : block.biome === 'field' ? '#42552d' : '#354a2b';
    c.fillRect(sx(bx), sz(bz), BLOCK * k, BLOCK * k);
    c.fillStyle = 'rgba(0, 0, 0, 0.2)';
    for (const col of block.colliders) {
      if (col.dead || col.kind !== 'building' || col.hw == null) continue;
      c.fillRect(sx(col.x - col.hw), sz(col.z - col.hd), col.hw * 2 * k, col.hd * 2 * k);
    }
  }

  c.fillStyle = '#686c63';
  const roadW = Math.max(4, ROAD_W * k);
  const gx0 = Math.floor((player.x - RANGE) / BLOCK) * BLOCK;
  const gz0 = Math.floor((player.z - RANGE) / BLOCK) * BLOCK;
  for (let gx = gx0; gx <= player.x + RANGE + BLOCK; gx += BLOCK) {
    c.fillRect(sx(gx) - roadW / 2, 0, roadW, SIZE);
  }
  for (let gz = gz0; gz <= player.z + RANGE + BLOCK; gz += BLOCK) {
    c.fillRect(0, sz(gz) - roadW / 2, SIZE, roadW);
  }

  for (const block of blocks.values()) {
    for (const p of block.pickups) {
      if (p.taken || !near(p.x, p.z)) continue;
      c.fillStyle = p.type === 'bill' ? '#ffd23f'
        : p.type === 'health' ? '#66e06a'
          : p.type === 'shield' ? '#5fe6ff' : '#fff3b0';
      c.beginPath();
      c.arc(sx(p.x), sz(p.z), p.type === 'bill' ? 1.4 : 2.2, 0, Math.PI * 2);
      c.fill();
    }
  }

  c.fillStyle = '#c8d0ca';
  for (const car of traffic) {
    if (!near(car.x, car.z)) continue;
    c.fillRect(sx(car.x) - 1.6, sz(car.z) - 1.6, 3.2, 3.2);
  }

  const pulse = 1 + Math.sin(performance.now() * 0.007) * 0.18;
  for (const cop of cops) {
    if (cop.dead || !near(cop.x, cop.z)) continue;
    c.fillStyle = cop.type === 'tank' ? '#ff9330' : '#ff4436';
    c.beginPath();
    c.arc(sx(cop.x), sz(cop.z), (cop.type === 'tank' ? 3.6 : 2.5) * pulse, 0, Math.PI * 2);
    c.fill();
  }

  for (const cop of airCops) {
    if (!near(cop.x, cop.z)) continue;
    c.fillStyle = '#ff4436';
    c.beginPath();
    c.arc(sx(cop.x), sz(cop.z), 4.4 * pulse, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#fff3b0';
    c.lineWidth = 1.4;
    c.stroke();
  }

  if (near(HELIPAD.x, HELIPAD.z)) {
    c.fillStyle = helipadReady() ? '#ffd23f' : 'rgba(255, 210, 63, 0.38)';
    c.beginPath();
    c.arc(sx(HELIPAD.x), sz(HELIPAD.z), 7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#1a1a1a';
    c.font = 'bold 9px Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('H', sx(HELIPAD.x), sz(HELIPAD.z) + 0.5);
  }

  c.save();
  c.translate(half, half);
  c.rotate(Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw)));
  c.fillStyle = '#ffffff';
  c.strokeStyle = 'rgba(0, 0, 0, 0.65)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(5.4, 0);
  c.lineTo(-3.6, 3.4);
  c.lineTo(-3.6, -3.4);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();

  c.restore();

  const dx = HELIPAD.x - player.x;
  const dz = HELIPAD.z - player.z;
  if (Math.hypot(dx, dz) > RANGE * 0.9) {
    const a = Math.atan2(dz, dx);
    const mx = half + Math.cos(a) * (half - 16);
    const my = half + Math.sin(a) * (half - 16);
    c.fillStyle = 'rgba(255, 210, 63, 0.92)';
    c.beginPath();
    c.arc(mx, my, 7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#1a1a1a';
    c.font = 'bold 9px Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('H', mx, my + 0.5);
  }

  c.strokeStyle = 'rgba(255, 248, 231, 0.34)';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(half, half, half - 3, 0, Math.PI * 2);
  c.stroke();
}