import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";
import { TypingInputController } from "../src/game/typingInput";
import { INVOCATIONS, isSingleTargetOneShot, pickHardestEnemy } from "../src/game/oneShotInvocation";

// Exercise the actual polling, charge and fire logic with a stopped visual clock.
const url = new URL("../src/game/oneShotInvoker.ts", import.meta.url);
const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
const scene = source.statements.find(ts.isClassDeclaration)!;
const code = ts.transpileModule("class Invoker {\n" + scene.members.filter(m => ts.isMethodDeclaration(m)
  && ["poll", "becomeReady", "becomeCharging", "markSpent", "fire"].includes(m.name.getText(source)))
  .map(m => m.getText(source)).join("\n") + "\n}", { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const noop = () => {};
function fixture() {
  let soul = 100, active = true, enemies = ["first"];
  const input = new TypingInputController();
  const applied: string[] = [], fades: (() => void)[] = [];
  const graphic = { clear: noop, setText() { return this; }, setColor() { return this; }, setAlpha() { return this; } };
  const widget = {
    state: "charging", effect: "toll-strike", placeholder: graphic, titleText: graphic, barBg: graphic, barFill: graphic,
  };
  const bindings = {
    TextWordTarget: class {
      count = 0;
      constructor(readonly opts: any) {}
      visibleWord() { return { typed: this.opts.word.slice(0,this.count), remaining: this.remaining(), relic: this.opts.relic }; }
      remaining() { return this.opts.word.slice(this.count); }
      isComplete() { return this.count === this.opts.word.length; }
      onComplete() { this.opts.onSettled(); fades.push(this.opts.onComplete); }
      advance() { this.count++; } onClaim() {} onRelease() {} setDimmed() {} setCandidate() {} playEntryWake() {} destroy() {}
    }, INVOCATIONS, isSingleTargetOneShot, pickHardestEnemy, PALETTE: {}, PALETTE_HEX: {},
  };
  const Invoker = new Function(...Object.keys(bindings), code + "; return Invoker;")(...Object.values(bindings));
  const game = Object.assign(new Invoker(), {
    widgets: [widget], drawBar: noop, pulseCard: noop, setWidgetVisible: noop, updateChargeWake: noop,
    cfg: {
      scene: { tweens: { add: () => ({ stop: noop }) } }, typingInput: input,
      getThreats: () => enemies.map(enemy => ({ enemy, progress: 0.5, wordLength: 6 })),
      spendSoul: (cost: number) => { if (soul < cost) return false; soul -= cost; return true; },
      cost: 50, getSoul: () => soul, isActive: () => active, applyEffect: (_: unknown, targets: string[]) => applied.push(...targets),
    },
  });
  game.poll();
  return { game, input, widget, fades, applied, charge: () => soul, type: (word: string) => { for (const k of word) input.handleChar(k); },
    wave: (next: boolean, foes: string[]) => { active = next; enemies = foes; } };
}
await suite("Relics: no optional command can linger or keep input locked after a wave", () => {
  for (const typing of ["", "to"]) {
    const f = fixture();
    assert(f.input.visibleWords()[0].relic, "ready distinct from objective");
    f.type(typing); f.wave(false, []); f.game.poll();
    assertEqual([f.widget.state, f.input.hasPendingInput(), f.input.visibleWords().length], ["charging", false, 0], "idle and partial choices both clear");
    f.wave(true, ["next"]); f.game.poll();
    assertEqual(f.input.visibleWords()[0].remaining, "toll", "a new wave can charge afresh");
    f.wave(true, []); f.game.poll();
    assertEqual(f.input.visibleWords().length, 0, "no command with no eligible target");
    assertEqual(f.charge(), 100, "no accidental spend");
  }
});
await suite("Relics: spend on the chosen wave only, even if it ends during the fade", () => {
  const f = fixture();
  f.type("toll");
  assertEqual([f.applied, f.charge(), f.widget.state], [["first"], 50, "spent"], "affects the current foe immediately");
  f.wave(true, ["second"]); f.game.poll(); f.fades[0]();
  assertEqual(f.applied, ["first"], "no spillover into a new wave");
  const late = fixture();
  late.type("tol"); late.wave(false, []); late.type("l");
  assertEqual([late.applied, late.charge()], [[], 100], "inactive between polls costs nothing");
});
