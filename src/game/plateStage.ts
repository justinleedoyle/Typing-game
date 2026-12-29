// Reusable multi-plate chapter backdrop controller.
//
// Each realm journey moves left-to-right across full-bleed painted chapter
// plates instead of popping props onto one static wallpaper. Oversized 1.07x
// framing gives generous horizontal parallax room as Wren walks across a plate,
// and page-turn crossfades gently glide the old plate left while the new plate
// glides in from the right.

import Phaser from "phaser";
import { getActiveAccessibility } from "./accessibility";

export interface PlateTransitionOptions {
  /** Called halfway through the crossfade — ideal for clearing old plate props
   *  and staging the new plate's landmarks. */
  onMidpoint?: () => void;
  /** Called after the crossfade finishes. */
  onComplete?: () => void;
  durationMs?: number;
  /** Optional subtle ambient gust tint (e.g. frost blue in Winter). */
  accentColor?: number;
  /** Optional vertical crop bias (0 = centered, positive shifts painting up). */
  offsetY?: number;
}

export class PlateStage {
  private activePlate: Phaser.GameObjects.Image;
  private activeBaseScale: number;
  private activeOffsetY: number;
  private targetParallaxX = 0;
  private currentParallaxX = 0;
  private transitioning = false;
  private readonly updateHandler: (_t: number, delta: number) => void;
  private readonly depth: number;

  constructor(
    private readonly scene: Phaser.Scene,
    initialTextureKey: string,
    opts: { depth?: number; offsetY?: number } = {},
  ) {
    this.depth = opts.depth ?? -100;
    this.activeOffsetY = opts.offsetY ?? 18;
    const { img, scale } = this.createPlateImage(initialTextureKey, this.activeOffsetY);
    this.activePlate = img;
    this.activeBaseScale = scale;

    this.updateHandler = (_t, delta) => this.tickParallax(delta);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.updateHandler);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    scene.events.once(Phaser.Scenes.Events.DESTROY, () => this.destroy());
  }

  private createPlateImage(textureKey: string, offsetY: number): {
    img: Phaser.GameObjects.Image;
    scale: number;
  } {
    const W = this.scene.scale.width;
    const H = this.scene.scale.height;
    const frame = this.scene.textures.getFrame(textureKey);
    const scale = Math.max(W / Math.max(1, frame.width), H / Math.max(1, frame.height)) * 1.07;
    const img = this.scene.add
      .image(W / 2, H / 2 - offsetY, textureKey)
      .setOrigin(0.5, 0.5)
      .setScale(scale)
      .setDepth(this.depth);
    return { img, scale };
  }

  /** Shift background parallax opposite Wren's horizontal travel (±34px max). */
  setParallaxForActorX(actorX: number): void {
    const W = this.scene.scale.width;
    const norm = Math.max(-1, Math.min(1, (actorX - W / 2) / (W / 2)));
    this.targetParallaxX = -norm * 34;
  }

  private tickParallax(deltaMs: number): void {
    if (this.transitioning || !this.activePlate?.scene) return;
    const reduced = getActiveAccessibility().reducedMotion;
    const desired = reduced ? 0 : this.targetParallaxX;
    const t = reduced ? 1 : 1 - Math.pow(0.88, deltaMs / 16.67);
    this.currentParallaxX += (desired - this.currentParallaxX) * t;
    this.activePlate.x = this.scene.scale.width / 2 + this.currentParallaxX;
    this.activePlate.y = this.scene.scale.height / 2 - this.activeOffsetY;
    this.activePlate.setScale(this.activeBaseScale);
  }

  /** Crossfade smoothly to a new painted chapter plate with horizontal drift. */
  transitionTo(textureKey: string, opts: PlateTransitionOptions = {}): void {
    if (!this.scene.textures.exists(textureKey)) {
      opts.onMidpoint?.();
      opts.onComplete?.();
      return;
    }
    this.transitioning = true;
    const reduced = getActiveAccessibility().reducedMotion;
    const duration = reduced ? 220 : (opts.durationMs ?? 760);
    const W = this.scene.scale.width;
    const H = this.scene.scale.height;
    const oldPlate = this.activePlate;
    const nextOffsetY = opts.offsetY ?? this.activeOffsetY;
    const { img: nextPlate, scale: nextScale } = this.createPlateImage(textureKey, nextOffsetY);
    nextPlate.setDepth(this.depth + 0.2).setAlpha(0);
    if (!reduced) nextPlate.x = W / 2 + 44;

    this.activePlate = nextPlate;
    this.activeBaseScale = nextScale;
    this.activeOffsetY = nextOffsetY;
    this.currentParallaxX = reduced ? 0 : 44;
    this.targetParallaxX = 0;

    // Subtle atmospheric gust wash during page turn
    if (opts.accentColor !== undefined && !reduced) {
      const wash = this.scene.add
        .graphics()
        .setDepth(this.depth + 2)
        .setAlpha(0);
      wash.fillStyle(opts.accentColor, 0.14);
      wash.fillRect(0, 0, W, H);
      this.scene.tweens.add({
        targets: wash,
        alpha: { from: 0, to: 1 },
        duration: duration * 0.42,
        yoyo: true,
        ease: "Sine.easeInOut",
        onComplete: () => wash.destroy(),
      });
    }

    let midpointFired = false;
    this.scene.time.delayedCall(Math.round(duration * 0.46), () => {
      if (midpointFired) return;
      midpointFired = true;
      opts.onMidpoint?.();
    });

    this.scene.tweens.killTweensOf(oldPlate);
    this.scene.tweens.add({
      targets: oldPlate,
      alpha: 0,
      x: reduced ? oldPlate.x : oldPlate.x - 44,
      duration,
      ease: "Sine.easeInOut",
      onComplete: () => oldPlate.destroy(),
    });

    this.scene.tweens.add({
      targets: nextPlate,
      alpha: 1,
      x: W / 2,
      duration,
      ease: "Sine.easeInOut",
      onComplete: () => {
        nextPlate.setDepth(this.depth);
        this.transitioning = false;
        this.currentParallaxX = 0;
        if (!midpointFired) {
          midpointFired = true;
          opts.onMidpoint?.();
        }
        opts.onComplete?.();
      },
    });
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.updateHandler);
  }
}
