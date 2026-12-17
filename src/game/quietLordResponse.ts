import type Phaser from "phaser";
import { part, trace, wash } from "./paintingLight";
import { reducedFlashes, reducedMotion } from "./presentation";
import type { FacetId } from "./finaleFacets";

type Ink = Phaser.GameObjects.Graphics;
type Point = readonly [number, number];

export const facetInk: Record<FacetId, number> = {
  cold: 0xbde6ff,
  toll: 0x7beddc,
  armor: 0xffaf53,
  light: 0xffe483,
  grief: 0xbde7ae,
};

// Each thread follows a hem, a cuff, then the seam of the cowl on the
// original 510 x 930 cloak. The part above the clasp frames the face.
const seams: readonly Point[][] = [
  [
    [10, 602],
    [43, 586],
    [63, 600],
    [84, 494],
    [92, 397],
    [98, 315],
    [106, 271],
    [88, 243],
    [101, 207],
    [125, 151],
    [151, 120],
    [172, 109],
  ],
  [
    [87, 828],
    [95, 733],
    [112, 613],
    [128, 496],
    [139, 398],
    [152, 314],
    [160, 280],
    [148, 260],
    [130, 253],
    [108, 248],
    [101, 220],
  ],
  [
    [352, 632],
    [310, 602],
    [269, 591],
    [241, 598],
    [232, 444],
    [226, 341],
    [256, 275],
    [275, 223],
    [257, 185],
    [231, 152],
    [203, 123],
    [173, 109],
  ],
];
const folds: readonly Point[][] = [
  [
    [49, 813],
    [68, 695],
    [80, 594],
    [88, 481],
    [92, 397],
  ],
  [
    [209, 853],
    [197, 744],
    [188, 619],
    [182, 447],
    [177, 301],
    [186, 266],
    [235, 245],
  ],
  [
    [302, 808],
    [284, 735],
    [266, 677],
    [255, 607],
    [241, 598],
  ],
];

export function stitchCloak(g: Ink, lane: number, raw: number, color: number) {
  const f = part(raw);
  if (!f) return;
  const path = seams[lane];
  trace(g, path, f, color, 3.8, 0.98);
  trace(g, folds[lane], part((f - 0.16) * 1.24), color, 2.2, 0.65);
  const [x, y] = path[Math.round(f * (path.length - 1))];
  wash(g, x, y, 125, 127, color, 0.42);
  if (f > 0.6) wash(g, 175, 241, 254, 116, color, 0.45 * (f - 0.6));
}

/** One surface in the Lord's own footprint. Completing one of the three
 * simultaneous answers leaves its seam in place while a neighbour is edited. */
export class LordStitches {
  private readonly g: Ink;
  private readonly threads = new Map<number, { f: number; color: number }>();
  constructor(
    private scene: Phaser.Scene,
    figure: Phaser.GameObjects.Container,
  ) {
    this.g = scene.add
      .graphics()
      .setPosition((-255 * 480) / 930, -480)
      .setScale(480 / 930)
      .setName("cloak-stitches");
    figure.add(this.g);
  }
  answer(x: number, f: number, color: number) {
    if (!this.g.active) return;
    const lane = x < 880 ? 0 : x > 1040 ? 2 : 1;
    this.threads.set(lane, { f, color });
    this.g.clear().setAlpha(reducedFlashes(this.scene) ? 0.58 : 1);
    for (const [i, t] of this.threads) stitchCloak(this.g, i, t.f, t.color);
  }
  clear() {
    this.threads.clear();
    if (this.g.active) this.g.clear();
  }
}

/** Four tapered ribbons, one for each letter of "hold". Wind is withdrawn
 * from the outside in. The still version uses the same four readable shapes. */
export function unwind(g: Ink, f: number, dim: boolean) {
  g.clear();
  const k = dim ? 0.57 : 1;
  for (let i = 0; i < 4; i++) {
    const remaining = part(1 + i - 4 * f);
    if (!remaining) continue;
    let last: Point | undefined;
    for (let j = 0; j <= 32; j++) {
      const t = j / 32,
        a = t * 3.65 + i * 1.57;
      const radius = 17 + (86 - 11 * i) * (1 - t) * remaining;
      const p: Point = [Math.sin(a) * radius, Math.cos(a) * radius];
      if (last) {
        const weight = k * remaining * (1 - 0.5 * t);
        g.lineStyle(10 * (1 - t) + 1, 0x90cddd, 0.2 * weight).lineBetween(...last, ...p);
        g.lineStyle(1 + 3 * (1 - t), 0xd9edff, weight).lineBetween(...last, ...p);
      } else wash(g, p[0], p[1], 22, 22, 0xffe5a2, 0.84 * k);
      last = p;
    }
  }
}

/** The answering light stays on the actual companion as it arrives, bobs
 * and leaves. Reversing a letter withdraws just that much of the light. */
export function companionLight(
  scene: Phaser.Scene,
  actor: Phaser.GameObjects.Container,
  kind: "light" | "throne" | "flank",
) {
  const ink = scene.add.graphics().setName("answer-" + kind);
  actor.add(ink);
  const color = kind === "light" ? 0xaff7ff : kind === "throne" ? 0xffcf66 : 0xc7efad;
  const [x, y] = kind === "light" ? [0, -45] : kind === "throne" ? [0, -41] : [0, -59];
  const respond = (f: number) => {
    if (!ink.active) return;
    ink.clear().setAlpha(reducedFlashes(scene) ? 0.58 : 1);
    wash(ink, x, y, 185, 144, color, 0.12 + f * 0.29);
    wash(ink, x, y, 68, 70, color, 0.18 + f * 0.53);
    if (kind === "flank") wash(ink, 0, 0, 190, 25, color, 0.53 * f);
    for (const side of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const glow = part(f * 6 - i);
        if (!glow) continue;
        const dx = side * (20 + 6 * i),
          dy = y - 8 - i * 5;
        if (kind === "light") ink.lineStyle(1.5, color, 0.8 * glow).strokeCircle(dx, dy, 2 + (i % 3));
        else ink.fillStyle(color, glow).fillEllipse(dx, dy, 3, 5);
      }
  };
  respond(0);
  return (n: number, length: number) => respond(n / length);
}

export function castFacet(scene: Phaser.Scene, g: Ink, f: number, color: number) {
  if (!g.active) return;
  const still = reducedMotion(scene);
  g.setScale(still ? 1 : 1 - 0.34 * f).setAlpha(0.87 - 0.42 * f);
  if (!f) return;
  // The open arc closes exactly where the last letter lands.
  const radius = 104;
  for (let i = 0; i < 40 * f; i++) {
    const a = (i * Math.PI) / 20,
      b = Math.min((i + 1) / 40, f) * Math.PI * 2;
    g.lineStyle(4, color, reducedFlashes(scene) ? 0.54 : 0.94).lineBetween(
      Math.sin(a) * radius,
      -Math.cos(a) * radius,
      Math.sin(b) * radius,
      -Math.cos(b) * radius,
    );
  }
}

/** A pair of turns across the cloak, below the name. The rope hangs
 * loosely at the clasp until Wren finishes the five letters of bound. */
export function windCord(scene: Phaser.Scene, lord: Phaser.GameObjects.Container) {
  const rope = scene.add.graphics().setName("tether-binding");
  lord.add(rope);
  const respond = (n: number, length: number) => {
    if (!rope.active) return;
    const f = n / length,
      slack = reducedMotion(scene) ? 0 : 1 - f;
    rope.clear().setAlpha(reducedFlashes(scene) ? 0.72 : 1);
    for (const side of [-1, 1]) {
      const path: Point[] = [];
      for (let i = 0; i <= 18; i++) {
        const x = i / 9 - 1;
        const y = -210 + (1 - x * x) * (10 + slack * 32) + side * 17 * x;
        path.push([-42 + (68 + slack * 9) * x, y]);
      }
      trace(rope, path, 1, 0x231509, 6);
      trace(rope, path, 1, 0xab7b43, 3);
      for (const [x, y] of path) rope.lineStyle(1, 0xffd18c, 0.68).lineBetween(x - 1, y + 1, x + 1, y - 1);
      trace(rope, side < 0 ? path : path.reverse(), f, 0xffdf92, 2);
    }
    const clasp = -200 + slack * 32;
    wash(rope, -42, clasp, 68, 77, 0xffba54, 0.2 + f * 0.49);
    rope.lineStyle(4, 0x47270c, 1).strokeCircle(-42, clasp, 7);
    rope.lineStyle(2, 0xffcb6f, 1).strokeCircle(-42, clasp, 7);
  };
  respond(0, 1);
  return { respond, release: () => rope.destroy() };
}
