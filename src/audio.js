import { save, persist } from './state.js';

let ctx = null;
let master = null;
let engineOsc = null;
let engineSub = null;
let engineGain = null;
let engineFilter = null;
let sirenOsc = null;
let sirenGain = null;
let sirenNext = 0;
let sirenAlt = false;
let noiseBuffer = null;
let failed = false;

function ensure() {
  if (failed) return false;
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('kein AudioContext');
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = save.muted ? 0 : 0.7;
    master.connect(ctx.destination);

    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 620;
    engineFilter.Q.value = 1.2;
    engineGain.connect(engineFilter);
    engineFilter.connect(master);

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineOsc.connect(engineGain);
    engineOsc.start();

    engineSub = ctx.createOscillator();
    engineSub.type = 'triangle';
    engineSub.frequency.value = 28;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.6;
    engineSub.connect(subGain);
    subGain.connect(engineGain);
    engineSub.start();

    sirenGain = ctx.createGain();
    sirenGain.gain.value = 0;
    sirenGain.connect(master);
    sirenOsc = ctx.createOscillator();
    sirenOsc.type = 'square';
    sirenOsc.frequency.value = 760;
    sirenOsc.connect(sirenGain);
    sirenOsc.start();

    noiseBuffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.2), ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return true;
  } catch (err) {
    failed = true;
    return false;
  }
}

function tone(freq, duration, type = 'sine', volume = 0.08, delay = 0) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.04);
}

function noise(duration, volume, cutoff, pitch = 1) {
  if (!ctx || !noiseBuffer) return;
  const t0 = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.playbackRate.value = pitch;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, cutoff * 0.25), t0 + duration);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(t0);
  src.stop(t0 + duration + 0.03);
}

export const Sound = {
  get muted() {
    return save.muted;
  },

  init() {
    if (!ensure()) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  },

  setMuted(value) {
    save.muted = !!value;
    persist();
    if (master && ctx) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(save.muted ? 0 : 0.7, ctx.currentTime, 0.05);
    }
  },

  toggle() {
    this.init();
    this.setMuted(!save.muted);
    return save.muted;
  },

  update(speed, proximity = 0, active = false) {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (engineOsc && engineGain) {
      const target = active ? Math.min(70, 34 + Math.abs(speed) * 2.4) : 30;
      engineOsc.frequency.setTargetAtTime(target, t, 0.08);
      engineSub.frequency.setTargetAtTime(target * 0.5, t, 0.1);
      engineFilter.frequency.setTargetAtTime(460 + Math.abs(speed) * 24, t, 0.12);
      engineGain.gain.setTargetAtTime(active ? 0.055 : 0, t, 0.15);
    }
    if (sirenOsc && sirenGain) {
      const near = active ? Math.min(1, Math.max(0, proximity)) : 0;
      sirenGain.gain.setTargetAtTime(near * 0.028, t, 0.12);
      if (active && near > 0.02 && t > sirenNext) {
        sirenAlt = !sirenAlt;
        sirenOsc.frequency.setValueAtTime(sirenAlt ? 960 : 690, t);
        sirenNext = t + 0.42;
      }
    }
  },

  stop() {
    if (!ctx) return;
    if (engineGain) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    if (sirenGain) sirenGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
  },

  crash() {
    if (!ensure()) return;
    noise(0.2, 0.22, 900, 1.1);
    tone(72, 0.16, 'sine', 0.12);
  },

  boost() {
    if (!ensure()) return;
    noise(0.42, 0.2, 2400, 1.5);
    tone(150, 0.34, 'sawtooth', 0.05);
    tone(240, 0.28, 'sawtooth', 0.04, 0.05);
  },

  shield() {
    if (!ensure()) return;
    tone(520, 0.12, 'sine', 0.06);
    tone(780, 0.16, 'sine', 0.05, 0.06);
    tone(1040, 0.22, 'triangle', 0.04, 0.12);
  },

  cannon() {
    if (!ensure()) return;
    noise(0.3, 0.3, 640, 0.7);
    tone(84, 0.26, 'square', 0.1);
  },

  rocket() {
    if (!ensure()) return;
    noise(0.35, 0.22, 1800, 1.3);
    tone(190, 0.22, 'sawtooth', 0.05);
  },

  explosion() {
    if (!ensure()) return;
    noise(0.55, 0.36, 1400, 0.65);
    if (ctx) {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.5);
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t);
      osc.stop(t + 0.58);
    }
  },

  pickup() {
    if (!ensure()) return;
    tone(880, 0.08, 'square', 0.045);
    tone(1240, 0.1, 'square', 0.04, 0.06);
  },

  star() {
    if (!ensure()) return;
    tone(660, 0.1, 'triangle', 0.07);
    tone(880, 0.1, 'triangle', 0.07, 0.08);
    tone(1320, 0.2, 'triangle', 0.07, 0.16);
  },

  repair() {
    if (!ensure()) return;
    tone(440, 0.1, 'sine', 0.06);
    tone(590, 0.16, 'sine', 0.06, 0.08);
  },

  levelUp() {
    if (!ensure()) return;
    tone(520, 0.12, 'square', 0.035);
    tone(780, 0.12, 'square', 0.035, 0.1);
    tone(1040, 0.22, 'square', 0.032, 0.2);
  },

  honk() {
    if (!ensure()) return;
    tone(310, 0.16, 'square', 0.04);
    tone(390, 0.16, 'square', 0.035, 0.02);
  },

  ui() {
    if (!ensure()) return;
    tone(620, 0.07, 'square', 0.03);
  },
};
