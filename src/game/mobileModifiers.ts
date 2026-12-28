// Pure, DOM-free state for touch-device Shift and Wild (Alt) modifier pills.
// Sticky Shift stays armed across multi-letter capital commands (e.g. `TURN`,
// `DOWN`) and clears on Space, Enter, Escape, or a second tap. Wild (Alt) arms
// for the first keystroke of a word and auto-clears immediately afterward.

let shiftArmed = false;
let wildArmed = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of listeners) {
    fn();
  }
}

export function isMobileShiftArmed(): boolean {
  return shiftArmed;
}

export function isMobileWildArmed(): boolean {
  return wildArmed;
}

export function toggleMobileShift(): boolean {
  shiftArmed = !shiftArmed;
  notify();
  return shiftArmed;
}

export function toggleMobileWild(): boolean {
  wildArmed = !wildArmed;
  notify();
  return wildArmed;
}

export function clearMobileModifiers(): void {
  if (!shiftArmed && !wildArmed) return;
  shiftArmed = false;
  wildArmed = false;
  notify();
}

export function onMobileModifiersChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function applyMobileModifiers(
  rawKey: string,
  eventShift: boolean,
  eventAlt: boolean,
): { key: string; spell: boolean; alt: boolean } {
  if (rawKey === " " || rawKey === "Enter" || rawKey === "Escape") {
    clearMobileModifiers();
    return { key: rawKey, spell: eventShift, alt: eventAlt };
  }

  const spell = eventShift || shiftArmed;
  const alt = eventAlt || wildArmed;
  const key = shiftArmed && /^[a-z]$/.test(rawKey) ? rawKey.toUpperCase() : rawKey;

  if (wildArmed) {
    wildArmed = false;
    notify();
  }

  return { key, spell, alt };
}
