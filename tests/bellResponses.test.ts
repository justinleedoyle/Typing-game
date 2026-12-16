import type Phaser from "phaser";
import { EventEmitter } from "node:events";
import { CathedralWater, hangLantern, nameMovements } from "../src/game/bellWater";
import { WardenLight, aurlandBindings, quietGhost, lightLectern } from "../src/game/bellActors";
import { NaveLight } from "../src/game/bellDoor";
import { PRESENTATION_CHANGED } from "../src/game/presentation";
import { assert, assertEqual, suite } from "./_assert";

// Compare the actual draw commands. A reset must reconstruct the same drawing
// as a fresh attempt, including cases where no visible mark remains.
class Ink extends EventEmitter {
  active = true;
  alpha = 1;
  name = "";
  commands: Array<[string, ...number[]]> = [];
  at: number[] = [];
  scale: number[] = [];
  clear() { this.commands = []; return this; }
  draw(method: string, args: number[]) { this.commands.push([method, ...args]); return this; }
  fillStyle(...args: number[]) { return this.draw("fill", args); }
  fillCircle(...args: number[]) { return this.draw("dot", args); }
  fillEllipse(...args: number[]) { return this.draw("ellipse", args); }
  fillRoundedRect(...args: number[]) { return this.draw("plate", args); }
  strokeRoundedRect(...args: number[]) { return this.draw("mount", args); }
  strokeEllipse(...args: number[]) { return this.draw("edge", args); }
  strokeCircle(...args: number[]) { return this.draw("bubble", args); }
  lineStyle(...args: number[]) { return this.draw("style", args); }
  lineBetween(...args: number[]) { return this.draw("line", args); }
  setPosition(...args: number[]) { this.at = args; return this; }
  setScale(...args: number[]) { this.scale = args; return this; }
  setAlpha(a: number) { this.alpha = a; return this; }
  setName(name: string) { this.name = name; return this; }
  setVisible() { return this; }
  setRotation() { return this; }
  setDepth() { return this; }
  destroy() { this.active = false; this.emit("destroy"); }
  marks() { return JSON.stringify(this.commands); }
}

function fixture() {
  const events = new EventEmitter();
  const preferences = { reducedMotion: false, reducedFlashes: false };
  const drawings: Ink[] = [], animations: {duration: number}[] = [];
  const scene = {
    scale: { width: 1920, height: 1080 }, events,
    add: { graphics() { const g = new Ink(); drawings.push(g); return g; } },
    data: { get: () => ({ get: () => preferences }) },
    tweens: { killTweensOf() {}, add(config: {duration: number}) { animations.push(config); } },
  } as unknown as Phaser.Scene;
  const actor = Object.assign(new Ink(), {
    x: 655, y: 648, displayOriginX: 265, displayOriginY: 320,
    scaleX: .5, scaleY: .5, rotation: 0, flipX: false, visible: true,
  });
  const body = { active: true, add() {} } as unknown as Phaser.GameObjects.Container;
  const sprite = actor as unknown as Phaser.GameObjects.Image;
  const get = (name: string) => drawings.find(g => g.name === name)!;
  return { scene, preferences, get, actor, sprite, body, drawings, animations, events };
}

await suite("Bell lamps: progress runs up each fixed chain and never leaves a mark after a correction", () => {
  for (const [i, n] of [4,4,7].entries()) {
    const f = fixture();
    const light = hangLantern(f.scene, f.body, i);
    const wick = f.get("lit-lantern-chain");
    light(1 / n);
    const first = wick.marks();
    assert(wick.commands.some(c => c[0] === "edge"), "the first letter lights a link");
    light(1);
    assert(wick.commands.some(c => c[0] === "line" && Math.abs(c[3]) > 20), "the final letter reaches the mounting arm");
    light(1 / n);
    assertEqual(wick.marks(), first, "the chain matches the exact prefix after backing up");
    light(0);
    assertEqual(wick.commands.length, 0, "no residue after a release");
  }
});

await suite("Bell nave: both approaches retract cleanly and a return visit follows the remembered tide", () => {
  const f = fixture();
  const door = { add() {}, getByName: () => f.body } as unknown as Phaser.GameObjects.Container;
  const light = new NaveLight(f.scene, door, 375, 595);
  const leaves = f.drawings.filter(g => g.name === "nave-branches");
  const bar = f.get("nave-strain"), path = f.get("nave-reflection");
  const marks = () => [bar, path, ...leaves].map(g => g.marks());
  const unlit = marks();
  light.preview(true, .5);
  assert(leaves.length === 2 && leaves.every(g => g.commands.length > 0), "the first letters reach both door leaves");
  light.preview(true, 0);
  assertEqual(marks(), unlit, "the chant can be cancelled completely");
  light.preview(false, 1);
  assert(bar.commands.length > 0 && leaves.every(g => !g.commands.length), "force answers at the crossbar alone");
  light.preview(false, 0);
  assertEqual(marks(), unlit, "dropping force leaves no mark");
  light.chant(.5);
  const halfway = marks();
  light.chant(.8); light.chant(.5);
  assertEqual(marks(), halfway, "a correction restores exactly the same branches");
  light.force(.8); light.open(false);
  assert(!bar.commands.length && leaves.every(g => !g.commands.length), "opening retires the lock and leaf markings");
  light.memory(false, .25);
  const free = marks();
  light.memory(false, .6); light.memory(false, .25);
  assertEqual(marks(), free, "the memory rewinds to the previous word");
  light.memory(true, .25);
  assert(path.marks() !== free[1], "the silent low tide has a different reflection");
  f.preferences.reducedFlashes = true;
  light.memory(true, .5);
  assert(path.alpha < 1 && f.animations.length === 0, "dimmed return visits do not replay an opening");
});

const name = "the bell remembers. the deep listens. the kingdom holds.";
await suite("Bell water: punctuation reaches the painted bronze, sea life and arch in order", () => {
  const first = name.indexOf(".") + 1, deep = name.lastIndexOf(".", name.length - 2) + 1;
  assertEqual(nameMovements(name, 0), [0, 0, 0], "the first reading is dark");
  assertEqual(nameMovements(name, first), [1, 0, 0], "one complete clause");
  assertEqual(nameMovements(name, first + 1), [1, 0, 0], "a space cannot light the next movement");
  assertEqual(nameMovements(name, deep), [1, 1, 0], "two complete clauses");
  assertEqual(nameMovements(name, name.length), [1, 1, 1], "final period completes the room");
  const f = fixture(), sea = new CathedralWater(f.scene);
  const bell = f.get("bell-memory"), hall = f.get("cathedral-water");
  sea.name(name, first, false);
  assert(bell.commands.length > 0 && hall.commands.length === 0, "first movement belongs to the bronze");
  sea.name(name, deep, false);
  const listening = hall.marks();
  sea.name(name, name.length, false);
  assert(hall.marks() !== listening, "the tree answers the last clause");
  sea.name(name, deep, false);
  assertEqual(hall.marks(), listening, "backing up retracts the carved tree");
  sea.name(name, 0, false);
  assertEqual([bell.commands.length, hall.commands.length], [0, 0], "cancelling removes all light");
  sea.name(name, name.length, true);
  assert(bell.commands.length === 0 && hall.commands.length > 0, "the water remembers even when the bell cannot ring");
  assertEqual(f.animations.length, 0, "restoring an ending never replays the toll");
});

await suite("Bell water: quick letters stay bounded and the rim follows the existing window", () => {
  const f = fixture(), sea = new CathedralWater(f.scene);
  const base = f.drawings.length;
  for (let i = 0; i < 120; i++) sea.bubbles(400, 610, 3);
  assertEqual(f.drawings.length - base, 16, "even fast replies share the same small pool");
  const echo = f.get("toll-rim");
  sea.toll(false, 175); const frost = echo.marks();
  assertEqual(f.animations.at(-1)?.duration, 175, "a fast first letter has a fast light");
  sea.toll(true, 350);
  assert(frost !== echo.marks(), "an offbeat answer has its own color");
  assertEqual(f.animations.at(-1)?.duration, 350, "the half-beat light uses its own real window");
  sea.quiet();
  assertEqual(echo.alpha, 0, "the rim is quiet during reading");
  f.preferences.reducedMotion = true;
  f.events.emit(PRESENTATION_CHANGED);
  const count = f.animations.length;
  sea.bubbles(0, 0, 5);
  assertEqual(f.animations.length, count, "no decorative motion when disabled");
  f.preferences.reducedFlashes = true;
  f.events.emit(PRESENTATION_CHANGED);
  sea.toll(false, 175);
  assertEqual(echo.alpha, 0, "the secondary flash is suppressed");
  f.events.emit("shutdown");
  assertEqual(f.events.listenerCount(PRESENTATION_CHANGED), 0, "no listeners survive the scene");
});

await suite("Bell bronze: independent seals, the held awakening and restored links", () => {
  const f = fixture(), live = new WardenLight(f.scene, f.sprite), ink = f.get("warden-bronze");
  live.seal(2, 1); const right = ink.marks();
  live.seal(0, .6); live.seal(0, 0);
  assertEqual(ink.marks(), right, "cancelling weight leaves deep lit");
  live.seal(1, 1); live.seal(0, 1); const closed = ink.marks();
  live.wake(false);
  assert(ink.marks() !== closed, "eyes only open on the response");
  live.chain(2, 1); const last = ink.marks();
  live.chain(0, .5); live.chain(0, 0);
  assertEqual(ink.marks(), last, "a rejected hyphen erases that chain only");
  live.chain(0, 1); live.chain(1, 1); live.wake(true);
  const other = fixture(), restored = new WardenLight(other.scene, other.sprite);
  restored.wake(true);
  assertEqual(ink.marks(), other.get("warden-bronze").marks(), "checkpoint reconstruction matches the live Warden");
  f.actor.y -= 6; f.events.emit("postupdate");
  assertEqual(ink.at, [522.5, 482], "paint stays attached as the actor moves");
  f.actor.destroy();
  assert(!ink.active && !f.events.listenerCount("postupdate"), "the drawing and its updates depart with the Warden");
});

await suite("Bell details: reversible ink, shroud and bindings follow only the accepted prefix", () => {
  const f = fixture();
  const ink = lightLectern(f.scene, f.body);
  ink(.5); const half = f.get("olin-manuscript").marks();
  ink(1); assert(f.get("olin-manuscript").marks() !== half, "second page fills in");
  ink(.5); assertEqual(f.get("olin-manuscript").marks(), half, "correction leaves the first page intact");
  const ghost = quietGhost(f.scene, f.body, f.sprite);
  ghost(2, 4);
  assert(f.actor.alpha < 1 && f.get("choir-current").commands.length > 0, "the accepted prefix thins the shroud");
  ghost(0, 4);
  assertEqual([f.actor.alpha, f.get("choir-current").commands.length], [1, 0], "an escaped ghost is whole again");
  const free = aurlandBindings(f.scene, f.sprite), chains = f.get("aurland-bindings");
  const links = () => chains.commands.filter(op => op[0] === "edge").length;
  free(0); const original = links();
  free(1); const afterOne = links();
  free(1.5); assert(links() > 0 && links() < afterOne && afterOne < original, "accepted letters remove successive links");
  free(1); assertEqual(links(), afterOne, "the saved first binding remains gone");
  free(3); assertEqual(links(), 0, "the reward shows an unbound king");
});
