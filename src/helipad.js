import { THREE, scene } from './state.js';
import {
  addBox, addCylinder, buildHelicopterModel, concreteMaterial, createBarrel, mat,
} from './models.js';

export const HELIPAD = { x: -46, z: 68, radius: 10.5 };

const pad = {
  group: null,
  heli: null,
  ready: false,
};

function spawnHeli() {
  const mesh = buildHelicopterModel(0xe0a23b, 0x24282c);
  mesh.position.set(HELIPAD.x, 0, HELIPAD.z);
  mesh.rotation.y = Math.PI / 2;
  scene.add(mesh);
  pad.heli = mesh;
  pad.ready = true;
}

export function initHelipad() {
  if (pad.group) return;
  const group = new THREE.Group();
  group.position.set(HELIPAD.x, 0, HELIPAD.z);

  const apron = new THREE.Mesh(new THREE.CircleGeometry(12, 32), concreteMaterial(0xc3bca8));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0.021;
  group.add(apron);

  const base = new THREE.Mesh(new THREE.CircleGeometry(10, 32), concreteMaterial(0x70746c));
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.032;
  group.add(base);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(8.8, 9.7, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd23f }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.045;
  group.add(ring);

  const hMat = mat(0xf7f4ea);
  addBox(group, 1.5, 0.05, 6.6, -2.5, 0.06, 0, hMat);
  addBox(group, 1.5, 0.05, 6.6, 2.5, 0.06, 0, hMat);
  addBox(group, 3.5, 0.05, 1.5, 0, 0.06, 0, hMat);

  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffe27a });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addBox(group, 0.42, 0.13, 0.42, Math.cos(a) * 11.4, 0.1, Math.sin(a) * 11.4, lightMat);
  }

  addCylinder(group, 0.09, 0.11, 4.2, 0, 2.1, -13.4, mat(0x9da1a0), 6);
  const sock = new THREE.Mesh(
    new THREE.ConeGeometry(0.5, 2.4, 8, 1, true),
    mat(0xf07a2a, { side: THREE.DoubleSide }),
  );
  sock.position.set(1.2, 4.0, -13.4);
  sock.rotation.z = -Math.PI / 2;
  group.add(sock);

  for (const [x, z, color] of [[-12.6, 3.2, 0xc7422f], [-12.2, 5.4, 0x2e6b9a], [12.4, -2.2, 0xc7422f]]) {
    const barrel = createBarrel(color);
    barrel.position.set(x, 0, z);
    group.add(barrel);
  }
  addBox(group, 2.2, 0.9, 1.4, 12.2, 0.45, 4.4, mat(0x8a6b3f));
  addBox(group, 1.8, 0.7, 1.2, 12.4, 1.15, 4.4, mat(0x9a7747));

  scene.add(group);
  pad.group = group;
  spawnHeli();
}

export function resetHelipad() {
  if (pad.heli) {
    scene.remove(pad.heli);
    pad.heli = null;
  }
  pad.ready = false;
  initHelipad();
  if (!pad.ready) spawnHeli();
}

export function takeHelipadHeli() {
  if (!pad.ready || !pad.heli) return null;
  const mesh = pad.heli;
  pad.heli = null;
  pad.ready = false;
  mesh.position.y = 0;
  mesh.rotation.set(0, mesh.rotation.y, 0);
  if (mesh.userData.shadowMesh) mesh.userData.shadowMesh.visible = true;
  return mesh;
}

export function helipadReady() {
  return pad.ready;
}