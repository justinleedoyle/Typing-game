// Bridge an on-screen keyboard into the rest of the game on touch devices.
//
// Handles the real-world quirks of iOS Safari and Android Chrome/Gboard:
// - Uses `visualViewport` to resize `#viewport-root` cleanly above the soft
//   keyboard and notify Phaser to refresh its FIT scale.
// - Focuses the hidden <input> synchronously inside `touchend`/`click` so iOS
//   Safari honors the user-gesture requirement and opens the keyboard.
// - Streams Android Gboard IME compositions live via `diffCompositionValue`
//   instead of swallowing characters until compositionend.
// - Normalizes smart quotes/apostrophes/dashes into ASCII.
// - Deduplicates recent trusted `keydown` events against matching `input`
//   events without permanently disabling the bridge on Backspace/Enter.
// - Wires the compact storybook dock (`Keyboard`, `Shift`, `Wild`, `Space`).

import {
  diffCompositionValue,
  normalizeMobileText,
  SENTINEL,
  shouldSynthesizeShift,
  TrustedKeyDeduper,
} from "./game/mobileInputLogic";
import {
  isMobileShiftArmed,
  isMobileWildArmed,
  onMobileModifiersChange,
  toggleMobileShift,
  toggleMobileWild,
} from "./game/mobileModifiers";

let suppressFocusUntilMs = 0;

/** Call from interactive Phaser UI buttons (Pause, menu toggles) so the same
 *  touch gesture does not bubble into `#app` and pop open the soft keyboard. */
export function suppressNextMobileKeyboardFocus(windowMs = 260): void {
  suppressFocusUntilMs = Math.max(suppressFocusUntilMs, performance.now() + windowMs);
}

export const isTouchDevice = (): boolean =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(pointer: coarse)").matches;

export function installMobileKeyboardBridge(onViewportResize?: () => void): void {
  if (!isTouchDevice()) return;

  const docEl = document.documentElement;
  docEl.classList.add("is-touch-device");

  const viewportRoot = document.getElementById("viewport-root");
  const app = document.getElementById("app");
  const input = document.getElementById(
    "mobile-keyboard-bridge",
  ) as HTMLInputElement | null;
  const rotateDismiss = document.getElementById("mob-rotate-dismiss");
  const kbdBtn = document.getElementById("mob-kbd-btn");
  const shiftBtn = document.getElementById("mob-shift-btn");
  const wildBtn = document.getElementById("mob-wild-btn");
  const spaceBtn = document.getElementById("mob-space-btn");
  const escBtn = document.getElementById("mob-esc-btn");

  const updateViewportLayout = (): void => {
    const vv = window.visualViewport;
    const width = vv ? vv.width : window.innerWidth;
    const height = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;

    if (viewportRoot) {
      viewportRoot.style.width = `${Math.round(width)}px`;
      viewportRoot.style.height = `${Math.round(height)}px`;
      viewportRoot.style.top = `${Math.round(offsetTop)}px`;
    }

    const portrait = height > width && width < 760;
    docEl.classList.toggle("is-portrait", portrait);
    onViewportResize?.();
  };

  updateViewportLayout();
  window.addEventListener("resize", updateViewportLayout);
  window.addEventListener("orientationchange", () => {
    window.setTimeout(updateViewportLayout, 120);
  });
  window.visualViewport?.addEventListener("resize", updateViewportLayout);
  window.visualViewport?.addEventListener("scroll", updateViewportLayout);

  rotateDismiss?.addEventListener("click", () => {
    docEl.classList.add("rotate-tip-dismissed");
    updateViewportLayout();
  });

  if (!input) return;

  const deduper = new TrustedKeyDeduper();
  let composing = false;
  let lastComposition = "";

  const dispatchKey = (key: string, forceShift = false): void => {
    if (deduper.consumeIfRecent(key, performance.now())) return;
    window.dispatchEvent(
      new KeyboardEvent("keydown", {
        key,
        shiftKey: forceShift || shouldSynthesizeShift(key),
        bubbles: true,
        cancelable: true,
      }),
    );
  };

  const resetInputSentinel = (): void => {
    input.value = SENTINEL;
    try {
      input.setSelectionRange(SENTINEL.length, SENTINEL.length);
    } catch {
      // Some mobile engines throw when setting selection on unfocused inputs.
    }
  };

  const applyDiff = (prev: string, next: string): void => {
    const diff = diffCompositionValue(prev, next);
    for (let i = 0; i < diff.backspaces; i += 1) {
      dispatchKey("Backspace");
    }
    for (const ch of diff.insert) {
      dispatchKey(ch);
    }
  };

  // Track trusted native keydowns (physical Bluetooth keyboards or browsers
  // that emit both keydown + input) so we deduplicate without killing the bridge.
  window.addEventListener(
    "keydown",
    (e) => {
      if (!e.isTrusted || !e.key) return;
      if (e.key === "Unidentified" || e.key === "Process" || e.key === "Dead") return;
      deduper.record(e.key, performance.now());
    },
    true,
  );

  const syncDockState = (): void => {
    const shiftOn = isMobileShiftArmed();
    const wildOn = isMobileWildArmed();
    shiftBtn?.classList.toggle("armed-shift", shiftOn);
    shiftBtn?.setAttribute("aria-pressed", shiftOn ? "true" : "false");
    wildBtn?.classList.toggle("armed-wild", wildOn);
    wildBtn?.setAttribute("aria-pressed", wildOn ? "true" : "false");
    kbdBtn?.classList.toggle("kbd-active", document.activeElement === input);
  };

  onMobileModifiersChange(syncDockState);
  input.addEventListener("focus", syncDockState);
  input.addEventListener("blur", syncDockState);

  const focusInputSync = (): void => {
    resetInputSentinel();
    input.focus({ preventScroll: true });
    syncDockState();
  };

  // Synchronous focus inside touchend/click is required by iOS Safari to pop
  // the soft keyboard reliably. Only trigger when tapping the canvas area and
  // no interactive Phaser UI button requested suppression.
  if (app) {
    const onCanvasGesture = (e: Event): void => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest("#mobile-dock, #mobile-rotate-tip")) return;
      if (performance.now() < suppressFocusUntilMs) return;
      focusInputSync();
    };
    app.addEventListener("touchend", onCanvasGesture, { passive: true });
    app.addEventListener("click", onCanvasGesture);
  }

  // Keep the soft keyboard open when tapping dock buttons. Fire directly on
  // touchend because touchstart.preventDefault() suppresses synthesized click
  // events on iOS Safari and Android Chrome, with a deduped click fallback for
  // mouse/pointer input.
  const preventBlur = (e: Event): void => {
    e.preventDefault();
  };
  const bindDockButton = (
    btn: HTMLElement | null,
    action: () => void,
  ): void => {
    if (!btn) return;
    let lastTouchAt = -1000;
    btn.addEventListener("pointerdown", preventBlur);
    btn.addEventListener("touchstart", preventBlur, { passive: false });
    btn.addEventListener("touchend", (e) => {
      e.preventDefault();
      lastTouchAt = performance.now();
      action();
    });
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      if (performance.now() - lastTouchAt < 500) return;
      action();
    });
  };

  bindDockButton(kbdBtn, focusInputSync);
  bindDockButton(shiftBtn, () => {
    toggleMobileShift();
  });
  bindDockButton(wildBtn, () => {
    toggleMobileWild();
  });
  bindDockButton(spaceBtn, () => {
    dispatchKey(" ");
  });
  bindDockButton(escBtn, () => {
    input.blur();
    dispatchKey("Escape");
  });

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateViewportLayout();
  });

  resetInputSentinel();

  input.addEventListener("compositionstart", () => {
    composing = true;
    lastComposition = "";
  });

  input.addEventListener("compositionend", (e) => {
    composing = false;
    const raw = e.data ? normalizeMobileText(e.data) : normalizeMobileText(input.value);
    if (raw !== lastComposition) {
      applyDiff(lastComposition, raw);
    }
    lastComposition = "";
    resetInputSentinel();
  });

  input.addEventListener("input", (e) => {
    const ie = e as InputEvent;

    if (ie.inputType === "deleteContentBackward") {
      if (composing) {
        const next = normalizeMobileText(input.value);
        applyDiff(lastComposition, next);
        lastComposition = next;
        return;
      }
      resetInputSentinel();
      dispatchKey("Backspace");
      return;
    }

    if (ie.inputType === "insertLineBreak" || ie.inputType === "insertParagraph") {
      composing = false;
      lastComposition = "";
      resetInputSentinel();
      dispatchKey("Enter");
      return;
    }

    if (composing) {
      const next = normalizeMobileText(input.value);
      applyDiff(lastComposition, next);
      lastComposition = next;
      return;
    }

    const fromValue = normalizeMobileText(input.value);
    resetInputSentinel();

    const data = ie.data ? normalizeMobileText(ie.data) : fromValue;
    if (!data) return;
    for (const ch of data) {
      dispatchKey(ch);
    }
  });

  syncDockState();
}
