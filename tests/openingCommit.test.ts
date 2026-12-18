import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";
import { emptySave, SaveStore, type SaveState } from "../src/game/saveState";
import { TypingInputController, type WordTarget } from "../src/game/typingInput";
import { TextWordTarget } from "../src/game/wordTarget";

// Use the actual opening choices, registration, input controller and autosave.
// Capture the exit animation separately to test an immediate interruption.
const url = new URL("../src/scenes/OpeningScene.ts", import.meta.url);
const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
const methods = source.statements.find(ts.isClassDeclaration)!.members
  .filter(member => ts.isMethodDeclaration(member) && ["beat2_5", "beat4", "beat5", "beat8", "makeStudyTarget", "clearIdentityChoiceCards", "checkpoint"].includes(member.name.getText(source)));
const code = ts.transpileModule("class Opening {\n" + methods.map(m => m.getText(source)).join("\n") + "\n}",
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const noop = () => {};
const point = { x: 20, y: 40 };

await suite("Opening: both names follow the roller, including edits, camera drift and shutdown", () => {
  const path = new URL("../src/game/studyResponse.ts", import.meta.url);
  const study = ts.createSourceFile(path.pathname, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
  const body = study.statements.find(ts.isClassDeclaration)!.members
    .filter(member => ts.isMethodDeclaration(member) &&
      ["bindPaperWord", "releasePaperWord", "alignPaperWord", "paperEdge"].includes(member.name.getText(study)))
    .map(m => m.getText(study)).join("\n");
  const page = ts.transpileModule(`class Page { ${body} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Page = new Function(page + "; return Page;")();
  const handlers = new Map<string, () => void>();
  const on = (name: string, fn: () => void, self: unknown) => handlers.set(name, fn.bind(self));
  const painting = { x: 0, y: 0, scaleX: 1920 / 1672, scaleY: 1080 / 941 };
  const sheet = Object.assign(new Page(), {
    painting, letters: 0, scene: { events: { on, once: on, off: (name: string) => handlers.delete(name) } },
  });
  let x = 0, y = 0;
  sheet.bindPaperWord({ setAnchorX(next: number) { x = next; }, setAnchorY(next: number) { y = next; } });
  const type = (n: number) => { sheet.letters = n; handlers.get("postupdate")!(); return [x, y]; };
  const first = type(4);
  assert(first[1] > type(5)[1] + 16, "Bjarn's first key moves the label up with the first printed line");
  assertEqual(type(4), first, "erasing the new line reverses that feed");
  painting.x = -5; painting.y = -3;
  assertEqual(type(4), [first[0] - 5, first[1] - 3], "the label tracks the painted paper even while the player waits");
  handlers.get("shutdown")!();
  assertEqual(handlers.size, 0, "leaving the study removes the follow callback");
});

function fixture() {
  const impressions: string[] = [];
  const exits: (() => void)[] = [], timers: (() => void)[] = [], writes: SaveState[] = [];
  const cards = ["boy", "girl"].map(name => ({
    name, scene: true, interactive: true, ink: "",
    disableInteractive() { this.interactive = false; },
    destroy() { this.scene = false; },
    add(text: string) { this.ink = text; },
  }));
  const fades: { targets: typeof cards[number]; delay: number; duration: number; onComplete(): void }[] = [];
  class Target implements WordTarget {
    cursor = 0; destroyed = false;
    constructor(readonly opts: any) {}
    remaining() { return this.opts.word.toLowerCase().slice(this.cursor); }
    isComplete() { return this.cursor === this.opts.word.length; }
    get complete() { return this.isComplete(); }
    get typedText() { return this.opts.word.slice(0, this.cursor); }
    leaveInkOn = TextWordTarget.prototype.leaveInkOn;
    advance() { this.cursor++; this.opts.onProgress?.(this.cursor, this.opts.word.length); }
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
    PORTAL_TARGET: point,
    TextWordTarget: Target, playChime: noop,
  };
  const Opening = new Function(...Object.keys(bindings), code + ";return Opening;")(...Object.values(bindings));
  const store = new SaveStore({ load: async () => null, save: async value => { writes.push(value); } }, emptySave(), { saveDelayMs: 60_000 });
  const input = new TypingInputController(store);
  const scene = Object.assign(new Opening(), {
    store, typingInput: input, wrenGender: null, narration: { clear: noop, say: noop }, setNarrator: noop,
    showOpeningWren: noop, drawIdentityChoiceCards: noop, identityChoiceCards: cards,
    tweens: { killTweensOf: noop, add: (fade: typeof fades[number]) => fades.push(fade) },
    study: {
      progress: (word: string, cursor: number) => impressions.push(word.slice(0, cursor)),
      bindPaperWord(target: Target) { assert(["Wren", "Bjarn"].includes(target.opts.word), "only the names move with the roller"); },
      releasePaperWord: noop,
    },
    stageStudyTarget(t: Target) {
      assert(!t.destroyed, "never stage a retired option");
      assert(t.opts.fixedToProp, "the ink stays on the study's stationery while the page responds");
    },
    time: { delayedCall: (_: number, fn: () => void) => timers.push(fn) },
  });
  return { scene, impressions, writes, exits, timers, fades, store, type: (word: string) => { for (const key of word) input.handleChar(key); } };
}
await suite("Opening: a sibling choice survives an immediate reload and cannot be reversed during its fade", async () => {
  for (const gender of ["boy", "girl"]) {
    const f = fixture();
    f.scene.beat2_5();
    f.type(gender.slice(0, -1));
    assertEqual(f.store.get().wrenGender, null, "unfinished choice stays open");
    f.type(gender.at(-1)!);
    f.type(gender === "boy" ? "girl" : "boy");
    const signed = f.fades.find(fade => fade.targets.name === gender)!;
    const other = f.fades.find(fade => fade.targets.name !== gender)!;
    assertEqual([signed.targets.ink, other.targets.ink], [gender, ""], "only the chosen card keeps the finished word");
    assert(!f.scene.typingInput.hasLiveTarget() && f.fades.every(fade => !fade.targets.interactive),
      "the held ink and both papers are already out of play");
    assert(signed.delay > other.duration && signed.delay + signed.duration <= 320 + 700,
      "the ink lingers alone within the original word exit and sibling entrance");
    other.onComplete();
    assert(signed.targets.scene && !other.targets.scene, "only the signed paper is left on the shelf");
    assertEqual(f.timers.length, 0, "the two choices appear together without a late label over the shelf");
    await new Promise(resolve => setTimeout(resolve, 0));
    assertEqual(f.exits.length, 1, "no second animation queued");
    assertEqual(f.writes.length, 1, "one write before typing debounce and animation");
    assertEqual([f.writes[0].wrenGender, f.writes[0].checkpoint?.step], [gender, "sibling"], "reload at chosen sibling");
    f.exits[0]();
    assertEqual(f.timers.length, 1, "only one sibling reveal");
    signed.onComplete();
    assert(!signed.targets.scene && f.timers.length === 1, "the paper fades without driving progression");
    await f.store.flush();
  }
});
await suite("Opening: name, typewriter and first arch settle on the actual final letter", async () => {
  for (const [method, word, step] of [["beat4", "Wren", "typewriter"], ["beat5", "Bjarn", "almanac"], ["beat8", "wake", "farewell"]]) {
    const f = fixture();
    f.scene[method](); f.type(word.slice(0, -1));
    assertEqual(f.impressions, Array.from(word.slice(0, -1), (_, i) => word.slice(0, i + 1)), "the study answers each letter");
    assertEqual(f.exits, [], "ink alone does not advance the story");
    f.type(word.at(-1)!);
    assertEqual(f.impressions.at(-1), word, "final mark before the exit");
    await new Promise(resolve => setTimeout(resolve, 0));
    assertEqual(f.writes[0].checkpoint?.step, step, "save without a frame or an explicit flush");
    assertEqual(f.exits.length, 1, "one visual response still pending");
    await f.store.flush();
  }
});
