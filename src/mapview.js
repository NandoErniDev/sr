import { player, cops, traffic, airCops, blocks, BLOCK } from './state.js';
import { HELIPAD, helipadReady } from './helipad.js';
import { paintRoads, roadSeed } from './roads.js';
import { biomeFor } from './biomes.js';

const SIZE = 1000;
const RANGE = 300;

const BIOME_FILL = {
  city: '#354a2b',
  grass: '#3b5128',
  desert: '#4a4530',
  field: '#42552d',
};

let canvas = null;
let ctx = null;

function init() {
  if (ctx) return true;
  canvas = document.getElementById('citymap');
  if (!canvas) return false;
  canvas.width = SIZE;
  canvas.height = SIZE;
  ctx = canvas.getContext('2d');
  return !!ctx;
}

export function drawCityMap() {
  if (!init()) return;
  const c = ctx;
  const half = SIZE / 2;
  const k = (half - 44) / RANGE;
  const sx = (x) => half + (x - player.x) * k;
  const sz = (z) => half + (z - player.z) * k;
  const visible = (x, z, pad = 0) => Math.abs(x - player.x) < RANGE + pad && Math.abs(z - player.z) < RANGE + pad;

  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, SIZE, SIZE);
  c.fillStyle = '#2f4326';
  c.fillRect(0, 0, SIZE, SIZE);

  // Stadtboden auch ausserhalb der geladenen Bloecke, damit die Karte
  // nicht wie ein abgeschnittenes Rechteck aussieht.
  const pcx = Math.round(player.x / BLOCK);
  const pcz = Math.round(player.z / BLOCK);
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      const cx = pcx + dx;
      const cz = pcz + dz;
      c.fillStyle = BIOME_FILL[biomeFor(cx, cz)] || BIOME_FILL.grass;
      c.fillRect(sx(cx * BLOCK), sz(cz * BLOCK), BLOCK * k + 0.7, BLOCK * k + 0.7);
    }
  }

  // Gebaeude aus den geladenen Stadtteilen.
  c.fillStyle = 'rgba(19, 23, 17, 0.78)';
  for (const block of blocks.values()) {
    const bx = block.cx * BLOCK;
    const bz = block.cz * BLOCK;
    if (!visible(bx + BLOCK / 2, bz + BLOCK / 2, BLOCK)) continue;
    for (const col of block.colliders) {
      if (col.kind !== 'building' || col.hw == null) continue;
      c.fillRect(sx(col.x - col.hw), sz(col.z - col.hd), col.hw * 2 * k, col.hd * 2 * k);
    }
  }

  // Das echte, zufaellige Strassennetz.
  paintRoads(c, sx, sz, k, true);

  // Pickups.
  for (const block of blocks.values()) {
    for (const p of block.pickups) {
      if (p.taken || !visible(p.x, p.z)) continue;
      c.fillStyle = p.type === 'bill' ? '#ffd23f'
        : p.type === 'health' ? '#66e06a'
          : p.type === 'shield' ? '#5fe6ff' : '#fff3b0';
      c.beginPath();
      c.arc(sx(p.x), sz(p.z), p.type === 'bill' ? 3.2 : 4.6, 0, Math.PI * 2);
      c.fill();
    }
  }

  // Helipad.
  if (visible(HELIPAD.x, HELIPAD.z, 20)) {
    c.fillStyle = helipadReady() ? '#ffd23f' : 'rgba(255, 210, 63, 0.35)';
    c.beginPath();
    c.arc(sx(HELIPAD.x), sz(HELIPAD.z), 14, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#171a15';
    c.font = 'bold 18px Arial';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('H', sx(HELIPAD.x), sz(HELIPAD.z) + 1);
  }

  // Verkehr.
  c.fillStyle = 'rgba(230, 228, 210, 0.7)';
  for (const car of traffic) {
    if (!visible(car.x, car.z)) continue;
    c.fillRect(sx(car.x) - 2.2, sz(car.z) - 2.2, 4.4, 4.4);
  }

  // Polizei.
  for (const cop of cops) {
    if (cop.dead || !visible(cop.x, cop.z)) continue;
    c.fillStyle = cop.type === 'tank' ? '#ff9330' : '#ff4a3d';
    c.beginPath();
    c.arc(sx(cop.x), sz(cop.z), cop.type === 'tank' ? 7 : 5, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = 'rgba(20,20,20,.8)';
    c.lineWidth = 1.5;
    c.stroke();
  }
  for (const cop of airCops) {
    if (!visible(cop.x, cop.z)) continue;
    c.strokeStyle = '#ff4a3d';
    c.lineWidth = 2.4;
    c.beginPath();
    c.arc(sx(cop.x), sz(cop.z), 8, 0, Math.PI * 2);
    c.stroke();
  }

  // Spielerpfeil.
  c.save();
  c.translate(sx(player.x), sz(player.z));
  c.rotate(Math.atan2(Math.cos(player.yaw), Math.sin(player.yaw)));
  c.fillStyle = '#ffffff';
  c.strokeStyle = '#121212';
  c.lineWidth = 2.4;
  c.beginPath();
  c.moveTo(14, 0);
  c.lineTo(-9, 9);
  c.lineTo(-5, 0);
  c.lineTo(-9, -9);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();

  // Kompass und Massstab.
  c.fillStyle = 'rgba(255,248,231,.85)';
  c.font = 'bold 20px Arial';
  c.textAlign = 'center';
  c.fillText('N', half, 28);
  c.beginPath();
  c.moveTo(half, 34);
  c.lineTo(half - 7, 50);
  c.lineTo(half + 7, 50);
  c.closePath();
  c.fill();

  const bar = 100 * k;
  c.strokeStyle = 'rgba(255,248,231,.8)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(30, SIZE - 30);
  c.lineTo(30 + bar, SIZE - 30);
  c.moveTo(30, SIZE - 36);
  c.lineTo(30, SIZE - 24);
  c.moveTo(30 + bar, SIZE - 36);
  c.lineTo(30 + bar, SIZE - 24);
  c.stroke();
  c.fillStyle = 'rgba(255,248,231,.85)';
  c.font = 'bold 15px Arial';
  c.textAlign = 'left';
  c.fillText('100 m', 34, SIZE - 42);

  const seedEl = document.getElementById('mapSeed');
  if (seedEl) seedEl.textContent = `STADT-NR. ${String(roadSeed()).slice(-5).padStart(5, '0')}`;
}
