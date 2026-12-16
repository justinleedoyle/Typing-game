// Soft pitched chime for "word claimed/completed" events. Two stacked sine
// tones a fifth apart, with a quick attack and an exponential decay. Quiet
// enough to layer on top of the typewriter clacks without crowding them.

import { getAudioContext, getMasterGain } from "./context";

export function playChime(): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const duration = 0.45;

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  gain.connect(getMasterGain());

  for (const freq of [880, 1318.5]) {
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + duration);
  }
}

/** The winding key releases three little pitched whistles as the bird lands.
 * A very short scoop into each pitch keeps this distinct from the word chime. */
export function playBrassTrill(): void {
  const audio = getAudioContext();
  if (audio.state !== "running") return;
  const now = audio.currentTime;
  const master = getMasterGain();
  for (const [i, hz] of [880, 1174.66, 1479.98].entries()) {
    const start = now + i * 0.117;
    const end = start + (i === 2 ? 0.31 : 0.16);
    const whistle = audio.createOscillator();
    const gain = audio.createGain();
    whistle.type = "sine";
    whistle.frequency.setValueAtTime(hz * 0.93, start);
    whistle.frequency.exponentialRampToValueAtTime(hz, start + 0.036);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.083, start + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    whistle.connect(gain);
    gain.connect(master);
    whistle.start(start);
    whistle.stop(end);
  }
}
