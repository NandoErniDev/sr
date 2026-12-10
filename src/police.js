import {
  THREE, G, player, cops, shells, heli, scene, save, BLOCK, ROAD_W,
  clamp, damp, wrapAngle, events, TARGET_COPS, dist2, registerCombo,
} from './state.js';
import { addBox, buildCarModel, mat, updateCarWheels } from './models.js';
import { destroyCollider, eachColliderNear, pointBlocked } from './world.js';
import { damagePlayer } from './actors.js';
import { launchWreck, spawnExplosion, spawnSparks, spawnSmoke } from './fx.js';
import { Sound } from './audio.js';

const COP_STATS = {
  police: {
    kind: 'police', color: 0xf7f4ea, accent: 0x111417,
    health: 36, speed: 29.5, turn: 2.8, score: 30, cash: 5,
  },
  swat: {
    kind: 'swat', color: 0x101315, accent: 0x0d1012,
    health: 92, speed: 27.5, turn: 2.1, score: 60, cash: 9,
  },
  army: {
    kind: 'army', color: 0xb9a97e, accent: 0x3b3b2a,
    health: 135, speed: 33.5, turn: 2.35, score: 100, cash: 14,
  },
  tank: {
    kind: 'tank', color: 0x6a7454, accent: 0x3f4a37,
    health: 300, speed: 21, turn: 1.05, score: 200, cash: 35,
  },
};

let tankSpawned = false;

function makeSpawnPoint() {
  for (let i = 0; i < 8; i++) {
    const angle = player.yaw + Math.PI + (Math.random() - 0.5) * 2.3;
    const d = 55 + Math.random() * 38;
    const x = player.x + Math.sin(angle) * d;
    const z = player.z + Math.cos(angle) * d;
    if (!pointBlocked(x, z, 2.2)) return { x, z };
  }
  return {
    x: player.x - Math.sin(player.yaw) * 68,
    z: player.z - Math.cos(player.yaw) * 68,
  };
}

export function spawnCop(type = 'police', x = null, z = null, mode = 'chase') {
  if (type === 'tank' && tankSpawned) return null;
  const stats = COP_STATS[type] || COP_STATS.police;
  if (x == null || z == null) {
    const pos = makeSpawnPoint();
    x = pos.x;
    z = pos.z;
  }
  const mesh = buildCarModel(stats.kind, stats.color, stats.accent);
  mesh.position.set(x, 0, z);
  scene.add(mesh);
  const cop = {
    type,
    x,
    z,
    yaw: Math.atan2(player.x - x, player.z - z),
    speed: 0,
    health: stats.health,
    maxHealth: stats.health,
    turn: stats.turn,
    maxSpeed: stats.speed,
    score: stats.score,
    cash: stats.cash,
    color: stats.color,
    accent: stats.accent,
    mesh,
    mode,
    phase: Math.random() * 10,
    avoid: Math.random() < 0.5 ? -1 : 1,
    fireT: 1.6 + Math.random() * 2,
    stuck: 0,
    smokeT: Math.random(),
    dead: false,
  };
  cops.push(cop);
  if (type === 'tank') tankSpawned = true;
  mesh.rotation.y = cop.yaw;
  return cop;
}

export function spawnInitialChase() {
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const ahead = spawnCop('police', player.x + fx * 64, player.z + fz * 64, 'block');
  if (ahead) ahead.yaw = Math.atan2(player.x - ahead.x, player.z - ahead.z);
  const behind = spawnCop('police', player.x - fx * 68, player.z - fz * 68, 'chase');
  if (behind) behind.yaw = Math.atan2(player.x - behind.x, player.z - behind.z);
  G.copTimer = 1.4;
}

export function clearPolice() {
  for (const cop of cops) scene.remove(cop.mesh);
  cops.length = 0;
  tankSpawned = false;
  for (const shell of shells) scene.remove(shell.mesh);
  shells.length = 0;
  if (heli.group) heli.group.visible = false;
  if (heli.spot) heli.spot.visible = false;
  heli.active = false;
}

export function nearestCopProximity() {
  let min = 999;
  for (const c of cops) {
    if (c.dead) continue;
    const d = Math.hypot(c.x - player.x, c.z - player.z);
    if (d < min) min = d;
  }
  return clamp(1 - min / 95, 0, 1);
}

function chooseType() {
  const w = G.wanted;
  if (w >= 6 && !tankSpawned) return Math.random() < 0.5 ? 'tank' : 'army';
  if (w >= 5) return Math.random() < 0.55 ? 'army' : 'swat';
  if (w >= 3) return Math.random() < 0.45 ? 'swat' : 'police';
  return 'police';
}

export function damageCop(cop, amount) {
  if (cop.dead) return;
  cop.health -= amount;
  if (cop.health <= 0) killCop(cop);
}

function killCop(cop) {
  if (cop.dead) return;
  cop.dead = true;
  const idx = cops.indexOf(cop);
  if (idx >= 0) cops.splice(idx, 1);
  const dirLen = Math.hypot(cop.x - player.x, cop.z - player.z) || 1;
  launchWreck(cop.mesh, cop.x, cop.z, {
    dirX: (cop.x - player.x) / dirLen,
    dirZ: (cop.z - player.z) / dirLen,
    power: cop.type === 'tank' ? 1.8 : cop.type === 'army' ? 1.25 : 1,
  });
  if (cop.type === 'tank') tankSpawned = false;
  const mult = registerCombo();
  cop.awardedCash = Math.round(cop.cash * mult);
  G.copsKilled += 1;
  G.cash += cop.awardedCash;
  spawnExplosion(cop.x, cop.z, cop.type === 'tank' ? 1.8 : 1);
  Sound.explosion();
  if (events.onCopKilled) events.onCopKilled(cop);
  for (const other of [...cops]) {
    if (other.dead) continue;
    const d = Math.hypot(other.x - cop.x, other.z - cop.z);
    if (d < 8.5) damageCop(other, 26);
  }
  const dp = Math.hypot(player.x - cop.x, player.z - cop.z);
  if (dp < 7.5) damagePlayer(10, 'cop-explosion', true);
}

function hitPlayer(cop, dt) {
  if (player.dead) return;
  if (!player.onFoot && player.rideKind === 'heli' && player.altitude > 1.2) return;
  const dx = player.x - cop.x;
  const dz = player.z - cop.z;
  const d = Math.hypot(dx, dz);
  if (d > 2.85) return;
  const nx = d > 0.001 ? dx / d : 1;
  const nz = d > 0.001 ? dz / d : 0;
  const overlap = 2.85 - Math.max(d, 0.001);
  player.x += nx * overlap * 0.62;
  player.z += nz * overlap * 0.62;
  cop.x -= nx * overlap * 0.38;
  cop.z -= nz * overlap * 0.38;
  const towardCop = -(player.vx * nx + player.vz * nz);
  const copSpeed = cop.speed;
  spawnSparks((player.x + cop.x) / 2, 0.8, (player.z + cop.z) / 2, 8);
  Sound.crash();
  if (towardCop > 6) {
    damageCop(cop, 8 + towardCop * 1.35);
    damagePlayer(3 + towardCop * 0.12, 'cop');
    player.speed *= 0.68;
    player.vx *= 0.72;
    player.vz *= 0.72;
  } else {
    damagePlayer(4.5 + copSpeed * 0.17, 'cop');
    damageCop(cop, 4.5);
    player.speed *= 0.82;
  }
}

function collideCopWorld(cop) {
  eachColliderNear(cop.x, cop.z, 3, (c) => {
    if (c.dead || cop.dead) return;
    let nx = 0;
    let nz = 0;
    let pen = 0;
    const radius = 1.4;
    if (c.hw != null) {
      const nearestX = clamp(cop.x, c.x - c.hw, c.x + c.hw);
      const nearestZ = clamp(cop.z, c.z - c.hd, c.z + c.hd);
      let dx = cop.x - nearestX;
      let dz = cop.z - nearestZ;
      const d = Math.hypot(dx, dz);
      if (d > 0.001) {
        if (d >= radius) return;
        nx = dx / d;
        nz = dz / d;
        pen = radius - d;
      } else {
        const left = cop.x - (c.x - c.hw);
        const right = (c.x + c.hw) - cop.x;
        const top = cop.z - (c.z - c.hd);
        const bottom = (c.z + c.hd) - cop.z;
        const min = Math.min(left, right, top, bottom);
        if (min === left) { nx = -1; pen = left + radius; }
        else if (min === right) { nx = 1; pen = right + radius; }
        else if (min === top) { nz = -1; pen = top + radius; }
        else { nz = 1; pen = bottom + radius; }
      }
    } else {
      const dx = cop.x - c.x;
      const dz = cop.z - c.z;
      const d = Math.hypot(dx, dz);
      const rr = radius + (c.r || 1);
      if (d >= rr) return;
      nx = d > 0.001 ? dx / d : 1;
      nz = d > 0.001 ? dz / d : 0;
      pen = rr - d;
    }
    if (c.destructible && cop.speed > 3) {
      destroyCollider(c);
      cop.speed *= 0.88;
      return;
    }
    cop.x += nx * pen;
    cop.z += nz * pen;
    cop.speed *= 0.55;
    if (cop.speed > 8) damageCop(cop, 2);
  });
}

function fireShell(cop) {
  const fx = Math.sin(cop.yaw);
  const fz = Math.cos(cop.yaw);
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xffc348 }),
  );
  mesh.position.set(cop.x + fx * 2.8, 1.1, cop.z + fz * 2.8);
  scene.add(mesh);
  const lead = 0.45;
  const tx = player.x + player.vx * lead;
  const tz = player.z + player.vz * lead;
  const angle = Math.atan2(tx - mesh.position.x, tz - mesh.position.z);
  shells.push({
    mesh,
    x: mesh.position.x,
    z: mesh.position.z,
    vx: Math.sin(angle) * 38,
    vz: Math.cos(angle) * 38,
    life: 3.4,
  });
  spawnSparks(mesh.position.x, 1.2, mesh.position.z, 6);
  Sound.crash();
}

export function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    s.life -= dt;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.mesh.position.set(s.x, 1.05, s.z);
    const hitPlayer = !player.dead && Math.hypot(s.x - player.x, s.z - player.z) < 2.2;
    const hitWall = pointBlocked(s.x, s.z, 0.5);
    if (hitPlayer || hitWall || s.life <= 0) {
      spawnExplosion(s.x, s.z, hitPlayer ? 1.1 : 0.7);
      Sound.explosion();
      if (hitPlayer) damagePlayer(21, 'tank-shell');
      if (hitWall) {
        for (const c of [...cops]) {
          if (!c.dead && c.type !== 'tank' && Math.hypot(c.x - s.x, c.z - s.z) < 5) damageCop(c, 25);
        }
      }
      scene.remove(s.mesh);
      s.mesh.material.dispose();
      s.mesh.geometry.dispose();
      shells.splice(i, 1);
    }
  }
}

function spawnRoadblock() {
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const rx = Math.cos(player.yaw);
  const rz = -Math.sin(player.yaw);
  const cx = player.x + fx * (66 + Math.random() * 16);
  const cz = player.z + fz * (66 + Math.random() * 16);
  if (pointBlocked(cx, cz, 5)) return false;
  const type = G.wanted >= 5 ? 'army' : G.wanted >= 3 ? 'swat' : 'police';
  for (const offset of [-5.2, 0, 5.2]) {
    const cop = spawnCop(type, cx + rx * offset, cz + rz * offset, 'block');
    if (cop) {
      cop.yaw = player.yaw + Math.PI / 2;
      cop.mesh.rotation.y = cop.yaw;
      cop.avoid = offset === 0 ? 1 : Math.sign(offset);
    }
  }
  if (events.onRoadblock) events.onRoadblock();
  return true;
}

function ensureHeli() {
  if (heli.group) return;
  const group = new THREE.Group();
  const dark = mat(0x1a2530);
  const white = mat(0xf1eee3);
  addBox(group, 2.8, 1.0, 4.2, 0, 0, 0, dark);
  addBox(group, 2.2, 0.5, 2.4, 0, 0.25, 0.8, white);
  addBox(group, 1.4, 0.7, 1.6, 0, 0.45, 1.1, mat(0x2e4452));
  addBox(group, 0.4, 0.4, 3.2, 0, 0.15, -3.2, dark);
  addBox(group, 0.15, 1.4, 0.4, 0, 0.2, -4.8, dark);
  addBox(group, 0.1, 0.7, 0.1, -1.0, -0.7, 0.5, dark);
  addBox(group, 0.1, 0.7, 0.1, 1.0, -0.7, 0.5, dark);
  addBox(group, 0.1, 0.7, 0.1, -1.0, -0.7, -1.0, dark);
  addBox(group, 0.1, 0.7, 0.1, 1.0, -0.7, -1.0, dark);
  const rotor = new THREE.Group();
  addBox(rotor, 8.2, 0.07, 0.3, 0, 0, 0, mat(0x22262a));
  addBox(rotor, 0.3, 0.07, 8.2, 0, 0, 0, mat(0x22262a));
  rotor.position.y = 0.9;
  group.add(rotor);
  const tail = new THREE.Group();
  addBox(tail, 0.08, 0.08, 1.8, 0, 0, 0, mat(0x22262a));
  addBox(tail, 0.08, 1.5, 0.08, 0, 0, 0, mat(0x22262a));
  tail.position.set(0, 0.4, -4.9);
  group.add(tail);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(4.8, 18, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffe9a3, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  cone.position.y = -9;
  group.add(cone);
  const siren = addBox(group, 0.5, 0.18, 0.3, 0, 0.7, 0, mat(0xff2a1e));
  const siren2 = addBox(group, 0.5, 0.18, 0.3, 0, 0.7, -0.35, mat(0x2b7bff));
  group.position.set(player.x + 12, 18, player.z + 12);
  group.visible = false;
  scene.add(group);
  heli.group = group;
  heli.rotor = rotor;
  heli.tail = tail;
  heli.cone = cone;
  heli.sirenRed = siren;
  heli.sirenBlue = siren2;

  const spot = new THREE.Mesh(
    new THREE.CircleGeometry(4.8, 18),
    new THREE.MeshBasicMaterial({ color: 0xffefad, transparent: true, opacity: 0.13, depthWrite: false }),
  );
  spot.rotation.x = -Math.PI / 2;
  spot.position.y = 0.09;
  spot.visible = false;
  scene.add(spot);
  heli.spot = spot;
  heli.active = false;
}

export function updateHeli(dt, t) {
  ensureHeli();
  const playerAirborne = !player.onFoot && player.rideKind === 'heli' && player.altitude > 1.2;
  const active = (G.mode === 'playing' || G.mode === 'dying') && G.wanted >= 2 && !playerAirborne;
  heli.group.visible = active;
  heli.spot.visible = active;
  if (!active) return;
  heli.active = true;
  const targetX = player.x + Math.sin(player.yaw + Math.PI / 2) * 11;
  const targetZ = player.z + Math.cos(player.yaw + Math.PI / 2) * 11;
  heli.x = damp(heli.x || targetX, targetX, 1.5, dt);
  heli.z = damp(heli.z || targetZ, targetZ, 1.5, dt);
  heli.group.position.set(heli.x, 18 + Math.sin(t * 1.4) * 0.7, heli.z);
  heli.group.rotation.y = Math.atan2(player.x - heli.x, player.z - heli.z);
  heli.rotor.rotation.y += dt * 28;
  heli.tail.rotation.z += dt * 30;
  heli.spot.position.set(heli.x, 0.09, heli.z);
  const blink = Math.sin(t * 9) > 0;
  heli.sirenRed.visible = blink;
  heli.sirenBlue.visible = !blink;
}

export function updateCops(dt, t) {
  if (G.mode !== 'playing' && G.mode !== 'dying') return;
  ensureHeli();
  updateHeli(dt, t);

  G.copTimer -= dt;
  const target = TARGET_COPS[clamp(G.wanted, 1, 6) - 1];
  if (cops.length < target && G.copTimer <= 0) {
    spawnCop(chooseType());
    G.copTimer = 1.6 + Math.random() * 1.3;
  }

  G.roadblockTimer -= dt;
  if (G.wanted >= 2 && G.roadblockTimer <= 0) {
    if (spawnRoadblock()) G.roadblockTimer = 15 + Math.random() * 8;
    else G.roadblockTimer = 5;
  }

  for (const cop of [...cops]) {
    if (cop.dead) continue;
    const dx = player.x - cop.x;
    const dz = player.z - cop.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 155) {
      scene.remove(cop.mesh);
      cops.splice(cops.indexOf(cop), 1);
      if (cop.type === 'tank') tankSpawned = false;
      continue;
    }
    if (cop.mode === 'block' && dist > 33) {
      cop.mesh.rotation.y = cop.yaw;
      updateCarWheels(cop.mesh, 0, dt, 0);
      flashLights(cop, t);
      continue;
    }
    cop.mode = 'chase';
    const targetYaw = Math.atan2(dx, dz);
    let diff = wrapAngle(targetYaw - cop.yaw);
    const aheadX = cop.x + Math.sin(cop.yaw) * 6;
    const aheadZ = cop.z + Math.cos(cop.yaw) * 6;
    if (pointBlocked(aheadX, aheadZ, 2.1)) diff += 0.75 * cop.avoid;
    const turn = cop.turn * dt;
    cop.yaw = wrapAngle(cop.yaw + clamp(diff, -turn, turn));
    const distanceFactor = dist < 6 ? 0.82 : 1;
    const wantedSpeed = cop.maxSpeed * distanceFactor;
    cop.speed = damp(cop.speed, wantedSpeed, 1.6, dt);
    cop.x += Math.sin(cop.yaw) * cop.speed * dt;
    cop.z += Math.cos(cop.yaw) * cop.speed * dt;
    updateCarWheels(cop.mesh, cop.speed, dt, 0);
    collideCopWorld(cop);
    if (cop.dead) continue;
    if (cop.type === 'tank') {
      cop.fireT -= dt;
      if (cop.fireT <= 0 && dist < 55) {
        fireShell(cop);
        cop.fireT = 2.6 + Math.random() * 1.2;
      }
    }
    hitPlayer(cop, dt);
    if (cop.dead) continue;
    cop.mesh.position.set(cop.x, 0, cop.z);
    cop.mesh.rotation.y = cop.yaw;
    flashLights(cop, t);
    if (cop.health < cop.maxHealth * 0.45) {
      cop.smokeT -= dt;
      if (cop.smokeT <= 0) {
        cop.smokeT = 0.3;
        spawnSmoke(cop.x, 0.9, cop.z, 0x4a4a44, 0.65, 1);
      }
    }
  }

  for (let i = 0; i < cops.length; i++) {
    const a = cops[i];
    if (a.dead) continue;
    for (let j = i + 1; j < cops.length; j++) {
      const b = cops[j];
      if (b.dead) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 2.65) {
        const nx = (b.x - a.x) / (d || 1);
        const nz = (b.z - a.z) / (d || 1);
        const closing = Math.abs(
          (Math.sin(a.yaw) * a.speed - Math.sin(b.yaw) * b.speed) * nx +
          (Math.cos(a.yaw) * a.speed - Math.cos(b.yaw) * b.speed) * nz,
        );
        a.x -= nx * 1.2;
        a.z -= nz * 1.2;
        b.x += nx * 1.2;
        b.z += nz * 1.2;
        a.speed *= 0.6;
        b.speed *= 0.6;
        spawnSparks((a.x + b.x) / 2, 0.8, (a.z + b.z) / 2, 6);
        if (closing > 8) {
          damageCop(a, 10 + closing * 0.9);
          damageCop(b, 10 + closing * 0.9);
        }
      }
    }
  }
}

function flashLights(cop, t) {
  const lights = cop.mesh.userData.lights;
  if (!lights || !lights.length) return;
  const phase = (Math.sin(t * 11 + cop.phase) > 0);
  lights[0].visible = phase;
  if (lights[1]) lights[1].visible = !phase;
}

export function checkArrest(dt) {
  if (G.mode !== 'playing' || player.dead) return;
  if (!player.onFoot && player.rideKind === 'heli' && player.altitude > 1.2) return;
  let near = 0;
  for (const c of cops) {
    if (!c.dead && Math.hypot(c.x - player.x, c.z - player.z) < 8.5) near++;
  }
  const slow = Math.hypot(player.vx, player.vz) < 1.6;
  if (near > 0 && slow) player.stuck += dt;
  else player.stuck = Math.max(0, player.stuck - dt * 2.8);
  if (player.stuck > 2.5) {
    player.stuck = 0;
    if (events.onArrested) events.onArrested();
  }
}
