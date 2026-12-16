import type Phaser from "phaser";
import { part, trace, wash } from "./paintingLight";
import { reducedFlashes, reducedMotion } from "./presentation";

type Ink = Phaser.GameObjects.Graphics;
type Point = [number, number];

// Two illuminated feathers unfurl from the rolled edges. Their barbs stay on
// the margins, so the ink and the missing letters always have clear paper.
export function illuminateMargin(g: Ink, width: number, y: number, fraction: number) {
  const f = part(fraction);
  g.clear();
  if (!f) return;
  const span = width / 2 - 28;
  for (const sign of [-1, 1]) {
    const at = (t: number): Point => [sign * (span * (1 - t) + 12), y + 2 * Math.sin(t * 4 * Math.PI)];
    const pts = Array.from({ length: 25 }, (_, i) => at(i / 24));
    trace(g, pts, f, 0xa55b20, 2, 0.83);
    const barbs = Math.max(3, Math.round(span / 28));
    for (let i = 0; i < barbs; i++) {
      const t = i / barbs;
      const size = part((f - t) * barbs);
      if (!size) break;
      const [x, b] = at(t);
      for (const d of [-1, 1]) {
        g.fillStyle(d < 0 ? 0x985118 : 0xc1883a, 0.78);
        g.fillTriangle(x, b, x - sign * size * 10, b, x - sign * size * 17, b + d * size * 6);
      }
    }
    const [x, b] = at(f);
    g.fillStyle(0xf5b53e).fillCircle(x, b, 4);
    g.fillStyle(0xfff0b2).fillCircle(x, b, 2);
  }
}

// Both halves share a jagged edge in local coordinates. The original scroll
// opens under the pen. The last line of the island closes the same seal.
export function waxStamp(g: Ink, gap: number, quiet: boolean) {
  const f = part(gap);
  const crack: Point[] = [
    [0, -24],
    [-5, -10],
    [3, -4],
    [-3, 7],
    [2, 12],
    [0, 24],
  ];
  g.clear();
  wash(g, 0, 2, 94, 60, 0x401917, 0.48);
  wash(g, 0, 0, 30 + 58 * f, 72, 0xffd56a, f * 0.88);
  for (const d of [-1, 1]) {
    const x = d * (quiet ? f * 4 : 15 * f);
    const y = quiet ? 0 : f * (d === 1 ? 7 : 3);
    const arc = (r: number): Point[] =>
      Array.from({ length: 25 }, (_, i) => {
        const angle = (Math.PI * i) / 24;
        return [x + d * r * Math.sin(angle), y - r * Math.cos(angle)];
      });
    g.fillStyle(0x67221a).fillTriangle(x, y + 8, x + d * 15, y + 5, x + d * 24, y + 39);
    g.fillStyle(0xb3492a).fillTriangle(x, y + 8, x + d * 9, y + 42, x + d * 19, y + 30);
    const edge = crack.map(([px, py]): Point => [x + px, y + py]);
    const half = [...arc(24), ...edge.slice().reverse()];
    g.fillStyle(0x651b17)
      .beginPath()
      .moveTo(half[0][0], half[0][1] + 3);
    for (const [px, py] of half) g.lineTo(px, py + 3);
    g.closePath().fillPath();
    g.fillStyle(d < 0 ? 0xb7462b : 0x9f3223)
      .beginPath()
      .moveTo(...half[0]);
    for (const p of half) g.lineTo(...p);
    g.closePath().fillPath();
    trace(g, arc(19).slice(2, -2), 1, 0xe79058, 2, 0.82);
    // Embossed open book.
    trace(
      g,
      [
        [x, y - 5],
        [x + d * 7, y - 9],
        [x + d * 12, y - 8],
        [x + d * 12, y + 5],
        [x + d * 8, y + 5],
        [x, y + 9],
      ],
      1,
      0xffcd76,
      2,
      0.88,
    );
    if (f > 0) trace(g, edge, Math.min(1, f * 1.6), 0xffdf8a, 3, 0.92);
  }
}

export function hangScroll(scene: Phaser.Scene, c: Phaser.GameObjects.Container, signing: boolean) {
  const paper = scene.add.graphics(),
    margin = scene.add.graphics(),
    wax = scene.add.graphics().setName("sky-wax");
  c.add([paper, margin, wax]);
  const w = signing ? 1144 : 700,
    h = signing ? 84 : 112,
    top = -h / 2;
  // Tie the vellum to the rail in the painting. The last sheet hangs
  // slightly left so its end doesn't smother the beacon.
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 28);
    const [u, v] = signing ? (side < 0 ? [528, 334] : [1367, 356]) : side < 0 ? [606, 386] : [1298, 368];
    paper.lineStyle(4, 0x482a17, 0.92).lineBetween(u - c.x, v - c.y, x, top + 9);
    paper.lineStyle(1, 0xdac280, 0.84).lineBetween(u - c.x + 1, v - c.y, x + 1, top + 9);
  }
  paper.fillStyle(0x230f08, 0.28).fillRoundedRect(-w / 2 + 5, top + 9, w, h, 6);
  paper.fillStyle(0xb9813a).fillRoundedRect(-w / 2, top, w, h, 3);
  paper.fillStyle(0xf5e7c6).fillRect(-w / 2 + 2, top + 2, w - 4, h - 4);
  for (const side of [-1, 1]) {
    const x = (side * w) / 2;
    paper.lineStyle(1.5, 0x97622f, 0.5).lineBetween(-w / 2 + 14, side * (h / 2 - 9), w / 2 - 14, side * (h / 2 - 9));
    for (let i = 1; i <= 12; i++) paper.fillStyle(0x965311, 0.055).fillRect(x - side * 3 * i - 2, top + 2, 4, h - 4);
    paper.fillStyle(0x663e21).fillRoundedRect(x - 7, top - 10, 14, h + 20, 7);
    paper.fillStyle(0xc99755).fillRoundedRect(x - 9, top - 4, 18, h + 8, 6);
    paper.fillStyle(0xffe1a0, 0.8).fillRoundedRect(x - 6, top - 2, 6, h + 4, 3);
    for (const d of [-1, 1]) paper.fillStyle(0xba853e).fillCircle(x, d * (h / 2 + 9), 6);
    paper.fillStyle(0x683c21).fillCircle(x - side * 28, top + 9, 5);
    paper.fillStyle(0xe7c17c).fillCircle(x - side * 28 - 1, top + 8, 2);
  }
  wax.setPosition(0, h / 2 - 4);
  const write = (f: number) => {
    illuminateMargin(margin, w, h / 2 - 12, f);
    waxStamp(wax, signing ? 1 - f : f, reducedMotion(scene));
    margin.setAlpha(reducedFlashes(scene) ? 0.74 : 1);
  };
  write(0);
  return write;
}
