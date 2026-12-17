import type Phaser from "phaser";
import { part, wash } from "./paintingLight";
import { PRESENTATION_CHANGED, reducedFlashes } from "./presentation";

type Point = readonly [number, number];
type Ink = Phaser.GameObjects.Graphics;

// Window centres in great-battle-clean, at the game's 1920 x 1080 display
// size. Each realm protects a different tower or stretch of the outer wall.
const wards: Record<string, Point[]> = {
  "winter-mountain": [
    [1049, 467],
    [1060, 467],
    [1076, 466],
  ],
  "sunken-bell": [
    [1198, 462],
    [1206, 463],
    [1216, 460],
    [1218, 447],
    [1236, 448],
  ],
  "clockwork-forge": [
    [1296, 440],
    [1310, 438],
    [1371, 434],
    [1388, 434],
  ],
  "sky-island": [
    [1455, 433],
    [1460, 429],
    [1478, 429],
    [1491, 427],
  ],
  "haunted-wood": [
    [1563, 440],
    [1584, 456],
    [1583, 437],
  ],
};
const hillside: Point[] = [
  [1647, 423],
  [1667, 423],
  [1740, 430],
  [1761, 429],
  [1784, 403],
  [1800, 402],
];
const keep: Point[] = [
  [1380, 368],
  [1388, 369],
  [1428, 380],
  [1440, 372],
  [1444, 327],
  [1473, 368],
  [1486, 368],
  [1529, 363],
  [1546, 365],
  [1522, 304],
  [1518, 274],
  [1550, 276],
  [1530, 272],
];

function windows(g: Ink, points: Point[], f: number) {
  for (const [index, [x, y]] of points.entries()) {
    const k = part(f * points.length - index);
    if (k <= 0) break;
    wash(g, x, y, 54, 68, 0xff852f, 0.32 * k);
    wash(g, x, y, 19, 26, 0xffbf49, 0.75 * k);
    g.fillStyle(0xffdb8c, 0.92 * k).fillRoundedRect(x - 1.7, y - 3, 3.4, 7, 1.4);
    g.lineStyle(1, 0xffb258, 0.77 * k).lineBetween(x - 2, y + 4, x + 3, y + 4);
  }
}

/** Progress belongs to each defending word. A mistake in one lane never
 * puts out a window the player has already earned in another lane. */
export class HoldfastLights {
  private readonly town: Ink;
  private readonly gates: Ink;
  private readonly tower: Ink;
  private readonly houses = new Map<string, number[]>();
  private readonly passage: Ink;
  private readonly counters = new Map<string | symbol, number>();

  constructor(scene: Phaser.Scene) {
    const layer = (name: string) =>
      scene.add
        .graphics()
        .setName("holdfast-" + name)
        .setDepth(-92)
        .clear();
    this.town = layer("wall");
    this.gates = layer("gates");
    this.tower = layer("keep");
    this.passage = layer("passage");
    const adjust = () => {
      const a = reducedFlashes(scene) ? 0.62 : 1;
      for (const g of [this.town, this.gates, this.tower, this.passage]) g.setAlpha(a);
    };
    adjust();
    scene.events.on(PRESENTATION_CHANGED, adjust);
    scene.events.once("shutdown", () => scene.events.off(PRESENTATION_CHANGED, adjust));
  }

  wall(realm: string, lane: number, f: number) {
    if (!this.town.active || !wards[realm]) return;
    const row = this.houses.get(realm) ?? [0, 0, 0];
    row[lane] = part(f);
    this.houses.set(realm, row);
    this.town.clear();
    for (const [id, lights] of this.houses) {
      windows(this.town, wards[id], lights.reduce((a, b) => a + b, 0) / lights.length);
    }
  }

  // Keep the visible response to each independent challenge. The first
  // answers light the far street. Further words bring the torchlight down
  // to the ground in front of the gate.
  answer(key: string | symbol, f: number) {
    if (!this.gates.active) return;
    if (f > 0) this.counters.set(key, part(f));
    else this.counters.delete(key);
    let total = 0;
    for (const n of this.counters.values()) total += n;
    const g = this.gates.clear();
    if (!total) return;
    windows(g, hillside, part(total / 6));
    const strength = part(total / 13);
    for (const [x, y] of [
      [1306, 537],
      [1450, 534],
    ]) {
      wash(g, x, y, 184, 231, 0xff9532, 0.42 * strength);
      wash(g, x, y, 48, 77, 0xffac36, 0.73 * strength);
      g.fillStyle(0xffebad, strength).fillEllipse(x, y - 1, 6, 14);
      wash(g, x, y + 32, 114, 34, 0xffbc64, 0.38 * strength);
    }
  }

  /** The seam between the doors widens below the hanging banner. The
   * earned pool of light stays on the road after the key is put away. */
  openGate(f: number) {
    if (!this.passage.active) return;
    const g = this.passage.clear();
    if (!f) return;
    const half = 1 + 12 * f;
    g.fillStyle(0xffc56c, 0.64 * f).fillRoundedRect(1383 - half, 554, 2 * half, 23, 1);
    wash(g, 1383, 567, 86, 113, 0xffa038, 0.85 * f);
    wash(g, 1381, 578, 53, 15, 0xffdd9b, f);
    for (const [i, [x, y]] of [
      [1371, 581],
      [1353, 591],
      [1336, 600],
      [1312, 610],
    ].entries()) {
      wash(g, x, y, 53 + i * 18, 15 + 4 * i, 0xffb556, part(f * 4 - i) * 0.53);
    }
  }

  phrase(f: number) {
    if (!this.tower.active) return;
    const g = this.tower.clear();
    if (!f) return;
    // Every character, including punctuation, brings light closer to the
    // highest window. Even the quiet, solitary ending wakes the whole city.
    for (const [id, points] of Object.entries(wards)) {
      const row = this.houses.get(id);
      if (!row || !row.every((n) => n === 1)) windows(g, points, part(f * 2));
    }
    if (this.counters.size < 6) windows(g, hillside, part(f * 1.5));
    windows(g, keep, part(f));
    wash(g, 1452, 335, 890, 465, 0xffac68, 0.125 * f);
    wash(g, 1531, 274, 212, 230, 0xffac4c, 0.36 * part((f - 0.72) / 0.28));
    wash(g, 1380, 544, 77, 114, 0xffa33d, 0.82 * f);
    wash(g, 1378, 566, 127, 33, 0xffc768, 0.62 * f);
    for (const [i, [x, y, w]] of [
      [1370, 575, 116],
      [1341, 594, 154],
      [1294, 618, 171],
      [1244, 645, 200],
      [1176, 681, 231],
      [1084, 716, 252],
      [970, 774, 320],
      [835, 813, 370],
    ].entries()) {
      const light = part(f * 8 - (7 - i));
      wash(g, x, y, w, w * 0.26, 0xffb95b, light * 0.17);
    }
  }
}
