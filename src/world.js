import {
  THREE, BLOCK, player, scene, camera, blocks, roadGroup, rngFor, clamp, SHIELD_TIME,
} from './state.js';
import {
  addBox, asphaltMaterial, boxGeo, buildCarModel, concreteMaterial,
  createBarrel, createBill, createBush, createCactus, createFencePanel, createHealthPickup,
  createHouse, createRock, createShieldPickup, createStarPickup, createTree, facadeMaterial, groundMaterial,
  mat, roofMaterial,
} from './models.js';
import { HELIPAD } from './helipad.js';
import { BIOMES, biomeFor } from './biomes.js';
import {
  buildRoadNetwork, clearRoadPaths, makeRoadMesh, nearRoad,
  verticalCenterX, horizontalCenterZ,
} from './roads.js';

export const worldEvents = {
  onBreak: null,
  onPickup: null,
};

const BUILDING_COLORS = [0x2f8f86, 0xcf5b43, 0xd8c293, 0x6d8ba5, 0xa6483b, 0x3c6f8f, 0xb48a48];
const CAR_COLORS = [0x59b7a9, 0xe0a23b, 0xcf5b43, 0x6b8ec9, 0xd9d4c3, 0x4d9a5c];

const groundGeoCache = new Map();
const roadMeshes = [];

function planeMesh(w, d, material) {
  const key = `${w}|${d}`;
  if (!groundGeoCache.has(key)) groundGeoCache.set(key, new THREE.PlaneGeometry(w, d));
  const mesh = new THREE.Mesh(groundGeoCache.get(key), material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function addCollider(block, data) {
  const c = {
    dead: false,
    destructible: !!data.destructible,
    kind: data.kind || 'prop',
    score: data.score || 0,
    cash: data.cash || 0,
    ...data,
    x: block.cx * BLOCK + data.x,
    z: block.cz * BLOCK + data.z,
  };
  block.colliders.push(c);
  return c;
}

function addPickup(block, type, value, x, z) {
  let mesh;
  if (type === 'bill') mesh = createBill();
  else if (type === 'star') mesh = createStarPickup();
  else if (type === 'shield') mesh = createShieldPickup();
  else mesh = createHealthPickup();
  mesh.position.set(x, 0, z);
  block.group.add(mesh);
  const p = {
    type,
    value,
    x: block.cx * BLOCK + x,
    z: block.cz * BLOCK + z,
    mesh,
    base: 0,
    phase: Math.random() * Math.PI * 2,
    taken: false,
    block,
    spin: type === 'bill' || type === 'health' || type === 'shield',
  };
  block.pickups.push(p);
  return p;
}

function spotFree(block, x, z, r) {
  if (x - r < 16 || x + r > BLOCK - 16 || z - r < 16 || z + r > BLOCK - 16) return false;
  if (nearRoad(block.cx * BLOCK + x, block.cz * BLOCK + z, r + 2.5)) return false;
  for (const s of block.spots) {
    if ((x - s.x) ** 2 + (z - s.z) ** 2 < (r + s.r) ** 2) return false;
  }
  return true;
}

function addTree(block, x, z, scale, type, destructible = true) {
  const tree = createTree(scale, type === 'cactus' ? 'round' : type);
  tree.position.set(x, 0, z);
  block.group.add(tree);
  block.spots.push({ x, z, r: 2.2 * scale });
  addCollider(block, {
    x, z, r: 1.15 * scale, mesh: tree, kind: 'tree', destructible,
    score: 2, cash: 1, h: 3,
  });
}

function addCactus(block, x, z, scale) {
  const cactus = createCactus(scale);
  cactus.position.set(x, 0, z);
  block.group.add(cactus);
  block.spots.push({ x, z, r: 1.6 });
  addCollider(block, {
    x, z, r: 0.78 * scale, mesh: cactus, kind: 'cactus', destructible: true,
    score: 2, cash: 1,
  });
}

function addRock(block, x, z, scale, solid) {
  const rock = createRock(scale);
  rock.position.set(x, 0, z);
  block.group.add(rock);
  block.spots.push({ x, z, r: 2.2 * scale });
  addCollider(block, {
    x, z, r: 1.2 * scale, mesh: rock, kind: 'rock', destructible: !solid,
    score: 3, cash: 1,
  });
}

function addBush(block, x, z, scale) {
  const bush = createBush(scale);
  bush.position.set(x, 0, z);
  block.group.add(bush);
  block.spots.push({ x, z, r: 1.4 });
  addCollider(block, {
    x, z, r: 0.92 * scale, mesh: bush, kind: 'bush', destructible: true,
    score: 1, cash: 0,
  });
}

function addFenceLine(block, rng) {
  const horizontal = rng() < 0.5;
  const len = 5 + Math.floor(rng() * 4);
  const baseX = 26 + rng() * 58;
  const baseZ = 26 + rng() * 58;
  for (let i = 0; i < len; i++) {
    const x = horizontal ? baseX + i * 2.6 : baseX;
    const z = horizontal ? baseZ : baseZ + i * 2.6;
    if (!spotFree(block, x, z, 1.3)) continue;
    const panel = createFencePanel();
    panel.position.set(x, 0, z);
    panel.rotation.y = horizontal ? 0 : Math.PI / 2;
    block.group.add(panel);
    block.spots.push({ x, z, r: 1.15 });
    addCollider(block, {
      x, z, hw: horizontal ? 1.3 : 0.16, hd: horizontal ? 0.16 : 1.3,
      mesh: panel, kind: 'fence', destructible: true, score: 1, cash: 0,
    });
  }
}

function addBuilding(block, rng, x, z, w, d, h, color) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  block.group.add(group);
  const border = planeMesh(w + 11, d + 11, concreteMaterial(0xbcb7a7));
  border.position.y = 0.013;
  group.add(border);
  const pad = planeMesh(w + 8, d + 8, concreteMaterial());
  pad.position.y = 0.022;
  group.add(pad);
  const side = facadeMaterial(color).clone();
  const body = new THREE.Mesh(boxGeo(w, h, d), side);
  body.position.y = h / 2;
  group.add(body);
  const roof = roofMaterial.clone();
  addBox(group, w + 0.9, 0.65, d + 0.9, 0, h + 0.3, 0, roof);
  addBox(group, Math.max(1.6, w * 0.27), 1.8, Math.max(1.3, d * 0.23), w * 0.2, h + 1.25, -d * 0.2, mat(0x8a8d84));
  addBox(group, 1.0, 1.0, 1.0, -w * 0.25, h + 1.0, d * 0.25, mat(0x74786f));
  addBox(group, w * 0.8, 0.5, 1.1, 0, 5.1, d / 2 + 0.4, mat(color).clone());
  block.spots.push({ x, z, r: Math.hypot(w, d) * 0.5 + 3 });
  addCollider(block, {
    x, z, hw: w / 2, hd: d / 2, height: h, mesh: group, kind: 'building', destructible: false,
  });
}

function addAdobe(block, rng, x, z, w, d, h) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  block.group.add(group);
  addBox(group, w, h, d, 0, h / 2, 0, mat(0xc9985e));
  addBox(group, w + 0.8, 0.55, d + 0.8, 0, h + 0.25, 0, mat(0xb28350));
  addBox(group, 1.5, 2.7, 0.16, 0, 1.35, d / 2 + 0.08, mat(0x5b402a));
  addBox(group, 1.7, 1.0, 0.12, -w * 0.27, h * 0.6, d / 2 + 0.08, mat(0x334044));
  addBox(group, 1.7, 1.0, 0.12, w * 0.27, h * 0.6, d / 2 + 0.08, mat(0x334044));
  addBox(group, 2.1, 0.55, 2.1, -w * 0.18, h + 0.9, -d * 0.14, mat(0xa97a49));
  block.spots.push({ x, z, r: Math.max(w, d) * 0.5 + 2 });
  addCollider(block, { x, z, hw: w / 2, hd: d / 2, height: h + 1, mesh: group, kind: 'building', destructible: false });
}

function addParkedCar(block, rng, x, z, rotY) {
  const color = CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)];
  const car = buildCarModel('sedan', color, 0x222222);
  car.position.set(x, 0, z);
  car.rotation.y = rotY;
  block.group.add(car);
  block.spots.push({ x, z, r: 2.2 });
  addCollider(block, {
    x, z, r: 1.55, mesh: car, kind: 'parked', destructible: false,
  });
}

function addHouse(block, rng) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const x = 32 + rng() * 52;
    const z = 32 + rng() * 52;
    if (!spotFree(block, x, z, 9.5)) continue;
    const house = createHouse();
    house.position.set(x, 0, z);
    block.group.add(house);
    block.spots.push({ x, z, r: 9 });
    addCollider(block, {
      x, z, hw: 6, hd: 6.5, mesh: house, kind: 'building', destructible: false,
    });
    return { x, z };
  }
  return null;
}

function populateCity(block, rng) {
  const walkway = concreteMaterial();
  for (const [w, d, x, z] of [
    [4, 112, 8, 60], [4, 112, 112, 60],
    [112, 4, 60, 8], [112, 4, 60, 112],
  ]) {
    const strip = planeMesh(w, d, walkway);
    strip.position.set(x, 0.018, z);
    block.group.add(strip);
  }
  const count = 4 + Math.floor(rng() * 3);
  let made = 0;
  for (let attempt = 0; attempt < 80 && made < count; attempt++) {
    const w = 12 + rng() * 10;
    const d = 12 + rng() * 10;
    const x = 22 + w / 2 + rng() * (BLOCK - 44 - w);
    const z = 22 + d / 2 + rng() * (BLOCK - 44 - d);
    const r = Math.hypot(w, d) * 0.5 + 4.5;
    if (!spotFree(block, x, z, r)) continue;
    const h = 14 + rng() * 24;
    addBuilding(block, rng, x, z, w, d, h, BUILDING_COLORS[Math.floor(rng() * BUILDING_COLORS.length)]);
    made++;
  }
  for (let i = 0; i < 2; i++) {
    const x = 18 + rng() * 84;
    const z = 18 + rng() * 84;
    if (spotFree(block, x, z, 3)) addTree(block, x, z, 0.65 + rng() * 0.25, 'round', true);
  }
  for (let i = 0; i < 2; i++) {
    const x = 22 + rng() * 76;
    const z = 22 + rng() * 76;
    if (spotFree(block, x, z, 2.4)) addParkedCar(block, rng, x, z, rng() < 0.5 ? 0 : Math.PI);
  }
  for (let i = 0; i < 2; i++) {
    const x = 18 + rng() * 84;
    const z = 18 + rng() * 84;
    if (spotFree(block, x, z, 1.5)) {
      const barrel = createBarrel(rng() < 0.5 ? 0xc7422f : 0x2e6b9a);
      barrel.position.set(x, 0, z);
      block.group.add(barrel);
      block.spots.push({ x, z, r: 1.2 });
      addCollider(block, {
        x, z, r: 0.58, mesh: barrel, kind: 'barrel', destructible: true,
        score: 3, cash: 2, explosive: rng() < 0.5,
      });
    }
  }
}

function populateGrass(block, rng) {
  let house = null;
  if (rng() < 0.7) house = addHouse(block, rng);
  for (let i = 0; i < 7; i++) {
    const x = 20 + rng() * 80;
    const z = 20 + rng() * 80;
    if (spotFree(block, x, z, 3.2)) addTree(block, x, z, 0.8 + rng() * 0.55, rng() < 0.22 ? 'pine' : 'round', true);
  }
  for (let i = 0; i < 3; i++) {
    const x = 20 + rng() * 80;
    const z = 20 + rng() * 80;
    if (spotFree(block, x, z, 2)) addBush(block, x, z, 0.8 + rng() * 0.5);
  }
  for (let i = 0; i < 2; i++) {
    const x = 20 + rng() * 80;
    const z = 20 + rng() * 80;
    if (spotFree(block, x, z, 2.5)) addRock(block, x, z, 0.7 + rng() * 0.5, false);
  }
  if (rng() < 0.6) addFenceLine(block, rng);
  if (house) {
    const x = clamp(house.x + (rng() < 0.5 ? -10 : 10), 22, 98);
    const z = clamp(house.z + (rng() < 0.5 ? -9 : 9), 22, 98);
    if (spotFree(block, x, z, 2)) addBush(block, x, z, 1);
  }
}

function populateField(block, rng) {
  const padX = HELIPAD.x - block.cx * BLOCK;
  const padZ = HELIPAD.z - block.cz * BLOCK;
  const path = planeMesh(48, 5.2, concreteMaterial(0xb4aa8a));
  path.position.set(padX + 24, 0.026, padZ);
  block.group.add(path);
  for (let i = 0; i < 9; i++) {
    const x = 18 + rng() * 84;
    const z = 18 + rng() * 84;
    if (Math.hypot(x - padX, z - padZ) < 17) continue;
    if (x > padX - 4 && Math.abs(z - padZ) < 7) continue;
    if (spotFree(block, x, z, 2.8)) addTree(block, x, z, 0.75 + rng() * 0.4, 'round', true);
  }
  for (let i = 0; i < 3; i++) {
    const x = 18 + rng() * 84;
    const z = 18 + rng() * 84;
    if (Math.hypot(x - padX, z - padZ) < 15) continue;
    if (x > padX - 4 && Math.abs(z - padZ) < 7) continue;
    if (spotFree(block, x, z, 2.3)) addRock(block, x, z, 0.7 + rng() * 0.4, true);
  }
  for (let i = 0; i < 4; i++) {
    const x = 18 + rng() * 84;
    const z = 18 + rng() * 84;
    if (Math.hypot(x - padX, z - padZ) < 14) continue;
    if (x > padX - 4 && Math.abs(z - padZ) < 7) continue;
    if (spotFree(block, x, z, 1.8)) addBush(block, x, z, 0.7 + rng() * 0.4);
  }
}

function populateDesert(block, rng) {
  for (let i = 0; i < 7; i++) {
    const x = 20 + rng() * 80;
    const z = 20 + rng() * 80;
    if (spotFree(block, x, z, 2.2)) addCactus(block, x, z, 0.8 + rng() * 0.5);
  }
  for (let i = 0; i < 4; i++) {
    const x = 20 + rng() * 80;
    const z = 20 + rng() * 80;
    if (spotFree(block, x, z, 3)) addRock(block, x, z, 0.8 + rng() * 0.8, rng() < 0.45);
  }
  for (let i = 0; i < 2; i++) {
    const x = 20 + rng() * 80;
    const z = 20 + rng() * 80;
    if (spotFree(block, x, z, 2)) addBush(block, x, z, 0.7);
  }
  if (rng() < 0.55) {
    const x = 32 + rng() * 46;
    const z = 34 + rng() * 42;
    if (spotFree(block, x, z, 10)) addAdobe(block, rng, x, z, 13 + rng() * 6, 11 + rng() * 5, 6 + rng() * 3);
  }
}

function roadLocalX(block, line, localZ, offset = 0) {
  return verticalCenterX(block.cz * BLOCK + localZ, line) - block.cx * BLOCK + offset;
}

function roadLocalZ(block, line, localX, offset = 0) {
  return horizontalCenterZ(block.cx * BLOCK + localX, line) - block.cz * BLOCK + offset;
}

function addRoadMoney(block, rng) {
  const force = block.cx === 0;
  const west = force || rng() < 0.62;
  const count = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < count; i++) {
    const along = 20 + i * (24 + rng() * 6) + rng() * 6;
    if (along > BLOCK - 18) break;
    if (west) addPickup(block, 'bill', 10, roadLocalX(block, block.cx, along, (rng() - 0.5) * 3.2), along);
    else addPickup(block, 'bill', 10, along, roadLocalZ(block, block.cz, along, (rng() - 0.5) * 3.2));
  }
  if (rng() < 0.07) {
    const along = 30 + rng() * 60;
    if (west) addPickup(block, 'star', 30, roadLocalX(block, block.cx, along, (rng() - 0.5) * 2), along);
    else addPickup(block, 'star', 30, along, roadLocalZ(block, block.cz, along, (rng() - 0.5) * 2));
  }
  if (rng() < 0.055) {
    const along = 30 + rng() * 60;
    if (west) addPickup(block, 'health', 30, roadLocalX(block, block.cx, along, (rng() - 0.5) * 2), along);
    else addPickup(block, 'health', 30, along, roadLocalZ(block, block.cz, along, (rng() - 0.5) * 2));
  }
  if (rng() < 0.06) {
    const along = 30 + rng() * 60;
    if (west) addPickup(block, 'shield', SHIELD_TIME, roadLocalX(block, block.cx, along, (rng() - 0.5) * 2.4), along);
    else addPickup(block, 'shield', SHIELD_TIME, along, roadLocalZ(block, block.cz, along, (rng() - 0.5) * 2.4));
  }
}

function buildBlock(cx, cz) {
  const key = `${cx},${cz}`;
  if (blocks.has(key)) return;
  const rng = rngFor(cx, cz, 23);
  const biome = biomeFor(cx, cz);
  const block = {
    cx, cz, biome,
    group: new THREE.Group(),
    colliders: [],
    pickups: [],
    spots: [],
  };
  block.group.position.set(cx * BLOCK, 0, cz * BLOCK);
  scene.add(block.group);
  const ground = planeMesh(BLOCK, BLOCK, groundMaterial(BIOMES[biome].ground));
  ground.position.set(BLOCK / 2, 0.005, BLOCK / 2);
  block.group.add(ground);
  if (biome === 'city') populateCity(block, rng);
  else if (biome === 'grass') populateGrass(block, rng);
  else if (biome === 'field') populateField(block, rng);
  else populateDesert(block, rng);
  addRoadMoney(block, rng);

  if (cx === 0 && cz === -1) {
    addPickup(block, 'star', 30, roadLocalX(block, 0, 84, 1.5), 84);
    addPickup(block, 'bill', 10, roadLocalX(block, 0, 100, -1), 100);
  }
  if (cx === 0 && cz === 0) {
    addPickup(block, 'bill', 10, roadLocalX(block, 0, 18, 1.4), 18);
    addPickup(block, 'health', 30, roadLocalX(block, 0, 70, -1.2), 70);
    addPickup(block, 'shield', SHIELD_TIME, roadLocalX(block, 0, 28, 3.2), 28);
  }

  blocks.set(key, block);
}

export function clearWorld() {
  for (const block of blocks.values()) {
    scene.remove(block.group);
  }
  blocks.clear();
  for (const mesh of roadMeshes) mesh.geometry.dispose();
  roadGroup.clear();
  roadMeshes.length = 0;
  clearRoadPaths();
}

export function updateWorld(force = false) {
  const cx = Math.floor(player.x / BLOCK);
  const cz = Math.floor(player.z / BLOCK);
  const key = `${cx},${cz}`;
  if (force || updateWorld.center !== key) {
    updateWorld.center = key;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) buildBlock(cx + dx, cz + dz);
    }
    for (const [k, block] of blocks) {
      if (Math.abs(block.cx - cx) > 2 || Math.abs(block.cz - cz) > 2) {
        scene.remove(block.group);
        blocks.delete(k);
      }
    }
    buildRoads(cx, cz);
  }
}
updateWorld.center = null;

function segmentCross(a, b, c, d) {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 0.00001) return null;
  const qx = c.x - a.x;
  const qz = c.z - a.z;
  const t = (qx * sz - qz * sx) / den;
  const u = (qx * rz - qz * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + rx * t, z: a.z + rz * t };
}

function buildJunctionMesh(points) {
  if (!points.length) return null;
  const positions = [];
  const normals = [];
  const indices = [];
  const radius = 8.6;
  const segments = 18;
  for (const p of points) {
    const base = positions.length / 3;
    positions.push(p.x, 0.06, p.z);
    normals.push(0, 1, 0);
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      positions.push(p.x + Math.cos(a) * radius, 0.06, p.z + Math.sin(a) * radius);
      normals.push(0, 1, 0);
    }
    for (let i = 0; i < segments; i++) {
      const a = base + 1 + i;
      const b = base + 1 + ((i + 1) % segments);
      indices.push(base, b, a);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return new THREE.Mesh(geo, asphaltMaterial());
}

function addJunctions(paths) {
  const points = [];
  for (let i = 0; i < paths.length; i++) {
    const a = paths[i].points;
    for (let j = i + 1; j < paths.length; j++) {
      const b = paths[j].points;
      for (let m = 0; m < a.length - 1; m++) {
        for (let n = 0; n < b.length - 1; n++) {
          const hit = segmentCross(a[m], a[m + 1], b[n], b[n + 1]);
          if (!hit) continue;
          let duplicate = false;
          for (const p of points) {
            if ((p.x - hit.x) ** 2 + (p.z - hit.z) ** 2 < 36) { duplicate = true; break; }
          }
          if (!duplicate) points.push(hit);
        }
      }
    }
  }
  const mesh = buildJunctionMesh(points);
  if (mesh) {
    roadGroup.add(mesh);
    roadMeshes.push(mesh);
  }
}

function buildRoads(cx, cz) {
  for (const mesh of roadMeshes) mesh.geometry.dispose();
  roadGroup.clear();
  roadMeshes.length = 0;
  const paths = buildRoadNetwork(cx, cz);
  let index = 0;
  for (const path of paths) {
    const mesh = makeRoadMesh(path.points, path.width, 0.055 + (index++ % 5) * 0.0006);
    if (!mesh) continue;
    roadGroup.add(mesh);
    roadMeshes.push(mesh);
  }
  addJunctions(paths);
}

export function destroyCollider(c) {
  if (!c || c.dead) return;
  c.dead = true;
  if (c.mesh) c.mesh.visible = false;
  if (worldEvents.onBreak) worldEvents.onBreak(c);
}

function colliderRadius(c) {
  if (c.hw != null) return Math.max(c.hw, c.hd);
  return c.r || 1;
}

function within(c, x, z, range) {
  return Math.abs(c.x - x) <= range + colliderRadius(c) && Math.abs(c.z - z) <= range + colliderRadius(c);
}

export function pointBlocked(x, z, pad = 1.5) {
  for (const block of blocks.values()) {
    for (const c of block.colliders) {
      if (c.dead) continue;
      if (c.hw != null) {
        const nx = clamp(x, c.x - c.hw, c.x + c.hw);
        const nz = clamp(z, c.z - c.hd, c.z + c.hd);
        if ((x - nx) ** 2 + (z - nz) ** 2 < pad * pad) return true;
      } else if ((x - c.x) ** 2 + (z - c.z) ** 2 < (pad + (c.r || 1)) ** 2) {
        return true;
      }
    }
  }
  return false;
}

export function eachColliderNear(x, z, range, fn) {
  for (const block of blocks.values()) {
    for (const c of block.colliders) {
      if (!c.dead && within(c, x, z, range)) fn(c);
    }
  }
}

export function updatePickups(dt, t) {
  for (const block of blocks.values()) {
    for (const p of block.pickups) {
      if (p.taken) continue;
      const mesh = p.mesh;
      if (p.spin) {
        const board = mesh.userData.board;
        if (board) board.rotation.y += dt * 2.4;
        mesh.position.y = Math.sin(t * 2.3 + p.phase) * 0.16;
        if (p.type === 'shield') mesh.position.y += 0.32;
      } else if (p.type === 'star') {
        const s = 1.35 + Math.sin(t * 3.2 + p.phase) * 0.12;
        mesh.scale.setScalar(s);
        mesh.position.y = 0.08 + Math.sin(t * 2.2 + p.phase) * 0.08;
      } else {
        mesh.rotation.y += dt * 1.7;
        mesh.position.y = Math.sin(t * 2.1 + p.phase) * 0.12;
      }
      const pickupRadius = p.type === 'star' ? 2.8 : 2.4;
      if ((p.x - player.x) ** 2 + (p.z - player.z) ** 2 < pickupRadius ** 2) {
        p.taken = true;
        mesh.visible = false;
        if (worldEvents.onPickup) worldEvents.onPickup(p);
      }
    }
  }
}

export function activePickupCount() {
  let n = 0;
  for (const b of blocks.values()) for (const p of b.pickups) if (!p.taken) n++;
  return n;
}

/* ------------------------------------------------------------------ occlusion */

let occlusionTimer = 0;
const projector = new THREE.Vector3();

function ghostMaterial(source) {
  if (Array.isArray(source)) return source.map(ghostMaterial);
  if (!source) return source;
  const clone = source.clone();
  clone.transparent = true;
  clone.opacity = 0.2;
  clone.depthWrite = false;
  clone.needsUpdate = true;
  return clone;
}

function setGhost(collider, on) {
  if (!collider.mesh || collider.ghosted === on) return;
  collider.ghosted = on;
  collider.mesh.traverse((child) => {
    if (!child.isMesh) return;
    if (!child.userData.originalMaterial) child.userData.originalMaterial = child.material;
    if (on) {
      if (!child.userData.ghostMaterial) {
        child.userData.ghostMaterial = ghostMaterial(child.userData.originalMaterial);
      }
      child.material = child.userData.ghostMaterial;
    } else {
      child.material = child.userData.originalMaterial;
    }
  });
}

export function updateOccluders(dt) {
  occlusionTimer -= dt;
  if (occlusionTimer > 0) return;
  occlusionTimer = 0.09;
  if (!camera) return;
  const v = projector.set(player.x, 0.7, player.z).project(camera);
  const px = (v.x * 0.5 + 0.5) * window.innerWidth;
  const py = (-v.y * 0.5 + 0.5) * window.innerHeight;
  for (const block of blocks.values()) {
    for (const c of block.colliders) {
      if (c.kind !== 'building' || c.dead || !c.height) continue;
      const near = (c.x - player.x) ** 2 + (c.z - player.z) ** 2 < 85 ** 2;
      if (!near) {
        if (c.ghosted) setGhost(c, false);
        continue;
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          for (const sy of [0, c.height + 0.8]) {
            v.set(c.x + sx * c.hw, sy, c.z + sz * c.hd).project(camera);
            const x = (v.x * 0.5 + 0.5) * window.innerWidth;
            const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      const covers = px > minX - 8 && px < maxX + 8 && py > minY - 8 && py < maxY + 8;
      setGhost(c, covers);
    }
  }
}
