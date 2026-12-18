// Per §5.5.10, the Quiet Lord's scratched-out text is the only such text in
// the game — when the player sees it, they know who it's from. Visual rules:
// the same serif font as the rest of the game, cream-on-ink, with a bold
// dark cross-out stroke drawn over it (animated in like a quill stroke).
//
// Two entry points use the same visual:
//
//   readRealmWhisper — a single sentence at a safe encounter boundary. The
//     player can sit with the words, then clear them with Continue.
//
//   flashQuietLordFragment — the boss-defeat reveal per §5.5.10. The
//     accumulating word fragment (A → Ag → Aga → Agai → Again) flashes
//     centre-screen as the boss falls. No dim — the boss-down moment already
//     has its own camera flash.

import type Phaser from "phaser";
import type { ChapterReading } from "./ui/chapterReading";
import type { NarrationManager } from "./narrationManager";
import type { SaveStore } from "./saveState";
import { playQuietLordFragmentSting } from "../audio/quietLordSting";
import { SERIF } from "./palette";

/** How much to shift the cross-out stroke up from the text's bbox centre,
 *  expressed as a fraction of fontSize. Phaser text origin (0.5, 0.5) puts
 *  the position at the bbox centre, but the visual glyph midline sits
 *  somewhat above that (the bbox includes descender space). 0.10 works
 *  well across both pure-uppercase (`A`) and mixed-case (`Again`) at
 *  fontSizes 32–64. */
const STROKE_OFFSET_RATIO = 0.1;
const SCAR_INK = 0x05050a;
const SCAR_VIOLET = 0x2b1634;
const SCAR_EDGE = 0x704f82;

function createQuietLordScar(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  depth: number,
): Phaser.GameObjects.Graphics {
  const w = Math.max(180, width);
  const h = Math.max(72, height);
  const g = scene.add.graphics().setPosition(x, y).setDepth(depth).setAlpha(0);

  g.fillStyle(SCAR_INK, 0.44);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, 18);
  g.fillStyle(SCAR_VIOLET, 0.36);
  g.fillEllipse(0, -2, w * 0.92, h * 0.72);

  g.lineStyle(2, SCAR_EDGE, 0.42);
  g.strokeRoundedRect(-w / 2 + 7, -h / 2 + 7, w - 14, h - 14, 14);

  const tearY = -h * 0.06;
  g.lineStyle(3, SCAR_INK, 0.88);
  g.beginPath();
  g.moveTo(-w * 0.42, tearY + 3);
  g.lineTo(-w * 0.25, tearY - 5);
  g.lineTo(-w * 0.06, tearY + 2);
  g.lineTo(w * 0.14, tearY - 4);
  g.lineTo(w * 0.34, tearY + 4);
  g.lineTo(w * 0.44, tearY - 2);
  g.strokePath();

  g.lineStyle(1.5, SCAR_EDGE, 0.26);
  g.lineBetween(-w * 0.34, -h * 0.26, -w * 0.2, -h * 0.37);
  g.lineBetween(w * 0.18, h * 0.3, w * 0.34, h * 0.22);
  g.lineBetween(-w * 0.08, h * 0.36, w * 0.06, h * 0.28);

  return g;
}

function playScarEntry(
  scene: Phaser.Scene,
  scar: Phaser.GameObjects.Graphics,
  durationMs: number,
): void {
  scar.setScale(0.94, 0.86);
  scene.tweens.add({
    targets: scar,
    alpha: 0.9,
    scaleX: 1,
    scaleY: 1,
    duration: durationMs,
    ease: "Sine.easeOut",
  });
}

const WHISPERS = {
  "winter-mountain": "i have been listening from the cold.",
  "sunken-bell": "the silence answers.",
  "clockwork-forge": "THE BRASS REMEMBERS A DIFFERENT NAME.",
  "sky-island": "every page goes blank.",
  "haunted-wood": "we are all going quiet.",
} as const;

/** Called at an encounter boundary, before spawning any targets. Closing a
 * tab during the whisper brings it back. After Continue, resume the fight. */
export function readRealmWhisper(
  realm: keyof typeof WHISPERS,
  store: SaveStore,
  narration: Pick<NarrationManager, "sayRaw" | "replay">,
  reading: Pick<ChapterReading, "show">,
  next: () => void,
): void {
  if (store.get().realms[realm]?.quietLordIntruded) {
    next();
    return;
  }
  narration.sayRaw(WHISPERS[realm], { speakerName: "The Quiet Lord", whisper: true });
  reading.show(() => {
    store.update(save => {
      const progress = save.realms[realm] ??= { cleared: false, choices: {} };
      progress.quietLordIntruded = true;
      // Commit the acknowledgement on the checkpoint's immediate local
      // write path, preserving its step, choices and entry resources.
      if (save.checkpoint) save.checkpoint = { ...save.checkpoint };
    });
    next();
  }, () => narration.replay());
}

export interface QuietLordFragmentOptions {
  /** The accumulating word fragment — pass just the letters (`A`, `Ag`,
   *  `Aga`, `Agai`, `Again`). The cross-out stroke is drawn for you;
   *  don't wrap the text in `~~` markers. */
  text: string;
  /** Optional scene/body anchor for the scar. Defaults to screen center for
   *  deliberately global beats. */
  x?: number;
  y?: number;
  /** Defaults to 64 — larger than the mid-realm intrusion since this is a
   *  reveal beat. */
  fontSize?: number;
  /** Total visible duration. Defaults to 1800ms — a flash, not a beat. */
  durationMs?: number;
  /** Fired after cleanup. Caller uses this to continue the post-boss flow. */
  onDone?: () => void;
}

/** Flash the Quiet Lord's accumulating-word fragment after a boss falls.
 *  Same scratched-out visual as the mid-realm intrusion (cream serif with
 *  a dark quill stroke) but with no screen dim — the boss-defeat moment has
 *  its own camera flash, and two dims stacking reads as "the game broke". */
export function flashQuietLordFragment(
  scene: Phaser.Scene,
  opts: QuietLordFragmentOptions,
): void {
  const fontSize = opts.fontSize ?? 64;
  const durationMs = opts.durationMs ?? 1800;
  const fadeInMs = 360;
  const fadeOutMs = 480;
  const holdMs = Math.max(0, durationMs - fadeInMs - fadeOutMs);

  const x = opts.x ?? scene.scale.width / 2;
  const y = opts.y ?? scene.scale.height / 2 - 40;

  // Audio sting — sharper attack than the mid-realm intrusion so it lands
  // with the boss-defeat camera flash that's already in flight.
  playQuietLordFragmentSting();

  const text = scene.add
    .text(x, y, opts.text, {
      fontFamily: SERIF,
      fontSize: `${fontSize}px`,
      color: "#f3ead2",
    })
    .setOrigin(0.5)
    .setDepth(52)
    .setAlpha(0);
  const scar = createQuietLordScar(scene, x, y, text.width + 108, fontSize + 76, 51);
  playScarEntry(scene, scar, fadeInMs);
  scene.tweens.add({
    targets: text,
    alpha: 1,
    duration: fadeInMs,
    ease: "Sine.easeOut",
  });

  const strokeWidth = text.width + 24;
  const strokeStartX = x - text.width / 2 - 12;
  const strokeY = y - fontSize * STROKE_OFFSET_RATIO;
  const stroke = scene.add
    .graphics()
    .setDepth(53)
    .lineStyle(8, 0x0b0a0f, 1);
  stroke.beginPath();
  stroke.moveTo(0, 0);
  stroke.lineTo(strokeWidth, 0);
  stroke.strokePath();
  stroke.x = strokeStartX;
  stroke.y = strokeY;
  stroke.scaleX = 0;
  stroke.alpha = 0;
  scene.tweens.add({
    targets: stroke,
    alpha: 1,
    duration: 100,
    delay: 220,
    ease: "Sine.easeIn",
  });
  scene.tweens.add({
    targets: stroke,
    scaleX: 1,
    duration: 320,
    delay: 220,
    ease: "Sine.easeOut",
  });

  scene.time.delayedCall(fadeInMs + holdMs, () => {
    scene.tweens.add({
      targets: [text, stroke, scar],
      alpha: 0,
      duration: fadeOutMs,
      ease: "Sine.easeIn",
      onComplete: () => {
        text.destroy();
        stroke.destroy();
        scar.destroy();
        opts.onDone?.();
      },
    });
  });
}

export interface StaticQuietLordFragmentOptions {
  /** Left-edge x of the text block (origin 0, 0 — aligns with page column). */
  x: number;
  /** Top-edge y of the text block. */
  y: number;
  /** The fragment text — pass just the letters (`A`, `Ag`, etc.). No tilde
   *  markers; the cross-out stroke is drawn for you. */
  text: string;
  /** Font size in px. Defaults to 44. */
  fontSize?: number;
  /** Depth for both the text and stroke objects. Defaults to 10. */
  depth?: number;
}

/** Render the Quiet Lord's scratched-out fragment as permanent page elements —
 *  same cream-serif + dark quill cross-out stroke as the animated flash, but
 *  drawn once and left on screen. Returns the text and stroke objects so the
 *  caller can push them into a managed list for cleanup on page turn. */
export function drawStaticQuietLordFragment(
  scene: Phaser.Scene,
  opts: StaticQuietLordFragmentOptions,
): { text: Phaser.GameObjects.Text; stroke: Phaser.GameObjects.Graphics } {
  const fontSize = opts.fontSize ?? 44;
  const depth = opts.depth ?? 10;

  const text = scene.add
    .text(opts.x, opts.y, opts.text, {
      fontFamily: SERIF,
      fontSize: `${fontSize}px`,
      color: "#f3ead2",
    })
    .setOrigin(0, 0)
    .setDepth(depth);

  // Stroke runs horizontally through the visual glyph midline. The text
  // origin is (0, 0), so the stroke aligns to the left edge, extending 12px
  // past each side to match the animated version's overhang.
  const strokeWidth = text.width + 24;
  const strokeStartX = opts.x - 12;
  // Shift up from the bbox centre by STROKE_OFFSET_RATIO of fontSize — same
  // constant used by the animated flash. With origin (0, 0) the bbox centre
  // sits at y + displayHeight / 2.
  const strokeY =
    opts.y + text.displayHeight / 2 - fontSize * STROKE_OFFSET_RATIO;

  const stroke = scene.add
    .graphics()
    .setDepth(depth + 1)
    .lineStyle(6, 0x0b0a0f, 1);
  stroke.beginPath();
  stroke.moveTo(0, 0);
  stroke.lineTo(strokeWidth, 0);
  stroke.strokePath();
  stroke.x = strokeStartX;
  stroke.y = strokeY;

  return { text, stroke };
}
