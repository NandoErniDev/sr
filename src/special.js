import {
  THREE, scene, G, player, cops, traffic, airCops, clamp, wrapAngle, dist2,
  ABILITY_COOLDOWN, abilityForKind, SHIELD_TIME,
} from './state.js';
import { damageCop } from './police.js';
import { damageAirCop } from './aircops.js';
import { destroyCollider, eachColliderNear, pointBlocked } from './world.js';
import { spawnExplosion, spawnSparks, spawnSmoke } from './fx.js';
import { Sound } from './audio.js';
import { toast } from './ui.js';

const shellGeo = new THREE.SphereGeometry(0.42, 8, 6);
const shellMat = new THREE.MeshBasicMaterial({ color: 0xffc348 });
const rocketGeo = new THREE.CylinderGeometry(0.16, 0.26, 1.5, 6);
const rocketMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8 });
const bubbleGeo = new THREE.SphereGeometry(2.4, 18, 12);

const shells = [];
const rockets = [];
let bubble = null;
let ramHits = new Set();
let boostFxT = 0;

function ensureBubble() {
  if (bubble) return bubble;
  bubble = new THREE.Mesh(
    bubbleGeo,
    new THREE.MeshBasicMaterial({
      color: 0x5fe6ff, transparent: true, opacity: 0.18,
      side: THREE.DoubleSide, depthWrite: false,
    }),
  );
  bubble.visible = false;
  bubble.renderOrder = 5;
  scene.add(bubble);
  return bubble;
}

function fireShell() {
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const mesh = new THREE.Mesh(shellGeo, shellMat);
  mesh.position.set(player.x + fx * 3.2, 1.15, player.z + fz * 3.2);
  scene.add(mesh);
  shells.push({
    mesh,
    x: mesh.position.x,
    z: mesh.position.z,
    vx: fx * 72,
    vz: fz * 72,
    life: 1.6,
  });
  spawnSparks(mesh.position.x, 1.2, mesh.position.z, 8);
  G.shake = Math.min(1.1, G.shake + 0.22);
  Sound.cannon();
}

function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i];
    s.life -= dt;
    s.x += s.vx * dt;
    s.z += s.vz * dt;
    s.mesh.position.set(s.x, 1.15, s.z);
    let hit = s.life <= 0;
    if (!hit) {
      for (const cop of cops) {
        if (!cop.dead && dist2(cop.x, cop.z, s.x, s.z) < 3.1 ** 2) {
          hit = true;
          break;
        }
      }
    }
    if (!hit && pointBlocked(s.x, s.z, 0.6)) hit = true;
    if (!hit) continue;
    for (const cop of [...cops]) {
      if (!cop.dead && dist2(cop.x, cop.z, s.x, s.z) < 5.6 ** 2) damageCop(cop, 70);
    }
    eachColliderNear(s.x, s.z, 4.8, (c) => {
      if (c.destructible) destroyCollider(c);
    });
    spawnExplosion(s.x, s.z, 1.15);
    Sound.explosion();
    scene.remove(s.mesh);
    shells.splice(i, 1);
  }
}

function fireRockets() {
  const targets = airCops
    .filter((c) => !c.dead)
    .sort((a, b) => dist2(a.x, a.z, player.x, player.z) - dist2(b.x, b.z, player.x, player.z));
  const count = clamp(targets.length, 1, 2);
  for (let i = 0; i < count; i++) {
    const target = targets[i] || null;
    const yaw = player.yaw + (i === 0 ? -0.1 : 0.1);
    const mesh = new THREE.Mesh(rocketGeo, rocketMat);
    mesh.position.set(
      player.x + Math.sin(yaw) * 3,
      player.altitude + 1.15,
      player.z + Math.cos(yaw) * 3,
    );
    mesh.rotation.set(Math.PI / 2, yaw, 0);
    scene.add(mesh);
    rockets.push({
      mesh,
      x: mesh.position.x,
      y: mesh.position.y,
      z: mesh.position.z,
      yaw,
      target,
      life: 2.6,
    });
  }
  spawnSparks(
    player.x + Math.sin(player.yaw) * 3,
    player.altitude + 1.1,
    player.z + Math.cos(player.yaw) * 3,
    6,
  );
  Sound.rocket();
}

function updateRockets(dt) {
  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.life -= dt;
    let aim = r.target && !r.target.dead ? r.target : null;
    if (aim) {
      const want = Math.atan2(aim.x - r.x, aim.z - r.z);
      r.yaw = wrapAngle(r.yaw + clamp(wrapAngle(want - r.yaw), -3.4 * dt, 3.4 * dt));
      r.y = clamp(r.y + (aim.alt + 1.2 - r.y) * 2.2 * dt, 0.6, 26);
    }
    const speed = 58;
    r.x += Math.sin(r.yaw) * speed * dt;
    r.z += Math.cos(r.yaw) * speed * dt;
    r.mesh.position.set(r.x, r.y, r.z);
    r.mesh.rotation.set(Math.PI / 2, r.yaw, 0);
    let hit = r.life <= 0 || r.y < 0.25;
    if (!hit && aim) {
      const dy = r.y - (aim.alt + 1.2);
      if (dist2(r.x, r.z, aim.x, aim.z) < 4.6 ** 2 && Math.abs(dy) < 4.6) {
        damageAirCop(aim, 125);
        hit = true;
      }
    }
    if (hit) {
      spawnExplosion(r.x, r.z, 0.85);
      Sound.explosion();
      scene.remove(r.mesh);
      rockets.splice(i, 1);
    }
  }
}

function doRam() {
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  if (Math.random() < 0.6) {
    spawnSparks(player.x + fx * 3, 0.9, player.z + fz * 3, 1);
  }
  for (const cop of [...cops]) {
    if (cop.dead || ramHits.has(cop)) continue;
    if (dist2(cop.x, cop.z, player.x, player.z) > 5.8 ** 2) continue;
    ramHits.add(cop);
    damageCop(cop, 320);
    spawnSparks((cop.x + player.x) / 2, 1, (cop.z + player.z) / 2, 14);
    G.shake = Math.min(1.35, G.shake + 0.34);
    Sound.crash();
  }
  for (const car of traffic) {
    if (car.stopped > 0) continue;
    if (dist2(car.x, car.z, player.x, player.z) > 5.6 ** 2) continue;
    const d = Math.hypot(car.x - player.x, car.z - player.z) || 1;
    car.x += ((car.x - player.x) / d) * 7;
    car.z += ((car.z - player.z) / d) * 7;
    car.stopped = 4.5;
    car.mesh.position.set(car.x, 0, car.z);
    spawnSparks(car.x, 0.9, car.z, 8);
    Sound.honk();
  }
  eachColliderNear(player.x, player.z, 4.4, (c) => {
    if (c.destructible) destroyCollider(c);
  });
}

function updateBoost(dt) {
  if (player.boostT <= 0) return;
  boostFxT -= dt;
  if (boostFxT > 0) return;
  boostFxT = 0.05;
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  spawnSmoke(player.x - fx * 2.2, 0.55, player.z - fz * 2.2, 0xff8a2b, 0.55, 0.45);
  if (Math.random() < 0.6) {
    spawnSparks(player.x - fx * 2, 0.6, player.z - fz * 2, 2);
  }
}

function updateShield(dt) {
  const mesh = ensureBubble();
  const active = (G.mode === 'playing' || G.mode === 'dying') && player.shieldT > 0 && !player.dead;
  mesh.visible = active;
  if (!active) return;
  mesh.position.set(player.x, player.altitude + 1.15, player.z);
  const flash = player.shieldFlash > 0 ? player.shieldFlash * 0.5 : 0;
  const scale = 1 + Math.sin(performance.now() * 0.006) * 0.04 + flash;
  mesh.scale.setScalar(scale);
  mesh.material.opacity = 0.16 + Math.min(0.28, (player.shieldT / SHIELD_TIME) * 0.16) + flash * 0.4;
  mesh.rotation.y += dt * 0.7;
}

export function useAbility() {
  if (G.mode !== 'playing' || player.dead || player.onFoot) return false;
  if (player.abilityCd > 0) {
    Sound.ui();
    return false;
  }
  const ability = abilityForKind(player.rideKind);
  const cooldown = ABILITY_COOLDOWN[ability] || 8;
  player.ability = ability;
  player.abilityMax = cooldown;
  player.abilityCd = cooldown;
  if (ability === 'boost') {
    player.boostT = 1.8;
    boostFxT = 0;
    Sound.boost();
    toast('TURBO!', '', 0.8);
  } else if (ability === 'ram') {
    player.ramT = 1.05;
    player.boostT = Math.max(player.boostT, 0.7);
    ramHits = new Set();
    Sound.boost();
    toast('RAMME!', '', 0.8);
  } else if (ability === 'cannon') {
    fireShell();
  } else if (ability === 'rockets') {
    fireRockets();
  }
  return true;
}

export function updateSpecial(dt) {
  player.abilityCd = Math.max(0, player.abilityCd - dt);
  player.shieldT = Math.max(0, player.shieldT - dt);
  player.shieldFlash = Math.max(0, player.shieldFlash - dt);
  player.boostT = Math.max(0, player.boostT - dt);
  if (player.ramT > 0) {
    player.ramT = Math.max(0, player.ramT - dt);
    doRam();
  }
  if (G.combo > 0) {
    G.comboT -= dt;
    if (G.comboT <= 0) {
      G.combo = 0;
      G.comboT = 0;
    }
  }
  updateBoost(dt);
  updateShield(dt);
  updateShells(dt);
  updateRockets(dt);
}

export function resetSpecial() {
  for (const s of shells) scene.remove(s.mesh);
  shells.length = 0;
  for (const r of rockets) scene.remove(r.mesh);
  rockets.length = 0;
  if (bubble) bubble.visible = false;
  ramHits = new Set();
  player.boostT = 0;
  player.ramT = 0;
  player.shieldT = 0;
  player.shieldFlash = 0;
  player.abilityCd = 0;
  player.abilityMax = ABILITY_COOLDOWN.boost;
  boostFxT = 0;
}

export const specialState = {
  get shells() {
    return shells.length;
  },
  get rockets() {
    return rockets.length;
  },
};
