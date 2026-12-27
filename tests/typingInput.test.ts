// Unit tests for TypingInputController: prefix narrowing, exact-match resolution,
// priority tiebreak, first-key modifier capture, expected-key miss attribution,
// multi-word current-word reset, Backspace, Escape, and latency recording.
import "./_setup";
import { assert, assertEqual, suite } from "./_assert";
import { TypingInputController, type WordTarget, type ClaimMods } from "../src/game/typingInput";
import { SaveStore, emptySave, type SaveBackend, type SaveState } from "../src/game/saveState";

class MemBackend implements SaveBackend {
  saved: SaveState | null = null;
  async load() { return null; }
  async save(s: SaveState) { this.saved = s; }
}

function makeFakeTarget(word: string, opts: { priority?: number; caseSensitive?: boolean } = {}) {
  let cursor = 0;
  let claimed = false;
  let completed = false;
  let missed = 0;
  let claimMods: ClaimMods | null = null;
  let dimmed = false;
  let candidate = false;
  const target: WordTarget = {
    priority: opts.priority ?? 0,
    remaining: () => word.toLowerCase().slice(cursor),
    rawRemaining: () => word.slice(cursor),
    caseSensitive: () => opts.caseSensitive === true,
    isComplete: () => completed,
    advance: () => {
      cursor += 1;
      if (cursor >= word.length) completed = true;
    },
    reverse: () => {
      if (cursor === 0) return false;
      cursor -= 1;
      completed = false;
      return true;
    },
    resetCursor: () => {
      cursor = 0;
      completed = false;
    },
    resetWordCursor: () => {
      if (!word.includes(" ")) {
        cursor = 0;
        completed = false;
        return;
      }
      const lastSpace = word.toLowerCase().lastIndexOf(" ", Math.max(0, cursor - 1));
      cursor = lastSpace >= 0 ? lastSpace + 1 : 0;
      completed = false;
    },
    miss: () => { missed += 1; },
    onClaim: (mods) => { claimed = true; claimMods = mods; },
    onRelease: () => { claimed = false; cursor = 0; },
    onComplete: () => { completed = true; },
    setDimmed: (d) => { dimmed = d; },
    setCandidate: (c) => { candidate = c; },
  };
  return {
    target,
    get cursor() { return cursor; },
    get claimed() { return claimed; },
    get completed() { return completed; },
    get missed() { return missed; },
    get claimMods() { return claimMods; },
    get dimmed() { return dimmed; },
    get candidate() { return candidate; },
  };
}

await suite("typingInput: miss records INTENDED key, not wrong key pressed", async () => {
  const store = new SaveStore(new MemBackend(), emptySave());
  const input = new TypingInputController(store);
  const t = makeFakeTarget("ark");
  input.register(t.target);
  input.handleChar("a");
  input.handleChar("j"); // wrong! intended 'r'
  const stats = store.get().keyStats;
  assertEqual(stats.r?.misses ?? 0, 1, "expected key 'r' must receive the miss");
  assertEqual(stats.j?.misses ?? 0, 0, "accidentally pressed 'j' must NOT receive the miss");
});

await suite("typingInput: Shift/Alt captured on FIRST keystroke across narrowing", async () => {
  const input = new TypingInputController();
  const a = makeFakeTarget("snow");
  const b = makeFakeTarget("star");
  input.register(a.target);
  input.register(b.target);
  input.handleChar("s", { spell: true, alt: true }); // held on key 1!
  assert(!a.claimed && !b.claimed, "ambiguous after 's'");
  input.handleChar("n", { spell: false, alt: false }); // released on disambiguation
  assert(a.claimed, "'snow' should now be claimed");
  assertEqual(a.claimMods, { spell: true, alt: true }, "mods captured from key 1");
});

await suite("typingInput: prefix-shadowed word completable via Enter or Space", async () => {
  const input = new TypingInputController();
  const shortWord = makeFakeTarget("toll", { priority: 100 });
  const longWord = makeFakeTarget("tolling", { priority: 0 });
  input.register(shortWord.target);
  input.register(longWord.target);
  for (const ch of "toll") input.handleChar(ch);
  assert(!shortWord.completed && !longWord.completed, "ambiguous until disambiguated");
  const consumed = input.handleChar("Enter");
  assert(consumed, "Enter should resolve exact match");
  assert(shortWord.completed, "short exact match completes");
  assert(!longWord.completed, "long word remains alive");

  // Also test Space resolution
  const input2 = new TypingInputController();
  const s2 = makeFakeTarget("snow");
  const l2 = makeFakeTarget("snowfall");
  input2.register(s2.target);
  input2.register(l2.target);
  for (const ch of "snow") input2.handleChar(ch);
  const spaceConsumed = input2.handleChar(" ");
  assert(spaceConsumed, "Space should resolve exact match");
  assert(s2.completed, "snow completed via Space");
});

await suite("typingInput: duplicate exact targets resolve via highest priority", async () => {
  const input = new TypingInputController();
  const enemy = makeFakeTarget("toll", { priority: 0 });
  const oneShot = makeFakeTarget("toll", { priority: 100 });
  input.register(enemy.target);
  input.register(oneShot.target);
  for (const ch of "toll") input.handleChar(ch);
  assert(oneShot.completed, "higher-priority one-shot wins duplicate tie");
  assert(!enemy.completed, "lower-priority enemy untouched");
});

await suite("typingInput: Standard mode resets only current word on multi-word phrase", async () => {
  const store = new SaveStore(new MemBackend(), emptySave());
  store.update((s) => { s.difficulty = "standard"; });
  const input = new TypingInputController(store);
  const phrase = makeFakeTarget("open books rise");
  input.register(phrase.target);
  for (const ch of "open bo") input.handleChar(ch);
  assertEqual(phrase.cursor, 7, "cursor at 'bo'");
  input.handleChar("x"); // typo inside "books"
  assertEqual(phrase.cursor, 5, "cursor resets to start of 'books' (index 5), not index 0");
});

await suite("typingInput: Backspace reverses and Escape aborts cleanly", async () => {
  const input = new TypingInputController();
  const t = makeFakeTarget("wolf");
  input.register(t.target);
  input.handleChar("w");
  input.handleChar("o");
  assertEqual(t.cursor, 2, "cursor at 2");
  input.handleChar("Backspace");
  assertEqual(t.cursor, 1, "Backspace steps back to 1");
  input.handleChar("Escape");
  assert(!input.hasClaim(), "Escape releases claim");
  assertEqual(t.cursor, 0, "cursor reset on release");
});
