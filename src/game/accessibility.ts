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

/** True on phone-sized coarse-pointer devices where floating words need extra legibility. */
export function isCompactMobileViewport(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches &&
    Math.min(window.innerWidth, window.innerHeight) < 620
  );
}

/** Multiplier applied to TextWordTarget font sizes when Large Words or compact mobile is active. */
export function getWordSizeScale(): number {
  if (isCompactMobileViewport()) {
    return active.wordSize === "large" ? 1.32 : 1.2;
  }
  return active.wordSize === "large" ? 1.18 : 1.0;
}

/** True when floating targets should show dark contrast backing plates. */
export function useCompactHighContrastPlates(): boolean {
  return active.highContrastPlates || isCompactMobileViewport();
}

/** Duration multiplier for moving threats when Slow Mode (0.72× speed) is on. */
export function getSlowModeDurationMult(): number {
  return active.slowMode ? 1 / 0.72 : 1.0;
}
