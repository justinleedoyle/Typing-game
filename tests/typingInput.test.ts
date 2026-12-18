import { TypingInputController, type ClaimMods, type WordTarget } from "../src/game/typingInput";
import { TypingGuidance } from "../src/game/ui/typingGuide";
import { TextWordTarget } from "../src/game/wordTarget";
import { pickAdaptiveWords } from "../src/game/wordBank";
import type { Difficulty, SaveStore } from "../src/game/saveState";
import { assert, assertEqual, suite } from "./_assert";

class Target implements WordTarget {
  cursor = 0;
  claims = 0;
  releases = 0;
  completions = 0;
  misses = 0;
  dimmed = false;
  mods: ClaimMods | null = null;
  constructor(readonly word: string, readonly priority = 0, private sensitive = false) {}
  visibleWord() { return { typed: this.word.slice(0, this.cursor), remaining: this.rawRemaining() }; }
  remaining(): string { return this.rawRemaining().toLowerCase(); }
  rawRemaining(): string { return this.word.slice(this.cursor); }
  caseSensitive(): boolean { return this.sensitive; }
  isComplete(): boolean { return this.cursor === this.word.length; }
  advance(): void { this.cursor += 1; }
  reverse(): boolean {
    if (this.cursor === 0) return false;
    this.cursor -= 1;
    return true;
  }
  resetCursor(): void { this.cursor = 0; }
  miss(): void { this.misses += 1; }
  onClaim(mods: ClaimMods): void { this.claims += 1; this.mods = mods; }
  onRelease(): void { this.releases += 1; this.cursor = 0; }
  onComplete(): void { this.completions += 1; }
  setDimmed(dimmed: boolean): void { this.dimmed = dimmed; }
}

function type(input: TypingInputController, text: string): void {
  for (const char of text) assert(input.handleChar(char), `consumes ${char}`);
}

function recordingStore(difficulty: Difficulty = "forgiving") {
  const keys: Array<{ key: string; hit: boolean }> = [];
  const store = {
    get: () => ({ difficulty }),
    recordKeystroke: (key: string, hit: boolean) => keys.push({ key, hit }),
  } as unknown as SaveStore;
  return { keys, store };
}

await suite("Typewriter sounds belong to player contacts, including shared letters and real erasures", () => {
  const strikes: string[] = [];
  const input = new TypingInputController(undefined, key => strikes.push(key));
  for (const key of ["x", " ", "Backspace", "Enter"]) input.handleChar(key);
  const fox = new Target("i mean"), leave = new Target("i skip");
  input.register(fox); input.register(leave);
  for (const key of ["Shift", "Alt", "Backspace", "Escape", "Enter"]) input.handleChar(key);
  assertEqual(strikes, [], "no sound in a gap, on Continue, on an empty undo or on modifiers");
  for (const key of ["i", " ", "Backspace", " ", "m", "e", "Backspace"]) input.handleChar(key);
  assertEqual(strikes, ["i", " ", "Backspace", " ", "m", "e", "Backspace"],
    "claiming a shared prefix never replays its earlier letters");
  input.handleChar("Escape");
  input.handleChar("z");
  input.assist(fox, 6);
  assertEqual([strikes.slice(7), fox.completions], [["z"], 1], "a typo sounds once, cancellation and a companion's help stay silent");
});

await suite("typing input: identical labels complete one enemy at a time", () => {
  const input = new TypingInputController();
  const first = new Target("ic");
  const second = new Target("ic");
  input.register(first);
  input.register(second);
  type(input, "i");
  assertEqual(first.claims, 1, "earliest registered target owns the shared label");
  assertEqual(second.claims, 0, "other target remains unclaimed");
  type(input, "c");
  assertEqual([first.completions, second.completions], [1, 0], "only one enemy defeated");
  type(input, "ic");
  assertEqual([first.completions, second.completions], [1, 1], "remaining duplicate stays playable");
});

await suite("typing input: duplicate priority is stable; shared prefixes still disambiguate", () => {
  const input = new TypingInputController();
  const low = new Target("ice");
  const high = new Target("ice", 10);
  const other = new Target("icy");
  input.register(low);
  input.register(high);
  input.register(other);
  type(input, "ic");
  assert(!input.hasClaim(), "ice vs icy waits for a real distinction");
  type(input, "e");
  assertEqual(high.completions, 1, "exact duplicate label resolves by priority");
  type(input, "icyice");
  assertEqual([low.completions, other.completions], [1, 1], "both other actions remain reachable");
});

await suite("Wave selection: every target can be typed first, even when the bank contains a shorter command", () => {
  const practice = { g: { hits: 0, misses: 6 } };
  for (const [bank, count] of [
    [["mold", "flame", "molding", "gear"], 3],
    [["growl", "growling", "frost", "snare"], 3],
    [["ice", "iceberg", "icecap"], 2],
    [["TOLL", "tolling", "ring", "rest"], 3],
  ] as const) {
    for (const stats of [{}, practice]) {
      const words = pickAdaptiveWords(bank, count, stats);
      assertEqual(words.length, count, "the wave keeps its authored count");
      for (const word of words) {
        const input = new TypingInputController();
        const targets = words.map(w => new Target(w));
        targets.forEach(t => input.register(t));
        assert([...word].every(char => input.handleChar(char)), "the full label accepts each key");
        assertEqual(targets.filter(t => t.completions).map(t => t.word), [word], "only the requested target resolves");
      }
    }
  }
  assertEqual(pickAdaptiveWords(["mold", "molding", "snare"], 1, practice), ["molding"], "practice preference still wins");
  assertEqual(pickAdaptiveWords(["mold", "molding", "snare"], 1, {}, 7), ["molding"], "the director's length preference still wins");
  assertEqual(pickAdaptiveWords(["ice", "icecap"], 2, {}).length, 2, "an impossible custom bank cannot leave a spawn slot undefined");
});

await suite("typing input: a word that prefixes another remains finishable", () => {
  const input = new TypingInputController();
  const short = new Target("ice");
  const long = new Target("iceberg");
  input.register(short);
  input.register(long);
  type(input, "ice");
  assertEqual(short.completions, 1, "full shorter word completes without impossible extra key");
  assertEqual(long.completions, 0, "longer label stays live");
  type(input, "iceberg");
  assertEqual(long.completions, 1, "longer label can then be completed");
});

await suite("typing input: case-sensitive overlapping labels never swallow the suffix", () => {
  const input = new TypingInputController();
  const ordinary = new Target("ice");
  const command = new Target("ICE", 5, true);
  input.register(ordinary);
  input.register(command);
  type(input, "ICE");
  assertEqual(command.completions, 1, "correct capitals select command by priority at full label");
  type(input, "ice");
  assertEqual(ordinary.completions, 1, "case-insensitive duplicate still completes");
});

await suite("typing input: Backspace reverses and Escape releases for reacquisition", () => {
  const input = new TypingInputController();
  const target = new Target("unMAKE", 0, true);
  input.register(target);
  type(input, "unM");
  assert(input.handleChar("Backspace"), "Backspace consumed");
  assertEqual(target.cursor, 2, "one matched character undone");
  type(input, "M");
  assert(input.handleChar("Escape"), "Escape consumed");
  assert(!input.hasClaim(), "claim released");
  assertEqual(target.releases, 1, "release callback fires once");
  type(input, "unMAKE");
  assertEqual(target.completions, 1, "word remains playable after cancel");
});

await suite("typing input: weak-key misses record expected key and respect difficulty", () => {
  for (const difficulty of ["forgiving", "standard", "purist"] as const) {
    const { store, keys } = recordingStore(difficulty);
    const input = new TypingInputController(store);
    const target = new Target("ak");
    input.register(target);
    type(input, "a");
    assert(input.handleChar("j"), "claimed mismatch consumed");
    assertEqual(keys.at(-1), { key: "k", hit: false }, "practice follows expected k, not pressed j");
    assertEqual(target.cursor, difficulty === "forgiving" ? 1 : 0, "difficulty controls reset");
    assertEqual(input.hasClaim(), difficulty !== "purist", "only Purist releases");
    type(input, difficulty === "forgiving" ? "k" : "ak");
    assertEqual(target.completions, 1, "correction completes in every difficulty");
  }
});

await suite("typing input: same target registration and reset do not create stale matches", () => {
  const input = new TypingInputController();
  const target = new Target("snow");
  input.register(target);
  input.register(target);
  type(input, "s");
  input.reset();
  assert(!input.hasClaim(), "reset clears active claim");
  assertEqual(input.getTypingBuffer(), "", "reset clears pending prefix");
  assert(!input.handleChar("s"), "old target is not registered after reset");
  input.register(target);
  type(input, "snow");
  assertEqual(target.completions, 1, "new run can reuse the target");
});

await suite("typing input: an encounter ending inside miss callbacks leaves no stale claim", () => {
  for (const difficulty of ["forgiving", "standard", "purist"] as const) {
    for (const endFrom of ["target", "hook"] as const) {
      const { store, keys } = recordingStore(difficulty);
      const input = new TypingInputController(store);
      const target = new Target("unMAKE", 0, true);
      input.register(target);
      type(input, "u");
      if (endFrom === "target") target.miss = () => input.unregister(target);
      else input.setKeystrokeHooks({ onMiss: () => input.reset() });
      assert(input.handleChar("x"), `${difficulty}: ending miss is consumed`);
      assert(!input.hasClaim(), `${difficulty}: ended encounter stays unclaimed`);
      assertEqual(target.releases, 1, "ending releases the old target exactly once");
      assertEqual(keys.at(-1), { key: "n", hit: false }, "miss still records the requested key");
    }
  }
});

await suite("typing input: callbacks that acquire a replacement preserve its typed progress", () => {
  for (const difficulty of ["forgiving", "standard", "purist"] as const) {
    for (const replaceFrom of ["target-miss", "miss-hook", "correct-hook"] as const) {
      const { store } = recordingStore(difficulty);
      const input = new TypingInputController(store);
      const old = new Target("ab");
      const replacement = new Target("xy");
      input.register(old);
      type(input, "a");
      const replace = (): void => {
        input.setKeystrokeHooks({});
        input.unregister(old);
        input.register(replacement);
        input.handleChar("x");
      };
      if (replaceFrom === "target-miss") old.miss = replace;
      else if (replaceFrom === "miss-hook") input.setKeystrokeHooks({ onMiss: replace });
      else input.setKeystrokeHooks({ onCorrect: replace });
      assert(input.handleChar(replaceFrom === "correct-hook" ? "b" : "z"), "trigger consumed");
      assert(input.hasClaim(), `${difficulty}: callback's replacement remains claimed`);
      assertEqual(replacement.cursor, 1, "old input does not rewind the replacement");
      assertEqual(old.completions, 0, "invalidated claim has no delayed completion");
      type(input, "y");
      assertEqual(replacement.completions, 1, "replacement completes normally");
    }
  }
});

await suite("typing input: expired shared-prefix targets cannot block the following story choice", () => {
  for (const difficulty of ["forgiving", "standard", "purist"] as const) {
    const { store, keys } = recordingStore(difficulty);
    const input = new TypingInputController(store);
    const first = new Target("the lantern remembers");
    const second = new Target("the beacon waits");
    const unrelated = new Target("toll");
    input.register(first);
    input.register(second);
    input.register(unrelated);
    type(input, "th");
    assert(!input.hasClaim(), "shared scroll prefix is not yet a claim");
    input.unregister(first);
    assertEqual(input.getTypingBuffer(), "th", "remaining matching scroll preserves accepted prefix");
    input.unregister(second);
    assertEqual(input.getTypingBuffer(), "", "last matching expiry clears an orphaned prefix");
    assert(!input.hasPendingInput(), "an unrelated utility target does not keep a vanished scroll prefix alive");
    assert(!unrelated.dimmed, "remaining utility target is no longer dimmed by a vanished prefix");
    assertEqual(keys.length, 2, "expiry does not erase or invent keystroke telemetry");
    const choice = new Target("steal the flame");
    input.register(choice);
    type(input, choice.word);
    assertEqual(choice.completions, 1, `${difficulty}: next choice succeeds on the first full attempt without Escape`);
  }
});

await suite("typing input: partial candidate expiry preserves raw-case matching for the survivor", () => {
  const input = new TypingInputController();
  const expired = new Target("ABORT", 0, true);
  const remaining = new Target("ABOUT", 0, true);
  input.register(expired);
  input.register(remaining);
  type(input, "AB");
  input.unregister(expired);
  assertEqual(input.getTypingBuffer(), "ab", "normalized prefix remains while a matching target survives");
  type(input, "OUT");
  assertEqual(remaining.completions, 1, "raw capitals remain valid when continuing the survivor");
  const nextA = new Target("BEGIN", 0, true);
  const nextB = new Target("BELOW", 0, true);
  input.register(nextA);
  input.register(nextB);
  type(input, "BE");
  input.unregister(nextA);
  input.unregister(nextB);
  const choice = new Target("C", 0, true);
  input.register(choice);
  type(input, "C");
  assertEqual(choice.completions, 1, "last expiry clears both normalized and raw-case prefix buffers");
});

await suite("Shared words remember only the first key's modifiers and reserve every viable target", () => {
  const input = new TypingInputController(), claw = new Target("claw"), cliff = new Target("cliff");
  input.register(claw); input.register(cliff);
  input.handleChar("C", { spell: true });
  assert(input.isTyping(claw) && input.isTyping(cliff), "a helpful ally doesn't steal either possible word");
  type(input, "la");
  assertEqual(claw.mods, { spell: true, alt: false }, "first capital survives the shared prefix");
  assert(input.isTyping(claw) && !input.isTyping(cliff), "the other word is available after the fork");
  input.handleChar("Escape");
  input.handleChar("c", { alt: true });
  input.handleChar("Backspace");
  type(input, "cl");
  input.handleChar("A", { spell: true, alt: true });
  assertEqual(claw.mods, { spell: false, alt: false }, "later Shift and cancelled Alt cannot start a spell");
  input.handleChar("Escape");
  input.handleChar("c", { alt: true });
  type(input, "li");
  assertEqual(cliff.mods, { spell: false, alt: true }, "Alt on the opening letter survives");
  input.handleChar("Escape");
  input.handleChar("c", { spell: true });
  input.unregister(claw); input.unregister(cliff);
  input.register(claw);
  type(input, "c");
  assertEqual(claw.mods, { spell: false, alt: false }, "expired candidates cannot transfer a spell");
});

await suite("Songbird helps only the intended word without inventing practice or player rewards", () => {
  const { keys, store } = recordingStore();
  const input = new TypingInputController(store), word = new Target("kept."), other = new Target("keep");
  let rewards = 0;
  input.setKeystrokeHooks({ onCorrect: () => rewards++ });
  input.register(word); input.register(other);
  type(input, "ke");
  input.assist(word, 3);
  assertEqual(word.cursor, 0, "a choice is still open");
  type(input, "p");
  input.assist(other, 3);
  assertEqual(other.cursor, 0, "an active claim is never stolen");
  input.assist(word, 3); input.assist(word, 3);
  assertEqual([word.completions, input.hasPendingInput(), rewards, keys.length], [1, false, 3, 3], "an assisted ending including punctuation completes once");
  input.assist(other, 3);
  assertEqual([other.cursor, rewards, keys.length], [3, 3, 3], "an untouched word can also receive free letters");
  type(input, "p");
  assertEqual([other.completions, rewards, keys.length], [1, 4, 4], "player finishes the remaining letter");
});

await suite("A painted reaction follows real prefix changes, never a rejected key or a duplicate release", () => {
  const { store } = recordingStore();
  const input = new TypingInputController(store);
  const changes: number[] = [], hits: number[] = [];
  const target: TextWordTarget = Object.assign(Object.create(TextWordTarget.prototype), {
    word: "lift", caseWord: "lift", cursor: 0, complete: false, container: { scene: {}, x: 0, setScale() {} },
    typedText: { setColor() {} }, remainingText: { setColor() {} },
    opts: {
      scene: { tweens: { add() {} } },
      onProgress(n: number, length: number) { changes.push(n / length); },
      onAdvance(n: number) { hits.push(n); },
    },
    relayout() {}, onClaim() {}, onComplete() {}, setCandidate() {}, setDimmed() {},
  });
  input.register(target);
  type(input, "lix"); // forgiving leaves the prefix intact
  input.handleChar("Backspace");
  input.handleChar("Escape");
  target.onRelease();
  type(input, "lift");
  target.onRelease();
  assertEqual(changes, [0.25, 0.5, 0.25, 0, 0.25, 0.5, 0.75, 1], "undo, release and replay from scratch");
  assertEqual(hits, [1, 2, 1, 2, 3, 4], "edits never replay the body's strike");
});

await suite("A scroll pardon survives the real Purist release rule for precisely one miss", () => {
  const { store, keys } = recordingStore("purist"), input = new TypingInputController(store);
  const changes: number[] = [];
  const target: TextWordTarget = Object.assign(Object.create(TextWordTarget.prototype), {
    word: "ever", caseWord: "ever", cursor: 0, complete: false, container: { x: 0 },
    opts: { resetOnMiss: true, onProgress: (n: number) => changes.push(n), scene: { tweens: { add() {} } } },
    relayout() {}, onClaim() {}, onRelease() {}, setCandidate() {}, setDimmed() {},
  });
  target.setForgiveResets(1);
  input.register(target); type(input, "evx");
  assertEqual([target.remaining(), input.hasClaim(), keys.at(-1)], ["er", true, { key: "e", hit: false }], "one miss is recorded but progress stays");
  type(input, "x");
  assertEqual(changes, [1, 2, 0], "pardon keeps the painting in place, true reset rewinds once");
  assertEqual([target.remaining(), input.hasClaim()], ["ever", false], "second miss resets and releases normally");
});

await suite("typing input: transitions never score an idle keystroke or steal a future prefix", () => {
  const { keys, store } = recordingStore();
  const input = new TypingInputController(store);
  let misses = 0;
  input.setKeystrokeHooks({ onMiss: () => misses++ });
  const first = new Target("h");
  input.register(first);
  type(input, "h");
  const heart = input.getStats().getHeart();
  assert(!input.hasLiveTarget() && !input.handleChar("x"), "a word exit has no key owner");
  input.register(first);
  assert(!input.hasLiveTarget() && !input.handleChar(" "), "a completed target cannot re-open the play window");
  assertEqual([input.getStats().getHeart(), misses, keys.length], [heart, 0, 1], "idle keys leave Heart, feedback and practice history alone");
  input.register(new Target("hill"));
  input.handleChar("x");
  assertEqual([misses, keys.at(-1)], [1, { key: "x", hit: false }], "the next live word still scores a genuine mistake");
  type(input, "hill");
  assert(!input.hasLiveTarget(), "the next word took precisely its own letters");
});

await suite("Typing guide: a tap explains either card without entering a letter or choosing for the player", () => {
  const input = new TypingInputController();
  const boy = new Target("boy"), girl = new Target("girl");
  input.register(boy); input.register(girl);
  const hints = new TypingGuidance();
  const frame = (ms = 10) => hints.update("identity", input.visibleWords(), ms);
  assertEqual(frame(), { keys: ["b", "g"], text: "" }, "both starting letters, no extra copy");
  hints.explain("girl");
  assertEqual(frame(), { keys: ["g"], text: "Type girl. Start with G." }, "a tap points to a key");
  assert(!input.hasPendingInput() && !girl.claims && !boy.claims, "a tap never selects either choice");
  type(input, "b");
  assertEqual(frame(), { keys: ["o"], text: "" }, "typing can freely choose the other card");
  hints.explain("girl");
  assertEqual(frame(), { keys: ["Escape"], text: "Press Esc to change your choice." }, "a new tap explains how to switch");
  assertEqual(boy.cursor, 1, "switch advice cannot release a word");
  type(input, "oy");
  assertEqual([boy.completions, girl.completions], [1, 0], "only actual letters choose a card");
  assertEqual(hints.update(undefined, [], 80000), undefined, "no hints while reading");
  assertEqual(hints.update("study", [{ typed: "", remaining: "Wren" }], 16), undefined, "the new page starts quietly");
});

await suite("Typing guide: after a typo the next key reflects the real difficulty and cursor", () => {
  for (const tier of ["forgiving", "standard", "purist"] as const) {
    const { store, keys } = recordingStore(tier);
    const input = new TypingInputController(store), hints = new TypingGuidance();
    input.register(new Target("Wren"));
    input.register(new Target("Bjarn"));
    input.setKeystrokeHooks({ onMiss: () => hints.miss(input.visibleWords()), onCorrect: () => hints.progress() });
    const frame = () => hints.update("study", input.visibleWords(), 16);
    type(input, "wr");
    assertEqual(frame(), undefined, "no direction while progressing unaided");
    type(input, "x");
    const kept = tier === "forgiving";
    assertEqual(frame(), kept ? { keys: ["e"], text: "Keep going. Next is E." }
      : { keys: ["w"], text: "Start again with W." }, "correct key after a real miss at " + tier);
    assertEqual([input.hasPendingInput(), keys.length], [tier !== "purist", 3], "no extra strokes or claims");
    input.handleChar("n");
    assertEqual(frame()?.text, kept ? "Keep going. Next is E." : "Start again with W.", "another quick letter cannot erase the recovery instruction");
    type(input, kept ? "e" : "w");
    assertEqual(frame(), { keys: [kept ? "n" : "r"], text: "" }, "the next key stays warm, the words withdraw");
    type(input, kept ? "n" : "ren");
    assertEqual(frame(), undefined, "help ends at the completed word");
  }
});

await suite("Typing guide: shared prefixes, hidden letters, pauses and real spaces", () => {
  const input = new TypingInputController(), hints = new TypingGuidance();
  input.register(new Target("i mean no harm")); input.register(new Target("i don't have time"));
  input.setKeystrokeHooks({ onMiss: () => hints.miss(input.visibleWords()), onCorrect: () => hints.progress() });
  const frame = (ms = 16) => hints.update("trail", input.visibleWords(), ms);
  assertEqual(frame(9000), undefined, "let players think");
  assertEqual(frame(1100)?.keys, ["i"], "one common key after a quiet pause");
  type(input, "i");
  assertEqual(frame()?.keys, ["Space"], "a visible space gets its own key");
  type(input, " ");
  assertEqual(frame()?.keys, ["m", "d"], "both story choices remain open");
  input.handleChar("z");
  assertEqual(frame()?.keys, ["m", "d"], "a wrong letter leaves both options open");
  assertEqual(input.getTypingBuffer(), "i ", "neither spelling was selected for them");
  hints.reset();
  assertEqual(frame(), undefined, "a resume starts with a fresh clock");
  const hidden = [{ typed: "w", remaining: "···" }];
  hints.miss(hidden);
  assertEqual(hints.update("trail", hidden, 15000), undefined, "masked ink cannot become a hint");
  const desk = [{ typed: "", remaining: "almanac" }];
  assertEqual(hints.update("desk", desk, 60000), undefined, "Runa waits while we browse");
  const wolves = [{ typed: "", remaining: "ice" }, { typed: "", remaining: "snow" }];
  assertEqual(hints.update("wolves", wolves, 3900), undefined, "the pack allows a moment to look");
  assertEqual(hints.update("wolves", wolves, 350)?.keys, ["i", "s"], "help before the first wolf arrives");
});

await suite("Library reading: only intentional typing or a request interrupts Wren", () => {
  const guide = new TypingGuidance();
  const choices = ["Sunken Bell", "Winter Mountain", "shelf"].map(remaining => ({ typed: "", remaining }));
  assertEqual(guide.update("reflection", choices, 90000), undefined, "unhurried reading has no idle hint");
  guide.explain("shelf");
  assertEqual(guide.update("reflection", choices, 20)?.keys, ["s"], "a tapped station still teaches its first key");
  guide.miss(choices);
  assertEqual(guide.update("reflection", choices, 20)?.text, "Start Sunken Bell with S.", "a miss still points to the next portal");
  guide.progress();
  assertEqual(guide.update("reflection", [{ typed: "Sunken", remaining: " Bell" }], 20)?.keys, ["Space"], "typing still teaches a compound name");
  assertEqual(guide.update("reflection", choices, 20000), undefined, "releasing an attempt leaves room to read again");
  assertEqual(guide.update("portals", choices, 11000)?.keys, ["s"], "the opening visit still helps an idle new player");
});

await suite("Typing guide: waiting or typing quickly cannot turn a reset into a different story choice", () => {
  const { store } = recordingStore("purist");
  const input = new TypingInputController(store), hints = new TypingGuidance();
  input.register(new Target("boy")); input.register(new Target("girl"));
  input.setKeystrokeHooks({ onMiss: () => hints.miss(input.visibleWords()), onCorrect: () => hints.progress() });
  const frame = (ms = 16) => hints.update("identity", input.visibleWords(), ms, input.hasPendingInput());
  type(input, "gi");
  frame();
  input.handleChar("z"); input.handleChar("x");
  assertEqual(frame(), { keys: ["g"], text: "Start again with G." }, "rapid follow-up miss retains the first reset");
  assertEqual(frame(11000)?.keys, ["g"], "a quiet wait preserves the same starting key");
  hints.explain("boy");
  assertEqual(frame()?.keys, ["b"], "a fresh tap can still request a different clue");
  assert(!input.hasClaim(), "the new clue did not acquire a claim");
  type(input, "boy");
});

await suite("Shutdown after a partial word leaves destroyed text and its neighbors alone", () => {
  const input = new TypingInputController();
  const calls: string[] = [];
  const make = (word: string) => Object.assign(Object.create(TextWordTarget.prototype), {
    word, caseWord: word, cursor: 0, complete: false, opts: {},
    container: { scene: {}, setScale() {}, setAlpha() {} },
    typedText: { setColor() { calls.push("color"); } },
    remainingText: { setColor() { calls.push("color"); } },
    relayout() { calls.push("layout"); }, onClaim() {},
  });
  const tide = make("tide"), salt = make("salt");
  input.register(tide); input.register(salt);
  type(input, "ti");
  assert(input.hasClaim(), "live word begins normally");
  tide.container.scene = salt.container.scene = undefined;
  calls.length = 0;
  input.reset();
  assertEqual(calls, [], "shutdown never touches a freed text texture");
  assert(!input.hasLiveTarget() && !input.hasClaim(), "the old claim still clears");
});
