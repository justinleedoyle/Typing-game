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
 * gestures and control labels for the current touch layout. */
export function touchInstructions(text: string, reading = false, browsing = false): string {
  // Once the keyboard is visible, the normal typed shortcuts are enough.
  if (browsing) {
    text = text
      .replace(/^Turn the page or type a realm name to jump to its chapter\./, "Use Next or tap Show keys and type contents to find a chapter.")
      .replace(/^Type a realm name, then a title\./, "Tap Show keys and type a realm below. In its chapter, do the same for a discovery.")
      .replace("Type overview to return to the first page.", "Tap Show keys, then type overview to go back.");
  }
  return text
    .replace(/\bBackspace\b/g, "⌫")
    .replace("Watch the blue rhythm ring below. Start a word as it opens, then finish its letters freely.",
      "When the keys return, start a word on blue. Finish its letters at your own pace.")
    .replace(/ Press Enter or Space to continue\.$/, reading ? "" : " Tap Enter to continue.")
    .replace(/Press Enter or Space to continue\b/g, reading ? "Tap Continue" : "Tap Enter to continue")
    .replace("Help the huntress · Type the visible phrase; Enter / Space continues each response.", "Type the phrase to help the huntress.")
    .replace("Match capitals and punctuation. Hold Shift for capitals.", "Match capitals and punctuation. ⇧ changes one letter. ⇪ locks capitals.")
    .replace("Hold Shift for capitals.", "Start in lowercase. Finish in capitals.")
    .replace(/hold Shift on the first letter/gi, m => (m.startsWith("H") ? "Tap" : "tap") + " ⇧ before the first letter")
    .replace("hold Shift for CAPITALS; release it for lowercase", "tap ⇪ for CAPITALS, then tap it again for lowercase")
    .replace("Hold Shift through uppercase OPEN.", "Type OPEN in capitals.")
    .replace("Hold Shift through each all-caps command.", "Type each command in capitals.")
    .replace("hold Shift through the capitals", "tap ⇪ when the capitals begin")
    .replace("Use Shift for CAPITAL order fragments.", "Start in lowercase. Finish in capitals.")
    .replace(/then hold Shift for "([A-Z]+)"/g, 'then "$1" in capitals')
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
type KeyWord = { matchCase?: boolean; remaining: string; relic?: boolean };

export class TypewriterKeys {
  shift = false;
  caps = false;
  alt = false;
  numbers = false;

  /** Suggest one key only if every visible target needs the same change.
   * Shift reverses Caps for one letter, so check the actual key legends. */
  private caseStep(words: readonly KeyWord[]): { key?: string; text: string } {
    const actions = words.filter(w => !w.relic);
    if (!actions.some(w => w.matchCase)) return { text: "" };
    if (actions.some(w => !w.matchCase || !/^[A-Za-z]/.test(w.remaining))) return { text: "Match case" };
    if (this.numbers) return { key: "ABC", text: "Tap ABC for letters" };
    const upper = this.caps !== this.shift;
    if (upper && actions.every(w => /^[a-z]/.test(w.remaining))) {
      return this.shift ? { key: "Shift", text: "Tap ⇧ for lowercase" } : { key: "Caps", text: "Tap ⇪ for lowercase" };
    }
    if (!upper && actions.every(w => /^[A-Z]/.test(w.remaining))) {
      if (this.shift) return { key: "Shift", text: "Tap ⇧ for capitals" };
      return actions.every(w => /^[A-Z]{2}/.test(w.remaining))
        ? { key: "Caps", text: "Tap ⇪ for capitals" } : { key: "Shift", text: "Tap ⇧ for one capital" };
    }
    return { text: "Match case" };
  }

  caseCue(words: readonly KeyWord[]): string { return this.caseStep(words).text; }

  /** Illuminate the actual next press, including the switch back to letters. */
  guidedKeys(expected: readonly string[], words: readonly KeyWord[]): readonly string[] {
    if (!expected.some(k => /^[a-z]$/.test(k))) return expected;
    const change = this.numbers ? "ABC" : this.caseStep(words).key;
    return change ? [change] : expected;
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
