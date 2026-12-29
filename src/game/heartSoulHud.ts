// Heart/Soul meters — hand-painted ember/gold gemstone pips floating cleanly
// over the world (no wireframe bezels or flat square bars).
//
// Heart (ember) reads accuracy. Soul (brass) reads speed. Both lerp toward
// their target each frame so values don't pop on every keystroke. Optional
// `onSustainedLowHeart` callback fires when Heart sits below LOW_HEART_THRESHOLD
// for LOW_HEART_HOLD_MS continuously — useful for triggering a tender Runa line.

import Phaser from "phaser";
import { PALETTE, PALETTE_HEX, SERIF } from "./palette";
import { cornerTicks, UI_HEX, UI_TEXTURES } from "./ui/uiTheme";

const PIP_COUNT = 8;
const PIP_W = 16;
const PIP_H = 12;
const PIP_GAP = 6;
const GEM_SIZE = 24;
const GEM_STEP = 26;
const ROW_GAP = 28;
const LABEL_GAP = 14;
const HUD_PADDING = 56;

const LERP_RATE = 0.08;

const LOW_HEART_THRESHOLD = 30;
const LOW_HEART_HOLD_MS = 3_000;
const LOW_HEART_COOLDOWN_MS = 30_000;

const PIP_EMPTY = 0x2a221d;
const PIP_OUTLINE = 0x0b0a0f;
const GEM_HEART_TINT = 0xf5845a;
const GEM_SOUL_TINT = 0xf5cc5c;
const GEM_EMPTY_TINT = 0x887968;

interface HudOptions {
  getHeart: () => number;
  getSoul: () => number;
  /** Set false in realms where Soul has no spendable keyboard action. */
  showSoul?: boolean;
  /** Current clean-streak combo. */
  getCombo?: () => number;
  /** True when the player has enough Soul banked to cast a spell. */
  getCastReady?: () => boolean;
  /** Fires once when the Soul/spell state transitions from not-ready to ready. */
  onCastReady?: () => void;
  onSustainedLowHeart?: () => void;
  console?: boolean;
  /** Right edge anchor for pip rows (e.g. inside the floating HUD margin). */
  anchor?: { x: number; y: number };
  /** Draw the HUD's own plate. Default true; set false when mounted by ConsoleBand. */
  plate?: boolean;
}

const COMBO_SHOW_MIN = 5;
const COMBO_HOT = 20;

type PipNode = Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;

export class HeartSoulHud {
  private readonly container: Phaser.GameObjects.Container;
  private readonly heartPips: PipNode[] = [];
  private readonly soulPips: PipNode[] = [];
  private readonly useGems: boolean;
  private readonly gemBaseScale: number;
  private currentHeart = 100;
  private currentSoul = 0;
  private heartTargetTier: number | null = null;
  private soulTargetTier: number | null = null;
  private lowHeartSinceMs: number | null = null;
  private lowHeartLastFiredMs = -Infinity;
  private castReadyLast = false;
  private soulLabel: Phaser.GameObjects.Text | null = null;
  private comboText: Phaser.GameObjects.Text | null = null;
  private comboTier = -1;
  private comboVisible = false;
  private pulseMs = 0;
  private readonly showSoul: boolean;
  private readonly updateHandler: (time: number, delta: number) => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly opts: HudOptions,
  ) {
    this.showSoul = opts.showSoul !== false;
    this.useGems = scene.textures.exists(UI_TEXTURES.hudMeterGem);
    const step = this.useGems ? GEM_STEP : PIP_W + PIP_GAP;
    const rowW = this.useGems
      ? (PIP_COUNT - 1) * GEM_STEP + GEM_SIZE
      : PIP_COUNT * PIP_W + (PIP_COUNT - 1) * PIP_GAP;
    const labelW = 56;
    const padX = 14;
    const padY = 10;
    const plateW = rowW + LABEL_GAP + labelW + padX * 2;
    const plateH = (this.showSoul ? ROW_GAP : 0) + (this.useGems ? GEM_SIZE : PIP_H) + padY * 2;
    const plateCenterY = this.showSoul ? ROW_GAP / 2 : 0;
    const heartRowY = this.showSoul ? 0 : 0;
    const x = opts.anchor?.x ?? scene.scale.width - HUD_PADDING;
    const y = opts.anchor?.y ?? HUD_PADDING;
    this.container = scene.add
      .container(x, y)
      .setScrollFactor(0)
      .setDepth(2000)
      .setAlpha(0);

    let gemScale = 1;
    if (this.useGems) {
      const frame = scene.textures.getFrame(UI_TEXTURES.hudMeterGem);
      const maxDim = Math.max(1, frame.width, frame.height);
      gemScale = GEM_SIZE / maxDim;
    }
    this.gemBaseScale = gemScale;

    if (opts.plate !== false) {
      const plateCenterX = padX - plateW / 2;
      const consoleStyle = opts.console === true;
      const plate = scene.add
        .rectangle(
          plateCenterX,
          plateCenterY,
          plateW,
          plateH,
          consoleStyle ? UI_HEX.panel : PALETTE_HEX.ink,
          consoleStyle ? 0.82 : 0.55,
        )
        .setStrokeStyle(
          consoleStyle ? 2 : 1,
          consoleStyle ? UI_HEX.brass : PALETTE_HEX.dim,
          consoleStyle ? 0.9 : 0.4,
        );
      this.container.add(plate);
      if (consoleStyle) {
        const ticks = cornerTicks(scene, plateW, plateH, { inset: 5, size: 8 });
        ticks.setPosition(plateCenterX, plateCenterY);
        this.container.add(ticks);
      }
    }

    const labelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: SERIF,
      fontStyle: "italic",
      fontSize: "17px",
      color: PALETTE.cream,
      stroke: "#0e0b08",
      strokeThickness: 4,
    };

    const heartLabel = scene.add
      .text(-rowW - LABEL_GAP, heartRowY, "heart", labelStyle)
      .setOrigin(1, 0.5);
    this.container.add(heartLabel);

    if (this.showSoul) {
      this.soulLabel = scene.add
        .text(-rowW - LABEL_GAP, ROW_GAP, "soul", labelStyle)
        .setOrigin(1, 0.5);
      this.container.add(this.soulLabel);
    }

    if (opts.getCombo) {
      this.comboText = scene.add
        .text(0, this.showSoul ? ROW_GAP + 22 : heartRowY + 22, "", {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "18px",
          color: PALETTE.brass,
          stroke: "#0e0b08",
          strokeThickness: 4,
        })
        .setOrigin(1, 0.5)
        .setAlpha(0);
      this.container.add(this.comboText);
    }

    for (let i = 0; i < PIP_COUNT; i++) {
      const px = this.useGems
        ? -rowW + GEM_SIZE / 2 + i * step
        : -rowW + i * step + PIP_W / 2;

      if (this.useGems) {
        const heart = scene.add
          .image(px, heartRowY, UI_TEXTURES.hudMeterGem)
          .setScale(this.gemBaseScale)
          .setTint(GEM_HEART_TINT);
        this.heartPips.push(heart);
        this.container.add(heart);

        if (this.showSoul) {
          const soul = scene.add
            .image(px, ROW_GAP, UI_TEXTURES.hudMeterGem)
            .setScale(this.gemBaseScale * 0.86)
            .setTint(GEM_EMPTY_TINT)
            .setAlpha(0.56);
          this.soulPips.push(soul);
          this.container.add(soul);
        }
      } else {
        const heart = scene.add
          .rectangle(px, heartRowY, PIP_W, PIP_H, PIP_EMPTY)
          .setStrokeStyle(1, PIP_OUTLINE, 0.8);
        this.heartPips.push(heart);
        this.container.add(heart);
        if (this.showSoul) {
          const soul = scene.add
            .rectangle(px, ROW_GAP, PIP_W, PIP_H, PIP_EMPTY)
            .setStrokeStyle(1, PIP_OUTLINE, 0.8);
          this.soulPips.push(soul);
          this.container.add(soul);
        }
      }
    }

    const baseY = this.container.y;
    this.container.setY(baseY + 6);
    scene.tweens.add({
      targets: this.container,
      alpha: 1,
      y: baseY,
      duration: 600,
      delay: 200,
      ease: "Sine.easeOut",
    });

    this.updateHandler = (_t: number, delta: number) => this.tick(delta);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.updateHandler);
    const onTeardown = (): void => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, onTeardown);
      scene.events.off(Phaser.Scenes.Events.DESTROY, onTeardown);
      this.destroy();
    };
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onTeardown);
    scene.events.once(Phaser.Scenes.Events.DESTROY, onTeardown);
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.updateHandler);
    this.container.destroy();
  }

  private tick(deltaMs: number): void {
    this.pulseMs += deltaMs;
    const heart = this.opts.getHeart();
    this.maybePulseRow("heart", heart);
    const t = 1 - Math.pow(1 - LERP_RATE, deltaMs / 16.67);
    this.currentHeart += (heart - this.currentHeart) * t;
    this.renderRow(this.heartPips, this.currentHeart, PALETTE_HEX.ember, GEM_HEART_TINT);
    if (this.opts.getCombo) this.tickCombo();
    if (this.showSoul) {
      const soul = this.opts.getSoul();
      this.maybePulseRow("soul", soul);
      this.currentSoul += (soul - this.currentSoul) * t;
      this.renderRow(this.soulPips, this.currentSoul, PALETTE_HEX.brass, GEM_SOUL_TINT);
      this.tickCastReady();
    }
    this.tickLowHeartWatcher(heart, deltaMs);
  }

  private maybePulseRow(kind: "heart" | "soul", value: number): void {
    const tier = meterTier(value);
    if (kind === "heart") {
      if (this.heartTargetTier !== null && tier !== this.heartTargetTier) {
        this.pulseRow(this.heartPips, PALETTE_HEX.ember);
      }
      this.heartTargetTier = tier;
      return;
    }
    if (this.soulTargetTier !== null && tier !== this.soulTargetTier) {
      this.pulseRow(this.soulPips, PALETTE_HEX.brass);
    }
    this.soulTargetTier = tier;
  }

  private pulseRow(pips: PipNode[], color: number): void {
    for (const pip of pips) {
      this.scene.tweens.killTweensOf(pip);
      if (pip instanceof Phaser.GameObjects.Image) {
        const targetS = pip.scaleX;
        this.scene.tweens.add({
          targets: pip,
          scaleX: targetS * 1.18,
          scaleY: targetS * 1.18,
          duration: 140,
          yoyo: true,
          ease: "Sine.easeOut",
        });
      } else {
        pip.setStrokeStyle(2, color, 0.95);
        pip.setScale(1.18);
        this.scene.tweens.add({
          targets: pip,
          scaleX: 1,
          scaleY: 1,
          duration: 240,
          ease: "Sine.easeOut",
          onComplete: () => pip.setStrokeStyle(1, PIP_OUTLINE, 0.8),
        });
      }
    }
  }

  private tickCombo(): void {
    if (!this.comboText) return;
    const combo = this.opts.getCombo?.() ?? 0;
    if (combo < COMBO_SHOW_MIN) {
      if (this.comboVisible) {
        this.comboVisible = false;
        this.scene.tweens.killTweensOf(this.comboText);
        this.scene.tweens.add({
          targets: this.comboText,
          alpha: 0,
          scale: 0.92,
          duration: 220,
          ease: "Sine.easeOut",
        });
      }
      this.comboTier = -1;
      return;
    }
    this.comboText.setText(`×${combo}`);
    this.comboText.setColor(combo >= COMBO_HOT ? PALETTE.ember : PALETTE.brass);
    const tier = comboTierOf(combo);
    if (!this.comboVisible) {
      this.comboVisible = true;
      this.comboTier = tier;
      this.scene.tweens.killTweensOf(this.comboText);
      this.comboText.setAlpha(0).setScale(1.2);
      this.scene.tweens.add({
        targets: this.comboText,
        alpha: 1,
        scale: 1,
        duration: 220,
        ease: "Sine.easeOut",
      });
      return;
    }
    if (tier > this.comboTier) {
      this.comboTier = tier;
      this.scene.tweens.killTweensOf(this.comboText);
      this.comboText.setAlpha(1).setScale(1.28);
      this.scene.tweens.add({
        targets: this.comboText,
        scale: 1,
        duration: 220,
        ease: "Sine.easeOut",
      });
    }
  }

  private tickCastReady(): void {
    if (!this.soulLabel || !this.opts.getCastReady) return;
    const ready = this.opts.getCastReady();
    if (ready && !this.castReadyLast) {
      this.pulseRow(this.soulPips, PALETTE_HEX.brass);
      this.opts.onCastReady?.();
    }
    this.castReadyLast = ready;
    if (ready) {
      const pulse = 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(this.pulseMs / 320));
      this.soulLabel.setColor(PALETTE.brass).setAlpha(pulse);
    } else {
      this.soulLabel.setColor(PALETTE.cream).setAlpha(1);
    }
  }

  private renderRow(
    pips: PipNode[],
    value: number,
    rectFill: number,
    gemTint: number,
  ): void {
    const filled = (value / 100) * PIP_COUNT;
    for (let i = 0; i < pips.length; i++) {
      const fillness = Math.max(0, Math.min(1, filled - i));
      const pip = pips[i]!;
      if (pip instanceof Phaser.GameObjects.Image) {
        if (fillness <= 0.02) {
          pip.setTint(GEM_EMPTY_TINT).setAlpha(0.56).setScale(this.gemBaseScale * 0.86);
        } else if (fillness >= 0.98) {
          pip.setTint(gemTint).setAlpha(1).setScale(this.gemBaseScale);
        } else {
          const s = this.gemBaseScale * (0.86 + 0.14 * fillness);
          pip.setTint(gemTint).setAlpha(0.45 + 0.55 * fillness).setScale(s);
        }
      } else {
        if (fillness <= 0) {
          pip.setFillStyle(PIP_EMPTY, 1);
        } else if (fillness >= 1) {
          pip.setFillStyle(rectFill, 1);
        } else {
          pip.setFillStyle(rectFill, fillness);
        }
      }
    }
  }

  private tickLowHeartWatcher(heartTarget: number, deltaMs: number): void {
    if (!this.opts.onSustainedLowHeart) return;
    const now = this.pulseMs;
    if (heartTarget >= LOW_HEART_THRESHOLD) {
      this.lowHeartSinceMs = null;
      return;
    }
    if (this.lowHeartSinceMs === null) {
      this.lowHeartSinceMs = now;
      return;
    }
    if (
      now - this.lowHeartSinceMs >= LOW_HEART_HOLD_MS &&
      now - this.lowHeartLastFiredMs >= LOW_HEART_COOLDOWN_MS
    ) {
      this.lowHeartLastFiredMs = now;
      this.lowHeartSinceMs = null;
      this.pulseRow(this.heartPips, PALETTE_HEX.ember);
      this.opts.onSustainedLowHeart();
    }
    void deltaMs;
  }
}

function comboTierOf(combo: number): number {
  if (combo >= 40) return 3;
  if (combo >= 20) return 2;
  if (combo >= 8) return 1;
  return 0;
}

function meterTier(value: number): number {
  return Math.max(0, Math.min(PIP_COUNT, Math.round((value / 100) * PIP_COUNT)));
}
