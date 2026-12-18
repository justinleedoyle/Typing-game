import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";
import { EventEmitter } from "node:events";
import { chapterPreferences, NARRATION_LAYOUT_CHANGED, PRESENTATION_CHANGED } from "../src/game/presentation";

// Run the actual caption component with only the canvas display objects faked.
const url = new URL("../src/game/narrationManager.ts", import.meta.url);
const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
const declarations = source.statements.filter(ts.isVariableStatement).map(statement => statement.getText(source)).join("\n");
const owner = source.statements.find(ts.isClassDeclaration)!;
const code = ts.transpileModule(`${declarations}\n${owner.getText(source).replace(/^export /, "")}`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
let whispers = 0;
const Narration = new Function("Phaser", "SERIF", "PALETTE", "UI_CSS", "UI_HEX", "PRESENTATION_CHANGED", "NARRATION_LAYOUT_CHANGED", "chapterPreferences", "playQuietLordIntrusionSting",
  `${code}; return NarrationManager;`)(
  { Scenes: { Events: { SHUTDOWN: "shutdown", DESTROY: "destroy" } } }, "serif", { cream: "cream" }, { ink: "ink" }, {},
  PRESENTATION_CHANGED, NARRATION_LAYOUT_CHANGED, chapterPreferences, () => whispers++);

class Display {
  visible = true;
  text = "";
  width = 0;
  height = 0;
  x = 0;
  y = 0;
  color = "";
  depth = 0;
  scaleX = 1;
  destroyed = false;
  parentContainer?: Display;
  fontSize = 17;
  readonly shapes: Array<{ x: number; y: number; width: number; height: number }> = [];
  constructor(readonly style: { wordWrap?: { width: number }; fontSize?: string } = {}) {
    this.fontSize = Number.parseFloat(style.fontSize ?? "17");
  }
  private measure() {
    const lines = this.text.split("\n");
    const naturalWidth = Math.max(...lines.map(line => line.length * this.fontSize * 0.6));
    const wrapWidth = this.style.wordWrap?.width ?? Infinity;
    this.width = Math.min(naturalWidth, wrapWidth);
    this.height = Math.max(lines.length, Math.ceil(naturalWidth / wrapWidth)) * this.fontSize * 1.2;
  }
  setText(text: string) { this.text = text; this.measure(); return this; }
  setFontSize(size: number) { this.fontSize = size; this.measure(); return this; }
  setVisible(visible: boolean) { this.visible = visible; return this; }
  setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
  setY(y: number) { this.y = y; return this; }
  clear() { this.shapes.length = 0; return this; }
  fillRoundedRect(x: number, y: number, width: number, height: number) { this.shapes.push({ x, y, width, height }); return this; }
  setOrigin() { return this; }
  alpha = 1;
  setAlpha(alpha: number) { this.alpha = alpha; return this; }
  fillRect() { return this; }
  setDepth(depth: number) { this.depth = depth; return this; }
  setColor(color: string) { this.color = color; return this; }
  setScale(x: number) { this.scaleX = x; return this; }
  lineBetween() { return this; }
  fillStyle() { return this; }
  lineStyle() { return this; }
  strokeRoundedRect() { return this; }
  beginPath() { return this; }
  moveTo() { return this; }
  lineTo() { return this; }
  strokePath() { return this; }
  add(child: Display | Display[]) {
    for (const item of [child].flat()) item.parentContainer = this;
    return this;
  }
  bringToTop() { return this; }
  destroy() { this.destroyed = true; }
}

function caption(large = false, installedOnly = false) {
  const texts: Display[] = [];
  const graphics: Display[] = [];
  const preferences = { textScale: large ? "large" : "standard", reducedMotion: true, reducedFlashes: false };
  const store = { get: () => preferences };
  const events = new EventEmitter();
  const animations: Array<{ duration: number }> = [];
  const scene = {
    scale: { width: 1920, height: 1080 }, events,
    data: { get: () => store },
    tweens: { add(config: { duration: number }) { animations.push(config); }, killTweensOf() {} },
    add: {
      container: () => new Display(),
      graphics: () => { const display = new Display(); graphics.push(display); return display; },
      text: (_x: number, _y: number, text: string, style: ConstructorParameters<typeof Display>[0]) => {
        const display = new Display(style).setText(text); texts.push(display); return display;
      },
    },
  };
  const manager = new Narration(scene, {
    framed: true, ...(installedOnly ? {} : { store }),
  });
  return { manager, speaker: texts[0], body: texts[1], card: graphics[0], badge: graphics[2], preferences, events, animations };
}

await suite("speaker badges: long names stay on one measured line above standard and large captions", () => {
  for (const large of [false, true]) {
    const { manager, speaker, body, card, badge } = caption(large);
    const dialogue = "The scholar-spirit guards the summit. It will ask you things. Answer carefully.";
    for (const name of ["Lantern-Lighter", "Scholar-Spirit", "Old Gregor", "Runa"]) {
      manager.sayRaw(dialogue, { speakerName: name });
      assertEqual(speaker.text, name, "authored speaker name is intact without an inserted line break");
      assertEqual(speaker.fontSize, 17, "long names retain the readable standard badge size");
      const tab = badge.shapes[0];
      assert(tab.width >= speaker.width + 30, "badge grows to the measured name with horizontal padding");
      assert(tab.y + tab.height <= -body.height / 2 - 6, "badge leaves six pixels above the dialogue text bounds");
      assert(tab.x + tab.width <= card.shapes[0].x + card.shapes[0].width - 28, "badge fits inside caption side margins");
      assertEqual(body.text, dialogue, "speaker sizing leaves dialogue content unchanged");
      assertEqual(body.style.wordWrap?.width, 920, "speaker sizing leaves dialogue wrap width unchanged");
      assertEqual(body.fontSize, large ? 37 : 30, "dialogue text preference remains independent");
    }
    manager.sayRaw(dialogue, { speakerName: null });
    assert(!speaker.visible && !badge.visible, "anonymous captions still suppress the speaker badge");
  }
});

await suite("speaker badges: exceptional names fit the normal caption width without wrapping", () => {
  const { manager, speaker, body, badge } = caption();
  manager.sayRaw("A short line.", { speakerName: "An exceptionally lengthy speaker name ".repeat(8) });
  assert(speaker.text.endsWith("…") && !speaker.text.includes("\n"), "oversized labels end with a single-line ellipsis");
  assert(badge.shapes[0].width <= 920, "badge cannot exceed the normal caption wrap width");
  assertEqual(body.text, "A short line.", "bounded label does not truncate the dialogue");
});

await suite("narration preferences: installed chapter settings resize held captions before controls follow", () => {
  const { manager, body, preferences, events, animations } = caption(false, true);
  const measured: Array<{ font: number; bottom: number }> = [];
  events.on(NARRATION_LAYOUT_CHANGED, () => measured.push({ font: body.fontSize, bottom: manager.bottom() }));
  const line = "The last volume is still here. Carry it gently, and let the shelf hold what the wind could not keep.";
  manager.sayRaw(line);
  const standardBottom = manager.bottom();
  assertEqual(body.fontSize, 30, "an implicit scene store keeps standard text unchanged");
  preferences.textScale = "large";
  events.emit(PRESENTATION_CHANGED);
  assertEqual(body.fontSize, 37, "Sky and other chapters honor installed large text without an explicit narration store");
  assert(manager.bottom() > standardBottom, "the larger held caption is actually measured and reflowed");
  assertEqual(measured.at(-1)?.bottom, manager.bottom(), "control layout is notified only after the current card dimensions settle");
  assertEqual(measured.at(-1)?.font, 37, "listeners see the new text size, not stale caption geometry");
  manager.replay();
  assertEqual(body.text, line, "replay preserves the same held story text");
  assert(animations.every(value => value.duration === 0), "installed reduced motion also suppresses caption wake/fade movement");
  preferences.textScale = "standard";
  events.emit(PRESENTATION_CHANGED);
  assertEqual(manager.bottom(), standardBottom, "returning to standard text restores the measured card size");
});

await suite("Narration is readable on the first actionable frame, even when the player advances immediately", () => {
  for (const reduced of [false, true]) {
    const { manager, preferences, animations } = caption();
    preferences.reducedMotion = reduced;
    manager.sayRaw("The lantern swings.");
    assertEqual(manager.container.alpha, 1, "a held caption starts fully visible without waiting for any tween");
    manager.sayRaw("Its flame stays lit.");
    assertEqual(manager.container.alpha, 1, "a second line does not blink out during rapid Continue");
    assertEqual(animations.length, reduced ? 0 : 4, "only the two edge accents per line animate");
    manager.clear();
    assertEqual(manager.container.alpha, 0, "dismissal still retires the previous caption");
  }
});

await suite("A whispered caption stays legible through replay, text resizing and return to ordinary speech", () => {
  for (const reduced of ["none", "motion", "flashes"]) {
    const { manager, body, speaker, events, animations, preferences } = caption();
    preferences.reducedMotion = reduced === "motion";
    preferences.reducedFlashes = reduced === "flashes";
    const before = whispers;
    const line = "THE BRASS REMEMBERS A DIFFERENT NAME.";
    manager.sayRaw(line, { speakerName: "The Quiet Lord", whisper: true });
    const ink = manager.quill, veil = manager.veil;
    assert(ink.parentContainer === manager.container && veil.depth < manager.container.depth, "the quill follows the card above the dimmed painting");
    assertEqual([body.color, speaker.text, body.text], ["cream", "The Quiet Lord", line], "cream text remains intact over ink");
    assertEqual(animations.length, reduced === "none" ? 2 : 0, "a still line has no sweep or drop");
    if (reduced !== "none") assert(ink.y > body.height / 2, "reduced effects never obscure the letters");
    manager.replay();
    assert(manager.isWhisper && manager.quill === ink && manager.veil === veil, "replay reuses the same card and drawing");
    assertEqual(whispers, before + 1, "Read again never layers the sound");
    preferences.textScale = "large";
    events.emit(PRESENTATION_CHANGED);
    assert(ink.y > body.height / 2 && ink.scaleX === 1, "the nib settles under the measured large line");
    if (reduced === "motion") manager.clear();
    manager.sayRaw("The road opens.", { speakerName: "Runa" });
    assert(!manager.isWhisper && veil.destroyed && ink.destroyed, "the shadow and mark leave with their speaker");
    assertEqual([body.color, speaker.text], ["ink", "Runa"], "the next speaker returns to normal parchment");
  }
});
