import {
  THREE, scene, camera, G, player, save, CARS, CAR_BY_ID, DOM, events, cops, traffic, airCops, effects,
  VIEW_H, WANTED_STEPS, clamp, damp, persist, setSelectedCar, showFatal, blocks as blocksMap,
} from './src/state.js';
import {
  initUI, setScreen, updateHUD, refreshMenu, refreshGarage, toast, popup,
  showOver, hideLoading, setStars, openGarage, closeGarage, refreshSound,
} from './src/ui.js';
import {
  clearWorld, updateWorld, updatePickups, updateOccluders,
} from './src/world.js';
import {
  resetActors, updatePlayer, updateTraffic, damagePlayer, resetPlayerCar, toggleRide,
  resetActors as _resetActors,
} from './src/actors.js';
import {
  clearPolice, spawnInitialChase, spawnCop, updateCops, updateShells,
  checkArrest, nearestCopProximity, damageCop,
} from './src/police.js';
import {
  initSkids, resetSkids, clearEffects, updateEffects, spawnExplosion, spawnSmoke, spawnSparks, launchWreck,
} from './src/fx.js';
import { Sound } from './src/audio.js';
import { initMinimap, updateMinimap } from './src/minimap.js';
import { drawCityMap } from './src/mapview.js';
import {
  setRoadSeed, nextRoadSeed, roadSeed, roadPaths, verticalCenterX, horizontalCenterZ, nearRoad,
} from './src/roads.js';
import { updateAirCops, resetAirCops, damageAirCop } from './src/aircops.js';
import { HELIPAD, helipadReady } from './src/helipad.js';
import { useAbility, updateSpecial, resetSpecial, specialState } from './src/special.js';

let renderer;
let demoSteer = 0;
const input = { left: false, right: false, brake: false, drift: false, up: false, down: false };
const camLook = new THREE.Vector3(0, 0, 32);
const CAM_OFFSET = new THREE.Vector3(30, 60, 30);
let lastFrustum = 0;
let running = false;
let mapReturn = 'playing';

function setFrustum(viewHeight = VIEW_H) {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.top = viewHeight / 2;
  camera.bottom = -viewHeight / 2;
  camera.left = (-viewHeight / 2) * aspect;
  camera.right = (viewHeight / 2) * aspect;
  camera.updateProjectionMatrix();
  lastFrustum = viewHeight;
}

function resize() {
  if (!renderer) return;
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  setFrustum(lastFrustum || VIEW_H);
}

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({
    canvas: DOM.canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x8fd15c, 1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  setFrustum(VIEW_H);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x73845b, 2.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0cf, 2.35);
  sun.position.set(-45, 90, 35);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbedfff, 0.75);
  fill.position.set(50, 35, -55);
  scene.add(fill);
}

function snapCamera(menuMode = false) {
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const onFoot = !menuMode && player.onFoot;
  const airborne = !menuMode && !player.onFoot && player.rideKind === 'heli';
  const ahead = menuMode ? 3 : onFoot ? 0 : airborne ? 4 : 8;
  camLook.set(player.x + fx * ahead, 0, player.z + fz * ahead);
  camera.position.set(camLook.x + CAM_OFFSET.x, CAM_OFFSET.y, camLook.z + CAM_OFFSET.z);
  camera.lookAt(camLook.x, 0.25, camLook.z);
  camera.updateMatrixWorld(true);
  setFrustum(onFoot ? 38 : airborne ? 106 : VIEW_H);
}

function updateCamera(dt, menuMode = false) {
  const fx = Math.sin(player.yaw);
  const fz = Math.cos(player.yaw);
  const onFoot = !menuMode && player.onFoot;
  const airborne = !menuMode && !player.onFoot && player.rideKind === 'heli';
  const ahead = menuMode ? 3 : onFoot ? 0 : airborne ? 4 : 8;
  let targetX = player.x + fx * ahead;
  let targetZ = player.z + fz * ahead;
  if (menuMode) {
    targetX += Math.sin(G.menuT * 0.55) * 1.8;
    targetZ += Math.cos(G.menuT * 0.41) * 1.8;
  }
  camLook.x = damp(camLook.x, targetX, menuMode ? 2.2 : 6.5, dt);
  camLook.z = damp(camLook.z, targetZ, menuMode ? 2.2 : 6.5, dt);
  camera.position.set(
    camLook.x + CAM_OFFSET.x,
    CAM_OFFSET.y,
    camLook.z + CAM_OFFSET.z,
  );
  const shake = G.shake;
  if (shake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * shake * 1.6;
    camera.position.y += (Math.random() - 0.5) * shake * 0.9;
    camera.position.z += (Math.random() - 0.5) * shake * 1.6;
  }
  camera.lookAt(camLook.x, 0.25, camLook.z);
  camera.updateMatrixWorld(true);
  const baseView = onFoot ? 38 : airborne ? 106 : VIEW_H;
  const vh = baseView + (menuMode ? -1 : onFoot ? 0 : Math.min(7, Math.abs(player.speed) * 0.16)) + shake * 1.4;
  if (Math.abs(vh - lastFrustum) > 0.04) setFrustum(vh);
  G.shake = shake * Math.exp(-4.2 * dt);
  if (G.shake < 0.002) G.shake = 0;
}

function computeScore() {
  G.score = Math.floor(G.runTime) + G.copsKilled * 30 + G.propScore + G.starScore + G.comboBest * 25;
}

function updateScoreAndWanted() {
  computeScore();
  let next = G.wanted;
  while (next < 6 && G.score >= WANTED_STEPS[next]) next++;
  if (next > G.wanted) {
    G.wanted = next;
    setStars(G.wanted);
    G.copTimer = 0.2;
    Sound.levelUp();
    toast(`SIRENE ${G.wanted}`, '', 1.5);
  }
}

function onCopKilled(cop) {
  const s = cop.type === 'tank' ? 200 : cop.type === 'army' ? 100 : cop.type === 'swat' ? 60 : 30;
  popup(`+$${cop.awardedCash || cop.cash}`, cop.x, 2.1, cop.z, 'cash');
  if (s >= 60) toast(`${cop.type === 'tank' ? 'PANZER' : cop.type === 'army' ? 'NATIONALGUARD' : 'SWAT'} ZERSTÖRT`, '', 1.2);
}

function onPickup(pickup) {
  if (pickup.type === 'bill') popup(`+$${pickup.value}`, pickup.x, 1.8, pickup.z, 'cash');
  else if (pickup.type === 'star') popup('+30', pickup.x, 1.8, pickup.z);
  else if (pickup.type === 'shield') popup('SCHILD', pickup.x, 1.8, pickup.z, 'shield');
  else popup('+30 AUTO', pickup.x, 1.8, pickup.z, 'cash');
}

function onPropBreak(c) {
  if (c.kind === 'barrel' || c.score >= 3) popup(`+${c.score}`, c.x, 1.5, c.z);
}

function setupEvents() {
  events.onWrecked = () => finishRun('wrecked');
  events.onArrested = () => finishRun('arrested');
  events.onCopKilled = onCopKilled;
  events.onPickup = onPickup;
  events.onPropBreak = onPropBreak;
  events.onRoadblock = () => {
    toast('ROADBLOCK!', 'alert', 1.4);
    Sound.levelUp();
  };
  events.onTrafficHit = () => {};
  events.onDamage = () => {};
}

function startRun() {
  if (!running) return;
  Sound.init();
  closeGarageIfOpen();
  setRoadSeed(nextRoadSeed());
  clearPolice();
  resetAirCops();
  resetSpecial();
  clearEffects();
  clearWorld();
  resetSkids();
  resetActors(true);
  updateWorld(true);
  G.mode = 'playing';
  G.runTime = 0;
  G.score = 0;
  G.cash = 0;
  G.wanted = 1;
  G.distance = 0;
  G.copsKilled = 0;
  G.propScore = 0;
  G.starScore = 0;
  G.combo = 0;
  G.comboT = 0;
  G.comboBest = 0;
  G.hurt = 0;
  G.shake = 0;
  G.copTimer = 1.4;
  G.roadblockTimer = 14;
  G.overReason = null;
  G.overTimer = 0;
  G.newBest = false;
  G.lastCash = 0;
  G.bestAtStart = save.best;
  G.menuT = 0;
  DOM.popups.innerHTML = '';
  DOM.hurt.style.opacity = '0';
  setScreen('playing');
  setStars(1);
  updateHUD();
  snapCamera(false);
  spawnInitialChase();
  Sound.stop();
  toast('LOS!', '', 1.1);
}

function goMenu() {
  if (!running) return;
  setRoadSeed(nextRoadSeed());
  clearPolice();
  resetAirCops();
  resetSpecial();
  clearEffects();
  clearWorld();
  resetSkids();
  resetActors(false);
  updateWorld(true);
  G.mode = 'menu';
  G.score = 0;
  G.cash = 0;
  G.wanted = 1;
  G.runTime = 0;
  G.distance = 0;
  G.copsKilled = 0;
  G.propScore = 0;
  G.starScore = 0;
  G.combo = 0;
  G.comboT = 0;
  G.comboBest = 0;
  G.hurt = 0;
  G.shake = 0;
  G.overReason = null;
  G.overTimer = 0;
  G.menuT = 0;
  DOM.popups.innerHTML = '';
  DOM.hurt.style.opacity = '0';
  setStars(1);
  setScreen('menu');
  refreshMenu();
  snapCamera(true);
  Sound.stop();
}

function pauseGame() {
  if (G.mode !== 'playing') return;
  G.mode = 'paused';
  input.left = input.right = input.brake = input.drift = input.up = input.down = false;
  setScreen('paused');
  Sound.stop();
}

function resumeGame() {
  if (G.mode !== 'paused') return;
  G.mode = 'playing';
  setScreen('playing');
  Sound.init();
}

function finishRun(reason) {
  if (G.mode !== 'playing') return;
  G.mode = 'dying';
  G.overReason = reason;
  G.overTimer = reason === 'wrecked' ? 1.3 : 0.95;
  player.dead = true;
  G.hurt = 1;
  G.shake = 1;
  if (reason === 'wrecked') {
    spawnExplosion(player.x, player.z, 1.4);
    spawnSparks(player.x, 1, player.z, 20);
    Sound.explosion();
    if (player.mesh) {
      launchWreck(player.mesh, player.x, player.z, {
        dirX: Math.sin(player.yaw),
        dirZ: Math.cos(player.yaw),
        power: 1.35,
      });
      player.mesh = null;
    }
  } else {
    player.speed = 0;
    player.vx = 0;
    player.vz = 0;
    for (const cop of cops) cop.speed = 0;
    spawnSmoke(player.x, 1, player.z, 0x55554c, 1.2, 1.6);
    Sound.stop();
  }
  computeScore();
  G.lastCash = Math.floor(G.cash);
  save.cash += G.lastCash;
  G.newBest = G.score > save.best;
  if (G.newBest) save.best = G.score;
  persist();
  setScreen('dying');
  Sound.stop();
}

function closeGarageIfOpen() {
  if (!DOM.garage.classList.contains('hidden')) closeGarage();
}

function openMap() {
  if (!running || G.mode === 'map') return;
  if (G.mode !== 'playing' && G.mode !== 'paused' && G.mode !== 'menu') return;
  mapReturn = G.mode;
  G.mode = 'map';
  input.left = input.right = input.brake = input.drift = input.up = input.down = false;
  setScreen('map');
  drawCityMap();
  Sound.stop();
}

function closeMap() {
  if (G.mode !== 'map') return;
  G.mode = mapReturn;
  setScreen(mapReturn === 'paused' ? 'paused' : mapReturn === 'menu' ? 'menu' : 'playing');
  if (G.mode === 'playing') Sound.init();
}

function selectCar(id) {
  if (!save.owned.includes(id)) return;
  setSelectedCar(id);
  if (G.mode === 'menu') {
    const wasDead = player.dead;
    resetPlayerCar();
    player.x = 0;
    player.z = 40;
    player.yaw = Math.PI;
    player.mesh.position.set(player.x, 0, player.z);
    player.mesh.rotation.y = player.yaw;
    player.dead = wasDead;
  }
  refreshMenu();
  refreshGarage();
  Sound.ui();
  toast(`${CAR_BY_ID(id).name} AUSGEWÄHLT`, '', 1.2);
}

function buyCar(id) {
  const car = CAR_BY_ID(id);
  if (save.owned.includes(car.id) || save.cash < car.price) {
    toast('NICHT GENUG GELD', 'alert', 1.4);
    Sound.ui();
    return;
  }
  save.cash -= car.price;
  save.owned.push(car.id);
  save.car = car.id;
  persist();
  if (G.mode === 'menu') {
    resetPlayerCar();
    player.x = 0;
    player.z = 40;
    player.yaw = Math.PI;
    player.mesh.position.set(player.x, 0, player.z);
    player.mesh.rotation.y = player.yaw;
  }
  refreshMenu();
  refreshGarage();
  Sound.star();
  toast(`${car.name} GEKAUFT`, '', 1.6);
}

function toggleSound() {
  Sound.init();
  const muted = Sound.toggle();
  refreshSound();
  toast(muted ? 'TON AUS' : 'TON AN', '', 1);
}

function forceWanted(n) {
  G.wanted = clamp(Math.floor(n), 1, 6);
  setStars(G.wanted);
  G.copTimer = 0;
  for (let i = copsProgress(); i < Math.min(6, G.wanted + 2); i++) {
    const type = G.wanted >= 6 && i === 0 ? 'tank' : G.wanted >= 5 ? 'army' : G.wanted >= 3 && i % 2 === 0 ? 'swat' : 'police';
    const c = spawnCop(type);
    if (c) {
      c.x = player.x + (i - 2) * 7;
      c.z = player.z - 16 - Math.random() * 14;
      c.mesh.position.set(c.x, 0, c.z);
      c.yaw = Math.atan2(player.x - c.x, player.z - c.z);
      c.mesh.rotation.y = c.yaw;
      c.mode = 'chase';
    }
  }
}

function copsProgress() {
  return G.wanted >= 4 ? 3 : G.wanted >= 2 ? 1 : 0;
}

function setupInput() {
  const preventKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);
  window.addEventListener('keydown', (event) => {
    const key = event.key;
    if (preventKeys.has(key)) event.preventDefault();
    Sound.init();
    if (!DOM.garage.classList.contains('hidden')) {
      if (key === 'Escape') closeGarage();
      return;
    }
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') input.left = true;
    if (key === 'ArrowRight' || key === 'd' || key === 'D') input.right = true;
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      input.brake = true;
      input.down = true;
    }
    if (key === ' ') input.drift = true;
    if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      input.brake = false;
      input.up = true;
    }
    if ((key === 'e' || key === 'E') && !event.repeat && G.mode === 'playing') {
      toggleRide();
    }
    if ((key === 'f' || key === 'F') && !event.repeat && G.mode === 'playing') {
      useAbility();
    }
    if ((key === 'm' || key === 'M') && !event.repeat) {
      if (G.mode === 'map') closeMap();
      else openMap();
    }
    if (key === 'Escape' && G.mode === 'map') {
      closeMap();
      return;
    }
    if (key === 'Escape' || key === 'p' || key === 'P') {
      if (G.mode === 'playing') pauseGame();
      else if (G.mode === 'paused') resumeGame();
    }
    if (key === 'n' || key === 'N') toggleSound();
    if (key === 'r' || key === 'R') {
      if (G.mode === 'playing' || G.mode === 'paused') startRun();
    }
    if (key === 'Enter' || (key === ' ' && G.mode !== 'playing')) {
      if (G.mode === 'menu' || G.mode === 'over') startRun();
      else if (G.mode === 'paused') resumeGame();
    }
  });
  window.addEventListener('keyup', (event) => {
    const key = event.key;
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') input.left = false;
    if (key === 'ArrowRight' || key === 'd' || key === 'D') input.right = false;
    if (key === 'ArrowDown' || key === 's' || key === 'S') {
      input.brake = false;
      input.down = false;
    }
    if (key === ' ') input.drift = false;
    if (key === 'ArrowUp' || key === 'w' || key === 'W') input.up = false;
  });
  window.addEventListener('blur', () => {
    input.left = input.right = input.brake = input.drift = input.up = input.down = false;
    if (G.mode === 'playing') pauseGame();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && G.mode === 'playing') pauseGame();
  });
  DOM.canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  const pointers = new Map();
  function updateTouch() {
    const values = [...pointers.values()];
    input.left = values.includes('left');
    input.right = values.includes('right');
    input.brake = values.length >= 2;
  }
  DOM.canvas.addEventListener('pointerdown', (event) => {
    if (G.mode !== 'playing') return;
    DOM.canvas.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, event.clientX < window.innerWidth / 2 ? 'left' : 'right');
    updateTouch();
  });
  const release = (event) => {
    pointers.delete(event.pointerId);
    updateTouch();
  };
  DOM.canvas.addEventListener('pointerup', release);
  DOM.canvas.addEventListener('pointercancel', release);
  DOM.canvas.addEventListener('pointerleave', release);
}

function update(dt, t) {
  G.hurt = Math.max(0, G.hurt - dt * 1.8);
  if (G.mode === 'playing') {
    updatePlayer(dt, input);
    updateTraffic(dt, t);
    updateCops(dt, t);
    updateAirCops(dt, t);
    updateShells(dt);
    updateWorld(false);
    updatePickups(dt, t);
    checkArrest(dt);
    updateEffects(dt);
    updateSpecial(dt);
    updateScoreAndWanted();
    updateCamera(dt, false);
    updateOccluders(dt);
    updateHUD();
    updateMinimap(dt);
    Sound.update(player.speed, nearestCopProximity(), G.mode === 'playing');
    if (demoSteer) {
      input.right = demoSteer > 0;
      input.left = demoSteer < 0;
    }
  } else if (G.mode === 'dying') {
    updateAirCops(dt, t);
    updateEffects(dt);
    updateSpecial(dt);
    updateCamera(dt, false);
    updateHUD();
    updateMinimap(dt);
    G.overTimer -= dt;
    if (G.overTimer <= 0) {
      G.mode = 'over';
      showOver(G.overReason);
      Sound.stop();
    }
  } else if (G.mode === 'menu') {
    G.menuT += dt;
    updateWorld(false);
    updatePickups(dt, t);
    updateEffects(dt);
    updateCamera(dt, true);
    Sound.stop();
  } else if (G.mode === 'over') {
    updateEffects(dt);
    updateCamera(dt, false);
  }
  if (G.mode === 'paused') {
    Sound.stop();
  }
}

function loop(now) {
  requestAnimationFrame(loop);
  if (!running) return;
  const dt = Math.min(0.05, Math.max(0.001, (now - loop.last) / 1000));
  loop.last = now;
  try {
    update(dt, now / 1000);
    renderer.render(scene, camera);
    if (!loop.firstRendered) {
      loop.firstRendered = true;
      hideLoading();
    }
  } catch (err) {
    running = false;
    showFatal(err && err.stack ? err.stack : String(err));
    console.error(err);
  }
}
loop.last = performance.now();
loop.firstRendered = false;

function boot() {
  try {
    setupRenderer();
    setupInput();
    setupEvents();
    initSkids();
    initMinimap();
    initUI({
      start: startRun,
      restart: startRun,
      pause: pauseGame,
      resume: resumeGame,
      menu: goMenu,
      selectCar,
      buyCar,
      interact: toggleRide,
      ability: useAbility,
      toggleSound,
      map: openMap,
      closeMap,
      onGarageOpen: () => Sound.ui(),
      onGarageClose: () => refreshMenu(),
    });
    window.addEventListener('resize', resize);
    running = true;
    goMenu();
    requestAnimationFrame(loop);

    window.__WANTED = {
      G,
      player,
      scene,
      camera,
      CARS,
      save,
      startRun,
      goMenu,
      forceWanted,
      useAbility,
      specialState,
      spawnCop,
      damageCop,
      updateWorld,
      finishRun,
      damagePlayer,
      toggleRide,
      openMap,
      closeMap,
      drawCityMap,
      roadSeed,
      setRoadSeed,
      roadPaths,
      verticalCenterX,
      horizontalCenterZ,
      nearRoad,
      HELIPAD,
      helipadReady,
      input,
      traffic,
      cops,
      airCops,
      blocksMap,
      damageAirCop,
      resetAirCops,
      effects,
      step: (dt = 1 / 60, frames = 1) => {
        const t0 = performance.now() / 1000;
        for (let i = 0; i < frames; i++) update(dt, t0 + i * dt);
        renderer.render(scene, camera);
      },
      renderer,
      get blocks() {
        return scene.children.length;
      },
    };

    const params = new URLSearchParams(location.search);
    if (params.has('autostart')) {
      setTimeout(() => {
        if (G.mode === 'menu') startRun();
      }, 450);
    }
    if (params.has('wanted')) {
      const n = Number(params.get('wanted')) || 2;
      setTimeout(() => {
        if (G.mode === 'menu') startRun();
        setTimeout(() => forceWanted(n), 700);
      }, 800);
    }
    if (params.has('drive')) {
      setTimeout(() => {
        demoSteer = 1;
        setTimeout(() => { demoSteer = 0; }, 1200);
      }, 1700);
    }
  } catch (err) {
    running = false;
    showFatal(err && err.stack ? err.stack : String(err));
    console.error(err);
  }
}

window.addEventListener('error', (event) => {
  showFatal(event.message || 'Unbekannter Fehler');
});
window.addEventListener('unhandledrejection', (event) => {
  showFatal(String(event.reason && event.reason.stack ? event.reason.stack : event.reason));
});

boot();
