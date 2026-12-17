import type Phaser from "phaser";
import { part, wash } from "./paintingLight";
import { SERIF } from "./palette";
import { reducedFlashes, reducedMotion } from "./presentation";

type Ink = Phaser.GameObjects.Graphics;

// The old study has two panes and a stone mullion. Keep the horizon and the
// lights of the town in the openings, behind the frame, desk and oil lamp.
export function paintMorning(g: Ink): void {
  // Follow the hilltops, including the notch on each side of the stone divider.
  const panes = [
    [
      [176, 427],
      [182, 425],
      [194, 434],
      [215, 440],
      [234, 424],
      [247, 427],
      [254, 424],
    ],
    [
      [275, 412],
      [291, 406],
      [306, 393],
      [320, 378],
      [328, 380],
      [345, 391],
      [367, 396],
    ],
  ];
  for (const pane of panes) {
    const ridge = pane.map(([x, y]) => ({ x, y }));
    for (let i = 0; i < 32; i++) {
      const t = i / 32;
      const top = ridge.map(({ x, y }) => ({ x, y: 200 + t * (y - 200) })).reverse();
      g.fillStyle(i > 17 ? 0xffab67 : 0xdf8792, 0.022 * t).fillPoints([...ridge, ...top], true);
    }
  }
  wash(g, 273, 410, 325, 255, 0xff9350, 0.16);
  wash(g, 356, 590, 300, 410, 0xf1ab67, 0.095);
  wash(g, 505, 688, 590, 110, 0xffc073, 0.16);
  wash(g, 563, 927, 730, 206, 0xffb05c, 0.13);
  for (const [x, y] of [
    [229, 457],
    [232, 526],
    [309, 548],
    [315, 548],
    [336, 526],
    [347, 542],
    [355, 529],
    [315, 442],
    [319, 442],
    [334, 459],
    [346, 449],
  ]) {
    wash(g, x, y, 29, 25, 0xff943b, 0.49);
    g.fillStyle(0xffda8d, 0.96).fillRoundedRect(x - 2, y - 3, 4, 6, 1);
  }
}

/** Left page turns about the spine. Its free edge rises above the plane of
 * the desk halfway over. The brass inlay is on the outside of the binding. */
export function paintAlmanac(g: Ink, shut: number): void {
  g.clear();
  const turn = Math.PI * part(shut);
  const edge = -53 * Math.cos(turn);
  const lift = -59 * Math.sin(turn);
  const left = Math.min(0, edge);
  g.fillStyle(0x1d100b, 0.8).fillRoundedRect(left - 2, -21, 63 - left, 59, 5);
  g.fillStyle(0x663520).fillRoundedRect(-2, -26, 58, 59, 4);
  g.fillStyle(0xa47a4d).fillRoundedRect(0, -24, 52, 54, 2);
  g.fillStyle(0xe5c68c).fillRoundedRect(0, -24, 52, 49, 2);
  g.lineStyle(1.2, 0xffdfac, 0.7).lineBetween(3, 27, 50, 27);
  g.lineStyle(3, 0x75402b, 0.92).lineBetween(6, 23, 3, 41);
  g.lineStyle(2, 0x492d1c, 0.5).lineBetween(0, -24, 0, 27);
  if (shut >= 1) {
    g.fillStyle(0x673426).fillRoundedRect(-3, -29, 60, 56, 4);
    g.lineStyle(2, 0xdba350, 0.93).strokeRoundedRect(3, -24, 49, 46, 3);
    g.lineStyle(2, 0xe7b66c, 0.96).strokeCircle(27, 0, 10);
    g.lineBetween(12, 0, 42, 0).lineBetween(27, -16, 27, 16);
    g.fillStyle(0xffdb8a).fillCircle(27, 0, 3);
    return;
  }
  const leaf = (x: number, dy: number, h: number, color: number) => {
    g.fillStyle(color).fillPoints(
      [
        { x: 0, y: -h },
        { x, y: dy - h },
        { x, y: dy + h },
        { x: 0, y: h },
      ],
      true,
    );
  };
  leaf(edge * 1.06, lift + 2, 28, 0x663524);
  if (edge <= 0) {
    leaf(edge, lift, 24, 0xefd29b);
    // An illuminated compass rose on the facing page.
    const k = -edge / 53;
    g.lineStyle(1.8, 0x8d5235, 0.85).strokeEllipse(edge * 0.52, lift * 0.52, 26 * k, 27);
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * i) / 4,
        r = i % 2 ? 9 : 19;
      g.lineBetween(edge * 0.52, lift * 0.52, edge * 0.52 + Math.sin(a) * r * k, lift * 0.52 + Math.cos(a) * r);
    }
  } else {
    const a = edge / 53;
    g.lineStyle(1.8, 0xe2b05f, 0.96).strokeEllipse(edge * 0.5, lift * 0.5, 20 * a, 20);
    g.lineBetween(edge * 0.5, lift * 0.5 - 16, edge * 0.5, lift * 0.5 + 16);
  }
}

export class HomeStudy {
  readonly book: Ink;
  private turn?: Phaser.Tweens.Tween;
  private astrolabe?: Ink;
  private readonly page: Phaser.GameObjects.Text;
  private readonly dawn: Ink;
  private readonly hearth: Ink;
  private readonly lamplight: Ink;

  constructor(
    private scene: Phaser.Scene,
    phrase: string,
  ) {
    const ink = (depth: number) => scene.add.graphics().setDepth(depth);
    this.lamplight = ink(-6);
    wash(this.lamplight, 375, 623, 382, 378, 0xff9434, 0.32);
    wash(this.lamplight, 374, 623, 95, 117, 0xffc545, 0.5);
    wash(this.lamplight, 424, 678, 350, 83, 0xffbb5a, 0.26);
    wash(this.lamplight, 708, 659, 234, 86, 0xffbf65, 0.22);
    wash(this.lamplight, 1441, 535, 175, 180, 0x96cffe, 0.22);
    wash(this.lamplight, 1508, 778, 237, 72, 0x94c5eb, 0.14);
    this.dawn = ink(-7).setAlpha(0);
    paintMorning(this.dawn);
    this.hearth = ink(-5).setAlpha(0);
    wash(this.hearth, 1190, 935, 608, 131, 0xffbf75, 0.2);
    wash(this.hearth, 1220, 804, 565, 492, 0xe8964d, 0.11);
    this.book = ink(0.5).setPosition(708, 655).setScale(1, 0.58).setAngle(-7);
    paintAlmanac(this.book, 0);
    // The facing page holds the same line the reader sees in the first card.
    this.page = scene.add
      .text(734, 652, phrase, {
        fontFamily: SERIF,
        fontSize: "6px",
        color: "#532b1e",
        align: "center",
        wordWrap: { width: 43 },
      })
      .setResolution(4)
      .setOrigin(0.5)
      .setScale(1, 0.58)
      .setAngle(-7)
      .setDepth(0.51);
    if (reducedFlashes(scene)) this.lamplight.setAlpha(0.65);
  }

  reunite(): void {
    if (reducedMotion(this.scene)) this.hearth.setAlpha(1);
    else this.scene.tweens.add({ targets: this.hearth, alpha: 1, duration: 700, ease: "Sine.easeInOut" });
  }

  close(runa: Phaser.GameObjects.Container, onContact: () => void): void {
    // The brass rose on Runa's belt and the one on the page catch the same
    // light. Place it in her local coordinates so it stays on the engraving.
    const brass = (this.astrolabe = this.scene.add.graphics().setPosition((46 * 365) / 796, (-268 * 365) / 796));
    runa.add(brass);
    const light = reducedFlashes(this.scene) ? 0.52 : 1;
    const gleam = (g: Ink, x: number, y: number, amount: number) => {
      wash(g, x, y, 113, 118, 0xffa836, 0.46 * amount * light);
      wash(g, x, y, 48, 49, 0xffce5c, 0.78 * amount * light);
      g.fillStyle(0xffedbc, amount * light).fillCircle(x, y, 3.5);
    };
    let closed = false;
    const finish = () => {
      this.page.setVisible(false);
      paintAlmanac(this.book, 1);
      gleam(this.book, 27, 0, 0.52);
      gleam(brass.clear(), 0, 0, 0.39);
      this.dawn.setAlpha(1);
      runa.x = 561;
      runa.angle = 0;
      if (!closed) onContact();
      closed = true;
    };
    if (reducedMotion(this.scene)) {
      finish();
      return;
    }
    const from = runa.x;
    // Keep light, book and reader on one timeline. Continue remains independent.
    this.turn = this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 1420,
      onUpdate: (t) => {
        const p = t.getValue() ?? 0;
        runa.x = from + (561 - from) * Math.sin((part(p * 3) * Math.PI) / 2);
        runa.angle = 5 * Math.sin(part((p - 0.1) * 1.45) * Math.PI);
        gleam(brass.clear(), 0, 0, 0.39 * part(p * 5) + 0.6 * Math.sin(part(p * 1.43) * Math.PI));
        const turn = part((p - 0.33) * 2.55);
        this.page.setVisible(turn < 0.5);
        if (!closed) {
          paintAlmanac(this.book, turn);
          if (turn < 0.5) {
            const a = turn * Math.PI;
            gleam(this.book, -27.56 * Math.cos(a), -30.68 * Math.sin(a), part((p - 0.13) * 5) * (1 - 2 * turn));
          } else if (turn === 1) {
            gleam(this.book, 27, 0, 0.52);
            onContact();
          }
        }
        closed = turn === 1;
        this.dawn.setAlpha(part((p - 0.68) / 0.32));
      },
      onComplete: () => {
        this.turn = undefined;
        finish();
      },
    });
  }

  destroy(): void {
    this.turn?.stop();
    if (this.astrolabe?.scene) this.astrolabe.destroy();
    this.scene.tweens.killTweensOf(this.hearth);
    for (const obj of [this.book, this.page, this.hearth, this.dawn, this.lamplight]) if (obj.scene) obj.destroy();
  }
}
