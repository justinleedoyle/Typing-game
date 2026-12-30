// Pure adaptive Practice Desk engine — zero Phaser or asset imports so `npm test`
// runs directly in Node via tsx.
//
// Reads the player's saved `keyStats` to identify the weakest / slowest keys,
// draws curated storybook words emphasizing those letters, and computes clean
// summary telemetry (WPM, accuracy %, and per-key before→after deltas).

import type { KeyStat } from "./saveState";
import {
  findStruggleLetters,
  FORGE_WORD_BANK,
  HAUNTED_WOOD_WORD_BANK,
  SKY_ISLAND_WORD_BANK,
  SUNKEN_BELL_WORD_BANK,
  WINTER_WORD_BANK,
} from "./wordBank";

/** Extra warm, kid-friendly storybook words ensuring every rare letter
 *  (especially q, x, z, j, v, k, y, b, p) has rich drill coverage. */
const PRACTICE_STORYBOOK_EXTRAS: readonly string[] = [
  // q
  "quill", "quartz", "quiver", "quail", "quest", "quench", "quilt", "quiet",
  "quaint", "quarry", "quack", "queen",
  // x
  "waxwing", "onyx", "lynx", "phlox", "foxglove", "phoenix", "vortex", "pixel",
  "next", "sixty", "oxide", "flax", "apex", "fixed", "mixed", "waxed", "boxer",
  "exile", "exact", "extra",
  // z
  "zephyr", "zenith", "drizzle", "blizzard", "bronze", "breeze", "azure", "gaze",
  "haze", "dazzle", "puzzle", "quartzite", "fuzzy", "cozy", "doze", "frozen",
  // j
  "jasper", "juniper", "journal", "journey", "jewel", "jingle", "jolly", "jade",
  "jar", "jetty", "jester", "joint", "joyful", "jigsaw", "jacket",
  // v
  "velvet", "voyage", "veranda", "valley", "violet", "vivid", "vesper", "vault",
  "haven", "raven", "carve", "grove", "silver", "clover",
  // k
  "knapsack", "kestrel", "kindling", "keeper", "kettle", "kingdom", "spark",
  "cloak", "brook", "knoll", "keyhole", "kind",
  // general storybook comfort
  "belfry", "parchment", "plume", "compass", "cairn", "hearth", "lantern",
  "thimble", "satchel", "inkwell", "ribbon", "amber", "timber", "meadow",
  "harbor", "willow", "feather", "spindle", "beech", "acorn", "pebble",
  "fable", "glimmer", "whisper", "ember", "frost", "drift", "chime",
];

function buildPracticePool(): readonly string[] {
  const seen = new Set<string>();
  const sources: readonly (readonly string[])[] = [
    WINTER_WORD_BANK,
    SUNKEN_BELL_WORD_BANK,
    FORGE_WORD_BANK,
    SKY_ISLAND_WORD_BANK,
    HAUNTED_WOOD_WORD_BANK,
    PRACTICE_STORYBOOK_EXTRAS,
  ];
  const out: string[] = [];
  for (const bank of sources) {
    for (const raw of bank) {
      const w = raw.trim().toLowerCase();
      if (w.length < 3 || w.length > 10) continue;
      if (!/^[a-z]+$/.test(w)) continue;
      if (seen.has(w)) continue;
      seen.add(w);
      out.push(w);
    }
  }
  return out;
}

export const PRACTICE_WORD_POOL: readonly string[] = buildPracticePool();

const WARMUP_KEYS = ["f", "j", "d", "k", "s", "l"] as const;

export interface FocusKeySummary {
  key: string;
  /** Accuracy 0..1, or null if the key has never been typed yet. */
  accuracy: number | null;
  avgMs: number;
  total: number;
  reason: "accuracy" | "speed" | "warmup";
}

export interface PracticeDrillRound {
  focusKeys: string[];
  mode: "focus" | "single" | "warmup";
  words: string[];
}

export interface KeyAccuracyDelta {
  key: string;
  beforePct: number | null;
  afterPct: number | null;
  deltaPct: number | null;
}

export interface DrillSummary {
  wordsCompleted: number;
  accuracyPct: number;
  wpm: number;
  keyDeltas: KeyAccuracyDelta[];
}

function keyAccuracy(stat: KeyStat | undefined): number | null {
  if (!stat) return null;
  const total = stat.hits + stat.misses;
  return total > 0 ? stat.hits / total : null;
}

function keyAvgMs(stat: KeyStat | undefined): number {
  if (!stat || !stat.latencySamples || stat.latencySamples <= 0) return 0;
  return (stat.totalMs ?? 0) / stat.latencySamples;
}

/** Rank up to `count` focus letters (a–z) using `findStruggleLetters` first,
 *  then any practiced letters, falling back to home-row warm-up keys. */
export function rankFocusKeys(
  stats: Readonly<Record<string, KeyStat>>,
  count = 3,
): FocusKeySummary[] {
  const chosen: FocusKeySummary[] = [];
  const used = new Set<string>();

  const struggle = [...findStruggleLetters(stats)].filter((k) => /^[a-z]$/.test(k));
  const struggleEntries = struggle
    .map((k) => {
      const st = stats[k];
      const total = (st?.hits ?? 0) + (st?.misses ?? 0);
      const accuracy = keyAccuracy(st);
      const avgMs = keyAvgMs(st);
      const reason: "accuracy" | "speed" =
        accuracy !== null && accuracy < 0.94 ? "accuracy" : "speed";
      return { key: k, accuracy, avgMs, total, reason };
    })
    .sort(
      (a, b) =>
        (a.accuracy ?? 1) - (b.accuracy ?? 1) || b.avgMs - a.avgMs,
    );

  for (const entry of struggleEntries) {
    if (chosen.length >= count) break;
    used.add(entry.key);
    chosen.push(entry);
  }

  if (chosen.length < count) {
    const practiced = Object.entries(stats)
      .filter(([k, s]) => /^[a-z]$/.test(k) && !used.has(k) && s.hits + s.misses > 0)
      .map(([k, s]) => {
        const total = s.hits + s.misses;
        const accuracy = s.hits / total;
        const avgMs = keyAvgMs(s);
        const reason: "accuracy" | "speed" = accuracy < 0.94 ? "accuracy" : "speed";
        return { key: k, accuracy, avgMs, total, reason };
      })
      .sort((a, b) => a.accuracy - b.accuracy || b.avgMs - a.avgMs);

    for (const entry of practiced) {
      if (chosen.length >= count) break;
      used.add(entry.key);
      chosen.push(entry);
    }
  }

  if (chosen.length === 0) {
    for (const k of WARMUP_KEYS) {
      if (chosen.length >= count) break;
      chosen.push({
        key: k,
        accuracy: null,
        avgMs: 0,
        total: 0,
        reason: "warmup",
      });
    }
  }

  return chosen;
}

function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function scoreWordForFocus(word: string, focusKeys: readonly string[]): number {
  let score = 0;
  for (let i = 0; i < focusKeys.length; i++) {
    const k = focusKeys[i]!;
    let occurrences = 0;
    for (let c = 0; c < word.length; c++) {
      if (word[c] === k) occurrences++;
    }
    if (occurrences > 0) {
      // Reward distinct focus hits and give extra pull to the #1 weakest key.
      const weight = i === 0 ? 4 : 3;
      score += weight + Math.min(2, occurrences - 1);
    }
  }
  return score;
}

/** Build a round of distinct practice words biased heavily toward the player's
 *  focus keys (or exclusively containing `singleKey` in single-key mode). */
export function buildPracticeDrill(opts: {
  stats: Readonly<Record<string, KeyStat>>;
  singleKey?: string;
  count?: number;
  exclude?: readonly string[];
  rng?: () => number;
}): PracticeDrillRound {
  const count = Math.max(1, opts.count ?? 10);
  const rng = opts.rng ?? Math.random;
  const excludeSet = new Set((opts.exclude ?? []).map((w) => w.toLowerCase()));
  const rawSingle = opts.singleKey?.toLowerCase();
  const singleKey = rawSingle && /^[a-z]$/.test(rawSingle) ? rawSingle : undefined;

  const baseCandidates = PRACTICE_WORD_POOL.filter((w) => !excludeSet.has(w));
  const pool =
    baseCandidates.length >= count ? baseCandidates : PRACTICE_WORD_POOL.slice();

  if (singleKey) {
    const matching = seededShuffle(
      pool.filter((w) => w.includes(singleKey)),
      rng,
    );
    const words = matching.slice(0, count);
    if (words.length < count) {
      const picked = new Set(words);
      // Allow previously excluded matches before pulling unrelated words.
      const extraMatches = seededShuffle(
        PRACTICE_WORD_POOL.filter((w) => w.includes(singleKey) && !picked.has(w)),
        rng,
      );
      for (const w of extraMatches) {
        if (words.length >= count) break;
        picked.add(w);
        words.push(w);
      }
      if (words.length < count) {
        for (const w of seededShuffle(PRACTICE_WORD_POOL, rng)) {
          if (words.length >= count) break;
          if (!picked.has(w)) {
            picked.add(w);
            words.push(w);
          }
        }
      }
    }
    return { focusKeys: [singleKey], mode: "single", words };
  }

  const ranked = rankFocusKeys(opts.stats, 3);
  const focusKeys = ranked.map((r) => r.key);
  const allWarmup = ranked.every((r) => r.reason === "warmup");

  const scored = seededShuffle(pool, rng).map((word) => ({
    word,
    score: scoreWordForFocus(word, focusKeys),
  }));
  const matching = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  const filler = scored.filter((s) => s.score === 0);

  const minFocusWords = Math.min(matching.length, Math.ceil(count * 0.8));
  const words: string[] = [];
  const picked = new Set<string>();

  for (const item of matching) {
    if (words.length >= count) break;
    if (!picked.has(item.word)) {
      picked.add(item.word);
      words.push(item.word);
    }
  }
  if (words.length < minFocusWords) {
    for (const w of seededShuffle(PRACTICE_WORD_POOL, rng)) {
      if (words.length >= minFocusWords) break;
      if (!picked.has(w) && scoreWordForFocus(w, focusKeys) > 0) {
        picked.add(w);
        words.push(w);
      }
    }
  }
  for (const item of filler) {
    if (words.length >= count) break;
    if (!picked.has(item.word)) {
      picked.add(item.word);
      words.push(item.word);
    }
  }

  return {
    focusKeys,
    mode: allWarmup ? "warmup" : "focus",
    words: seededShuffle(words, rng),
  };
}

/** Summarize a completed Practice Desk round with safe zero-division guards. */
export function computeDrillSummary(input: {
  wordsCompleted: number;
  hits: number;
  misses: number;
  durationMs: number;
  focusKeys: readonly string[];
  beforeStats: Readonly<Record<string, KeyStat>>;
  afterStats: Readonly<Record<string, KeyStat>>;
}): DrillSummary {
  const attempts = input.hits + input.misses;
  const accuracyPct = attempts > 0 ? Math.round((input.hits / attempts) * 100) : 100;
  const wpm =
    input.durationMs > 0 && input.hits > 0
      ? Math.round((input.hits / 5) / (input.durationMs / 60000))
      : 0;

  const keyDeltas: KeyAccuracyDelta[] = input.focusKeys.map((rawKey) => {
    const key = rawKey.toLowerCase();
    const beforeAcc = keyAccuracy(input.beforeStats[key]);
    const afterAcc = keyAccuracy(input.afterStats[key]);
    const beforePct = beforeAcc !== null ? Math.round(beforeAcc * 100) : null;
    const afterPct = afterAcc !== null ? Math.round(afterAcc * 100) : null;
    const deltaPct =
      beforePct !== null && afterPct !== null ? afterPct - beforePct : null;
    return { key, beforePct, afterPct, deltaPct };
  });

  return {
    wordsCompleted: input.wordsCompleted,
    accuracyPct,
    wpm,
    keyDeltas,
  };
}
