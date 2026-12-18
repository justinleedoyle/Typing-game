import { touchInstructions, LETTER_ROWS, NUMBER_ROWS, TypewriterKeys, sendStroke, spellLetter, standaloneKeyActivation } from "../src/mobileInput";
import { TypingInputController, type WordTarget } from "../src/game/typingInput";
import { TextWordTarget } from "../src/game/wordTarget";
import { chapterReadout, touchLayout, type PlayReadout } from "../src/game/ui/playReadout";
import { assert, assertEqual, suite } from "./_assert";

await suite("On-screen typewriter covers letters, case, spell modifiers, arrows, spaces, and punctuation", () => {
  const keys = new TypewriterKeys();
  const names = new Set<string>(LETTER_ROWS.flat());
  for (const char of "abcdefghijklmnopqrstuvwxyz!?,.-;:'") assert(names.has(char), "no alternate page needed for " + char);
  for (const char of "0123456789") assert((NUMBER_ROWS.flat() as readonly string[]).includes(char), "number " + char);
  const word = (...chars: string[]) => chars.map(k => keys.press(k)?.key ?? "").join("");
  assertEqual(word("t","u","r","n","Space","Caps","t","u","r","n","Caps"), "turn TURN", "golem command");
  assertEqual(word("u","n","Shift","s","Caps","e","a","l","Caps"), "unSEAL", "mixed case");
  keys.press("Shift");
  assertEqual(keys.press("w"), { key: "W", code: "KeyW", shiftKey: true, altKey: false }, "one capital carries its modifier");
  assertEqual(keys.press("r")?.shiftKey, false, "shift releases before a second letter");
  keys.press("Alt");
  assertEqual(keys.press("s")?.altKey, true, "spell");
  assertEqual(keys.press("a")?.altKey, false, "no sticky Alt");
  keys.press("Alt"); keys.press("123"); keys.press("Caps");
  assertEqual(keys.press("Escape")?.altKey, false, "pause and cancel cannot be swallowed by a modifier");
  assertEqual([keys.alt, keys.shift, keys.caps, keys.numbers], [false, false, false, false], "pause resets the layout");
  for (const nav of ["Enter", "Backspace", "ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) assertEqual(keys.press(nav)?.key, nav, nav);
});

await suite("One key down and up per tap, including fast doubles and a released modifier", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "KeyboardEvent");
  class TestEvent extends Event {
    constructor(type: string, options: KeyboardEventInit) { super(type, options); Object.assign(this, { key: options.key }); }
  }
  Object.defineProperty(globalThis, "KeyboardEvent", { configurable: true, value: TestEvent });
  try {
    const target = new EventTarget(), events: string[] = [];
    for (const name of ["keydown","keyup"]) target.addEventListener(name, e => events.push(name + ":" + (e as KeyboardEvent).key));
    const keys = new TypewriterKeys();
    for (const name of ["Shift","b","e","l","l","Space","Enter"]) {
      const stroke = keys.press(name);
      if (stroke) sendStroke(stroke, target);
    }
    assertEqual(events, ["keydown:B","keyup:B","keyup:Shift","keydown:e","keyup:e","keydown:l","keyup:l","keydown:l","keyup:l","keydown: ","keyup: ","keydown:Enter","keyup:Enter"], "complete ordered keystrokes");
  } finally {
    if (original) Object.defineProperty(globalThis, "KeyboardEvent", original);
    else Reflect.deleteProperty(globalThis, "KeyboardEvent");
  }
});

await suite("A Mac Option spell preserves the key under the finger, without changing ordinary keystrokes", () => {
  const option = { key: "Dead", code: "KeyE", altKey: true, shiftKey: false, ctrlKey: false, metaKey: false };
  assertEqual(spellLetter(option), "e", "dead key can begin a spell");
  assertEqual(spellLetter({ ...option, key: "å", code: "KeyA", shiftKey: true }), "A", "shift and option");
  assertEqual(spellLetter({ ...option, key: "w", code: "KeyZ" }), "w", "native layout letter wins");
  assertEqual(spellLetter({ ...option, altKey: false }), "Dead", "unmodified text input is respected");
  assertEqual(spellLetter({ ...option, ctrlKey: true }), "Dead", "browser shortcut is never a spell");
});

await suite("Narrow readout mirrors the real glyphs and masks, preserving shared choices and mist", () => {
  const input = new TypingInputController();
  const target = (word: string, rendered: string): WordTarget => Object.assign(Object.create(TextWordTarget.prototype), {
    opts: { direction: "west" }, container: { visible: true, alpha: 1 }, hidden: false, cursor: 0, word,
    complete: false, typedText: { text: "" }, remainingText: { text: rendered },
    setDimmed() {}, setCandidate() {}, onClaim() {}, onRelease() {}, relayout() {},
  });
  const first = target("ho,wl", "ho·wl"), second = target("hope", "ho··"), third = target("else", "e···");
  input.register(first); input.register(second); input.register(third);
  assertEqual(input.visibleWords().map(w => w.remaining), ["ho·wl","ho··","e···"], "no hidden answer is revealed");
  input.handleChar("h");
  assertEqual(input.visibleWords().map(w => [w.typed,w.remaining]), [["h","o·wl"],["h","o··"]], "matching options share the visible prefix");
  Object.assign(first, { hidden: true });
  assertEqual(input.visibleWords().map(w => w.remaining), ["o··"], "mist conceals on both surfaces");
  Object.assign(second, { container: { visible: true, alpha: 0 } });
  assertEqual(input.visibleWords(), [], "no invisible or unrelated hints");
});

await suite("The keyboard mirrors the wolves' positions without changing target order or revealing masked letters", () => {
  const input = new TypingInputController();
  const lane = (word: string, text: string, x: number): WordTarget => Object.assign(Object.create(TextWordTarget.prototype), {
    opts: { laneX: x }, container: { visible: true, alpha: 1, x }, hidden: false, cursor: 0, word,
    complete: false, typedText: { text: "" }, remainingText: { text },
    setDimmed() {}, setCandidate() {}, onClaim() {}, onRelease() {}, relayout() {},
  });
  const right = lane("frost", "fro··", 1620), left = lane("fang", "fang", 320);
  input.register(right); input.register(left);
  const narration = { currentText: () => "", speaker: () => undefined } as Parameters<typeof chapterReadout>[1];
  const words = () => chapterReadout(input, narration).words!.map(w => w.typed + "/" + w.remaining);
  assertEqual(words(), ["/fang", "/fro··"], "the left wolf arrived second but is listed first");
  assertEqual(input.visibleWords().map(w => w.remaining), ["fro··", "fang"], "the controller's original order is intact");
  input.handleChar("f");
  assertEqual(words(), ["f/ang", "f/ro··"], "a shared prefix keeps both lanes and their visible markings");
  input.handleChar("a");
  assertEqual(words().length, 1, "only the chosen word remains");
});

await suite("Phone instructions distinguish a one-letter spell from a locked capital command", () => {
  assertEqual(touchInstructions("Hold Shift on the first letter."), "Tap ⇧ before the first letter.", "spell");
  assertEqual(touchInstructions("Type stand in lowercase, then hold Shift for DOWN."), "Type stand in lowercase, then tap ⇪ for DOWN.", "mixed case");
  assertEqual(touchInstructions('Type "un" in lowercase, then hold Shift for "MAKE". After the first letter, one mistake costs a candle.'),
    'Type "un" in lowercase, then "MAKE" in capitals. After the first letter, one mistake costs a candle.', "keeps the duel's warning");
  assertEqual(touchInstructions("Backspace undoes a letter."), "⌫ undoes a letter.", "correction uses the real touch legend");
  assertEqual(touchInstructions("Hold Shift for capitals."), "Start in lowercase. Finish in capitals.", "the rule stays visible through the change");
  assertEqual(touchInstructions("The snow shifts."), "The snow shifts.", "story remains intact");
});

await suite("Capital commands point to the next modifier once and let the player find the letters", () => {
  const keys = new TypewriterKeys();
  const guided = (remaining: string, matchCase = true) => keys.guidedKeys([], [{ matchCase, remaining }]);
  assertEqual(guided("TURN"), ["Caps"], "the first golem order shows the key named by the cue");
  assertEqual(guided("Old One,"), ["Shift"], "a single capital lights the other arrow");
  assertEqual(guided("Wren", false), [], "an ordinary name remains free");
  assertEqual(guided("·AKE"), [], "a hidden initial reveals nothing");
  assertEqual(guided("unMAKE"), [], "a mixed counter begins in lowercase");
  keys.press("Caps");
  assertEqual(guided("OPEN"), [], "the already correct keyboard never asks to switch again");
  assertEqual(guided("we pass", false), [], "the free-response door does not require a change");
  assertEqual(guided("stand DOWN"), ["Caps"], "return to lowercase when required");
  assertEqual(guided(" DOWN"), [], "no shortcut over a space");
  keys.press("123");
  assertEqual(guided("TURN"), ["ABC"], "point back to letters rather than an unreachable modifier cue");
});

await suite("The mist conceals newly attached targets through danger and dim changes", () => {
  const container = { scene: {}, visible: true, alpha: 1, setAlpha(a: number) { this.alpha = a; } };
  const target = Object.assign(Object.create(TextWordTarget.prototype), {
    opts: {}, container, dimmed: true, hidden: false, complete: false,
    typedText: { text: "" }, remainingText: { text: "ho·wl" },
  });
  target.setHidden(true, 0);
  target.setDanger(0.88);
  target.setDimmed(true);
  assertEqual([container.alpha, target.visibleWord()], [0, null], "no visible premature clue");
  target.setHidden(false, 0);
  assertEqual(container.alpha, 0.12, "showing the word respects a competing claim");
});

await suite("Touch prompts only name the Continue key when that label is visible", () => {
  const bell = touchInstructions("The bell tolls. Watch the blue rhythm ring below. Start a word as it opens, then finish its letters freely.", true);
  assert(bell.includes("When the keys return") && !bell.includes("below"), "the reader explains the next beat before the timing bar appears");
  const prompt = "Path crossed. Press Enter or Space to continue.";
  assertEqual(touchInstructions(prompt, true), "Path crossed.", "one Continue affordance when reading");
  assertEqual(touchInstructions(prompt), "Path crossed. Tap Enter to continue.", "ordinary Enter label when not reading");
  assertEqual(touchInstructions("Press Enter or Space to continue through the forge.", true),
    "Tap Continue through the forge.", "keeps the destination");
});

await suite("Locked capitals remain visible at the next command without telling the player to enable them for lowercase", () => {
  const keys = new TypewriterKeys();
  const cue = (remaining: string) => keys.caseCue([{ matchCase: true, remaining }]);
  assertEqual(cue("stand DOWN"), "", "lowercase never invites Caps");
  keys.press("Caps");
  assertEqual(cue("DOWN"), "", "a capital run is already correct");
  assertEqual(cue("stand DOWN"), "Tap ⇪ for lowercase", "a second command shows how to release the lock");
  assertEqual(cue(" DOWN"), "", "a space has no case");
  assertEqual(cue("···"), "", "masks reveal nothing");
  assertEqual(keys.caseCue([{ matchCase: true, remaining: "go" }, { matchCase: true, remaining: "GET" }]), "", "conflicting options never force a case");
  keys.press("Shift");
  assertEqual(cue("one"), "", "a one-letter override already produces lowercase");
  assertEqual(cue("DOWN"), "Tap ⇧ for capitals", "release the inversion instead of locking lowercase");
});

await suite("Touch case hints change at the actual letter, including a single capital and a space", () => {
  const keys = new TypewriterKeys();
  const cue = (remaining: string) => keys.caseCue([{ matchCase: true, remaining }]);
  assertEqual(cue("Old One"), "Tap ⇧ for one capital", "one letter");
  keys.press("Shift");
  assertEqual(cue("Old One"), "", "lit Shift already matches");
  assertEqual(cue("stand"), "Tap ⇧ for lowercase", "a stray Shift can be undone");
  keys.press("o");
  assertEqual(cue("ld One"), "", "lowercase follows naturally");
  assertEqual(cue(" DOWN"), "", "space comes first");
  assertEqual(cue("DOWN"), "Tap ⇪ for capitals", "several capitals");
  keys.press("Caps");
  assertEqual(cue("DOWN"), "", "stop asking as soon as Caps is lit");
  assertEqual(cue("!"), "", "punctuation stays neutral");
  assertEqual(cue("·AKE"), "", "a hidden initial stays hidden");
  assertEqual(keys.caseCue([{ matchCase: true, remaining: "unMAKE" }, { remaining: "jam", relic: true }]),
    "Tap ⇪ for lowercase", "an optional relic does not hide the command hint");
  keys.press("123");
  assertEqual(cue("TURN"), "Tap ABC for letters", "letters are on the other layout");
  assertEqual(cue("·URN"), "", "number mode cannot reveal a masked letter");
  assertEqual(keys.caseCue([{ remaining: "Wren" }]), "", "ordinary names remain case insensitive");
});

await suite("Newly playable words start readable while deliberate delays and the mist stay hidden", () => {
  const container = { scene: true, y: 0, visible: true, alpha: 1, setY() {}, setScale() {}, setAlpha(a: number) { this.alpha = a; } };
  const target = Object.assign(Object.create(TextWordTarget.prototype), {
    opts: { scene: { time: { delayedCall() {} } } }, container, hidden: false, complete: false,
    typedText: { text: "" }, remainingText: { text: "light" },
  });
  target.playEntryWake();
  assertEqual(target.visibleWord().remaining, "light", "the very first draw includes the answer");
  target.playEntryWake({ delayMs: 60 });
  assertEqual(target.visibleWord(), null, "staged menus still wait their turn");
  target.hidden = true;
  target.playEntryWake();
  assertEqual(target.visibleWord(), null, "hidden targets never appear during entry");
});

await suite("Switch input: a tap in the last word cannot remove letters from a new button activation", () => {
  const base = { timeStamp: 1280, isTrusted: true, clientX: 0, clientY: 0, detail: 0 };
  const touched = new Map([..."story"].map(c => [c, 100]));
  const press = (word: string, event: typeof base) => [...word].filter(c => standaloneKeyActivation(event, touched.get(c))).join("");
  assertEqual(press("holdfast", base), "holdfast", "switch activations retain o, s and t from the previous word");
  assertEqual(press("holdfast", { ...base, isTrusted: false }), "holdfast", "direct button activation also works after touch");
  assertEqual(press("bell", base), "bell", "adjacent repeated letters remain independent");
  assert(!standaloneKeyActivation({ ...base, detail: 1 }), "a mouse has already played on press");
  assert(!standaloneKeyActivation({ ...base, pointerType: "touch" }, 1275), "touch clicks cannot double type");
  assert(!standaloneKeyActivation({ ...base, clientX: 105, clientY: 275 }, 1160), "a zero-detail compatibility click with coordinates cannot double type");
  assert(!standaloneKeyActivation({ ...base, sourceCapabilities: { firesTouchEvents: true } }), "touch provenance wins even if a key was relabeled");
});

await suite("A touch reading stop makes room for its artwork until play resumes", () => {
  const afterLine = (view: PlayReadout) => touchLayout({ back: "Pause", ...view }, true, false);
  for (const reading of ["replay", "continue"] as const) {
    assertEqual(touchLayout({ reading }, false, false), "story", "the reader owns the controls for either prompt");
  }
  assertEqual(afterLine({ words: [] }), "story", "a brief handoff does not flash the typewriter");
  assertEqual(touchLayout({ presentation: "story" }, false, false), "story", "sibling arrival and embrace stay with the painting");
  assertEqual(touchLayout({ presentation: "story", automatic: true }, false, false), "story", "the final seal has no active keyboard");
  assertEqual(touchLayout({ words: [], back: "Pause" }, false, false), "keys", "waiting for an enemy is not a reading cue");
  for (const view of [
    { presentation: "story", words: [{ typed: "", remaining: "endure" }] },
    { words: [{ typed: "", remaining: "Wren" }] }, { status: "1 candle" }, { back: "Release" },
    { selected: "Sound" }, { movingScrolls: true }, { task: "Type the phrase." },
    { timing: { ready: false, color: "blue", boundary: true } },
  ] satisfies PlayReadout[]) {
    assertEqual(afterLine(view), "keys", "active play, menus and first letters are never hidden");
  }
});

await suite("Browse with page controls, reveal the keyboard for shortcuts, and retain a way out", () => {
  for (const arrows of ["page", "shelf", undefined] as const) {
    const view = { presentation: "browse", arrows } as const;
    assertEqual(touchLayout(view, false, false), "browse", "reading does not require typing");
    assertEqual(touchLayout(view, false, true), "keys", "Show keys opens the full keyboard");
    assertEqual(touchLayout({ ...view, back: "Release" }, false, false), "keys", "a hardware prefix also reveals Release");
  }
});

await suite("Pause has direct actions even when it interrupts typing or a page turn", () => {
  const pause = { labels: ["Resume", "Save & return"], selected: 0, busy: false, choose() {} };
  for (const busy of [true, false]) {
    const view = { pause: { ...pause, busy }, back: "Resume" };
    for (const wasReading of [true, false]) {
      assertEqual(touchLayout(view, wasReading, true), "pause", "pause never needs the alphabet");
    }
  }
});

await suite("Only a scripted interlude can take over from an empty combat keyboard", () => {
  type Args = Parameters<typeof chapterReadout>;
  let typing = false, pending = false, reading = false;
  const input = {
    hasPendingInput: () => pending,
    visibleWords: () => typing ? [{ typed: "", remaining: "snow" }] : [],
  } as unknown as Args[0];
  const narration = { currentText: () => "Type the word.", speaker: () => "Runa" } as Args[1];
  const book = { prompt: () => reading ? "continue" : undefined } as Args[2];
  const band = { currentTask: () => "Finish the word.", interlude: "The gate opens." } as Args[3];
  const ui = () => chapterReadout(input, narration, book, band);
  assertEqual(ui(), { caption: "The gate opens.", presentation: "story", back: "Pause" }, "the last typing instruction yields to the painting");
  pending = true;
  assertEqual(ui().back, "Release", "a partial word can always be released");
  pending = false; typing = true;
  assertEqual(touchLayout(ui(), true, false), "keys", "live targets immediately restore the keyboard");
  reading = true;
  assertEqual(ui().reading, "continue", "a held line keeps its own advance action");
  reading = typing = false;
  band!.interlude = undefined;
  assertEqual(touchLayout(ui(), false, false), "keys", "a normal wait never hides the next letter");
});

await suite("Hints follow the real keyboard for a name with capitals and punctuation", () => {
  const keys = new TypewriterKeys();
  const mark = (key: string, rest: string) => keys.guidedKeys([key], [{ remaining: rest, matchCase: true }]);
  assertEqual(mark("o", "Old One"), ["Shift"], "one capital comes first");
  keys.press("Shift");
  assertEqual(mark("o", "Old One"), ["o"], "the right physical key follows Shift");
  keys.press("o");
  assertEqual(mark("s", "STIRRING."), ["Caps"], "a run of capitals needs Caps");
  keys.press("Caps");
  assertEqual(mark("s", "STIRRING."), ["s"], "the correct legend is already showing");
  assertEqual(mark(".", "."), ["."], "a period is never displaced by a modifier");
  assertEqual(mark("t", "the"), ["Caps"], "a restarted name begins in lowercase");
  keys.press("123");
  assertEqual(mark("t", "the"), ["ABC"], "the number layout cannot type letters");
  assertEqual(mark("Space", " One"), ["Space"], "Space remains on either layout");
  assertEqual(keys.guidedKeys(["b","g"], [{ remaining: "boy" }, { remaining: "girl" }]), ["ABC"], "both choices are still available after switching back");
});
