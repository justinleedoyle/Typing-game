import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";
import { emptySave, SaveStore, type SaveState } from "../src/game/saveState";
import { TypingInputController, type WordTarget } from "../src/game/typingInput";

// Use the actual opening choices, registration, input controller and autosave.
// Capture the exit animation separately to test an immediate interruption.
const url = new URL("../src/scenes/OpeningScene.ts", import.meta.url);
const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
const methods = source.statements.find(ts.isClassDeclaration)!.members
  .filter(member => ts.isMethodDeclaration(member) && ["beat2_5", "beat4", "beat5", "beat8", "makeStudyTarget", "checkpoint"].includes(member.name.getText(source)));
const code = ts.transpileModule("class Opening {\n" + methods.map(m => m.getText(source)).join("\n") + "\n}",
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const noop = () => {};
const point = { x: 20, y: 40 };

function fixture() {
  const exits: (() => void)[] = [], timers: (() => void)[] = [], writes: SaveState[] = [];
  class Target implements WordTarget {
    cursor = 0; destroyed = false;
    constructor(readonly opts: any) {}
    remaining() { return this.opts.word.toLowerCase().slice(this.cursor); }
    isComplete() { return this.cursor === this.opts.word.length; }
    advance() { this.cursor++; this.opts.onAdvance?.(); }
    reverse() { return !!this.cursor && --this.cursor >= 0; }
    resetCursor() { this.cursor = 0; }
    miss() {} setCandidate() {} setDimmed() {}
    onClaim() { this.opts.onClaim?.(); }
    onRelease() { this.cursor = 0; }
    onComplete() { this.opts.onSettled?.(); exits.push(this.opts.onComplete); }
    destroy() { this.destroyed = true; }
  }
  const bindings = {
    IDENTITY_CHOICE_TARGET: point, IDENTITY_CARD_OFFSET_X: 10, NAME_TARGET: point,
    TYPEWRITER_TARGET: point, PORTAL_TARGET: point, STUDY_RESPONSE: {}, PALETTE_HEX: {},
    TextWordTarget: Target, playChime: noop,
  };
  const Opening = new Function(...Object.keys(bindings), code + ";return Opening;")(...Object.values(bindings));
  const store = new SaveStore({ load: async () => null, save: async value => { writes.push(value); } }, emptySave(), { saveDelayMs: 60_000 });
  const input = new TypingInputController(store);
  const scene = Object.assign(new Opening(), {
    store, typingInput: input, wrenGender: null, narration: { clear: noop, say: noop }, setNarrator: noop,
    drawIdentityChoiceCards: noop, clearIdentityChoiceCards: noop, clearStudyWordAnchors: noop, playStudyPulse: noop,
    playStudyTypingPulse: noop, playStudyClaimPulse: noop, playStudyClaimLine: noop, attachStudyWordAnchor: () => noop,
    stageStudyTarget: (t: Target) => assert(!t.destroyed, "never stage a retired option"),
    time: { delayedCall: (_: number, fn: () => void) => timers.push(fn) },
  });
  return { scene, writes, exits, timers, store, type: (word: string) => { for (const key of word) input.handleChar(key); } };
}
await suite("Opening: a sibling choice survives an immediate reload and cannot be reversed during its fade", async () => {
  for (const gender of ["boy", "girl"]) {
    const f = fixture();
    f.scene.beat2_5();
    f.type(gender.slice(0, -1));
    assertEqual(f.store.get().wrenGender, null, "unfinished choice stays open");
    f.type(gender.at(-1)!);
    f.type(gender === "boy" ? "girl" : "boy");
    f.timers.shift()!();
    await new Promise(resolve => setTimeout(resolve, 0));
    assertEqual(f.exits.length, 1, "no second animation queued");
    assertEqual(f.writes.length, 1, "one write before typing debounce and animation");
    assertEqual([f.writes[0].wrenGender, f.writes[0].checkpoint?.step], [gender, "sibling"], "reload at chosen sibling");
    f.exits[0]();
    assertEqual(f.timers.length, 1, "only one sibling reveal");
    await f.store.flush();
  }
});
await suite("Opening: name, typewriter and first arch settle on the actual final letter", async () => {
  for (const [method, word, step] of [["beat4", "Wren", "typewriter"], ["beat5", "Bjarn", "almanac"], ["beat8", "Winter Mountain", "farewell"]]) {
    const f = fixture();
    f.scene[method](); f.type(word);
    await new Promise(resolve => setTimeout(resolve, 0));
    assertEqual(f.writes[0].checkpoint?.step, step, "save without a frame or an explicit flush");
    assertEqual(f.exits.length, 1, "one visual response still pending");
    await f.store.flush();
  }
});
