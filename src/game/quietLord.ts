import Phaser from "phaser";
import { getActiveAccessibility } from "./accessibility";
import { loadSpritesheetOnce, loadTextureOnce } from "./assets";
import quietLordSrc from "../../art/quiet-lord/quiet-lord.webp";
import quietLordSheetSrc from "../../art/quiet-lord/quiet-lord-sheet.webp";

/** On-screen height at the 1920x1080 design resolution.
 *  Taller than Runa (360px) to read as an unusually tall, gaunt figure. */
const QUIET_LORD_DISPLAY_HEIGHT = 480;
const QUIET_LORD_SHEET_KEY = "quiet-lord-sheet";
const QUIET_LORD_ANIM_KEY = "quiet-lord-idle-anim";
const QUIET_LORD_FRAME_W = 208;
const QUIET_LORD_FRAME_H = 460;

export function preloadQuietLord(scene: Phaser.Scene): void {
  loadTextureOnce(scene, "quiet-lord", quietLordSrc);
  loadSpritesheetOnce(scene, QUIET_LORD_SHEET_KEY, quietLordSheetSrc, {
    frameWidth: QUIET_LORD_FRAME_W,
    frameHeight: QUIET_LORD_FRAME_H,
  });
}

function ensureQuietLordAnim(scene: Phaser.Scene): boolean {
  if (!scene.textures.exists(QUIET_LORD_SHEET_KEY)) return false;
  if (!scene.anims.exists(QUIET_LORD_ANIM_KEY)) {
    scene.anims.create({
      key: QUIET_LORD_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(QUIET_LORD_SHEET_KEY, {
        start: 0,
        end: 3,
      }),
      frameRate: 5,
      repeat: -1,
    });
  }
  return true;
}

/** Builds the Quiet Lord figure, feet-anchored, playing the subtle billowing cloak idle sheet. */
export function makeQuietLordSprite(scene: Phaser.Scene): Phaser.GameObjects.Sprite {
  const animated = ensureQuietLordAnim(scene);
  const key = animated ? QUIET_LORD_SHEET_KEY : "quiet-lord";
  const sprite = scene.add.sprite(0, 0, key).setOrigin(0.5, 1);
  sprite.setScale(QUIET_LORD_DISPLAY_HEIGHT / sprite.height);
  if (animated && !getActiveAccessibility().reducedMotion) {
    sprite.play({ key: QUIET_LORD_ANIM_KEY, startFrame: 0 });
  }
  return sprite;
}
