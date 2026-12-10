import {
  THREE, DOM, CARS, CAR_BY_ID, save, G, player, camera, clamp, formatMoney,
  abilityForKind, ABILITY_NAMES, comboMultiplier, COMBO_WINDOW,
} from './state.js';

const ABILITY_HINTS = {
  boost: 'Mehr Tempo',
  ram: 'Zerstört Polizei und Props',
  cannon: 'Feuert eine Granate',
  rockets: 'Zielt auf Polizei-Helikopter',
};

let actions = {};
let garageFrom = 'menu';
let toastTimer = 0;
let shownStars = -1;
let shownScore = -1;
let shownCash = -1;

const STAR_PATH = 'M12 1.9 15.15 8.35 22.4 9.4 17.15 14.45 18.4 21.9 12 18.35 5.6 21.9 6.85 14.45 1.6 9.4 8.85 8.35Z';

function starSvg(filled = true) {
  const fill = filled ? '#ffd23f' : 'rgba(245,241,225,.34)';
  return `<svg viewBox="0 0 24 24"><path d="${STAR_PATH}" fill="${fill}" stroke="#141414" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
}

export function initUI(callbacks = {}) {
  actions = callbacks;
  DOM.hudStars.innerHTML = '';
  bind(DOM.btnStart, () => actions.start && actions.start());
  bind(DOM.btnPause, () => actions.pause && actions.pause());
  bind(DOM.btnResume, () => actions.resume && actions.resume());
  bind(DOM.btnRestartPause, () => actions.restart && actions.restart());
  bind(DOM.btnMenuPause, () => actions.menu && actions.menu());
  bind(DOM.btnRetry, () => actions.restart && actions.restart());
  bind(DOM.btnMenuOver, () => actions.menu && actions.menu());
  bind(DOM.btnGarage, () => openGarage('menu'));
  bind(DOM.btnGarageOver, () => openGarage('over'));
  bind(DOM.btnGarageClose, () => closeGarage());
  bind(DOM.interact, () => {
    if (actions.interact) actions.interact();
    DOM.interact.blur();
  });
  bind(DOM.btnAbility, () => {
    if (actions.ability) actions.ability();
    DOM.btnAbility.blur();
  });
  bind(DOM.btnSound, () => {
    if (actions.toggleSound) actions.toggleSound();
    refreshSound();
  });
  bind(DOM.btnMapClose, () => {
    if (actions.closeMap) actions.closeMap();
  });
  bind(DOM.btnMapPause, () => {
    if (actions.map) actions.map();
  });
  DOM.garageList.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-car]');
    if (!btn || btn.disabled) return;
    const car = CAR_BY_ID(btn.dataset.car);
    if (!car) return;
    if (save.owned.includes(car.id)) {
      if (actions.selectCar) actions.selectCar(car.id);
    } else if (actions.buyCar) {
      actions.buyCar(car.id);
    }
  });
  refreshMenu();
  refreshSound();
  setStars(1);
}

function bind(el, fn) {
  if (el) el.addEventListener('click', fn);
}

export function setScreen(name) {
  const screens = {
    menu: DOM.menu,
    garage: DOM.garage,
    map: DOM.cityMap,
    paused: DOM.pause,
    over: DOM.over,
  };
  for (const [key, el] of Object.entries(screens)) {
    if (!el) continue;
    el.classList.toggle('hidden', key !== name);
  }
  DOM.hud.classList.toggle('hidden', !(name === 'playing' || name === 'paused' || name === 'dying'));
  if (DOM.interact && name !== 'playing') DOM.interact.classList.add('hidden');
  if (DOM.btnAbility && name !== 'playing') DOM.btnAbility.classList.add('hidden');
  if (name === 'menu') refreshMenu();
}

export function refreshMenu() {
  DOM.menuBest.textContent = formatMoney(save.best);
  DOM.menuCash.textContent = formatMoney(save.cash);
  const car = CAR_BY_ID(save.car);
  DOM.menuCar.textContent = car.name;
  DOM.garageCash.textContent = formatMoney(save.cash);
  refreshSound();
}

export function refreshSound() {
  if (!DOM.btnSound) return;
  DOM.btnSound.classList.toggle('muted', !!save.muted);
}

export function setStars(n) {
  const count = clamp(Math.floor(n), 0, 6);
  if (count === shownStars) return;
  shownStars = count;
  DOM.hudStars.innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const el = document.createElement('span');
    el.className = `star${i < count ? ' on' : ' off'}`;
    el.style.animationDelay = `${i * 0.035}s`;
    el.innerHTML = starSvg(i < count);
    DOM.hudStars.appendChild(el);
  }
  DOM.hudStars.setAttribute('aria-label', `Fahndungsstufe ${count} von 6`);
}

export function updateHUD() {
  const score = Math.floor(G.score);
  if (score !== shownScore) {
    shownScore = score;
    DOM.hudScore.textContent = String(score);
  }
  const cash = Math.floor(G.cash);
  if (cash !== shownCash) {
    shownCash = cash;
    DOM.hudCash.textContent = formatMoney(cash);
  }
  if (G.wanted !== shownStars) setStars(G.wanted);
  const ratio = clamp(player.health / Math.max(1, player.maxHealth), 0, 1);
  DOM.hudHealthFill.style.width = `${ratio * 100}%`;
  DOM.hudHealthFill.classList.toggle('low', ratio < 0.3);
  DOM.hudHealth.classList.toggle('show', ratio < 0.995 && !player.dead);
  if (DOM.healthLabel) {
    DOM.healthLabel.textContent = player.onFoot ? 'ZU FUSS' : player.rideKind === 'heli' ? 'HELI' : 'AUTO';
  }
  DOM.hurt.style.opacity = clamp(G.hurt, 0, 1).toFixed(3);
  if (DOM.interact && DOM.interactText) {
    let hint = '';
    if (G.mode === 'playing' && !player.dead) {
      if (player.onFoot) hint = player.nearRideName ? `EINSTEIGEN · ${player.nearRideName}` : '';
      else if (player.rideKind === 'heli') hint = player.landing ? '' : player.altitude > 0.5 ? 'LANDEN' : 'AUSSTEIGEN';
      else hint = 'AUSSTEIGEN';
    }
    DOM.interact.classList.toggle('hidden', !hint);
    if (hint) DOM.interactText.textContent = hint;
  }
  updateAbility();
  updateCombo();
  updateShield();
}

function updateAbility() {
  const btn = DOM.btnAbility;
  if (!btn) return;
  const show = G.mode === 'playing' && !player.dead && !player.onFoot;
  btn.classList.toggle('hidden', !show);
  if (!show) return;
  const ability = abilityForKind(player.rideKind);
  const name = ABILITY_NAMES[ability] || 'SPEZIAL';
  if (DOM.abilityName && DOM.abilityName.textContent !== name) DOM.abilityName.textContent = name;
  const max = Math.max(0.001, player.abilityMax || 8);
  const cd = Math.max(0, player.abilityCd || 0);
  const ready = cd < 0.05;
  const ratio = clamp(1 - cd / max, 0, 1);
  if (DOM.abilityFill) DOM.abilityFill.style.transform = `scaleX(${ratio.toFixed(3)})`;
  if (DOM.abilityHint) DOM.abilityHint.textContent = ready ? 'BEREIT' : `${cd.toFixed(1)}s`;
  btn.classList.toggle('ready', ready);
  btn.classList.toggle('cooling', !ready);
  btn.setAttribute('aria-label', `${name} ${ready ? 'bereit' : 'lädt'}`);
}

function updateCombo() {
  if (!DOM.hudCombo) return;
  const active = G.mode === 'playing' && G.combo >= 2;
  DOM.hudCombo.classList.toggle('hidden', !active);
  if (!active) return;
  if (DOM.hudComboX) DOM.hudComboX.textContent = `×${comboMultiplier()}`;
  if (DOM.hudComboCount) DOM.hudComboCount.textContent = `KOMBO ${G.combo}`;
  if (DOM.hudComboFill) {
    DOM.hudComboFill.style.transform = `scaleX(${clamp(G.comboT / COMBO_WINDOW, 0, 1).toFixed(3)})`;
  }
}

function updateShield() {
  if (!DOM.hudShield) return;
  const active = G.mode === 'playing' && player.shieldT > 0 && !player.dead;
  DOM.hudShield.classList.toggle('hidden', !active);
  if (active && DOM.hudShieldTime) {
    DOM.hudShieldTime.textContent = `${Math.ceil(player.shieldT)}s`;
  }
}

export function toast(text, kind = '', duration = 1.8) {
  if (!DOM.toast) return;
  clearTimeout(toastTimer);
  DOM.toast.textContent = text;
  DOM.toast.className = `toast show${kind ? ` ${kind}` : ''}`;
  toastTimer = setTimeout(() => {
    DOM.toast.className = 'toast';
  }, duration * 1000);
}

export function popup(text, x, y, z, kind = '') {
  if (!DOM.popups) return;
  const v = new THREE.Vector3(x, y, z).project(camera);
  if (v.z > 1) return;
  const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
  const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
  const el = document.createElement('div');
  el.className = `popup ${kind}`;
  el.textContent = text;
  el.style.left = `${sx}px`;
  el.style.top = `${sy}px`;
  DOM.popups.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}

export function showOver(reason) {
  const wrecked = reason === 'wrecked';
  DOM.overTitle.textContent = wrecked ? 'WRECKED' : 'ARRESTED';
  DOM.overTitle.classList.toggle('wrecked', wrecked);
  DOM.overBadge.textContent = wrecked ? 'AUTO ZERSTÖRT' : 'FAHNDUNG BEENDET';
  DOM.overSub.textContent = wrecked
    ? 'Dein Wagen ist hochgegangen. Die Jagd ist vorbei.'
    : 'Die Polizei hat dich eingekreist und geschnappt.';
  DOM.overScore.textContent = Math.floor(G.score).toLocaleString('de-DE');
  DOM.overCash.textContent = `$${formatMoney(G.lastCash)}`;
  DOM.overDistance.textContent = `${Math.floor(G.distance).toLocaleString('de-DE')} m`;
  if (DOM.overCombo) DOM.overCombo.textContent = String(G.comboBest);
  DOM.overBest.textContent = Math.floor(save.best).toLocaleString('de-DE');
  DOM.newBest.classList.toggle('hidden', !G.newBest);
  setScreen('over');
}

export function openGarage(from = 'menu') {
  garageFrom = from;
  DOM.menu.classList.add('hidden');
  DOM.over.classList.add('hidden');
  DOM.pause.classList.add('hidden');
  DOM.hud.classList.add('hidden');
  DOM.garage.classList.remove('hidden');
  refreshGarage();
  DOM.garageCash.textContent = formatMoney(save.cash);
  if (actions.onGarageOpen) actions.onGarageOpen(from);
}

export function closeGarage() {
  DOM.garage.classList.add('hidden');
  if (garageFrom === 'over') {
    DOM.over.classList.remove('hidden');
  } else {
    DOM.menu.classList.remove('hidden');
    refreshMenu();
  }
  if (actions.onGarageClose) actions.onGarageClose(garageFrom);
}

export function refreshGarage() {
  if (!DOM.garageList) return;
  const cash = Math.floor(save.cash);
  DOM.garageCash.textContent = formatMoney(cash);
  DOM.garageList.innerHTML = CARS.map((car) => {
    const owned = save.owned.includes(car.id);
    const selected = save.car === car.id;
    const afford = cash >= car.price;
    const color = `#${car.color.toString(16).padStart(6, '0')}`;
    const accent = `#${car.accent.toString(16).padStart(6, '0')}`;
    const action = selected
      ? 'GEWÄHLT'
      : owned
        ? 'AUSWÄHLEN'
        : afford
          ? `KAUFEN · $${car.price}`
          : `$${car.price}`;
    const speed = Math.round(clamp(car.top / 40, 0, 1) * 100);
    const grip = Math.round(clamp(car.grip / 10, 0, 1) * 100);
    const armor = Math.round(clamp(car.health / 200, 0, 1) * 100);
    const ability = car.ability || abilityForKind(car.kind);
    const abilityName = car.abilityName || ABILITY_NAMES[ability] || 'SPEZIAL';
    const abilityHint = ABILITY_HINTS[ability] || '';
    return `
      <article class="car-card ${selected ? 'selected' : ''} ${owned ? 'owned' : ''}">
        <div class="car-preview">
          <div class="toy-car ${car.kind}" style="--car:${color};--accent:${accent}">
            <span class="body"></span>
            <span class="wheel l1"></span><span class="wheel r1"></span>
            <span class="wheel l2"></span><span class="wheel r2"></span>
          </div>
        </div>
        <h3>${car.name}</h3>
        <p class="car-tag">${owned ? (selected ? 'AKTIV' : 'FREIGESCHALTET') : car.tag}</p>
        <div class="car-ability ability-${ability}" title="${abilityHint}"><span aria-hidden="true"></span>${abilityName}</div>
        <div class="car-stats">
          <div><span>TEMPO</span><i><em style="width:${speed}%"></em></i></div>
          <div><span>GRIP</span><i><em style="width:${grip}%"></em></i></div>
          <div><span>PANZER</span><i><em style="width:${armor}%"></em></i></div>
        </div>
        <button class="car-action" data-car="${car.id}" ${selected || (!owned && !afford) ? 'disabled' : ''}>${action}</button>
      </article>`;
  }).join('');
}

export function flashLevel() {
  DOM.hudStars.classList.remove('flash');
  void DOM.hudStars.offsetWidth;
  DOM.hudStars.classList.add('flash');
}

export function hideLoading() {
  if (!DOM.loading) return;
  DOM.loading.classList.add('done');
  setTimeout(() => DOM.loading.classList.add('hidden'), 400);
}

export function setGarageFrom(from) {
  garageFrom = from;
}
