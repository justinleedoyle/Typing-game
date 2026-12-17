// Small, original acoustic gestures for the typewriter, library and nearby
// objects. Render once at the device's sample rate. No network or sample pack.
const lengths = {
  key: .088, space: .12, erase: .104, catch: .112, word: .49, arch: .82,
  page: .32, open: .43, close: .33, shelf: .145, step: .22, trill: .55,
};
export type Interaction = keyof typeof lengths;

/** A damped resonance and a band of friction noise are enough to suggest the
 * material. Keep the transients rounded, even when several keys overlap. */
export function renderInteraction(kind: Interaction, rate: number): Float32Array {
  const samples = new Float32Array(Math.ceil(lengths[kind] * rate));
  const tau = Math.PI * 2;
  const tone = (at: number, hz: number, level: number, decay: number, attack = .0015, lift = 0) => {
    for (let i = Math.floor(at * rate), j = 0; i < samples.length && j < decay * rate * 8; i++, j++) {
      const t = j / rate;
      const cycles = hz * (t - lift * .014 * (1 - Math.exp(-t / .014)));
      samples[i] += level * Math.sin(tau * cycles) * Math.min(t / attack, 1) * Math.exp(-t / decay);
    }
  };
  let seed = 419;
  const brush = (at: number, low: number, high: number, level: number, decay: number, attack = .001) => {
    const wide = 1 - Math.exp(-tau * high / rate);
    const narrow = 1 - Math.exp(-tau * low / rate);
    let a = 0, b = 0;
    for (let i = Math.floor(at * rate), j = 0; i < samples.length && j < decay * rate * 8; i++, j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const v = seed / 2147483648 - 1;
      a += (v - a) * wide;
      b += (v - b) * narrow;
      const t = j / rate;
      samples[i] += level * (a - b) * Math.min(t / attack, 1) * Math.exp(-t / decay);
    }
  };
  switch (kind) {
    case "key":
    case "space":
    case "erase": {
      // A finger, the type bar striking the ribbon, then the pawl returning.
      // The wide space bar has no type slug. Erasing draws the carriage back.
      const space = kind === "space", erase = kind === "erase";
      const strike = space ? .021 : .013;
      tone(0, space ? 159 : 256, .055, .009);
      brush(0, 240, 1770, .19, .006);
      brush(strike, 620, space ? 1750 : 4400, .24, .007);
      tone(strike, space ? 311 : erase ? 617 : 778, .041, .007);
      tone(strike, space ? 694 : 1586, .023, .014);
      if (!space) tone(strike, 2907, .011, .01);
      const release = erase ? .057 : space ? .062 : .043;
      brush(release, 420, 3210, .16, .006);
      tone(release, erase ? 399 : 481, .035, .009);
      if (erase) brush(.031, 900, 4200, .11, .012);
      break;
    }
    case "catch":
      // A small brass catch, deliberately quieter than the key beneath it.
      tone(.018, 1174.66, .028, .023);
      tone(.021, 1763, .011, .015);
      break;
    case "word":
      // D and A from the opening theme, struck a little apart like a music box.
      tone(0, 587.33, .083, .082, .005);
      tone(0, 1181, .018, .042);
      tone(.035, 880, .049, .071, .007);
      tone(.037, 1764, .009, .03);
      break;
    case "arch":
      brush(0, 130, 2600, .17, .161, .162);
      tone(0, 293.66, .108, .23, .105);
      tone(.094, 440, .07, .173, .066);
      tone(.195, 587.33, .048, .158, .05);
      tone(.29, 880, .026, .138, .052);
      break;
    case "page":
    case "open":
    case "close": {
      // Paper lifts at the corner, flexes, then skims the facing page.
      const close = kind === "close", open = kind === "open";
      const start = open ? .061 : 0;
      brush(start, 1000, 5500, .085, .034, .01);
      brush(start + .03, 430, 3500, .15, .064, .063);
      brush(start + .096, 1750, 6100, .073, .045, .022);
      brush(start + .16, 300, 2500, .11, .023);
      brush(start + .194, 960, 4300, .056, .029, .008);
      tone(start + .16, 226, .032, .018);
      if (open || close) {
        const at = close ? .165 : 0;
        tone(at, close ? 127 : 161, .12, .029, .003);
        tone(at + .002, 283, .061, .017);
        brush(at, 225, 1630, .3, .019);
        brush(at + .028, 340, 2100, .12, .014);
      }
      break;
    }
    case "shelf":
    case "step": {
      const metal = kind === "step";
      tone(0, metal ? 118 : 191, .083, .02);
      tone(.004, metal ? 374 : 455, .053, .016);
      brush(0, 150, 1590, .26, .016, .003);
      brush(.034, 400, 3100, .093, .011);
      if (metal) tone(.008, 867, .028, .046);
      break;
    }
    case "trill":
      // The same three scooped notes when the bird lands and later helps.
      for (const [i, hz] of [880, 1174.66, 1479.98].entries()) {
        tone(i * .117, hz, .088, i === 2 ? .053 : .031, .014, .082);
      }
  }
  // Never cut off a residual vibration at a nonzero sample.
  const tail = Math.floor(rate * .012);
  for (let i = 0; i < tail; i++) samples[samples.length - 1 - i] *= i / tail;
  return samples;
}
