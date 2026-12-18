import type Phaser from "phaser";
import type { TypingInputController, VisibleWord } from "../typingInput";
import { PALETTE, SERIF } from "../palette";
import { chapterPreferences } from "../presentation";

type Place = "identity" | "study" | "portals" | "reflection" | "desk" | "shelf" | "trail" | "wolves";
export interface TypingCue {
  keys: string[];
  text: string;
}

const label = (word: VisibleWord) => word.typed + word.remaining;
const keyName = (char: string, matchCase?: boolean) => {
  if (char === " ") return "Space";
  if (char === ",") return "comma";
  if (char === ".") return "period";
  if (char === "'") return "apostrophe";
  if (matchCase && /^[A-Z]$/.test(char)) return "capital " + char;
  return matchCase ? char : char.toUpperCase();
};
const keyId = (char: string) => char === " " ? "Space" : char.toLowerCase();

// Work solely from the ink the player can see. Never peek behind a mask,
// simulate a key, claim a target, or change the difficulty on a player's behalf.
export class TypingGuidance {
  private idle = 0;
  private previous = "";
  private missed?: VisibleWord[];
  private requested = "";
  private helping = false;
  private misses = 0;
  private restartWord = "";
  private awaitingSwitch = false;
  private last?: TypingCue;

  miss(words: VisibleWord[]): void {
    // The input controller applies the selected difficulty *after* its miss
    // hook. Compare this snapshot with the settled inscription on the next frame.
    this.missed = words;
    if (words.length === 1 && words[0].typed) this.restartWord = label(words[0]);
    this.requested = "";
    this.awaitingSwitch = false;
    this.misses++;
  }

  progress(): void {
    this.missed = undefined;
    this.requested = "";
    this.misses = 0;
    this.restartWord = "";
    this.awaitingSwitch = false;
    this.idle = 0;
  }

  explain(word: string): void {
    this.requested = word;
    this.missed = undefined;
    this.idle = 0;
  }

  reset(): void {
    this.progress();
    this.helping = false;
    this.previous = "";
    this.last = undefined;
  }

  update(place: Place | undefined, words: VisibleWord[], delta: number, selected = false): TypingCue | undefined {
    if (!place || !words.length) {
      if (this.previous || this.missed || this.requested) this.reset();
      return;
    }
    const signature = place + "|" + selected + "|" + words.map(w => w.typed + "|" + w.remaining).join("\n");
    const changed = signature !== this.previous;
    const started = words.some(w => w.typed.length);
    const delay = place === "wolves" ? 4200 : 10000;
    if (changed) {
      this.idle = 0;
      this.previous = signature;
      this.awaitingSwitch = false;
      if (!started && !this.missed) {
        this.helping = false;
        this.misses = 0;
        this.restartWord = "";
      }
    }
    const wasIdle = this.idle >= delay;
    this.idle += delta;
    // Browsing or reading Wren's thoughts is not a stalled typing attempt.
    // A tapped word, a miss or a partly typed destination still gets help.
    const reading = place === "desk" || place === "shelf" || place === "reflection";
    const hasDestination = place === "portals" || place === "desk" || place === "reflection";
    const waiting = this.idle >= delay && (started || !reading);
    if (!changed && !this.missed && !this.requested && (wasIdle || !waiting)) return this.last;

    const before = this.missed;
    const requested = this.requested;
    this.missed = undefined;
    this.requested = "";
    let options = words.filter(w => !w.relic && /^[a-z ,.'-]/i.test(w.remaining));
    const tapped = requested && options.find(w => label(w) === requested);
    if (requested && !tapped && place === "identity" && (started || selected)) {
      this.awaitingSwitch = true;
      return this.last = { keys: ["Escape"], text: "Press Esc to change your choice." };
    }
    if (tapped) {
      this.awaitingSwitch = false;
      options = [tapped];
    }
    if (this.awaitingSwitch) return this.last;
    // A released claim can reintroduce other targets. Point back to the
    // original word without silently selecting it again.
    const retry = this.restartWord && options.find(w => label(w) === this.restartWord);
    if (retry && !tapped) options = [retry];
    const missed = before?.some(old => options.some(w => label(w) === label(old)));
    if (!started && !tapped && !retry && hasDestination) {
      options = options.slice(0, 1);
    }
    if (!options.length || (requested && !tapped && !started)) return this.last = undefined;
    const space = started && options.every(w => w.remaining.startsWith(" ")) &&
      (hasDestination || !!missed || !!tapped || waiting);
    const prompt = missed || !!tapped || waiting;
    if (prompt || space) this.helping = true;
    if (place !== "identity" && !this.helping) return this.last = undefined;

    const keys = [...new Set(options.map(w => keyId(w.remaining[0])))];
    const next = [...new Set(options.map(w => keyName(w.remaining[0], w.matchCase)))].join(" or ");
    const word = label(options[0]);
    const short = word.length <= 24 && !word.includes("·");
    const restart = !started && this.restartWord && word === this.restartWord && !tapped;
    if (started || tapped) this.restartWord = "";
    let text = "";
    if (space) text = "Press Space between the words.";
    else if (restart) text = "Start again with " + next + ".";
    else if (prompt && started) text = "Keep going. Next is " + next + ".";
    else if (tapped && short && !options[0].matchCase) text = "Type " + word + ". Start with " + next + ".";
    else if (prompt && place === "identity" && options.length === 2) text = "B starts boy. G starts girl.";
    else if (prompt && place === "wolves" && !options[0].matchCase) text = "One word at a time. Try " + next + ".";
    else if (prompt && short && options.length === 1 && hasDestination) {
      text = "Start " + word + " with " + next + ".";
    } else if (prompt) text = this.misses > 1 ? "One key at a time. Try " + next + "." : "Start with " + next + ".";
    return this.last = { keys, text };
  }
}

/** Scene-local presentation. The same cue moves between the painting and
 * the on-screen keyboard. Its clock only advances during active play. */
export class TypingGuide {
  private readonly hints = new TypingGuidance();
  private card?: Phaser.GameObjects.Text;
  private screenKeys = false;
  cue?: TypingCue;

  constructor(
    private scene: Phaser.Scene,
    private input: TypingInputController,
    private place: () => Place | undefined,
    private lineY: () => number,
  ) {
    scene.events.on("postupdate", this.tick);
    scene.events.on("almanac-word-help", this.explain);
    scene.events.on("almanac-screen-keys", this.setScreenKeys);
    scene.events.on("pause", this.clear);
    scene.events.on("sleep", this.clear);
    scene.events.once("shutdown", this.destroy);
  }

  miss(): void { this.hints.miss(this.input.visibleWords()); }
  progress(): void { this.hints.progress(); }
  explain = (word: string): void => { this.hints.explain(word); };

  private setScreenKeys = (enabled: boolean): void => {
    this.screenKeys = enabled;
    if (enabled) this.card?.setVisible(false);
  };

  private clear = (): void => {
    this.cue = undefined;
    this.hints.reset();
    this.card?.setVisible(false);
  };

  private tick = (_time: number, delta: number): void => {
    const place = !document.hidden ? this.place() : undefined;
    this.cue = this.hints.update(place, place ? this.input.visibleWords() : [], delta, this.input.hasPendingInput());
    if (this.screenKeys || !this.cue?.text) {
      this.card?.setVisible(false);
      return;
    }
    this.card ??= this.scene.add.text(960, 0, "", {
      fontFamily: SERIF, fontSize: "29px", color: PALETTE.cream, backgroundColor: "#17131cf5",
      padding: { x: 20, y: 8 },
    }).setOrigin(0.5).setDepth(950).setScrollFactor(0);
    const size = chapterPreferences(this.scene)?.textScale === "large" ? 34 : 29;
    if (this.card.style.fontSize !== size + "px") this.card.setFontSize(size);
    this.card.setText("Runa  ·  " + this.cue.text).setY(this.lineY()).setVisible(true);
  };

  private destroy = (): void => {
    const { events } = this.scene;
    events.off("postupdate", this.tick);
    events.off("almanac-word-help", this.explain);
    events.off("almanac-screen-keys", this.setScreenKeys);
    events.off("pause", this.clear);
    events.off("sleep", this.clear);
    this.card?.destroy();
  };
}
