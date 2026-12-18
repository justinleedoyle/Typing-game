import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import ts from "typescript";
import type Phaser from "phaser";
import { EventEmitter } from "node:events";
import { memoryWick, terraceLights } from "../src/game/skyTerrace";
import { memoryWisp, wisps } from "../src/game/woodClearing";
import { woodIndex } from "../src/game/woodCheckpoint";
import { checkpointIndex, committedWinterChoices, openingStep, readingAction, winterStep } from "../src/game/chapterFlow";
import { ChapterReading } from "../src/game/ui/chapterReading";
import { NARRATION_LAYOUT_CHANGED, PRESENTATION_CHANGED } from "../src/game/presentation";

assert.equal(readingAction("Enter"), "continue");
assert.equal(readingAction(" "), "continue");
assert.equal(readingAction("Enter", true), "ignore", "held keys cannot skip paragraphs");
assert.equal(readingAction("R"), "replay");
assert.equal(readingAction("Escape"), "pause");
assert.equal(readingAction("k"), "ignore", "typing cannot silently advance a story gate");
assert.equal(checkpointIndex(-4, 3), 0);
assert.equal(checkpointIndex(99, 3), 2);
assert.equal(checkpointIndex(1.5, 3), 0);
assert.equal(checkpointIndex("2", 3), 0);
assert.equal(openingStep("portal-name"), "portal-name");
assert.equal(openingStep("stale-future-scene"), "arrival");
assert.equal(winterStep("boss"), "boss");
assert.equal(winterStep("stale-future-scene"), "arrival");
console.log("chapterFlow: reading input and checkpoint boundaries passed");

const undecided = { fox: null, fork1: null, fork2: null } as const;
assert.deepEqual(committedWinterChoices({}, undecided), {}, "entering a realm must not answer its forks");
const legacy = { fox: "ignored", fork1: "none", fork2: "none", companion: "accepted" };
assert.deepEqual(committedWinterChoices(legacy, undecided), { companion: "accepted" }, "provisional legacy answers clear without losing explicit companion decisions");
assert.deepEqual(legacy, { fox: "ignored", fork1: "none", fork2: "none", companion: "accepted" }, "snapshot selection never mutates the old save");
assert.deepEqual(committedWinterChoices({}, { fox: "ignored", fork1: null, fork2: null }), { fox: "ignored" }, "an explicit refusal is retained");
assert.deepEqual(committedWinterChoices({ fox: "spared", fork1: "huntress", companion: "declined" }, {
  fox: "spared", fork1: "huntress", fork2: "bury",
}), { fox: "spared", fork1: "huntress", fork2: "bury", companion: "declined" }, "progress adds the next decision without undoing the chosen branch");
console.log("chapterFlow: only committed branch choices enter checkpoints");

// Exercise the gate itself with inert display objects. No renderer, timers,
// or scene implementation is copied into this test.
class ReadingDisplay {
  x = 960;
  y = 316;
  width = 700;
  height = 44;
  visible = false;
  destroyed = false;
  text = "";
  fontSize = 22;
  padX = 0;
  padY = 0;
  measure() { this.width = this.text.length * this.fontSize * 0.52 + this.padX * 2; this.height = this.fontSize * 1.2 + this.padY * 2; }
  setText(text: string) { this.text = text; this.measure(); return this; }
  setDepth() { return this; }
  setOrigin() { return this; }
  setVisible(visible: boolean) { this.visible = visible; return this; }
  setY(y: number) { this.y = y; return this; }
  setX(x: number) { this.x = x; return this; }
  setFontSize(size: number) { this.fontSize = size; this.measure(); return this; }
  clear() { return this; }
  fillStyle() { return this; }
  fillRoundedRect() { return this; }
  lineStyle() { return this; }
  strokeRoundedRect() { return this; }
  destroy() { this.destroyed = true; }
}
const displays: ReadingDisplay[] = [];
const display = () => { const value = new ReadingDisplay(); displays.push(value); return value; };
const readingEvents = new EventEmitter();
const readingBindings: Array<{ event: string; callback: () => void; context: unknown; bound: () => void }> = [];
const clock = { now: 0 };
let readingTextScale: "standard" | "large" = "standard";
const readingScene = {
  time: clock,
  scale: { width: 1920 },
  add: { graphics: display, text: (x: number, y: number, text: string,
    style: { fontSize: string; padding?: { x: number; y: number } }) => {
    const value = display(); value.x = x; value.y = y;
    value.padX = style.padding?.x ?? 0; value.padY = style.padding?.y ?? 0;
    return value.setFontSize(Number.parseInt(style.fontSize)).setText(text);
  } },
  data: { get: () => ({ get: () => ({ textScale: readingTextScale }) }) },
  events: {
    on: (event: string, callback: () => void, context: unknown) => {
      const bound = () => callback.call(context);
      readingBindings.push({ event, callback, context, bound });
      readingEvents.on(event, bound);
    },
    off: (event: string, callback: () => void, context: unknown) => {
      const binding = readingBindings.find(value => value.event === event && value.callback === callback && value.context === context);
      if (binding) {
        readingEvents.off(event, binding.bound);
        readingBindings.splice(readingBindings.indexOf(binding), 1);
      } else readingEvents.off(event, callback);
    },
    once: (event: string, callback: () => void) => readingEvents.once(event, callback),
    emit: (event: string) => readingEvents.emit(event),
  },
} as unknown as Phaser.Scene;
const gate = new ChapterReading(readingScene, 316);
let continued = 0;
let replayed = 0, reread = 0;
const onReread = () => { reread++; };
readingEvents.on("almanac-read-again", onReread);
const key = (value: string, repeat = false, ctrlKey = false) => gate.handleKey({
  key: value, repeat, ctrlKey, metaKey: false, altKey: false, preventDefault() {},
} as KeyboardEvent);
gate.show(() => {
  continued += 1;
  gate.show(() => { continued += 1; }, () => { replayed += 1; });
}, () => { replayed += 1; });
const primaryHint = displays.find((value) => value.text === "Enter / Space · Continue")!;
const replayHint = displays.find((value) => value.text === "R · Read again")!;
assert.equal(primaryHint.y, 316, "the compact prompt retains its established reading lane");
assert.equal(replayHint.y, 316, "replay remains on the same deliberate reading baseline");
assert(primaryHint.fontSize > replayHint.fontSize && replayHint.fontSize >= 17,
  "Continue leads while the secondary control remains readable");
assert(!displays.some((value) => value.text.includes("Esc")), "the central hint does not duplicate persistent pause chrome");
readingTextScale = "large";
readingEvents.emit(PRESENTATION_CHANGED);
assert.equal(primaryHint.fontSize, 28);
assert.equal(replayHint.fontSize, 22, "large text enlarges the replay control too");
assert.equal(primaryHint.y, 316);
assert.equal(replayHint.y, 316);
assert(primaryHint.x - primaryHint.width / 2 >= 0 && replayHint.x + replayHint.width < 1920,
  "both large-text controls remain inside the scene");
assert.equal(key("Enter"), true);
assert.equal(continued, 0, "the key completing the previous typed beat cannot also skip its response");
clock.now = 200;
assert.equal(key("R"), true);
assert.equal(replayed, 1, "replay repeats the current caption without continuing");
assert.equal(reread, 1, "a deliberate replay brings the touch reader back to the top");
assert.equal(key("Enter", false, true), true);
assert.equal(continued, 0, "browser shortcuts never advance a paragraph");
assert.equal(key("x"), true, "ordinary typing stays out of the gameplay controller while reading");
assert.equal(key("Escape"), false, "Escape reaches the pause handler without discarding the gate");
assert.equal(key("Enter"), true);
assert.equal(continued, 1);
clock.now = 500;
assert.equal(key("Enter", true), true);
assert.equal(continued, 1, "holding Enter cannot skip the next paragraph even after its opening guard expires");
assert.equal(key(" "), true);
assert.equal(continued, 2, "a fresh Space press continues the next paragraph");
assert.equal(key("x"), false, "the final continuation releases ordinary gameplay input");
gate.show(() => { continued += 1; }, null);
assert(!displays.at(-1)!.text.includes("read again"), "credits without replay do not advertise a dead control");
assert(!replayHint.visible && replayHint.text === "", "no-replay gates have no empty secondary furniture");
assert.equal(primaryHint.x, 960, "a lone Continue prompt remains centered");
clock.now = 800;
assert.equal(key("R"), true);
assert.equal(continued, 2, "replay never becomes an accidental credit exit");
assert.equal(reread, 1, "a disabled replay cannot scroll the final page");
assert.equal(key("Enter"), true);
assert.equal(continued, 3, "credits retain a deliberate exit");
readingEvents.off("almanac-read-again", onReread);
gate.destroy();
assert.equal(readingEvents.eventNames().length, 0, "destroy removes presentation and shutdown listeners");
assert(displays.every((value) => value.destroyed && !value.visible), "shutdown removes the reading UI");
console.log("chapterFlow: actual reading gate protects deliberate progression and replay");

// Measured caption docking is opt-in; the legacy fixed-position and exact
// deliberate-input behavior above remain the default for Opening/Homecoming.
let captionBottom = 184;
for (const scale of ["standard", "large"] as const) for (const bottom of [184, 280, 430]) {
  readingTextScale = scale; captionBottom = bottom;
  const docked = new ChapterReading(readingScene, { below: () => captionBottom });
  let advances = 0;
  docked.show(() => { advances++; }, () => {});
  const primary = (docked as unknown as { hint: ReadingDisplay }).hint;
  const secondary = (docked as unknown as { replayHint: ReadingDisplay }).replayHint;
  const groupHeight = Math.max(primary.height, secondary.height);
  assert(Math.abs(primary.y - groupHeight / 2 - captionBottom - 12) < .00001,
    "the complete measured control group leaves12px below short, long and large captions");
  assert.equal(primary.y, secondary.y, "Continue and replay share one reading baseline");
  if (bottom === 184) assert(primary.y < 316, "a short caption no longer creates an arbitrary316px control gap");
  clock.now += 200;
  captionBottom += 72; readingEvents.emit(NARRATION_LAYOUT_CHANGED);
  assert(Math.abs(primary.y - groupHeight / 2 - captionBottom - 12) < .00001,
    "later measured caption reflow moves both controls without reopening the reading gate");
  assert.equal(docked.handleKey({ key: "Enter", repeat: true, preventDefault() {} } as KeyboardEvent), true);
  assert.equal(advances, 0, "caption reflow cannot make a held key skip the paragraph");
  docked.handleKey({ key: "Enter", preventDefault() {} } as KeyboardEvent);
  assert.equal(advances, 1, "layout updates do not restart the established180ms input guard");
  docked.destroy();
}
readingTextScale = "standard"; captionBottom = 184;
const raised = new ChapterReading(readingScene, { below: () => captionBottom, minCenterY: () => 580 });
raised.show(() => {}, null);
const raisedHint = (raised as unknown as { hint: ReadingDisplay }).hint;
assert.equal(raisedHint.y, 580, "an exceptional catwalk still keeps its reading control below the actors' feet");
captionBottom = 640; readingEvents.emit(NARRATION_LAYOUT_CHANGED);
assert(raisedHint.y - raisedHint.height / 2 >= captionBottom + 12,
  "an unusually tall caption can still extend beyond an actor-clearance minimum");
raised.destroy();
assert.equal(readingEvents.eventNames().length, 0, "destroy removes caption-reflow listeners along with preference listeners");
console.log("chapterFlow: measured caption docking preserves deliberate progression and legacy actor clearance");

const readingTransitions: boolean[] = [];
readingEvents.on(ChapterReading.STATE_CHANGED, () => readingTransitions.push(ChapterReading.activeIn(readingScene)));
const oldReader = new ChapterReading(readingScene, 316);
const replacementReader = new ChapterReading(readingScene, 316);
oldReader.show(() => {}, null);
oldReader.show(() => {}, null);
replacementReader.show(() => {}, null);
oldReader.destroy();
assert(ChapterReading.activeIn(readingScene), "destroying an older card cannot clear its replacement");
assert.deepEqual(readingTransitions, [true], "the shared channel publishes state changes rather than repeated redraws");
readingEvents.emit("shutdown");
assert(!ChapterReading.activeIn(readingScene), "a scene shutdown clears its held-card ownership");
assert.deepEqual(readingTransitions, [true, false]);
replacementReader.destroy();
console.log("chapterFlow: shared held-card ownership survives replacement and clears on shutdown");

// Run the actual layout method against the photographed cairn/actor geometry.
// The renderer is unnecessary for this label-placement regression.
const winterPath = new URL("../src/scenes/WinterMountainScene.ts", import.meta.url);
const winterSource = ts.createSourceFile(winterPath.pathname, readFileSync(winterPath, "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const winterClass = winterSource.statements.find(ts.isClassDeclaration)!;
const passageMethod = winterClass.members.find((member) => member.name?.getText(winterSource) === "winterPassageWordPosition")!;
const choiceMethod = winterClass.members.find((member) => member.name?.getText(winterSource) === "winterForkChoiceWordPosition")!;
const passageCode = ts.transpileModule(`class Harness { ${choiceMethod.getText(winterSource)} ${passageMethod.getText(winterSource)} }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const PassageLayout = new Function("Phaser", `${passageCode}; return Harness;`)({
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(value, max)) },
});
const cairn = { scene: true, x: 650, y: 792 };
const winter = new PassageLayout();
Object.assign(winter, { scale: { width: 1920, height: 1080 }, cairnCue: cairn, narration: { bottom: () => 300 } });
for (const word of ["carry the stones", "let him rest here"]) {
  const position = winter.winterPassageWordPosition(cairn, -42, word);
  const generousHalfWidth = word.length * 18 / 2;
  assert(position.x + generousHalfWidth < 880, "the cairn passage stays clear of centered Wren's hood and body");
  assert(position.x - generousHalfWidth > 180, "the full cairn passage remains on screen");
  assert(position.y >= 280 && position.y <= 670, "passage remains in the existing reading lane");
}
const pelt = { scene: true, x: 1270, y: 790 };
winter.peltCue = pelt;
for (const y of [808, 790]) for (const word of ["claim the pelt", "carry it home"]) {
  pelt.y = y;
  const position = winter.winterPassageWordPosition(pelt, -38, word);
  const generousHalfWidth = word.length * 18 / 2;
  assert(position.x - generousHalfWidth > 1040, "the whole pelt passage clears Wren's hood throughout the prop entrance");
  assert(position.x + generousHalfWidth < 1740, "the pelt passage remains inside the clear right reading lane");
  assert(position.y >= 280 && position.y <= 670, "the pelt passage keeps the established reading height");
}
let hollowVisible = false;
const lantern = { scene: true, x: 1330, y: 790, getByName: (name: string) => hollowVisible && name === "winter-firefly-hollow" ? {} : null };
winter.fireflyCue = lantern;
assert.deepEqual(winter.winterPassageWordPosition(lantern, -34, "follow the lights"),
  { x: 1330, y: 650 }, "the live firefly passage stays over the actual light group instead of Wren");
hollowVisible = true;
assert.deepEqual(winter.winterPassageWordPosition(lantern, -4, "take the lantern"),
  { x: 1250, y: 544 }, "the take passage follows the hollow and clears the approaching hood");
assert.deepEqual(winter.winterPassageWordPosition({ scene: true, x: 1330, y: 790 }, -34, "take the lantern"),
  { x: 1150, y: 654 }, "unrecognized owners retain their existing generic placement");
console.log("chapterFlow: actual cairn and pelt passage layouts stay clear of Wren");

// These are the real revisit methods, exercised against the photographed actor
// bounds. In particular Winter's middle "one" and Wood's "remembered" crossed
// the hood despite the ground memory marker being correctly placed.
for (const [sceneName, feetY, passages] of [
  ["WinterMountainScene", 900, [
    ["the", "old", "one", "rests", "now"],
    ["the", "snow", "keeps", "the", "quiet"],
    ["cold,", "and", "still,", "and", "clean"],
  ]],
  ["SunkenBellScene", 820, [
    ["the", "deep", "is", "listening"],
    ["silence", "holds", "its", "shape"],
    ["the", "bell", "remembers", "still"],
  ]],
  ["SkyIslandScene", 826, [
    ["the", "lanterns", "hold", "the", "dark"],
    ["the", "sky", "is", "wide", "and", "open"],
    ["golden", "and", "still", "and", "far"],
  ]],
  ["HauntedWoodScene", 826, [
    ["the", "remembered", "rest", "now"],
    ["someone", "still", "remembers", "you"],
    ["we", "are", "not", "forgotten"],
    ["the", "quiet", "is", "not", "empty"],
  ]],
] as const) {
  const path = new URL(`../src/scenes/${sceneName}.ts`, import.meta.url);
  const source = ts.createSourceFile(path.pathname, readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const sceneClass = source.statements.find(ts.isClassDeclaration)!;
  const methods = ["revisitMemoryCuePosition", "revisitMemoryWordPosition"].map((name) =>
    sceneClass.members.find((member) => member.name?.getText(source) === name)!.getText(source));
  const code = ts.transpileModule(`class Harness { ${methods.join("\n")} }`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const Layout = new Function("memoryWick", "terraceLights", "memoryWisp", "wisps", `${code}; return Harness;`)(memoryWick, terraceLights, memoryWisp, wisps);
  const layout = new Layout();
  layout.scale = { width: 1920, height: 1080 };
  layout.wrenContainer = { x: 960, y: feetY };
  for (const words of passages) words.forEach((word, index) => {
    const cue = layout.revisitMemoryCuePosition(index, words.length);
    const answer = layout.revisitMemoryWordPosition(index, words.length, word);
    const halfWidth = word.length * 13;
    const overlapsActorX = answer.x + halfWidth > 895 && answer.x - halfWidth < 1025;
    if (overlapsActorX) assert(answer.y + 28 < feetY - 240,
      `${sceneName} memory ${word} must fit wholly above Wren's hood`);
    assert(answer.x - halfWidth > 180 && answer.x + halfWidth < 1740,
      `${sceneName} memory ${word} stays on screen`);
    assert(answer.y - 28 > 360, `${sceneName} memory ${word} clears the reading caption`);
    if (sceneName === "HauntedWoodScene") {
      assert(wisps.some(([x, y]) => cue.x === 1920 * x / 1672 && cue.y === 1080 * y / 941),
        "the word belongs to one of the real painted wisps");
      assert(answer.y + 28 < cue.y - 24 && Math.abs(cue.x - answer.x) < 17 + halfWidth, "the word clears the flame with only the edge inset");
      return;
    }
    assert.equal(answer.x, cue.x, "the answer still points to its actual memory");
    if (sceneName === "SkyIslandScene") {
      assert(terraceLights.some(l => cue.x === 1920 * l.x / 1672 && cue.y === 1080 * l.y / 941), "the Sky memory uses a real painted lamp");
      assert(answer.y - 28 > cue.y + 24 && answer.y + 28 < 500, "Sky words fit below their wicks and above the bowl");
    } else if (!overlapsActorX && Math.abs(cue.x - 960) > 160)
      assert(answer.y >= 630,
      "outer memories retain their established trail reading lane");
  });
}
console.log("chapterFlow: actual Winter, Bell, Sky and Wood revisit answers clear Wren and the caption");

// Run the offering entry and passage chain, rather than duplicating its chosen
// side in the test. Removing that choice recreates the photographed hood overlap.
const woodPath = new URL("../src/scenes/HauntedWoodScene.ts", import.meta.url);
const woodSource = ts.createSourceFile(woodPath.pathname, readFileSync(woodPath, "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const woodClass = woodSource.statements.find(ts.isClassDeclaration)!;
const woodMethods = ["startFork1Offering", "runPassageChain", "ownerPassageWordPosition"].map((name) =>
  woodClass.members.find((member) => member.name?.getText(woodSource) === name)!.getText(woodSource));
const woodCode = ts.transpileModule(`class Harness { ${woodMethods.join("\n")} }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const OfferingLayout = new Function("WOOD_BRANCH_WORD_Y", "woodIndex", `${woodCode}; return Harness;`)(500, woodIndex);
const offeringScene = new OfferingLayout();
let offeringWord: { word: string; x: number; y: number } | null = null;
Object.assign(offeringScene, {
  checkpoint() {},
  scale: { width: 1920, height: 1080 },
  offeringCue: { scene: true, x: 690, y: 792 },
  commitFork: (_fork: string, requested: string) => requested,
  fadeOutForkCue: () => {},
  setNarrator: () => {},
  band: { setObjective: () => {} },
  readThen: (next: () => void) => next(),
  makeWoodForkWord: (_body: unknown, opts: { word: string; x: number; y: number }) => { offeringWord = opts; return opts; },
  registerActiveTarget: () => {},
});
offeringScene.startFork1Offering();
assert(offeringWord, "the actual offering entry creates its remembrance target");
const offeringTarget = offeringWord as { word: string; x: number; y: number };
assert(offeringTarget.x + offeringTarget.word.length * 18 / 2 < 880,
  "the whole remembrance phrase stays clear of centered Wren's hood");
assert(offeringTarget.x - offeringTarget.word.length * 18 / 2 > 180,
  "the phrase stays fully within the existing scene");
assert(offeringTarget.y >= 330 && offeringTarget.y <= 720, "the phrase retains the established reading lane");
console.log("chapterFlow: actual offering entry keeps its remembrance phrase clear of Wren");
