import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";
import { ChapterReading } from "../src/game/ui/chapterReading";
import { SERIF } from "../src/game/palette";

// Keep the real inscription and reading lifecycle. Supply an inert drawing
// surface, a controllable fade clock and a silent stand-in for Web Audio.
const code = ts.transpileModule(readFileSync("src/game/quietLordIntrusion.ts", "utf8"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
function setup(touch = true) {
  const events = new EventEmitter(), drawings: any[] = [], timers: any[] = [], tweens: any[] = [];
  let sounds = 0, done = 0, killed = 0;
  function draw(x = 0, y = 0, value = "", style = { fontSize: "0" }) {
    const size = parseFloat(style.fontSize), width = value.length * size * .65;
    const surface: any = new Proxy({
      x, y, width, height: size * 1.2, scaleY: 1, destroyed: 0,
      get displayHeight() { return this.height * this.scaleY; },
      setScale(scale: number) { this.scaleY = scale; return this; },
      setX(px: number) { this.x = px; return this; },
      setPosition(px: number, py: number) { this.x = px; this.y = py; return this; },
      fillRoundedRect(left: number, top: number, w: number, h: number) {
        Object.assign(this, { left: this.x + left, top: this.y + top, right: this.x + left + w, bottom: this.y + top + h });
        return this;
      },
      destroy() { this.destroyed++; },
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => surface) });
    drawings.push(surface);
    return surface;
  }
  const scene = {
    events, scale: { width: 1920, height: 1080, displaySize: { width: 360 } },
    data: new Map(), add: { graphics: draw, text: draw },
    time: { now: 0, delayedCall(ms: number, fire: () => void) {
      const timer = { ms, fire, removed: false, remove() { this.removed = true; } };
      timers.push(timer);
      return timer;
    } },
    tweens: { add(tween: unknown) { tweens.push(tween); }, killTweensOf(objects: unknown[]) { killed += objects.length; } },
  };
  const reader = new ChapterReading(scene as any, 316);
  drawings.length = 0;
  const modules = {
    "../mobileInput": { screenKeysChosen: () => touch },
    "../audio/quietLordSting": { playQuietLordIntrusionSting: () => sounds++ },
    "./ui/chapterReading": { ChapterReading }, "./palette": { SERIF },
  };
  const api: any = {};
  new Function("require", "exports", code)((id: keyof typeof modules) => modules[id], api);
  const whisper = (x: number) => api.playQuietLordIntrusion(scene, {
    x, y: 433, text: "THE BRASS REMEMBERS A DIFFERENT NAME.", onDone: () => done++,
  });
  return { events, drawings, timers, tweens, whisper, read: () => reader.show(() => {}, null),
    counts: () => [sounds, done, killed] };
}

await suite("Quiet Lord • keep the whole whisper above touch targets, including at both edges", () => {
  for (const x of [260, 1660]) {
    const f = setup();
    f.whisper(x);
    const [, line, speaker, scar, stroke] = f.drawings;
    assert(scar.left >= 0 && scar.right <= 1920 && scar.top >= 0 && scar.bottom < 320, "scar fits the upper lane");
    assert(line.x === scar.x && speaker.x === line.x && stroke.x > scar.left, "words, speaker and stroke stay together");
    assert(line.displayHeight * 360 / 1920 > 14, "long line remains legible on a phone");
    f.events.emit(ChapterReading.STATE_CHANGED);
    assertEqual(f.counts(), [1, 0, 0], "no reading page yet");
    f.read();
    assert(f.timers[0].removed && f.drawings.every(d => d.destroyed === 1), "the whole effect leaves before dialogue");
    assertEqual(f.counts(), [1, 1, 5], "all five parts stop together");
    assertEqual(f.events.listenerCount(ChapterReading.STATE_CHANGED), 0, "no stale reader hook");
  }
});

await suite("Quiet Lord • delayed and fading whispers cannot compete with a new speaker", () => {
  const late = setup();
  late.read(); late.whisper(950);
  assertEqual(late.counts(), [0, 1, 0], "already reading, so skip both audio and animation");
  assertEqual(late.timers.length, 0, "no deferred fade");
  for (const end of ["fade", "read", "shutdown"]) {
    const f = setup(false);
    f.whisper(960);
    assertEqual(f.drawings[1].y, 433, "keep the original desktop position");
    assertEqual(f.timers[0].ms, 1920, "unchanged hold timing");
    f.timers[0].fire();
    const fade = f.tweens.at(-1);
    assertEqual(fade.duration, 480, "unchanged fade");
    if (end === "read") f.read();
    if (end === "shutdown") f.events.emit("shutdown");
    fade.onComplete();
    assertEqual(f.counts(), [1, end === "shutdown" ? 0 : 1, end === "read" ? 5 : 0], "a late fade cannot complete twice or after shutdown");
    assertEqual(f.events.listenerCount(ChapterReading.STATE_CHANGED), 0, "listener always released");
  }
});
