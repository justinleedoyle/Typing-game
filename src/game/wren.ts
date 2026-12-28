import Phaser from "phaser";
import { getActiveAccessibility } from "./accessibility";
import { loadSpritesheetOnce, loadTextureOnce } from "./assets";
import wrenFront from "../../art/wren/wren-front.webp";
import wrenBack from "../../art/wren/wren-back.webp";
import wrenIdleRight from "../../art/wren/wren-idle-right.webp";
import wrenWalk from "../../art/wren/wren-walk-right.webp";
import wrenWalkSheet from "../../art/wren/wren-walk-sheet.webp";
import wrenCast from "../../art/wren/wren-cast.webp";
import wrenHurt from "../../art/wren/wren-hurt.webp";
import wrenDuck from "../../art/wren/wren-duck.webp";
import wrenLift from "../../art/wren/wren-lift.webp";

export type WrenPose =
  | "front"
  | "back"
  | "idleRight"
  | "walk"
  | "cast"
  | "hurt"
  | "duck"
  | "lift";

export type WrenSprite = Phaser.GameObjects.Sprite;

/** On-screen height of the Wren sprite at the 1920x1080 design resolution. */
const WREN_DISPLAY_HEIGHT = 240;

const WALK_SHEET_KEY = "wren-walk-sheet";
const WALK_ANIM_KEY = "wren-walk-anim";
const WALK_FRAME_W = 228;
const WALK_FRAME_H = 334;

const TEXTURE: Record<WrenPose, string> = {
  front: "wren-front",
  back: "wren-back",
  idleRight: "wren-idle-right",
  walk: "wren-walk",
  cast: "wren-cast",
  hurt: "wren-hurt",
  duck: "wren-duck",
  lift: "wren-lift",
};
const SOURCE: Record<string, string> = {
  "wren-front": wrenFront,
  "wren-back": wrenBack,
  "wren-idle-right": wrenIdleRight,
  "wren-walk": wrenWalk,
  "wren-cast": wrenCast,
  "wren-hurt": wrenHurt,
  "wren-duck": wrenDuck,
  "wren-lift": wrenLift,
};
const HURT_TIMER_KEY = "wrenHurtTimer";
const HURT_TINT_TIMER_KEY = "wrenHurtTintTimer";
const BOB_TWEEN_KEY = "wrenBobTween";
const ACTION_TIMER_KEY = "wrenActionTimer";
const BUSY_ACTION_KEY = "wrenBusyAction";
const BASE_POSE_KEY = "wrenBasePose";
const BASE_FACE_LEFT_KEY = "wrenBaseFaceLeft";
const BASE_X_KEY = "wrenBaseX";
const BASE_Y_KEY = "wrenBaseY";
const AMBIENT_TINT_KEY = "wrenAmbientTint";

function clearBobAndAction(img: WrenSprite): void {
  const prevBob = img.getData(BOB_TWEEN_KEY) as Phaser.Tweens.Tween | null | undefined;
  if (prevBob) {
    prevBob.stop();
    img.setData(BOB_TWEEN_KEY, null);
  }
  const prevTimer = img.getData(ACTION_TIMER_KEY) as Phaser.Time.TimerEvent | null | undefined;
  if (prevTimer) {
    prevTimer.remove();
    img.setData(ACTION_TIMER_KEY, null);
  }
}

function clearHurtTintTimer(img: WrenSprite): void {
  const prev = img.getData(HURT_TINT_TIMER_KEY) as Phaser.Time.TimerEvent | null | undefined;
  if (prev) {
    prev.remove();
    img.setData(HURT_TINT_TIMER_KEY, null);
  }
}

function applyAmbientTint(img: WrenSprite): void {
  const tint = img.getData(AMBIENT_TINT_KEY) as number | undefined;
  if (typeof tint === "number") img.setTint(tint);
  else img.clearTint();
}

/** Store a persistent environmental rim/moonlight tint so hurt/miss flashes restore cleanly. */
export function setWrenAmbientTint(img: WrenSprite, tint?: number): void {
  img.setData(AMBIENT_TINT_KEY, tint);
  if (!isWrenHurtPlaying(img)) applyAmbientTint(img);
}

function displayHeightForPose(pose: WrenPose): number {
  if (pose === "duck") return WREN_DISPLAY_HEIGHT * 0.84;
  return WREN_DISPLAY_HEIGHT;
}

function ensureWalkAnim(scene: Phaser.Scene): boolean {
  if (!scene.textures.exists(WALK_SHEET_KEY)) return false;
  if (!scene.anims.exists(WALK_ANIM_KEY)) {
    scene.anims.create({
      key: WALK_ANIM_KEY,
      frames: scene.anims.generateFrameNumbers(WALK_SHEET_KEY, { start: 0, end: 3 }),
      frameRate: 8,
      repeat: -1,
    });
  }
  return true;
}

function applyPoseTexture(
  img: WrenSprite,
  pose: WrenPose,
  faceLeft: boolean,
): void {
  const targetH = displayHeightForPose(pose);
  if (pose === "walk" && img.scene && ensureWalkAnim(img.scene)) {
    img.setTexture(WALK_SHEET_KEY, 0);
    const scale = targetH / img.height;
    img.setScale(scale);
    img.scaleX = faceLeft ? -scale : scale;
    if (!getActiveAccessibility().reducedMotion) {
      img.play(WALK_ANIM_KEY, true);
    } else {
      img.stop();
    }
    return;
  }
  img.stop();
  img.setTexture(TEXTURE[pose]);
  const scale = targetH / img.height;
  img.setScale(scale);
  img.scaleX = faceLeft ? -scale : scale;
}

function saveBaseState(
  img: WrenSprite,
  pose: WrenPose,
  faceLeft: boolean,
): void {
  img.setData(BASE_POSE_KEY, pose);
  img.setData(BASE_FACE_LEFT_KEY, faceLeft);
  img.setData(BASE_X_KEY, img.x);
  img.setData(BASE_Y_KEY, img.y);
}

function restoreBaseState(img: WrenSprite): void {
  if (!img.scene) return;
  const pose = (img.getData(BASE_POSE_KEY) as WrenPose | undefined) ?? "front";
  const faceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseX = (img.getData(BASE_X_KEY) as number | undefined) ?? 0;
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? 0;
  applyPoseTexture(img, pose, faceLeft);
  applyAmbientTint(img);
  img.setAngle(0);
  img.setPosition(baseX, baseY);
}

/** Loads every Wren pose texture and the 4-frame walk spritesheet once. */
export function preloadWren(scene: Phaser.Scene): void {
  for (const [key, src] of Object.entries(SOURCE)) {
    loadTextureOnce(scene, key, src);
  }
  loadSpritesheetOnce(scene, WALK_SHEET_KEY, wrenWalkSheet, {
    frameWidth: WALK_FRAME_W,
    frameHeight: WALK_FRAME_H,
  });
}

/**
 * Builds the Wren sprite anchored by the feet at (0, 0), so it drops into the
 * feet-origin containers the scenes already position.
 */
export function makeWrenSprite(
  scene: Phaser.Scene,
  pose: WrenPose = "front",
): WrenSprite {
  const sprite = scene.add.sprite(0, 0, TEXTURE[pose]).setOrigin(0.5, 1);
  applyPoseTexture(sprite, pose, false);
  saveBaseState(sprite, pose, false);
  return sprite;
}

/**
 * Switches an existing Wren sprite to another pose, optionally mirrored to
 * face left. Re-fits the height since each pose texture has its own size.
 */
export function setWrenPose(
  img: WrenSprite,
  pose: WrenPose,
  faceLeft = false,
): void {
  clearBobAndAction(img);
  img.setData(BUSY_ACTION_KEY, false);
  if (img.scene) img.scene.tweens.killTweensOf(img);
  img.setPosition(
    (img.getData(BASE_X_KEY) as number | undefined) ?? 0,
    (img.getData(BASE_Y_KEY) as number | undefined) ?? 0,
  );
  img.setAngle(0);
  applyPoseTexture(img, pose, faceLeft);
  saveBaseState(img, pose, faceLeft);
  if (pose === "walk" && img.scene && !getActiveAccessibility().reducedMotion) {
    img.scene.tweens.add({
      targets: img,
      y: ((img.getData(BASE_Y_KEY) as number | undefined) ?? 0) - 3,
      duration: 125,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }
}

/**
 * Per-keystroke feedback on the Wren sprite — a subtle, non-destructive
 * squash-stretch pulse against the feet anchor that never interrupts walk
 * animations or active duck/lift/cast/hurt choreography.
 */
export function bobWrenSprite(img: WrenSprite): void {
  if (!img.scene || isWrenHurtPlaying(img) || getActiveAccessibility().reducedMotion) {
    return;
  }
  if (img.getData(BUSY_ACTION_KEY)) return;
  const pose = (img.getData(BASE_POSE_KEY) as WrenPose | undefined) ?? "front";
  const baseScale = displayHeightForPose(pose) / Math.max(1, img.height);
  const facingLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseScaleX = facingLeft ? -baseScale : baseScale;

  const prevBob = img.getData(BOB_TWEEN_KEY) as Phaser.Tweens.Tween | null | undefined;
  if (prevBob) {
    prevBob.stop();
    img.setData(BOB_TWEEN_KEY, null);
  }
  img.setScale(baseScaleX, baseScale);

  const squashY = pose === "walk" ? 0.975 : 0.96;
  const widenX = pose === "walk" ? 1.012 : 1.018;
  const tween = img.scene.tweens.add({
    targets: img,
    scaleY: baseScale * squashY,
    scaleX: baseScaleX * widenX,
    duration: 65,
    yoyo: true,
    ease: "Sine.easeOut",
    onComplete: () => {
      if (!img.scene) return;
      if (img.getData(BOB_TWEEN_KEY) === tween) {
        img.setData(BOB_TWEEN_KEY, null);
      }
      if (!img.getData(BUSY_ACTION_KEY) && !isWrenHurtPlaying(img)) {
        img.setScale(baseScaleX, baseScale);
      }
    },
  });
  img.setData(BOB_TWEEN_KEY, tween);
}

/** Readable completion flourish for non-combat typed actions. */
export function playWrenAction(
  img: WrenSprite,
  opts: { faceLeft?: boolean; durationMs?: number } = {},
): void {
  if (!img.scene || isWrenHurtPlaying(img)) return;
  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? img.y;
  const scene = img.scene;
  clearBobAndAction(img);
  img.setData(BUSY_ACTION_KEY, true);
  scene.tweens.killTweensOf(img);
  const faceLeft = opts.faceLeft ?? baseFaceLeft;
  applyPoseTexture(img, "cast", faceLeft);
  applyAmbientTint(img);
  scene.tweens.add({
    targets: img,
    y: baseY - 8,
    duration: opts.durationMs ?? 180,
    yoyo: true,
    ease: "Sine.easeInOut",
    onComplete: () => {
      if (!img.scene || isWrenHurtPlaying(img)) return;
      img.setData(BUSY_ACTION_KEY, false);
      restoreBaseState(img);
    },
  });
}

/** Physical crouch/duck choreography for low branch obstacles. */
export function playWrenDuck(
  img: WrenSprite,
  opts: { faceLeft?: boolean; durationMs?: number; onComplete?: () => void } = {},
): void {
  if (!img.scene || isWrenHurtPlaying(img)) return;
  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? img.y;
  const scene = img.scene;
  clearBobAndAction(img);
  img.setData(BUSY_ACTION_KEY, true);
  scene.tweens.killTweensOf(img);
  const faceLeft = opts.faceLeft ?? baseFaceLeft;
  applyPoseTexture(img, "duck", faceLeft);
  applyAmbientTint(img);
  const scale = displayHeightForPose("duck") / Math.max(1, img.height);
  const signedX = faceLeft ? -scale : scale;
  img.scaleY = scale * 0.92;
  img.scaleX = signedX * 1.05;
  scene.tweens.add({
    targets: img,
    scaleY: scale,
    scaleX: signedX,
    y: baseY + 6,
    duration: 130,
    ease: "Sine.easeOut",
  });
  const timer = scene.time.delayedCall(opts.durationMs ?? 520, () => {
    img.setData(ACTION_TIMER_KEY, null);
    if (!img.scene || isWrenHurtPlaying(img)) return;
    scene.tweens.add({
      targets: img,
      scaleY: scale * 1.04,
      scaleX: signedX * 0.98,
      y: baseY,
      duration: 160,
      ease: "Sine.easeInOut",
      onComplete: () => {
        if (!img.scene || isWrenHurtPlaying(img)) return;
        img.setData(BUSY_ACTION_KEY, false);
        restoreBaseState(img);
        opts.onComplete?.();
      },
    });
  });
  img.setData(ACTION_TIMER_KEY, timer);
}

/** Physical brace-and-heave choreography for lifting logs/obstacles. */
export function playWrenLift(
  img: WrenSprite,
  opts: { faceLeft?: boolean; durationMs?: number; onComplete?: () => void } = {},
): void {
  if (!img.scene || isWrenHurtPlaying(img)) return;
  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseX = (img.getData(BASE_X_KEY) as number | undefined) ?? img.x;
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? img.y;
  const scene = img.scene;
  clearBobAndAction(img);
  img.setData(BUSY_ACTION_KEY, true);
  scene.tweens.killTweensOf(img);
  const faceLeft = opts.faceLeft ?? baseFaceLeft;
  applyPoseTexture(img, "lift", faceLeft);
  applyAmbientTint(img);
  const scale = displayHeightForPose("lift") / Math.max(1, img.height);
  const signedX = faceLeft ? -scale : scale;
  const dir = faceLeft ? -1 : 1;
  img.scaleY = scale * 0.94;
  img.scaleX = signedX * 1.04;
  scene.tweens.add({
    targets: img,
    x: baseX + dir * 10,
    y: baseY - 12,
    scaleY: scale * 1.03,
    scaleX: signedX * 0.98,
    duration: 210,
    yoyo: true,
    ease: "Sine.easeInOut",
    onComplete: () => {
      if (!img.scene || isWrenHurtPlaying(img)) return;
      img.setData(BUSY_ACTION_KEY, false);
      restoreBaseState(img);
      opts.onComplete?.();
    },
  });
}

/** A smaller "attention" reaction for claiming an authored choice. */
export function playWrenFocus(
  img: WrenSprite,
  opts: { faceLeft?: boolean; durationMs?: number } = {},
): void {
  if (!img.scene || isWrenHurtPlaying(img)) return;
  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseX = (img.getData(BASE_X_KEY) as number | undefined) ?? img.x;
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? img.y;
  const scene = img.scene;
  clearBobAndAction(img);
  img.setData(BUSY_ACTION_KEY, true);
  scene.tweens.killTweensOf(img);
  const faceLeft = opts.faceLeft ?? baseFaceLeft;
  applyPoseTexture(img, "walk", faceLeft);
  img.stop();
  applyAmbientTint(img);
  scene.tweens.add({
    targets: img,
    x: baseX + (faceLeft ? -5 : 5),
    y: baseY - 3,
    duration: opts.durationMs ?? 120,
    yoyo: true,
    ease: "Sine.easeInOut",
    onComplete: () => {
      if (!img.scene || isWrenHurtPlaying(img)) return;
      img.setData(BUSY_ACTION_KEY, false);
      restoreBaseState(img);
    },
  });
}

/** True while the heavier hurt-pose reaction is holding the sprite. */
export function isWrenHurtPlaying(img: WrenSprite): boolean {
  return Boolean(img.getData(HURT_TIMER_KEY));
}

/** Readable enemy-hit reaction for combat stakes. */
export function playWrenHurt(
  img: WrenSprite,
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
  clearHurtTintTimer(img);
  clearBobAndAction(img);
  img.setData(BUSY_ACTION_KEY, true);

  const baseFaceLeft = Boolean(img.getData(BASE_FACE_LEFT_KEY));
  const baseX = (img.getData(BASE_X_KEY) as number | undefined) ?? 0;
  const baseY = (img.getData(BASE_Y_KEY) as number | undefined) ?? 0;
  const facingLeft = opts.faceLeft ?? baseFaceLeft;

  scene.tweens.killTweensOf(img);
  applyPoseTexture(img, "hurt", facingLeft);
  img.setTintFill(0x8a3a2a);

  scene.tweens.add({
    targets: img,
    x: baseX + (opts.knockX ?? (facingLeft ? -10 : 10)),
    y: baseY + (opts.knockY ?? 6),
    duration: 95,
    yoyo: true,
    ease: "Sine.easeOut",
  });

  const tintTimer = scene.time.delayedCall(180, () => {
    img.setData(HURT_TINT_TIMER_KEY, null);
    if (!img.scene) return;
    applyAmbientTint(img);
  });
  img.setData(HURT_TINT_TIMER_KEY, tintTimer);

  const timer = scene.time.delayedCall(opts.durationMs ?? 360, () => {
    clearHurtTintTimer(img);
    if (!img.scene) return;
    applyAmbientTint(img);
    img.setData(HURT_TIMER_KEY, undefined);
    img.setData(BUSY_ACTION_KEY, false);
    restoreBaseState(img);
    opts.onComplete?.();
  });
  img.setData(HURT_TIMER_KEY, timer);
}

/** Per-mistyped-keystroke feedback. */
export function flashWrenMiss(img: WrenSprite): void {
  if (!img.scene) return;
  img.setTintFill(0x8a3a2a);
  img.scene.time.delayedCall(80, () => {
    if (!img.scene || isWrenHurtPlaying(img)) return;
    applyAmbientTint(img);
  });
}
