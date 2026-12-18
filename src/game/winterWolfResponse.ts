import type Phaser from "phaser";
import { reducedFlashes } from "./presentation";

// Paths on the original, right-facing paintings, measured at 585px wide.
// Follow the silvery streaks on the ruff and the links on the Old One's back.
const RUFF = [[413, 25], [388, 13], [367, 18], [373, 28], [342, 19], [317, 33],
  [293, 31], [273, 36], [246, 32], [213, 36], [190, 47], [164, 54], [144, 68]];
const MAIL = [[345, 42], [337, 57], [331, 75], [326, 88], [307, 92], [283, 109],
  [265, 118], [242, 120], [217, 127], [194, 131], [179, 120], [153, 106], [136, 96]];

/** Each wolf carries its own answer, even when several reach the same
 * spot. The marks are children of the painting's feet-origin container,
 * so interrupted and deflected wolves take their frost with them. */
export function winterWolfResponse(
  body: Phaser.GameObjects.Container, facingLeft: boolean, leader: boolean,
): (cursor: number, length: number) => void {
  const scene = body.scene;
  const marks = scene.add.graphics();
  const path = leader ? MAIL : RUFF;
  const height = leader ? 330 : 245;
  const scale = height / (leader ? 316 : 245);
  const direction = facingLeft ? -1 : 1;
  marks.setPosition(-direction * 292.5 * scale, -height).setScale(direction * scale, scale);
  body.add(marks);
  return (cursor, length) => {
    if (!marks.active) return;
    marks.clear();
    if (!cursor) return;
    const strength = reducedFlashes(scene) ? 0.54 : 1;
    const amount = cursor / length;
    const edge = amount * (path.length - 1);
    for (let i = 0; i < edge; i++) {
      const [x, y] = path[i];
      const [nx, ny] = path[i + 1];
      const t = Math.min(1, edge - i);
      const endX = x + t * (nx - x), endY = y + t * (ny - y);
      marks.lineStyle(12, 0x7fbbfa, 0.19 * strength).lineBetween(x, y, endX, endY);
      marks.lineStyle(2.4, 0xdff6ff, 0.92 * strength).lineBetween(x, y, endX, endY);
      if (leader) {
        // Catch each metal edge and the icicles that already hang from it.
        marks.lineStyle(2, 0xffd58c, 0.82 * t * strength).lineBetween(nx, ny, nx + 6, ny - 26);
        marks.fillStyle(0xffe6ba, 0.9 * t * strength).fillCircle(nx, ny - 4, 2.6);
      } else {
        marks.fillStyle(0xc7eaff, 0.61 * t * strength).fillTriangle(x, y, x - 8, y + 1, x - 18, y + 10);
      }
    }
    // Disturb the snow under the leading paw, in the direction of travel.
    const foot = leader ? 455 : 476;
    const floor = leader ? 301 : 233;
    for (let i = 0; i < Math.ceil(18 * amount); i++) {
      const h = 3 + 21 * Math.abs(Math.sin(i * 3.81));
      marks.fillStyle(0xe1f0ff, strength * (0.72 - i * 0.025))
        .fillEllipse(foot - 5 * i, floor - h * amount, 7 - i % 5, 3);
    }
  };
}
