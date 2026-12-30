// Synthesized typewriter clack family routed through `sfxBus`.
// Pre-allocates one shared noise buffer per AudioContext instead of allocating
// a fresh buffer on every single keystroke.

import { getAudioContext, getSfxBus } from "./context";

let cachedNoise: AudioBuffer | null = null;
let cachedCtx: AudioContext | null = null;

function getNoiseBuffer(audio: AudioContext): AudioBuffer {
  if (!cachedNoise || cachedCtx !== audio) {
    cachedCtx = audio;
    const len = Math.floor(audio.sampleRate * 0.14);
    const buffer = audio.createBuffer(1, len, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    cachedNoise = buffer;
  }
  return cachedNoise;
}

/** Classic single typewriter clack (kept for UI / fallback calls). */
export function playClack(): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const duration = 0.055;

  const source = audio.createBufferSource();
  source.buffer = getNoiseBuffer(audio);

  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1400 + Math.random() * 550;
  filter.Q.value = 4;

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.32, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  source.connect(filter).connect(gain).connect(getSfxBus());
  source.start(now, Math.random() * 0.04, duration);
  source.stop(now + duration);
}

/** Crisp validated keystroke hit that subtly warms and lifts with combo. */
export function playKeyHit(combo = 0): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const duration = 0.052;
  const lift = Math.min(24, combo) * 18;

  const source = audio.createBufferSource();
  source.buffer = getNoiseBuffer(audio);

  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 1520 + lift + Math.random() * 320;
  filter.Q.value = 4.2;

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.29, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  source.connect(filter).connect(gain).connect(getSfxBus());
  source.start(now, Math.random() * 0.04, duration);
  source.stop(now + duration);

  // Subtle brass tick harmonic at higher combo so streaks feel singing & alive.
  if (combo >= 5) {
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 660 + Math.min(18, combo) * 22;
    const og = audio.createGain();
    og.gain.setValueAtTime(0.025, now);
    og.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
    osc.connect(og).connect(getSfxBus());
    osc.start(now);
    osc.stop(now + 0.05);
  }
}

/** Lower, fuller wooden thump for the Space bar. */
export function playSpaceClack(): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const duration = 0.075;

  const source = audio.createBufferSource();
  source.buffer = getNoiseBuffer(audio);
  const filter = audio.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 680 + Math.random() * 140;
  filter.Q.value = 2.6;

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.34, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  source.connect(filter).connect(gain).connect(getSfxBus());
  source.start(now, 0, duration);
  source.stop(now + duration);
}

/** Muted dull key-jam click on a typo (distinct from pleasant key hits). */
export function playKeyMiss(): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const osc = audio.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(92, now + 0.075);

  const g = audio.createGain();
  g.gain.setValueAtTime(0.14, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

  osc.connect(g).connect(getSfxBus());
  osc.start(now);
  osc.stop(now + 0.09);
}

/** Satisfying brass carriage-return ping + slide on completed phrases/Enter. */
export function playCarriageReturn(opts: { soft?: boolean } = {}): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const gainMult = opts.soft ? 0.62 : 1;

  const bell = audio.createOscillator();
  bell.type = "sine";
  bell.frequency.value = 1760;
  const bg = audio.createGain();
  bg.gain.setValueAtTime(0.0001, now);
  bg.gain.linearRampToValueAtTime(0.085 * gainMult, now + 0.006);
  bg.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
  bell.connect(bg).connect(getSfxBus());
  bell.start(now);
  bell.stop(now + 0.3);

  const shimmer = audio.createOscillator();
  shimmer.type = "sine";
  shimmer.frequency.value = 3520;
  const hg = audio.createGain();
  hg.gain.setValueAtTime(0.0001, now);
  hg.gain.linearRampToValueAtTime(0.026 * gainMult, now + 0.004);
  hg.gain.exponentialRampToValueAtTime(0.0005, now + 0.19);
  shimmer.connect(hg).connect(getSfxBus());
  shimmer.start(now);
  shimmer.stop(now + 0.21);

  const slide = audio.createBufferSource();
  slide.buffer = getNoiseBuffer(audio);
  const bp = audio.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(900, now);
  bp.frequency.linearRampToValueAtTime(1800, now + 0.12);
  bp.Q.value = 3;
  const sg = audio.createGain();
  sg.gain.setValueAtTime(0.0001, now);
  sg.gain.linearRampToValueAtTime(0.08 * gainMult, now + 0.015);
  sg.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
  slide.connect(bp).connect(sg).connect(getSfxBus());
  slide.start(now, 0, 0.14);
  slide.stop(now + 0.14);
}
