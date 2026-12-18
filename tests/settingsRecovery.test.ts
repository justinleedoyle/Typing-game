import { readFileSync } from "node:fs";
import ts from "typescript";
import { emptySave, SaveConflictError, SaveReloadRequiredError, SaveStore } from "../src/game/saveState";
import { resetSave } from "../src/game/resetSave";
import { SceneRunGuard } from "../src/game/sceneRunGuard";
import { TypingInputController } from "../src/game/typingInput";
import { navigationAction } from "../src/game/ui/navigationPolicy";
import { assert, assertEqual, suite } from "./_assert";

// Exercise the scene's own actions, input, lifetime guard and persistence.
// Keep a completed banner's callback even when Escape destroys that banner.
const path = new URL("../src/scenes/SettingsScene.ts", import.meta.url);
const source = ts.createSourceFile(path.pathname, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
const scene = source.statements.find(ts.isClassDeclaration)!;
const methods = ["settleAction", "clearMenu", "handleReset", "performReset", "cancelReset",
  "showSaveChoice", "onKeyDown", "playReadout"].map(name =>
    scene.members.find(node => node.name?.getText(source) === name)!.getText(source));
const code = ts.transpileModule("class Settings { " + methods.join("\n") + " }", {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture() {
  const noop = () => {};
  const pending: (() => void)[] = [], started: string[] = [], written: string[] = [];
  let failure: Error | null = null, resets = 0;
  class Banner {
    cursor = 0;
    constructor(readonly opts: any) {}
    isComplete() { return this.cursor === this.opts.word.length; }
    remaining() { return this.opts.word.slice(this.cursor); }
    visibleWord() { return { typed: this.opts.word.slice(0, this.cursor), remaining: this.remaining(), choice: this.opts.choice }; }
    advance() { this.cursor++; }
    reverse() { return false; }
    resetCursor() { this.cursor = 0; }
    onRelease() { this.resetCursor(); }
    onComplete() { this.opts.onSettled?.(); pending.push(this.opts.onComplete); }
    onClaim() {} miss() {} setDimmed() {} setCandidate() {}
    playEntryWake() {} playIdleFloat() {} destroy() {}
  }
  const globals = {
    difficultyLabel: (value: string) => value,
    navigationAction, SaveConflictError, SaveReloadRequiredError, TextWordTarget: Banner,
    playClack: noop, setAudioLevel: noop, playChime: noop, RESET_ACTION_Y: 562,
    Phaser: { Cameras: { Scene2D: { Events: { FADE_OUT_COMPLETE: "fade" } } } },
    resetSave: (value: SaveStore) => { resets++; resetSave(value); },
  };
  const initial = emptySave("Wren");
  initial.typewriterAwakened = true;
  initial.realms["winter-mountain"] = { cleared: true, choices: { fork2: "bury" } };
  const store = new SaveStore({ load: async () => null, save: async state => {
    if (failure) throw failure;
    written.push(state.runId);
  } }, initial, { saveDelayMs: 60_000 });
  const Settings = new Function(...Object.keys(globals), code + "; return Settings;")(...Object.values(globals));
  const s = new Settings();
  Object.assign(s, {
    store, run: new SceneRunGuard(), scale: { width: 1920 }, typingInput: new TypingInputController(store),
    menuAnchorReleases: [], menuTargets: [], rowTexts: [], clearFocusMarks: noop, drawResetConfirmPanel: noop,
    attachResetTargetAnchor: noop, renderMenu: () => s.clearMenu(),
    narrator: { text: "", setInteractive: noop }, setNarrator: (text: string) => { s.narrator.text = text; },
    cameras: { main: { fadeOut: noop, once: (_event: string, complete: () => void) => complete() } },
    scene: { start: (name: string) => started.push(name) },
  });
  s.run.begin();
  s.handleReset();
  const key = (key: string, repeat = false) => s.onKeyDown({ key, repeat, preventDefault: noop });
  const type = (word: string) => { for (const ch of word) key(ch); };
  const settle = async () => {
    pending.shift()!();
    for (let i = 0; i < 14; i++) await Promise.resolve();
  };
  return { s, key, type, settle, store, written, started, pending, Banner, resets: () => resets,
    fail: (error: Error | null) => { failure = error; } };
}

await suite("Settings on screen: distinguish the Back key, a partial command and the erase decision", async () => {
  const f = fixture();
  const view = () => f.s.playReadout();
  assertEqual(view().words.map((word: any) => [word.remaining, word.choice]), [["confirm", true], ["back", true]],
    "both choices stay visible when the save is at stake");
  f.key("Escape");
  f.s.narrator.text = "Type a word to change it. Esc cancels typing, then goes back.";
  f.s.typingInput.reset();
  for (const word of ["text", "back"]) f.s.typingInput.register(new f.Banner({ word }));
  assertEqual([view().back, view().words.map((word: any) => word.remaining)], ["Back", ["text"]], "no duplicate navigation command");
  assert(!view().caption.includes("Release"), "the idle menu only names available actions");
  f.type("b");
  assertEqual([view().back, view().words[0].remaining], ["Release", "ack"], "the printed command remains usable");
  assert(view().caption.includes("Release"), "the first letter reveals the cancel action");
  await f.store.flush();
});

await suite("Settings reset: withdraw during a pending banner and reject late callbacks", async () => {
  const f = fixture();
  const id = f.store.get().runId;
  f.type("con"); f.key("Escape");
  assertEqual(f.s.mode, "confirming-reset", "first Escape only releases a partial word");
  f.type("confirm"); f.type("back");
  assertEqual(f.pending.length, 1, "only the settled command owns a completion");
  f.key("Escape");
  assertEqual(f.s.mode, "normal", "withdraw before the reset runs");
  f.s.handleReset();
  await f.settle();
  assertEqual([f.resets(), f.store.get().runId, f.s.mode], [0, id, "confirming-reset"], "a stale callback cannot erase a later visit");
  f.type("back"); await f.settle();
  assert(f.store.get().realms["winter-mountain"]?.cleared, "the existing journey is kept");
  await f.store.flush();
});

await suite("Settings reset: two failed writes and a retry keep the same fresh run", async () => {
  const f = fixture();
  f.fail(new Error("test disk is full"));
  f.type("confirm"); await f.settle();
  const id = f.store.get().runId;
  assertEqual(f.s.menuTargets.map((t: any) => t.opts.word), ["retry", "back"], "never present a second destructive confirmation");
  f.type("retry"); await f.settle();
  assertEqual(f.started, [], "failure does not navigate away");
  f.fail(null);
  f.type("retry"); await f.settle();
  assertEqual([f.resets(), f.store.get().runId, f.written.at(-1)], [1, id, id], "the same prepared journey was saved");
  assertEqual(f.started, ["TitleScene"], "return to title only after the write");
});

await suite("Settings reset: conflicting copies and account reloads lead to a title review", async () => {
  for (const error of [new SaveConflictError(), new SaveReloadRequiredError()]) {
    const f = fixture(); f.fail(error); f.type("confirm"); await f.settle();
    const view = f.s.playReadout();
    assert(!view.words && view.back === "Title" && view.caption.includes("Tap Title"), "only the way to review remains available");
    f.key("t", true); f.type("back");
    assertEqual(f.started.length, 0, "no held command or old target can leave");
    f.key("Escape"); f.key("t");
    assertEqual(f.started, ["TitleScene"], "touch Title and the physical T share one transition");
    f.fail(null); await f.store.flush();
  }
});
