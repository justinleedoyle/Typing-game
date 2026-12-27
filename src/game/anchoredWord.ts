// Shared helper for creating a floating TextWordTarget anchored above a sprite
// or container and keeping its word-body anchor handle cleaned up automatically.

import Phaser from "phaser";
import { attachWordBodyAnchor, type WordBodyAnchorHandle } from "./livingScene";
import { TextWordTarget, type TextWordTargetOptions } from "./wordTarget";

export interface AnchoredWordOptions extends Omit<TextWordTargetOptions, "x" | "y"> {
  body: (Phaser.GameObjects.GameObject & { x: number; y: number }) | null | undefined;
  offsetX?: number;
  offsetY?: number;
  fallbackX: number;
  fallbackY: number;
  anchorColor?: number;
}

export function createAnchoredWord(
  opts: AnchoredWordOptions,
): { target: TextWordTarget; releaseAnchor: () => void } {
  const x = opts.body?.scene ? opts.body.x + (opts.offsetX ?? 0) : opts.fallbackX;
  const y = opts.body?.scene ? opts.body.y + (opts.offsetY ?? -110) : opts.fallbackY;
  const target = new TextWordTarget({
    ...opts,
    x,
    y,
  });
  let handle: WordBodyAnchorHandle | null = null;
  if (opts.body?.scene) {
    handle = attachWordBodyAnchor(
      opts.scene,
      opts.body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: opts.anchorColor,
        sourceOffsetX: opts.offsetX ?? 0,
        sourceOffsetY: opts.offsetY ?? -64,
      },
    );
  }
  const releaseAnchor = (): void => {
    handle?.destroy();
    handle = null;
  };
  return { target, releaseAnchor };
}
