import { audioMuted, getAudioContext, getMasterGain } from "./context";
import { renderInteraction, type Interaction } from "./interactionSamples";

const clips = new Map<Interaction, AudioBuffer>();
const active = new Set<AudioBufferSourceNode>();
let wordAt = -Infinity;
let strike = 0;
const rates = [1, .958, 1.033, .987, 1.054, .974, 1.014];

/** A spell can release multiple enemies in the same frame. They share a
 * single musical response. Individual keys and physical contacts stay live. */
export function playInteraction(kind: Interaction): void {
  if (document.hidden || audioMuted()) return;
  const audio = getAudioContext();
  if (audio.state !== "running") return;
  const now = audio.currentTime;
  if (kind === "word" && now - wordAt < .055) return;
  if (kind === "word") wordAt = now;
  let clip = clips.get(kind);
  if (!clip) {
    const data = renderInteraction(kind, audio.sampleRate);
    clip = audio.createBuffer(1, data.length, audio.sampleRate);
    clip.getChannelData(0).set(data);
    clips.set(kind, clip);
  }
  const source = audio.createBufferSource();
  source.buffer = clip;
  if (kind === "key" || kind === "step" || kind === "shelf" || kind === "page") {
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
  playInteraction(key === " " ? "space" : key === "Backspace" ? "erase" : "key");
}
export function playClaim(): void { playInteraction("catch"); }
export function playChime(): void { playInteraction("word"); }
export function playBrassTrill(): void { playInteraction("trill"); }
