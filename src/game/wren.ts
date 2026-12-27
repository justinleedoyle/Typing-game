import Phaser from "phaser";
import { getActiveAccessibility } from "./accessibility";
import { loadTextureOnce } from "./assets";
import wrenFront from "../../art/wren/wren-front.webp";
import wrenBack from "../../art/wren/wren-back.webp";
import wrenIdleRight from "../../art/wren/wren-idle-right.webp";
import wrenWalk from "../../art/wren/wren-walk-right.webp";
import wrenCast from "../../art/wren/wren-cast.webp";
import wrenHurt from "../../art/wren/wren-hurt.webp";

export type WrenPose = "front" | "back" | "idleRight" | "walk" | "cast" | "hurt";

/** On-screen height of the Wren sprite at the 1920x1080 design resolution. */
const WREN_DISPLAY_HEIGHT = 240;

const TEXTURE: Record<WrenPose, string> = {
  front: "wren-front",
  back: "wren-back",
  idleRight: "wren-idle-right",
  walk: "wren-walk",
  cast: "wren-cast",
  hurt: "wren-hurt",
};
const SOURCE: Record<string, string> = {
  "wren-front": wrenFront,
  "wren-back": wrenBack,
  "wren-idle-right": wrenIdleRight,
  "wren-walk": wrenWalk,
  "wren-cast": wrenCast,
  "wren-hurt": wrenHurt,
};
const HURT_TIMER_KEY = "wrenHurtTimer";
const BASE_POSE_KEY = "wrenBasePose";
const BASE_FACE_LEFT_KEY = "wrenBaseFaceLeft";
const BASE_X_KEY = "wrenBaseX";
const BASE_Y_KEY = "wrenBaseY";

function saveBaseState(
  img: Phaser.GameObjects.Image,
  pose: WrenPose,
  faceLeft: boolean,
): void {
  img.setData(BASE_POSE_KEY, pose);
  img.setData(BASE_FACE_LEFT_KEY, faceLeft);
  img.setData(BASE_X_KEY, img.x);
  img.setData(BASE_Y_KEY, img.y);
}

function restoreBaseState(img: Phaser.GameObjects.Image): void {
  if (!img.scene) return;
  const pose = (img.getData(BASE_POSE_KEY) as WrenPose | undefined) ?? "front";
  const faceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseX = (img.getData(BASE_X_KEY) as number | undefined) ?? 0;
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? 0;
  img.setTexture(TEXTURE[pose]);
  const scale = WREN_DISPLAY_HEIGHT / img.height;
  img.setScale(scale);
  img.scaleX = faceLeft ? -scale : scale;
  img.setPosition(baseX, baseY);
}

/** Loads every Wren pose texture once. Call from a scene's preload(). */
export function preloadWren(scene: Phaser.Scene): void {
  for (const [key, src] of Object.entries(SOURCE)) {
    loadTextureOnce(scene, key, src);
  }
}

/**
 * Builds the Wren sprite anchored by the feet at (0, 0), so it drops into the
 * feet-origin containers the scenes already position.
 */
export function makeWrenSprite(
  scene: Phaser.Scene,
  pose: WrenPose = "front",
): Phaser.GameObjects.Image {
  const img = scene.add.image(0, 0, TEXTURE[pose]).setOrigin(0.5, 1);
  img.setScale(WREN_DISPLAY_HEIGHT / img.height);
  saveBaseState(img, pose, false);
  return img;
}

/**
 * Switches an existing Wren sprite to another pose, optionally mirrored to
 * face left. Re-fits the height since each pose texture has its own size.
 */
export function setWrenPose(
  img: Phaser.GameObjects.Image,
  pose: WrenPose,
  faceLeft = false,
): void {
  img.setTexture(TEXTURE[pose]);
  const scale = WREN_DISPLAY_HEIGHT / img.height;
  img.setScale(scale);
  img.scaleX = faceLeft ? -scale : scale;
  saveBaseState(img, pose, faceLeft);
  if (pose === "walk" && img.scene && !getActiveAccessibility().reducedMotion) {
    img.scene.tweens.add({
      targets: img,
      angle: faceLeft ? -2.5 : 2.5,
      duration: 140,
      yoyo: true,
      ease: "Sine.easeInOut",
      onComplete: () => { if (img.scene) img.setAngle(0); },
    });
  }
}

/**
 * Per-keystroke feedback on the Wren sprite — a 5% Y squat paired with a
 * 2% X widen (classic squash-stretch), 60ms each way against the feet
 * anchor (origin 0.5, 1) so the sprite doesn't shift position. Big enough
 * to read at a glance while typing; small enough that rapid keystrokes
 * read as a *cadence* rather than a distracting bounce.
 *
 * Preserves the sign of scaleX so left-facing Wren stays left-facing
 * through the bob.
 */
export function bobWrenSprite(img: Phaser.GameObjects.Image): void {
  if (!img.scene || isWrenHurtPlaying(img)) return;
  restoreBaseState(img);
  const baseScale = WREN_DISPLAY_HEIGHT / img.height;
  const facingLeft = img.scaleX < 0;
  const baseScaleX = facingLeft ? -baseScale : baseScale;
  img.scene.tweens.killTweensOf(img);
  img.scene.tweens.add({
    targets: img,
    scaleY: baseScale * 0.95,
    scaleX: baseScaleX * 1.02,
    duration: 60,
    yoyo: true,
    ease: "Sine.out",
    onComplete: () => {
      if (!img.scene) return;
      restoreBaseState(img);
    },
  });
}

/**
 * A readable completion flourish for non-combat typed actions. Keystrokes already
 * bob Wren; this switches to the cast/action pose for the completed verb, lifts
 * slightly from the feet anchor, then restores the exact canonical pose/scale.
 */
export function playWrenAction(
  img: Phaser.GameObjects.Image,
  opts: { faceLeft?: boolean; durationMs?: number } = {},
): void {
  if (!img.scene || isWrenHurtPlaying(img)) return;
  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? img.y;
  const scene = img.scene;
  scene.tweens.killTweensOf(img);
  img.setTexture(TEXTURE.cast);
  const scale = WREN_DISPLAY_HEIGHT / img.height;
  const faceLeft = opts.faceLeft ?? baseFaceLeft;
  img.setScale(scale);
  img.scaleX = faceLeft ? -scale : scale;
  scene.tweens.add({
    targets: img,
    y: baseY - 8,
    duration: opts.durationMs ?? 180,
    yoyo: true,
    ease: "Sine.easeOut",
    onComplete: () => {
      if (!img.scene || isWrenHurtPlaying(img)) return;
      restoreBaseState(img);
    },
  });
}

/** A smaller "attention" reaction for claiming an authored choice. It is less
 *  forceful than playWrenAction(), which remains the completion flourish. */
export function playWrenFocus(
  img: Phaser.GameObjects.Image,
  opts: { faceLeft?: boolean; durationMs?: number } = {},
): void {
  if (!img.scene || isWrenHurtPlaying(img)) return;
  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseX = (img.getData(BASE_X_KEY) as number | undefined) ?? img.x;
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? img.y;
  const scene = img.scene;
  scene.tweens.killTweensOf(img);
  const faceLeft = opts.faceLeft ?? baseFaceLeft;
  img.setTexture(TEXTURE.walk);
  const scale = WREN_DISPLAY_HEIGHT / img.height;
  img.setScale(scale);
  img.scaleX = faceLeft ? -scale : scale;
  scene.tweens.add({
    targets: img,
    x: baseX + (faceLeft ? -5 : 5),
    y: baseY - 3,
    duration: opts.durationMs ?? 120,
    yoyo: true,
    ease: "Sine.easeOut",
    onComplete: () => {
      if (!img.scene || isWrenHurtPlaying(img)) return;
      restoreBaseState(img);
    },
  });
}

/** True while the heavier hurt-pose reaction is holding the sprite. */
export function isWrenHurtPlaying(img: Phaser.GameObjects.Image): boolean {
  return Boolean(img.getData(HURT_TIMER_KEY));
}

/**
 * A readable enemy-hit reaction for combat stakes: switch into the painted hurt
 * pose, tint briefly, and jolt from the feet anchor before restoring the canonical
 * pose/scale. Distinct from flashWrenMiss(), which is only per-keystroke typo feedback.
 */
export function playWrenHurt(
  img: Phaser.GameObjects.Image,
  opts: {
    faceLeft?: boolean;
    durationMs?: number;
    knockX?: number;
    knockY?: number;
    onComplete?: () => void;
  } = {},
): void {
  const scene = img.scene;
  if (!scene) return;

  const priorTimer = img.getData(HURT_TIMER_KEY) as
    | Phaser.Time.TimerEvent
    | undefined;
  priorTimer?.remove();

  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseX = (img.getData(BASE_X_KEY) as number | undefined) ?? 0;
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? 0;
  const facingLeft = opts.faceLeft ?? baseFaceLeft;

  scene.tweens.killTweensOf(img);
  img.setTexture(TEXTURE.hurt);
  const scale = WREN_DISPLAY_HEIGHT / img.height;
  img.setScale(scale);
  img.scaleX = facingLeft ? -scale : scale;
  img.setTintFill(0x8a3a2a);

  scene.tweens.add({
    targets: img,
    x: baseX + (opts.knockX ?? (facingLeft ? -10 : 10)),
    y: baseY + (opts.knockY ?? 6),
    duration: 95,
    yoyo: true,
    ease: "Sine.easeOut",
  });

  const timer = scene.time.delayedCall(opts.durationMs ?? 420, () => {
    if (!img.scene) return;
    img.clearTint();
    img.setData(HURT_TIMER_KEY, undefined);
    restoreBaseState(img);
    opts.onComplete?.();
  });
  img.setData(HURT_TIMER_KEY, timer);
}

/**
 * Per-mistyped-keystroke feedback. A brief red-ember tint flash on Wren
 * (80ms) — visible enough that the player feels the typo land without
 * being punishing. Composes safely with the hurt-pose system.
 */
export function flashWrenMiss(img: Phaser.GameObjects.Image): void {
  if (!img.scene) return;
  img.setTintFill(0x8a3a2a);
  img.scene.time.delayedCall(80, () => {
    if (!img.scene || isWrenHurtPlaying(img)) return;
    img.clearTint();
  });
}
