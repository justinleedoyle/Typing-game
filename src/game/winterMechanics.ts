// Pure Winter Mountain mechanics — the candle economy + the circler enemy's
// weave path. Kept Phaser-free so they're unit-testable (the real-time scene
// can't be automated — hidden-tab rAF freeze).

/** The wounded fox needs both Wren's reassurance and Sigrid's trail.
 * A cairn can bring her back only along that route. */
export function foxCanReturn(spared: boolean, trail: string | null | undefined): boolean {
  return spared && trail === "huntress";
}

export function winterAftermathHint(spared: boolean, trail: string | null): string {
  const cairn = foxCanReturn(spared, trail) ? "The fox may return to a cairn."
    : "A cairn gives a token that forgives a slip in Sunken Bell.";
  return cairn + " The pelt blocks the cold in the final battle.";
}

// ─── Candle economy ──────────────────────────────────────────────────────────
//
// Candles are a PERSISTENT pool across all of Act 2 (they already carried
// between waves). The Tier 1 change: losing all of them no longer hands back a
// full tank, and clean play earns them back — so candles are a real economy,
// not a per-attempt refill.

/** Candles the wave-reset (all candles lost) relights — a floor, NOT full. You
 *  retry the wave on the brink, not with a fresh tank. */
export const CANDLE_RESET_FLOOR = 1;

/** One candle snuffed by a wolf reaching Wren. Clamped at 0. */
export function candleAfterHit(candles: number): number {
  return Math.max(0, candles - 1);
}

/** Clean-wave bonus: clearing a wave without losing a candle relights one,
 *  capped at `max`. Skill refills the economy, not time. */
export function candleAfterCleanWave(candles: number, max: number): number {
  return Math.min(max, candles + 1);
}

// ─── Circler enemy ───────────────────────────────────────────────────────────
//
// The flanking wolf starts and finishes on the same strip of snow.
// Its entire arc stays above the bottom edge of the painted trail.

export const CIRCLER_AMPLITUDE = 70;
export const CIRCLER_CYCLES = 2;

/** Each excursion climbs the bank, then eases back to the path. */
export function circlerY(
  restY: number,
  progress: number,
  amplitude: number = CIRCLER_AMPLITUDE,
  cycles: number = CIRCLER_CYCLES,
): number {
  return restY - Math.sin(progress * cycles * Math.PI) ** 2 * amplitude;
}
