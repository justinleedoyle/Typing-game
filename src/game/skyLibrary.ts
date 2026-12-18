import type Phaser from "phaser";
import { onPainting, part, trace, wash } from "./paintingLight";
import { reducedMotion, reducedFlashes } from "./presentation";

type Body = Phaser.GameObjects.Container;
type Ink = Phaser.GameObjects.Graphics;
type Image = Phaser.GameObjects.Image;

// Local coordinates on the 112px volume. Trace the stamped olive branch,
// the spine, and finally the clasp as the little book takes Wren's weight.
export function gildCover(g: Ink, f: number) {
  g.clear();
  if (!f) return;
  wash(g, -1, -31, 133, 87, 0xffae51, 0.59 * f);
  trace(
    g,
    [
      [-8, -15],
      [-14, -22],
      [-20, -29],
      [-25, -38],
      [-29, -44],
    ],
    f,
    0xffeb9d,
    1.9,
  );
  trace(
    g,
    [
      [-8, -15],
      [-1, -22],
      [1, -32],
      [-2, -40],
      [-6, -44],
    ],
    f,
    0xffed9c,
    1.8,
  );
  trace(
    g,
    [
      [-1, -23],
      [3, -26],
      [7, -29],
    ],
    part(f * 2 - 0.42),
    0xffdc74,
    1.6,
  );
  trace(
    g,
    [
      [1, -32],
      [6, -35],
      [5, -39],
    ],
    part(f * 2 - 0.7),
    0xffdc74,
    1.7,
  );
  trace(
    g,
    [
      [-2, -39],
      [-1, -43],
      [2, -47],
    ],
    part(f * 2 - 0.86),
    0xffdc74,
    1.6,
  );
  wash(g, 18, -37, 42, 34, 0xffef97, 0.97 * part(f * 2 - 1));
}

export class SkyLibrary {
  private face?: Ink;
  private cover?: Ink;
  private shelf?: Ink;
  private offer?: Phaser.Tweens.Tween;
  private travel?: Phaser.Tweens.Tween;
  private carry?: Phaser.Tweens.Tween;
  private reaching = false;
  constructor(
    private scene: Phaser.Scene,
    private pose: (reach: boolean) => void,
  ) {}

  meet(etta: Image) {
    this.face = onPainting(this.scene, etta, "etta-light");
  }
  look(etta: Image | null, f: number, leaving = false) {
    const ink = this.face;
    if (!etta?.scene || !ink?.scene) return;
    // Etta's two poses have the same proportions but different resolutions.
    const k = etta.height / 640;
    ink.clear();
    if (!f) return;
    wash(ink, k * 214, k * 196, k * 170, k * 99, 0xfff9c9, f * 0.85);
    const book = etta.texture.key === "etta";
    wash(ink, k * 224, k * 325, k * 174, k * 186, 0xffc65c, book ? f * 0.82 : f * 0.32);
    const x = (leaving ? 22 : 387) * k,
      y = (leaving ? 374 : 234) * k;
    wash(ink, x, y, 154 * k, 151 * k, 0xff9d25, 0.77 * f);
    wash(ink, x, y, 46 * k, 66 * k, 0xfffdc4, f);
    if (book)
      trace(
        ink,
        [
          [205 * k, 342 * k],
          [221 * k, 315 * k],
          [237 * k, 328 * k],
          [255 * k, 302 * k],
        ],
        f,
        0xffe57f,
        4 * k,
      );
  }

  bind(volume: Body, shelf: Body) {
    this.cover = this.scene.add.graphics().setName("olive-branch");
    volume.add(this.cover);
    this.shelf = this.scene.add.graphics().setName("shelf-light");
    shelf.add(this.shelf);
    wash(this.shelf, 0, -100, 232, 74, 0xffbd57, 0.82);
    wash(this.shelf, 0, -88, 126, 16, 0xffe5a3, 0.84);
    this.shelf.setAlpha(0);
  }

  /** The one painted volume leaves Etta's arms while she asks for help.
   * Finish immediately if the player starts the action during the offer. */
  present(etta: Image | null, volume: Body) {
    if (!etta?.scene || reducedMotion(this.scene)) return;
    this.offer?.stop();
    this.scene.tweens.killTweensOf(volume);
    volume
      .setPosition(etta.x + 6, etta.y - 107)
      .setAngle(-10)
      .setAlpha(1);
    this.offer = this.scene.tweens.add({
      targets: volume,
      x: 760,
      y: 826,
      angle: 0,
      duration: 630,
      ease: "Sine.easeInOut",
      onComplete: () => {
        this.offer = undefined;
      },
    });
  }

  handle(lift: boolean, f: number, book: Body, wren: Body, shadow: Ink | null) {
    this.offer?.stop();
    this.offer = undefined;
    const still = reducedMotion(this.scene);
    this.illuminate(lift ? f : 1 - f * 0.44, lift ? 0 : f);
    if (lift) {
      book.setPosition(760, 826 - (still ? 0 : 18 * f)).setAngle(still ? 0 : -8 * f);
      shadow?.setAlpha(1 - f * 0.88);
    } else {
      // Move the carrier. The book and finger layer follow the wrist transform.
      const x = 960 + 142 * f;
      this.carry?.stop();
      if (still) {
        wren.x = x;
        return;
      }
      this.carry = this.scene.tweens.add({ targets: wren, x, duration: 126, ease: "Sine.easeOut" });
    }
  }

  illuminate(cover: number, shelf: number) {
    const dim = reducedFlashes(this.scene) ? 0.62 : 1;
    if (this.cover?.scene) gildCover(this.cover.setAlpha(dim), cover);
    if (this.shelf?.scene) this.shelf.setAlpha(dim * shelf);
  }

  /** The spark itself moves, with its light. No second prop appears until
   * the stand has surrendered the original curl on the last letter. */
  fire(stand: Body | null, beat: "tempt" | "reach" | "dim" | "take" | "tend", f: number, wren: Body) {
    const flame = stand?.getByName("beacon-spark") as Image | undefined;
    const glow = stand?.getByName("beacon-light") as Ink | undefined;
    if (!stand?.scene || !flame?.scene || !glow?.scene) return;
    this.scene.tweens.killTweensOf(glow);
    this.travel?.stop();
    this.travel = undefined;
    const still = reducedMotion(this.scene);
    const take = beat === "take" ? f : 0;
    const reach = beat === "tempt" ? f * 0.32 : beat === "reach" ? 0.32 + 0.68 * f : beat === "tend" ? 0 : 1;
    const dim = beat === "dim" ? f : beat === "take" ? 1 : 0;
    const tend = beat === "tend" ? f : 0;
    const lean = reach * (1 - take);
    const height = 70 + 14 * tend + 9 * lean - 14 * dim;
    const extending = beat === "reach" ? f > 0.28 : beat === "dim" || (beat === "take" && f < 0.69);
    if (extending !== this.reaching) {
      this.reaching = extending;
      this.pose(extending);
    }
    const x = take ? (wren.x + 46 - stand.x) * take : 0;
    const y = -168 + (wren.y - 65 - stand.y + 168) * take - (still ? 0 : 74 * Math.sin(Math.PI * take));
    const angle = still ? 0 : -22 * lean + 12 * Math.sin(Math.PI * take);
    const strength = 0.12 + 0.12 * tend + 0.09 * lean - 0.165 * dim + 0.235 * take;
    const paint = (p: number) => {
      const offset = 1 - p;
      flame.setPosition(x + (startX - x) * offset, y + (startY - y) * offset).setAngle(angle);
      flame.setScale(height / 1136).setAlpha(1 - 0.38 * dim * (1 - take));
      glow.setPosition(flame.x + Math.sin((angle * Math.PI) / 180) * 22, flame.y - 22).setAlpha(strength);
    };
    const startX = flame.x,
      startY = flame.y;
    if (beat !== "take" || still || f === 0) {
      paint(1);
      return;
    }
    const frame = { t: 0 };
    this.travel = this.scene.tweens.add({
      targets: frame,
      t: 1,
      duration: 118,
      ease: "Sine.easeOut",
      onUpdate: () => {
        if (flame.scene && glow.scene) paint(frame.t);
      },
    });
  }

  settle() {
    this.carry?.stop();
    this.carry = undefined;
    this.offer?.stop();
    this.offer = undefined;
  }
}
