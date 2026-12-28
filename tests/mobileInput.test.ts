// Unit tests for pure DOM-free mobile input logic and modifier pill state.

import assert from "node:assert/strict";
import {
  diffCompositionValue,
  SENTINEL,
  normalizeMobileText,
  shouldSynthesizeShift,
  TrustedKeyDeduper,
} from "../src/game/mobileInputLogic.ts";
import {
  applyMobileModifiers,
  clearMobileModifiers,
  isMobileShiftArmed,
  isMobileWildArmed,
  onMobileModifiersChange,
  toggleMobileShift,
  toggleMobileWild,
} from "../src/game/mobileModifiers.ts";

let passed = 0;
function test(name: string, fn: () => void): void {
  clearMobileModifiers();
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

console.log("mobileInput:");

test("normalizeMobileText strips sentinels and normalizes smart punctuation", () => {
  assert.equal(normalizeMobileText(`${SENTINEL}don\u2019t`), "don't");
  assert.equal(normalizeMobileText("can\u2018t\u02bcs"), "can't's");
  assert.equal(normalizeMobileText("\u201chi\u201d"), '"hi"');
  assert.equal(normalizeMobileText("a\u2013b\u2014c"), "a-b-c");
  assert.equal(normalizeMobileText(`a\u00a0b${SENTINEL}`), "a b");
});

test("diffCompositionValue handles incremental typing", () => {
  assert.deepEqual(diffCompositionValue("", "w"), { backspaces: 0, insert: "w" });
  assert.deepEqual(diffCompositionValue("w", "wi"), { backspaces: 0, insert: "i" });
  assert.deepEqual(diffCompositionValue("wi", "win"), { backspaces: 0, insert: "n" });
  assert.deepEqual(diffCompositionValue("win", "win"), { backspaces: 0, insert: "" });
});

test("diffCompositionValue handles mid-composition backspace", () => {
  assert.deepEqual(diffCompositionValue("win", "wi"), { backspaces: 1, insert: "" });
  assert.deepEqual(diffCompositionValue("wi", ""), { backspaces: 2, insert: "" });
});

test("diffCompositionValue handles autocorrect replacements", () => {
  assert.deepEqual(diffCompositionValue("teh", "the"), { backspaces: 2, insert: "he" });
  assert.deepEqual(diffCompositionValue("flmae", "flame"), { backspaces: 3, insert: "ame" });
});

test("shouldSynthesizeShift only flags uppercase ASCII letters", () => {
  assert.equal(shouldSynthesizeShift("T"), true);
  assert.equal(shouldSynthesizeShift("A"), true);
  assert.equal(shouldSynthesizeShift("Z"), true);
  assert.equal(shouldSynthesizeShift("t"), false);
  assert.equal(shouldSynthesizeShift("!"), false);
  assert.equal(shouldSynthesizeShift("1"), false);
  assert.equal(shouldSynthesizeShift(" "), false);
  assert.equal(shouldSynthesizeShift("Enter"), false);
});

test("TrustedKeyDeduper suppresses matching key within window and allows after", () => {
  const deduper = new TrustedKeyDeduper();
  deduper.record("a", 1000);
  assert.equal(deduper.consumeIfRecent("a", 1040), true);
  // Consumed once, so a second event with the same key passes through.
  assert.equal(deduper.consumeIfRecent("a", 1050), false);

  deduper.record("b", 2000);
  assert.equal(deduper.consumeIfRecent("b", 2120), false);
});

test("TrustedKeyDeduper allows distinct keys and stays usable after Backspace/Enter", () => {
  const deduper = new TrustedKeyDeduper();
  deduper.record("Backspace", 100);
  assert.equal(deduper.consumeIfRecent("a", 110), false);
  assert.equal(deduper.consumeIfRecent("Backspace", 120), true);

  deduper.record("Enter", 500);
  assert.equal(deduper.consumeIfRecent("Enter", 520), true);
  assert.equal(deduper.consumeIfRecent("k", 530), false);
});

test("toggleMobileShift stays armed across letters and clears on Space/Enter/Escape", () => {
  let changes = 0;
  const unsub = onMobileModifiersChange(() => {
    changes += 1;
  });

  assert.equal(isMobileShiftArmed(), false);
  assert.equal(toggleMobileShift(), true);
  assert.equal(isMobileShiftArmed(), true);

  assert.deepEqual(applyMobileModifiers("t", false, false), {
    key: "T",
    spell: true,
    alt: false,
  });
  assert.deepEqual(applyMobileModifiers("u", false, false), {
    key: "U",
    spell: true,
    alt: false,
  });
  assert.equal(isMobileShiftArmed(), true);

  for (const terminator of [" ", "Enter", "Escape"]) {
    if (!isMobileShiftArmed()) toggleMobileShift();
    assert.equal(isMobileShiftArmed(), true);
    assert.deepEqual(applyMobileModifiers(terminator, false, false), {
      key: terminator,
      spell: false,
      alt: false,
    });
    assert.equal(isMobileShiftArmed(), false);
  }

  assert.equal(changes, 6);
  unsub();
});

test("toggleMobileWild arms alt for one keystroke then auto-disarms", () => {
  assert.equal(isMobileWildArmed(), false);
  assert.equal(toggleMobileWild(), true);
  assert.equal(isMobileWildArmed(), true);

  assert.deepEqual(applyMobileModifiers("f", false, false), {
    key: "f",
    spell: false,
    alt: true,
  });
  assert.equal(isMobileWildArmed(), false);

  assert.deepEqual(applyMobileModifiers("o", false, false), {
    key: "o",
    spell: false,
    alt: false,
  });
});

console.log(`mobileInput: ${passed} passed\n`);
