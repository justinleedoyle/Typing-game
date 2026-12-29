// Floating illustrated HUD layer — replaces the old solid full-width wood slab
// and wireframe boxes with handcrafted storybook corner widgets over full-bleed
// paintings:
//   • Bottom-left: circular speaker bust framed by hud-portrait-medallion.webp
//   • Left-mid: soft dark backing wash behind painted Heart/Soul gemstone pips
//   • Center-left: floating satchel relic medallions (or realm meter anchor)
//   • Bottom-right: compact cream-parchment objective scroll matching NarrationManager
//
// Keeps the exact public ConsoleBand API (bandTopY, metersAnchor, satchelAnchor,
// oneShotSlots, setPortrait, setObjective, showNotice, clearNotice) so all 6
// realms inherit the full-bleed floating storybook UI immediately.

import Phaser from "phaser";
import { SERIF } from "../palette";
import { RELICS } from "../relics";
import { satchelIconFor } from "./satchelIcons";
import { portraitKeyForSpeaker } from "../assets";
import { attachRelicTooltip } from "./relicTooltips";
import { CONSOLE_BAND_H } from "../stageLayout";
import { makeParchmentPlate, UI_CSS, UI_HEX, UI_TEXTURES } from "./uiTheme";

/** Footer reserve height in design px (game is 1080 tall). */
export const BAND_H = CONSOLE_BAND_H;
const DEPTH = 1400;

// ── layout (band-local: x = 0..width, y = 0..BAND_H) ──────────────────────────
const PORTRAIT_CX = 72;
const PORTRAIT_CY = BAND_H - 63;
const PORTRAIT_RADIUS = 31;
const PORTRAIT_MEDALLION_SIZE = 94;
const PORTRAIT_LABEL_Y = BAND_H - 15;
const PORTRAIT_LABEL_WRAP = 128;

// Meters (HeartSoulHud mounts right-aligned to METERS_RIGHT)
const METERS_RIGHT = 436;
const METERS_CY = BAND_H - 66;

// Satchel / realm-meter zone
const SATCHEL_X = 488;
const SATCHEL_LABEL_Y = BAND_H - 86;
const TILE = 38;
const TILE_GAP = 8;
const TILE_Y = BAND_H - 48;
const MAX_VISIBLE_SATCHEL_TILES = 8;
const SATCHEL_WAKE_DELAY_MS = 180;

// Answering keepsake (used by Great Battle when no passive row is shown)
const ANSWERING_KEEP_ICON_X = 524;
const ANSWERING_KEEP_TEXT_X = ANSWERING_KEEP_ICON_X + TILE / 2 + 14;
const ANSWERING_KEEP_TEXT_W = 240;
const ANSWERING_KEEP_LABEL_Y = BAND_H - 66;

// One-shot charge cards sit cleanly to the left of the bottom-right scroll
const ONESHOT_X0 = 930;
const ONESHOT_DX = 136;
const ONESHOT_Y = BAND_H - 52;

// Bottom-right cream parchment objective scroll matching NarrationManager
const OBJECTIVE_W = 590;
const OBJECTIVE_H = 60;
const OBJECTIVE_RIGHT_PAD = 24;
const OBJECTIVE_Y = BAND_H - 48;
const OBJECTIVE_TAB_H = 22;
const OBJECTIVE_FONT_SIZE = 18;
const OBJECTIVE_MIN_FONT_SIZE = 13;
const OBJECTIVE_MAX_TEXT_H = 44;

export interface ConsoleBandNoticeOptions {
  label?: string;
  itemId?: string;
  durationMs?: number;
}

export interface ConsoleBandOptions {
  portraitKey?: string;
  portraitName?: string;
  passiveIconIds?: readonly string[];
  maxOneShots?: number;
  satchelLabel?: string;
  showMeterShelf?: boolean;
  showAnsweringKeepsake?: boolean;
}

interface NoticeColors {
  tabText: string;
  inkColor: string;
  wakeColor: number;
}

function noticeColorsFor(label: string): NoticeColors {
  switch (label) {
    case "heart":
      return { tabText: "#ffb190", inkColor: "#5a1d10", wakeColor: UI_HEX.ember };
    case "spell":
    case "one-shot":
      return { tabText: "#f2d683", inkColor: "#3e2b0d", wakeColor: UI_HEX.brass };
    case "difficulty":
      return { tabText: "#e6dac0", inkColor: UI_CSS.ink, wakeColor: UI_HEX.parchmentDark };
    case "wind":
      return { tabText: "#c6e9ff", inkColor: "#143547", wakeColor: 0x7fd4ff };
    case "tether":
      return { tabText: "#d7d0ff", inkColor: "#241d46", wakeColor: 0xa296ff };
    case "relic":
    case "satchel":
      return { tabText: "#f0d48a", inkColor: UI_CSS.ink, wakeColor: UI_HEX.brass };
    default:
      return { tabText: "#ecd59d", inkColor: UI_CSS.ink, wakeColor: UI_HEX.brass };
  }
}

export class ConsoleBand {
  /** World Y of the bottom floating HUD reserve top edge. */
  readonly bandTopY: number;
  /** Absolute screen anchor for the HeartSoulHud (right-aligned, plate off). */
  readonly metersAnchor: { x: number; y: number };
  /** Absolute screen slots for one-shot charge cards, left → right. */
  readonly oneShotSlots: { x: number; y: number }[] = [];
  /** Absolute screen anchor for the satchel / realm-meter cluster. */
  readonly satchelAnchor: { x: number; y: number };

  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private readonly portraitMaskGraphics: Phaser.GameObjects.Graphics;
  private readonly portraitMask: Phaser.Display.Masks.GeometryMask;
  private medallionFrame?: Phaser.GameObjects.Image;
  private objectiveContainer!: Phaser.GameObjects.Container;
  private objectiveTab!: Phaser.GameObjects.Graphics;
  private objectiveLabel!: Phaser.GameObjects.Text;
  private objectiveText!: Phaser.GameObjects.Text;
  private objectiveTextMaxWidth = OBJECTIVE_W - 54;
  private objectiveCenterX = 0;
  private objectiveValue = "";
  private renderedReadoutKey = "";
  private noticeActive = false;
  private noticeTimer: Phaser.Time.TimerEvent | null = null;
  private portraitImage?: Phaser.GameObjects.Image;
  private portraitFallback?: Phaser.GameObjects.Text;
  private portraitLabel?: Phaser.GameObjects.Text;
  private renderedPortraitKey = "";
  private portraitInitialized = false;
  private readonly satchelIconTiles = new Map<string, Phaser.GameObjects.Container>();
  private answeringKeepsakeLabel?: Phaser.GameObjects.Text;
  private answeringKeepsakeName?: Phaser.GameObjects.Text;
  private answeringKeepsakeIcon?: Phaser.GameObjects.Container;
  private answeringKeepsakeItemId = "";

  constructor(scene: Phaser.Scene, opts: ConsoleBandOptions = {}) {
    this.scene = scene;
    const W = scene.scale.width;
    const top = scene.scale.height - BAND_H;
    this.bandTopY = top;

    this.container = scene.add
      .container(0, top)
      .setScrollFactor(0)
      .setDepth(DEPTH);

    // Circular screen-space geometry mask for the speaker bust inside the medallion.
    this.portraitMaskGraphics = scene.make.graphics({ x: 0, y: 0 });
    this.portraitMaskGraphics.fillStyle(0xffffff, 1);
    this.portraitMaskGraphics.fillCircle(PORTRAIT_CX, top + PORTRAIT_CY, PORTRAIT_RADIUS);
    this.portraitMask = this.portraitMaskGraphics.createGeometryMask();

    const maxOneShots = Math.max(0, opts.maxOneShots ?? 3);
    const passiveIconIds = opts.passiveIconIds ?? [];
    const satchelLabel = opts.satchelLabel ?? "satchel";

    this.drawBackdropVignette(scene, W, opts.showMeterShelf ?? true);
    this.drawPortraitMedallionBase(scene);
    this.setPortrait(opts.portraitKey, opts.portraitName);
    this.drawSatchel(scene, passiveIconIds, satchelLabel);
    if (opts.showAnsweringKeepsake) this.drawAnsweringKeepsake(scene);
    this.drawObjectiveScroll(scene, W);

    this.satchelAnchor = { x: SATCHEL_X, y: top + TILE_Y };
    this.metersAnchor = { x: METERS_RIGHT, y: top + METERS_CY };
    for (let i = 0; i < maxOneShots; i++) {
      this.oneShotSlots.push({ x: ONESHOT_X0 + i * ONESHOT_DX, y: top + ONESHOT_Y });
    }

    const onTeardown = (): void => {
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onTeardown);
      scene.events.off(Phaser.Scenes.Events.DESTROY, onTeardown);
      this.destroy();
    };
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onTeardown);
    scene.events.once(Phaser.Scenes.Events.DESTROY, onTeardown);
  }

  setObjective(text: string): void {
    const trimmed = text.trim();
    this.objectiveValue = trimmed;
    if (this.noticeActive) return;
    this.renderObjective("task", trimmed);
  }

  showNotice(text: string, opts: ConsoleBandNoticeOptions = {}): void {
    const trimmed = text.trim();
    if (trimmed.length === 0) return;
    const label = opts.label ?? "satchel";
    const colors = noticeColorsFor(label);
    this.noticeTimer?.remove(false);
    this.noticeActive = true;
    this.renderObjective(label, trimmed, colors);
    this.playNoticeSatchelWake(label, opts.itemId);
    this.noticeTimer = this.scene.time.delayedCall(opts.durationMs ?? 1900, () => {
      this.noticeActive = false;
      this.noticeTimer = null;
      this.clearAnsweringKeepsake();
      this.renderObjective("task", this.objectiveValue);
    });
  }

  clearNotice(): void {
    this.noticeTimer?.remove(false);
    this.noticeTimer = null;
    this.noticeActive = false;
    this.clearAnsweringKeepsake();
    this.renderObjective("task", this.objectiveValue);
  }

  private renderObjective(
    label: string,
    text: string,
    colors: { tabText?: string; inkColor?: string } = {},
  ): void {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      this.objectiveContainer.setVisible(false);
      this.renderedReadoutKey = "";
      return;
    }
    const readoutKey = [label, trimmed, colors.tabText ?? "", colors.inkColor ?? ""].join("\n");
    const changed = readoutKey !== this.renderedReadoutKey;
    if (!changed && this.objectiveContainer.visible) return;

    this.objectiveLabel.setText(label);
    this.objectiveLabel.setColor(colors.tabText ?? "#ecd59d");
    this.drawObjectiveTab(label);
    this.objectiveText.setColor(colors.inkColor ?? UI_CSS.ink);
    this.fitObjectiveText(trimmed);
    this.objectiveContainer.setVisible(true);
    this.scene.tweens.killTweensOf(this.objectiveContainer);
    this.objectiveContainer.setAlpha(0.84);
    this.scene.tweens.add({
      targets: this.objectiveContainer,
      alpha: 1,
      duration: 200,
      ease: "Sine.easeOut",
    });
    if (changed && label !== "task") this.playReadoutWake(label);
    this.renderedReadoutKey = readoutKey;
  }

  private drawObjectiveTab(label: string): void {
    const tabW = Math.max(66, Math.round(label.length * 8.5 + 28));
    const tabX = -OBJECTIVE_W / 2 + 18;
    const tabY = -OBJECTIVE_H / 2 - OBJECTIVE_TAB_H + 6;
    this.objectiveTab.clear();
    this.objectiveTab.fillStyle(0x211912, 0.96);
    this.objectiveTab.fillRoundedRect(tabX, tabY, tabW, OBJECTIVE_TAB_H, { tl: 6, tr: 6, bl: 2, br: 2 });
    this.objectiveTab.lineStyle(1.2, UI_HEX.brass, 0.78);
    this.objectiveTab.strokeRoundedRect(tabX, tabY, tabW, OBJECTIVE_TAB_H, { tl: 6, tr: 6, bl: 2, br: 2 });
    this.objectiveLabel.setPosition(tabX + tabW / 2, tabY + OBJECTIVE_TAB_H / 2 - 1);
  }

  private fitObjectiveText(text: string): void {
    this.objectiveText.setFontSize(OBJECTIVE_FONT_SIZE);
    this.objectiveText.setText(text);
    for (
      let fontSize = OBJECTIVE_FONT_SIZE;
      fontSize > OBJECTIVE_MIN_FONT_SIZE && !this.objectiveTextFits();
      fontSize -= 1
    ) {
      this.objectiveText.setFontSize(fontSize - 1);
    }
    if (this.objectiveTextFits()) return;

    let lo = 0;
    let hi = text.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      this.objectiveText.setText(`${text.slice(0, mid).trimEnd()}…`);
      if (this.objectiveTextFits()) lo = mid;
      else hi = mid - 1;
    }
    this.objectiveText.setText(`${text.slice(0, lo).trimEnd()}…`);
  }

  private objectiveTextFits(): boolean {
    return (
      this.objectiveText.height <= OBJECTIVE_MAX_TEXT_H &&
      this.objectiveText.width <= this.objectiveTextMaxWidth
    );
  }

  private destroy(): void {
    this.noticeTimer?.remove(false);
    this.noticeTimer = null;
    this.portraitMask.destroy();
    this.portraitMaskGraphics.destroy();
    if (this.container.active) this.container.destroy();
  }

  setPortrait(textureKey?: string, name?: string): void {
    const trimmedName = name?.trim() ?? "";
    const bustKey = portraitKeyForSpeaker(this.scene, trimmedName);
    const resolvedTextureKey =
      bustKey ??
      (textureKey && this.scene.textures.exists(textureKey) ? textureKey : "");
    const portraitKey = `${resolvedTextureKey}\n${trimmedName}`;
    if (this.portraitInitialized && portraitKey === this.renderedPortraitKey) {
      return;
    }

    this.portraitImage?.destroy();
    this.portraitImage = undefined;
    this.portraitFallback?.destroy();
    this.portraitFallback = undefined;

    if (resolvedTextureKey) {
      const img = this.scene.add.image(PORTRAIT_CX, PORTRAIT_CY, resolvedTextureKey);
      if (img.height > img.width * 1.45) {
        const cropH = Math.round(img.height * 0.56);
        img.setCrop(0, 0, img.width, cropH);
        const fit = Math.max((PORTRAIT_RADIUS * 2.18) / img.width, (PORTRAIT_RADIUS * 2.18) / cropH);
        img.setScale(fit * 0.96).setY(PORTRAIT_CY + Math.round((img.height - cropH) * fit * 0.44));
        img.setMask(this.portraitMask);
        this.container.add(img);
        this.portraitImage = img;
        img.setAlpha(0.84);
        this.scene.tweens.add({
          targets: img,
          alpha: 1,
          scaleX: fit,
          scaleY: fit,
          duration: 160,
          ease: "Sine.easeOut",
        });
      } else {
        const fit = Math.max(
          (PORTRAIT_RADIUS * 2.15) / img.width,
          (PORTRAIT_RADIUS * 2.15) / img.height,
        );
        img.setScale(fit * 0.96);
        img.setMask(this.portraitMask);
        this.container.add(img);
        this.portraitImage = img;
        img.setAlpha(0.84);
        this.scene.tweens.add({
          targets: img,
          alpha: 1,
          scaleX: fit,
          scaleY: fit,
          duration: 160,
          ease: "Sine.easeOut",
        });
      }
    } else if (trimmedName.length > 0) {
      const fallback = this.scene.add
        .text(PORTRAIT_CX, PORTRAIT_CY - 1, this.fallbackPortraitText(trimmedName), {
          fontFamily: SERIF,
          fontSize: trimmedName === "Again" ? "18px" : "24px",
          fontStyle: "italic",
          color: trimmedName === "Again" ? "#d4b8ff" : "#e8dcc0",
          align: "center",
        })
        .setOrigin(0.5)
        .setAlpha(0.88);
      this.container.add(fallback);
      this.portraitFallback = fallback;
    }

    if (this.medallionFrame) {
      this.container.bringToTop(this.medallionFrame);
    }

    if (!this.portraitLabel) {
      this.portraitLabel = this.scene.add
        .text(PORTRAIT_CX, PORTRAIT_LABEL_Y, "", {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "14px",
          color: "#f0e3c4",
          stroke: "#0d0a08",
          strokeThickness: 4,
          align: "center",
          wordWrap: { width: PORTRAIT_LABEL_WRAP },
        })
        .setOrigin(0.5);
      this.container.add(this.portraitLabel);
    }
    this.portraitLabel.setText(this.formatPortraitName(trimmedName));
    if (this.portraitFallback) this.container.bringToTop(this.portraitFallback);
    this.container.bringToTop(this.portraitLabel);
    if (this.portraitInitialized) this.playPortraitWake();
    this.portraitInitialized = true;
    this.renderedPortraitKey = portraitKey;
  }

  private formatPortraitName(name: string): string {
    if (name.length <= 14) return name;
    return `${name.slice(0, 12).trimEnd()}…`;
  }

  private fallbackPortraitText(name: string): string {
    if (name === "Again") return "Again";
    return name
      .split(/[\s-]+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }

  private drawBackdropVignette(
    scene: Phaser.Scene,
    W: number,
    showMeterShelf: boolean,
  ): void {
    const g = scene.add.graphics();
    // Soft full-width bottom atmospheric vignette so paintings bleed all the way
    // to y=1080 with zero hard horizontal bar edge or wireframe lines.
    const strips = 10;
    const stripH = BAND_H / strips;
    for (let i = 0; i < strips; i++) {
      const frac = (i + 1) / strips;
      g.fillStyle(0x090b12, frac * frac * 0.42);
      g.fillRect(0, i * stripH, W, stripH + 1);
    }
    // Soft feathered dark walnut wash behind Heart/Soul gem rows (no border stroke!)
    if (showMeterShelf) {
      g.fillStyle(0x110d0a, 0.28);
      g.fillRoundedRect(122, BAND_H - 96, 336, 76, 38);
      g.fillStyle(0x110d0a, 0.36);
      g.fillRoundedRect(132, BAND_H - 90, 316, 64, 32);
    }
    this.container.add(g);
  }

  private drawPortraitMedallionBase(scene: Phaser.Scene): void {
    const disc = scene.add.graphics();
    // Soft drop glow behind medallion
    disc.fillStyle(0x08070a, 0.42);
    disc.fillCircle(PORTRAIT_CX, PORTRAIT_CY + 3, PORTRAIT_MEDALLION_SIZE * 0.47);
    disc.fillStyle(0x14100c, 0.94);
    disc.fillCircle(PORTRAIT_CX, PORTRAIT_CY, PORTRAIT_RADIUS + 3);
    this.container.add(disc);

    if (scene.textures.exists(UI_TEXTURES.hudPortraitMedallion)) {
      this.medallionFrame = scene.add
        .image(PORTRAIT_CX, PORTRAIT_CY, UI_TEXTURES.hudPortraitMedallion)
        .setDisplaySize(PORTRAIT_MEDALLION_SIZE, PORTRAIT_MEDALLION_SIZE);
      this.container.add(this.medallionFrame);
    } else {
      const ring = scene.add.graphics();
      ring.lineStyle(4, UI_HEX.brass, 0.92);
      ring.strokeCircle(PORTRAIT_CX, PORTRAIT_CY, PORTRAIT_RADIUS + 2);
      this.container.add(ring);
    }
  }

  private playPortraitWake(): void {
    const halo = this.scene.add
      .graphics()
      .setPosition(PORTRAIT_CX, PORTRAIT_CY)
      .setAlpha(0.55);
    halo.lineStyle(3, UI_HEX.brass, 0.72);
    halo.strokeCircle(0, 0, PORTRAIT_MEDALLION_SIZE * 0.44);
    this.container.add(halo);
    this.scene.tweens.add({
      targets: halo,
      alpha: 0,
      scaleX: 1.15,
      scaleY: 1.15,
      duration: 380,
      ease: "Sine.easeOut",
      onComplete: () => halo.destroy(),
    });
  }

  private drawSatchel(
    scene: Phaser.Scene,
    passiveIconIds: readonly string[],
    labelText: string,
  ): void {
    const drawable = passiveIconIds.filter((id) => {
      const icon = satchelIconFor(id);
      return icon !== null && scene.textures.exists(icon.key);
    });
    const visibleDrawable = drawable.slice(0, MAX_VISIBLE_SATCHEL_TILES);
    const overflowCount = drawable.length - visibleDrawable.length;
    const displayedCount = visibleDrawable.length + (overflowCount > 0 ? 1 : 0);

    if (displayedCount > 0) {
      const rowW = displayedCount * TILE + Math.max(0, displayedCount - 1) * TILE_GAP;
      const wash = scene.add.graphics();
      wash.fillStyle(0x110d0a, 0.30);
      wash.fillRoundedRect(SATCHEL_X - 18, BAND_H - 92, rowW + 36, 72, 34);
      this.container.add(wash);
    }

    const trimmedLabel = labelText.trim();
    if (trimmedLabel !== "" && (trimmedLabel !== "satchel" || displayedCount > 0)) {
      const label = scene.add
        .text(SATCHEL_X, SATCHEL_LABEL_Y, labelText, {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "15px",
          color: "#e6d8b9",
          stroke: "#0e0b08",
          strokeThickness: 4,
        })
        .setOrigin(0, 0.5);
      this.container.add(label);
    }

    visibleDrawable.forEach((id, i) => {
      const x = SATCHEL_X + i * (TILE + TILE_GAP) + TILE / 2;
      const iconContainer = scene.add
        .container(x, TILE_Y)
        .setAlpha(0)
        .setScale(0.9);
      const disc = scene.add.graphics();
      disc.fillStyle(0x18130d, 0.88);
      disc.fillCircle(0, 0, TILE / 2 + 1);
      disc.lineStyle(1.6, UI_HEX.brass, 0.68);
      disc.strokeCircle(0, 0, TILE / 2 + 1);
      iconContainer.add(disc);

      const icon = satchelIconFor(id)!;
      const img = scene.add.image(0, 0, icon.key);
      img.setScale(Math.min((TILE - 8) / img.width, (TILE - 8) / img.height));
      iconContainer.add(img);

      const hit = scene.add
        .rectangle(0, 0, TILE, TILE, 0, 0)
        .setInteractive({ useHandCursor: true });
      iconContainer.add(hit);
      attachRelicTooltip(
        scene,
        hit,
        id,
        x,
        this.bandTopY + TILE_Y - TILE / 2,
        { align: "top", depth: 2300 },
      );
      this.container.add(iconContainer);
      this.satchelIconTiles.set(id, iconContainer);

      scene.tweens.add({
        targets: iconContainer,
        alpha: 1,
        scaleX: 1,
        scaleY: 1,
        delay: SATCHEL_WAKE_DELAY_MS + i * 55,
        duration: 220,
        ease: "Sine.easeOut",
      });
    });

    if (overflowCount > 0) {
      const x = SATCHEL_X + visibleDrawable.length * (TILE + TILE_GAP) + TILE / 2;
      const overflowContainer = scene.add
        .container(x, TILE_Y)
        .setAlpha(0)
        .setScale(0.9);
      const disc = scene.add.graphics();
      disc.fillStyle(0x18130d, 0.88);
      disc.fillCircle(0, 0, TILE / 2 + 1);
      disc.lineStyle(1.6, UI_HEX.brass, 0.68);
      disc.strokeCircle(0, 0, TILE / 2 + 1);
      overflowContainer.add(disc);
      overflowContainer.add(
        scene.add
          .text(0, 0, `+${overflowCount}`, {
            fontFamily: SERIF,
            fontSize: "14px",
            color: UI_CSS.cream,
          })
          .setOrigin(0.5),
      );
      this.container.add(overflowContainer);
      scene.tweens.add({
        targets: overflowContainer,
        alpha: 1,
        scaleX: 1,
        scaleY: 1,
        delay: SATCHEL_WAKE_DELAY_MS + visibleDrawable.length * 55,
        duration: 220,
        ease: "Sine.easeOut",
      });
    }
  }

  private drawAnsweringKeepsake(scene: Phaser.Scene): void {
    this.answeringKeepsakeLabel = scene.add
      .text(ANSWERING_KEEP_TEXT_X, ANSWERING_KEEP_LABEL_Y, "answering", {
        fontFamily: SERIF,
        fontStyle: "italic",
        fontSize: "13px",
        color: "#e6d8b9",
        stroke: "#0e0b08",
        strokeThickness: 4,
      })
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.answeringKeepsakeName = scene.add
      .text(ANSWERING_KEEP_TEXT_X, TILE_Y + 4, "", {
        fontFamily: SERIF,
        fontSize: "15px",
        color: "#f8eed6",
        stroke: "#0e0b08",
        strokeThickness: 4,
        wordWrap: { width: ANSWERING_KEEP_TEXT_W },
      })
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.container.add(this.answeringKeepsakeLabel);
    this.container.add(this.answeringKeepsakeName);
  }

  private playNoticeSatchelWake(label: string, itemId?: string): void {
    if (itemId) {
      const tile = this.satchelIconTiles.get(itemId);
      if (tile) {
        this.playSatchelTileWake(tile);
        return;
      }
      if (this.showAnsweringKeepsake(itemId)) return;
    }
    if (label === "relic" || label === "satchel") {
      this.satchelIconTiles.forEach((tile) => this.playSatchelTileWake(tile));
    }
  }

  private showAnsweringKeepsake(itemId?: string): boolean {
    if (!itemId || !this.answeringKeepsakeLabel || !this.answeringKeepsakeName) {
      return false;
    }
    const icon = satchelIconFor(itemId);
    if (!icon || !this.scene.textures.exists(icon.key)) return false;

    if (this.answeringKeepsakeItemId !== itemId) {
      this.answeringKeepsakeIcon?.destroy();
      const iconContainer = this.scene.add
        .container(ANSWERING_KEEP_ICON_X, TILE_Y)
        .setAlpha(0.92);
      const disc = this.scene.add.graphics();
      disc.fillStyle(0x18130d, 0.9);
      disc.fillCircle(0, 0, TILE / 2 + 1);
      disc.lineStyle(1.6, UI_HEX.brass, 0.72);
      disc.strokeCircle(0, 0, TILE / 2 + 1);
      iconContainer.add(disc);
      const image = this.scene.add.image(0, 0, icon.key);
      image.setScale(Math.min((TILE - 8) / image.width, (TILE - 8) / image.height));
      iconContainer.add(image);
      this.container.add(iconContainer);
      this.answeringKeepsakeIcon = iconContainer;
      this.answeringKeepsakeItemId = itemId;
      this.answeringKeepsakeLabel.setVisible(true);
      this.answeringKeepsakeName
        .setText(RELICS[itemId]?.name ?? itemId)
        .setVisible(true)
        .setAlpha(0.92);
      this.scene.tweens.add({
        targets: [iconContainer, this.answeringKeepsakeName],
        alpha: 1,
        duration: 160,
        ease: "Sine.easeOut",
      });
    }

    if (this.answeringKeepsakeIcon) this.playSatchelTileWake(this.answeringKeepsakeIcon);
    return true;
  }

  private clearAnsweringKeepsake(): void {
    this.answeringKeepsakeIcon?.destroy();
    this.answeringKeepsakeIcon = undefined;
    this.answeringKeepsakeItemId = "";
    this.answeringKeepsakeLabel?.setVisible(false);
    this.answeringKeepsakeName?.setText("").setVisible(false);
  }

  private playSatchelTileWake(tile: Phaser.GameObjects.Container): void {
    const halo = this.scene.add
      .graphics()
      .setPosition(tile.x, tile.y)
      .setAlpha(0.7);
    halo.lineStyle(2, UI_HEX.brass, 0.65);
    halo.strokeCircle(0, 0, TILE / 2 + 6);
    this.container.add(halo);
    this.container.bringToTop(tile);
    this.scene.tweens.add({
      targets: halo,
      alpha: 0,
      scaleX: 1.24,
      scaleY: 1.24,
      duration: 380,
      ease: "Sine.easeOut",
      onComplete: () => halo.destroy(),
    });
  }

  private drawObjectiveScroll(scene: Phaser.Scene, W: number): void {
    this.objectiveCenterX = W - OBJECTIVE_RIGHT_PAD - OBJECTIVE_W / 2;
    this.objectiveTextMaxWidth = OBJECTIVE_W - 54;
    this.objectiveContainer = scene.add
      .container(this.objectiveCenterX, OBJECTIVE_Y)
      .setVisible(false);

    const shadow = scene.add.graphics();
    shadow.fillStyle(0x060508, 0.42);
    shadow.fillRoundedRect(-OBJECTIVE_W / 2 + 3, -OBJECTIVE_H / 2 + 5, OBJECTIVE_W, OBJECTIVE_H, 10);
    this.objectiveContainer.add(shadow);

    const scroll = makeParchmentPlate(scene, OBJECTIVE_W, OBJECTIVE_H, { alpha: 0.96 });
    this.objectiveContainer.add(scroll);

    this.objectiveTab = scene.add.graphics();
    this.objectiveContainer.add(this.objectiveTab);

    this.objectiveLabel = scene.add
      .text(0, 0, "task", {
        fontFamily: SERIF,
        fontSize: "13px",
        fontStyle: "italic",
        color: "#ecd59d",
      })
      .setOrigin(0.5);
    this.objectiveContainer.add(this.objectiveLabel);

    this.objectiveText = scene.add
      .text(0, 3, "", {
        fontFamily: SERIF,
        fontSize: `${OBJECTIVE_FONT_SIZE}px`,
        color: UI_CSS.ink,
        align: "center",
        wordWrap: { width: this.objectiveTextMaxWidth },
      })
      .setOrigin(0.5);
    this.objectiveContainer.add(this.objectiveText);

    this.drawObjectiveTab("task");
    this.container.add(this.objectiveContainer);
  }

  private playReadoutWake(label: string): void {
    const color = noticeColorsFor(label).wakeColor;
    const halo = this.scene.add
      .graphics()
      .setPosition(this.objectiveCenterX, OBJECTIVE_Y)
      .setAlpha(0.52);
    halo.lineStyle(2.5, color, 0.6);
    halo.strokeRoundedRect(-OBJECTIVE_W / 2 - 4, -OBJECTIVE_H / 2 - 4, OBJECTIVE_W + 8, OBJECTIVE_H + 8, 12);
    this.container.add(halo);
    this.container.bringToTop(this.objectiveContainer);
    this.scene.tweens.add({
      targets: halo,
      alpha: 0,
      scaleX: 1.03,
      scaleY: 1.08,
      duration: 420,
      ease: "Sine.easeOut",
      onComplete: () => halo.destroy(),
    });
  }
}
