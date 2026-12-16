import type Phaser from "phaser";
import { EventEmitter } from "node:events";
import { assert, assertClose, assertEqual, suite } from "./_assert";
import { Ink } from "./_paintInk";
import { gildCover } from "../src/game/skyLibrary";
import { illuminateMargin, waxStamp } from "../src/game/skyManuscript";
import { inscribeRiddle, scholarReading, pageFlight } from "../src/game/skyScholar";
import { SkyTerrace, terraceLights, memoryWick, pathContact, stoneLight, wick } from "../src/game/skyTerrace";
import { threadShape } from "../src/game/skyTether";
import { PRESENTATION_CHANGED } from "../src/game/presentation";

class Paint extends Ink {
  fillTriangle(...a: number[]) {
    return this.draw("triangle", a);
  }
  beginPath() {
    return this.draw("start", []);
  }
  moveTo(...a: number[]) {
    return this.draw("move", a);
  }
  lineTo(...a: number[]) {
    return this.draw("to", a);
  }
  closePath() {
    return this.draw("end", []);
  }
  fillPath() {
    return this.draw("paint", []);
  }
  add() {
    return this;
  }
  get graphic() {
    return this as unknown as Phaser.GameObjects.Graphics;
  }
  get body() {
    return this as unknown as Phaser.GameObjects.Container;
  }
}

function room() {
  const ink: Paint[] = [];
  const bed = new Paint(),
    events = new EventEmitter();
  const preferences = { reducedMotion: true, reducedFlashes: false };
  const scene = {
    textures: { exists: () => false, createCanvas: () => null },
    data: { get: () => ({ get: () => preferences }) },
    scale: { width: 1920, height: 1080 },
    events,
    add: {
      graphics() {
        const g = new Paint();
        ink.push(g);
        return g;
      },
      container: () => bed,
      image: () => ({ height: 623, width: 640 }),
    },
  } as unknown as Phaser.Scene;
  return { scene, preferences, events, bed, ink, layer: (name: string) => ink.find((g) => g.name === name)! };
}

await suite(
  "Sky path: Wren reaches the eye on the third letter and the light follows the direction of crossing",
  () => {
    const end = [930, 792] as const;
    assert(!pathContact("lantern", 2 / 7, ...end).reach, "the sleeve stays down until Wren is in reach");
    assertEqual(
      pathContact("lantern", 3 / 7, ...end),
      { x: 930, y: 792, angle: 0, reach: true },
      "the last four letters can move the hanging lamp",
    );
    for (const beat of ["balance", "stepping"] as const) {
      const fromRight = beat === "balance";
      const r = room();
      const light = stoneLight(
        r.scene,
        r.bed.body,
        { x: 10, y: 20, displayOriginX: 6, displayOriginY: 4, scaleX: 0.5, scaleY: 0.5 } as Phaser.GameObjects.Image,
        fromRight,
      );
      const g = r.layer("sunlit-stone");
      assertEqual(g.at, [7, 18], "the overlay uses the painted image origin");
      light(0.2);
      const line = g.commands.find(([mark]) => mark === "line")!;
      assertEqual(line[1], fromRight ? 1501 : 57, "the first foot lights the near stone");
      const first = g.marks();
      light(1);
      assertEqual(g.commands.filter(([m]) => m === "line").length, 30, "five painted mineral seams light");
      light(0.2);
      assertEqual(g.marks(), first, "undo unlights the far stone");
      light(0);
      assertEqual(g.commands, [], "release clears the crossing");
      const finish = pathContact(beat, 1, ...end);
      assertEqual([finish.x, finish.y], end, "the last key brings the boots to the safe edge");
      assertClose(finish.angle, 0, 0.001, "Wren comes to rest upright");
    }
  },
);

await suite("Sky terrace: each character finds a painted lantern, even on an erased line or a quiet return", () => {
  const text = "i came to help.";
  assertEqual(terraceLights.length, text.length, "spaces and the stop own a lamp too");
  const r = room(),
    backdrop = { y: 0 };
  const terrace = new SkyTerrace(r.scene, backdrop as Phaser.GameObjects.Image);
  const lights = terraceLights.map((_, i) => r.layer("terrace-wick-" + i));
  for (const n of [...Array.from({ length: 16 }, (_, i) => i), 8, 0]) {
    terrace.lamps(n / text.length);
    assertEqual(
      lights.filter((g) => g.alpha > 0.01).length,
      n,
      "the physical lamps follow the cursor in both directions",
    );
    if (n) assertClose(wick(n / text.length, n - 1).tip, 1, 0.001, "the newest lamp is brightest");
  }
  terrace.returnLight(true, 0.7);
  terrace.returnLight(false, 0.2);
  assertEqual([lights[9].alpha, lights[2].alpha], [0.7, 0.2], "the two spirits return to separate sources");
  terrace.rest(true);
  terrace.memory(2, 4, 0.5);
  assertEqual(
    lights.indexOf(lights.reduce((a, b) => (a.alpha > b.alpha ? a : b))),
    memoryWick(2, 4),
    "the current memory is the brightest",
  );
  terrace.name(45, 16, 48, true);
  assertEqual(backdrop.y, 0, "reduced motion holds the valley still");
  assert(r.layer("sky-sunrise").alpha > 0, "the second sentence is still visible as light");
  r.preferences.reducedFlashes = true;
  r.events.emit(PRESENTATION_CHANGED);
  assert(
    lights.every((g) => g.alpha <= 0.62),
    "a live setting change reins in all reflections",
  );
  terrace.summit(false, false, false);
  assertEqual(r.layer("beacon-reflection").alpha, 0, "a stolen flame cannot light the bowled stand on reload");
  const cold = lights[0].alpha;
  terrace.summit(true, true, false);
  assert(
    lights[0].alpha > cold && r.layer("beacon-reflection").alpha > 0,
    "the two decisions have independent effects on the terrace",
  );
  r.bed.destroy();
  assertEqual(r.events.listenerCount(PRESENTATION_CHANGED), 0, "leaving the island releases the painting");
});

await suite("Sky manuscript: undo reconstructs the exact illuminated book, scroll margins, wax and riddle ink", () => {
  const g = new Paint();
  for (const draw of [
    (f: number) => gildCover(g.graphic, f),
    (f: number) => illuminateMargin(g.graphic, 700, 44, f),
    (f: number) => waxStamp(g.graphic, f, false),
    (f: number) => waxStamp(g.graphic, 1 - f, true),
    (f: number) => inscribeRiddle(g.graphic, 1, f),
    (f: number) => inscribeRiddle(g.graphic, 2, f),
  ]) {
    draw(0);
    const empty = g.marks();
    draw(0.4);
    const half = g.marks();
    draw(1);
    assert(empty !== half && half !== g.marks(), "each response progresses before the finishing letter");
    draw(0.4);
    assertEqual(g.marks(), half, "an erasure removes exactly the last marks");
    draw(0);
    assertEqual(g.marks(), empty, "a reset leaves no highlight from the old attempt");
  }
});

await suite(
  "Sky scholar: the second answer preserves the arch, colours two eyes, and the third releases the same painting",
  () => {
    const r = room();
    const read = scholarReading(r.scene, new Paint().body);
    const g = r.layer("scholar-ink");
    read(1, 1);
    const arch = g.marks();
    read(2, 0);
    assertEqual(g.marks(), arch, "the first answer persists on entering the second");
    read(2, 0.7);
    const eyes = () => g.commands.filter(([m, c]) => m === "fill" && c === 0x1c64bd).length;
    assertEqual(eyes(), 0, "no premature change to the eyes");
    read(2, 1);
    assertEqual(eyes(), 2, "only the painted eyes turn blue");
    const second = g.marks();
    read(3, 0.5);
    assertEqual(g.marks(), second, "the scrolls and eyes stay written");
    assertClose(r.bed.alpha, 0.56, 0.001, "the final answer gradually releases the scholar");
    read(3, 0);
    assertEqual(r.bed.alpha, 1, "erasing the last answer returns the same spirit");
    r.preferences.reducedFlashes = true;
    read(3, 1);
    assert(g.alpha < 1 && r.bed.alpha < 0.15, "quiet light keeps the last answer visible");
  },
);

await suite("Sky tether: both ends stay pinned while the cord pulls, releases and falls clear of the hood", () => {
  const a = { x: 816, y: 710 },
    b = { x: 1500, y: 615 };
  for (const quiet of [false, true]) {
    for (const action of ["invite", "thank", "reach", "pull", "break"] as const) {
      const frames = Array.from({ length: 51 }, (_, i) => threadShape(a, b, action, i / 50, quiet));
      assert(
        frames.every(
          (lines) =>
            lines[0][0].x === a.x &&
            lines[0][0].y === a.y &&
            lines.at(-1)!.at(-1)!.x === b.x &&
            lines.at(-1)!.at(-1)!.y === b.y,
        ),
        "the hand and stand retain their anchors",
      );
      assert(
        frames.flat(2).every((p) => p.x < 870 || p.x > 1050 || p.y < 573),
        "the moving thread stays above the hood",
      );
      assertEqual(frames.at(-1)!.length, action === "break" ? 2 : 1, "only a cut parts the cord");
    }
    const [left, right] = threadShape(a, b, "break", 1, quiet);
    assert(left.at(-1)!.x < right[0].x, "a gap reads in either motion mode");
    if (!quiet)
      assert(left.at(-1)!.y > a.y && right[0].y > b.y, "gravity pulls the two loose ends below their supports");
  }
});

await suite("Sky scholar: six independently moving scrolls own their ink and stay out of the answer", () => {
  const body = new Paint(),
    sheets = Array.from({ length: 6 }, () => new Paint());
  const read = (f: number) =>
    inscribeRiddle(
      body.graphic,
      2,
      f,
      sheets.map((s) => s.graphic),
    );
  for (const n of [0, 1, 2, 3, 4, 5, 6, 2, 0]) {
    read(n / 6);
    assertEqual(
      sheets.map((s) => s.commands.length > 0),
      sheets.map((_, i) => i < n),
      "writing and undo update the right sheet",
    );
    assert(
      !body.commands.some(([m, c]) => m === "style" && c === 0x802f17),
      "the rotating ink never stays on the body",
    );
  }
  for (let i = 0; i < 6; i++) {
    const f = (i + 0.5) / 6;
    const pose = pageFlight(i, 0, f, true);
    assertEqual(pageFlight(i, 3.14, 0, true), pose, "quiet reading leaves the illustration intact");
    assert(pageFlight(i, 0, f, false).scale > 1, "each word brings the current leaf forward");
    for (let k = 0; k < 48; k++) {
      const pose = pageFlight(i, (k * Math.PI) / 24, f, false);
      const lower = 391 + ((pose.y + 94 * pose.scale) * 248) / 623;
      assert(lower < 552 - 23, "the bottom page stays above the typed answer");
    }
  }
});
