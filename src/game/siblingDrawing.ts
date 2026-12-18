import type Phaser from "phaser";

/** The folded house Saga holds in the painted portrait. This same sketch
 * crosses to Wren's hands and opens beside the Almanac on the desk. */
export function makeSiblingDrawing(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  const page = scene.add.graphics();
  page.fillStyle(0x402413, 0.32).fillRoundedRect(-21, -22, 44, 36, 2);
  page.fillStyle(0xdab17b, 1).fillRoundedRect(-22, -24, 44, 36, 2);
  page.fillStyle(0xffe9b9, 0.5).fillRoundedRect(-21, -23, 20, 34, 2);
  page.lineStyle(1.25, 0x865127, 0.76).strokeRoundedRect(-22, -24, 44, 36, 2);
  page.lineStyle(1, 0x9b6c3d, 0.52).lineBetween(0, -24, -1, 12);
  page.lineStyle(1.5, 0x874628, 0.94);
  page.lineBetween(-12, -6, 0, -17).lineBetween(0, -17, 12, -6);
  page.lineBetween(-9, -8, -9, 4).lineBetween(9, -8, 9, 4);
  page.fillStyle(0xffdf78, 1).fillRoundedRect(-4, -6, 8, 7, 0.6);
  page.lineStyle(1, 0x754728, 0.95).strokeRoundedRect(-4, -6, 8, 7, 0.6);
  page.lineBetween(0, -6, 0, 1).lineBetween(-4, -3, 4, -3);
  page.lineStyle(1.4, 0x66713b, 0.88).lineBetween(-19, 5, 18, 3);
  for (const x of [-16, -13, 13, 16]) page.lineBetween(x, 4, x - 2, x % 2 ? 2 : 0);
  return page;
}
