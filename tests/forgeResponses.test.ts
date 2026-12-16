import type Phaser from "phaser";
import { EventEmitter } from "node:events";
import { BrassBird, coolingPipe } from "../src/game/forgeActors";
import { Keeper, CommandGolem, commandState, golemSteps } from "../src/game/forgeGolems";
import { ForgeRoom, foundryState } from "../src/game/forgeRoom";
import { pump } from "../src/game/forgeMechanisms";
import { PRESENTATION_CHANGED } from "../src/game/presentation";
import { assert, assertClose, assertEqual, suite } from "./_assert";
import { Ink } from "./_paintInk";

// The paint commands, placements and preference listeners are real. Only
// Phaser's mounting surface and the already-cached texture frames are inert.
class Mount extends Ink {
  list: Mount[] = [];
  parentContainer?: Mount;
  scaleX = 1;
  scaleY = 1;
  displayOriginX = 280;
  displayOriginY = 320;
  displayWidth = 560;
  displayHeight = 640;
  height = 640;
  constructor(
    public x = 0,
    public y = 0,
  ) {
    super();
  }
  add(item: Mount | Mount[]) {
    for (const child of [item].flat()) this.addAt(child, this.list.length);
    return this;
  }
  addAt(item: Mount, i: number) {
    item.parentContainer = this;
    this.list.splice(i, 0, item);
    return this;
  }
  setPosition(x: number, y: number) {
    this.x = x;
    this.y = y;
    return this;
  }
  setScale(x: number, y = x) {
    this.scaleX = x;
    this.scaleY = y;
    return this;
  }
  setOrigin() {
    return this;
  }
  setDisplaySize() {
    return this;
  }
  setTexture() {
    return this;
  }
  setTint() {
    return this;
  }
  destroy() {
    for (const child of this.list) child.destroy();
    super.destroy();
  }
}

function fixture() {
  const events = new EventEmitter();
  const preferences = { reducedMotion: false, reducedFlashes: false };
  const mounts: Mount[] = [];
  const add = (x = 0, y = 0) => {
    const m = new Mount(x, y);
    mounts.push(m);
    return m;
  };
  const scene = {
    scale: { width: 1920, height: 1080 },
    events,
    add: { container: add, graphics: add, image: add },
    textures: { exists: () => true },
    data: { get: () => ({ get: () => preferences }) },
  } as unknown as Phaser.Scene;
  const find = (name: string) => {
    const m = mounts.find(m => m.name === name);
    if (!m) throw Error("Missing painted part " + name);
    return m;
  };
  const capture = () =>
    JSON.stringify(
      mounts.map(m => [m.name, m.x, m.y, m.scaleX, m.scaleY, m.rotation, m.visible, m.alpha, m.commands]),
    );
  const calm = (value: boolean) => {
    preferences.reducedMotion = preferences.reducedFlashes = value;
    events.emit(PRESENTATION_CHANGED);
  };
  const body = scene.add.container(512, 780);
  const art = scene.add.image(0, 0, "forge-golem");
  return { scene, body, art, events, find, capture, calm };
}

await suite("Forge mechanisms: moving metal follows the accepted fraction and reverses without drift", () => {
  assertEqual(
    [pump(0), pump(0.5), pump(1)],
    [0, 1, 0],
    "a complete press returns the handle to its resting position",
  );
  for (const smith of [true, false]) {
    const f = fixture(),
      room = new ForgeRoom(f.scene);
    const side = smith ? "forn" : "cabal";
    room.station(smith ? "forge-bellows-workstation" : "forge-valve-workstation", f.body, f.art);
    const gear = f.find(smith ? "forge-pump-handle" : "forge-valve-spokes");
    const ink = f.find(smith ? "leather-stitches" : "pressure-dial");
    room.operate(side, 0);
    const start = f.capture();
    room.operate(side, 0.15, true);
    assert(ink.commands.length > 0 && !gear.rotation, "choosing points at the machine without doing its work");
    room.operate(side, 0, true);
    assertEqual(f.capture() === start, true, "erasing the choice clears even its hint");
    room.operate(side, 0.5);
    const half = f.capture();
    assert(!!gear.rotation && ink.commands.length > 0, "the painted part moves and catches light");
    f.calm(true);
    assert(
      !gear.rotation && ink.alpha < 1 && ink.commands.length > 0,
      "the stopped machine retains a dim progress trace",
    );
    if (!smith) {
      assert(f.find("valve-needle").alpha === 1, "the old pointer stays covered when the light is turned down");
    }
    f.calm(false);
    assert(f.capture() === half, "preferences restore the same pose without typing a letter");
    room.operate(side, 1.6);
    room.operate(side, 0.5);
    assert(f.capture() === half, "stitches and pressure readings retract on correction");
    room.operate(side, 0);
    assert(f.capture() === start, "releasing the word returns the entire room to its original state");
    f.events.emit("shutdown");
    assertEqual(f.events.listenerCount(PRESENTATION_CHANGED), 0, "the room releases its setting listener");
  }
});

await suite("Forge lessons: the head turns first, only capitals inscribe a command", () => {
  assertEqual(golemSteps("turn", 4), { turn: 1, order: 0 }, "lowercase only moves the head");
  assertEqual(golemSteps("TURN", 2), { turn: 1, order: 0.5 }, "the command can begin with a capital");
  assertEqual(golemSteps("quenCH", 4), { turn: 1, order: 0 }, "first half ends exactly at the change of case");
  const f = fixture(),
    keeper = new Keeper(f.scene, f.body, f.art);
  const head = f.find("keeper-head"),
    sprig = f.find("keepers-sprig");
  keeper.read("quenCH", 0);
  const idle = f.capture();
  keeper.read("quenCH", 4);
  const look = f.capture();
  assert(
    head.rotation < 0 && !sprig.commands.length,
    "the head turns toward the player without lighting the breastplate",
  );
  keeper.read("quenCH", 5);
  assert(!!sprig.commands.length, "the first capital lights the breastplate");
  keeper.read("quenCH", 4);
  assert(f.capture() === look, "deleting the capital removes the inscription");
  f.calm(true);
  assert(head.rotation === 0 && f.find("listening-eye").commands.length > 0, "still mode keeps the eye response");
  f.calm(false);
  keeper.read("quenCH", 0);
  assert(f.capture() === idle, "release restores the same idle drawing");
  keeper.respond(1, 1, 1);
  assert(!sprig.commands.length && f.find("listening-eye").commands.length > 0, "a peaceful order closes the eye");
  assertEqual([f.body.x, f.body.y], [512, 780], "the boots never moved");
  f.body.destroy();
  assertEqual(f.events.listenerCount(PRESENTATION_CHANGED), 0, "destroying the golem unbinds its head and eyes");
});

await suite("Forge command golem: each word controls one part and each final order stills its own lamp", () => {
  assertEqual(
    commandState(4.5),
    { crown: [1, 1, 1], cogs: [1, 0.5, 0], lamps: [0, 0], eye: 1 },
    "a restored second phase owns only completed cogs",
  );
  assertEqual(commandState(7).lamps, [1, 0], "the repeated order has a visible second purpose");
  assertEqual(commandState(8).eye, 0, "only the last full order closes the central eye");
  const f = fixture(),
    go = new CommandGolem(f.scene, f.body, f.art);
  for (let i = 0; i < 8; i++) {
    go.show(i);
    const before = f.capture();
    go.show(i + 0.7);
    const after = f.capture();
    assert(after !== before, "each partial command changes the painting");
    go.show(i);
    assert(f.capture() === before, "Backspace restores just the current command");
    const r = fixture();
    new CommandGolem(r.scene, r.body, r.art).show(i);
    assert(r.capture() === before, "a fresh checkpoint renders identically without earlier commands");
  }
  go.show(8);
  const closed = f.find("command-shutters");
  const masks = closed.marks();
  f.calm(true);
  assert(closed.alpha === 1 && closed.marks() === masks, "dimming highlights cannot relight a closed lamp or eye");
  go.show(5);
  assert(
    !f.find("command-wheel-0").visible && f.find("brass-command").commands.length > 0,
    "motionless cogs retain their light",
  );
  f.body.destroy();
  assertEqual(f.events.listenerCount(PRESENTATION_CHANGED), 0, "the crown releases its setting listener");
});

await suite("Forge memory: a return keeps the chosen heat, machinery and missing Heart consistent", () => {
  assertClose(foundryState(4, 0, false, true).heat, 1, 1e-6, "the mended forge breathes");
  assertClose(foundryState(4, 0, true, false).heat, -1, 1e-6, "the blocked valve cools the room");
  assertEqual(
    foundryState(0, 1.5, false, false),
    { breath: 1, brass: 0.5, makers: 0, heat: 0 },
    "makers wait until the brass has turned",
  );
  for (const first of ["forn", "cabal"])
    for (const second of ["peaceful", "fought"]) {
      const f = fixture(),
        room = new ForgeRoom(f.scene);
      room.restore("fight-answer", first, second);
      assert(!f.find("hearth-slots").commands.length, "a pending pickup leaves the Heart where it is");
      room.settleGuards(second);
      const taken = () => f.find("hearth-slots").commands.some(([op]) => op === "dot");
      assertEqual(taken(), second === "fought", "the actual pickup cools the furnace");
      room.restore("true-name", first, second);
      const initial = f.capture();
      room.engrave(0.5, second);
      assert(f.capture() !== initial, "the chimney and vents respond to the first phrase on both routes");
      room.engrave(0, second);
      assert(f.capture() === initial, "erasing a breath matches a restored blank word");
      room.engrave(1.5, second);
      assertEqual(taken(), second === "fought", "the brass never relights a stolen Heart");
      const wheel = f.find("heart-wheel-758");
      assert(wheel.visible && !!wheel.rotation, "the brass turns the painted gear");
      room.engrave(1, second);
      assert(!wheel.visible, "undoing the first letter of the second phrase hides the gear again");
      const r = fixture(),
        memory = new ForgeRoom(r.scene);
      memory.restore("fork2", first, second);
      memory.settleGuards(second);
      memory.remember(0);
      const before = r.capture();
      const empty = () =>
        r
          .find("hearth-slots")
          .commands.some(([op, x, y, r]) => op === "dot" && x === 864 && y === 448 && r === 42);
      assertEqual(empty(), second === "fought", "the missing Heart is dark on arrival");
      memory.remember(0.65);
      assert(r.capture() !== before, "return words still move the room");
      assertEqual(empty(), second === "fought", "a word can never put the taken Heart back");
      memory.remember(0);
      assert(r.capture() === before, "clearing the first word restores exactly the chosen aftermath");
    }
});

await suite("Forge lock and songbird: reversible previews cannot spend the choice", () => {
  const f = fixture(),
    room = new ForgeRoom(f.scene);
  room.station("forge-command-console", f.body, f.art);
  const lock = room.lock!,
    face = f.find("command-tumblers");
  lock.turn(0.9, true);
  const preview = face.marks();
  lock.turn(0.9);
  assert(face.marks() !== preview, "only the order moves the lock pins");
  lock.turn(0);
  assert(!face.commands.length, "the entire lock clears");
  f.body.destroy();
  f.events.emit("shutdown");
  assertEqual(f.events.listenerCount(PRESENTATION_CHANGED), 0, "lock and room leave together");
  const b = fixture(),
    bird = new BrassBird(b.scene);
  bird.pivot(0, true);
  const idle = b.capture();
  bird.pivot(0.75, false);
  assert(b.find("bird-winder").rotation < 0, "declining turns away from the player");
  bird.pivot(0, false);
  assert(b.capture() === idle, "Backspace restores the cooling pipe pose");
  bird.pivot(0.6, true);
  assert(b.find("bird-winder").rotation > 0, "whistling winds the other way");
  assertEqual([bird.body.x, bird.body.y], [coolingPipe.x, coolingPipe.y], "the pipe stays anchored");
  b.calm(true);
  assert(
    !b.find("bird-winder").rotation && b.find("bird-song").commands.length > 0,
    "the quiet bird still answers the call",
  );
  bird.perch();
  bird.land(b.body, { x: 35, y: -144 });
  const perched = b.capture();
  bird.pivot(0.25, false);
  b.calm(false);
  assert(
    b.capture() === perched && bird.body.parentContainer === b.body,
    "the shoulder carries the bird through preference changes",
  );
  b.body.destroy();
  assertEqual(b.events.listenerCount(PRESENTATION_CHANGED), 0, "the landing leaves no loose animation listener");
});
