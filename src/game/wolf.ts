import Phaser from "phaser";
import { getActiveAccessibility } from "./accessibility";
import { loadSpritesheetOnce, loadTextureOnce } from "./assets";
import wolfLeader from "../../art/wolf/wolf-leader.webp";
import wolfPack from "../../art/wolf/wolf-pack.webp";
import wolfPackSheet from "../../art/wolf/wolf-pack-sheet.webp";

/** On-screen heights at the 1920x1080 design resolution. */
const PACK_DISPLAY_HEIGHT = 205;
const LEADER_DISPLAY_HEIGHT = 315;

const PACK_SHEET_KEY = "wolf-pack-sheet";
const PACK_ANIM_KEY = "wolf-run-anim";
const PACK_FRAME_W = 543;
const PACK_FRAME_H = 254;

export function preloadWolves(scene: Phaser.Scene): void {
  loadTextureOnce(scene, "wolf-pack", wolfPack);
  loadTextureOnce(scene, "wolf-leader", wolfLeader);
  loadSpritesheetOnce(scene, PACK_SHEET_KEY, wolfPackSheet, {
    frameWidth: PACK_FRAME_W,
    frameHeight: PACK_FRAME_H,
  });
}

function ensureWolfRunAnim(scene: Phaser.Scene): boolean {
  if (!scene.textures.exists(PACK_SHEET_KEY)) return false;
  if (!scene.anims.exists(PACK_ANIM_KEY)) {
    scene.anims.create({
      key: PACK_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(PACK_SHEET_KEY, { start: 0, end: 3 }),
      frameRate: 9,
      repeat: -1,
    });
  }
  return true;
}

/**
 * Builds the painted wolf sprite anchored by the paws at (0, 0). Sprites are
 * authored facing right; pass facingLeft=true to mirror horizontally.
 * Pack wolves animate through the 4-frame prowling/bounding run sheet.
 */
export function makeWolfSprite(
  scene: Phaser.Scene,
  isBoss: boolean,
  facingLeft: boolean,
): Phaser.GameObjects.Sprite {
  const animatedPack = !isBoss && ensureWolfRunAnim(scene);
  const key = animatedPack ? PACK_SHEET_KEY : isBoss ? "wolf-leader" : "wolf-pack";
  const targetH = isBoss ? LEADER_DISPLAY_HEIGHT : PACK_DISPLAY_HEIGHT;
  const sprite = scene.add.sprite(0, 0, key).setOrigin(0.5, 1);
  const scale = targetH / sprite.height;
  sprite.setScale(scale);
  sprite.scaleX = facingLeft ? -scale : scale;
  if (animatedPack && !getActiveAccessibility().reducedMotion) {
    sprite.play({
      key: PACK_ANIM_KEY,
      startFrame: Math.floor(Math.random() * 4),
    });
  }
  return sprite;
}
