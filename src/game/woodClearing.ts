import type Phaser from "phaser";
import { part, trace, wash } from "./paintingLight";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";

type Body = Phaser.GameObjects.Container;
type Ink = Phaser.GameObjects.Graphics;
type Point = readonly [number, number];
const amber = 0xffbf65,
  cream = 0xffe6a0,
  green = 0xc1e4a9,
  blue = 0x9fe9ff;

// Coordinates in haunted-wood-clean.png. The lanterns, wisps, rope knots
// and the last tips of the left tree's root are already painted into it.
export const wisps: Point[] = [
  [408, 423],
  [678, 522],
  [846, 523],
  [1130, 445],
  [1524, 419],
];
const root: Point[] = [
  [323, 460],
  [348, 490],
  [383, 511],
  [422, 527],
  [464, 537],
  [498, 538],
  [522, 546],
  [543, 572],
  [571, 603],
  [608, 608],
  [623, 628],
  [633, 646],
];
const bells: Point[] = [
  [259, 240],
  [282, 258],
  [305, 270],
  [327, 283],
  [351, 295],
];
const sun: Point[] = [
  [797, 202],
  [759, 299],
  [731, 377],
  [702, 467],
  [687, 533],
];
const way: Point[] = [
  [686, 526],
  [729, 562],
  [794, 600],
  [855, 632],
  [813, 659],
  [757, 677],
  [698, 708],
  [672, 733],
];
const east: Point[] = [
  [916, 650],
  [949, 622],
  [993, 610],
  [1042, 577],
  [1090, 542],
  [1141, 532],
  [1189, 517],
  [1234, 501],
  [1251, 478],
  [1258, 451],
];
const west: Point[] = [
  [637, 639],
  [590, 611],
  [547, 585],
  [538, 563],
  [500, 543],
  [443, 536],
  [386, 530],
  [334, 503],
];
export function memoryWisp(index: number, total: number) {
  return Math.round(((wisps.length - 1) * index) / Math.max(1, total - 1));
}

// Reflected light breaks at the bark and stones. Leave patches of shadow
// between glints, particularly where the roots disappear into the ground.
function dapples(g: Ink, points: Point[], f: number, color: number, power = 1) {
  for (const [i, [x, y]] of points.entries()) {
    const advance = part(f * points.length - i);
    if (!advance) continue;
    const a = power * advance;
    wash(g, x, y, 107, 64, color, 0.4 * a);
    wash(g, x, y, 36, 14, color, 0.52 * a);
    g.fillStyle(color, 0.68 * a).fillEllipse(x + 7, y - 5, 3, 2);
    if (i && i % 3 !== 0) {
      const [px, py] = points[i - 1];
      trace(
        g,
        [
          [px + (x - px) * 0.41, py + (y - py) * 0.41],
          [x, y],
        ],
        advance,
        color,
        1.9,
        0.46 * a,
      );
    }
  }
}
// 1920 × 1080, like the traveller below. Keep the baseline on the
// exposed shoulder of the root, below the chimes and above the lamp cap.
// The middle of the root has to stay clear for Wren's climb.
export const woodPrompts = [
  { x: 325, y: 498 },
  { x: 355, y: 374 },
  { x: 1806, y: 504 },
];

// Screen-space foot contacts at 1920 × 1080. The top of the root and
// both sides of the clearing have different depths in the illustration.
const footing = [
  [478, 824],
  [838, 806],
  [1142, 800],
  [1575, 829],
] as const;
export function woodStepPoint(index: number, fraction: number) {
  const f = part(fraction);
  const [x, y] = footing[index],
    [u, v] = footing[index + 1];
  // Leave the last punctuation for the landing, the hush, and the pause.
  const t = index === 2 ? part(f / 0.8) : f;
  const rise = index === 0 ? 124 * Math.sin(t * Math.PI) ** 2 : index === 1 ? 25 * Math.sin(t * Math.PI) : 0;
  return { x: x + (u - x) * t, y: y + (v - y) * t - rise };
}

function leaf(g: Ink, size: number, light: number) {
  const w = size * 0.32;
  g.fillStyle(0x16181c, 0.93);
  g.beginPath()
    .moveTo(0, 0)
    .lineTo(-w, size * 0.32)
    .lineTo(-0.86 * w, size * 0.62)
    .lineTo(0, size)
    .lineTo(w * 0.88, size * 0.54)
    .lineTo(w * 0.79, size * 0.23)
    .closePath()
    .fillPath();
  g.fillStyle(light, 0.86).fillTriangle(0, 1, -w * 0.8, size * 0.43, 0, size * 0.89);
  g.fillStyle(0x46452c, 0.92).fillTriangle(0, 1, w * 0.8, size * 0.42, 0, size * 0.89);
  g.lineStyle(1, 0xb7b884, 0.45).lineBetween(0, 0, 0, size * 0.81);
}

// A translucent shaft has soft sides and follows the shafts already in the
// painting. It cannot fade captions, the stone lanterns or the traveller.
function shaft(g: Ink, x: number, y: number, dx: number, dy: number, w: number) {
  for (let i = 1; i <= 12; i++) {
    const a = (w * i) / 12;
    g.fillStyle(0xc6eafa, 0.013);
    g.beginPath()
      .moveTo(x - a * 0.16, y)
      .lineTo(x + a * 0.16, y)
      .lineTo(x + dx + a, y + dy)
      .lineTo(x + dx - a, y + dy)
      .closePath()
      .fillPath();
  }
}

function hearth(g: Ink, x: number, y: number) {
  wash(g, x, y, 296, 276, amber, 0.86);
  wash(g, x, y, 91, 79, amber, 0.91);
  wash(g, x, y, 34, 36, cream, 1);
  wash(g, x, y + 116, 302, 55, amber, 0.42);
  g.fillStyle(0xfff3c1, 0.94).fillEllipse(x, y, 8, 15);
}

// All changes live on the original canvas scale. Only the intensity of the
// reflected light changes. The foreground stones never move.
export class WoodClearing {
  private bed: Body;
  private wisps: Ink[];
  private lamps: Ink[];
  private moon: Ink;
  private sunlight: Ink;
  private path: Ink;
  private trail: Ink;
  private shrine: Ink;
  private draft: Ink[];
  private falling: Ink[];
  private canopy = 0;
  private crossing = 0;
  private elapsed = 0;
  private wind = 1;
  private levels = wisps.map(() => 0.06);
  private scale = 1;
  private watch: Ink;
  private step?: Phaser.Tweens.Tween;
  private current = { index: -1, f: 0 };

  constructor(private scene: Phaser.Scene) {
    this.bed = scene.add
      .container(0, 0)
      .setDepth(-95)
      .setScale(scene.scale.width / 1672, scene.scale.height / 941);
    const ink = (name: string, x = 0, y = 0) => {
      const g = scene.add.graphics().setName(name).setPosition(x, y);
      this.bed.add(g);
      return g;
    };
    this.moon = ink("wood-moon").setAlpha(0);
    shaft(this.moon, 799, 208, -118, 327, 34);
    shaft(this.moon, 818, 238, -28, 326, 29);
    shaft(this.moon, 778, 224, -143, 270, 19);
    wash(this.moon, 742, 478, 412, 630, blue, 0.36);
    wash(this.moon, 735, 603, 504, 182, blue, 0.39);
    wash(this.moon, 785, 745, 650, 135, blue, 0.27);
    this.sunlight = ink("wood-dawn").setAlpha(0);
    wash(this.sunlight, 765, 505, 900, 704, 0xffe8bc, 0.34);
    wash(this.sunlight, 860, 752, 1520, 168, 0xffde8e, 0.4);
    wash(this.sunlight, 789, 212, 431, 366, 0xf3fffb, 0.24);
    this.lamps = [ink("west-lantern"), ink("east-lantern")];
    hearth(this.lamps[0], 119, 603);
    hearth(this.lamps[0], 94, 605);
    hearth(this.lamps[1], 1573, 573);
    for (const g of this.lamps) g.setAlpha(0.1);
    this.wisps = wisps.map(([x, y], i) => {
      const g = ink("wood-wisp-" + i, x, y);
      wash(g, 0, 0, 202, 210, blue, 0.97);
      wash(g, 0, 0, 64, 82, blue, 0.86);
      wash(g, 0, 2, 24, 40, 0xe8ffff, 0.94);
      g.fillStyle(0xffffff, 0.89).fillEllipse(0, 1, 6, 13);
      return g;
    });
    this.shrine = ink("remembrance-light").setAlpha(0);
    wash(this.shrine, 600, 664, 260, 165, amber, 0.78);
    wash(this.shrine, 601, 691, 270, 47, cream, 0.62);
    wash(this.shrine, 600, 647, 54, 61, cream, 0.85);
    this.trail = ink("wood-roots");
    this.path = ink("wood-path");
    this.watch = ink("wood-watch").setAlpha(0);
    for (const x of [1276, 1289]) {
      wash(this.watch, x, 407, 26, 22, cream, 0.89);
      this.watch.fillStyle(0xffebb0, 0.78).fillEllipse(x, 407, 3, 6);
    }
    this.draft = (
      [
        [1484, 150],
        [1507, 210],
        [1562, 247],
        [1560, 302],
        [732, 178],
        [763, 165],
      ] as Point[]
    ).map(([x, y], i) => {
      const g = ink("listening-leaf", x, y);
      leaf(g, 25 + (i % 3) * 4, i % 2 ? 0x87784c : 0x879266);
      return g;
    });
    this.falling = [0, 1, 2, 3, 4].map((i) => {
      const g = ink("settling-leaf");
      leaf(g, 14 + (i % 3) * 4, i % 2 ? 0xa69155 : 0x808d5b);
      return g.setAlpha(0);
    });
    const refresh = () => {
      this.scale = reducedFlashes(scene) ? 0.6 : 1;
      this.bed.setAlpha(this.scale);
      this.breathe(0, 0);
    };
    this.rest();
    refresh();
    scene.events.on("postupdate", this.breathe, this);
    scene.events.on(PRESENTATION_CHANGED, refresh);
    this.bed.once("destroy", () => {
      scene.events.off("postupdate", this.breathe, this);
      scene.events.off(PRESENTATION_CHANGED, refresh);
      this.step?.stop();
    });
  }

  private breathe(_time: number, dt: number) {
    const quiet = reducedMotion(this.scene);
    if (!quiet) this.elapsed += Math.min(dt, 70) * 0.001;
    const t = this.elapsed;
    for (const [i, g] of this.draft.entries()) {
      const arc = i % 2 ? 0.42 : -0.42;
      g.setRotation(
        arc + (quiet ? 0 : this.wind * (0.38 * Math.sin(t * 2.3 + i * 0.42) + 0.12 * Math.sin(t * 4.7 + i * 0.67))),
      );
    }
    for (const [i, g] of this.wisps.entries()) {
      const a = quiet ? 1 : 0.9 + 0.1 * Math.sin(t * 1.8 + i);
      g.setAlpha(a * this.levels[i]);
    }
    for (const [i, g] of this.falling.entries()) {
      const f = part(this.canopy * 1.27 - i * 0.065);
      const flutter = quiet ? 0 : Math.sin(t * 2 + i + f * 7) * (1 - f) * 15;
      g.setAlpha(part(this.canopy * 6) * 0.85);
      g.setPosition(1096 + i * 55 - 76 * f + flutter, 234 + i * 19 + (419 - i * 8) * f + flutter * 0.4);
      g.setRotation(i + f * 4.7 + flutter * 0.033);
    }
  }

  place(index: number, f: number, wren: Body, instant = false) {
    this.step?.stop();
    this.scene.tweens.killTweensOf(wren);
    wren.setAlpha(1);
    if (this.current.index !== index) this.current = { index, f: 0 };
    const paint = () => {
      const { x, y } = woodStepPoint(index, this.current.f);
      wren.setPosition(x, y);
      this.cross(index, this.current.f);
    };
    if (instant || reducedMotion(this.scene) || this.current.f === f) {
      this.current.f = f;
      paint();
      return;
    }
    this.step = this.scene.tweens.add({
      targets: this.current,
      f,
      duration: 182,
      ease: "Sine.easeOut",
      onUpdate: paint,
      onComplete: paint,
    });
  }

  cross(index: number, f: number) {
    this.crossing = index === 0 ? f : 1;
    this.canopy = index === 0 ? 0 : index === 1 ? f : 1;
    this.wind = 1 - this.canopy;
    const near = index === 2 ? f : 0;
    const p = this.path.clear();
    dapples(p, root, this.crossing, green, 1.12);
    trace(p, root, this.crossing, 0x9eb06e, 2.25, 0.49);
    // Moonlight finds the path as the leaves fall still.
    this.moon.setAlpha(0.05 + 0.79 * this.canopy);
    for (let i = 0; i < bells.length; i++) {
      const [x, y] = bells[i];
      wash(p, x, y, 46, 58, cream, 0.72 * part(this.canopy * 5 - i));
    }
    this.lamps[1].setAlpha(0.1 + 0.9 * near);
    this.lamps[0].setAlpha(0.1 + 0.48 * part((near - 0.8) * 5));
    this.watch.setAlpha(part((near - 0.79) * 5));
    this.levels = wisps.map((_, i) => 0.08 + 0.4 * part(near * 5 - (4 - i)));
    this.breathe(0, 0);
  }

  lost(f: number) {
    this.watch.setAlpha(0);
    this.canopy = 0;
    this.wind = 0.42;
    this.path.clear();
    this.lamps[0].setAlpha(0.16 + 0.36 * f);
    this.lamps[1].setAlpha(0.35);
    this.moon.setAlpha(0.35 + 0.26 * f);
    this.shrine.setAlpha(0.85 * f);
    this.levels = wisps.map((_, i) => 0.13 + 0.61 * part(f * 5 - (4 - i)));
    dapples(this.trail.clear(), way, f, green);
    this.breathe(0, 0);
  }

  // A choice wakes its own part of the clearing. Erasure reconstructs the
  // exact starting light, even after a nearly finished phrase.
  rest() {
    this.canopy = 0;
    this.wind = 0.78;
    this.watch.setAlpha(0);
    this.sunlight.setAlpha(0);
    this.shrine.setAlpha(0);
    this.path.clear();
    this.trail.clear();
    this.lamps.forEach((g) => g.setAlpha(0.14));
    this.moon.setAlpha(0.16);
    this.levels.fill(0.08);
    this.breathe(0, 0);
  }

  remember(f: number) {
    this.wind = 1 - f;
    this.shrine.setAlpha(0.18 + 0.82 * f);
    this.lamps[0].setAlpha(0.12 + 0.58 * f);
    this.moon.setAlpha(0.22 + 0.46 * f);
    this.levels = wisps.map((_, i) => 0.08 + 0.78 * part(f * 5 - i));
    const g = this.trail.clear();
    dapples(g, way.slice().reverse(), f, cream);
    dapples(g, west.slice().reverse(), f, green);
    this.breathe(0, 0);
  }

  restless(f: number) {
    this.wind = 0.7 + 1.6 * f;
    this.shrine.setAlpha(0);
    this.lamps[0].setAlpha(0.14);
    this.moon.setAlpha(0.16 * (1 - f));
    this.levels = wisps.map((_, i) => 0.08 + 0.83 * part(f * 5 - (4 - i)));
    const g = this.trail.clear();
    dapples(g, east.slice().reverse(), f, blue);
    this.breathe(0, 0);
  }

  grove(f: number) {
    this.wind = 0.8 + f;
    this.lamps[0].setAlpha(0.14 + 0.86 * f);
    this.moon.setAlpha(0.16 * (1 - f));
    const g = this.trail.clear();
    const pass: Point[] = [
      [487, 646],
      [434, 690],
      [374, 697],
      [307, 689],
      [260, 699],
      [182, 688],
      [108, 679],
      [110, 613],
    ];
    dapples(g, pass, f, amber, 1.14);
    for (const [i, [x, y]] of pass.entries()) wash(g, x, y, 156, 88, amber, 0.46 * part(f * 8 - i));
    this.levels = wisps.map((_, i) => 0.08 + 0.55 * part(f * 5 - i));
    this.breathe(0, 0);
  }

  promise(f: number) {
    const g = this.trail.clear();
    this.moon.setAlpha(0.16 + 0.52 * f);
    this.wind = 0.7 * (1 - f);
    dapples(g, east, f, green);
    this.levels = wisps.map((_, i) => 0.08 + 0.7 * part(f * 5 - i));
    this.breathe(0, 0);
  }

  seal(f: number, bargain: boolean) {
    this.wind = (1 - f) * 0.6;
    const g = this.trail.clear();
    const open = part((f * 11) / 6),
      answer = part((f * 11 - 6) / 5);
    dapples(g, east.slice().reverse(), open, bargain ? green : amber);
    dapples(g, west, open, cream);
    dapples(g, sun.slice().reverse(), answer, blue, 0.78);
    this.lamps.forEach((g, i) => g.setAlpha(0.19 + 0.65 * part(open * 2 - i)));
    this.moon.setAlpha(0.18 + open * 0.54 + answer * 0.28);
    this.sunlight.setAlpha(answer * 0.96);
    this.levels = wisps.map((_, i) => 0.1 + 0.72 * part(answer * 5 - i));
    this.breathe(0, 0);
  }

  memory(index: number, count: number, f: number, inset = 0) {
    const i = memoryWisp(index, count);
    this.levels = wisps.map((_, j) => (j === i ? 0.61 + 0.39 * f : j < i ? 0.43 : 0.17));
    const [x, y] = wisps[i];
    const g = this.trail.clear();
    wash(g, x, y, 208, 234, blue, 0.6 * f);
    wash(g, x, y + 14, 66, 84, cream, 0.77 * f);
    for (let n = 0; n < 7; n++) {
      const t = part(f * 7 - n);
      // The last wisp is near the edge. Curl its sparks toward the
      // inset word so a long spelling still belongs to the same flame.
      const bend = (n / 6) ** 1.4;
      g.fillStyle(cream, t * 0.91).fillCircle(
        x + 20 * Math.sin(n * 2.4) * (1 - bend) - inset * bend,
        y + 12 - n * 10,
        1.8,
      );
    }
    this.sunlight.setAlpha(0.48 + (0.36 * (index + f)) / count);
    this.breathe(0, 0);
  }
}
