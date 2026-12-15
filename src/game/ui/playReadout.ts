import type Phaser from "phaser";
import type { TypingInputController, VisibleWord } from "../typingInput";
import type { NarrationManager } from "../narrationManager";
import type { ChapterReading } from "./chapterReading";
import type { ConsoleBand } from "./consoleBand";

export interface PlayReadout {
  caption?: string;
  speaker?: string;
  task?: string;
  words?: VisibleWord[];
  /** Unlocked destinations stay typeable while the next arch leads. */
  revisits?: readonly string[];
  reading?: "continue" | "replay";
  status?: string;
  timing?: { color: "blue" | "amber"; ready: boolean; boundary: boolean; until?: number };
  arrows?: "page" | "shelf" | "menu";
  pageTurns?: { previous: boolean; next: boolean };
  movingScrolls?: boolean;
  selected?: string;
  large?: boolean;
  automatic?: boolean;
  back?: string;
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
  return {
    caption: narration.currentText(),
    speaker: narration.speaker(),
    task: band?.currentTask(),
    words: held ? [] : input?.visibleWords(),
    reading: held,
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
