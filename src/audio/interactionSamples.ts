// Small, original acoustic gestures for the typewriter, library and nearby
// objects. Render once at the device's sample rate. No network or sample pack.
const lengths = {
  key: .116, space: .12, erase: .104, catch: .112, word: .49, arch: .82,
  page: .32, open: .43, close: .33, shelf: .145, step: .22, trill: .55,
  swivel: .39, salute: .55, crossbar: .81,
};
export type Interaction = keyof typeof lengths;

/** A damped resonance and a band of friction noise are enough to suggest the
 * material. Keep the transients rounded, even when several keys overlap. */
export function renderInteraction(kind: Interaction, rate: number, keyVariant = 3): Float32Array {
  const samples = new Float32Array(Math.ceil(lengths[kind] * rate));
  const tau = Math.PI * 2;
  const tone = (at: number, hz: number, level: number, decay: number, attack = .0015, lift = 0) => {
    for (let i = Math.floor(at * rate), j = 0; i < samples.length && j < decay * rate * 8; i++, j++) {
      const t = j / rate;
      const cycles = hz * (t - lift * .014 * (1 - Math.exp(-t / .014)));
      samples[i] += level * Math.sin(tau * cycles) * Math.min(t / attack, 1) * Math.exp(-t / decay);
    }
  };
  let seed = 419 + (kind === "key" ? keyVariant * 3571 : 0);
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
      // Three banks of levers, with three touches per bank. The back row
      // takes longer to reach the ribbon. A firmer touch seats sooner and
      // opens up the upper partials. The shared case keeps its own pitch.
      const row = kind === "key" ? Math.floor(keyVariant / 3) - 1 : 0;
      const touch = kind === "key" ? [0, -1, 1][keyVariant % 3] : 0;
      const strike = space ? .021 : .013 + row * .002 - touch * .001;
      tone(0, space ? 159 : 256 - row * 18, .055, .009);
      brush(0, 240, 1770 + touch * 200, .17, .006);
      brush(strike, 520, space ? 1750 : 3720 + touch * 440, .20, .007);
      tone(strike, space ? 311 : erase ? 617 : 778 - row * 39, .036 + touch * .004, .007);
      tone(strike, space ? 694 : 1586, .018, .014);
      if (!space) tone(strike, 2907 + row * 123, .009 + touch * .002, .01);
      const release = erase ? .057 : space ? .062 : .043 + row * .003 + touch * .003;
      brush(release, 420, 2820, .134, .006);
      tone(release, erase ? 399 : 481, .03, .009);
      if (kind === "key") {
        tone(strike + .002, 192, .029, .022, .003);
        tone(strike + .004, 389 + row * 6, .016, .018, .002);
        tone(release + .001, 1096 + touch * 53, .008, .014, .001, .042);
      }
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
    case "swivel":
      // The small keeper winds its neck through three teeth and settles.
      brush(0, 180, 1840, .115, .084, .035);
      for (const [i, at] of [.015, .079, .164].entries()) {
        brush(at, 460, 3300, .146, .011);
        tone(at, 416 - 42 * i, .05, .022);
        tone(at + .002, 1338 - 41 * i, .021, .017);
      }
      tone(.177, 197, .068, .039);
      break;
    case "salute":
      // The same bearing clicks, then a larger brass catch locks upright.
      brush(0, 460, 3300, .16, .011);
      tone(.002, 416, .044, .022);
      brush(.085, 250, 2610, .24, .028);
      tone(.086, 147, .103, .043);
      tone(.088, 441, .066, .061);
      tone(.09, 1168, .033, .093);
      tone(.09, 1754, .015, .061);
      break;
    case "crossbar":
      // Strained iron answers a successful order. Keep the damage signal
      // for damage, and leave the timed bell's pitch and rhythm alone.
      brush(0, 70, 660, .25, .105, .032);
      tone(0, 105, .11, .12, .017, .55);
      tone(.044, 227, .045, .102, .048, .5);
      brush(.22, 120, 1630, .24, .038);
      tone(.221, 121, .122, .062);
      tone(.225, 362, .043, .117);
      tone(.226, 916, .016, .127);
      break;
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
