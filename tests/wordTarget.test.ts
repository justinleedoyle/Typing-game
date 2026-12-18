// Exercise the target with inert drawing and scheduling. The forgive-reset
// cases below cover both reset calls that a single miss can trigger.

import { assert, assertEqual, suite } from "./_assert";

import {
  applyForgiveReset,
  TextWordTarget,
  type ForgiveResetState,
} from "../src/game/wordTarget";

await suite("Word target: only a visible physical action can point the keyboard back to the illustration", () => {
  for (const variation of [{}, { hidden: true }, { relic: true }, { direction: "left" }, { onProgress: undefined }]) {
    const events: unknown[] = [];
    const scene = {
      tweens: { add() {} },
      events: { emit(...values: unknown[]) { events.push(values); } },
    };
    const target: TextWordTarget = Object.assign(Object.create(TextWordTarget.prototype), {
      container: { scene, x: 1203, y: 422 }, word: "TURN", hidden: variation.hidden,
      opts: { scene, burstColor: null, onProgress() {}, onSettled() { events.push("save"); }, ...variation },
    });
    target.onComplete();
    assertEqual(events, Object.keys(variation).length ? ["save"] : ["save", ["almanac-word-landed", 1203, 422]],
      "only the landing position is sent, after the checkpoint and before the fade");
  }
});

await suite("Word target: only the moving prop controls its lettering through entry, idle, correction and exit", () => {
  for (const fixedToProp of [true, false]) {
    const animations: any[] = [];
    const scene = {
      time: { delayedCall(_delay: number, run: () => void) { run(); } },
      tweens: { add(options: any) { animations.push(options); } },
      events: { emit() {} },
    };
    const container = { scene, x: 1260, y: 706,
      setY(value: number) { this.y = value; }, setScale() {}, setAlpha() {}, destroy() {} };
    const order: string[] = [];
    const target: TextWordTarget = Object.assign(Object.create(TextWordTarget.prototype), {
      container, word: "seat", opts: { scene, fixedToProp, burstColor: null,
        onSettled() { order.push("settled"); }, onComplete() { order.push("complete"); } },
    });
    target.playEntryWake();
    assertEqual(container.y, fixedToProp ? 706 : 718, "only free words enter from below");
    target.playIdleFloat();
    assertEqual(animations.length, fixedToProp ? 1 : 2, "only free words start a looping float");
    target.setAnchorX(1221);
    target.miss();
    target.setAnchorX(1260);
    target.onComplete();
    const exit = animations.at(-1);
    assertEqual([order, exit.duration], [["settled"], 320], "the last letter still saves before the fade");
    if (fixedToProp) {
      assert(animations.every(animation => !("x" in animation || "y" in animation)),
        "no delayed animation can restore an old position over an edit");
    } else {
      assertEqual(animations.at(-2).x.to, 1221, "ordinary words keep their miss reaction");
      assertEqual(exit.y.to, container.y - 30, "ordinary words still lift as they fade");
    }
    exit.onComplete();
    assertEqual(order, ["settled", "complete"], "the normal response follows the fade exactly once");
  }
});

/** Simulate ONE miss against the forgive-reset machine, mirroring the scene:
 *  miss() clears `pending` at its start, then resetCursor() is called
 *  `resetCalls` times (2 in Standard/Purist — resetOnMiss + the controller; 1 in
 *  Forgiving — resetOnMiss only). A real reset (cursor→0) makes any later call
 *  in the SAME miss early-return, so we stop once it fires. */
function simulateMiss(
  state: ForgiveResetState,
  resetCalls: number,
): { state: ForgiveResetState; pardoned: boolean } {
  let s: ForgiveResetState = { tokens: state.tokens, pending: false };
  let didRealReset = false;
  for (let i = 0; i < resetCalls && !didRealReset; i++) {
    const r = applyForgiveReset(s);
    s = r.next;
    if (r.didReset) didRealReset = true;
  }
  return { state: s, pardoned: !didRealReset };
}

await suite("applyForgiveReset: no tokens → always resets for real", () => {
  const r = applyForgiveReset({ tokens: 0, pending: false });
  assert(r.didReset, "0 tokens, no pardon in flight → reset");
  assertEqual(r.next, { tokens: 0, pending: false }, "state unchanged");
});

await suite("applyForgiveReset: a Standard miss spends exactly ONE token", () => {
  // Standard mode calls resetCursor twice per miss; the pending guard must make
  // that ONE pardon, not two.
  let state: ForgiveResetState = { tokens: 2, pending: false };
  const m1 = simulateMiss(state, 2);
  assert(m1.pardoned, "miss 1 pardoned");
  assertEqual(m1.state.tokens, 1, "miss 1 spent exactly one token (not two)");
  const m2 = simulateMiss(m1.state, 2);
  assert(m2.pardoned, "miss 2 pardoned");
  assertEqual(m2.state.tokens, 0, "miss 2 spent the second token");
  const m3 = simulateMiss(m2.state, 2);
  assert(!m3.pardoned, "miss 3 resets for real (pool empty)");
  assertEqual(m3.state.tokens, 0, "tokens never go negative");
});

await suite("applyForgiveReset: consecutive misses don't pardon for free", () => {
  // Two misses with NO correct keystroke between them must each cost a token —
  // the bug this guards against is `pending` leaking across misses (infinite
  // forgiveness). simulateMiss clears pending per miss, mirroring miss().
  const m1 = simulateMiss({ tokens: 2, pending: false }, 2);
  const m2 = simulateMiss(m1.state, 2);
  assertEqual(m2.state.tokens, 0, "two back-to-back misses spent two tokens");
  assert(m1.pardoned && m2.pardoned, "both pardoned while tokens lasted");
});

await suite("applyForgiveReset: Forgiving mode (one reset call) also spends one", () => {
  // Forgiving difficulty: the controller does NOT reset, so only resetOnMiss
  // calls resetCursor (one call per miss). Still one token per miss.
  const m1 = simulateMiss({ tokens: 1, pending: false }, 1);
  assert(m1.pardoned, "pardoned");
  assertEqual(m1.state.tokens, 0, "one token spent");
  const m2 = simulateMiss(m1.state, 1);
  assert(!m2.pardoned, "next miss resets for real");
});

await suite("applyForgiveReset: a no-token target is a stable no-op machine", () => {
  // The common case (no unseal relic): every miss resets, state stays {0,false}.
  let m = simulateMiss({ tokens: 0, pending: false }, 2);
  assert(!m.pardoned, "resets");
  for (let i = 0; i < 5; i++) {
    m = simulateMiss(m.state, 2);
    assert(!m.pardoned, "still resets");
    assertEqual(m.state, { tokens: 0, pending: false }, "state stays stable");
  }
});
