/** The on-screen typewriter speaks the same DOM key events as a hardware
 * keyboard. It never edits saves, chooses an answer, or advances a scene. */
export const LETTER_ROWS = [
  [..."qwertyuiop"],
  [..."asdfghjkl'"],
  ["Shift", ..."zxcvbnm", "Backspace"],
  ["Caps", "Alt", ",", ".", "?", "!", "-", ";", ":", "123"],
] as const;
export const NUMBER_ROWS = [
  [..."1234567890"],
  [..."@#$%&*()_+"],
  ["Shift", ..."/=\"[]<>", "Backspace"],
  ["Caps", "Alt", ",", ".", "?", "!", "-", ";", ":", "ABC"],
] as const;

/** Clicks produced by a real touch or mouse already sounded on pointerdown.
 * Switches, focused keys and explicit button activations may send only a
 * zero-detail click. A touch on a previous word cannot consume that click. */
export function standaloneKeyActivation(event: {
  detail: number; pointerType?: string; isTrusted: boolean; timeStamp: number;
  clientX: number; clientY: number; sourceCapabilities?: { firesTouchEvents?: boolean } | null;
}, pointerAt?: number): boolean {
  if (event.detail || event.pointerType || event.sourceCapabilities?.firesTouchEvents) return false;
  // Some WebKit touch clicks carry no detail or pointer type. Match their
  // coordinates to a recent press. Switch activations have no pointer location.
  const followsPress = pointerAt !== undefined && event.timeStamp >= pointerAt && event.timeStamp - pointerAt < 1500;
  return !(event.isTrusted && followsPress && (event.clientX !== 0 || event.clientY !== 0));
}

/** Captions are shared with the hardware game. These are the equivalent
 * gestures for the one-letter Shift key and the locking Caps key. */
export function touchInstructions(text: string, reading = false, capsOn = false): string {
  if (text === "Type TURN in capitals to command the golem.") {
    return capsOn ? "Type TURN to command the golem." : "Tap ⇪, then type TURN to command the golem.";
  }
  return text
    .replace(/\bBackspace\b/g, "⌫")
    .replace(/ Press Enter or Space to continue\.$/, reading ? "" : " Tap Enter to continue.")
    .replace(/Press Enter or Space to continue\b/g, reading ? "Tap Continue" : "Tap Enter to continue")
    .replace("Help the huntress · Type the visible phrase; Enter / Space continues each response.", "Type the phrase to help the huntress.")
    .replace("Hold Shift for capitals.", "Tap ⇪ for capitals and again for lowercase.")
    .replace(/hold Shift on the first letter/gi, m => (m.startsWith("H") ? "Tap" : "tap") + " ⇧ before the first letter")
    .replace("hold Shift for CAPITALS; release it for lowercase", "tap ⇪ for CAPITALS, then tap it again for lowercase")
    .replace("Hold Shift through uppercase OPEN.", "Tap ⇪, then type OPEN.")
    .replace("Hold Shift through TURN", "Tap ⇪, then type TURN")
    .replace("Hold Shift through each all-caps command.", "Use ⇪ for capitals. Tap again for lowercase.")
    .replace("hold Shift through the capitals", "tap ⇪ when the capitals begin")
    .replace("Use Shift for CAPITAL order fragments.", "Tap ⇪ for capitals and again for lowercase.")
    .replace("; Shift is free required typing here.", ". Use ⇧ for one capital or ⇪ for several.")
    .replace(/hold Shift/gi, m => m.startsWith("H") ? "Tap ⇪" : "tap ⇪");
}

export interface Stroke {
  key: string;
  code: string;
  shiftKey: boolean;
  altKey: boolean;
}

const punctuation: Record<string, string> = {
  "'": "Quote", '"': "Quote", ".": "Period", ",": "Comma", "?": "Slash",
  "!": "Digit1", "-": "Minus", ":": "Semicolon", ";": "Semicolon", " ": "Space",
};
export class TypewriterKeys {
  shift = false;
  caps = false;
  alt = false;
  numbers = false;

  /** Caps stays locked between commands. Describe it only when it would
   * produce the wrong case for every available letter, never for a space,
   * masked word or an ambiguous choice that allows either case. */
  caseCue(words: readonly { matchCase?: boolean; remaining: string; relic?: boolean }[]): string {
    const actions = words.filter(w => !w.relic);
    if (!actions.some(w => w.matchCase)) return "";
    if (this.caps && !this.shift && actions.every(w => w.matchCase && /^[a-z]/.test(w.remaining))) {
      return "Match case · ⇪ off";
    }
    return "Match case";
  }

  reset() { this.shift = this.caps = this.alt = this.numbers = false; }
  legend(name: string): string {
    return /^[a-z]$/.test(name) && this.caps !== this.shift ? name.toUpperCase() : name;
  }
  press(name: string): Stroke | null {
    switch (name) {
      case "Shift": this.shift = !this.shift; return null;
      case "Alt": this.alt = !this.alt; return null;
      case "Caps": this.caps = !this.caps; this.shift = false; return null;
      case "123": case "ABC": this.numbers = !this.numbers; this.shift = this.alt = false; return null;
    }
    const key = name === "Space" ? " " : this.legend(name);
    const letter = /^[a-z]$/i.test(key);
    const code = letter ? "Key" + key.toUpperCase() : /^\d$/.test(key) ? "Digit" + key : punctuation[key] ?? key;
    // Explicit punctuation keys should not inadvertently cast a spell.
    const stroke = { key, code, shiftKey: letter && key === key.toUpperCase(), altKey: this.alt && key.length === 1 };
    if (key === "Escape" || key === "Enter") this.reset();
    else if (key !== "Backspace") this.shift = this.alt = false;
    return stroke;
  }
}

export function sendStroke(stroke: Stroke, target: EventTarget = window): void {
  const init = { ...stroke, bubbles: true, cancelable: true };
  target.dispatchEvent(new KeyboardEvent("keydown", init));
  target.dispatchEvent(new KeyboardEvent("keyup", init));
  // Spells draw while their modifier is held. A one-shot touch has now
  // released it, even if there is no next printable key for a while.
  if (stroke.shiftKey) target.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", code: "ShiftLeft", bubbles: true }));
  if (stroke.altKey) target.dispatchEvent(new KeyboardEvent("keyup", { key: "Alt", code: "AltLeft", bubbles: true }));
}

/** Option can generate “Dead” or a symbol on a Mac. The two spell scenes use
 * the letter under the key. Ordinary text entry still uses the layout's key. */
export function spellLetter(event: Pick<KeyboardEvent, "key" | "code" | "altKey" | "shiftKey" | "ctrlKey" | "metaKey">): string {
  if (!event.altKey || event.metaKey || event.ctrlKey || /^[a-z]$/i.test(event.key) || !/^Key[A-Z]$/.test(event.code)) return event.key;
  return event.shiftKey ? event.code.slice(3) : event.code.slice(3).toLowerCase();
}

const PREF = "almanac:screen-keys";
let preference: boolean | undefined;
export function screenKeysChosen(): boolean {
  if (preference === undefined) {
    try {
      const value = localStorage.getItem(PREF);
      if (value === "on" || value === "off") preference = value === "on";
    } catch { /* Storage is optional for a layout preference. */ }
  }
  return preference ?? suggestScreenKeys();
}
export function suggestScreenKeys(): boolean {
  return matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0 || window.innerWidth <= 800;
}
export function chooseScreenKeys(enabled: boolean) {
  preference = enabled;
  try { localStorage.setItem(PREF, enabled ? "on" : "off"); } catch { /* keep this visit's selection */ }
  window.dispatchEvent(new Event("almanac-keyboard"));
}
