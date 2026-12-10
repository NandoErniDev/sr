import { THREE, scene, effects, skids, SKID_MAX, G, clamp } from './state.js';

const sphereGeo = new THREE.SphereGeometry(1, 6, 4);
const sparkGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const debrisGeo = new THREE.BoxGeometry(0.4, 0.28, 0.46);
const skidGeo = new THREE.PlaneGeometry(0.38, 0.38);
const scorchGeo = new THREE.PlaneGeometry(1, 1);

const smokePalette = {
  tire: 0xd8d2c3,
  dust: 0xd8b57e,
  dark: 0x3a3a36,
  fire: 0xff8a2b,
};

const sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xffd35c });
const fireMaterial = new THREE.MeshBasicMaterial({ color: 0xff6a1a });
const debrisMaterials = [
  new THREE.MeshLambertMaterial({ color: 0x403a32, flatShading: true }),
  new THREE.MeshLambertMaterial({ color: 0x8a5e36, flatShading: true }),
  new THREE.MeshLambertMaterial({ color: 0x8b8b80, flatShading: true }),
  new THREE.MeshLambertMaterial({ color: 0x20242a, flatShading: true }),
];

const scorchCanvas = document.createElement('canvas');
scorchCanvas.width = 64;
scorchCanvas.height = 64;
{
  const ctx = scorchCanvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(20,16,12,.72)');
  grad.addColorStop(0.55, 'rgba(20,16,12,.4)');
  grad.addColorStop(1, 'rgba(20,16,12,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
}
const scorchTex = new THREE.CanvasTexture(scorchCanvas);
const scorchMat = new THREE.MeshBasicMaterial({
  map: scorchTex, transparent: true, depthWrite: false, opacity: 0.8,
});
const scorchList = [];

export const skidMaterial = new THREE.MeshBasicMaterial({
  color: 0x1c1c18, transparent: true, opacity: 0.48, depthWrite: false,
});

export function initSkids() {
  if (skids.mesh) return;
  skids.mesh = new THREE.InstancedMesh(skidGeo, skidMaterial, SKID_MAX);
  skids.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  skids.mesh.frustumCulled = false;
  skids.mesh.renderOrder = 2;
  skids.dummy = new THREE.Object3D();
  scene.add(skids.mesh);
  resetSkids();
}

export function resetSkids() {
  if (!skids.mesh) return;
  skids.index = 0;
  skids.fill = 0;
  const dummy = skids.dummy;
  for (let i = 0; i < SKID_MAX; i++) {
    dummy.position.set(0, -20, 0);
    dummy.scale.setScalar(0.001);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    skids.mesh.setMatrixAt(i, dummy.matrix);
  }
  skids.mesh.instanceMatrix.needsUpdate = true;
}

export function addSkid(x, z, angle) {
  if (!skids.mesh) return;
  const dummy = skids.dummy;
  dummy.position.set(x, 0.075, z);
  dummy.rotation.set(-Math.PI / 2, 0, -angle);
  dummy.scale.set(0.9, 1.15, 1);
  dummy.updateMatrix();
  skids.mesh.setMatrixAt(skids.index, dummy.matrix);
  skids.mesh.instanceMatrix.needsUpdate = true;
  skids.index = (skids.index + 1) % SKID_MAX;
  skids.fill = Math.min(SKID_MAX, skids.fill + 1);
}

function addEffect(entry) {
  effects.push(entry);
  if (effects.length > 320) {
    const old = effects.shift();
    if (old.mesh) scene.remove(old.mesh);
    if (old.light) scene.remove(old.light);
  }
}

export function spawnSmoke(x, y, z, color = 0x555550, size = 1, life = 1.1, driftX = 0, driftZ = 0) {
  const material = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.38, depthWrite: false,
  });
  const mesh = new THREE.Mesh(sphereGeo, material);
  mesh.position.set(x, y, z);
  mesh.scale.setScalar(size);
  mesh.renderOrder = 4;
  scene.add(mesh);
  addEffect({
    mesh,
    life,
    maxLife: life,
    vel: new THREE.Vector3(driftX + (Math.random() - 0.5) * 1.2, 1.4 + Math.random() * 1.2, driftZ + (Math.random() - 0.5) * 1.2),
    gravity: -0.4,
    grow: 1.6 + Math.random(),
    fade: 0.42,
  });
}

export function spawnDust(x, z) {
  spawnSmoke(x + (Math.random() - 0.5) * 1.5, 0.3, z + (Math.random() - 0.5) * 1.5,
    smokePalette.dust, 0.55, 0.8, -0.5, -0.5);
}

export function spawnTireSmoke(x, z) {
  spawnSmoke(x, 0.35, z, smokePalette.tire, 0.55, 0.75);
}

export function spawnSparks(x, y, z, count = 10) {
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(sparkGeo, sparkMaterial);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    addEffect({
      mesh,
      life: 0.4 + Math.random() * 0.5,
      maxLife: 0.9,
      vel: new THREE.Vector3((Math.random() - 0.5) * 14, 4 + Math.random() * 8, (Math.random() - 0.5) * 14),
      gravity: 22,
      grow: 0,
      fade: 0,
    });
  }
}

export function spawnDebris(x, y, z, count = 8) {
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(debrisGeo, debrisMaterials[Math.floor(Math.random() * debrisMaterials.length)]);
    mesh.position.set(x, y, z);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    mesh.scale.setScalar(0.6 + Math.random() * 0.9);
    scene.add(mesh);
    addEffect({
      mesh,
      life: 0.8 + Math.random() * 0.8,
      maxLife: 1.6,
      vel: new THREE.Vector3((Math.random() - 0.5) * 12, 5 + Math.random() * 9, (Math.random() - 0.5) * 12),
      gravity: 20,
      grow: 0,
      fade: 0,
      spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
    });
  }
}

function addScorch(x, z, power) {
  if (scorchList.length > 26) {
    const old = scorchList.shift();
    scene.remove(old);
  }
  const mesh = new THREE.Mesh(scorchGeo, scorchMat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.072, z);
  mesh.scale.setScalar(2.6 + power * 2.4);
  scene.add(mesh);
  scorchList.push(mesh);
}

export function spawnExplosion(x, z, power = 1) {
  const y = 0.9;
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfff0b0, transparent: true, opacity: 0.95, depthWrite: false,
  });
  const flash = new THREE.Mesh(sphereGeo, flashMat);
  flash.position.set(x, y, z);
  flash.scale.setScalar(0.7 * power);
  scene.add(flash);
  addEffect({
    mesh: flash, life: 0.3, maxLife: 0.3,
    vel: new THREE.Vector3(0, 2, 0), gravity: 0, grow: 16 * power, fade: 0.95,
  });

  const light = new THREE.PointLight(0xff8a32, 90 * power, 34, 2);
  light.position.set(x, 3, z);
  scene.add(light);
  addEffect({
    light, life: 0.28, maxLife: 0.28, vel: new THREE.Vector3(), gravity: 0, grow: 0, fade: 0,
  });

  spawnSparks(x, y, z, Math.floor(12 * power + 8));
  spawnDebris(x, y, z, Math.floor(7 * power + 6));

  for (let i = 0; i < Math.floor(8 * power + 4); i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i < 3 ? smokePalette.fire : smokePalette.dark,
      transparent: true, opacity: 0.5, depthWrite: false,
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 1.5;
    mesh.position.set(x + Math.cos(a) * r, y + Math.random() * 1.4, z + Math.sin(a) * r);
    mesh.scale.setScalar(0.5 + Math.random() * 0.8);
    scene.add(mesh);
    addEffect({
      mesh,
      life: 1.2 + Math.random() * 1.2,
      maxLife: 2.4,
      vel: new THREE.Vector3((Math.random() - 0.5) * 2.4, 2 + Math.random() * 3.2, (Math.random() - 0.5) * 2.4),
      gravity: -0.5,
      grow: 2.2,
      fade: 0.4,
    });
  }

  addScorch(x, z, power);
  G.shake = Math.min(1.4, G.shake + 0.55 * power);
}

export function launchWreck(mesh, x, z, opts = {}) {
  if (!mesh) return;
  const power = opts.power || 1;
  const dirX = opts.dirX || 0;
  const dirZ = opts.dirZ || 0;
  mesh.traverse((child) => {
    if (child.userData && child.userData.shadow) child.visible = false;
  });
  if (!mesh.parent) scene.add(mesh);
  mesh.position.set(x, 0.28, z);
  mesh.rotation.x = 0;
  mesh.rotation.z = 0;
  const angle = Math.random() * Math.PI * 2;
  addEffect({
    mesh,
    life: 3.4 + Math.random() * 0.8,
    maxLife: 4.2,
    vel: new THREE.Vector3(
      dirX * (6 + power * 4) + Math.cos(angle) * 2.8,
      15 + power * 5 + Math.random() * 3,
      dirZ * (6 + power * 4) + Math.sin(angle) * 2.8,
    ),
    gravity: 30,
    spin: {
      x: (Math.random() - 0.5) * 9,
      y: (Math.random() - 0.5) * 7,
      z: (Math.random() - 0.5) * 11,
    },
    wreck: true,
    power,
    landed: false,
    smokeT: 0,
  });
}

export function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.life -= dt;
    if (e.life <= 0) {
      if (e.mesh) {
        scene.remove(e.mesh);
        if (e.mesh.material && e.mesh.material.transparent) e.mesh.material.dispose();
      }
      if (e.light) scene.remove(e.light);
      effects.splice(i, 1);
      continue;
    }
    if (e.light) {
      e.light.intensity = 90 * (e.life / e.maxLife);
      continue;
    }
    if (e.mesh) {
      e.mesh.position.addScaledVector(e.vel, dt);
      if (e.gravity) e.vel.y -= e.gravity * dt;
      if (e.spin) {
        e.mesh.rotation.x += e.spin.x * dt;
        e.mesh.rotation.y += e.spin.y * dt;
        e.mesh.rotation.z += e.spin.z * dt;
      }
      if (e.wreck && !e.landed) {
        e.smokeT -= dt;
        if (e.smokeT <= 0) {
          e.smokeT = 0.09;
          spawnSmoke(e.mesh.position.x, e.mesh.position.y + 0.5, e.mesh.position.z, 0x3b3a35, 0.65, 0.8);
        }
        if (e.mesh.position.y <= 0.12 && e.vel.y < 0) {
          e.mesh.position.y = 0.12;
          e.landed = true;
          e.vel.set(0, 0, 0);
          e.gravity = 0;
          e.spin = null;
          spawnExplosion(e.mesh.position.x, e.mesh.position.z, 0.8 * e.power);
          e.life = Math.min(e.life, 0.8);
        }
      }
      if (e.grow) {
        const s = e.mesh.scale.x + e.grow * dt;
        e.mesh.scale.setScalar(s);
      }
      if (e.fade) {
        const t = clamp(e.life / e.maxLife, 0, 1);
        if (!e.mesh.material.__transparentBase) {
          e.mesh.material.__transparentBase = e.mesh.material.opacity || 0.4;
        }
        e.mesh.material.opacity = e.mesh.material.__transparentBase * t * (e.fade > 0.5 ? 1 : e.fade + 0.2);
      }
    }
  }
}

export function clearEffects(resetScorch = true) {
  for (const e of effects) {
    if (e.mesh) scene.remove(e.mesh);
    if (e.light) scene.remove(e.light);
  }
  effects.length = 0;
  if (resetScorch) {
    for (const s of scorchList) scene.remove(s);
    scorchList.length = 0;
  }
}
