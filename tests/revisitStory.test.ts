import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";
import { resolveRealmFork } from "../src/game/realmChoices";
import { MEMORY_HOLD_MS, rememberWords } from "../src/game/revisitMemory";
import { chapterReadout } from "../src/game/ui/playReadout";

const url = new URL("../src/scenes/SkyIslandScene.ts", import.meta.url);
const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
const owner = source.statements.find(ts.isClassDeclaration)!;
const method = owner.members.find(value => value.name?.getText(source) === "startRevisit")!;
const code = ts.transpileModule(`class Sky { ${method.getText(source)} }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const Sky = new Function("playPortalArrivalWake", "resolveRealmFork", `${code}; return Sky;`)(() => {}, resolveRealmFork);

await suite("Sky revisit: each saved ending keeps its island outcome and leaves progress unchanged", () => {
  for (const fork2 of ["answer-kindly", "cut-tether"] as const) {
    const state = Object.freeze({
      realms: Object.freeze({ "sky-island": Object.freeze({ cleared: true, choices: Object.freeze({ fork2 }) }) }),
      satchel: Object.freeze(fork2 === "answer-kindly" ? ["wind-phrase"] : ["tether-cord", "untethered-wind"]),
    });
    const before = JSON.stringify(state);
    const s = new Sky();
    let caption = "";
    let objective = "";
    const gates: Array<() => void> = [];
    const memories: string[][] = [];
    Object.assign(s, {
      stageSkyRevisitAftermath() {}, wrenContainer: {}, store: { get: () => state },
      setNarrator: (line: string) => { caption = line; },
      band: { setObjective: (line: string) => { objective = line; } },
      readThen: (next: () => void) => gates.push(next),
      deliverRevisitPassage: (words: string[]) => memories.push(words),
    });
    s.startRevisit();
    if (fork2 === "answer-kindly") {
      assert(caption.includes("lit summit"), "kind answer recalls an intact, lit island");
      assert(!caption.includes("where the island was"), "kind answer cannot imply the island disappeared");
    } else {
      assert(caption.includes("island is higher"), "cut tether keeps its distinct open-sky outcome");
    }
    assertEqual(gates.length, 1, "revisit caption remains held for deliberate reading");
    assertEqual(memories.length, 0, "the memory does not start before Continue");
    gates[0]();
    assertEqual(memories, [fork2 === "answer-kindly" ? ["the", "lanterns", "hold", "the", "dark"]
      : ["the", "sky", "is", "wide", "and", "open"]], "existing typed memory words and route stay unchanged");
    assert(objective.includes("bell memory") === false && objective.includes("sky memory"), "revisit retains its Sky return task");
    assertEqual(JSON.stringify(state), before, "revisiting cannot change the saved choice, rewards, or completion");
  }
});

await suite("Revisits: only the finished memory lingers, with the last mark still in the painting", () => {
  for (const realm of ["WinterMountain", "SunkenBell", "ClockworkForge", "SkyIsland", "HauntedWood"]) {
    const path = new URL(`../src/scenes/${realm}Scene.ts`, import.meta.url);
    const file = ts.createSourceFile(path.pathname, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
    const method = file.statements.find(ts.isClassDeclaration)!.members
      .find(value => value.name?.getText(file) === "deliverRevisitPassage")!;
    const code = ts.transpileModule(`class Scene { ${method.getText(file)} }`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const noop = () => {};
    const bindings = {
      MEMORY_HOLD_MS, rememberWords, playChime: noop, listenToSpeaker: noop, playWrenAction: noop,
      Phaser: { Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: "fade" } } } },
    };
    const Scene = new Function(...Object.keys(bindings), code + "; return Scene;")(...Object.values(bindings));
    const timers: { ms: number; callback: () => void }[] = [];
    type Target = { word: string; onSettled(): void; onComplete(): void };
    const activeTargets: Target[] = [];
    let anchor = false, mark = -1, caption = "", fades = 0;
    const position = () => ({ x: 500, y: 555 });
    const scene = Object.assign(new Scene(), {
      activeTargets, scale: { width: 1920 }, makeWord: (target: Target) => target,
      registerActiveTarget: (target: Target) => activeTargets.push(target),
      clearActiveTargets: () => { activeTargets.length = 0; }, typingInput: { unregister: noop },
      showRevisitMemoryCue: (idx: number) => { mark = idx; return noop; },
      attachRevisitMemoryWordAnchor: () => { anchor = true; },
      releaseRevisitMemoryWordAnchor: () => { anchor = false; },
      dismissRevisitMemoryCue: () => { mark = -1; },
      revisitMemoryWordPosition: position, revisitMemoryCuePosition: position,
      setNarrator: (line: string) => { caption = line; },
      narration: { currentText: () => caption, speaker: noop },
      band: {
        returningToLibrary: false, interlude: undefined as string | undefined, currentTask: noop,
        setObjective() { this.interlude = undefined; }, // The real task strip clears the interlude.
      },
      time: { delayedCall: (ms: number, callback: () => void) => timers.push({ ms, callback }) },
      cameras: { main: { fadeOut: () => { fades++; }, once: noop } },
    });
    scene.deliverRevisitPassage(["fall", "still"]);
    for (const word of ["fall", "still"]) {
      const target = activeTargets[0]!;
      assertEqual(target.word, word, `${realm} offers the expected word`);
      target.onSettled();
      if (word === "still") {
        const touch = chapterReadout(null, scene.narration, undefined, scene.band);
        assertEqual([touch.caption, touch.presentation], ["fall still", "story"], `${realm} closes the keys on the final letter`);
      }
      target.onComplete();
      let elapsed = 320; // Normal word exit between the last keystroke and onComplete.
      while (timers.length && !scene.band.returningToLibrary) {
        const timer = timers.shift()!;
        elapsed += timer.ms;
        timer.callback();
      }
      if (word === "fall") {
        assert(elapsed <= 700 && activeTargets.length === 1, `${realm} adds no pause before the next word`);
        continue;
      }
      const touch = chapterReadout(null, scene.narration, undefined, scene.band);
      assertEqual([caption, touch.caption, touch.presentation, activeTargets.length, fades, timers.length],
        ["fall still", "fall still", "story", 0, 0, 1], `${realm} holds the whole line on desktop and touch`);
      const held = timers.shift()!;
      assert(elapsed + held.ms >= 2800 && elapsed + held.ms <= 3500, `${realm} allows about three seconds to look up`);
      if (realm === "WinterMountain" || realm === "SunkenBell") {
        assertEqual([mark, anchor], [1, false], `${realm} keeps the final trace without the typing guide`);
      }
      held.callback();
      assertEqual(fades, 1, `${realm} still returns automatically`);
    }
  }
});
