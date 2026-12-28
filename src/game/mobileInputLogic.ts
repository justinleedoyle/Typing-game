// Pure, DOM-free helpers for mobile soft-keyboard bridging (iOS Safari, Android
// Chrome/Gboard IME composition diffing, smart-punctuation normalization, and
// trusted-keydown deduplication).

export const SENTINEL = "\u200b";

/** Strip sentinel chars and convert mobile smart punctuation into ASCII. */
export function normalizeMobileText(text: string): string {
  return text
    .replaceAll(SENTINEL, "")
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u00a0/g, " ");
}

/** Compute minimal backspaces + insertions to transform `prev` into `next`. */
export function diffCompositionValue(
  prev: string,
  next: string,
): { backspaces: number; insert: string } {
  const limit = Math.min(prev.length, next.length);
  let k = 0;
  while (k < limit && prev[k] === next[k]) {
    k += 1;
  }
  return {
    backspaces: prev.length - k,
    insert: next.slice(k),
  };
}

/** True when a synthetic KeyboardEvent for `key` should carry `shiftKey: true`
 *  so mobile OS Shift capitals unlock Shift-gated tutorials and spells. */
export function shouldSynthesizeShift(key: string): boolean {
  return /^[A-Z]$/.test(key);
}

/** Tracks recent native trusted `keydown` events so a mobile browser that fires
 *  BOTH a trusted keydown and a matching `input` event never double-types,
 *  without permanently disabling the bridge after Backspace/Enter. */
export class TrustedKeyDeduper {
  private entries: Array<{ key: string; at: number }> = [];

  record(key: string, nowMs: number): void {
    this.prune(nowMs);
    this.entries.push({ key, at: nowMs });
  }

  consumeIfRecent(key: string, nowMs: number, windowMs = 95): boolean {
    this.prune(nowMs, Math.max(250, windowMs));
    const idx = this.entries.findIndex(
      (entry) => entry.key === key && nowMs - entry.at <= windowMs,
    );
    if (idx === -1) return false;
    this.entries.splice(idx, 1);
    return true;
  }

  private prune(nowMs: number, maxAgeMs = 250): void {
    this.entries = this.entries.filter((entry) => nowMs - entry.at <= maxAgeMs);
  }
}
