import { readFileSync } from "node:fs";
import ts from "typescript";
import { SaveStore, type SaveState } from "../src/game/saveState";
import { TypingInputController } from "../src/game/typingInput";
import { assert, assertEqual } from "./_assert";

// Use the actual word dispatcher, so the 320ms exit and final-letter bookkeeping
// cannot collapse into a single callback in these checkpoint tests.
const source = ts.createSourceFile("wordTarget.ts", readFileSync(new URL("../src/game/wordTarget.ts", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
const owner = source.statements.find(ts.isClassDeclaration)!;
const methods = ["remaining", "isComplete", "moveCursor", "advance", "reverse", "onComplete"].map(name =>
  owner.members.find(member => member.name?.getText(source) === name)!.getText(source));
const script = ts.transpileModule(`class Word { ${methods.join("\n")} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
const noop = () => {};
const Word = new Function("playWordCompleteBurst", "PALETTE_HEX", script.outputText + ";return Word;")(noop, { brass: 1 });

export function choiceInput(scene: any, gates: Array<() => void>, saved: SaveState) {
  let persisted = JSON.stringify(saved);
  const backend = {
    load: async () => JSON.parse(persisted),
    save: async (state: SaveState) => { persisted = JSON.stringify(state); },
  };
  const store = new SaveStore(backend, saved, { saveDelayMs: 60_000 });
  const input = new TypingInputController(store);
  const exits: any[] = [], landings: Array<() => void> = [];
  const word = (opts: any) => Object.assign(new Word(), {
    opts, word: opts.word, cursor: 0, complete: false, container: { x: opts.x, y: opts.y },
    playEntryWake: noop, playIdleFloat: noop, playBannerWake: noop, relayout: noop, setDimmed: noop,
    onClaim: noop, onRelease: noop, miss: noop, destroyed: false,
    destroy() { this.destroyed = true; },
    visibleWord() { return { choice: this.opts.choice, typed: this.word.slice(0, this.cursor), remaining: this.remaining() }; },
  });
  const proto = Object.getPrototypeOf(scene);
  let pauses = 0;
  Object.assign(scene, {
    typingInput: input, registerActiveTarget: proto.registerActiveTarget, clearActiveTargets: proto.clearActiveTargets,
    reading: { show: scene.readThen, handleKey: () => gates.length > 0 }, readThen: proto.readThen,
    chapterMenu: { handleKey(event: KeyboardEvent) { if (event.key !== "Escape") return false; pauses++; return true; } },
    makeEttaWord: word, makeEttaBookWord: word, makeLanternMothWord: word, makeWispCatWord: word,
    makeGhostKingWord: word, makeWoodForkWord: (_body: unknown, opts: any) => word(opts),
    makeSkyForkWord: (_body: unknown, opts: any) => word(opts), makeWord: word,
    settleLanternMothOnWren: (next: () => void) => landings.push(next),
    settleWispCatByWren: (next: () => void) => landings.push(next),
  });
  scene.init({ store });
  const add = scene.tweens.add;
  scene.tweens.add = (config: any) => config.duration === 320 ? exits.push(config) : add?.(config);
  const key = (key: string) => scene.onKeyDown({ key, preventDefault: noop });
  const type = (text: string) => { for (const char of text) key(char); };
  return {
    key, type, input, store, exits,
    async choose(answer: string) {
      const options = [...scene.activeTargets];
      const winner = options.find(t => t.word === answer), other = options.find(t => t.word !== answer);
      assert(winner && other && input.visibleWords().length === 2, answer + ": both answers are registered");
      await store.flush();
      const before = store.get().checkpoint;
      type(answer.slice(0, -1));
      assertEqual(store.get().checkpoint, before, answer + ": a prefix does not commit a branch");
      type(answer.slice(-1));
      assertEqual([exits.length, gates.length, winner.destroyed, other.destroyed], [1, 0, false, true], answer + ": only the winner remains for its exit");
      assertEqual([input.hasPendingInput(), input.visibleWords(), scene.activeTargets.length], [false, [], 0], answer + ": competing input is retired");
      const committed = structuredClone(store.get());
      assertEqual(committed.checkpoint?.data.statsHits, "1".repeat(answer.length), answer + ": checkpoint includes the last letter");
      type(other.word + " xyz"); key("Enter"); key("Backspace"); key("Escape");
      other.opts.onSettled(); other.opts.onComplete();
      assertEqual([pauses, exits.length, gates.length, other.cursor], [1, 1, 0, 0], answer + ": pause remains accessible and stale callbacks cannot switch paths");
      assertEqual(store.get(), committed, answer + ": extra input has no cost or reward");
      // No explicit flush after the final letter. Read what an immediate
      // restart would actually find before the winner's animation finishes.
      await new Promise<void>(resolve => setImmediate(resolve));
      const restored = await SaveStore.load(backend);
      assertEqual(restored.get().checkpoint, committed.checkpoint, answer + ": the chosen checkpoint reached the backend before the visual exit");
      exits[0].onComplete();
      if (landings.length) {
        type(other.word + " "); key("Enter");
        assertEqual(gates.length, 0, answer + ": presentation waits for the companion to land");
        landings.shift()!();
      }
      assertEqual([winner.destroyed, gates.length, scene.pendingChoice], [true, 1, null], answer + ": one held response releases the input lock");
      assertEqual(store.get(), committed, answer + ": the exit and landing do not rewrite the choice");
      return structuredClone(restored.get()) as SaveState;
    },
  };
}
