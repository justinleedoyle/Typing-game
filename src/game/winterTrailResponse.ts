import type Phaser from "phaser";
import { reducedFlashes, reducedMotion } from "./presentation";

type Ink = Phaser.GameObjects.Graphics;
type Point = [number, number];
type Beat = "lift" | "step" | "duck";

// Follow the existing pale seams and snow caps in frozen-trail.png. Points
// are in the painting's own coordinates, before the upward camera offset.
const ICE: Point[][] = [
  [[621, 765], [670, 770], [697, 768], [728, 772], [743, 771]],
  [[743, 771], [784, 775], [807, 776], [832, 780], [853, 782]],
  [[853, 782], [884, 787], [902, 792], [940, 795], [965, 800]],
  [[965, 800], [992, 806], [1018, 809], [1042, 815], [1061, 819]],
];
const BRANCHES: Point[][] = [
  [[697, 768], [725, 756], [742, 755], [759, 748], [780, 747]],
  [[807, 776], [846, 771], [877, 769], [899, 764], [932, 765]],
  [[902, 792], [882, 799], [883, 804], [869, 813], [841, 820], [815, 828], [783, 834], [742, 844]],
  [[965, 800], [990, 794], [1003, 794], [1038, 787], [1052, 790]],
];
const BOUGH: Point[][] = [
  [[1014, 576], [1039, 564], [1051, 561], [1068, 546], [1088, 541]],
  [[1088, 541], [1104, 540], [1132, 523], [1157, 512], [1179, 514]],
  [[1179, 514], [1200, 521], [1228, 525], [1251, 525], [1274, 519]],
  [[1274, 519], [1299, 497], [1316, 491], [1341, 493], [1366, 480]],
];

function trace(g: Ink, points: Point[], thickness: number, color: number, alpha: number): void {
  g.lineStyle(thickness, color, alpha).beginPath().moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
  g.strokePath();
}

/** Frost settles along the existing cracks. Repainting a prefix also handles
 * backspace and checkpoint restoration, with no replay of the crossing. */
function glaze(g: Ink, count: number): void {
  g.clear();
  for (let i = 0; i < count; i++) {
    const seam = ICE[i];
    trace(g, seam, 22, 0x83e0ff, 0.08);
    trace(g, seam, 10, 0x80c7ff, 0.19);
    trace(g, seam, 4, 0xa6e8ff, 0.45);
    trace(g, seam, 1.7, 0xf5ffff, 0.93);
    trace(g, BRANCHES[i], 4, 0xa1dbff, 0.18);
    trace(g, BRANCHES[i], 1.2, 0xc0f4ff, 0.81);
    for (const [x, y] of seam.slice(1, -1)) {
      g.fillStyle(0x86e5f9, 0.09).fillTriangle(x - 26, y - 9, x, y, x + 27, y + 3);
      g.fillStyle(0xe9feff, 0.71).fillEllipse(x, y, 5, 2.6);
    }
  }
}

/** Only the small details move. The plate, its landmarks and Wren's actual
 * crossing remain owned by the scene until the final letter has settled. */
export class WinterTrailResponse {
  private readonly surface: Phaser.GameObjects.Container;
  private readonly ice: Ink;
  private readonly snow: Ink;
  private readonly powder: Ink[] = [];
  private lastDuck = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    plate: Phaser.GameObjects.Image,
    private readonly pine: Phaser.GameObjects.Image,
    private readonly shadow: Ink,
    crossed: boolean,
  ) {
    this.surface = scene.add.container(plate.x, plate.y).setDepth(-2)
      .setScale(plate.displayWidth / plate.width, plate.displayHeight / plate.height);
    this.ice = scene.add.graphics();
    this.snow = scene.add.graphics();
    this.surface.add([this.ice, this.snow]);
    if (crossed) this.finish("step", true);
  }

  /** Follow the painted log's actual rise, including undoing a partial lift. */
  get pineOffsetY(): number { return this.pine.y; }

  progress(beat: Beat, count: number): void {
    if (!this.surface.scene) return;
    const fraction = count / 4;
    if (beat === "lift") {
      // The heavy end stays on the snow. Its shadow stays down as the other
      // end rises. Always calculate from rest, never sum keypress deltas.
      this.pine.setAngle(12 * fraction).setPosition(0, -25 * fraction);
      this.shadow.setPosition(46 * fraction, 0).setScale(1 - 0.34 * fraction, 1)
        .setAlpha(1 - 0.32 * fraction);
      return;
    }
    if (beat === "step") {
      glaze(this.ice, count);
      this.ice.setAlpha(reducedFlashes(this.scene) ? 0.61 : 1);
      return;
    }
    this.snow.clear();
    for (let i = 0; i < count; i++) {
      trace(this.snow, BOUGH[i], 8, 0x9ed5ff, 0.17);
      trace(this.snow, BOUGH[i], 2, 0xe5f7ff, 0.7);
      if (i >= this.lastDuck && !reducedMotion(this.scene)) this.loosenSnow(i);
    }
    for (let i = count; i < this.powder.length; i++) {
      const dust = this.powder[i];
      if (dust) { this.scene.tweens.killTweensOf(dust); dust.setAlpha(0); }
    }
    this.lastDuck = count;
  }

  private loosenSnow(i: number): void {
    const [x, y] = BOUGH[i][2];
    // At most one falling tuft per stretch, including on repeated edits.
    let dust = this.powder[i];
    if (!dust) {
      dust = this.powder[i] = this.scene.add.graphics();
      this.surface.add(dust);
      for (let n = 0; n < 14; n++) {
        const dx = Math.sin(n * 4 + i) * 33, dy = Math.cos(n * 7 + i) * 15;
        dust.fillStyle(0xcfe5ff, n % 3 ? 0.78 : 0.46).fillEllipse(dx, dy - dx * 0.2, n % 5 + 2, n % 4 + 2);
      }
    }
    this.scene.tweens.killTweensOf(dust);
    dust.setPosition(x, y + 24).setAlpha(0.95).setScale(0.77);
    this.scene.tweens.add({ targets: dust, y: y + 183, x: x + 36, scale: 1.55, alpha: 0,
      ease: "Quad.easeIn", duration: 760 });
  }

  finish(beat: Beat, restore = false): void {
    if (beat === "lift") {
      // Unwind our local tilt while the scene swings the whole log aside.
      this.shadow.setPosition(0, 0).setScale(1).setAlpha(1);
      if (reducedMotion(this.scene)) this.pine.setPosition(0, 0).setAngle(0);
      else this.scene.tweens.add({ targets: this.pine, y: 0, angle: 0, duration: 260, ease: "Sine.easeOut" });
    } else if (beat === "step") {
      if (restore) glaze(this.ice, 4);
      if (restore || reducedMotion(this.scene)) this.ice.setAlpha(0.36);
      // Leave the seams bright under Wren's boots. The ice can settle
      // behind him while the player starts the next word.
      else this.scene.tweens.add({ targets: this.ice, alpha: 0.36, delay: 620, duration: 920, ease: "Sine.easeInOut" });
    }
  }

  destroy(): void {
    for (const body of [this.pine, this.ice, ...this.powder]) if (body) this.scene.tweens.killTweensOf(body);
    this.surface.destroy();
  }
}
