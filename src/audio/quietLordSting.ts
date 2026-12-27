// Audio companions to the Quiet Lord's scratched-text visuals. Per §5.5.10
// the Lord's interruptions are meant to land as dread, not surprise — so the
// audio is sub-bass body + a high whisper texture, rather than a chime or
// sting. Two flavors, both fire-and-forget:
//
//   playQuietLordIntrusionSting — long (2.4s), slow attack, layered under the
//     mid-realm intrusion's screen dim. Peaks around the quill stroke draw.
//
//   playQuietLordFragmentSting — shorter (1.4s), sharper attack, paired with
//     the boss-defeat fragment flash. Higher fundamental so it reads as a
//     reveal, not a beat.
//
// Both share a deliberate sonic motif — a low fundamental + a detuned partner
// for slow beating + a bandpass-filtered noise whisper layered on top — so a
// player who hears them across the game recognizes the Lord even with no
// onscreen text. Tuning notes are inline at each parameter.

import { getAudioContext, getSfxBus } from "./context";

/** White-noise buffer used for the whisper layer. Generated fresh per call so
 *  successive intrusions don't reuse a buffer that's still being read by a
 *  source node — Web Audio buffer sources are one-shot. */
function createNoiseBuffer(
  audio: AudioContext,
  durationSec: number,
): AudioBuffer {
  const length = Math.floor(audio.sampleRate * durationSec);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/** Mid-realm intrusion sting. Designed to swell under the screen dim and peak
 *  with the quill stroke draw (~280–660ms after call). Long exponential tail
 *  carries past the visual fade-out so the "memory" of his voice lingers. */
export function playQuietLordIntrusionSting(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const duration = 2.4;

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.16, now + 0.4);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  gain.connect(bus);

  for (const freq of [55, 56.5]) {
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + duration);
  }

  const octave = audio.createOscillator();
  octave.type = "sine";
  octave.frequency.value = 110;
  const octaveGain = audio.createGain();
  octaveGain.gain.value = 0.35;
  octave.connect(octaveGain);
  octaveGain.connect(gain);
  octave.start(now);
  octave.stop(now + duration);

  const noise = audio.createBufferSource();
  noise.buffer = createNoiseBuffer(audio, duration);
  const bandpass = audio.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.value = 800;
  bandpass.Q.value = 2;
  const noiseGain = audio.createGain();
  noiseGain.gain.setValueAtTime(0, now);
  noiseGain.gain.linearRampToValueAtTime(0.18, now + 0.6);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  noise.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(bus);
  noise.start(now);
  noise.stop(now + duration);
}

/** Boss-defeat fragment sting. */
export function playQuietLordFragmentSting(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;
  const duration = 1.4;

  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.18, now + 0.12);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  gain.connect(bus);

  for (const freq of [73, 73.6]) {
    const osc = audio.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + duration);
  }

  const octave = audio.createOscillator();
  octave.type = "sine";
  octave.frequency.value = 146;
  const octaveGain = audio.createGain();
  octaveGain.gain.value = 0.3;
  octave.connect(octaveGain);
  octaveGain.connect(gain);
  octave.start(now);
  octave.stop(now + duration);

  const noise = audio.createBufferSource();
  noise.buffer = createNoiseBuffer(audio, duration);
  const bandpass = audio.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.value = 1100;
  bandpass.Q.value = 2.5;
  const noiseGain = audio.createGain();
  noiseGain.gain.setValueAtTime(0, now);
  noiseGain.gain.linearRampToValueAtTime(0.14, now + 0.2);
  noiseGain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  noise.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(bus);
  noise.start(now);
  noise.stop(now + duration);
}

/** The period click-in (§5.5.10): low thump, metallic key snap, and a
 *  breathy descending whisper formant ("hush / lock shut"). */
export function playPeriodSnapSting(): void {
  const audio = getAudioContext();
  const bus = getSfxBus();
  const now = audio.currentTime;

  // Low thump — weight of the period landing.
  const thumpGain = audio.createGain();
  thumpGain.gain.setValueAtTime(0.0001, now);
  thumpGain.gain.linearRampToValueAtTime(0.28, now + 0.005);
  thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
  thumpGain.connect(bus);
  const osc = audio.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(148, now);
  osc.frequency.exponentialRampToValueAtTime(68, now + 0.11);
  osc.connect(thumpGain);
  osc.start(now);
  osc.stop(now + 0.4);

  // Sharp metallic snap transient (highpass burst + tight ringing ping).
  const click = audio.createBufferSource();
  click.buffer = createNoiseBuffer(audio, 0.06);
  const highpass = audio.createBiquadFilter();
  highpass.type = "highpass";
  highpass.frequency.value = 2400;
  const clickGain = audio.createGain();
  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.linearRampToValueAtTime(0.2, now + 0.002);
  clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
  click.connect(highpass);
  highpass.connect(clickGain);
  clickGain.connect(bus);
  click.start(now);
  click.stop(now + 0.06);

  const ring = audio.createOscillator();
  ring.type = "triangle";
  ring.frequency.setValueAtTime(1980, now);
  ring.frequency.exponentialRampToValueAtTime(1420, now + 0.08);
  const ringGain = audio.createGain();
  ringGain.gain.setValueAtTime(0.0001, now);
  ringGain.gain.linearRampToValueAtTime(0.08, now + 0.003);
  ringGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
  ring.connect(ringGain).connect(bus);
  ring.start(now);
  ring.stop(now + 0.1);

  // Breathy formant whisper tail that sweeps downward like an exhaled period.
  const breath = audio.createBufferSource();
  breath.buffer = createNoiseBuffer(audio, 0.52);
  const f1 = audio.createBiquadFilter();
  f1.type = "bandpass";
  f1.frequency.setValueAtTime(1350, now + 0.01);
  f1.frequency.exponentialRampToValueAtTime(540, now + 0.48);
  f1.Q.value = 3.8;
  const bGain = audio.createGain();
  bGain.gain.setValueAtTime(0.0001, now);
  bGain.gain.linearRampToValueAtTime(0.11, now + 0.06);
  bGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.5);
  breath.connect(f1).connect(bGain).connect(bus);
  breath.start(now);
  breath.stop(now + 0.52);
}
