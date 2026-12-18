import Phaser from "phaser";
import wrenFront from "../../art/wren/wren-front.png";
import wrenProfile from "../../art/wren/wren-idle-right.png";
import { reducedFlashes, reducedMotion } from "./presentation";
import wrenWalk from "../../art/wren/wren-walk-right.png";
import wrenCast from "../../art/wren/wren-cast.png";
import wrenHurt from "../../art/wren/wren-hurt.png";
import wrenCarry from "../../art/wren/wren-carry.png";
import wrenSwim from "../../art/wren/wren-swim-right-v1.webp";
import wrenPress from "../../art/wren/wren-press-right-v1.webp";
import wrenKneel from "../../art/wren/wren-kneel-right-v1.png";
import { applySceneActorLighting, catchActorLight, matchActorCropLighting, refreshSceneActorLighting, restoreSceneActorLighting } from "./actorLighting";

export type WrenPose = "front" | "walk" | "cast" | "hurt" | "carry" | "listen" | "duck" | "swim" | "press";

/** On-screen height of the Wren sprite at the 1920x1080 design resolution. */
const WREN_DISPLAY_HEIGHT = 240;

const TEXTURE: Record<WrenPose, string> = {
  front: "wren-front",
  listen: "wren-profile",
  duck: "wren-kneel-right",
  swim: "wren-swim",
  press: "wren-press",
  walk: "wren-walk",
  cast: "wren-cast",
  hurt: "wren-hurt",
  carry: "wren-carry",
};
const SOURCE: Record<string, string> = {
  "wren-front": wrenFront,
  "wren-walk": wrenWalk,
  "wren-cast": wrenCast,
  "wren-hurt": wrenHurt,
  "wren-carry": wrenCarry,
};
const HURT_TIMER_KEY = "wrenHurtTimer";
const pendingReactions = new WeakMap<Phaser.GameObjects.Image, () => boolean>();
const heldProps = new WeakMap<Phaser.GameObjects.Image, Set<Phaser.GameObjects.Image>>();
const heldPropCleanup = new WeakMap<Phaser.GameObjects.Image, () => void>();
const handLightUpdates = new WeakMap<Phaser.GameObjects.Image, Set<() => void>>();

function syncWrenLighting(sprite: Phaser.GameObjects.Image): void {
  refreshSceneActorLighting(sprite);
  handLightUpdates.get(sprite)?.forEach(update => update());
}

function trackHandLighting(sprite: Phaser.GameObjects.Image, update: () => void): () => void {
  const updates = handLightUpdates.get(sprite) ?? new Set<() => void>();
  updates.add(update);
  handLightUpdates.set(sprite, updates);
  update();
  return () => {
    updates.delete(update);
    if (!updates.size) handLightUpdates.delete(sprite);
  };
}

/** Keystrokes can interrupt a flourish before its tween completes. Restore its
 * resting pose first so the next reaction cannot inherit a raised walk frame. */
function finishPendingReaction(img: Phaser.GameObjects.Image): void {
  const restore = pendingReactions.get(img);
  if (!restore) return;
  img.scene?.tweens.killTweensOf(img);
  restore();
}

function beginReaction(img: Phaser.GameObjects.Image): () => boolean {
  finishPendingReaction(img);
  img.scene.tweens.killTweensOf(img);
  const resting = {
    key: img.texture.key, x: img.x, y: img.y, rotation: img.rotation,
    scaleX: img.scaleX, scaleY: img.scaleY,
  };
  const restore = (): boolean => {
    if (pendingReactions.get(img) !== restore) return false;
    pendingReactions.delete(img);
    if (!img.scene) return false;
    const hurtTimer = img.getData(HURT_TIMER_KEY) as Phaser.Time.TimerEvent | undefined;
    if (hurtTimer) {
      hurtTimer.remove();
      img.setData(HURT_TIMER_KEY, undefined);
    }
    img.setTexture(resting.key);
    img.x = resting.x;
    img.y = resting.y;
    img.rotation = resting.rotation;
    img.scaleX = resting.scaleX;
    img.scaleY = resting.scaleY;
    if (hurtTimer) restoreSceneActorLighting(img);
    syncWrenLighting(img);
    return true;
  };
  pendingReactions.set(img, restore);
  return restore;
}

/** Load the regular poses; a carrying scene opts into its extra artwork. */
export function preloadWren(scene: Phaser.Scene, opts: { carry?: boolean; kneel?: boolean; profile?: boolean; swim?: boolean; press?: boolean } = {}): void {
  for (const [key, src] of Object.entries(SOURCE)) {
    if (key === "wren-carry" && !opts.carry) continue;
    scene.load.image(key, src);
  }
  if (opts.profile) scene.load.image(TEXTURE.listen, wrenProfile);
  if (opts.swim) scene.load.image(TEXTURE.swim, wrenSwim);
  if (opts.press) scene.load.image(TEXTURE.press, wrenPress);
  if (opts.kneel) scene.load.image("wren-kneel-right", wrenKneel);
}

/** Foreground fingers from the same painted carrying pose. Keeping the book
 * between the body and these small crops gives it a real supported grip. The
 * caller keeps this layer on the sprite's exact transform while carrying. */
export function makeWrenCarryHands(scene: Phaser.Scene, sprite: Phaser.GameObjects.Image): Phaser.GameObjects.Container {
  const hands = scene.add.container(0, 0);
  const lightUpdates: (() => void)[] = [];
  for (const region of [
    { x: 0.318, y: 0.493, width: 0.161, height: 0.055 },
    { x: 0.529, y: 0.493, width: 0.155, height: 0.055 },
  ]) {
    const hand = scene.add.image(0, 0, "wren-carry").setOrigin(0.5, 1);
    hand.setCrop(region.x * hand.width, region.y * hand.height,
      region.width * hand.width, region.height * hand.height);
    lightUpdates.push(() => matchActorCropLighting(sprite, hand, region));
    hands.add(hand);
  }
  const untrack = trackHandLighting(sprite, () => {
    if (sprite.scene && hands.scene) lightUpdates.forEach(update => update());
  });
  let released = false;
  const release = (destroyHands: boolean): void => {
    if (released) return;
    released = true;
    untrack();
    sprite.off(Phaser.GameObjects.Events.DESTROY, onOwnerEnd);
    hands.off(Phaser.GameObjects.Events.DESTROY, onHandsDestroy);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onOwnerEnd);
    if (destroyHands && hands.scene) hands.destroy();
  };
  const onOwnerEnd = (): void => release(true);
  const onHandsDestroy = (): void => release(false);
  sprite.once(Phaser.GameObjects.Events.DESTROY, onOwnerEnd);
  hands.once(Phaser.GameObjects.Events.DESTROY, onHandsDestroy);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onOwnerEnd);
  return hands;
}

/** A received small prop sits in front of the cloak, with only the original
 * painted fingers over its grip. Cropping the full opaque sleeve would hide
 * small keepsakes completely. All three layers share the sprite's transform. */
export function attachWrenHeldProp(
  scene: Phaser.Scene,
  owner: Phaser.GameObjects.Container,
  sprite: Phaser.GameObjects.Image,
  prop: Phaser.GameObjects.Image,
  point: { x: number; y: number },
): void {
  heldPropCleanup.get(prop)?.();
  setWrenPose(sprite, "front");
  const props = heldProps.get(sprite) ?? new Set<Phaser.GameObjects.Image>();
  props.add(prop);
  heldProps.set(sprite, props);
  const hand = scene.add.image(0, 0, TEXTURE.front).setOrigin(0.5, 1);
  // Source artwork is 449 x 789. These narrow regions contain the fingers,
  // leaving the object silhouette readable above and below the contact.
  const left = point.x < 0;
  const region = { x: (left ? 75 : 350) / 449, y: 565 / 789, width: 25 / 449, height: 30 / 789 };
  hand.setCrop(region.x * hand.width, region.y * hand.height,
    region.width * hand.width, region.height * hand.height);
  const untrackLight = trackHandLighting(sprite, () => {
    if (sprite.scene && hand.scene) matchActorCropLighting(sprite, hand, region);
  });
  owner.addAt(prop, owner.getIndex(sprite) + 1);
  owner.addAt(hand, owner.getIndex(prop) + 1);
  const restingScale = WREN_DISPLAY_HEIGHT / sprite.height;
  const baseScaleX = prop.scaleX, baseScaleY = prop.scaleY, baseRotation = prop.rotation;
  const sync = (): void => {
    if (!sprite.scene || !prop.scene || !hand.scene) return;
    const matrix = sprite.getLocalTransformMatrix();
    const x = point.x / restingScale, y = point.y / restingScale;
    prop.setPosition(matrix.a * x + matrix.c * y + matrix.tx,
      matrix.b * x + matrix.d * y + matrix.ty);
    prop.setScale(baseScaleX * sprite.scaleX / restingScale,
      baseScaleY * sprite.scaleY / restingScale);
    prop.setRotation(baseRotation + sprite.rotation);
    hand.setPosition(sprite.x, sprite.y).setScale(sprite.scaleX, sprite.scaleY)
      .setRotation(sprite.rotation);
    hand.setAlpha(sprite.alpha);
    syncWrenLighting(sprite);
  };
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    untrackLight();
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, sync);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, release);
    prop.off(Phaser.GameObjects.Events.DESTROY, release);
    props.delete(prop);
    if (!props.size) heldProps.delete(sprite);
    heldPropCleanup.delete(prop);
    // Re-attaching during a typing squash must use the original art fit,
    // rather than accumulating the previous frame's scaled prop dimensions.
    if (prop.scene) prop.setScale(baseScaleX, baseScaleY).setRotation(baseRotation);
    if (hand.scene) hand.destroy();
  };
  heldPropCleanup.set(prop, release);
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, sync);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, release);
  prop.once(Phaser.GameObjects.Events.DESTROY, release);
  sync();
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
  img.setScale(poseHeight(pose) / img.height);
  applySceneActorLighting(scene, img);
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
  liveStrides.delete(img);
  listening.delete(img);
  finishPendingReaction(img);
  applyWrenPose(img, pose, faceLeft);
}

function poseHeight(pose: WrenPose): number {
  if (pose === "swim") return 152;
  if (pose === "press") return 268;
  return pose === "duck" ? 156 : WREN_DISPLAY_HEIGHT;
}

function applyWrenPose(img: Phaser.GameObjects.Image, pose: WrenPose, faceLeft: boolean): void {
  img.setTexture(TEXTURE[pose]);
  const scale = poseHeight(pose) / img.height;
  img.setScale(scale);
  img.scaleX = faceLeft ? -scale : scale;
  syncWrenLighting(img);
}

/** Keep hands and props in registration, including through interruptions. */
function canTurn(img: Phaser.GameObjects.Image): boolean {
  return !heldProps.has(img) && (img.texture.key === TEXTURE.front || img.texture.key === TEXTURE.listen);
}

const listening = new WeakSet<Phaser.GameObjects.Image>();
const liveStrides = new WeakMap<Phaser.GameObjects.Image, () => void>();

/** A traversal owns the walk only until the scene commands its next pose.
 * Ground actions and transfers take priority over automatic travel. */
export function beginWrenStride(img: Phaser.GameObjects.Image, left: boolean, swimming: boolean) {
  if (!img.scene || !canTurn(img) || isWrenHurtPlaying(img)) return;
  finishPendingReaction(img);
  if (!canTurn(img)) return;
  const pose = img.texture.key === TEXTURE.listen ? "listen" : "front";
  const wasLeft = img.scaleX < 0;
  const wasListening = listening.has(img);
  setWrenPose(img, swimming ? "listen" : "walk", left);
  const stop = () => {
    if (!img.scene || liveStrides.get(img) !== stop) return;
    liveStrides.delete(img);
    if (!isWrenHurtPlaying(img)) {
      setWrenPose(img, pose, wasLeft);
      if (wasListening) listening.add(img);
    }
  };
  liveStrides.set(img, stop);
  return stop;
}

/** A speaker can hold Wren's gaze between lines. Explicit walks, carrying,
 * ducking and combat poses own their own facing and must never be replaced. */
export function listenToSpeaker(img: Phaser.GameObjects.Image, worldX: number | null): void {
  if (!img?.scene || isWrenHurtPlaying(img) || !img.scene.textures.exists(TEXTURE.listen)) return;
  if (worldX === null && !listening.has(img)) return;
  liveStrides.get(img)?.();
  finishPendingReaction(img);
  if (!canTurn(img)) return;
  const offset = worldX === null ? 0 : worldX - img.getWorldTransformMatrix().tx;
  if (Math.abs(offset) > 64) {
    setWrenPose(img, "listen", offset < 0);
    listening.add(img);
  } else if (listening.has(img)) {
    setWrenPose(img, "front");
  }
}

/** One small transfer of weight per key. No jumps, drift or staff on speech. */
export function bobWrenSprite(img: Phaser.GameObjects.Image): void {
  if (isWrenHurtPlaying(img) || reducedMotion(img.scene)) return;
  const restore = beginReaction(img);
  img.scene.tweens.add({
    targets: img,
    scaleY: img.scaleY * 0.989,
    duration: 74,
    yoyo: true,
    ease: "Sine.easeInOut",
    onComplete: restore,
  });
}

interface WrenGesture { faceLeft?: boolean; durationMs?: number; cast?: boolean }

function gesture(img: Phaser.GameObjects.Image, opts: WrenGesture, complete: boolean): void {
  if (isWrenHurtPlaying(img) || reducedMotion(img.scene)) return;
  const restore = beginReaction(img);
  const left = opts.faceLeft ?? img.scaleX < 0;
  const profile = img.scene.textures.exists(TEXTURE.listen);
  if (canTurn(img)) {
    if (opts.cast) applyWrenPose(img, "cast", left);
    else if (profile && opts.faceLeft !== undefined) applyWrenPose(img, "listen", left);
  }
  img.scene.tweens.add({
    targets: img,
    rotation: img.rotation + (left ? -1 : 1) * (complete ? .033 : .018),
    duration: opts.durationMs ?? (complete ? 190 : 125),
    yoyo: true,
    ease: "Sine.easeInOut",
    onComplete: restore,
  });
}

export function playWrenAction(img: Phaser.GameObjects.Image, opts: WrenGesture = {}): void {
  gesture(img, opts, true);
}

export function playWrenFocus(img: Phaser.GameObjects.Image, opts: WrenGesture = {}): void {
  gesture(img, opts, false);
}

/** True while the heavier hurt-pose reaction is holding the sprite. */
export function isWrenHurtPlaying(img: Phaser.GameObjects.Image): boolean {
  return Boolean(img.getData(HURT_TIMER_KEY));
}

/**
 * A readable enemy-hit reaction for combat stakes: switch into the painted hurt
 * pose, tint briefly, and jolt from the feet anchor before restoring whatever
 * pose/scale the scene had before. Distinct from flashWrenMiss(), which is only
 * per-keystroke typo feedback.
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

  liveStrides.get(img)?.();
  const restore = beginReaction(img);
  const originalScaleX = img.scaleX;
  const originalX = img.x;
  const originalY = img.y;
  const facingLeft = opts.faceLeft ?? originalScaleX < 0;

  if (!heldProps.has(img) && img.texture.key !== TEXTURE.carry) applyWrenPose(img, "hurt", facingLeft);
  catchActorLight(img, 0xff8661, facingLeft ? "left" : "right", reducedFlashes(scene) ? .16 : .78);
  syncWrenLighting(img);

  if (!reducedMotion(scene)) scene.tweens.add({
    targets: img,
    x: originalX + (opts.knockX ?? (facingLeft ? -10 : 10)),
    y: originalY + (opts.knockY ?? 6),
    duration: 95,
    yoyo: true,
    ease: "Sine.easeOut",
  });

  const timer = scene.time.delayedCall(opts.durationMs ?? 420, () => {
    if (restore()) opts.onComplete?.();
  });
  img.setData(HURT_TIMER_KEY, timer);
}

/**
 * Per-mistyped-keystroke feedback. A brief red-ember tint flash on Wren
 * (80ms) — visible enough that the player feels the typo land without
 * being punishing. Composes safely with the hurt-pose system; the tint
 * clears on its own timer and doesn't disturb the underlying texture.
 */
export function flashWrenMiss(img: Phaser.GameObjects.Image): void {
  if (isWrenHurtPlaying(img)) return;
  const release = catchActorLight(img, 0xff956c, "above", reducedFlashes(img.scene) ? .1 : .55);
  syncWrenLighting(img);
  img.scene.time.delayedCall(80, () => {
    if (!img.scene) return;
    release();
    syncWrenLighting(img);
  });
}
