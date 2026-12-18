import type Phaser from "phaser";

// The mark on a keystone is also the imprint left in the book.
export const REALM_GLYPHS = {
  "winter-mountain": "mountain",
  "sunken-bell": "bell",
  "clockwork-forge": "cog",
  "sky-island": "lantern",
  "haunted-wood": "branch",
} as const;
export type RealmGlyph = typeof REALM_GLYPHS[keyof typeof REALM_GLYPHS];

export function drawRealmGlyph(
  g: Phaser.GameObjects.Graphics,
  glyph: RealmGlyph,
  x: number,
  y: number,
  color: number,
  alpha: number,
): void {
  g.lineStyle(1.8, color, alpha);
  const path = (points: readonly (readonly [number, number])[]) => {
    g.beginPath();
    points.forEach(([dx, dy], i) => i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy));
    g.strokePath();
  };
  switch (glyph) {
    case "mountain":
      path([[-10, 8], [-1, -9], [9, 8], [-10, 8]]);
      path([[-5, -1], [-1, 1], [3, -1]]);
      break;
    case "bell":
      path([[-9, 6], [-6, 2], [-6, -3], [-3, -7], [3, -7], [6, -3], [6, 2], [9, 6], [-9, 6]]);
      g.lineBetween(x, y - 10, x, y - 7);
      g.lineBetween(x - 2, y + 9, x + 2, y + 9);
      break;
    case "cog":
      g.strokeCircle(x, y, 6);
      g.strokeCircle(x, y, 2);
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        g.lineBetween(x + Math.cos(angle) * 7, y + Math.sin(angle) * 7,
          x + Math.cos(angle) * 10, y + Math.sin(angle) * 10);
      }
      break;
    case "lantern":
      // Peaked roof and tapered cage distinguish this from a padlock.
      path([[-9, -4], [0, -10], [9, -4], [-9, -4]]);
      path([[-7, -3], [-5, 8], [5, 8], [7, -3]]);
      path([[0, -1], [2, 3], [0, 6], [-2, 3], [0, -1]]);
      break;
    case "branch":
      path([[0, 9], [0, -9]]);
      path([[0, -3], [-8, -8], [-7, -2], [0, 2]]);
      path([[0, 2], [8, -4], [7, 2], [0, 6]]);
      break;
  }
}
