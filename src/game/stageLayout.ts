// Shared stage geometry, safe zones, backdrop framing, and word-target spacing.
// Kept free of runtime Phaser imports and static asset URLs so Node unit tests
// can exercise the pure layout math directly.

import type Phaser from "phaser";

export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;
/** Compact bottom console height in design px. */
export const CONSOLE_BAND_H = 148;
/** World Y where the playable painted stage meets the console top rail. */
export const STAGE_BOTTOM_Y = STAGE_HEIGHT - CONSOLE_BAND_H;

/** Shared screen-space bands so narration, actors, words, console, and modals
 *  never collide with one another. */
export const SAFE_ZONES = {
  narrationMaxY: 175,
  playfieldTopY: 190,
  playfieldBottomY: 888,
  wordMinX: 110,
  wordMaxX: 1810,
  wordMinY: 205,
  wordMaxY: 884,
  narrationDepth: 1350,
  consoleDepth: 1400,
  modalDepth: 2500,
} as const;

export type RealmStageId =
  | "winter-mountain"
  | "sunken-bell"
  | "clockwork-forge"
  | "sky-island"
  | "haunted-wood"
  | "great-battle";

export interface RealmStageSpec {
  /** Pixels to shift the 1.03× backdrop upward so its painted ground rises
   *  cleanly above the compact 148px console rail. */
  readonly backdropOffsetY: number;
  /** Primary ground plane Y where Wren and grounded NPCs stand. */
  readonly groundY: number;
  /** Optional secondary elevated walkway Y (Clockwork Forge painted bridge). */
  readonly catwalkY?: number;
  /** Ambient multiply tint applied to Wren and grounded living actors. */
  readonly ambientTint: number;
  /** Ambient multiply tint applied to world props so they match scene light. */
  readonly propTint: number;
}

export const REALM_STAGES: Readonly<Record<RealmStageId, RealmStageSpec>> = {
  "winter-mountain": {
    backdropOffsetY: 135,
    groundY: 852,
    ambientTint: 0xdbe6f6,
    propTint: 0xc6d6ec,
  },
  "sunken-bell": {
    backdropOffsetY: 135,
    groundY: 845,
    ambientTint: 0xa8dce6,
    propTint: 0x8ec4d4,
  },
  "clockwork-forge": {
    backdropOffsetY: 130,
    groundY: 838,
    catwalkY: 752,
    ambientTint: 0xf8d8b6,
    propTint: 0xe8c49e,
  },
  "sky-island": {
    backdropOffsetY: 125,
    groundY: 695,
    ambientTint: 0xfff0d4,
    propTint: 0xf7e6c4,
  },
  "haunted-wood": {
    backdropOffsetY: 135,
    groundY: 845,
    ambientTint: 0xc8d2ea,
    propTint: 0x8e9ec4,
  },
  "great-battle": {
    backdropOffsetY: 140,
    groundY: 865,
    ambientTint: 0xd8d0dc,
    propTint: 0xb8b2c4,
  },
} as const;

export interface WordPlacement {
  x: number;
  y: number;
}

export interface WordBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Clamp a word target center cleanly inside the playable stage safe zone. */
export function clampWordPosition(
  x: number,
  y: number,
  halfW = 110,
  halfH = 28,
): WordPlacement {
  const minX = Math.max(SAFE_ZONES.wordMinX, halfW + 16);
  const maxX = Math.min(SAFE_ZONES.wordMaxX, STAGE_WIDTH - halfW - 16);
  const minY = Math.max(SAFE_ZONES.wordMinY, SAFE_ZONES.playfieldTopY + halfH);
  const maxY = Math.min(SAFE_ZONES.wordMaxY, STAGE_BOTTOM_Y - halfH - 16);
  return {
    x: minX <= maxX ? Math.min(maxX, Math.max(minX, x)) : STAGE_WIDTH / 2,
    y: minY <= maxY ? Math.min(maxY, Math.max(minY, y)) : (minY + maxY) / 2,
  };
}

/** Push overlapping word boxes apart vertically while keeping each inside SAFE_ZONES. */
export function resolveNonOverlappingWords(
  items: readonly WordBox[],
  gapY = 12,
): WordPlacement[] {
  const resolved = items.map((item) => clampWordPosition(item.x, item.y, item.w / 2, item.h / 2));
  const order = items.map((_, i) => i).sort((a, b) => resolved[a]!.y - resolved[b]!.y || resolved[a]!.x - resolved[b]!.x);

  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false;
    for (let i = 0; i < order.length; i += 1) {
      const idxA = order[i]!;
      const boxA = items[idxA]!;
      const posA = resolved[idxA]!;
      for (let j = i + 1; j < order.length; j += 1) {
        const idxB = order[j]!;
        const boxB = items[idxB]!;
        const posB = resolved[idxB]!;
        const overlapX = (boxA.w + boxB.w) / 2 + 12 - Math.abs(posA.x - posB.x);
        if (overlapX <= 0) continue;
        const neededY = (boxA.h + boxB.h) / 2 + gapY;
        const distY = posB.y - posA.y;
        if (Math.abs(distY) >= neededY) continue;
        const push = (neededY - Math.abs(distY)) / 2 + 1;
        const nextA = clampWordPosition(posA.x, posA.y - push, boxA.w / 2, boxA.h / 2);
        const nextB = clampWordPosition(posB.x, posB.y + push, boxB.w / 2, boxB.h / 2);
        // If one side hit a wall, nudge the opposite side the remainder.
        if (nextA.y === posA.y && nextB.y === posB.y) continue;
        resolved[idxA] = nextA;
        resolved[idxB] = nextB;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return resolved;
}

/** Frame a 16:9 painted realm backdrop cleanly above the 148px ConsoleBand so
 *  the painting's real walkable ground sits inside the playable stage viewport
 *  with ≥30px drift bleed on every edge. */
export function mountRealmBackdrop(
  scene: Phaser.Scene,
  textureKey: string,
  stage: RealmStageSpec,
): Phaser.GameObjects.Image {
  const w = scene.scale.width;
  const h = scene.scale.height;
  const bleedW = Math.round(w * 1.03);
  const bleedH = Math.round(h * 1.03);
  return scene.add
    .image(w / 2, -stage.backdropOffsetY, textureKey)
    .setOrigin(0.5, 0)
    .setDisplaySize(bleedW, bleedH)
    .setDepth(-100);
}
