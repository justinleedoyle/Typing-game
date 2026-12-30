// Dynamic realm music & environmental ambience synthesized with Web Audio.
// Every realm gets a distinct chamber-folk leitmotif driven by musicEngine.ts
// (routed to `musicBus`) paired with a gentle sculpted environmental bed on
// `ambienceBus` (library hearth hush, mountain wind, underwater currents, forge
// bellows, high sky breeze, autumn wood rustle, wall siege wind).

import { getAmbienceBus, getAudioContext } from "./context";
import { type MusicMode, type RealmScore, startRealmMusic } from "./musicEngine";

export type { MusicMode };

export interface AmbientHandle {
  setIntensity?(mode: MusicMode): void;
  setVolume?(gain: number, fadeMs?: number): void;
  stop(): void;
}

// ─── Realm Scores ─────────────────────────────────────────────────────────────

const HUB_SCORE: RealmScore = {
  id: "hub",
  bpm: 72,
  // Warm D Dorian / F major chamber lullaby — hearth and parchment.
  chords: [
    [50, 57, 62, 65], // Dm
    [53, 57, 60, 64], // Fmaj7
    [55, 59, 62, 67], // G
    [52, 55, 59, 62], // Em7
  ],
  melody: [74, -1, 72, 69, 67, -1, 69, -1, 71, -1, 74, 72, 69, -1, -1, -1],
  harpPattern: [0, 1, 2, 1, 3, 2, 1, 2],
  weights: { harp: 0.78, cello: 0.68, celesta: 0.62, drum: 0.0 },
  padCutoffHz: 680,
  swing: 0.08,
};

const WINTER_SCORE: RealmScore = {
  id: "winter",
  bpm: 80,
  // Crisp A minor Nordic ballad — lantern light over snow.
  chords: [
    [45, 52, 57, 60], // Am
    [41, 48, 53, 57], // F
    [48, 55, 60, 64], // C
    [43, 50, 55, 59], // G
  ],
  melody: [76, -1, 72, 74, 72, -1, 69, -1, 72, 74, 76, -1, 79, -1, 74, -1],
  harpPattern: [0, 2, 1, 3, 0, 2, 3, 1],
  weights: { harp: 0.75, cello: 0.72, celesta: 0.85, drum: 0.68 },
  padCutoffHz: 760,
};

const BELL_SCORE: RealmScore = {
  id: "bell",
  bpm: 66,
  // Deep E Phrygian / minor cathedral hymn under the tide.
  chords: [
    [40, 47, 52, 55], // Em
    [43, 50, 55, 59], // G
    [41, 48, 52, 57], // Fmaj7 (Phrygian breath)
    [47, 54, 59, 62], // Bm
  ],
  melody: [71, -1, -1, 67, 69, -1, 64, -1, 67, -1, 71, 72, 71, -1, 64, -1],
  harpPattern: [0, 1, 3, 2, 0, 2, 1, 3],
  weights: { harp: 0.65, cello: 0.9, celesta: 0.82, drum: 0.62 },
  padCutoffHz: 560,
  accent: "bell",
};

const FORGE_SCORE: RealmScore = {
  id: "forge",
  bpm: 92,
  // Brisk D minor clockwork waltz-march — brass gears and embers.
  chords: [
    [50, 57, 62, 65], // Dm
    [46, 53, 58, 62], // Bb
    [48, 55, 60, 64], // C
    [45, 52, 57, 61], // A
  ],
  melody: [74, 77, 74, -1, 72, 74, 70, -1, 72, 76, 79, -1, 77, 76, 73, -1],
  harpPattern: [0, 2, 3, 2, 1, 2, 3, 2],
  weights: { harp: 0.9, cello: 0.72, celesta: 0.56, drum: 0.92 },
  padCutoffHz: 840,
  accent: "anvil",
};

const SKY_SCORE: RealmScore = {
  id: "sky",
  bpm: 84,
  // Airy F Lydian flight — sunlit clouds and wind banners.
  chords: [
    [53, 60, 65, 69], // F
    [55, 62, 67, 71], // G (Lydian bright II)
    [52, 59, 64, 67], // Em
    [57, 64, 69, 72], // Am
  ],
  melody: [77, -1, 79, 81, 79, -1, 76, -1, 79, 81, 83, -1, 81, -1, 76, -1],
  harpPattern: [0, 1, 2, 3, 2, 1, 3, 2],
  weights: { harp: 0.86, cello: 0.58, celesta: 0.92, drum: 0.48 },
  padCutoffHz: 980,
  swing: 0.1,
  accent: "windchime",
};

const WOOD_SCORE: RealmScore = {
  id: "wood",
  bpm: 70,
  // Hushed G Dorian forest lullaby — fireflies and crossroads fog.
  chords: [
    [43, 50, 55, 58], // Gm
    [48, 55, 60, 64], // C
    [46, 53, 58, 62], // Bb
    [45, 52, 57, 60], // Am
  ],
  melody: [70, -1, 69, 67, 65, -1, 67, -1, 70, -1, 74, 72, 69, -1, 67, -1],
  harpPattern: [0, 3, 1, 2, 0, 2, 3, 1],
  weights: { harp: 0.72, cello: 0.78, celesta: 0.76, drum: 0.58 },
  padCutoffHz: 620,
  swing: 0.06,
  accent: "woodblock",
};

const BATTLE_SCORE: RealmScore = {
  id: "battle",
  bpm: 96,
  // Resolute C minor climax — Holdfast's wall holding against silence.
  chords: [
    [48, 55, 60, 63], // Cm
    [44, 51, 56, 60], // Ab
    [46, 53, 58, 62], // Bb
    [43, 50, 55, 59], // G
  ],
  melody: [72, 75, 79, -1, 77, 75, 74, -1, 75, 74, 72, -1, 74, -1, 79, -1],
  harpPattern: [0, 2, 1, 3, 0, 3, 2, 1],
  weights: { harp: 0.92, cello: 0.95, celesta: 0.75, drum: 1.0 },
  padCutoffHz: 920,
};

// ─── Sculpted Environmental Bed (ambienceBus) ─────────────────────────────────

interface BedSpec {
  filterType: BiquadFilterType;
  baseHz: number;
  lfoHz: number;
  lfoDepthHz: number;
  q: number;
  gain: number;
}

interface BedHandle {
  setVolume(gain: number, fadeMs?: number): void;
  stop(): void;
}

function startAmbienceBed(spec: BedSpec): BedHandle {
  const ctx = getAudioContext();
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Pink-ish warm noise via simple leaky integrator so it sounds like air/water, not harsh hiss.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.95 * b2 + white * 0.048;
    data[i] = (b0 + b1 + b2 + white * 0.02) * 2.2;
  }

  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = spec.filterType;
  filter.frequency.value = spec.baseHz;
  filter.Q.value = spec.q;

  const lfo = ctx.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = spec.lfoHz;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = spec.lfoDepthHz;
  lfo.connect(lfoGain).connect(filter.frequency);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, ctx.currentTime);
  g.gain.linearRampToValueAtTime(spec.gain, ctx.currentTime + 1.8);

  const bedUserGain = ctx.createGain();
  bedUserGain.gain.setValueAtTime(1.0, ctx.currentTime);

  src.connect(filter).connect(g).connect(bedUserGain).connect(getAmbienceBus());
  src.start();
  lfo.start();

  return {
    setVolume(gain: number, fadeMs = 600) {
      const now = ctx.currentTime;
      const target = Math.max(0.0001, Math.min(1.5, gain));
      const durSec = Math.max(40, fadeMs) / 1000;
      bedUserGain.gain.cancelScheduledValues(now);
      bedUserGain.gain.setValueAtTime(bedUserGain.gain.value, now);
      bedUserGain.gain.linearRampToValueAtTime(target, now + durSec);
    },
    stop() {
      const now = ctx.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(0.0001, now + 0.9);
      window.setTimeout(() => {
        try {
          src.stop();
          lfo.stop();
          src.disconnect();
          lfo.disconnect();
          filter.disconnect();
          lfoGain.disconnect();
          g.disconnect();
          bedUserGain.disconnect();
        } catch {
          // already stopped
        }
      }, 1050);
    },
  };
}

function makeRealmHandle(
  score: RealmScore,
  bedSpec: BedSpec,
  initialMode: MusicMode = "explore",
): AmbientHandle {
  const music = startRealmMusic(score, initialMode);
  const bed = startAmbienceBed(bedSpec);
  let stopped = false;
  return {
    setIntensity(mode: MusicMode) {
      if (stopped) return;
      music.setIntensity(mode);
    },
    setVolume(gain: number, fadeMs = 600) {
      if (stopped) return;
      music.setVolume(gain, fadeMs);
      bed.setVolume(gain, fadeMs);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      music.stop();
      bed.stop();
    },
  };
}

// ─── Public realm tracks ──────────────────────────────────────────────────────

export function playAmbientHub(): AmbientHandle {
  return makeRealmHandle(
    HUB_SCORE,
    { filterType: "lowpass", baseHz: 280, lfoHz: 0.14, lfoDepthHz: 60, q: 0.7, gain: 0.09 },
    "explore",
  );
}

export function playAmbientWinter(): AmbientHandle {
  return makeRealmHandle(
    WINTER_SCORE,
    { filterType: "bandpass", baseHz: 520, lfoHz: 0.18, lfoDepthHz: 220, q: 1.4, gain: 0.12 },
    "explore",
  );
}

export function playAmbientBell(): AmbientHandle {
  return makeRealmHandle(
    BELL_SCORE,
    { filterType: "lowpass", baseHz: 320, lfoHz: 0.12, lfoDepthHz: 90, q: 1.1, gain: 0.13 },
    "explore",
  );
}

export function playAmbientForge(): AmbientHandle {
  return makeRealmHandle(
    FORGE_SCORE,
    { filterType: "bandpass", baseHz: 210, lfoHz: 0.28, lfoDepthHz: 85, q: 1.2, gain: 0.11 },
    "explore",
  );
}

export function playAmbientSkyIsland(): AmbientHandle {
  return makeRealmHandle(
    SKY_SCORE,
    { filterType: "bandpass", baseHz: 780, lfoHz: 0.15, lfoDepthHz: 260, q: 1.0, gain: 0.1 },
    "explore",
  );
}

export function playAmbientWood(): AmbientHandle {
  return makeRealmHandle(
    WOOD_SCORE,
    { filterType: "bandpass", baseHz: 460, lfoHz: 0.22, lfoDepthHz: 140, q: 0.9, gain: 0.1 },
    "explore",
  );
}

export function playAmbientBattle(): AmbientHandle {
  return makeRealmHandle(
    BATTLE_SCORE,
    { filterType: "bandpass", baseHz: 360, lfoHz: 0.24, lfoDepthHz: 130, q: 0.85, gain: 0.12 },
    "combat",
  );
}
