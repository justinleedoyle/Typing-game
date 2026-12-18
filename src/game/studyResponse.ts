import type Phaser from "phaser";
import { OPENING_STEPS, type OpeningStep } from "./chapterFlow";
import { addSoftLocalLight } from "./livingScene";
import { SERIF } from "./palette";
import { reducedFlashes, reducedMotion } from "./presentation";
import type { TextWordTarget } from "./wordTarget";

export type StudyWord = "boy" | "girl" | "Wren" | "Bjarn" | "wake";

// Positions on the three painted keyboard rows, in the study's native pixels.
const KEYS: Record<string, [number, number]> = {
  w: [467, 552], r: [485, 550], e: [476, 551], n: [519, 563],
  b: [510, 564], j: [519, 554], a: [464, 560],
};

type Ink = Phaser.GameObjects.Graphics;
type Container = Phaser.GameObjects.Container;

/** All of the marks sit inside the same slow camera move as the painting.
 * Only the five study words can change them. No timers drive story progress. */
export class StudyResponse {
  private readonly paper: Ink;
  private readonly names: Phaser.GameObjects.Text[];
  private readonly brass: Ink;
  private readonly strike: Ink;
  private readonly warmth: Ink;
  private readonly frost: Ink;
  private readonly arch: Ink;
  private readonly spill: Ink;
  private readonly seals: Partial<Record<"boy" | "girl", Ink>> = {};
  private letters = 0;
  private paperWord?: TextWordTarget;

  constructor(private readonly scene: Phaser.Scene, private readonly painting: Container) {
    this.paper = scene.add.graphics();
    this.names = [0, 1].map(() => scene.add.text(0, 0, "", {
      fontFamily: SERIF, fontStyle: "bold", fontSize: "16px", color: "#4b2616",
    }).setOrigin(0.5).setAngle(-3).setResolution(2));
    this.brass = scene.add.graphics();
    this.strike = scene.add.graphics().setPosition(474, 534).setAlpha(0);
    this.strike.lineStyle(3, 0x502a12).lineBetween(0, 0, -23, -34);
    this.strike.lineStyle(1.6, 0xf3c379).lineBetween(-1, 0, -24, -34);
    this.strike.fillStyle(0xffe1a2).fillRoundedRect(-29, -38, 10, 5, 1);
    this.warmth = addSoftLocalLight(scene, 255, 146, 0xffa03e, 0.29).setPosition(476, 540).setAlpha(0);
    this.frost = scene.add.graphics();
    this.arch = scene.add.graphics().setAlpha(0);
    // The near, wooden jamb masks the left side of the distant glow.
    for (let i = 0; i < 25; i++) {
      const reach = 1 - i / 31;
      this.arch.fillStyle(0x8fd5ff, 0.014).fillPoints([
        { x: 1237, y: 458 - 81 * reach }, { x: 1258, y: 458 - 90 * reach },
        { x: 1258 + 45 * reach, y: 458 - 62 * reach }, { x: 1258 + 73 * reach, y: 462 },
        { x: 1258 + 52 * reach, y: 462 + 48 * reach }, { x: 1238, y: 462 + 52 * reach },
      ], true);
    }
    this.spill = addSoftLocalLight(scene, 146, 82, 0x75cfff, 0.22).setPosition(1315, 675).setAlpha(0);
    painting.add([this.warmth, this.paper, ...this.names, this.brass, this.strike, this.arch, this.spill, this.frost]);
  }

  bindCard(word: "boy" | "girl", card: Container): void {
    const ink = this.scene.add.graphics();
    this.seals[word] = ink;
    card.add(ink);
  }

  /** Follow the top edge of the sheet through the roller's line feed and
   * the painting's slow drift. The text keeps its normal screen size. */
  bindPaperWord(word: TextWordTarget): void {
    this.paperWord = word;
    this.alignPaperWord();
    this.scene.events.on("postupdate", this.alignPaperWord, this);
    this.scene.events.once("shutdown", this.releasePaperWord, this);
  }

  releasePaperWord(): void {
    this.paperWord = undefined;
    this.scene.events.off("postupdate", this.alignPaperWord, this);
    this.scene.events.off("shutdown", this.releasePaperWord, this);
  }

  private alignPaperWord(): void {
    if (!this.paperWord) return;
    const { x, y } = this.paperEdge();
    const p = this.painting;
    this.paperWord.setAnchorX(p.x + (x + 33) * p.scaleX);
    this.paperWord.setAnchorY(p.y + y * p.scaleY - 41);
  }

  private paperEdge() {
    const y = 461 - Math.min(4, this.letters) * 2 - (this.letters > 4 ? 14 + (this.letters - 4) * 2 : 0);
    return { x: 397 - (461 - y) * .33, y };
  }

  /** Rebuild settled ink only. A resumed page must never fire another strike. */
  restore(step: OpeningStep): void {
    const reached = (page: OpeningStep) => OPENING_STEPS.indexOf(step) >= OPENING_STEPS.indexOf(page);
    if (reached("typewriter")) this.print(reached("almanac") ? 9 : 4, false);
    if (reached("portal-wakes")) this.wake(reached("farewell") ? 4 : 0);
  }

  progress(word: StudyWord, cursor: number): void {
    if (!this.paper.active) return;
    if (word === "wake") return this.wake(cursor);
    if (word === "Wren" || word === "Bjarn") {
      const count = word === "Wren" ? cursor : 4 + cursor;
      return this.print(count, count > this.letters);
    }
    const ink = this.seals[word];
    if (!ink?.active) return;
    ink.clear();
    if (!cursor) return;
    // Follow the ruling already on each card. The final pen stroke curls up.
    const x = -75 + 150 * cursor / word.length;
    ink.lineStyle(3, 0x314a3d, 0.95).lineBetween(-75, 30, x, 30);
    ink.fillStyle(0x314a3d, 0.92).fillTriangle(x - 7, 30, x, 33, x + 4, 26);
    ink.fillStyle(0xffe29a, 0.26 * cursor / word.length).fillEllipse(0, -38, 28, 22);
    if (cursor === word.length) ink.lineBetween(x, 30, x + 9, 22);
  }

  private print(count: number, strike: boolean): void {
    this.letters = count;
    this.scene.tweens.killTweensOf(this.strike);
    this.strike.setAlpha(0);
    this.paper.clear();
    this.brass.clear();
    this.warmth.setAlpha(count / 9);
    const first = "Wren".slice(0, count);
    const second = "Bjarn".slice(0, Math.max(0, count - 4));
    // The roller feeds the sheet from a fixed lip. A second line carries
    // the first up the page instead of replacing the player's name.
    const { x, y } = this.paperEdge();
    // Update before the last letter emits the touch landing point.
    this.alignPaperWord();
    this.names[0].setText(first).setPosition(x + 38, y + 13);
    this.names[1].setText(second).setPosition(x + 45, y + 33);
    if (!count) return;

    const sheet = [{ x: 419, y: 493 }, { x: 397, y: 468 }, { x, y },
      { x: x + 31, y: y - 1 }, { x: x + 33, y: y + 1 }, { x: x + 34, y: y - 1 },
      { x: x + 65, y: y - 3 }, { x: 479, y: 490 }];
    this.paper.fillStyle(0x32180c, 0.64).fillPoints(sheet.map(p => ({x: p.x + 3, y: p.y + 2})), true);
    this.paper.fillStyle(0xedbb81).fillPoints(sheet, true);
    this.paper.fillStyle(0xffe1a0, 0.26).fillTriangle(x, y, x + 65, y - 3, 419, 493);
    this.paper.fillStyle(0xa75724, 0.26).fillTriangle(397, 468, 419, 493, 476, 490);
    this.paper.lineStyle(1, 0xffda97, 0.85).lineBetween(x + 4, y + 4, 400, 468);
    this.paper.lineStyle(1.4, 0x73411e, 0.8).strokePoints(sheet, true);
    this.paper.lineStyle(1.2, 0xffe3ac).lineBetween(x, y, x + 65, y - 3);
    this.paper.lineStyle(1, 0x95512c, 0.55).lineBetween(421, 489, 474, 486);
    this.paper.lineStyle(3, 0x391e12).lineBetween(419, 495, 479, 492);
    this.brass.lineStyle(1.7, 0xffde90, 0.64).lineBetween(410, 499, 482, 495);
    const [kx, ky] = KEYS[(second || first).slice(-1).toLowerCase()];
    this.brass.fillStyle(0xffb83c, 0.32).fillEllipse(kx, ky, 17, 11);
    this.brass.fillStyle(0xffebb2).fillEllipse(kx, ky, 7, 4);
    if (!strike || reducedMotion(this.scene)) return;
    this.strike.setAngle(0).setAlpha(1);
    this.scene.tweens.add({
      targets: this.strike, angle: -30, alpha: 0, duration: 170, ease: "Quad.easeIn",
    });
  }

  /** Grow from the foot of the little tree on the distant arch. The mirrored
   * highlights descend the actual stair nosings, not the floating word. */
  wake(letters: number): void {
    const g = this.frost.clear();
    const intensity = reducedFlashes(this.scene) ? 0.6 : 1;
    const depth = letters / 4;
    this.arch.setAlpha((0.17 + 0.83 * depth) * intensity);
    this.spill.setAlpha(depth * depth * intensity);
    const edge = (x: number, y: number, ex: number, ey: number, strength = 1) => {
      g.lineStyle(5, 0x8acfff, 0.17 * strength).lineBetween(x, y, ex, ey);
      g.lineStyle(1.8, 0xedffff, 0.91 * strength).lineBetween(x, y, ex, ey);
    };
    edge(1255, 477, 1255, 470 - letters * 6);
    for (let i = 0; i < letters; i++) {
      const y = 469 - i * 6;
      const spread = 7 - i;
      edge(1255, y, 1255 - spread, y - 6);
      edge(1255, y, 1255 + spread, y - 6);
    }
    // Thin rime catches the right jamb and runs into the keystone.
    const rim = [[1275, 491], [1281, 480], [1284, 462], [1281, 447], [1274, 436],
      [1264, 429], [1255, 427], [1246, 429], [1238, 435]];
    for (let i = 0; i < letters * 2; i++) {
      const [x, y] = rim[i];
      const [ex, ey] = rim[i + 1];
      edge(x, y, ex, ey, 0.82);
      edge(ex, ey, ex + (i < 5 ? 4 : -3), ey - 5, 0.67);
    }
    const stairs = [[1238, 499, 66], [1246, 507, 78], [1239, 520, 95], [1257, 537, 87],
      [1240, 558, 123], [1257, 584, 111], [1246, 625, 107], [1241, 677, 152]];
    for (let i = 0; i < letters * 2; i++) {
      const [x, y, w] = stairs[i];
      const slope = 0.02 + i * 0.012;
      const end = y + slope * w;
      g.fillStyle(0x82cfff, (0.20 - i * 0.012) * intensity)
        .fillTriangle(x, y, x + w, end, x + w * 0.64, end - 8 - i);
      edge(x, y, x + w * 0.37, y + w * slope * 0.37, 0.5 - i * 0.04);
      edge(x + w * 0.43, y + w * slope * 0.43, x + w * 0.78, end - 1, 0.29);
    }
  }

  departure(): void {
    if (reducedMotion(this.scene) || reducedFlashes(this.scene)) return;
    this.scene.tweens.add({ targets: this.spill, scaleX: 1.35, scaleY: 2.2, y: 711,
      duration: 720, ease: "Sine.easeInOut" });
  }
}
