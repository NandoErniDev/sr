import {
  THREE, G, player, traffic, cops, scene, save, CAR_BY_ID, BLOCK,
  clamp, damp, wrapAngle, events, dist2, abilityForKind, ABILITY_COOLDOWN,
  registerCombo, comboMultiplier, SHIELD_TIME,
} from './state.js';
import { buildCarModel, buildPersonModel, updateCarWheels } from './models.js';
import { destroyCollider, eachColliderNear, pointBlocked, worldEvents } from './world.js';
import {
  addSkid, spawnDust, spawnExplosion, spawnSmoke, spawnTireSmoke, spawnSparks,
} from './fx.js';
import { Sound } from './audio.js';
import { toast } from './ui.js';
import { HELIPAD, initHelipad, resetHelipad, takeHelipadHeli, helipadReady } from './helipad.js';
import { onRoadAt, verticalCenterX, horizontalCenterZ } from './roads.js';

const TRAFFIC_COLORS = [0x5cb9ab, 0xe0a23b, 0xcf5b43, 0x7194cf, 0xd8d3c1, 0x5a9d61, 0xb26ba8];
const TRAFFIC_KINDS = ['sedan', 'sedan', 'sedan', 'muscle', 'pickup', 'suv'];
const RIDE_NAMES = { police: 'POLIZEI', swat: 'SWAT', army: 'NATIONALGARDE', tank: 'PANZER' };
const WALK_SPEED = 7.2;
const WALK_SPRINT = 10.4;
const RIDE_RANGE = 5.2;

export function isOnRoad(x, z) {
  return onRoadAt(x, z);
}

export function resetPlayerCar() {
  if (player.mesh) {
    scene.remove(player.mesh);
    player.mesh = null;
  }
  const cfg = CAR_BY_ID(save.car);
  player.activeTop = cfg.top;
  player.rideName = cfg.name;
  player.rideKind = cfg.kind;
  player.rideColor = cfg.color;
  player.rideAccent = cfg.accent;
  const ability = abilityForKind(cfg.kind);
  player.ability = ability;
  player.abilityMax = ABILITY_COOLDOWN[ability] || 8;
  player.abilityCd = 0;
  player.boostT = 0;
  player.ramT = 0;
  player.onFoot = false;
  player.altitude = 0;
  player.landing = false;
  player.nearRide = null;
  player.nearRideName = null;
  player.interactCd = 0;
  player.dustT = 0;
  if (player.walkMesh) player.walkMesh.visible = false;
  player.maxHealth = cfg.health;
  player.health = cfg.health;
  player.dead = false;
  player.hitCd = 0;
  player.stuck = 0;
  player.speed = 0;
  player.vx = 0;
  player.vz = 0;
  player.steer = 0;
  player.dustT = 0;
  player.smokeT = 0;
  player.skidT = 0;
  player.wheelSpin = 0;
  player.mesh = buildCarModel(cfg.kind, cfg.color, cfg.accent);
  player.mesh.position.set(player.x, 0, player.z);
  player.mesh.rotation.y = player.yaw;
  scene.add(player.mesh);
}

export function clearPlayerExtras() {
  for (const record of player.stash) {
    if (record.mesh) scene.remove(record.mesh);
  }
  player.stash.length = 0;
  if (player.walkMesh) {
    scene.remove(player.walkMesh);
    player.walkMesh = null;
  }
  player.onFoot = false;
  player.altitude = 0;
  player.landing = false;
  player.nearRide = null;
  player.nearRideName = null;
}

export function resetActors(withChase = false) {
  clearPlayerExtras();
  clearTraffic();
  if (player.mesh) {
    scene.remove(player.mesh);
    player.mesh = null;
  }
  player.x = 0;
  player.z = 40;
  player.yaw = Math.PI;
  player.vx = 0;
  player.vz = 0;
  player.speed = 0;
  player.steer = 0;
  player.dead = false;
  player.hitCd = 0;
  player.stuck = 0;
  resetPlayerCar();
  initHelipad();
  resetHelipad();
  if (withChase) initTraffic();
}

export function updatePlayer(dt, input) {
  if (player.dead || G.mode !== 'playing') return;
  player.hitCd = Math.max(0, player.hitCd - dt);
  player.interactCd = Math.max(0, player.interactCd - dt);
  G.runTime += dt;

  if (player.onFoot) {
    updateOnFoot(dt, input);
    return;
  }
  if (player.rideKind === 'heli') {
    updateHeliRide(dt, input);
    return;
  }

  const onRoad = isOnRoad(player.x, player.z);
  player.onRoad = onRoad;

  // Isometric camera mirrors the screen: right input has to steer clockwise.
  const steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  player.steer = damp(player.steer, steerIn, 8.5, dt);

  const boosting = player.boostT > 0;
  const top = player.activeTop * (onRoad ? 1 : 0.72) * (input.drift ? 0.94 : 1) * (boosting ? 1.55 : 1);
  let target = top;
  if (input.brake) target = -9.5;
  player.speed = damp(player.speed, target, input.brake ? 3.2 : boosting ? 3.6 : 1.42, dt);

  const moving = Math.abs(player.speed) > 0.5;
  const gripFactor = clamp(Math.abs(player.speed) / 18, 0, 1);
  const turn = (1.55 + 1.25 * gripFactor) * (input.drift ? 1.55 : 1);
  if (moving) {
    player.yaw = wrapAngle(player.yaw + player.steer * turn * dt * (player.speed < 0 ? -1 : 1));
  }

  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const grip = input.drift ? 2.05 : (onRoad ? 8.2 : 5.0);
  player.vx = damp(player.vx, fx * player.speed, grip, dt);
  player.vz = damp(player.vz, fz * player.speed, grip, dt);
  const stepX = player.vx * dt;
  const stepZ = player.vz * dt;
  player.x += stepX;
  player.z += stepZ;
  G.distance += Math.hypot(stepX, stepZ);

  collidePlayer();

  if (player.mesh) {
    player.mesh.position.set(player.x, 0, player.z);
    player.mesh.rotation.y = player.yaw;
    player.mesh.rotation.z = -player.steer * 0.075 * gripFactor;
    updateCarWheels(player.mesh, player.speed, dt, player.steer);
  }

  const rx = Math.cos(player.yaw);
  const rz = -Math.sin(player.yaw);
  const lateral = player.vx * rx + player.vz * rz;
  const sliding = Math.abs(lateral) > 4.1;
  player.skidT -= dt;
  if ((input.drift || sliding) && Math.abs(player.speed) > 5 && player.skidT <= 0) {
    player.skidT = 0.105;
    const backX = player.x - fx * 1.35;
    const backZ = player.z - fz * 1.35;
    addSkid(backX + rx * 0.82, backZ + rz * 0.82, player.yaw);
    addSkid(backX - rx * 0.82, backZ - rz * 0.82, player.yaw);
    if (Math.random() < 0.7) spawnTireSmoke(backX + (Math.random() - 0.5) * 1.5, backZ + (Math.random() - 0.5) * 1.5);
  }

  if (!onRoad && Math.abs(player.speed) > 4) {
    player.dustT -= dt;
    if (player.dustT <= 0) {
      player.dustT = 0.085;
      spawnDust(player.x - fx * 1.4 + (Math.random() - 0.5) * 1.4, player.z - fz * 1.4 + (Math.random() - 0.5) * 1.4);
    }
  }

  if (player.health < 58 && Math.abs(player.speed) > 2) {
    player.smokeT -= dt;
    if (player.smokeT <= 0) {
      player.smokeT = player.health < 26 ? 0.12 : 0.28;
      spawnSmoke(
        player.x + fx * 1.2 + (Math.random() - 0.5) * 0.5,
        1.05,
        player.z + fz * 1.2 + (Math.random() - 0.5) * 0.5,
        player.health < 26 ? 0x2c2c29 : 0x77756d,
        player.health < 26 ? 0.9 : 0.6,
        1.1,
      );
      if (player.health < 26 && Math.random() < 0.5) spawnSparks(player.x + fx, 0.7, player.z + fz, 2);
    }
  }
}

function ensureWalkMesh() {
  if (!player.walkMesh) {
    player.walkMesh = buildPersonModel(0xe8452e);
    player.walkMesh.position.set(player.x, 0, player.z);
    scene.add(player.walkMesh);
  }
  player.walkMesh.visible = true;
  return player.walkMesh;
}

function nearestRide() {
  let best = null;
  let bestD = RIDE_RANGE * RIDE_RANGE;
  const consider = (type, data, name) => {
    const d = dist2(player.x, player.z, data.x, data.z);
    if (d < bestD) {
      bestD = d;
      best = { type, data, name, x: data.x, z: data.z };
    }
  };
  for (const record of player.stash) consider('stash', record, record.name);
  for (const car of traffic) consider('traffic', car, car.name || 'CIVIL');
  for (const cop of cops) {
    if (!cop.dead) consider('cop', cop, RIDE_NAMES[cop.type] || 'POLIZEI');
  }
  if (helipadReady()) {
    const d = dist2(player.x, player.z, HELIPAD.x, HELIPAD.z);
    if (d < (RIDE_RANGE + 3.8) ** 2 && (!best || d < bestD)) {
      bestD = d;
      best = { type: 'heli', data: null, name: 'HELIKOPTER', x: HELIPAD.x, z: HELIPAD.z };
    }
  }
  return best;
}

function updateOnFoot(dt, input) {
  // Gleiche Steuerung wie im Auto: laeuft von selbst, A/D lenkt, S bremst.
  const steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  player.steer = damp(player.steer, steerIn, 9, dt);

  const target = input.brake ? -2.8 : (input.drift ? WALK_SPRINT : WALK_SPEED);
  player.speed = damp(player.speed, target, input.brake ? 6.5 : 2.4, dt);
  player.yaw = wrapAngle(player.yaw + player.steer * 2.35 * dt * (player.speed < 0 ? -1 : 1));

  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  player.vx = fx * player.speed;
  player.vz = fz * player.speed;
  const moving = Math.abs(player.speed) > 0.35;
  if (moving) {
    const nx = player.x + player.vx * dt;
    const nz = player.z + player.vz * dt;
    if (!pointBlocked(nx, nz, 0.45)) {
      player.x = nx;
      player.z = nz;
    } else if (!pointBlocked(nx, player.z, 0.45)) {
      player.x = nx;
      player.speed *= 0.72;
    } else if (!pointBlocked(player.x, nz, 0.45)) {
      player.z = nz;
      player.speed *= 0.72;
    } else {
      player.speed = 0;
    }
    player.walkPhase += dt * (Math.abs(player.speed) > WALK_SPEED + 0.3 ? 15 : 10);
    player.dustT -= dt;
    if (player.dustT <= 0 && Math.abs(player.speed) > 4) {
      player.dustT = 0.26;
      spawnDust(player.x, player.z);
    }
  }
  const walk = ensureWalkMesh();
  walk.position.set(player.x, 0, player.z);
  walk.rotation.set(0, player.yaw, -player.steer * 0.06);
  const swing = moving ? Math.sin(player.walkPhase) * (player.speed < 0 ? 0.55 : 0.7) : 0;
  const limbs = walk.userData.limbs;
  if (limbs) {
    limbs.legs[0].rotation.x = swing;
    limbs.legs[1].rotation.x = -swing;
    limbs.arms[0].rotation.x = -swing * 0.8;
    limbs.arms[1].rotation.x = swing * 0.8;
  }
  player.nearRide = nearestRide();
  player.nearRideName = player.nearRide ? player.nearRide.name : null;
}

function updateHeliRide(dt, input) {
  const steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  player.steer = damp(player.steer, steerIn, 5.5, dt);
  const target = player.landing || input.brake ? 0 : (input.drift ? 40 : 30);
  player.speed = damp(player.speed, target, player.landing ? 5 : 1.15, dt);
  if (!player.landing) {
    player.yaw = wrapAngle(player.yaw + player.steer * 1.75 * dt);
  }
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  player.vx = damp(player.vx, fx * player.speed, 3.4, dt);
  player.vz = damp(player.vz, fz * player.speed, 3.4, dt);
  const stepX = player.vx * dt;
  const stepZ = player.vz * dt;
  player.x += stepX;
  player.z += stepZ;
  G.distance += Math.hypot(stepX, stepZ);

  player.altitude = damp(player.altitude, player.landing ? 0 : 7, player.landing ? 3.4 : 2.2, dt);
  const mesh = player.mesh;
  if (mesh) {
    mesh.position.set(player.x, player.altitude, player.z);
    mesh.rotation.set(0, player.yaw, -player.steer * 0.16);
    if (mesh.userData.shadowMesh) mesh.userData.shadowMesh.visible = player.altitude < 0.4;
    if (mesh.userData.rotor) mesh.userData.rotor.rotation.y += dt * (30 + player.speed * 0.25);
    if (mesh.userData.tailRotor) mesh.userData.tailRotor.rotation.x += dt * (38 + player.speed * 0.3);
  }
  player.dustT -= dt;
  if (player.altitude < 2.4 && player.dustT <= 0) {
    player.dustT = 0.12;
    spawnDust(player.x + (Math.random() - 0.5) * 3, player.z + (Math.random() - 0.5) * 3);
  }
  if (player.landing && player.altitude < 0.18) {
    player.altitude = 0;
    exitRide();
    return;
  }
  player.nearRide = null;
  player.nearRideName = null;
}

function exitRide() {
  if (player.onFoot || !player.mesh) return;
  if (player.rideKind === 'heli') {
    player.altitude = 0;
    player.landing = false;
    player.mesh.position.y = 0;
    if (player.mesh.userData.shadowMesh) player.mesh.userData.shadowMesh.visible = true;
  }
  const carX = player.x;
  const carZ = player.z;
  const yaw = player.yaw;
  const record = {
    mesh: player.mesh,
    x: carX,
    z: carZ,
    yaw,
    top: player.activeTop,
    name: player.rideName,
    kind: player.rideKind,
    color: player.rideColor,
    accent: player.rideAccent,
    health: player.health,
    maxHealth: player.maxHealth,
  };
  record.mesh.rotation.z = 0;
  player.mesh = null;
  player.stash.push(record);
  while (player.stash.length > 3) {
    const old = player.stash.shift();
    if (old.mesh) scene.remove(old.mesh);
  }
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const options = [
    [carX + rx * 2.5 + fx * 0.3, carZ + rz * 2.5 + fz * 0.3],
    [carX - rx * 2.5 + fx * 0.3, carZ - rz * 2.5 + fz * 0.3],
    [carX - fx * 2.8, carZ - fz * 2.8],
  ];
  let px = carX;
  let pz = carZ;
  let found = false;
  for (const [x, z] of options) {
    if (!pointBlocked(x, z, 0.5)) {
      px = x;
      pz = z;
      found = true;
      break;
    }
  }
  if (!found) {
    outer: for (let r = 3.5; r <= 16; r += 2.5) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const x = carX + Math.cos(a) * r;
        const z = carZ + Math.sin(a) * r;
        if (!pointBlocked(x, z, 0.5)) {
          px = x;
          pz = z;
          break outer;
        }
      }
    }
  }
  player.x = px;
  player.z = pz;
  player.yaw = yaw;
  player.onFoot = true;
  player.speed = 0;
  player.vx = 0;
  player.vz = 0;
  player.steer = 0;
  player.walkPhase = 0;
  player.nearRide = record;
  player.nearRideName = record.name;
  player.interactCd = 0.35;
  const walk = ensureWalkMesh();
  walk.position.set(px, 0, pz);
  walk.rotation.y = yaw;
  toast('AUSGESTIEGEN', '', 1.1);
  Sound.ui();
}

function enterRide() {
  const target = nearestRide();
  if (!target) {
    toast('KEIN FAHRZEUG IN DER NÄHE', 'alert', 1.1);
    Sound.ui();
    return;
  }
  let data = target.data;
  let mesh;
  let x;
  let z;
  let yaw;
  let top;
  let name;
  let kind;
  let color;
  let accent;
  let maxHealth;
  let health;
  if (target.type === 'stash') {
    const idx = player.stash.indexOf(data);
    if (idx < 0) return;
    player.stash.splice(idx, 1);
    mesh = data.mesh;
    x = data.x;
    z = data.z;
    yaw = data.yaw;
    top = data.top;
    name = data.name;
    kind = data.kind;
    color = data.color;
    accent = data.accent;
    maxHealth = data.maxHealth;
    health = data.health;
  } else if (target.type === 'traffic') {
    const idx = traffic.indexOf(data);
    if (idx < 0) return;
    traffic.splice(idx, 1);
    mesh = data.mesh;
    x = data.x;
    z = data.z;
    yaw = data.yaw;
    top = data.top || 26;
    name = 'CIVIL';
    kind = data.kind || 'sedan';
    color = data.color || 0x5cb9ab;
    accent = 0x1c1c1c;
    maxHealth = data.maxHealth || 75;
    health = maxHealth;
  } else if (target.type === 'heli') {
    mesh = takeHelipadHeli();
    if (!mesh) {
      toast('HELIKOPTER NICHT BEREIT', 'alert', 1.1);
      Sound.ui();
      return;
    }
    x = HELIPAD.x;
    z = HELIPAD.z;
    yaw = mesh.rotation.y;
    top = 40;
    name = 'HELIKOPTER';
    kind = 'heli';
    color = 0xe0a23b;
    accent = 0x24282c;
    maxHealth = 140;
    health = 140;
  } else {
    const idx = cops.indexOf(data);
    if (idx < 0) return;
    cops.splice(idx, 1);
    mesh = data.mesh;
    x = data.x;
    z = data.z;
    yaw = data.yaw;
    top = data.maxSpeed || 28;
    name = RIDE_NAMES[data.type] || 'POLIZEI';
    kind = data.type;
    color = data.color || 0xf7f4ea;
    accent = data.accent || 0x111417;
    maxHealth = Math.max(70, data.maxHealth || 36);
    health = maxHealth;
  }
  if (!mesh) return;
  player.mesh = mesh;
  player.x = x;
  player.z = z;
  player.yaw = yaw;
  player.mesh.position.set(x, 0, z);
  player.mesh.rotation.set(0, yaw, 0);
  player.activeTop = top;
  player.rideName = name;
  player.rideKind = kind;
  player.rideColor = color;
  player.rideAccent = accent;
  const ability = abilityForKind(kind);
  player.ability = ability;
  player.abilityMax = ABILITY_COOLDOWN[ability] || 8;
  player.maxHealth = maxHealth;
  player.health = health;
  player.onFoot = false;
  player.altitude = 0;
  player.landing = false;
  player.nearRide = null;
  player.nearRideName = null;
  player.speed = 0;
  player.vx = 0;
  player.vz = 0;
  player.steer = 0;
  player.hitCd = 0.4;
  player.interactCd = 0.4;
  if (player.walkMesh) player.walkMesh.visible = false;
  toast(`${name} EINGESTIEGEN`, '', 1.2);
  Sound.ui();
}

export function toggleRide() {
  if (G.mode !== 'playing' || player.dead || player.interactCd > 0) return;
  if (player.onFoot) {
    enterRide();
  } else if (player.rideKind === 'heli' && player.altitude > 0.5) {
    player.landing = true;
    toast('LANDEN', '', 0.8);
    Sound.ui();
  } else {
    exitRide();
  }
}

function collidePlayer() {
  const radius = 1.2;
  eachColliderNear(player.x, player.z, 3.4, (c) => {
    if (c.dead) return;
    let nx = 0;
    let nz = 0;
    let pen = 0;
    if (c.hw != null) {
      const nearestX = clamp(player.x, c.x - c.hw, c.x + c.hw);
      const nearestZ = clamp(player.z, c.z - c.hd, c.z + c.hd);
      let dx = player.x - nearestX;
      let dz = player.z - nearestZ;
      const d = Math.hypot(dx, dz);
      if (d > 0.0001) {
        if (d >= radius) return;
        nx = dx / d;
        nz = dz / d;
        pen = radius - d;
      } else {
        const left = player.x - (c.x - c.hw);
        const right = (c.x + c.hw) - player.x;
        const top = player.z - (c.z - c.hd);
        const bottom = (c.z + c.hd) - player.z;
        const min = Math.min(left, right, top, bottom);
        if (min === left) { nx = -1; pen = left + radius; }
        else if (min === right) { nx = 1; pen = right + radius; }
        else if (min === top) { nz = -1; pen = top + radius; }
        else { nz = 1; pen = bottom + radius; }
      }
    } else {
      let dx = player.x - c.x;
      let dz = player.z - c.z;
      const d = Math.hypot(dx, dz);
      const rr = radius + (c.r || 1);
      if (d >= rr) return;
      if (d < 0.0001) { dx = 1; dz = 0; }
      nx = dx / d;
      nz = dz / d;
      pen = rr - d;
    }

    const impact = Math.max(0, -(player.vx * nx + player.vz * nz));
    if (c.destructible && impact > 2.7) {
      player.speed *= 0.9;
      player.vx *= 0.92;
      player.vz *= 0.92;
      destroyCollider(c);
      return;
    }

    player.x += nx * pen;
    player.z += nz * pen;
    const vn = player.vx * nx + player.vz * nz;
    if (vn < 0) {
      player.vx -= nx * vn * 1.28;
      player.vz -= nz * vn * 1.28;
      player.speed *= 0.24;
    }
    if (impact > 4.2) {
      G.shake = Math.min(1.1, G.shake + impact * 0.012);
      if (c.kind === 'parked') damagePlayer(Math.min(18, 4 + impact * 0.55));
      else damagePlayer(Math.min(30, (impact - 3.4) * (c.kind === 'building' ? 1.5 : 1)));
    }
  });
}

worldEvents.onPickup = (pickup) => {
  if (pickup.type === 'bill') {
    G.cash += pickup.value;
    Sound.pickup();
  } else if (pickup.type === 'star') {
    G.starScore += pickup.value;
    Sound.star();
  } else if (pickup.type === 'shield') {
    player.shieldT = pickup.value || SHIELD_TIME;
    player.shieldFlash = 0.4;
    Sound.shield();
  } else {
    player.health = Math.min(player.maxHealth, player.health + pickup.value);
    Sound.repair();
  }
  if (events.onPickup) events.onPickup(pickup);
};

worldEvents.onBreak = (c) => {
  const significant = c.explosive || (c.score || 0) >= 3;
  const mult = significant ? registerCombo() : comboMultiplier();
  G.propScore += c.score || 0;
  G.cash += Math.round((c.cash || 0) * mult);
  Sound.crash();
  if (c.explosive) {
    spawnExplosion(c.x, c.z, 0.65);
    if (Math.hypot(player.x - c.x, player.z - c.z) < 6) damagePlayer(9, 'explosion');
  } else {
    spawnSparks(c.x, 0.7, c.z, 5);
  }
  if (events.onPropBreak) events.onPropBreak(c);
};

export function damagePlayer(amount, source = 'hit', force = false) {
  if (G.mode !== 'playing' || player.dead) return;
  if (player.shieldT > 0) {
    player.shieldFlash = 0.45;
    player.hitCd = Math.max(player.hitCd, 0.25);
    spawnSparks(player.x, player.altitude + 1, player.z, 6);
    Sound.shield();
    return;
  }
  if (!force && player.hitCd > 0) return;
  const dmg = Math.max(1, amount);
  player.health = Math.max(0, player.health - dmg);
  player.hitCd = 0.3;
  G.hurt = Math.min(1, G.hurt + 0.35 + dmg * 0.015);
  G.shake = Math.min(1.25, G.shake + 0.18 + dmg * 0.012);
  Sound.crash();
  if (events.onDamage) events.onDamage(dmg, source);
  if (player.health <= 0) {
    player.dead = true;
    player.speed = 0;
    player.vx = 0;
    player.vz = 0;
    if (player.onFoot) {
      if (events.onArrested) events.onArrested();
    } else if (events.onWrecked) {
      events.onWrecked();
    }
  }
}

/* ------------------------------------------------------------------ traffic */

let trafficStarted = false;

function roadSpawn(forced = null) {
  if (forced) return forced;
  const vertical = Math.random() < 0.5;
  const dir = Math.random() < 0.5 ? 1 : -1;
  const lane = dir > 0 ? -3.2 : 3.2;
  if (vertical) {
    const line = Math.round((player.x + (Math.random() * 2 - 1) * BLOCK) / BLOCK);
    const z = player.z + (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 90);
    return {
      x: verticalCenterX(z, line) + lane, z,
      yaw: dir > 0 ? 0 : Math.PI,
      road: { axis: 'z', line, dir, lane },
    };
  }
  const line = Math.round((player.z + (Math.random() * 2 - 1) * BLOCK) / BLOCK);
  const x = player.x + (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 90);
  return {
    x, z: horizontalCenterZ(x, line) + lane,
    yaw: dir > 0 ? Math.PI / 2 : -Math.PI / 2,
    road: { axis: 'x', line, dir, lane },
  };
}

function makeTrafficCar(pos) {
  const color = TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)];
  const kind = TRAFFIC_KINDS[Math.floor(Math.random() * TRAFFIC_KINDS.length)];
  const mesh = buildCarModel(kind, color, 0x1c1c1c);
  mesh.position.set(pos.x, 0, pos.z);
  mesh.rotation.y = pos.yaw;
  scene.add(mesh);
  const top = kind === 'suv' ? 24 : kind === 'pickup' ? 25 : kind === 'muscle' ? 29 : 27;
  return {
    mesh,
    x: pos.x,
    z: pos.z,
    yaw: pos.yaw,
    speed: 7 + Math.random() * 6,
    stopped: 0,
    phase: Math.random() * 10,
    color,
    kind,
    top,
    name: 'CIVIL',
    health: 75,
    maxHealth: 75,
    road: pos.road || null,
  };
}

export function initTraffic() {
  clearTraffic();
  const z1 = player.z - 34;
  traffic.push(makeTrafficCar({
    x: verticalCenterX(z1, 0) - 3.2, z: z1, yaw: 0,
    road: { axis: 'z', line: 0, dir: 1, lane: -3.2 },
  }));
  const z2 = player.z - 100;
  traffic.push(makeTrafficCar({
    x: verticalCenterX(z2, 0) + 3.2, z: z2, yaw: Math.PI,
    road: { axis: 'z', line: 0, dir: -1, lane: 3.2 },
  }));
  for (let i = 0; i < 4; i++) {
    const pos = roadSpawn();
    if (dist2(pos.x, pos.z, player.x, player.z) < 26 ** 2) continue;
    traffic.push(makeTrafficCar(pos));
  }
  trafficStarted = true;
}

export function clearTraffic() {
  for (const car of traffic) scene.remove(car.mesh);
  traffic.length = 0;
  trafficStarted = false;
}

function respawnTraffic(car) {
  const pos = roadSpawn();
  car.x = pos.x;
  car.z = pos.z;
  car.yaw = pos.yaw;
  car.speed = 7 + Math.random() * 6;
  car.stopped = 0;
  car.road = pos.road || null;
  car.mesh.position.set(car.x, 0, car.z);
  car.mesh.rotation.y = car.yaw;
}

export function updateTraffic(dt, t) {
  const airborne = !player.onFoot && player.rideKind === 'heli' && player.altitude > 1;
  for (const car of traffic) {
    if (car.stopped > 0) {
      car.stopped -= dt;
    } else if (car.road) {
      const road = car.road;
      if (road.axis === 'z') {
        car.z += road.dir * car.speed * dt;
        car.x = verticalCenterX(car.z, road.line) + road.lane;
        car.yaw = road.dir > 0 ? 0 : Math.PI;
      } else {
        car.x += road.dir * car.speed * dt;
        car.z = horizontalCenterZ(car.x, road.line) + road.lane;
        car.yaw = road.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    } else {
      car.x += Math.sin(car.yaw) * car.speed * dt;
      car.z += Math.cos(car.yaw) * car.speed * dt;
    }
    car.mesh.position.set(car.x, 0, car.z);
    car.mesh.rotation.y = car.yaw;
    updateCarWheels(car.mesh, car.stopped > 0 ? 0 : car.speed, dt, 0);

    if (!airborne && car.stopped <= 0 && dist2(car.x, car.z, player.x, player.z) < 2.7 ** 2) {
      const dx = player.x - car.x;
      const dz = player.z - car.z;
      const d = Math.hypot(dx, dz) || 1;
      player.x += (dx / d) * 1.4;
      player.z += (dz / d) * 1.4;
      player.speed *= 0.55;
      player.vx *= 0.6;
      player.vz *= 0.6;
      car.stopped = 5.5;
      damagePlayer(3.5, 'traffic');
      Sound.honk();
      spawnSparks((car.x + player.x) / 2, 0.8, (car.z + player.z) / 2, 6);
      if (events.onTrafficHit) events.onTrafficHit(car);
    }

    if (dist2(car.x, car.z, player.x, player.z) > 185 ** 2) respawnTraffic(car);
  }
}
