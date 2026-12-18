import { audioMuted, getAudioContext, getMasterGain } from "./context";
import { renderInteraction, type Interaction } from "./interactionSamples";

const clips = new Map<string, AudioBuffer>();
const active = new Set<AudioBufferSourceNode>();
let wordAt = -Infinity;
let strike = 0;
const rates = [1, .958, 1.033, .987, 1.054, .974, 1.014];
// Bound the cache to nine strikes. Repeated letters change touch, while each
// row keeps its characteristic travel. No typed characters are retained.
const touches = [0, 1, 0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1];
let keyStrike = 0;
function keyBank(key: string): number {
  if (/^[qwertyuiop]$/i.test(key)) return 2;
  if (/^[zxcvbnm,.!?]$/i.test(key)) return 0;
  return 1;
}

/** A spell can release multiple enemies in the same frame. They share a
 * single musical response. Individual keys and physical contacts stay live. */
export function playInteraction(kind: Interaction, key = ""): void {
  if (document.hidden || audioMuted()) return;
  const audio = getAudioContext();
  if (audio.state !== "running") return;
  const now = audio.currentTime;
  if (kind === "word" && now - wordAt < .055) return;
  if (kind === "word") wordAt = now;
  const variant = kind === "key" ? 3 * keyBank(key) + touches[keyStrike % touches.length] : 0;
  const cacheKey = kind === "key" ? kind + variant : kind;
  let clip = clips.get(cacheKey);
  if (!clip) {
    const data = renderInteraction(kind, audio.sampleRate, variant);
    clip = audio.createBuffer(1, data.length, audio.sampleRate);
    clip.getChannelData(0).set(data);
    clips.set(cacheKey, clip);
  }
  const source = audio.createBufferSource();
  source.buffer = clip;
  if (kind === "key") {
    source.playbackRate.value = 1 + (rates[keyStrike++ % rates.length] - 1) * .42;
  } else if (kind === "step" || kind === "shelf" || kind === "page") {
    source.playbackRate.value = rates[strike++ % rates.length];
  }
  source.connect(getMasterGain());
  source.onended = () => { active.delete(source); source.disconnect(); };
  active.add(source);
  source.start();
}

export function stopInteractions(): void {
  for (const source of active) source.stop();
  active.clear();
  wordAt = -Infinity;
}

export function playClack(key?: string): void {
  playInteraction(key === " " ? "space" : key === "Backspace" ? "erase" : "key", key);
}
export function playClaim(): void { playInteraction("catch"); }
export function playChime(): void { playInteraction("word"); }
export function playBrassTrill(): void { playInteraction("trill"); }
