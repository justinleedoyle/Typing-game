import type Phaser from "phaser";
import { part, wash } from "./paintingLight";

type Point = { x: number; y: number };
export type ThreadBeat = "invite" | "thank" | "reach" | "pull" | "break";
export type ThreadStroke = (beat: ThreadBeat, fraction: number) => void;

// Pull the bow of the cord windward, clear of Wren's hood and both words.
// When released, each half hangs from its own fixed end. The shorter end
// beside the painted hand travels less far than the end on the beacon.
export function threadShape(a: Point, b: Point, beat: ThreadBeat, fraction: number, quiet = false) {
  const f = part(fraction);
  const pull = quiet ? 0 : beat === "reach" ? 0.22 * f : beat === "pull" ? 0.22 + 0.78 * f : beat === "break" ? 1 : 0;
  const released = beat === "break" ? f : 0;
  const down = quiet ? 0 : released * released;
  const pts = Array.from({ length: 49 }, (_, i) => {
    const t = i / 48,
      u = 1 - t;
    return {
      x: a.x * u ** 3 + 3 * (a.x + 20 + 58 * pull) * u * u * t + 3 * (b.x - 90 - 17 * pull) * u * t * t + b.x * t ** 3,
      y: a.y * u ** 3 + 3 * (350 - 48 * pull) * u * u * t + 3 * (450 + 64 * pull) * u * t * t + b.y * t ** 3,
    };
  });
  if (!released) return [pts];
  const hanging = (p: Point, anchor: Point, t: number, d: number) => {
    const x = anchor.x + d * (17 + 25 * Math.sin(t * Math.PI)) * t;
    const y = anchor.y + t * (d > 0 ? 87 : 129);
    // The loose tip retracts sideways before falling past the hood.
    return { x: p.x + (x - p.x) * part(released * 1.64), y: p.y + (y - p.y) * down };
  };
  // A discrete gap remains readable even with travel turned off.
  const gap = quiet ? Math.max(1, Math.ceil(7 * released)) : 0;
  return [
    pts.slice(0, 25 - gap).map((p, i) => hanging(p, a, i / 24, 1)),
    pts.slice(24 + gap).map((p, i, arr) => hanging(p, b, (arr.length - i - 1) / 24, -1)),
  ];
}

export function paintThread(
  g: Phaser.GameObjects.Graphics,
  a: Point,
  b: Point,
  beat: ThreadBeat,
  f: number,
  quiet: boolean,
) {
  const threads = threadShape(a, b, beat, f, quiet);
  const warm = beat === "invite" || beat === "thank";
  const color = warm ? 0xffeea6 : 0xb4ecff;
  const progress = beat === "invite" || beat === "reach" ? 0.28 * f : beat === "break" ? 1 : 0.28 + 0.72 * f;
  g.clear();
  for (const pts of threads) {
    g.lineStyle(6, 0x41211b, 0.68).strokePoints(pts, false);
    g.lineStyle(2.5, 0xffe4a8, 0.95).strokePoints(pts, false);
    if (!progress) continue;
    const path = warm ? pts : pts.slice().reverse();
    const last = progress * (path.length - 1),
      left = Math.floor(last);
    const p = path[left],
      q = path[Math.min(path.length - 1, left + 1)];
    const tip = { x: p.x + (q.x - p.x) * (last - left), y: p.y + (q.y - p.y) * (last - left) };
    const lit = path.slice(0, left + 1).concat(tip);
    g.lineStyle(10, color, 0.24).strokePoints(lit, false);
    g.lineStyle(3.5, color, 0.98).strokePoints(lit, false);
    const end = threads.length === 1 ? tip : pts === threads[0] ? pts[pts.length - 1] : pts[0];
    wash(g, end.x, end.y, 68, 58, color, 0.92);
    g.fillStyle(color, 1).fillEllipse(end.x, end.y, 12, 11);
  }
}
