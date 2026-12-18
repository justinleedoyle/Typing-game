import { EventEmitter } from "node:events";
import type Phaser from "phaser";
import { assert, assertEqual, suite } from "./_assert";
import { Ink } from "./_paintInk";
import { HoldfastLights } from "../src/game/holdfastLights";
import { LordStitches, companionLight, unwind, windCord } from "../src/game/quietLordResponse";
import { paintWoodWard } from "../src/game/woodWard";
import { quietGhost } from "../src/game/bellActors";
import { homecomingLines } from "../src/game/homecoming";
import { selectFinalPhrase } from "../src/game/relicAlignment";
import { PRESENTATION_CHANGED } from "../src/game/presentation";

function stage() {
  const layers: Ink[] = [];
  const preferences = { reducedMotion: false, reducedFlashes: false };
  const events = new EventEmitter();
  const scene = {
    events,
    add: {
      graphics() {
        const g = Object.assign(new Ink(), { scene: true });
        layers.push(g);
        return g;
      },
    },
    data: { get: () => ({ get: () => preferences }) },
  } as unknown as Phaser.Scene;
  const actor = { active: true, scene, add() {} } as unknown as Phaser.GameObjects.Container;
  return { scene, actor, preferences, events, layer: (name: string) => layers.find((g) => g.name === name)! };
}

await suite("Holdfast windows reflect only earned letters, even when targets share a name", () => {
  const { scene, layer, preferences, events } = stage();
  const lights = new HoldfastLights(scene);
  const [wall, gates, tower] = ["wall", "gates", "keep"].map((name) => layer("holdfast-" + name));
  lights.wall("winter-mountain", 1, 1);
  const one = wall.marks();
  assert(wall.commands.length > 0, "the first wolf lights a house");
  lights.wall("winter-mountain", 0, 0.69);
  assert(wall.marks() !== one, "a separate prefix adds its own light");
  lights.wall("winter-mountain", 0, 0);
  assertEqual(wall.marks(), one, "releasing a word leaves its neighbour lit");
  lights.wall("haunted-wood", 2, 1);
  const both = wall.marks();
  assert(
    wall.commands.some((c) => c[0] === "plate" && c[1] > 1500),
    "the Wood lights the far end of the rampart",
  );
  const first = Symbol("hold"),
    second = Symbol("hold");
  lights.answer(first, 1);
  const firstPass = gates.marks();
  lights.answer(second, 0.75);
  assert(gates.marks() !== firstPass, "the second storm contributes its own light");
  lights.answer(second, 0);
  assertEqual(gates.marks(), firstPass, "the first defense stays earned after backspace");
  lights.phrase(0.96);
  const before = tower.marks();
  lights.phrase(1);
  assert(before !== tower.marks(), "the final period also has weight");
  lights.phrase(0.96);
  assertEqual(tower.marks(), before, "an edit unlights precisely the last part of the keep");
  lights.phrase(0);
  assertEqual(
    [tower.commands.length, wall.marks() === both, gates.marks() === firstPass],
    [0, true, true],
    "separate layers survive a phrase reset",
  );
  preferences.reducedFlashes = true;
  events.emit(PRESENTATION_CHANGED);
  assert(
    [wall, gates, tower].every((g) => g.alpha > 0 && g.alpha < 1),
    "dim mode changes strength without hiding progress",
  );
  events.emit("shutdown");
  assertEqual(events.listenerCount(PRESENTATION_CHANGED), 0, "no listener follows a returning player");
});

await suite("The Quiet Lord's seams and the four ribbons of hold reverse one answer at a time", () => {
  const { scene, actor, layer, preferences } = stage();
  const stitches = new LordStitches(scene, actor);
  const cloak = layer("cloak-stitches");
  stitches.answer(689, 1, 0xffefcc);
  const sleeve = cloak.marks();
  stitches.answer(960, 0.5, 0xabcdef);
  const two = cloak.marks();
  stitches.answer(1190, 0.75, 0xefbe7e);
  assert(two !== sleeve && cloak.marks() !== two, "three typed columns follow different folds");
  stitches.answer(1190, 0, 0xefbe7e);
  assertEqual(cloak.marks(), two, "releasing the right thread preserves both others");
  stitches.answer(960, 0, 0xabcdef);
  assertEqual(cloak.marks(), sleeve, "the first thread remains intact");
  stitches.clear();
  assertEqual(cloak.commands.length, 0, "the next challenge starts with clean cloth");
  const wind = new Ink();
  for (const i of [0, 1, 2, 3, 2, 3, 4]) {
    unwind(wind as unknown as Phaser.GameObjects.Graphics, i / 4, false);
    const lines = wind.commands.filter((c) => c[0] === "line");
    assertEqual(lines.length, (4 - i) * 64, "each letter unwinds exactly one two-stroke ribbon");
  }
  preferences.reducedFlashes = true;
  for (const name of ["throne", "light", "flank"] as const) {
    const respond = companionLight(scene, actor, name);
    const ink = layer("answer-" + name);
    const rest = ink.marks();
    respond(2, name.length);
    assert(ink.marks() !== rest && ink.alpha < 1, "each companion answers in dim mode");
    respond(0, name.length);
    assertEqual(ink.marks(), rest, "the companion still looks alive at rest");
  }
});

await suite("Echoes return to their own opacity and show the punctuation actually typed", () => {
  const { scene, actor, layer } = stage();
  const sprite = Object.assign(new Ink(), { scene, alpha: 0.74 });
  const image = sprite as unknown as Phaser.GameObjects.Image;
  const bell = quietGhost(scene, actor, image);
  bell(3, 4);
  assert(sprite.alpha < 0.74, "the shroud thins under a correct prefix");
  bell(0, 4);
  assertEqual(sprite.alpha, 0.74, "releasing the smaller echo restores the original translucent shroud");
  for (const symbol of [":", ";", ""]) {
    const f = stage();
    const word = "hush" + symbol;
    const respond = paintWoodWard(f.scene, f.actor, image, word, "echo");
    const g = f.layer("ward-echo");
    const rest = g.marks();
    respond(4);
    assert(!g.commands.some((c) => c[0] === "dot" && c[2] === -7), "no mark appears before its key");
    respond(word.length);
    assertEqual(
      g.commands.some((c) => c[0] === "dot" && c[2] === -7),
      symbol !== "",
      "a shortened word never invents a mark",
    );
    assertEqual(
      g.commands.some((c) => c[0] === "line" && c[3] === -5 && c[4] === 13),
      symbol === ";",
      "only a semicolon has a tail",
    );
    respond(0);
    assertEqual([sprite.alpha, g.marks() === rest], [0.74, true], "the Wood echo returns to its own resting light");
  }
  assertEqual(layer("choir-current").commands.length, 0, "the Bell leaves no bubbles after a reset");
});

await suite(
  "The study keeps every possible last sentence with its punctuation, independent of the family route",
  () => {
    const variants = [
      [],
      ["hunters-horn", "bells-tongue"],
      ["quiet-chant", "master-key"],
      ["glass-fish", "ghost-kings-promise"],
      ["ettas-ledger", "wind-phrase", "quiet-chant"],
      ["sabotage-wrench", "bells-tongue", "beacon-spark"],
      ["brass-songbird"],
    ];
    const phrases = variants.map(selectFinalPhrase);
    assertEqual(new Set(phrases).size, 7, "all seven distinct endings are represented");
    for (const gear of variants)
      for (const gender of ["boy", "girl", null] as const) {
        const cards = homecomingLines(gender, gear);
        assertEqual(cards.length, 3, "no additional step before the family or the credits");
        const first = cards[0].text;
        assert(
          first.includes("Quiet Lord") && first.includes("“" + selectFinalPhrase(gear) + "”"),
          "the final line is attributed to the battle, with no silent rewrite",
        );
        assert(!/type |press |enter |shift /i.test(first), "there is no apparent fourth challenge in the study");
      }
  },
);

await suite("The clasp and the Master Key return to their exact resting positions after edits", () => {
  for (const still of [false, true]) {
    const { scene, actor, layer, preferences } = stage();
    preferences.reducedMotion = still;
    const cord = windCord(scene, actor);
    const rope = layer("tether-binding");
    const slack = rope.marks();
    const ringY = () => rope.commands.find((c) => c[0] === "bubble")![2];
    const low = ringY();
    cord.respond(4, 5);
    assert(rope.marks() !== slack, "four letters run along the cord");
    assertEqual(ringY() === low, still, "reduced motion lights the rope in place");
    cord.respond(0, 5);
    assertEqual(rope.marks(), slack, "canceling returns the knot to its initial point");
    cord.release();
    assert(!rope.active, "no loose knot remains during the key opening");
    const lights = new HoldfastLights(scene);
    const passage = layer("holdfast-passage");
    lights.openGate(0.6);
    const ajar = passage.marks();
    lights.openGate(1);
    assert(passage.marks() !== ajar, "the last letter opens the full path");
    lights.openGate(0.6);
    assertEqual(passage.marks(), ajar, "the path follows retreating letters with no extra rays");
    lights.openGate(0);
    assertEqual(passage.commands.length, 0, "the unturned key casts no light through a closed gate");
  }
});
