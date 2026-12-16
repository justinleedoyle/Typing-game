import type Phaser from "phaser";
import { addSoftLocalLight } from "./livingScene";
import { reducedFlashes } from "./presentation";

// In the original 1672 x 941 painting, from the centre of the violet
// curtain out to each edge. The opening threads follow the existing folds.
const AURORA = [
  [1113, 377], [1063, 364], [1164, 364], [1023, 356], [1194, 353], [986, 346],
  [1225, 335], [947, 341], [1255, 316], [910, 332], [1290, 301], [885, 318],
  [1323, 289], [852, 302], [1350, 271], [820, 289], [1376, 254], [792, 281],
  [1389, 232], [752, 278], [1408, 208], [722, 269], [1431, 186], [687, 263],
  [1452, 163], [651, 256], [613, 244],
];

// The three engravings are part of the existing stonework. Follow their
// perspective, including the break between the two stones of the left pier.
const RUNES = [
  { x: 313, y: 301, strokes: [
    [301, 297, 308, 282, 314, 274, 324, 293, 313, 303, 302, 297, 311, 292, 318, 307, 312, 319, 302, 304],
    [311, 282, 313, 293, 313, 314, 311, 325],
  ] },
  { x: 177, y: 352, strokes: [
    [159, 330, 170, 316, 178, 307, 191, 330, 186, 341, 177, 329, 169, 340, 159, 330],
    [178, 308, 178, 329, 178, 346], [177, 353, 178, 390, 166, 373, 160, 370, 159, 355, 170, 359, 176, 353],
    [178, 390, 189, 373, 194, 374, 193, 355, 187, 364, 178, 353],
  ] },
  { x: 1334, y: 584, strokes: [
    [1334, 541, 1335, 632], [1334, 541, 1320, 563, 1335, 575, 1348, 563, 1334, 541],
    [1319, 579, 1335, 592, 1350, 576], [1324, 594, 1335, 605, 1345, 594],
  ] },
];

/** Three clauses, three changes in the landscape. A value always includes
 * earlier lines. Restoring an answer and typing it give the same sky. */
export class WinterSky {
  private readonly sky: Phaser.GameObjects.Container;
  private onTrail = false;
  private readonly curtains: Phaser.GameObjects.Graphics[];
  private readonly stones: Phaser.GameObjects.Graphics[];
  private readonly runes: Phaser.GameObjects.Graphics;
  private readonly dawn: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    private readonly snow: Phaser.GameObjects.Container[],
  ) {
    // Behind all actor layers and the trail plate on the return journey.
    this.sky = scene.add.container(0, 0).setDepth(-99.5)
      .setScale(scene.scale.width / 1672, scene.scale.height / 941);
    this.curtains = AURORA.map(([x, y], i) => {
      const ribbon = scene.add.graphics().setAlpha(0);
      const height = 80 + 55 * (1 + Math.cos(i * 2.37));
      const hue = i % 4 < 2 ? 0x80eff4 : 0xb3a6ff;
      // Overlapping, tapered folds, brightest at the lower edge, feathered
      // toward the stars. Keep the central peak in silhouette.
      for (let n = 0; n < 12; n++) {
        const rise = height * (1 - 0.072 * n);
        const width = 52 - n * 3.6;
        const drift = rise * (0.21 - 0.05 * Math.sin(i));
        ribbon.fillStyle(hue, 0.034).fillTriangle(x - width, y - 18, x + drift, y - rise, x + width, y - 12);
        ribbon.fillStyle(hue, 0.018).fillTriangle(x - width, y - 18, x + width, y - 12, x, y + 1);
      }
      return ribbon;
    });
    this.stones = RUNES.map(({ x, y }) =>
      addSoftLocalLight(scene, 118, 160, 0xffba5e, 0.28).setPosition(x, y).setAlpha(0));
    this.runes = scene.add.graphics();
    this.dawn = addSoftLocalLight(scene, 1080, 430, 0xe5b88d, 0.18).setPosition(857, 683).setAlpha(0);
    this.sky.add([...this.curtains, ...this.stones, this.runes, this.dawn]);
  }

  /** The far arch and the aurora share pixels in both plates. The standing
   * stone is outside the trail view. Keep the lights on the right painting. */
  frameTrail(top: number | null): void {
    this.onTrail = top !== null;
    this.sky.setDepth(this.onTrail ? -97 : -99.5).setPosition(0, top ?? 0);
    this.dawn.setPosition(857, this.onTrail ? 813 : 683);
    this.show(3);
  }

  show(lines: number): void {
    if (!this.runes.active) return;
    const strength = reducedFlashes(this.runes.scene) ? 0.57 : 1;
    const first = Math.min(1, lines);
    const second = Math.min(1, Math.max(0, lines - 1));
    const third = Math.max(0, lines - 2);
    for (const layer of this.snow) layer.setAlpha((1 - first / 2) * (1 - third));
    this.curtains.forEach((ribbon, i) => {
      const edge = Math.min(1, Math.max(0, first * this.curtains.length - i));
      ribbon.setAlpha(edge * strength * (1 - 0.33 * third));
    });
    this.runes.clear();
    RUNES.forEach(({ strokes }, i) => {
      const warmth = this.onTrail && i === 2 ? 0 : Math.min(1, Math.max(0, second * RUNES.length - i));
      this.stones[i].setAlpha(warmth * strength);
      if (!warmth) return;
      for (const stroke of strokes) {
        this.runes.lineStyle(2.1, 0xffdf99, warmth * 0.92).beginPath().moveTo(stroke[0], stroke[1]);
        for (let j = 2; j < stroke.length; j += 2) this.runes.lineTo(stroke[j], stroke[j + 1]);
        this.runes.strokePath();
      }
    });
    this.dawn.setAlpha(third * strength);
  }
}
