// Single shared AudioContext with a 4-bus storybook mixer:
//
//   musicGain    -> musicDuckGain ─┐
//   ambienceGain ──────────────────┼─> masterGain -> compressor -> destination
//   sfxGain      ──────────────────┤
//   voiceGain    ──────────────────┘
//
// AudioContext creation is strictly lazy: setting volume/mix before the first
// user gesture stores the desired gains in memory without touching Web Audio
// (avoiding autoplay-policy console warnings and silent locked contexts).

import type { AudioLevel, AudioMix } from "../game/saveState";

const LEVEL_TO_GAIN: Record<AudioLevel, number> = {
  loud: 1.0,
  medium: 0.65,
  quiet: 0.28,
  off: 0,
};

const DEFAULT_MIX: AudioMix = {
  music: 0.75,
  sfx: 0.85,
  voice: 0.9,
  ambience: 0.6,
};

let ctx: AudioContext | null = null;
let compressor: DynamicsCompressorNode | null = null;
let masterGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicDuckGain: GainNode | null = null;
let ambienceGain: GainNode | null = null;
let sfxGain: GainNode | null = null;
let voiceGain: GainNode | null = null;

let currentLevel: AudioLevel = "medium";
let currentMix: AudioMix = { ...DEFAULT_MIX };
let duckTimer: ReturnType<typeof setTimeout> | null = null;
let resumeListenerAttached = false;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

function attachUnlockListeners(): void {
  if (resumeListenerAttached || typeof window === "undefined") return;
  resumeListenerAttached = true;
  const unlock = (): void => {
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => { /* ignore */ });
    }
    if (!ctx || ctx.state === "running") {
      resumeListenerAttached = false;
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("touchend", unlock, true);
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    }
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("touchend", unlock, true);
  window.addEventListener("click", unlock, true);
  window.addEventListener("keydown", unlock, true);
}

function ensureGraph(): AudioContext {
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => {
      // Autoplay blocked until next gesture — safe to ignore.
    });
    attachUnlockListeners();
  }
  if (!compressor) {
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.18;
    compressor.connect(ctx.destination);
  }
  if (!masterGain) {
    masterGain = ctx.createGain();
    masterGain.gain.value = LEVEL_TO_GAIN[currentLevel];
    masterGain.connect(compressor);
  }
  if (!musicDuckGain) {
    musicDuckGain = ctx.createGain();
    musicDuckGain.gain.value = 1;
    musicDuckGain.connect(masterGain);
  }
  if (!musicGain) {
    musicGain = ctx.createGain();
    musicGain.gain.value = currentMix.music;
    musicGain.connect(musicDuckGain);
  }
  if (!ambienceGain) {
    ambienceGain = ctx.createGain();
    ambienceGain.gain.value = currentMix.ambience;
    ambienceGain.connect(masterGain);
  }
  if (!sfxGain) {
    sfxGain = ctx.createGain();
    sfxGain.gain.value = currentMix.sfx;
    sfxGain.connect(masterGain);
  }
  if (!voiceGain) {
    voiceGain = ctx.createGain();
    voiceGain.gain.value = currentMix.voice;
    voiceGain.connect(masterGain);
  }
  return ctx;
}

export function getAudioContext(): AudioContext {
  return ensureGraph();
}

/** Master gain node (backwards compatible entry point). */
export function getMasterGain(): GainNode {
  ensureGraph();
  return masterGain!;
}

/** Music bus (flows through musicDuckGain so narration can gently dip it). */
export function getMusicBus(): GainNode {
  ensureGraph();
  return musicGain!;
}

/** Ambience bus for wind, water, forge breath, forest air. */
export function getAmbienceBus(): GainNode {
  ensureGraph();
  return ambienceGain!;
}

/** SFX bus for clacks, chimes, bells, thuds, spells, UI stamps. */
export function getSfxBus(): GainNode {
  ensureGraph();
  return sfxGain!;
}

/** Voice bus for narration clips and character murmur blips. */
export function getVoiceBus(): GainNode {
  ensureGraph();
  return voiceGain!;
}

export function getAudioLevel(): AudioLevel {
  return currentLevel;
}

export function getBusVolumes(): AudioMix {
  return { ...currentMix };
}

export function isAudioMuted(): boolean {
  return currentLevel === "off";
}

function ramp(node: GainNode | null, target: number, timeSec = 0.05): void {
  if (!ctx || !node) return;
  const now = ctx.currentTime;
  node.gain.cancelScheduledValues(now);
  node.gain.setValueAtTime(node.gain.value, now);
  node.gain.linearRampToValueAtTime(target, now + timeSec);
}

/** Apply the player's overall audio level without eagerly creating AudioContext. */
export function setAudioLevel(level: AudioLevel): void {
  currentLevel = level;
  if (!ctx || !masterGain) return;
  ramp(masterGain, LEVEL_TO_GAIN[level], 0.05);
}

/** Apply per-bus volumes (0..1 each) without eagerly creating AudioContext. */
export function setBusVolumes(mix: Partial<AudioMix>): void {
  currentMix = {
    music: mix.music !== undefined ? clamp01(mix.music) : currentMix.music,
    sfx: mix.sfx !== undefined ? clamp01(mix.sfx) : currentMix.sfx,
    voice: mix.voice !== undefined ? clamp01(mix.voice) : currentMix.voice,
    ambience: mix.ambience !== undefined ? clamp01(mix.ambience) : currentMix.ambience,
  };
  if (!ctx) return;
  ramp(musicGain, currentMix.music, 0.08);
  ramp(sfxGain, currentMix.sfx, 0.06);
  ramp(voiceGain, currentMix.voice, 0.06);
  ramp(ambienceGain, currentMix.ambience, 0.12);
}

/** Briefly duck the music bus so spoken lines / voice blips sit clearly on top. */
export function duckMusic(durationMs = 1800, ratio = 0.45): void {
  if (!ctx || !musicDuckGain || currentLevel === "off") return;
  const target = clamp01(ratio);
  ramp(musicDuckGain, target, 0.14);
  if (duckTimer) clearTimeout(duckTimer);
  duckTimer = setTimeout(() => {
    duckTimer = null;
    if (ctx && musicDuckGain) {
      ramp(musicDuckGain, 1, 0.45);
    }
  }, Math.max(250, durationMs));
}

/** True if an AudioContext already exists and is running (safe pre-gesture guard). */
export function isAudioReady(): boolean {
  return ctx !== null && ctx.state === "running";
}
