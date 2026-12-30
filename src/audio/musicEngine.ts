// Chamber-folk Web Audio music engine for The Portalwright's Almanac.
//
// Uses a lookahead step scheduler (16th/8th-note musical clock) driving four
// warm synthesized acoustic-inspired voices routed through a shared stereo
// feedback delay/reverb send on the `musicBus`:
//   - Plucked harp / lute (triangle + harmonic body, soft lowpass decay)
//   - Bowed cello pad     (detuned saw/triangle pair through warm lowpass)
//   - Celesta / glass bell (sine + 2x/3x crystalline overtone)
//   - Muted frame drum    (pitch-dropped sine + filtered brush transient)
//
// Each realm supplies its own key, chord progression, harp arpeggio pattern,
// melody motif, and tempo. Dynamic intensity modes ("explore", "combat",
// "boss", "quiet", "dawn") reshape tempo feel, voice layering, and filter
// brightness without abrupt restarts.

import { getAudioContext, getMusicBus } from "./context";

export type MusicMode = "explore" | "combat" | "boss" | "quiet" | "dawn";

export interface RealmScore {
  id: string;
  bpm: number;
  /** Four-to-eight bar progression of MIDI note arrays (lowest = bass root). */
  chords: readonly (readonly number[])[];
  /** Scale/motif MIDI notes for celesta/bell upper line (-1 = rest). */
  melody: readonly number[];
  /** Pattern of chord-tone indices (0..3) played across 8 eighth-notes per bar. */
  harpPattern: readonly number[];
  /** Instrument gain weights (0..1). */
  weights: {
    harp: number;
    cello: number;
    celesta: number;
    drum: number;
  };
  /** Filter brightness in Hz for the bowed pad in explore mode. */
  padCutoffHz: number;
  /** Optional swung 8th-note feel (0 = straight, 0.12 = gentle lilt). */
  swing?: number;
  /** Optional realm-signature acoustic accent layered subtly into the loop. */
  accent?: "bell" | "anvil" | "windchime" | "woodblock";
}

export interface MusicHandle {
  setIntensity(mode: MusicMode): void;
  setVolume(gain: number, fadeMs?: number): void;
  stop(): void;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

let cachedNoiseBuf: AudioBuffer | null = null;
let cachedNoiseCtx: AudioContext | null = null;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!cachedNoiseBuf || cachedNoiseCtx !== ctx) {
    cachedNoiseCtx = ctx;
    const len = Math.floor(ctx.sampleRate * 0.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    cachedNoiseBuf = buf;
  }
  return cachedNoiseBuf;
}

interface ModeProfile {
  harpLevel: number;
  celloLevel: number;
  celestaLevel: number;
  drumLevel: number;
  cutoffMult: number;
  tempoMult: number;
  playDoubleHarp: boolean;
  playPulseBass: boolean;
}

const MODE_PROFILES: Record<MusicMode, ModeProfile> = {
  explore: {
    harpLevel: 0.78,
    celloLevel: 0.72,
    celestaLevel: 0.65,
    drumLevel: 0.0,
    cutoffMult: 1.0,
    tempoMult: 1.0,
    playDoubleHarp: false,
    playPulseBass: false,
  },
  combat: {
    harpLevel: 0.9,
    celloLevel: 0.85,
    celestaLevel: 0.55,
    drumLevel: 0.75,
    cutoffMult: 1.35,
    tempoMult: 1.09,
    playDoubleHarp: true,
    playPulseBass: true,
  },
  boss: {
    harpLevel: 0.95,
    celloLevel: 1.0,
    celestaLevel: 0.82,
    drumLevel: 1.0,
    cutoffMult: 1.65,
    tempoMult: 1.15,
    playDoubleHarp: true,
    playPulseBass: true,
  },
  quiet: {
    harpLevel: 0.42,
    celloLevel: 0.58,
    celestaLevel: 0.35,
    drumLevel: 0.0,
    cutoffMult: 0.72,
    tempoMult: 0.88,
    playDoubleHarp: false,
    playPulseBass: false,
  },
  dawn: {
    harpLevel: 0.88,
    celloLevel: 0.82,
    celestaLevel: 0.9,
    drumLevel: 0.25,
    cutoffMult: 1.55,
    tempoMult: 0.96,
    playDoubleHarp: false,
    playPulseBass: false,
  },
};

export function startRealmMusic(
  score: RealmScore,
  initialMode: MusicMode = "explore",
): MusicHandle {
  const ctx = getAudioContext();
  const bus = getMusicBus();

  const userVolumeGain = ctx.createGain();
  userVolumeGain.gain.setValueAtTime(1.0, ctx.currentTime);
  userVolumeGain.connect(bus);

  const trackGain = ctx.createGain();
  trackGain.gain.setValueAtTime(0.0001, ctx.currentTime);
  trackGain.gain.linearRampToValueAtTime(0.42, ctx.currentTime + 1.4);
  trackGain.connect(userVolumeGain);

  // Shared warm room delay/reverb send so notes bloom together instead of sounding dry.
  const delaySend = ctx.createGain();
  delaySend.gain.value = 0.28;
  const delayL = ctx.createDelay(1.0);
  delayL.delayTime.value = 0.31;
  const delayR = ctx.createDelay(1.0);
  delayR.delayTime.value = 0.46;
  const fbL = ctx.createGain();
  fbL.gain.value = 0.34;
  const fbR = ctx.createGain();
  fbR.gain.value = 0.3;
  const wetFilter = ctx.createBiquadFilter();
  wetFilter.type = "lowpass";
  wetFilter.frequency.value = 2200;

  delaySend.connect(wetFilter);
  wetFilter.connect(delayL);
  wetFilter.connect(delayR);
  delayL.connect(fbL);
  fbL.connect(delayR);
  delayR.connect(fbR);
  fbR.connect(delayL);

  const wetOut = ctx.createGain();
  wetOut.gain.value = 0.42;
  delayL.connect(wetOut);
  delayR.connect(wetOut);
  wetOut.connect(trackGain);

  const dryBus = ctx.createGain();
  dryBus.gain.value = 1;
  dryBus.connect(trackGain);
  dryBus.connect(delaySend);

  let mode: MusicMode = initialMode;
  let stopped = false;
  let stepIndex = 0; // counts eighth notes
  let nextStepTime = ctx.currentTime + 0.08;
  const activeNodes = new Set<AudioNode>();

  function trackNode(n: OscillatorNode | AudioBufferSourceNode, startAt: number): void {
    activeNodes.add(n);
    n.onended = () => {
      activeNodes.delete(n);
      try { n.disconnect(); } catch { /* ignore */ }
    };
    n.start(Math.max(ctx.currentTime, startAt));
  }

  function playHarp(midi: number, when: number, vel: number): void {
    if (vel <= 0.01) return;
    const freq = midiToHz(midi);
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, when);

    const harmonic = ctx.createOscillator();
    harmonic.type = "sine";
    harmonic.frequency.setValueAtTime(freq * 2, when);

    const harmGain = ctx.createGain();
    harmGain.gain.setValueAtTime(0.18, when);
    harmGain.gain.exponentialRampToValueAtTime(0.001, when + 0.45);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(4800, freq * 6.5), when);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.6), when + 0.9);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vel * 0.16, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + 1.35);

    osc.connect(filter);
    harmonic.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(gain);
    gain.connect(dryBus);

    activeNodes.add(osc);
    activeNodes.add(harmonic);
    osc.start(when);
    harmonic.start(when);
    osc.stop(when + 1.4);
    harmonic.stop(when + 0.5);
    osc.onended = () => {
      activeNodes.delete(osc);
      activeNodes.delete(harmonic);
      try { osc.disconnect(); harmonic.disconnect(); filter.disconnect(); gain.disconnect(); } catch { /* ignore */ }
    };
  }

  function playCelloChord(chord: readonly number[], when: number, durSec: number, vel: number, cutoffHz: number): void {
    if (vel <= 0.01) return;
    // Play root + fifth/third gently so the low end stays warm, never muddy.
    const voices = chord.length >= 3 ? [chord[0] - 12, chord[1], chord[2]] : [chord[0] - 12];
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoffHz * 0.72, when);
    filter.frequency.linearRampToValueAtTime(cutoffHz, when + durSec * 0.45);
    filter.frequency.linearRampToValueAtTime(cutoffHz * 0.75, when + durSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vel * 0.065, when + Math.min(0.65, durSec * 0.25));
    gain.gain.setValueAtTime(vel * 0.06, when + durSec * 0.78);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + durSec + 0.4);

    filter.connect(gain);
    gain.connect(dryBus);

    for (let i = 0; i < voices.length; i++) {
      const m = voices[i]!;
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(midiToHz(m), when);
      osc.detune.value = (i - 1) * 4.5;
      const vGain = ctx.createGain();
      vGain.gain.value = i === 0 ? 0.48 : 0.72;
      osc.connect(vGain);
      vGain.connect(filter);
      activeNodes.add(osc);
      osc.start(when);
      osc.stop(when + durSec + 0.45);
      osc.onended = () => {
        activeNodes.delete(osc);
        try { osc.disconnect(); vGain.disconnect(); } catch { /* ignore */ }
      };
    }
  }

  function playCelesta(midi: number, when: number, vel: number): void {
    if (vel <= 0.01 || midi < 0) return;
    const freq = midiToHz(midi + (mode === "dawn" ? 12 : 0));
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, when);

    const bell = ctx.createOscillator();
    bell.type = "sine";
    bell.frequency.setValueAtTime(freq * 3, when);
    const bellGain = ctx.createGain();
    bellGain.gain.setValueAtTime(vel * 0.025, when);
    bellGain.gain.exponentialRampToValueAtTime(0.0005, when + 0.35);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vel * 0.095, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + 1.5);

    osc.connect(gain);
    bell.connect(bellGain);
    bellGain.connect(dryBus);
    gain.connect(dryBus);

    activeNodes.add(osc);
    activeNodes.add(bell);
    osc.start(when);
    bell.start(when);
    osc.stop(when + 1.55);
    bell.stop(when + 0.38);
    osc.onended = () => {
      activeNodes.delete(osc);
      activeNodes.delete(bell);
      try { osc.disconnect(); bell.disconnect(); gain.disconnect(); bellGain.disconnect(); } catch { /* ignore */ }
    };
  }

  function playFrameDrum(when: number, accent: boolean, vel: number): void {
    if (vel <= 0.01) return;
    const body = ctx.createOscillator();
    body.type = "sine";
    const startHz = accent ? 118 : 96;
    body.frequency.setValueAtTime(startHz, when);
    body.frequency.exponentialRampToValueAtTime(accent ? 54 : 46, when + 0.14);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(vel * (accent ? 0.19 : 0.11), when + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, when + 0.24);

    body.connect(gain);
    gain.connect(trackGain);
    activeNodes.add(body);
    body.start(when);
    body.stop(when + 0.26);
    body.onended = () => {
      activeNodes.delete(body);
      try { body.disconnect(); gain.disconnect(); } catch { /* ignore */ }
    };

    // Subtle skin/brush transient.
    const brush = ctx.createBufferSource();
    brush.buffer = getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = accent ? 720 : 1200;
    bp.Q.value = 1.6;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(vel * (accent ? 0.045 : 0.028), when);
    bg.gain.exponentialRampToValueAtTime(0.0008, when + 0.08);
    brush.connect(bp);
    bp.connect(bg);
    bg.connect(trackGain);
    trackNode(brush, when);
    brush.stop(when + 0.09);
  }

  function playRealmAccent(barNum: number, stepInBar: number, when: number): void {
    const accent = score.accent;
    if (!accent || mode === "quiet") return;
    if (accent === "bell" && barNum % 4 === 0 && stepInBar === 0) {
      // Soft deep harmonic cathedral chime.
      const baseHz = midiToHz(score.chords[0]![0]! + 12);
      const partials = [
        [1.0, 0.045, 2.8],
        [2.0, 0.018, 1.9],
        [2.76, 0.008, 1.2],
      ] as const;
      for (const [mult, peak, dur] of partials) {
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(baseHz * mult, when);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(peak, when + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0005, when + dur);
        osc.connect(g).connect(delaySend);
        g.connect(dryBus);
        activeNodes.add(osc);
        osc.start(when);
        osc.stop(when + dur + 0.05);
        osc.onended = () => {
          activeNodes.delete(osc);
          try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
        };
      }
      return;
    }
    if (accent === "anvil" && (mode === "combat" || mode === "boss") && (stepInBar === 2 || stepInBar === 6)) {
      // Crisp subtle brass escapement tick.
      const tick = ctx.createOscillator();
      tick.type = "triangle";
      tick.frequency.setValueAtTime(stepInBar === 2 ? 1480 : 1240, when);
      tick.frequency.exponentialRampToValueAtTime(880, when + 0.035);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.0001, when);
      tg.gain.linearRampToValueAtTime(0.026, when + 0.003);
      tg.gain.exponentialRampToValueAtTime(0.0005, when + 0.055);
      tick.connect(tg).connect(dryBus);
      activeNodes.add(tick);
      tick.start(when);
      tick.stop(when + 0.065);
      tick.onended = () => {
        activeNodes.delete(tick);
        try { tick.disconnect(); tg.disconnect(); } catch { /* ignore */ }
      };
      return;
    }
    if (accent === "windchime" && barNum % 4 === 2 && stepInBar === 4) {
      // Airy crystalline 2-note high fifth shimmer.
      const chord = score.chords[barNum % score.chords.length]!;
      const root = chord[0]! + 36;
      const notes = [root, root + 7];
      notes.forEach((m, i) => {
        const start = when + i * 0.14;
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(midiToHz(m), start);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.028, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0004, start + 1.35);
        osc.connect(g).connect(delaySend);
        g.connect(dryBus);
        activeNodes.add(osc);
        osc.start(start);
        osc.stop(start + 1.4);
        osc.onended = () => {
          activeNodes.delete(osc);
          try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
        };
      });
      return;
    }
    if (accent === "woodblock" && (barNum % 4 === 1 || barNum % 4 === 3) && stepInBar === 6) {
      // Quiet warm hollow wood knock.
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(barNum % 4 === 1 ? 510 : 440, when);
      osc.frequency.exponentialRampToValueAtTime(280, when + 0.045);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(0.042, when + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, when + 0.085);
      osc.connect(g).connect(delaySend);
      g.connect(dryBus);
      activeNodes.add(osc);
      osc.start(when);
      osc.stop(when + 0.095);
      osc.onended = () => {
        activeNodes.delete(osc);
        try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
      };
    }
  }

  function scheduleStep(idx: number, when: number, eighthSec: number): void {
    const profile = MODE_PROFILES[mode];
    const barNum = Math.floor(idx / 8);
    const barIdx = barNum % score.chords.length;
    const stepInBar = idx % 8;
    const chord = score.chords[barIdx]!;
    const swingOffset = stepInBar % 2 === 1 ? (score.swing ?? 0) * eighthSec : 0;
    const t = when + swingOffset;

    // Bowed cello enters on beat 1 of each bar.
    if (stepInBar === 0) {
      playCelloChord(
        chord,
        t,
        eighthSec * 8,
        score.weights.cello * profile.celloLevel,
        score.padCutoffHz * profile.cutoffMult,
      );
    }

    // Plucked harp arpeggio pattern.
    const harpToneIdx = score.harpPattern[stepInBar % score.harpPattern.length] ?? 0;
    const shouldPlayHarp =
      profile.playDoubleHarp || stepInBar % 2 === 0 || (stepInBar === 5 && mode !== "quiet");
    if (shouldPlayHarp && harpToneIdx >= 0) {
      const midi = chord[harpToneIdx % chord.length]!;
      const accent = stepInBar === 0 ? 1.0 : stepInBar === 4 ? 0.85 : 0.65;
      playHarp(midi, t, score.weights.harp * profile.harpLevel * accent);
    }

    // Pulse bass octave in combat/boss modes.
    if (profile.playPulseBass && (stepInBar === 0 || stepInBar === 4 || (mode === "boss" && stepInBar === 6))) {
      playHarp(chord[0]! - 12, t, score.weights.harp * 0.55);
    }

    // Celesta motif melody line.
    if (score.melody.length > 0 && stepInBar % 2 === 0) {
      const melIdx = (barIdx * 4 + stepInBar / 2) % score.melody.length;
      const note = score.melody[melIdx]!;
      if (note >= 0) {
        const vel = score.weights.celesta * profile.celestaLevel * (stepInBar === 0 ? 1.0 : 0.78);
        playCelesta(note, t, vel);
      }
    }

    // Muted frame drum in combat, boss, and dawn modes.
    if (profile.drumLevel > 0.01 && score.weights.drum > 0.01) {
      if (stepInBar === 0 || (mode === "boss" && stepInBar === 3) || stepInBar === 4) {
        playFrameDrum(t, stepInBar === 0, score.weights.drum * profile.drumLevel);
      } else if (mode === "boss" && stepInBar === 6) {
        playFrameDrum(t, false, score.weights.drum * profile.drumLevel * 0.7);
      }
    }

    playRealmAccent(barNum, stepInBar, t);
  }

  const LOOKAHEAD_SEC = 0.22;
  const intervalId = window.setInterval(() => {
    if (stopped) return;
    if (ctx.state !== "running") {
      nextStepTime = ctx.currentTime + 0.1;
      return;
    }
    const profile = MODE_PROFILES[mode];
    const effectiveBpm = score.bpm * profile.tempoMult;
    const eighthSec = 60 / effectiveBpm / 2;

    if (nextStepTime < ctx.currentTime - 0.5) {
      nextStepTime = ctx.currentTime + 0.05;
    }
    while (nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
      scheduleStep(stepIndex, nextStepTime, eighthSec);
      stepIndex += 1;
      nextStepTime += eighthSec;
    }
  }, 60);

  return {
    setIntensity(nextMode: MusicMode) {
      if (stopped || mode === nextMode) return;
      mode = nextMode;
      const now = ctx.currentTime;
      const targetGain = nextMode === "quiet" ? 0.3 : nextMode === "boss" ? 0.5 : 0.42;
      trackGain.gain.cancelScheduledValues(now);
      trackGain.gain.setValueAtTime(trackGain.gain.value, now);
      trackGain.gain.linearRampToValueAtTime(targetGain, now + 0.65);
    },
    setVolume(gain: number, fadeMs = 600) {
      if (stopped) return;
      const now = ctx.currentTime;
      const target = Math.max(0.0001, Math.min(1.5, gain));
      const durSec = Math.max(40, fadeMs) / 1000;
      userVolumeGain.gain.cancelScheduledValues(now);
      userVolumeGain.gain.setValueAtTime(userVolumeGain.gain.value, now);
      userVolumeGain.gain.linearRampToValueAtTime(target, now + durSec);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      window.clearInterval(intervalId);
      const now = ctx.currentTime;
      trackGain.gain.cancelScheduledValues(now);
      trackGain.gain.setValueAtTime(trackGain.gain.value, now);
      trackGain.gain.linearRampToValueAtTime(0.0001, now + 1.0);
      window.setTimeout(() => {
        for (const n of activeNodes) {
          try {
            if ("stop" in n && typeof (n as OscillatorNode).stop === "function") {
              (n as OscillatorNode).stop();
            }
            n.disconnect();
          } catch {
            // already stopped
          }
        }
        activeNodes.clear();
        try {
          userVolumeGain.disconnect();
          trackGain.disconnect();
          dryBus.disconnect();
          delaySend.disconnect();
          delayL.disconnect();
          delayR.disconnect();
          wetOut.disconnect();
        } catch {
          // ignore
        }
      }, 1150);
    },
  };
}
