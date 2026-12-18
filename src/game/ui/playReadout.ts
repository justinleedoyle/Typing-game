import type { TypingCue } from "./typingGuide";
import type Phaser from "phaser";
import type { TypingInputController, VisibleWord } from "../typingInput";
import type { NarrationManager } from "../narrationManager";
import type { ChapterReading } from "./chapterReading";
import type { ConsoleBand } from "./consoleBand";

export interface PauseActions {
  labels: readonly string[];
  selected: number;
  busy: boolean;
  choose: (row: number) => void;
  reviewSaves?: () => void;
}

export interface PlayReadout {
  caption?: string;
  speaker?: string;
  task?: string;
  words?: VisibleWord[];
  guide?: TypingCue;
  /** Only a quiet scene may draw the eye away from the next key. */
  storyAction?: boolean;
  /** The first inscription is the destination. Put its verb beside it once. */
  travel?: "enter" | "resume" | "defend";
  /** Unlocked destinations stay typeable while the next arch leads. */
  revisits?: readonly string[];
  reading?: "continue" | "replay";
  whisper?: boolean;
  /** Stay with a painting during a scripted interlude, or offer optional
   * typing while browsing the book and keepsakes. */
  presentation?: "story" | "browse";
  status?: string;
  timing?: { color: "blue" | "amber"; ready: boolean; boundary: boolean; until?: number };
  arrows?: "page" | "shelf";
  pause?: PauseActions;
  pageTurns?: { previous: boolean; next: boolean };
  movingScrolls?: boolean;
  selected?: string;
  large?: boolean;
  automatic?: boolean;
  back?: string;
}
export type TouchLayout = "keys" | "story" | "browse" | "pause";

/** An empty list alone never means it's safe to take away the keyboard.
 * Enemies and scrolls may appear between frames. Retain a reading layout
 * through its own brief transition, only until the scene asks for input. */
export function touchLayout(display: PlayReadout, continuingStory: boolean, showBrowseKeys: boolean): TouchLayout {
  if (display.pause) return "pause";
  if (display.reading) return "story";
  if (display.back === "Release" || display.timing || display.movingScrolls) return "keys";
  if (display.presentation === "browse") return showBrowseKeys ? "keys" : "browse";
  if (display.presentation === "story" && (display.automatic || !display.words?.length)) return "story";
  if (continuingStory && display.back === "Pause" && !display.words?.length &&
      !display.task && !display.status && !display.arrows && !display.selected) return "story";
  return "keys";
}

export interface ReadableScene {
  playReadout(): PlayReadout;
}

/** Only visible text goes to the narrow layout. A scene owns its timing,
 * choice order and masks regardless of the player's input device. */
export function chapterReadout(
  input: TypingInputController | null,
  narration: NarrationManager,
  reading?: ChapterReading,
  band?: ConsoleBand,
): PlayReadout {
  const held = reading?.prompt();
  const words = held ? [] : input?.visibleWords();
  // Sort only the readout's copy. Target priority, choice order and the
  // handling of identical prefixes belong to the typing controller.
  if (words && words.length > 1 && words.every(w => w.laneX !== undefined || w.relic)) {
    words.sort((a, b) => (a.laneX ?? Infinity) - (b.laneX ?? Infinity));
  }
  // Only the scene can declare a pause in play. An empty word list may
  // also be a breath between two live enemies or a moment before a scroll.
  if (band?.interlude && !held && !words?.length && !input?.hasPendingInput()) {
    return { caption: band.interlude, presentation: "story", back: "Pause" };
  }
  return {
    caption: narration.currentText(),
    speaker: narration.speaker(),
    whisper: narration.isWhisper,
    task: band?.currentTask(),
    storyAction: band?.storyAction,
    words,
    reading: held,
    presentation: band?.returningToLibrary ? "story" : undefined,
    back: input?.hasPendingInput() ? "Release" : "Pause",
  };
}

/** Utility pages use measured text and nested cards. Read the real display
 * objects in authored order so long book pages can scroll on a phone. */
export function panelText(objects: readonly Phaser.GameObjects.GameObject[]): string {
  const content: string[] = [];
  const collect = (object: Phaser.GameObjects.GameObject) => {
    const node = object as Phaser.GameObjects.GameObject & { visible?: boolean; text?: string; list?: Phaser.GameObjects.GameObject[] };
    if (node.visible === false) return;
    if (node.text?.trim()) content.push(node.text.trim());
    node.list?.forEach(collect);
  };
  objects.forEach(collect);
  return content.join("\n");
}
