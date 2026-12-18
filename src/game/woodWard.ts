import type Phaser from "phaser";
import { part, trace, wash } from "./paintingLight";
import { reducedMotion, reducedFlashes } from "./presentation";
import { WOOD_DIRECTION_PUNCTUATION, type WoodDirection } from "./wordBank";

type Ink = Phaser.GameObjects.Graphics;
type Point = readonly [number, number];
const cold = 0xbce7ed,
  warm = 0xffde8d;

// These are strokes inside the spirit's lit chest. The player's own
// punctuation first appears when they actually supply it at the dot.
function mark(g: Ink, symbol: string) {
  const ink = 0x4e3925;
  if (symbol === "!") g.lineStyle(4, ink, 1).lineBetween(0, -15, 0, -4);
  if (symbol === ";" || symbol === ":") g.fillStyle(ink, 1).fillCircle(0, -7, 2.7);
  if (symbol === "," || symbol === ";")
    trace(
      g,
      [
        [1, 4],
        [0, 9],
        [-5, 13],
      ],
      1,
      ink,
      3,
      1,
    );
  if (symbol === "?")
    trace(
      g,
      [
        [-6, -9],
        [-5, -13],
        [-2, -15],
        [2, -15],
        [6, -12],
        [6, -8],
        [1, -5],
        [0, -2],
      ],
      1,
      ink,
      3,
      1,
    );
  g.fillStyle(ink, 1).fillCircle(0, 4, 2.7);
}

export function wardProgress(word: string, cursor: number) {
  const mid = word.search(/[.,?!:;]/);
  const placed = mid >= 0 && cursor > mid;
  return {
    opening: part(cursor / Math.max(1, mid >= 0 ? mid : word.length)),
    placed,
    release: placed ? part((cursor - mid - 1) / Math.max(1, word.length - mid - 1)) : 0,
  };
}

/** One local drawing follows the same body on approach, retreat and
 * dismissal. Rendering the prefix from scratch also handles backspace,
 * a released claim and the fresh target after a contact. */
export function paintWoodWard(
  scene: Phaser.Scene,
  body: Phaser.GameObjects.Container,
  sprite: Phaser.GameObjects.Image,
  word: string,
  direction: WoodDirection | "echo",
) {
  const g = scene.add.graphics().setName("ward-" + direction);
  body.add(g);
  // In Holdfast the mark is visible in the word. No compass or hidden
  // direction applies, and some echoes end with a colon or semicolon.
  const symbol = direction === "echo" ? word.slice(-1) : WOOD_DIRECTION_PUNCTUATION[direction];
  const dx = direction === "east" ? 1 : direction === "west" ? -1 : 0;
  const dy = direction === "south" ? 1 : direction === "north" ? -1 : 0;
  const baseAlpha = sprite.alpha;
  const update = (cursor: number) => {
    if (!body.scene || !sprite.scene || !g.scene) return;
    const { opening, placed, release } = wardProgress(word, cursor);
    const still = reducedMotion(scene);
    const reach = still ? 0 : release;
    g.clear().setAlpha(reducedFlashes(scene) ? 0.67 : 1);
    sprite.setAlpha(baseAlpha * (1 - 0.64 * release));
    const color = placed ? warm : cold;
    wash(g, 0, -6, 140, 174, color, 0.18 + 0.48 * opening);
    if (!cursor) return;
    wash(g, 0, -6, 70, 91, color, 0.76 * opening);
    if (placed) {
      wash(g, 0, -5, 48, 59, 0xfff0c0, 1);
      mark(g, symbol);
    }
    for (const side of [-1, 1]) {
      const path: Point[] = [
        [6 * side, 40],
        [16 * side, 26],
        [26 * side, 15],
        [32 * side, -1],
        [31 * side, -19],
        [24 * side, -32],
        [15 * side, -43],
      ];
      trace(g, path, opening, color, 2.3, 0.84);
      // Small tears peel away toward the tree the spirit came from.
      for (let i = 0; i < 5; i++) {
        const weight = part(opening * 5 - i);
        const d = reach * (26 + i * 12);
        const x = side * (21 + i * 3) + d * dx,
          y = 37 - i * 19 + d * dy;
        wash(g, x, y, 22, 29, color, 0.79 * weight);
        g.fillStyle(color, weight).fillEllipse(x, y, 3, 6);
      }
    }
  };
  update(0);
  return update;
}
