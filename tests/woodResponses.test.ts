import type Phaser from "phaser";
import { EventEmitter } from "node:events";
import { assert, assertEqual, suite } from "./_assert";
import { Ink } from "./_paintInk";
import { WoodClearing, woodPrompts, woodStepPoint, memoryWisp, wisps } from "../src/game/woodClearing";
import { WoodKing, rememberedMarks } from "../src/game/woodKing";
import { WoodCat, throneCat } from "../src/game/woodCat";
import { paintWoodWard, wardProgress } from "../src/game/woodWard";
import { woodWardWord } from "../src/game/wordBank";
import { PRESENTATION_CHANGED } from "../src/game/presentation";

await suite("Wood path: the active lettering rests against painted landmarks clear of Wren", () => {
  const artwork = [[210, 300], [202, 182], [1024, 307]]; // Root, chimes and lantern at 1088 × 612.
  for (const [i, { x, y }] of woodPrompts.entries()) {
    const [u, v] = artwork[i];
    assert(Math.hypot(x * 1088 / 1920 - u, y * 612 / 1080 - v) < 36, "the inscription meets its landmark");
    for (let part = 0; part <= 10; part++) {
      const feet = woodStepPoint(i, part / 10);
      assert(Math.abs(x - feet.x) > 130 || Math.abs(y - feet.y) > 285, "the full stride clears the letters");
    }
  }
});

// Record the real drawing instructions with physical motion switched off.
// The same state has to paint the same scene after a correction or resume.
class Paint extends Ink {
  scene = true;
  displayHeight = 104;
  x = 0;
  y = 0;
  scaleX = 1;
  scaleY = 1;
  displayOriginX = 0;
  displayOriginY = 0;
  depth = 0;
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
  setOrigin() {
    return this;
  }
  setAngle(a: number) {
    this.rotation = a;
    return this;
  }
  setDisplaySize() {
    return this;
  }
  setTexture() {
    return this;
  }
  setData() {
    return this;
  }
  add() {
    return this;
  }
  addAt() {
    return this;
  }
  getAt() {
    return new Paint();
  }
  get body() {
    return this as unknown as Phaser.GameObjects.Container;
  }
  get image() {
    return this as unknown as Phaser.GameObjects.Image;
  }
}

function forest() {
  const bed = new Paint(),
    events = new EventEmitter(),
    layers: Paint[] = [];
  const prefs = { reducedMotion: true, reducedFlashes: false };
  const create = () => {
    const g = new Paint();
    layers.push(g);
    return g;
  };
  const scene = {
    data: { get: () => ({ get: () => prefs }) },
    textures: { exists: () => true },
    events,
    scale: { width: 1920, height: 1080 },
    add: { container: () => bed, graphics: create, image: create },
    tweens: {
      killTweensOf() {},
      add(o: any) {
        o.targets.t = o.t;
        o.onUpdate();
        o.onComplete();
        return { stop() {} };
      },
    },
  } as unknown as Phaser.Scene;
  const layer = (name: string) => layers.find((g) => g.name === name)!;
  const clearing = new WoodClearing(scene);
  const render = () => layers.map((g) => [g.name, g.at, g.alpha, g.rotation, g.marks()]);
  return { scene, bed, events, prefs, clearing, layer, render };
}

await suite("Wood crossing: the root, falling leaves and waiting lanterns all follow the same editable word", () => {
  const f = forest(),
    wren = new Paint();
  const step = (i: number, t: number) => f.clearing.place(i, t, wren.body, true);
  step(0, 0);
  const before = f.render();
  step(0, 0.5);
  assert(
    wren.at[1] < woodStepPoint(0, 0).y - 100 && f.layer("wood-path").commands.length > 0,
    "Wren steps over the painted root and it lights underneath",
  );
  step(0, 0);
  assertEqual(f.render(), before, "erasing the first step removes the root trace");
  for (let i = 0; i < 2; i++)
    assertEqual(woodStepPoint(i, 1), woodStepPoint(i + 1, 0), "the next word begins on the same ground");
  step(1, 0.4);
  const quiet = f.render();
  step(1, 1);
  assert(f.layer("settling-leaf").at[1] > 600, "leaves reach the forest floor");
  step(1, 0.4);
  assertEqual(f.render(), quiet, "backspace restores leaves and light");
  step(2, 0.8);
  const waiting = f.render();
  assertEqual(woodStepPoint(2, 0.8), woodStepPoint(2, 1), "Wren waits for the question mark");
  const east = f.layer("east-lantern").alpha;
  step(2, 1);
  assert(
    f.layer("wood-watch").alpha === 1 && f.layer("east-lantern").alpha > east,
    "the punctuation makes a difference even standing still",
  );
  step(2, 0.8);
  assertEqual(f.render(), waiting, "watchers can hide again");
  f.prefs.reducedFlashes = true;
  f.events.emit(PRESENTATION_CHANGED);
  assert(f.bed.alpha < 1, "the painted light follows accessibility changes");
  f.bed.destroy();
  assertEqual(
    [f.events.listenerCount("postupdate"), f.events.listenerCount(PRESENTATION_CHANGED)],
    [0, 0],
    "a restart releases the clearing",
  );
});

await suite("Wood wards: a spirit carries the correct mark only once typed, even across a retry", () => {
  const f = forest(),
    symbols = new Set<string>();
  for (const dir of ["north", "south", "east", "west"] as const) {
    const sprite = new Paint(),
      word = woodWardWord("howl", dir);
    const paint = paintWoodWard(f.scene, new Paint().body, sprite.image, word, dir);
    const g = f.layer("ward-" + dir),
      idle = g.marks();
    paint(2);
    const held = g.marks();
    const mark = () => g.commands.some((c) => c[0] === "dot" && c[1] === 0 && c[2] === 4 && c[3] === 2.7);
    assert(!mark(), "the mark is still missing at the dot");
    paint(3);
    symbols.add(g.marks());
    assert(mark() && sprite.alpha === 1, "the actual mark appears before the rest of the word");
    assertEqual(
      wardProgress(word, 4),
      { opening: 1, placed: true, release: 0.5 },
      "remaining letters release the spirit",
    );
    paint(5);
    assert(sprite.alpha < 0.5, "the final letter thins the figure");
    paint(2);
    assertEqual([g.marks(), sprite.alpha], [held, 1], "backspacing removes the mark");
    paint(0);
    assertEqual(g.marks(), idle, "a fresh approach clears the last attempt");
  }
  assertEqual(symbols.size, 4, "each of the compass spirits bears a distinct punctuation sign");
});

await suite("Wood clearing: offering and flute each leave a different trail that can be taken back", () => {
  const f = forest(),
    before = f.render();
  f.clearing.remember(0.9);
  const offering = f.layer("wood-roots").marks();
  assert(f.layer("remembrance-light").alpha > 0.75, "the bowl warms");
  f.clearing.rest();
  assertEqual(f.render(), before, "leaving the bowl resets the light");
  f.clearing.restless(0.9);
  assert(
    f.layer("wood-roots").marks() !== offering && f.layer("remembrance-light").alpha === 0,
    "the hollow awakens the other side of the stage",
  );
  f.clearing.rest();
  assertEqual(f.render(), before, "leaving the flute resets the light");
  for (const count of [4, 5]) {
    const route = Array.from({ length: count }, (_, i) => memoryWisp(i, count));
    assertEqual(
      [route[0], route.at(-1), new Set(route).size],
      [0, wisps.length - 1, count],
      "each memory finds another light, from first to last",
    );
    for (const [index, i] of route.entries()) {
      f.clearing.memory(index, count, 1);
      const g = f.layer("wood-wisp-" + i);
      assertEqual([g.at, g.alpha], [wisps[i], 1], "the existing flame answers at its painted position");
    }
  }
});

await suite("Ghost-King: punctuation fills the robe, the two halves of the seal light roots then sky", () => {
  const name = "stop! who walks here: friend, or foe? listen; we remember.".split(" ");
  for (const bargain of [true, false]) {
    const f = forest(),
      robe = new Paint(),
      throne = new Paint(),
      king = new WoodKing(f.scene, f.clearing);
    king.seat(throne.image, robe.image);
    const cloth = f.layer("royal-embroidery"),
      roots = f.layer("remembered-roots");
    const leaves = () => cloth.commands.filter((c) => c[0] === "ellipse" && c[3] === 11 && c[4] === 16).length;
    const idle = f.render();
    king.choice(0.9, bargain);
    assert(roots.commands.length > 0 && cloth.commands.length > 0, "the choice reaches the King and his seat together");
    king.choice(0, bargain);
    assertEqual(f.render(), idle, "releasing a partial choice resets both surfaces");
    const totals = [1, 1, 1, 2, 3, 3, 4, 5, 5, 6];
    for (const [i, count] of totals.entries()) {
      king.speak(name, i, 0.99, bargain);
      assertEqual(leaves(), totals[i - 1] ?? 0, "no mark for an unfinished word");
      king.speak(name, i, 1, bargain);
      assertEqual([rememberedMarks(name, i, 1), leaves()], [count, count], "one illuminated leaf per actual mark");
      const final = cloth.marks();
      king.speak(name, i + 1, 0, bargain);
      assertEqual(cloth.marks(), final, "rebuilding from the next word reproduces the robe");
    }
    king.seal(6 / 11, bargain);
    assertEqual([leaves(), f.layer("wood-dawn").alpha], [6, 0], "the silence between halves holds its breath");
    const quiet = f.render();
    king.seal(1, bargain);
    assert(f.layer("wood-dawn").alpha > 0.9 && leaves() === 0, "light leaves the King's robe for the clearing");
    king.seal(6 / 11, bargain);
    assertEqual(f.render(), quiet, "a restored pause has exactly the same light");
    robe.x = 1421;
    robe.y = 621;
    robe.alpha = 0.35;
    // The real scene emitter binds method context. Here the two actor
    // callbacks are closures, so invoke the registered callbacks directly.
    for (const handler of f.events.listeners("postupdate")) handler.call(f.clearing, 0, 0);
    assertEqual([cloth.at, cloth.alpha], [[1421, 621], 0.35], "the light stays with the moving body");
    robe.destroy();
    assert(
      !cloth.active && roots.active && roots.commands.length > 0,
      "the throne keeps its light after his departure",
    );
  }
});

await suite("Wisp-cat: change your mind before the last letter and she returns to her seat", () => {
  const f = forest(),
    body = new Paint(),
    wren = new Paint();
  wren.x = 960;
  wren.y = 826;
  const cat = new WoodCat(f.scene, body.body, wren.body);
  const seat = [throneCat.x, throneCat.y];
  cat.approach(true, 0.65);
  assertEqual(body.at, seat, "reduced motion keeps her in place until the decision");
  f.prefs.reducedMotion = false;
  cat.approach(true, 0.65);
  assert(body.at[0] < throneCat.x && body.at[1] > throneCat.y, "she steps down toward Wren as the invitation grows");
  cat.approach(true, 0);
  assertEqual(body.at, seat, "a cancelled invitation leads back up");
  const quiet = f.layer("wisp-cat-reply").marks();
  cat.approach(false, 0.85);
  assert(f.layer("wisp-cat-reply").marks() !== quiet, "declining still gets a reply");
  cat.settle(false);
  cat.approach(true, 1);
  assertEqual(body.at, seat, "after the decision she will stay in the Wood");
  body.destroy();
  assertEqual(f.events.listenerCount("postupdate"), 1, "only the clearing remains");
});
