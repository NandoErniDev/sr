import { THREE, BLOCK, ROAD_W, world, hash2, mulberry32 } from './state.js';
import { HELIPAD } from './helipad.js';
import { roadRibbonMaterial } from './models.js';

/*
  Das Strassennetz ist pro Run zufaellig:
  - gewellte Nord-Sued- und Ost-West-Strassen (kein starres Raster)
  - gebogene Verbindungsstrassen pro 3x3-Bezirk (S-Kurven, Ecken, Diagonalen)
  Die Geometrie ist pro Seed und Koordinate deterministisch, damit Bloecke
  beim Nachladen immer dieselben Strassen sehen.
*/

const TILE = BLOCK * 3;
const SAMPLE = 18;
const CONNECTOR_WIDTH = ROAD_W;

let activePaths = [];
const connectorCache = new Map();

export function setRoadSeed(seed) {
  world.seed = (Number(seed) >>> 0) || 1;
  connectorCache.clear();
  activePaths = [];
}

export function roadSeed() {
  return world.seed;
}

export function nextRoadSeed() {
  return (Math.random() * 0x100000000) >>> 0;
}

function phase(line, salt) {
  return (hash2(line, 0, world.seed ^ salt) / 4294967296) * Math.PI * 2;
}

export function verticalCenterX(z, line) {
  const p = phase(line, 0x51ed);
  return line * BLOCK
    + Math.sin(z / 137 + p) * 4.6
    + Math.sin(z / 53 + p * 1.7) * 1.9;
}

export function horizontalCenterZ(x, line) {
  const p = phase(line, 0x7f3a);
  return line * BLOCK
    + Math.sin(x / 149 + p) * 4.4
    + Math.sin(x / 61 + p * 1.9) * 1.7;
}

function pointSegmentDist2(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len = dx * dx + dz * dz;
  let t = len > 0 ? ((px - ax) * dx + (pz - az) * dz) / len : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const nx = ax + dx * t;
  const nz = az + dz * t;
  return (px - nx) ** 2 + (pz - nz) ** 2;
}

function pathNearPoint(points, x, z, radius) {
  const r2 = radius * radius;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (pointSegmentDist2(x, z, a.x, a.z, b.x, b.z) < r2) return true;
  }
  return false;
}

function bezier(p0, p1, p2, p3, steps = 30) {
  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    points.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      z: u * u * u * p0.z + 3 * u * u * t * p1.z + 3 * u * t * t * p2.z + t * t * t * p3.z,
    });
  }
  return points;
}

function connectorFor(sx, sz) {
  const key = `${sx},${sz}`;
  if (connectorCache.has(key)) return connectorCache.get(key);
  // Der Start-Bezirk bekommt immer eine Kurve, damit jeder Run sichtbar anders ist.
  const forced = sx === 0 && sz === 0;
  const rng = mulberry32(hash2(sx, sz, world.seed ^ 0x2c9277b5));
  if (!forced && rng() > 0.78) {
    connectorCache.set(key, null);
    return null;
  }

  const x0 = sx * TILE;
  const z0 = sz * TILE;
  const mode = Math.floor(rng() * 3);
  let points = [];
  if (mode === 0) {
    // S-Kurve von links nach rechts.
    const za = z0 + 55 + rng() * 250;
    const zb = z0 + 55 + rng() * 250;
    points = bezier(
      { x: x0 - 10, z: za },
      { x: x0 + 110, z: za + (rng() - 0.5) * 120 },
      { x: x0 + 250, z: zb + (rng() - 0.5) * 120 },
      { x: x0 + TILE + 10, z: zb },
    );
  } else if (mode === 1) {
    // S-Kurve von oben nach unten.
    const xa = x0 + 55 + rng() * 250;
    const xb = x0 + 55 + rng() * 250;
    points = bezier(
      { x: xa, z: z0 - 10 },
      { x: xa + (rng() - 0.5) * 120, z: z0 + 110 },
      { x: xb + (rng() - 0.5) * 120, z: z0 + 250 },
      { x: xb, z: z0 + TILE + 10 },
    );
  } else {
    // Gebogene Abkuerzung um eine Ecke.
    const left = rng() < 0.5;
    const top = rng() < 0.5;
    if (left && top) {
      const za = z0 + 80 + rng() * 200;
      const xb = x0 + 80 + rng() * 200;
      points = bezier(
        { x: x0 - 10, z: za },
        { x: x0 + 20, z: za },
        { x: xb, z: z0 + 20 },
        { x: xb, z: z0 - 10 },
      );
    } else if (!left && top) {
      const za = z0 + 80 + rng() * 200;
      const xb = x0 + 80 + rng() * 200;
      points = bezier(
        { x: x0 + TILE + 10, z: za },
        { x: x0 + TILE - 20, z: za },
        { x: xb, z: z0 + 20 },
        { x: xb, z: z0 - 10 },
      );
    } else if (left && !top) {
      const za = z0 + 80 + rng() * 200;
      const xb = x0 + 80 + rng() * 200;
      points = bezier(
        { x: x0 - 10, z: za },
        { x: x0 + 20, z: za },
        { x: xb, z: z0 + TILE - 20 },
        { x: xb, z: z0 + TILE + 10 },
      );
    } else {
      const za = z0 + 80 + rng() * 200;
      const xb = x0 + 80 + rng() * 200;
      points = bezier(
        { x: x0 + TILE + 10, z: za },
        { x: x0 + TILE - 20, z: za },
        { x: xb, z: z0 + TILE - 20 },
        { x: xb, z: z0 + TILE + 10 },
      );
    }
  }

  // Helipad und Startbereich nicht ueberbauen.
  for (const p of points) {
    if (Math.hypot(p.x - HELIPAD.x, p.z - HELIPAD.z) < 23) {
      connectorCache.set(key, null);
      return null;
    }
  }

  const path = { points, width: CONNECTOR_WIDTH, kind: 'connector' };
  connectorCache.set(key, path);
  return path;
}

export function buildRoadNetwork(cx, cz) {
  const paths = [];
  const lines = 2;
  const zStart = (cz - lines) * BLOCK - 24;
  const zEnd = (cz + lines + 1) * BLOCK + 24;
  const xStart = (cx - lines) * BLOCK - 24;
  const xEnd = (cx + lines + 1) * BLOCK + 24;

  for (let line = cx - lines; line <= cx + lines; line++) {
    const points = [];
    for (let z = zStart; z <= zEnd + 0.1; z += SAMPLE) {
      points.push({ x: verticalCenterX(z, line), z });
    }
    paths.push({ points, width: ROAD_W, kind: 'avenue' });
  }
  for (let line = cz - lines; line <= cz + lines; line++) {
    const points = [];
    for (let x = xStart; x <= xEnd + 0.1; x += SAMPLE) {
      points.push({ x, z: horizontalCenterZ(x, line) });
    }
    paths.push({ points, width: ROAD_W, kind: 'avenue' });
  }

  const tx0 = Math.floor(xStart / TILE);
  const tx1 = Math.floor(xEnd / TILE);
  const tz0 = Math.floor(zStart / TILE);
  const tz1 = Math.floor(zEnd / TILE);
  for (let sx = tx0; sx <= tx1; sx++) {
    for (let sz = tz0; sz <= tz1; sz++) {
      const path = connectorFor(sx, sz);
      if (path) paths.push(path);
    }
  }

  activePaths = paths;
  return paths;
}

export function roadPaths() {
  return activePaths;
}

export function clearRoadPaths() {
  activePaths = [];
}

export function nearRoad(x, z, margin = 6) {
  const vLine = Math.round(x / BLOCK);
  if (Math.abs(x - verticalCenterX(z, vLine)) < ROAD_W / 2 + margin) return true;
  const hLine = Math.round(z / BLOCK);
  if (Math.abs(z - horizontalCenterZ(x, hLine)) < ROAD_W / 2 + margin) return true;

  const reach = ROAD_W / 2 + margin;
  const tx0 = Math.floor((x - reach) / TILE);
  const tx1 = Math.floor((x + reach) / TILE);
  const tz0 = Math.floor((z - reach) / TILE);
  const tz1 = Math.floor((z + reach) / TILE);
  for (let sx = tx0; sx <= tx1; sx++) {
    for (let sz = tz0; sz <= tz1; sz++) {
      const path = connectorFor(sx, sz);
      if (path && pathNearPoint(path.points, x, z, reach)) return true;
    }
  }
  return false;
}

export function onRoadAt(x, z) {
  return nearRoad(x, z, 1.2);
}

export function roadGeometry(points, width) {
  if (!points || points.length < 2) return null;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let distance = 0;
  let prev = points[0];

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    let tx = after.x - before.x;
    let tz = after.z - before.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const nx = -tz * (width / 2);
    const nz = tx * (width / 2);

    if (i > 0) distance += Math.hypot(p.x - prev.x, p.z - prev.z);
    prev = p;

    positions.push(p.x + nx, 0, p.z + nz, p.x - nx, 0, p.z - nz);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, distance / 24, 1, distance / 24);

    if (i < points.length - 1) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

export function makeRoadMesh(points, width, y) {
  const geo = roadGeometry(points, width);
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, roadRibbonMaterial());
  mesh.position.y = y;
  return mesh;
}

// Zeichnet das echte Netz in Minimap und Vollkarte.
export function paintRoads(ctx, projectX, projectZ, scale, centerLines = false) {
  const paths = activePaths;
  if (!paths.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#666b63';
  for (const path of paths) {
    ctx.beginPath();
    const points = path.points;
    ctx.moveTo(projectX(points[0].x), projectZ(points[0].z));
    for (let i = 1; i < points.length; i++) ctx.lineTo(projectX(points[i].x), projectZ(points[i].z));
    ctx.lineWidth = Math.max(3, path.width * scale);
    ctx.stroke();
  }
  if (centerLines) {
    ctx.strokeStyle = 'rgba(245,232,178,0.72)';
    ctx.lineWidth = Math.max(1, 0.9 * scale);
    ctx.setLineDash([Math.max(4, 7 * scale), Math.max(4, 8 * scale)]);
    for (const path of paths) {
      if (path.kind !== 'avenue') continue;
      ctx.beginPath();
      const points = path.points;
      ctx.moveTo(projectX(points[0].x), projectZ(points[0].z));
      for (let i = 1; i < points.length; i++) ctx.lineTo(projectX(points[i].x), projectZ(points[i].z));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.restore();
}
