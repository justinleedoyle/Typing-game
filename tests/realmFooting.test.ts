import { readFileSync } from "node:fs";
import { EventEmitter } from "node:events";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";

// Exercise the real scene helpers against a world clock with no canvas.
function load(name: string, deps: Record<string, unknown>) {
  const source = readFileSync(new URL("../src/game/" + name + ".ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const result: Record<string, any> = {};
  new Function("exports", "require", code)(result, (key: string) => deps[key]);
  return result;
}
const shared = {
  phaser: { default: { Scenes: { Events: { POST_UPDATE: "update", SHUTDOWN: "shutdown" } },
    GameObjects: { Events: { DESTROY: "destroy" } } } },
  "./presentation": {
    reducedMotion: (s: { reduced: boolean }) => s.reduced,
    reducedFlashes: (s: { flashes: boolean }) => s.flashes,
    decorativeTween() {},
  },
};
const { addIdleBreath, playActorAttention } = load("livingScene", { ...shared, "./actorLighting": {} });
const visual = () => {
  const shape = { setAngle: () => shape, setPosition: () => shape };
  return shape;
};
const { StepTrack, stageRealmFooting } = load("realmFooting", {
  ...shared, "./livingScene": { addSoftLocalLight: visual, addLocalGroundShadow: visual },
  "./wren": { beginWrenStride(actor: any, left: boolean, swim: boolean) {
    actor.steps.push([left, swim]);
    return () => actor.settles++;
  } },
});

await suite("Ground contact: distance controls alternate footprints, never idle breath or checkpoint jumps", () => {
  for (const frames of [4, 12, 24, 60, 120]) {
    const track = new StepTrack(0, 0);
    const marks = [];
    for (let i = 1; i <= frames; i++) {
      const contact = track.advance(i * 200 / frames, 0, true);
      if (contact?.foot) marks.push(contact.foot);
    }
    assertEqual(marks, [-1, 1, -1], "foot spacing is stable through frame-rate changes");
  }
  const t = new StepTrack(0, 0);
  assertEqual(t.advance(0, -6, true), null, "vertical bob does not step");
  assertEqual(t.advance(60, 0, true)?.foot, 0, "short travel waits for the first step");
  assertEqual(t.advance(50, 0, true), { facing: -1, foot: 0 }, "a reversal starts a new stride");
  assertEqual(t.advance(1024, 0, true), null, "teleport leaves no track");
  assertEqual(t.advance(1075, 0, false), null, "hidden movement does not leave a track");
  assertEqual(t.advance(1100, 0, true)?.foot, 0, "a hidden step is never deferred");
});

await suite("Ground contact: all five realms release step listeners and respect motion and flash settings", () => {
  for (const ground of ["water", "iron", "snow", "stone", "leaves"]) {
    const events = new EventEmitter();
    const body = Object.assign(new EventEmitter(), { x: 0, y: 660, depth: 2, alpha: 1, visible: true,
      setData() {}, addAt() {} });
    const actor = { steps: [], settles: 0 };
    let marks = 0, destroyed = 0;
    const scene = { events, reduced: false, flashes: false,
      add: { graphics() {
        marks++;
        const g: any = new Proxy({ destroy() { destroyed++; } }, { get: (o, key) => key === "destroy" ? o.destroy : () => g });
        return g;
      } },
      tweens: { add(options: any) { options.onComplete(); } },
    };
    const advance = (x: number, ms = 16) => { body.x = x; events.emit("update", 0, ms); };
    stageRealmFooting(scene, body, actor, ground);
    advance(100); advance(166); advance(170); advance(170, 80);
    assertEqual([marks, destroyed, actor.steps, actor.settles], [1, 1, [[false, ground === "water"]], 1],
      ground + " leaves one contact and settles after actual travel");
    scene.reduced = true;
    advance(75); advance(5);
    assertEqual(marks, 1, ground + " stays still in reduced motion");
    scene.reduced = false;
    scene.flashes = true;
    advance(50); advance(122);
    assertEqual(marks, ground === "iron" ? 1 : 2, "hot sparks respect reduced flashes");
    if (ground === "snow") body.emit("destroy");
    else events.emit("shutdown");
    assertEqual([events.listenerCount("update"), events.listenerCount("shutdown"), body.listenerCount("destroy")],
      [0, 0, 0], "no movement listeners survive " + ground);
  }
});

await suite("Stage motion: changing Etta's painting mid-breath cannot stretch her into the captions", () => {
  let tween: any;
  const scene = { scale: { width: 1920 }, tweens: { add(t: unknown) { return tween = t; } } };
  const etta = {
    scene, active: true, originY: 1, x: 520, y: 750, rotation: 0,
    sourceHeight: 640, scaleX: 280 / 640, scaleY: 280 / 640,
    getData: (key: string) => key === "livingSceneShadow",
    get displayHeight() { return this.scaleY * this.sourceHeight; },
    set displayHeight(value: number) { this.scaleY = value / this.sourceHeight; },
  };
  addIdleBreath(scene, etta, { dy: -3 });
  etta.sourceHeight = 1541;
  etta.scaleX = etta.scaleY = 280 / etta.sourceHeight;
  assert(!("scaleY" in tween) && !("y" in tween), "the tween owns only the rendered height");
  etta.displayHeight = tween.displayHeight;
  assert(etta.displayHeight > 280 && etta.displayHeight < 282, "large and small frames retain one height");
  playActorAttention(scene, etta, { towardX: 960 });
  const old = tween;
  old.targets.value = .5; old.onUpdate();
  assert(etta.rotation > 0 && etta.y === 750, "a planted nod turns toward the speaker");
  playActorAttention(scene, etta, { towardX: 200, bow: true });
  tween.targets.value = .5; tween.onUpdate(); old.onComplete();
  assert(etta.rotation < 0, "the latest bow cannot be cancelled by an old acknowledgement");
  tween.onComplete();
  assertEqual([etta.rotation, etta.y, etta.scaleX], [0, 750, 280 / 1541], "restoration keeps the current painting's registration");
});
