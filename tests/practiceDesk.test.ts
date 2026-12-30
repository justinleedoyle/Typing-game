// Unit tests for the pure Practice Desk engine (src/game/practiceDesk.ts).
import "./_setup";
import { assert, assertEqual, suite } from "./_assert";
import {
  PRACTICE_WORD_POOL,
  buildPracticeDrill,
  computeDrillSummary,
  rankFocusKeys,
} from "../src/game/practiceDesk";
import type { KeyStat } from "../src/game/saveState";

function makeRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

await suite("practiceDesk: every letter a-z has >= 8 matching storybook words", () => {
  for (let code = 97; code <= 122; code++) {
    const ch = String.fromCharCode(code);
    const matches = PRACTICE_WORD_POOL.filter((w) => w.includes(ch));
    assert(
      matches.length >= 8,
      `expected >= 8 words containing '${ch}', got ${matches.length}`,
    );
    const round = buildPracticeDrill({
      stats: {},
      singleKey: ch,
      count: 8,
      rng: makeRng(code),
    });
    assertEqual(round.mode, "single", `mode for '${ch}' should be single`);
    assertEqual(round.focusKeys, [ch], `focusKeys for '${ch}'`);
    assertEqual(round.words.length, 8, `8 words for '${ch}'`);
    assertEqual(new Set(round.words).size, 8, `unique words for '${ch}'`);
    for (const w of round.words) {
      assert(w.includes(ch), `singleKey '${ch}' word '${w}' missing '${ch}'`);
    }
  }
});

await suite("practiceDesk: rankFocusKeys handles empty, low-acc, slow, and partial stats", () => {
  const empty = rankFocusKeys({}, 3);
  assertEqual(empty.length, 3, "empty returns 3 warmup keys");
  assert(
    empty.every((e) => e.reason === "warmup" && e.accuracy === null),
    "empty stats should fall back to warmup",
  );

  const partial: Record<string, KeyStat> = {
    q: { hits: 2, misses: 1 }, // < 5 samples, practiced fallback
  };
  const partRanked = rankFocusKeys(partial, 3);
  assertEqual(partRanked[0]?.key, "q", "partial practiced key surfaces first");
  assertEqual(partRanked[0]?.reason, "accuracy");

  const stats: Record<string, KeyStat> = {
    a: { hits: 20, misses: 0, totalMs: 2200, latencySamples: 20 }, // 110ms
    e: { hits: 20, misses: 0, totalMs: 2400, latencySamples: 20 }, // 120ms
    s: { hits: 20, misses: 0, totalMs: 2500, latencySamples: 20 }, // 125ms
    z: { hits: 10, misses: 0, totalMs: 3600, latencySamples: 10 }, // 360ms (slow!)
    x: { hits: 7, misses: 3, totalMs: 1400, latencySamples: 7 },   // 70% acc
  };
  const ranked = rankFocusKeys(stats, 3);
  const keys = ranked.map((r) => r.key);
  assert(keys.includes("x"), "low-acc 'x' must rank in focus keys");
  assert(keys.includes("z"), "slow 'z' must rank in focus keys");
  assertEqual(ranked.find((r) => r.key === "z")?.reason, "speed", "'z' flagged for speed");
  assertEqual(ranked.find((r) => r.key === "x")?.reason, "accuracy", "'x' flagged for accuracy");
});

await suite("practiceDesk: buildPracticeDrill biases >=80% toward weak keys & honors exclude", () => {
  const stats: Record<string, KeyStat> = {
    q: { hits: 6, misses: 4 },
    x: { hits: 7, misses: 3 },
    z: { hits: 8, misses: 2 },
  };
  const round = buildPracticeDrill({ stats, count: 10, rng: makeRng(7) });
  assertEqual(round.mode, "focus");
  assertEqual(round.words.length, 10);
  assertEqual(new Set(round.words).size, 10, "all words unique");
  const focusHits = round.words.filter((w) =>
    round.focusKeys.some((k) => w.includes(k)),
  ).length;
  assert(focusHits >= 8, `expected >= 8/10 focus-key words, got ${focusHits}`);

  const nextRound = buildPracticeDrill({
    stats,
    count: 10,
    exclude: round.words,
    rng: makeRng(9),
  });
  const overlap = nextRound.words.filter((w) => round.words.includes(w));
  assertEqual(overlap.length, 0, "second round should exclude prior words");
});

await suite("practiceDesk: computeDrillSummary guards zeros and computes deltas", () => {
  const summary = computeDrillSummary({
    wordsCompleted: 10,
    hits: 50,
    misses: 5,
    durationMs: 30000, // 0.5 min => 10/0.5 = 20 WPM
    focusKeys: ["q", "z"],
    beforeStats: { q: { hits: 7, misses: 3 } }, // 70%
    afterStats: {
      q: { hits: 17, misses: 3 }, // 85%
      z: { hits: 9, misses: 1 },  // 90% (new baseline)
    },
  });
  assertEqual(summary.wordsCompleted, 10);
  assertEqual(summary.accuracyPct, 91);
  assertEqual(summary.wpm, 20);
  assertEqual(summary.keyDeltas[0], { key: "q", beforePct: 70, afterPct: 85, deltaPct: 15 });
  assertEqual(summary.keyDeltas[1], { key: "z", beforePct: null, afterPct: 90, deltaPct: null });

  const empty = computeDrillSummary({
    wordsCompleted: 0,
    hits: 0,
    misses: 0,
    durationMs: 0,
    focusKeys: ["f"],
    beforeStats: {},
    afterStats: {},
  });
  assertEqual(empty.wpm, 0);
  assertEqual(empty.accuracyPct, 100);
});
