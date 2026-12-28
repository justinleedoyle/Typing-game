// Shared keyboard event filtering and modifier decoding across all scenes.
//
// Centralizes the browser edge cases every scene used to miss or duplicate:
// - Ignores key-repeat (`event.repeat`) so holding a key never floods misses.
// - Ignores Ctrl/Meta browser shortcuts (except callers checking Ctrl+Shift+P).
// - Calls preventDefault() on `/`, `'`, `Space`, and `Backspace` so browsers
//   like Firefox never steal focus with Quick Find or scroll the page.
// - Reads `event.shiftKey` and `event.altKey` directly instead of fragile
//   manual keydown/keyup booleans that stick on Alt+Tab / window blur.
// - Decodes physical `event.code` (`KeyA`..`KeyZ`) when `event.altKey` is held
//   so macOS Option+letter dead-keys (å, ß, ç, "Dead") still produce clean ASCII
//   letters for Alt/Wild spell claims.

import { applyMobileModifiers } from "./mobileModifiers";

export interface DecodedKeyEvent {
  /** Character string to pass to TypingInputController (or "Backspace"/"Escape"). */
  key: string;
  /** True when Shift was held (for Shift spell claims). */
  spell: boolean;
  /** True when Alt was held (or Wild Cast was armed via Tab). */
  alt: boolean;
  /** True when CapsLock is active on this keyboard event. */
  capsLock: boolean;
  /** True when `Tab` was pressed (scenes can use this to arm Wild Cast). */
  isTabToggle: boolean;
}

const PREVENT_DEFAULT_KEYS = new Set(["/", "'", " ", "Backspace", "Tab"]);

export function decodeKeyboardEvent(
  event: KeyboardEvent,
  opts: { allowEnter?: boolean; allowTab?: boolean } = {},
): DecodedKeyEvent | null {
  if (event.repeat) return null;
  if (event.ctrlKey || event.metaKey) return null;

  const rawKey = event.key;
  if (!rawKey) return null;

  if (PREVENT_DEFAULT_KEYS.has(rawKey)) {
    event.preventDefault();
  }

  if (rawKey === "Tab") {
    if (!opts.allowTab) return null;
    return {
      key: "Tab",
      spell: false,
      alt: false,
      capsLock: event.getModifierState?.("CapsLock") ?? false,
      isTabToggle: true,
    };
  }

  if (rawKey === "Backspace" || rawKey === "Escape") {
    if (rawKey === "Escape") {
      applyMobileModifiers("Escape", false, false);
    }
    return {
      key: rawKey,
      spell: false,
      alt: false,
      capsLock: event.getModifierState?.("CapsLock") ?? false,
      isTabToggle: false,
    };
  }

  if (rawKey === "Enter") {
    if (!opts.allowEnter) return null;
    const applied = applyMobileModifiers("Enter", event.shiftKey, event.altKey);
    return {
      key: applied.key,
      spell: applied.spell,
      alt: applied.alt,
      capsLock: event.getModifierState?.("CapsLock") ?? false,
      isTabToggle: false,
    };
  }

  // On macOS, Alt/Option+letter produces non-ASCII glyphs (e.g. `å`, `ß`) or
  // `"Dead"`. Recover the intended ASCII letter from physical `event.code` so
  // Alt/Wild claims work identically on macOS and Windows.
  if (event.altKey && /^Key[A-Z]$/.test(event.code)) {
    const base = event.code.slice(3);
    const recovered = event.shiftKey ? base : base.toLowerCase();
    const applied = applyMobileModifiers(recovered, event.shiftKey, true);
    return {
      key: applied.key,
      spell: applied.spell,
      alt: applied.alt,
      capsLock: event.getModifierState?.("CapsLock") ?? false,
      isTabToggle: false,
    };
  }

  if (rawKey.length !== 1) return null;

  const applied = applyMobileModifiers(rawKey, event.shiftKey, event.altKey);
  return {
    key: applied.key,
    spell: applied.spell,
    alt: applied.alt,
    capsLock: event.getModifierState?.("CapsLock") ?? false,
    isTabToggle: false,
  };
}

/** True if the event carries a CapsLock warning relevant to case-sensitive typing. */
export function isCapsLockOn(event: KeyboardEvent): boolean {
  return event.getModifierState?.("CapsLock") ?? false;
}
