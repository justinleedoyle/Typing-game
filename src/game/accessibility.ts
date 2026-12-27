// Shared runtime cache for AccessibilitySettings so TextWordTarget,
// WaveDirector, and livingScene can react live without passing SaveStore
// through every constructor.

import { defaultAccessibility, type AccessibilitySettings } from "./saveState";

let active: AccessibilitySettings = defaultAccessibility();

export function setActiveAccessibility(next: Partial<AccessibilitySettings>): void {
  active = { ...active, ...next };
}

export function getActiveAccessibility(): AccessibilitySettings {
  return active;
}

/** Font stack honoring the player's typingFont choice. */
export function getTypingFontFamily(fallbackSerif: string): string {
  return active.typingFont === "sans"
    ? '"Atkinson Hyperlegible", system-ui, -apple-system, sans-serif'
    : fallbackSerif;
}

/** Multiplier applied to TextWordTarget font sizes when Large Words is on. */
export function getWordSizeScale(): number {
  return active.wordSize === "large" ? 1.18 : 1.0;
}

/** Duration multiplier for moving threats when Slow Mode (0.72× speed) is on. */
export function getSlowModeDurationMult(): number {
  return active.slowMode ? 1 / 0.72 : 1.0;
}
