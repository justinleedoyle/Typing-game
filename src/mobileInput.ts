// Bridge an on-screen keyboard into the rest of the game on touch devices.
//
// Phaser's keyboard plugin listens for native `keydown` events on `window`.
// Mobile browsers never fire those for character keys unless a text input is
// focused, and there's no text input in the game itself -- the canvas takes
// `keydown` straight off the OS keyboard on desktop, which doesn't exist on
// a phone.
//
// Trick: keep a hidden, always-empty <input> in the DOM. Tap on the canvas
// focuses it, which pops the on-screen keyboard up. For every character the
// user types, synthesize a `KeyboardEvent('keydown')` on `window` with the
// matching `key` -- Phaser's pipeline picks it up unchanged, every scene's
// onKeyDown handler runs the same code path it does on desktop.

const isCoarsePointerDevice = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(pointer: coarse)").matches;

export function installMobileKeyboardBridge(): void {
  if (!isCoarsePointerDevice()) return;

  const input = document.getElementById(
    "mobile-keyboard-bridge",
  ) as HTMLInputElement | null;
  if (!input) return;

  // Track IME composition so Android/Gboard/CJK keyboards don't emit duplicated
  // substrings while composing.
  let composing = false;
  input.addEventListener("compositionstart", () => {
    composing = true;
  });
  input.addEventListener("compositionend", (e) => {
    composing = false;
    const data = e.data;
    input.value = "";
    if (!data) return;
    for (const ch of data) {
      dispatchKey(ch);
    }
  });

  // Track whether the user is actively typing on a physical hardware keyboard
  // attached to a tablet/touch laptop — if so, ignore synthetic bridge input.
  let hardwareKeyboardSeen = false;
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.isTrusted && e.key && e.key !== "Unidentified" && e.key !== "Process") {
        hardwareKeyboardSeen = true;
      }
    },
    true,
  );

  // The element is pointer-events:none so the focusing tap can pass through
  // to the canvas. We focus programmatically from a tap anywhere in #app.
  const focusInput = (): void => {
    if (hardwareKeyboardSeen) return;
    if (document.activeElement !== input) {
      input.focus({ preventScroll: true });
    }
  };

  const app = document.getElementById("app");
  if (app) {
    app.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") {
        hardwareKeyboardSeen = false;
        focusInput();
      }
    });
  }

  // Re-grab focus if anything in the page steals it on touch devices.
  window.addEventListener("focus", focusInput);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) focusInput();
  });

  const dispatchKey = (key: string): void => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );
  };

  // Seed a zero-width sentinel so Android/iOS soft keyboards still emit
  // `deleteContentBackward` when the user presses Backspace on an "empty" box.
  const SENTINEL = "\u200b";
  input.value = SENTINEL;

  input.addEventListener("input", (e) => {
    if (composing || hardwareKeyboardSeen) return;
    const ie = e as InputEvent;

    if (ie.inputType === "deleteContentBackward") {
      input.value = SENTINEL;
      dispatchKey("Backspace");
      return;
    }

    if (ie.inputType === "insertLineBreak") {
      input.value = SENTINEL;
      dispatchKey("Enter");
      return;
    }

    const raw = input.value.replaceAll(SENTINEL, "");
    input.value = SENTINEL;

    const data = ie.data ? ie.data.replaceAll(SENTINEL, "") : raw;
    if (!data) return;
    for (const ch of data) {
      dispatchKey(ch);
    }
  });

  focusInput();
}
