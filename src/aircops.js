import {
  THREE, G, player, airCops, scene, clamp, damp, wrapAngle, registerCombo,
} from './state.js';
import { addBox, buildHelicopterModel, mat } from './models.js';
import { spawnExplosion, spawnSparks, spawnSmoke } from './fx.js';
import { Sound } from './audio.js';
import { damagePlayer } from './actors.js';
import { toast } from './ui.js';

const AIR_HEALTH = 85;
const AIR_SPEED = 47;
const BULLET_SPEED = 64;
const BULLET_DAMAGE = 8;
const BULLET_LIFE = 2.4;
const PLAYER_HIT_RADIUS = 3.1;
const PLAYER_CENTER_Y = 1.5;

const bullets = [];
const wrecks = [];

const bulletGeo = new THREE.SphereGeometry(0.26, 6, 5);
const bulletMat = new THREE.MeshBasicMaterial({ color: 0xffd45e });

const air = {
  spawnT: 2.8,
  warned: false,
  leaveT: 0,
};

function isAirborne() {
  return !player.onFoot && !player.dead && player.rideKind === 'heli' && player.altitude > 1.3;
}

function targetCount() {
  if (G.wanted >= 6) return 3;
  if (G.wanted >= 4) return 2;
  return 1;
}

function spinRotor(cop, dt) {
  const rotor = cop.mesh.userData.rotor;
  const tail = cop.mesh.userData.tailRotor;
  if (rotor) rotor.rotation.y += dt * 34;
  if (tail) tail.rotation.x += dt * 42;
}

function spawnAirCop() {
  const mesh = buildHelicopterModel(0xf2f4f1, 0x16283c);
  if (mesh.userData.shadowMesh) mesh.userData.shadowMesh.visible = false;
  const beaconRed = addBox(mesh, 0.46, 0.2, 0.3, 0, 2.54, 0.2, mat(0xff2a1e));
  const beaconBlue = addBox(mesh, 0.46, 0.2, 0.3, 0, 2.54, -0.16, mat(0x2b7bff));

  const angle = player.yaw + Math.PI + (Math.random() - 0.5) * 2.2;
  const dist = 72 + Math.random() * 14;
  const x = player.x + Math.sin(angle) * dist;
  const z = player.z + Math.cos(angle) * dist;
  const alt = Math.max(9.5, player.altitude + 4 + Math.random() * 3);
  const yaw = Math.atan2(player.x - x, player.z - z);
  mesh.position.set(x, alt, z);
  mesh.rotation.y = yaw;
  scene.add(mesh);

  airCops.push({
    mesh,
    x,
    z,
    alt,
    yaw,
    vx: 0,
    vz: 0,
    health: AIR_HEALTH,
    maxHealth: AIR_HEALTH,
    fireT: 1.5 + Math.random() * 1.2,
    burst: 0,
    burstT: 0,
    orbit: Math.random() < 0.5 ? -1 : 1,
    ramCd: 0,
    smokeT: Math.random(),
    phase: Math.random() * 6,
    beaconRed,
    beaconBlue,
    dead: false,
  });

  if (!air.warned) {
    air.warned = true;
    toast('POLIZEI-HELIKOPTER!', 'alert', 1.7);
    Sound.levelUp();
  }
}

function fireBullet(cop) {
  if (bullets.length > 70) return;
  const lead = 0.45;
  const tx = player.x + player.vx * lead + (Math.random() - 0.5) * 2.6;
  const tz = player.z + player.vz * lead + (Math.random() - 0.5) * 2.6;
  const ty = player.altitude + PLAYER_CENTER_Y + (Math.random() - 0.5) * 1.8;
  const mx = cop.x + Math.sin(cop.yaw) * 3.6;
  const my = cop.alt + 1.2;
  const mz = cop.z + Math.cos(cop.yaw) * 3.6;
  const dx = tx - mx;
  const dy = ty - my;
  const dz = tz - mz;
  const len = Math.hypot(dx, dy, dz) || 1;

  const mesh = new THREE.Mesh(bulletGeo, bulletMat);
  mesh.position.set(mx, my, mz);
  mesh.scale.set(1, 1, 2.6);
  mesh.rotation.y = Math.atan2(dx, dz);
  scene.add(mesh);
  bullets.push({
    mesh,
    x: mx,
    y: my,
    z: mz,
    vx: (dx / len) * BULLET_SPEED,
    vy: (dy / len) * BULLET_SPEED,
    vz: (dz / len) * BULLET_SPEED,
    life: BULLET_LIFE,
  });
  spawnSparks(mx, my, mz, 2);
}

function updateBullets(dt) {
  const flying = isAirborne();
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.mesh.position.set(b.x, b.y, b.z);
    b.mesh.rotation.y = Math.atan2(b.vx, b.vz);

    let hitPlayer = false;
    if (flying) {
      const pd = Math.hypot(b.x - player.x, b.z - player.z);
      if (pd < PLAYER_HIT_RADIUS && Math.abs(b.y - (player.altitude + PLAYER_CENTER_Y)) < 2.7) {
        hitPlayer = true;
      }
    }
    const hitGround = b.y < 0.12;
    if (hitPlayer) {
      spawnSparks(b.x, b.y, b.z, 9);
      damagePlayer(BULLET_DAMAGE, 'police-heli');
    } else if (hitGround) {
      spawnSparks(b.x, 0.2, b.z, 4);
    }
    if (hitPlayer || hitGround || b.life <= 0) {
      scene.remove(b.mesh);
      bullets.splice(i, 1);
    }
  }
}

function damageAirCop(cop, amount) {
  if (cop.dead) return;
  cop.health -= amount;
  spawnSparks(cop.x, cop.alt + 1.4, cop.z, 5);
  if (cop.health <= 0) killAirCop(cop);
}

function killAirCop(cop) {
  if (cop.dead) return;
  cop.dead = true;
  const idx = airCops.indexOf(cop);
  if (idx >= 0) airCops.splice(idx, 1);
  wrecks.push({
    mesh: cop.mesh,
    x: cop.x,
    z: cop.z,
    y: cop.alt,
    vx: cop.vx * 0.5,
    vy: 3.5,
    vz: cop.vz * 0.5,
    spinX: (Math.random() - 0.5) * 6,
    spinZ: (Math.random() - 0.5) * 7,
    life: 8,
  });
  const mult = registerCombo();
  G.copsKilled += 1;
  G.cash += 25 * mult;
  G.shake = Math.min(1.4, G.shake + 0.65);
  spawnSparks(cop.x, cop.alt + 1.4, cop.z, 26);
  for (let i = 0; i < 4; i++) {
    spawnSmoke(
      cop.x + (Math.random() - 0.5) * 2,
      cop.alt + 1 + Math.random() * 1.5,
      cop.z + (Math.random() - 0.5) * 2,
      i % 2 ? 0x3b3a35 : 0x8a8577,
      0.9,
      1.4,
    );
  }
  Sound.explosion();
  toast('POLIZEI-HELIKOPTER ZERSTÖRT', '', 1.5);
}

function updateWrecks(dt) {
  for (let i = wrecks.length - 1; i >= 0; i--) {
    const w = wrecks[i];
    w.life -= dt;
    w.vy -= 17 * dt;
    w.y += w.vy * dt;
    w.x += w.vx * dt;
    w.z += w.vz * dt;
    w.mesh.position.set(w.x, Math.max(0.35, w.y), w.z);
    w.mesh.rotation.x += w.spinX * dt;
    w.mesh.rotation.z += w.spinZ * dt;
    const rotor = w.mesh.userData.rotor;
    if (rotor) rotor.rotation.y += dt * 18;
    if (w.y <= 0.4 || w.life <= 0) {
      spawnExplosion(w.x, w.z, 1.5);
      Sound.explosion();
      scene.remove(w.mesh);
      wrecks.splice(i, 1);
    }
  }
}

function ramAirCop(cop) {
  cop.ramCd = 0.7;
  const dx = cop.x - player.x;
  const dz = cop.z - player.z;
  const d = Math.hypot(dx, dz) || 1;
  const nx = dx / d;
  const nz = dz / d;
  const closing = Math.max(0, (player.vx - cop.vx) * nx + (player.vz - cop.vz) * nz);
  damageAirCop(cop, 34 + closing * 1.1);
  damagePlayer(clamp(6 + closing * 0.22, 6, 16), 'heli-ram', true);
  player.x -= nx * 1.6;
  player.z -= nz * 1.6;
  cop.x += nx * 3.2;
  cop.z += nz * 3.2;
  player.vx -= nx * 5;
  player.vz -= nz * 5;
  player.speed *= 0.82;
  cop.vx += nx * 9;
  cop.vz += nz * 9;
  spawnSparks((player.x + cop.x) / 2, player.altitude + 1.8, (player.z + cop.z) / 2, 16);
  G.shake = Math.min(1.4, G.shake + 0.4);
  Sound.crash();
  if (!cop.dead) cop.mesh.position.set(cop.x, cop.alt, cop.z);
}

export function updateAirCops(dt, t) {
  if (G.mode !== 'playing') {
    clearAirCops();
    return;
  }

  if (!isAirborne()) {
    air.leaveT += dt;
    air.spawnT = Math.min(air.spawnT, 2.6);
    if (airCops.length && air.leaveT > 2.6) clearAirCops();
    for (const cop of airCops) {
      const dx = cop.x - player.x;
      const dz = cop.z - player.z;
      const d = Math.hypot(dx, dz) || 1;
      cop.x += (dx / d) * 24 * dt;
      cop.z += (dz / d) * 24 * dt;
      cop.alt = damp(cop.alt, 22, 0.8, dt);
      cop.mesh.position.set(cop.x, cop.alt, cop.z);
      spinRotor(cop, dt);
    }
    updateBullets(dt);
    updateWrecks(dt);
    return;
  }

  air.leaveT = 0;
  if (airCops.length < targetCount()) {
    air.spawnT -= dt;
    if (air.spawnT <= 0) {
      spawnAirCop();
      air.spawnT = 6 + Math.random() * 3;
    }
  } else {
    air.spawnT = Math.max(air.spawnT, 2.5);
  }

  for (const cop of [...airCops]) {
    if (cop.dead) continue;
    let dx = player.x - cop.x;
    let dz = player.z - cop.z;
    let dist = Math.hypot(dx, dz) || 0.001;
    let nx = dx / dist;
    let nz = dz / dist;

    if (dist > 150) {
      const a = player.yaw + Math.PI + (Math.random() - 0.5) * 1.6;
      cop.x = player.x + Math.sin(a) * 85;
      cop.z = player.z + Math.cos(a) * 85;
      cop.alt = player.altitude + 4;
      cop.vx = 0;
      cop.vz = 0;
      dx = player.x - cop.x;
      dz = player.z - cop.z;
      dist = Math.hypot(dx, dz) || 0.001;
      nx = dx / dist;
      nz = dz / dist;
    }

    const targetYaw = Math.atan2(dx, dz);
    const diff = wrapAngle(targetYaw - cop.yaw);
    cop.yaw = wrapAngle(cop.yaw + clamp(diff, -1.6 * dt, 1.6 * dt));

    let mx = 0;
    let mz = 0;
    if (dist > 25) {
      mx = nx * AIR_SPEED;
      mz = nz * AIR_SPEED;
    } else if (dist < 12) {
      mx = -nx * AIR_SPEED * 0.8;
      mz = -nz * AIR_SPEED * 0.8;
    } else {
      mx = nz * cop.orbit * 17 + nx * 4;
      mz = -nx * cop.orbit * 17 + nz * 4;
    }
    cop.vx = damp(cop.vx, mx, 2.1, dt);
    cop.vz = damp(cop.vz, mz, 2.1, dt);
    cop.x += cop.vx * dt;
    cop.z += cop.vz * dt;
    cop.alt = damp(cop.alt, clamp(player.altitude + 2.6, 7.5, 16), 1.3, dt);
    cop.mesh.position.set(cop.x, cop.alt, cop.z);
    cop.mesh.rotation.y = cop.yaw;
    cop.mesh.rotation.z = damp(cop.mesh.rotation.z, clamp(diff, -0.7, 0.7) * 0.45, 3, dt);
    spinRotor(cop, dt);

    const blink = Math.sin(t * 11 + cop.phase) > 0;
    cop.beaconRed.visible = blink;
    cop.beaconBlue.visible = !blink;

    if (cop.health < cop.maxHealth * 0.5) {
      cop.smokeT -= dt;
      if (cop.smokeT <= 0) {
        cop.smokeT = 0.22;
        spawnSmoke(cop.x, cop.alt + 1.6, cop.z, 0x3b3a35, 0.7, 0.9);
      }
    }

    if (cop.burst > 0 && !player.landing) {
      cop.burstT -= dt;
      if (cop.burstT <= 0) {
        fireBullet(cop);
        cop.burst -= 1;
        cop.burstT = 0.13;
      }
    }
    cop.fireT -= dt;
    if (cop.fireT <= 0 && cop.burst <= 0 && dist < 62 && !player.landing) {
      cop.burst = 4 + Math.min(4, G.wanted);
      cop.burstT = 0;
      cop.fireT = Math.max(1.8, 3.3 - G.wanted * 0.16) + Math.random() * 0.6;
      Sound.crash();
    }

    cop.ramCd = Math.max(0, cop.ramCd - dt);
    const ramDist = Math.hypot(player.x - cop.x, player.z - cop.z);
    if (ramDist < 5.2 && Math.abs(player.altitude + PLAYER_CENTER_Y - cop.alt) < 3.6 && cop.ramCd <= 0) {
      ramAirCop(cop);
    }
  }

  updateBullets(dt);
  updateWrecks(dt);
}

export function clearAirCops() {
  for (const cop of airCops) scene.remove(cop.mesh);
  airCops.length = 0;
  for (const b of bullets) scene.remove(b.mesh);
  bullets.length = 0;
  for (const w of wrecks) scene.remove(w.mesh);
  wrecks.length = 0;
  air.leaveT = 0;
}

export function resetAirCops() {
  clearAirCops();
  air.spawnT = 2.8;
  air.warned = false;
}

export { damageAirCop };
