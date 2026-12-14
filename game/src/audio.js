// Ember Banner Tactics — all sound is synthesised live with WebAudio: short
// oscillator/noise cues for UI and combat, plus a slow two-voice ember drone
// under the battle. No audio files, nothing loaded. Starts on first input
// (browser autoplay rules) and honours the mute toggle.
let ctx = null;
let master = null;
let muted = false;
let droneNodes = null;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startDrone();
  return ctx;
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

function tone(freq, dur, { type = 'sine', gain = 0.16, slide = 0, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise(dur, { gain = 0.12, freq = 1200, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const env = ctx.createGain();
  env.gain.setValueAtTime(gain, t0);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(env).connect(master);
  src.start(t0);
}

// One named cue per game event; main.js maps rule events onto these.
export function cue(name) {
  if (!ctx || muted) return;
  switch (name) {
    case 'select': tone(660, 0.09, { type: 'triangle', gain: 0.1 }); break;
    case 'move': noise(0.14, { gain: 0.05, freq: 500 }); tone(220, 0.12, { type: 'triangle', gain: 0.05, slide: 60 }); break;
    case 'hit': noise(0.16, { gain: 0.18, freq: 900 }); tone(160, 0.18, { type: 'square', gain: 0.07, slide: -70 }); break;
    case 'crit': noise(0.22, { gain: 0.22, freq: 1600 }); tone(880, 0.24, { type: 'sawtooth', gain: 0.08, slide: -420 }); break;
    case 'miss': noise(0.18, { gain: 0.07, freq: 2400 }); break;
    case 'death': tone(320, 0.5, { type: 'triangle', gain: 0.14, slide: -240 }); noise(0.3, { gain: 0.08, freq: 400, delay: 0.05 }); break;
    case 'heal': tone(523, 0.22, { gain: 0.1 }); tone(784, 0.3, { gain: 0.1, delay: 0.1 }); break;
    case 'ability': tone(440, 0.3, { type: 'triangle', gain: 0.12, slide: 330 }); noise(0.25, { gain: 0.06, freq: 1800 }); break;
    case 'guard': tone(196, 0.25, { type: 'square', gain: 0.06 }); tone(294, 0.25, { type: 'square', gain: 0.05, delay: 0.07 }); break;
    case 'turn': tone(392, 0.16, { type: 'triangle', gain: 0.1 }); tone(587, 0.2, { type: 'triangle', gain: 0.1, delay: 0.1 }); break;
    case 'enemyTurn': tone(233, 0.2, { type: 'triangle', gain: 0.11 }); tone(175, 0.26, { type: 'triangle', gain: 0.11, delay: 0.11 }); break;
    case 'win': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.42, { type: 'triangle', gain: 0.13, delay: i * 0.14 })); break;
    case 'lose': [392, 330, 262, 196].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.12, delay: i * 0.17 })); break;
    case 'deny': tone(140, 0.14, { type: 'square', gain: 0.06 }); break;
    default: break;
  }
}

// A quiet ember drone: two detuned low sines through a slow-breathing filter,
// with a soft fifth that fades in and out. Deliberately unobtrusive.
function startDrone() {
  if (!ctx || droneNodes) return;
  const gain = ctx.createGain();
  gain.gain.value = 0.035;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 160;
  lfo.connect(lfoGain).connect(filter.frequency);
  const voices = [110, 110.7, 164.8].map((freq) => {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    osc.connect(filter);
    osc.start();
    return osc;
  });
  filter.connect(gain).connect(master);
  lfo.start();
  droneNodes = { gain, voices, lfo };
}
