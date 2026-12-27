// Unit tests for adaptive word banks, prefix-free picker, latency struggle
// ranking, and Forge command bank size.
import "./_setup";
import { assert, assertEqual, suite } from "./_assert";
import {
  FORGE_COMMAND_BANK,
  WINTER_WORD_BANK,
  SUNKEN_BELL_WORD_BANK,
  SKY_ISLAND_PHRASE_BANK,
  findStruggleLetters,
  hasPrefixConflict,
  pickPrefixFreeWords,
} from "../src/game/wordBank";

await suite("wordBank: pickPrefixFreeWords eliminates collisions and forbidden prefixes", async () => {
  for (let i = 0; i < 20; i++) {
    const winter = pickPrefixFreeWords(WINTER_WORD_BANK, 6, {}, 0, ["snow"]);
    for (const w of winter) {
      assert(!hasPrefixConflict(w, "snow"), `winter picked colliding word '${w}'`);
    }
    for (let a = 0; a < winter.length; a++) {
      for (let b = a + 1; b < winter.length; b++) {
        assert(!hasPrefixConflict(winter[a]!, winter[b]!), `winter collision: ${winter[a]} vs ${winter[b]}`);
      }
    }

    const bell = pickPrefixFreeWords(SUNKEN_BELL_WORD_BANK, 5, {}, 0, ["sink", "toll"]);
    for (const w of bell) {
      assert(!hasPrefixConflict(w, "sink"), `bell picked colliding word '${w}' with sink`);
      assert(!hasPrefixConflict(w, "toll"), `bell picked colliding word '${w}' with toll`);
    }
  }
});

await suite("wordBank: findStruggleLetters detects slow keys even at 100% accuracy + punctuation", async () => {
  const stats = {
    a: { hits: 10, misses: 0, totalMs: 1200, latencySamples: 10 }, // 120ms
    e: { hits: 10, misses: 0, totalMs: 1300, latencySamples: 10 }, // 130ms
    s: { hits: 10, misses: 0, totalMs: 1250, latencySamples: 10 }, // 125ms
    z: { hits: 10, misses: 0, totalMs: 3600, latencySamples: 10 }, // 360ms (slow!)
    "?": { hits: 8, misses: 2, totalMs: 2000, latencySamples: 8 },  // 80% acc (punctuation!)
  };
  const struggle = findStruggleLetters(stats);
  assert(struggle.has("?"), "punctuation mark '?' with 80% acc must be flagged");
  assert(struggle.has("z"), "slow 360ms key 'z' must be flagged even at 100% accuracy");
  assert(!struggle.has("a"), "fast accurate key 'a' should not be flagged");
});

await suite("wordBank: expanded FORGE_COMMAND_BANK and diversified SKY_ISLAND_PHRASE_BANK", async () => {
  assert(FORGE_COMMAND_BANK.length >= 40, `expected >=40 Forge commands, got ${FORGE_COMMAND_BANK.length}`);
  const uniqueForge = new Set(FORGE_COMMAND_BANK);
  assertEqual(uniqueForge.size, FORGE_COMMAND_BANK.length, "no duplicate Forge commands");
  const startsWithTheOrA = SKY_ISLAND_PHRASE_BANK.filter(
    (p) => p.startsWith("the ") || p.startsWith("a "),
  ).length;
  assert(startsWithTheOrA <= 4, `expected <=4 'the '/'a ' Sky phrases, got ${startsWithTheOrA}`);
});
