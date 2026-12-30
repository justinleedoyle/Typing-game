import Phaser from "phaser";
import { getActiveAccessibility } from "./accessibility";
import { loadSpritesheetOnce } from "./assets";
import bellGhostSheet from "../../art/bell/ghost-sheet.webp";
import forgeGolemSheet from "../../art/forge/golem-sheet.webp";
import skyLanternSheet from "../../art/sky/lantern-spirit-sheet.webp";
import woodGhostSheet from "../../art/wood/ghost-sheet.webp";

export type AnimatedEnemyKind =
  | "bell-ghost"
  | "forge-golem"
  | "sky-lantern"
  | "wood-ghost";

interface EnemySheetSpec {
  readonly key: string;
  readonly animKey: string;
  readonly src: string;
  readonly frameWidth: number;
  readonly frameHeight: number;
  readonly frameRate: number;
}

const ENEMY_SHEETS: Record<AnimatedEnemyKind, EnemySheetSpec> = {
  "bell-ghost": {
    key: "bell-ghost-sheet",
    animKey: "bell-ghost-drift-anim",
    src: bellGhostSheet,
    frameWidth: 172,
    frameHeight: 340,
    frameRate: 6,
  },
  "forge-golem": {
    key: "forge-golem-sheet",
    animKey: "forge-golem-walk-anim",
    src: forgeGolemSheet,
    frameWidth: 260,
    frameHeight: 340,
    frameRate: 7,
  },
  "sky-lantern": {
    key: "sky-lantern-sheet",
    animKey: "sky-lantern-sway-anim",
    src: skyLanternSheet,
    frameWidth: 196,
    frameHeight: 340,
    frameRate: 7,
  },
  "wood-ghost": {
    key: "wood-ghost-sheet",
    animKey: "wood-ghost-drift-anim",
    src: woodGhostSheet,
    frameWidth: 170,
    frameHeight: 340,
    frameRate: 6,
  },
};

/** Preload the 4-frame looping spritesheet for a realm enemy kind. */
export function preloadEnemySheet(
  scene: Phaser.Scene,
  kind: AnimatedEnemyKind,
): void {
  const spec = ENEMY_SHEETS[kind];
  loadSpritesheetOnce(scene, spec.key, spec.src, {
    frameWidth: spec.frameWidth,
    frameHeight: spec.frameHeight,
  });
}

function ensureEnemyAnim(scene: Phaser.Scene, spec: EnemySheetSpec): boolean {
  if (!scene.textures.exists(spec.key)) return false;
  if (!scene.anims.exists(spec.animKey)) {
    scene.anims.create({
      key: spec.animKey,
      frames: scene.anims.generateFrameNumbers(spec.key, { start: 0, end: 3 }),
      frameRate: spec.frameRate,
      repeat: -1,
    });
  }
  return true;
}

/**
 * Create a looping 4-frame animated enemy sprite scaled to `displayHeight`.
 * Falls back cleanly to `fallbackTextureKey` if the spritesheet isn't loaded.
 * Honors Accessibility Reduced Motion by holding on frame 0.
 */
export function makeAnimatedEnemySprite(
  scene: Phaser.Scene,
  kind: AnimatedEnemyKind,
  opts: {
    displayHeight: number;
    fallbackTextureKey: string;
    originX?: number;
    originY?: number;
  },
): Phaser.GameObjects.Sprite {
  const spec = ENEMY_SHEETS[kind];
  const animated = ensureEnemyAnim(scene, spec);
  const key = animated ? spec.key : opts.fallbackTextureKey;
  const sprite = scene.add
    .sprite(0, 0, key)
    .setOrigin(opts.originX ?? 0.5, opts.originY ?? 0.5);
  sprite.setScale(opts.displayHeight / sprite.height);
  if (animated && !getActiveAccessibility().reducedMotion) {
    sprite.play({
      key: spec.animKey,
      startFrame: Math.floor(Math.random() * 4),
    });
  }
  return sprite;
}
