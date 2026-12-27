// Character-pitched storybook murmur blips ("gentle Animal Crossing meets
// parchment study") played on `voiceBus` when no recorded audio clip exists
// for a line. Cancels prior murmurs cleanly so rapid lines never overlap.

import { getAudioContext, getBusVolumes, getVoiceBus, isAudioMuted } from "./context";

interface VoiceProfile {
  baseHz: number;
  spreadHz: number;
  wave: OscillatorType;
  stepMs: number;
  gain: number;
}

const DEFAULT_PROFILE: VoiceProfile = {
  baseHz: 255,
  spreadHz: 42,
  wave: "triangle",
  stepMs: 68,
  gain: 0.04,
};

const SPEAKER_PROFILES: Record<string, VoiceProfile> = {
  Runa: { baseHz: 292, spreadHz: 46, wave: "triangle", stepMs: 70, gain: 0.042 },
  "Quiet Lord": { baseHz: 112, spreadHz: 18, wave: "sine", stepMs: 92, gain: 0.055 },
  Again: { baseHz: 124, spreadHz: 14, wave: "sine", stepMs: 88, gain: 0.048 },
  Forn: { baseHz: 158, spreadHz: 26, wave: "triangle", stepMs: 78, gain: 0.045 },
  Gregor: { baseHz: 175, spreadHz: 28, wave: "triangle", stepMs: 74, gain: 0.04 },
  Etta: { baseHz: 365, spreadHz: 54, wave: "sine", stepMs: 60, gain: 0.036 },
  Huntress: { baseHz: 315, spreadHz: 40, wave: "triangle", stepMs: 62, gain: 0.038 },
  Sigrid: { baseHz: 315, spreadHz: 40, wave: "triangle", stepMs: 62, gain: 0.038 },
  Heldur: { baseHz: 162, spreadHz: 22, wave: "triangle", stepMs: 76, gain: 0.044 },
  Olin: { baseHz: 196, spreadHz: 24, wave: "sine", stepMs: 82, gain: 0.038 },
  Aurland: { baseHz: 146, spreadHz: 24, wave: "triangle", stepMs: 80, gain: 0.045 },
  "Bell Warden": { baseHz: 138, spreadHz: 20, wave: "sine", stepMs: 86, gain: 0.044 },
  Inga: { baseHz: 392, spreadHz: 58, wave: "sine", stepMs: 66, gain: 0.034 },
  "Lost Ghost": { baseHz: 392, spreadHz: 58, wave: "sine", stepMs: 66, gain: 0.034 },
  "Ghost King": { baseHz: 132, spreadHz: 22, wave: "sine", stepMs: 90, gain: 0.046 },
  Magnus: { baseHz: 340, spreadHz: 48, wave: "triangle", stepMs: 64, gain: 0.038 },
  Sibling: { baseHz: 340, spreadHz: 48, wave: "triangle", stepMs: 64, gain: 0.038 },
};

let activeTimer: ReturnType<typeof setInterval> | null = null;

export function stopVoiceBlips(): void {
  if (activeTimer) {
    clearInterval(activeTimer);
    activeTimer = null;
  }
}

export function playVoiceBlips(speakerName: string | null, text: string): void {
  stopVoiceBlips();
  if (isAudioMuted() || getBusVolumes().voice <= 0.01) return;
  const trimmed = text.trim();
  if (!trimmed) return;
  // Cap blips so long cards murmur gently for ~0.5–1.0s instead of chattering endlessly.
  const count = Math.min(11, Math.max(3, Math.ceil(trimmed.length / 10)));
  const profile = (speakerName && SPEAKER_PROFILES[speakerName]) || DEFAULT_PROFILE;

  let ctx: AudioContext;
  let bus: GainNode;
  try {
    ctx = getAudioContext();
    if (ctx.state !== "running") return; // don't buffer blips before user gesture
    bus = getVoiceBus();
  } catch {
    return;
  }

  let idx = 0;
  activeTimer = setInterval(() => {
    if (idx >= count || isAudioMuted()) {
      stopVoiceBlips();
      return;
    }
    const ch = trimmed.charCodeAt(Math.min(trimmed.length - 1, idx * 4));
    const jitter = ((ch % 11) - 5) / 5;
    const freq = Math.max(75, profile.baseHz + jitter * profile.spreadHz);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = profile.wave;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * (1 + jitter * 0.04), now + 0.045);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(profile.gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);

    osc.connect(g).connect(bus);
    osc.start(now);
    osc.stop(now + 0.06);
    idx += 1;
  }, profile.stepMs);
}
