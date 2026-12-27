// Storybook SFX kit routed exclusively through `sfxBus`.
// Gives every spell, page flip, wax stamp, candle flicker, portal jump, and
// companion join a distinct, tactile Web Audio sound.

import { getAudioContext, getSfxBus } from "./context";

let cachedNoise: AudioBuffer | null = null;
let cachedCtx: AudioContext | null = null;

function noiseBuffer(audio: AudioContext): AudioBuffer {
  if (!cachedNoise || cachedCtx !== audio) {
    cachedCtx = audio;
    const len = Math.floor(audio.sampleRate * 0.8);
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    cachedNoise = buf;
  }
  return cachedNoise;
}

/** Rolling winter thunderclap (Shift-spell in Winter Mountain). */
export function playThunderclap(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;

  // Sharp crack transient.
  const crack = audio.createBufferSource();
  crack.buffer = noiseBuffer(audio);
  const hp = audio.createBiquadFilter();
  hp.type = "bandpass";
  hp.frequency.setValueAtTime(1600, now);
  hp.frequency.exponentialRampToValueAtTime(220, now + 0.25);
  hp.Q.value = 0.8;
  const crackGain = audio.createGain();
  crackGain.gain.setValueAtTime(0.0001, now);
  crackGain.gain.linearRampToValueAtTime(0.32, now + 0.006);
  crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
  crack.connect(hp).connect(crackGain).connect(bus);
  crack.start(now);
  crack.stop(now + 0.36);

  // Rolling low rumble.
  const rumble = audio.createBufferSource();
  rumble.buffer = noiseBuffer(audio);
  rumble.loop = true;
  const lp = audio.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(240, now);
  lp.frequency.exponentialRampToValueAtTime(75, now + 0.78);
  const rGain = audio.createGain();
  rGain.gain.setValueAtTime(0.0001, now);
  rGain.gain.linearRampToValueAtTime(0.26, now + 0.06);
  rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
  rumble.connect(lp).connect(rGain).connect(bus);
  rumble.start(now);
  rumble.stop(now + 0.82);
}

/** Crystalline ice shatter (Alt-spell Frost-Shatter). */
export function playFrostShatter(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const freqs = [1568, 2093, 2489, 3136, 3520];
  freqs.forEach((f, i) => {
    const start = now + i * 0.024;
    const osc = audio.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(f + Math.random() * 90, start);
    osc.frequency.exponentialRampToValueAtTime(f * 0.88, start + 0.22);
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.09, start + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, start + 0.26);
    osc.connect(g).connect(bus);
    osc.start(start);
    osc.stop(start + 0.28);
  });
}

/** Soft parchment page-turn rustle for Almanac spreads. */
export function playPageTurn(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer(audio);
  const bp = audio.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(900, now);
  bp.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
  bp.Q.value = 1.4;
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.14, now + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
  src.connect(bp).connect(g).connect(bus);
  src.start(now);
  src.stop(now + 0.23);
}

/** Warm dull thud + parchment crinkle when sealing a page with wax. */
export function playWaxStamp(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(165, now);
  osc.frequency.exponentialRampToValueAtTime(64, now + 0.11);
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.24, now + 0.006);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  osc.connect(g).connect(bus);
  osc.start(now);
  osc.stop(now + 0.19);
  playPageTurn();
}

/** Soft breath puff when a ward candle goes out. */
export function playCandleSnuff(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer(audio);
  const lp = audio.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(1100, now);
  lp.frequency.exponentialRampToValueAtTime(240, now + 0.25);
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.16, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
  src.connect(lp).connect(g).connect(bus);
  src.start(now);
  src.stop(now + 0.3);
}

/** Gentle spark + rising warm fifth when a candle relights. */
export function playCandleRelight(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const notes = [523.25, 783.99];
  notes.forEach((hz, i) => {
    const start = now + i * 0.06;
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(hz, start);
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.08, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, start + 0.42);
    osc.connect(g).connect(bus);
    osc.start(start);
    osc.stop(start + 0.44);
  });
}

/** Swirling brass/wind portal transition whoosh. */
export function playPortalWhoosh(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const src = audio.createBufferSource();
  src.buffer = noiseBuffer(audio);
  src.loop = true;
  const bp = audio.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(220, now);
  bp.frequency.exponentialRampToValueAtTime(1400, now + 0.35);
  bp.frequency.exponentialRampToValueAtTime(340, now + 0.72);
  bp.Q.value = 1.8;
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.2, now + 0.25);
  g.gain.exponentialRampToValueAtTime(0.0008, now + 0.75);
  src.connect(bp).connect(g).connect(bus);
  src.start(now);
  src.stop(now + 0.78);
}

/** Bright storybook triad chirp when a companion joins Wren's satchel. */
export function playCompanionChirp(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const notes = [659.25, 830.61, 987.77];
  notes.forEach((hz, i) => {
    const start = now + i * 0.065;
    const osc = audio.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(hz, start);
    osc.frequency.exponentialRampToValueAtTime(hz * 1.04, start + 0.14);
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(0.11, start + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, start + 0.26);
    osc.connect(g).connect(bus);
    osc.start(start);
    osc.stop(start + 0.28);
  });
}
