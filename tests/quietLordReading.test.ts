import { EventEmitter } from "node:events";
import { assert, assertEqual, suite } from "./_assert";
import { ChapterReading } from "../src/game/ui/chapterReading";
import { readRealmWhisper } from "../src/game/quietLordIntrusion";
import { chapterReadout, touchLayout } from "../src/game/ui/playReadout";
import { emptySave, SaveStore, type SaveState } from "../src/game/saveState";

// Use the real reader, save queue and touch page. Only the canvas primitives
// and the audio-bearing narrator are stand-ins.
function page() {
  const events = new EventEmitter();
  function draw() {
    const shape: any = new Proxy({ width: 150, height: 28 }, {
      get: (target, key) => Reflect.get(target, key) ?? (() => shape),
    });
    return shape;
  }
  const scene = {
    events, scale: { width: 1920, height: 1080 }, data: new Map(),
    add: { graphics: draw, text: draw }, time: { now: 0 },
  };
  const reader = new ChapterReading(scene as any, 316);
  let next = 0, replay = 0, line = "", byline: string | null | undefined;
  const narrator = {
    isWhisper: false,
    sayRaw(text: string, opts: {speakerName?: string | null; whisper?: boolean} = {}) {
      line = text;
      byline = opts.speakerName;
      this.isWhisper = !!opts.whisper;
    },
    replay: () => { replay++; },
    currentText: () => line,
    speaker: () => byline,
  };
  const read = (realm: Parameters<typeof readRealmWhisper>[0], store: SaveStore) => {
    readRealmWhisper(realm, store, narrator, reader, () => next++);
  };
  const key = (key: string, extra = {}) =>
    reader.handleKey({ key, preventDefault() {}, ...extra } as KeyboardEvent);
  return {
    read, reader, key, events, time: scene.time, counts: () => [next, replay],
    view: () => chapterReadout(null, narrator as unknown as Parameters<typeof chapterReadout>[1], reader),
  };
}

const passages = [
  ["winter-mountain", "WinterMountainScene", "fork1", "i have been listening from the cold."],
  ["sunken-bell", "SunkenBellScene", "choir", "the silence answers."],
  ["clockwork-forge", "ClockworkForgeScene", "wave2", "THE BRASS REMEMBERS A DIFFERENT NAME."],
  ["sky-island", "SkyIslandScene", "temple", "every page goes blank."],
  ["haunted-wood", "HauntedWoodScene", "crossroads2", "we are all going quiet."],
] as const;
await suite("Quiet Lord • all five lines wait for a fresh Continue, leaving Pause and Read again available", () => {
  for (const [realm, scene, step, line] of passages) {
    const save = emptySave();
    save.typewriterAwakened = true;
    save.checkpoint = { scene, step, data: {} };
    const store = new SaveStore({ load: async () => null, save: async () => {} }, save);
    const f = page();
    f.read(realm, store);
    const ui = f.view();
    assertEqual([ui.speaker, ui.caption, ui.whisper, ui.reading, ui.words], ["The Quiet Lord", line, true, "replay", []],
      "the touch page shows the full original sentence with no live targets");
    assertEqual(touchLayout(ui, false, false), "story", "the reading buttons replace the alphabet");
    f.key("Enter");
    f.time.now = 60_000;
    f.key(" ", { repeat: true }); f.key("Enter", { metaKey: true }); f.key("a");
    assert(!f.key("Escape"), "pause can interrupt a whisper");
    f.key("r"); f.key("R");
    assertEqual(f.counts(), [0, 2], "idle time, early input, held keys and replay cannot start the encounter");
    assertEqual(store.get().realms[realm], undefined, "no progress or acknowledgement created by reading");
    f.events.emit("shutdown");
    assert(!f.key("Enter") && !f.reader.prompt(), "shutdown releases the reader without consuming the line");
    assertEqual(f.counts(), [0, 2], "a closed scene cannot start an encounter");
  }
});

await suite("Quiet Lord • acknowledgement saves with the encounter, leaving entry resources and choices intact", async () => {
  for (const [realm, scene, step] of passages) {
    for (const fresh of [true, false]) {
      const save = emptySave();
      save.typewriterAwakened = true;
      save.checkpoint = { scene, step, data: { index: 1, statsSoul: 78.5, candles: 2 } };
      const progress = { cleared: false, choices: { trail: "quiet" }, quietLordFragmentRevealed: false };
      if (!fresh) save.realms[realm] = progress;
      const writes: SaveState[] = [];
      const backend = { load: async () => writes.at(-1) ?? save, save: async (s: SaveState) => { writes.push(s); } };
      const store = await SaveStore.load(backend);
      const f = page();
      f.read(realm, store);
      f.time.now = 500;
      f.key(fresh ? "Enter" : " ");
      assert(!f.key("Enter"), "the next key belongs to the new scene action");
      assertEqual(f.counts(), [1, 0], "Continue releases the encounter only once");
      await new Promise<void>(resolve => queueMicrotask(() => queueMicrotask(resolve)));
      assertEqual(writes.length, 1, "local acknowledgement does not wait on the typing debounce");
      assertEqual(writes[0].checkpoint, save.checkpoint, "no step or resource change");
      assertEqual(writes[0].realms[realm], { ...(fresh ? {cleared: false, choices: {}} : progress), quietLordIntruded: true },
        "acknowledging a line records only that flag");
      const resumed = page();
      resumed.read(realm, await SaveStore.load(backend));
      assertEqual([resumed.reader.prompt(), ...resumed.counts()], [undefined, 1, 0],
        "a saved whisper never returns on encounter restart");
      await store.flush();
      assertEqual(writes.length, 1, "no second delayed save");
    }
  }
});
