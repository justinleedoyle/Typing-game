// Deep resonant cathedral bell toll with authentic inharmonic partials
// (hum 0.5x, prime 1.0x, minor third 1.2x, fifth 1.5x, nominal 2.0x,
// upper strike partial 2.75x) routed through `sfxBus`.

import { getAudioContext, getSfxBus } from "./context";

const PARTIALS: ReadonlyArray<{ ratio: number; amp: number; decaySec: number }> = [
  { ratio: 0.5, amp: 0.55, decaySec: 2.3 },
  { ratio: 1.0, amp: 1.0, decaySec: 1.8 },
  { ratio: 1.2, amp: 0.42, decaySec: 1.4 },
  { ratio: 1.5, amp: 0.28, decaySec: 1.1 },
  { ratio: 2.0, amp: 0.32, decaySec: 0.9 },
  { ratio: 2.75, amp: 0.18, decaySec: 0.55 },
];

export function playBellToll(): void {
  const audio = getAudioContext();
  const now = audio.currentTime;
  const baseHz = 110; // A2 cathedral nominal prime

  const master = audio.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.18, now + 0.018);
  master.gain.exponentialRampToValueAtTime(0.0008, now + 2.4);
  master.connect(getSfxBus());

  for (const p of PARTIALS) {
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.value = baseHz * p.ratio;
    const g = audio.createGain();
    g.gain.setValueAtTime(p.amp, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + p.decaySec);
    osc.connect(g).connect(master);
    osc.start(now);
    osc.stop(now + p.decaySec + 0.05);
  }
}
