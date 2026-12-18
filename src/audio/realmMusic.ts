// Short replies to the existing 96-second scores. Add them to the decoded
// music once, so the original score still owns the loop, pause, gain and
// story silences. Nothing is scheduled against the player's typing.
type Realm = "winter" | "bell" | "forge" | "sky" | "wood";
type Score = readonly [realm: Realm, clear: boolean];
type Note = readonly [seconds: number, midi: number, strength: number];

// Content identifiers for the current *recordings*, independent of Vite's
// filenames and base URL. Replacing even a same-length MP3 drops its part.
const scores: Record<number, Score> = {
  0x09a9f48c: ["winter", false],
  0xa8cd4855: ["bell", false],  0xdad9a11b: ["bell", true],
  0x0cd5a5ab: ["forge", false], 0x68e0b399: ["forge", true],
  0x321f8412: ["sky", false],   0x8b250055: ["sky", true],
  0xe3853519: ["wood", false],  0x50fbfae2: ["wood", true],
};

export function realmScore(bytes: ArrayBuffer): Score | undefined {
  if (bytes.byteLength !== 1537388) return;
  const data = new Uint8Array(bytes);
  let hash = 2166136261;
  for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data[i], 16777619);
  return scores[hash >>> 0];
}

// Each reply fits a different gap in the backing part. The last return
// changes the ending, with a major third in the warmer, cleared realms.
function phrases(realm: Realm, clear: boolean): Note[] {
  const f = clear ? 66 : 65, g = clear ? 66 : 67;
  switch (realm) {
    case "winter": // A high turn falls down to the snow, then echoes uphill.
      return [
        [1.94,77,.073],[2.59,76,.063],[3.15,74,.08],[3.86,69,.047],[4.72,70,.053],[5.53,65,.04],
        [17.29,77,.067],[18.12,76,.057],[18.74,74,.077],[20.54,67,.052],
        [33.94,77,.071],[34.59,76,.058],[35.15,74,.08],[35.86,69,.05],[36.72,70,.053],
        [52.4,65,.051],[53.18,67,.054],[54.67,69,.06],[55.23,74,.056],
        [65.94,77,.068],[66.59,76,.055],[67.15,74,.078],[68.72,70,.054],[69.53,65,.045],
        [88.83,69,.05],[89.57,74,.065],[90.55,77,.056],[91.4,76,.045],[92.8,74,.049],
      ];
    case "bell": // Long descending pairs. No pulse or extra timing bell.
      return [
        [2.95,69,.077],[4.63,f,.065],[5.7,64,.052],[7.16,62,.077],[9.63,clear ? 59 : 58,.053],
        [20.87,69,.064],[22.2,g,.053],[24.53,64,.066],[26.72,57,.05],
        [35.41,69,.072],[37.2,f,.062],[38.27,64,.049],[39.52,62,.068],
        [51.6,g,.058],[53.36,69,.056],[54.44,74,.065],[57.39,76,.041],
        [66.95,69,.077],[68.63,f,.065],[69.7,64,.052],[71.16,62,.076],
        [84.27,69,.055],[85.53,64,.05],[87.26,62,.063],[90.77,57,.047],
      ];
    case "forge": // Paired hammer notes and a longer open fifth.
      return [
        [1.73,57,.067],[2.12,62,.056],[3.21,f,.078],[3.62,64,.06],[5.24,57,.073],
        [11.37,clear ? 59 : 58,.055],[11.76,62,.062],[13.05,clear ? 67 : 65,.064],
        [18.36,g-12,.059],[18.75,62,.061],[19.84,g,.066],[20.25,69,.057],[22.38,62,.055],
        [33.73,57,.067],[34.12,62,.056],[35.21,f,.078],[35.62,64,.06],[37.24,57,.073],
        [50.4,g,.057],[50.79,62,.065],[52.46,g-12,.07],[55.28,57,.044],
        [65.73,57,.067],[66.12,62,.056],[67.21,f,.078],[67.62,64,.06],[69.24,69,.06],
        [82.68,g,.06],[83.07,62,.066],[84.95,59,.057],[85.34,62,.054],[87.18,57,.05],
      ];
    case "sky": // The three rising steps leave room for the existing high D.
      return [
        [1.62,57,.052],[2.05,64,.056],[2.56,69,.068],[4.78,76,.062],[5.47,81,.05],[7.44,74,.052],
        [13.63,62,.055],[14.06,67,.058],[14.57,71,.065],[16.85,79,.057],[18.45,clear ? 71 : 74,.044],
        [37.62,57,.056],[38.05,64,.057],[38.56,69,.066],[40.78,76,.064],[41.47,81,.051],
        [49.63,62,.05],[50.06,66,.056],[50.57,69,.064],[52.88,81,.05],[55.3,76,.057],
        [73.62,57,.05],[74.05,64,.056],[74.56,69,.065],[76.78,74,.057],[77.47,81,.046],
        [85.62,64,.051],[86.05,69,.058],[86.56,74,.062],[89.29,76,.053],[91.9,74,.045],
      ];
    case "wood": // Low bowed strings. The story's stolen flute stays silent.
      return [
        [1.42,f-12,.06],[3.15,57,.054],[4.42,52,.043],[5.78,50,.066],[9.61,45,.04],
        [14.26,clear ? 55 : 53,.057],[15.44,50,.045],[17.19,clear ? 47 : 46,.058],
        [26.4,g-12,.051],[28.62,59,.045],[30.03,57,.052],[32.12,50,.057],
        [49.42,f-12,.056],[51.15,57,.055],[52.42,52,.043],[53.78,50,.068],[57.61,45,.04],
        [73.4,50,.058],[75.19,g-12,.048],[76.5,59,.055],[79.44,57,.041],
        [85.42,57,.052],[87.15,64,.047],[88.42,57,.045],[90.18,50,.061],
      ];
  }
}

// Body modes are [frequency multiple, strength, decay in seconds]. A close
// second string on the bowed instrument beats slowly against the first.
const instruments = {
  winter: { rise: .014, length: 2.6, echo: .22, modes: [[1,1,.6],[2.006,.21,.39],[4.03,.12,.22],[5.43,.07,.12]] },
  bell:   { rise: .09,  length: 4.2, echo: .44, modes: [[1,1,.97],[2,.23,.68],[3,.09,.38]] },
  forge:  { rise: .006, length: 1.7, echo: .13, modes: [[1,1,.41],[2.009,.35,.27],[3.05,.21,.19],[5.42,.16,.1]] },
  sky:    { rise: .028, length: 3.1, echo: .32, modes: [[1,1,.71],[2,.26,.44],[3.002,.17,.35],[4,.07,.18]] },
  wood:   { rise: .21,  length: 4.6, echo: .41, modes: [[1,.78,1.2],[1.006,.37,1.2],[2,.49,1.1],[3,.32,.8],[5,.21,.66],[6,.17,.55],[7,.074,.33]] },
};

function note(realm: Realm, midi: number, rate: number): Float32Array {
  const { modes, length, rise } = instruments[realm];
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const samples = new Float32Array(Math.ceil(length * rate));
  for (const [multiple, strength, decay] of modes) {
    // Damped oscillator recurrence. Calculate trigonometry once per mode.
    const angle = 2 * Math.PI * multiple * hz / rate;
    const r = Math.exp(-1 / (rate * decay)), a = 2 * r * Math.cos(angle), b = r * r;
    let prev = -strength * Math.sin(angle) / r, value = 0;
    for (let i = 0; i < samples.length; i++) {
      samples[i] += value;
      const next = a * value - b * prev;
      prev = value; value = next;
    }
  }
  const step = Math.exp(-1 / (rate * rise)), fade = .15 * rate;
  let attack = 1;
  for (let i = 0; i < samples.length; i++, attack *= step) {
    samples[i] *= (1 - attack) * Math.min(1, (samples.length - 1 - i) / fade);
  }
  return samples;
}

/** Write into the existing buffer before first playback. Every phrase rests
 * either side of the loop seam. No gain, source or extra music file needed. */
export async function addRealmPart([realm, clear]: Score, buffer: AudioBuffer): Promise<void> {
  if (buffer.numberOfChannels !== 2 || Math.abs(buffer.duration - 96) > .1) return;
  const rate = buffer.sampleRate, left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  const echo = Math.round(instruments[realm].echo * rate);
  const bank = new Map<number, Float32Array>();
  let slice = performance.now();
  for (const [time, pitch, strength] of phrases(realm, clear)) {
    // Leave room for touches and animation during first decode. The loader
    // only publishes the finished buffer. No timer survives into playback.
    if (performance.now() - slice > 4) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      slice = performance.now();
    }
    let sound = bank.get(pitch);
    if (!sound) { sound = note(realm, pitch, rate); bank.set(pitch, sound); }
    const start = Math.round(time * rate);
    const pan = Math.min(.28, Math.max(-.28, (pitch - 63) * .017));
    const l = strength * Math.sqrt((1 - pan) / 2), r = strength * Math.sqrt((1 + pan) / 2);
    for (let i = 0, j = start; i < sound.length; i++, j++) {
      const sample = sound[i];
      left[j] += sample * l;
      right[j] += sample * r;
      left[j + echo] += sample * r * .18;
      right[j + echo] += sample * l * .18;
    }
  }
}
