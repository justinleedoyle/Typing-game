// Unit tests for SessionStats, WaveDirector, and v2 SaveState migration/merging.
import "./_setup";
import { assert, assertEqual, suite } from "./_assert";
import { SessionStats, SPELL_COST } from "../src/game/sessionStats";
import { WaveDirector } from "../src/game/waveDirector";
import { CURRENT_SCHEMA_VERSION, emptySave, mergeSaves, migrate } from "../src/game/saveState";

await suite("sessionStats: Heart, Soul, Combo, and spending", async () => {
  const s = new SessionStats();
  assertEqual(s.getHeart(), 100, "starts clean");
  assertEqual(s.getSoul(), 0, "starts empty");
  for (let i = 0; i < 20; i++) s.record(true);
  assertEqual(s.getCombo(), 20, "combo counts clean presses");
  assert(s.canCast(SPELL_COST), "20 clean presses should afford a spell");
  assert(s.spendSoul(SPELL_COST), "spend succeeds");
  assert(!s.spendSoul(999), "over-spend rejected safely");
  s.record(false);
  assertEqual(s.getCombo(), 0, "miss breaks combo");
  assertEqual(s.getBestCombo(), 20, "best combo preserved after miss");
  assert(s.getHeart() < 100, "miss lowers rolling Heart");
  assertEqual(s.getSessionAccuracy(), 95, "20/21 hits rounds to 95%");
  s.recordWordCompleted();
  s.recordWordCompleted();
  assertEqual(s.getWordsCompleted(), 2, "words completed increments");
  s.reset();
  assertEqual(s.getBestCombo(), 0, "reset clears best combo");
  assertEqual(s.getWordsCompleted(), 0, "reset clears words completed");
  assertEqual(s.getSessionAccuracy(), 100, "reset restores clean session accuracy");
});

await suite("waveDirector: bounded intensity escalation", async () => {
  const fakeStats = { getWPM: () => 0 } as unknown as SessionStats;
  const d0 = new WaveDirector(fakeStats);
  assertEqual(d0.tier(), 0, "0 WPM -> tier 0");
  assertEqual(d0.advanceMs(10000), 10000, "tier 0 no shrink");
  const fastStats = { getWPM: () => 120 } as unknown as SessionStats;
  const dMax = new WaveDirector(fastStats);
  assertEqual(dMax.tier(), 4, "120 WPM capped at tier 4");
  assertEqual(dMax.advanceMs(10000), 6000, "max shrink is 40%");
  assertEqual(dMax.enemyCount(3), 5, "max extra enemies is +2");
});

await suite("saveState v2: migrate sanitizes corrupt fields & mergeSaves keeps offline progress", async () => {
  const corrupt = migrate({
    schemaVersion: 1,
    realms: null,
    satchel: "oops",
    difficulty: "nightmare",
    audioLevel: 99,
    almanacLore: ["winter-1", 42, "winter-1"],
  });
  assertEqual(corrupt.schemaVersion, CURRENT_SCHEMA_VERSION, "migrated to current schema");
  assertEqual(corrupt.satchel, [], "corrupt satchel sanitized to []");
  assertEqual(corrupt.difficulty, "standard", "invalid difficulty falls back to standard");
  assertEqual(corrupt.audioLevel, "medium", "invalid audioLevel falls back to medium");
  assertEqual(corrupt.almanacLore, ["winter-1"], "lore deduplicated and filtered");

  const local = {
    ...emptySave("Wren"),
    updatedAt: 2000,
    satchel: ["hunters-horn"],
    almanacLore: ["page-local"],
    keyStats: { k: { hits: 10, misses: 2, totalMs: 2000, latencySamples: 10 } },
    codex: { ...emptySave().codex, discoveredRelics: ["hunters-horn"], runsCompleted: 1 },
  };
  const cloud = {
    ...emptySave("Wren"),
    updatedAt: 1000,
    satchel: ["cairn-token"],
    almanacLore: ["page-cloud"],
    keyStats: { k: { hits: 4, misses: 1 }, q: { hits: 5, misses: 0 } },
    codex: { ...emptySave().codex, discoveredRelics: ["cairn-token"], runsCompleted: 2 },
  };
  const merged = mergeSaves(local, cloud);
  assertEqual(merged.satchel, ["hunters-horn"], "newer local wins run satchel");
  assert(merged.almanacLore.includes("page-local") && merged.almanacLore.includes("page-cloud"), "lore union-merged");
  assertEqual(merged.keyStats.k?.hits, 10, "higher hit count preserved");
  assertEqual(merged.keyStats.q?.hits, 5, "distinct key stats merged");
  assertEqual(merged.codex.runsCompleted, 2, "max runsCompleted preserved");
});
