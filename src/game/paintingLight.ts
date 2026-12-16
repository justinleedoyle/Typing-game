import type Phaser from "phaser";

import { reducedFlashes } from "./presentation";

type Sprite = Phaser.GameObjects.Image;
type Ink = Phaser.GameObjects.Graphics;
type Point = readonly [number, number];

export const part = (n: number) => Math.max(0, Math.min(1, n));

/** Feather the light within the painting, without a hard-edged disc. */
export function wash(g: Ink, x: number, y: number, w: number, h: number, color: number, strength: number): void {
  if (strength <= 0 || w <= 0 || h <= 0) return;
  const layers = Math.max(w, h) > 85 ? 15 : 9;
  // A smooth falloff keeps the painted stone visible under a pool of light.
  for (let layer = layers; layer > 0; layer--) {
    const k = (layer - 0.5) / layers;
    const weight = (1 - k) * (1 - k) * (1 + 2 * k);
    g.fillStyle(color, (2 * strength * weight) / layers).fillEllipse(x, y, w * k, h * k, 20);
  }
}

/** Follow a ridge in the painting. The tip stops exactly at the typed
 * fraction, so backing up a letter also retracts the light. */
export function trace(
  g: Ink,
  pts: readonly Point[],
  progress: number,
  color: number,
  width = 2,
  alpha = 0.8,
): void {
  if (progress <= 0) return;
  const length = part(progress) * (pts.length - 1);
  for (let i = 0; i < length; i++) {
    const [x, y] = pts[i];
    const [u, v] = pts[i + 1];
    const f = part(length - i);
    const tx = x + (u - x) * f,
      ty = y + (v - y) * f;
    g.lineStyle(width * 3, color, alpha * 0.14).lineBetween(x, y, tx, ty);
    g.lineStyle(width, color, alpha).lineBetween(x, y, tx, ty);
    if (progress < 1 && i + 1 >= length) g.fillStyle(color, alpha).fillCircle(tx, ty, width * 0.95);
  }
}

/** Keep the drawing in texture pixels even when a painted character turns,
 * breathes, settles onto the floor or leaves. One layer per living actor. */
export function onPainting(scene: Phaser.Scene, actor: Sprite, name: string): Ink {
  const ink = scene.add.graphics().setName(name);
  const follow = () => {
    const sx = actor.scaleX * (actor.flipX ? -1 : 1);
    const sy = actor.scaleY;
    const x = -actor.displayOriginX * sx,
      y = -actor.displayOriginY * sy;
    const c = Math.cos(actor.rotation),
      s = Math.sin(actor.rotation);
    ink
      .setPosition(actor.x + c * x - s * y, actor.y + s * x + c * y)
      .setScale(sx, sy)
      .setRotation(actor.rotation)
      .setAlpha(actor.alpha * (reducedFlashes(scene) ? 0.56 : 1))
      .setVisible(actor.visible);
    if (ink.depth !== actor.depth + 0.01) ink.setDepth(actor.depth + 0.01);
  };
  follow();
  scene.events.on("postupdate", follow);
  actor.once("destroy", () => {
    scene.events.off("postupdate", follow);
    ink.destroy();
  });
  return ink;
}
