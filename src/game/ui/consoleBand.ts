// The console band — the crafted bottom zone that gives the game's chrome a home
// instead of floating it on the painting (the TTT two-zone composition: world up
// top, a dark-wood-and-brass console along the bottom). It draws the band surface
// + the static furniture (speaker portrait nook, "satchel" label, dividers,
// passive relic icon tiles) and exposes anchors for the live bits the scene owns:
//   • metersAnchor — where to mount the HeartSoulHud (plate off; the band IS the plate)
//   • oneShotSlots — where the OneShotInvoker drops its charge cards
//
// Everything is screen-space (scrollFactor 0). All positions are named constants
// so the near-completion feel-tuning pass can nudge them from one place.

import Phaser from "phaser";
import { SERIF } from "../palette";
import { RELICS } from "../relics";
import { satchelIconFor } from "./satchelIcons";
import { portraitKeyForSpeaker } from "../assets";
import { attachRelicTooltip } from "./relicTooltips";
import { CONSOLE_BAND_H } from "../stageLayout";
import { UI_HEX, UI_TEXTURES } from "./uiTheme";

/** Band height in design px (game is 1080 tall) — sleek compact bottom console. */
export const BAND_H = CONSOLE_BAND_H;
const DEPTH = 1400;

// ── layout (band-local: x = 0..width, y = 0..BAND_H) ──────────────────────────
const MID_Y = BAND_H / 2;
const SHELF_TOP = 36;
const SHELF_H = 94;
const PAD = 22;
// Portrait nook (single-line label below, never clips outside BAND_H)
const PORTRAIT_W = 64;
const PORTRAIT_H = 72;
const PORTRAIT_CX = 58;
const PORTRAIT_CY = 76;
const PORTRAIT_LABEL_Y = 130;
const PORTRAIT_LABEL_WRAP = 104;
// Meters slot (HeartSoulHud mounts right-aligned to METERS_RIGHT)
const METERS_RIGHT = 428;
const METERS_CY = 70;
// Satchel / realm-meter zone (cleanly below the ~32px brass top rail)
const DIVIDER_X = 460;
const SATCHEL_X = 484;
const SATCHEL_LABEL_Y = 48;
const TILE = 34;
const TILE_GAP = 7;
const TILE_Y = 90;
const MAX_VISIBLE_SATCHEL_TILES = 8;
const SATCHEL_SHELF_FULL_W = 392;
const SATCHEL_SHELF_MIN_W = 138;
const SATCHEL_SHELF_CONTENT_PAD_W = 28;
const SATCHEL_WAKE_DELAY_MS = 180;
const BAND_ENTRY_WAKE_DELAY_MS = 90;
// A single, temporary keepsake answer lives beside (rather than inside) the
// satchel row, so a scene can retain its own meter in the same shelf.
const ANSWERING_KEEP_ICON_X = SATCHEL_X + 68;
const ANSWERING_KEEP_TEXT_X = ANSWERING_KEEP_ICON_X + TILE / 2 + 14;
const ANSWERING_KEEP_TEXT_W = 240;
const ANSWERING_KEEP_LABEL_Y = 58;
// One-shot card slots (compact 64px cards above objective strip)
const ONESHOT_X0 = 1005;
const ONESHOT_DX = 218;
const ONESHOT_Y = 68;
// Right-hand objective readout ledger: full-height carved plaque when no
// one-shots occupy the right side, or sleek bottom strip underneath cards.
const OBJECTIVE_X = 910;
const OBJECTIVE_RIGHT_PAD = 24;
const OBJECTIVE_COMPACT_Y = 122;
const OBJECTIVE_COMPACT_H = 30;
const OBJECTIVE_FULL_Y = SHELF_TOP + SHELF_H / 2;
const OBJECTIVE_FULL_H = SHELF_H;
const OBJECTIVE_LABEL_X = 18;
const OBJECTIVE_TEXT_X = 116;
const OBJECTIVE_FONT_SIZE = 19;
const OBJECTIVE_COMPACT_FONT_SIZE = 15;
const OBJECTIVE_MIN_FONT_SIZE = 13;
const OBJECTIVE_MAX_TEXT_H = 54;
const OBJECTIVE_COMPACT_MAX_TEXT_H = 22;

export interface ConsoleBandNoticeOptions {
  /** Small label at the left of the strip, e.g. "satchel" or "relic". */
  label?: string;
  /** Relic/companion id to pulse when its visible satchel tile is present. */
  itemId?: string;
  /** How long the notice owns the strip before the task line returns. */
  durationMs?: number;
}

export interface ConsoleBandOptions {
  /** Texture key for the speaker portrait shown in the nook (optional). */
  portraitKey?: string;
  /** Name shown under the portrait. */
  portraitName?: string;
  /** Relic/companion ids drawn as "always on" satchel icon tiles. */
  passiveIconIds?: readonly string[];
  /** How many one-shot card slots to reserve (default 3). */
  maxOneShots?: number;
  /** Label over the satchel zone (default "satchel"). A realm with no satchel but
   *  its own bottom meter (Winter's candles, Bell's breath) docks that meter at
   *  `satchelAnchor` and relabels the zone. */
  satchelLabel?: string;
  /** Draw the left meter shelf. Disable only for scenes with no meter HUD. */
  showMeterShelf?: boolean;
  /** Show one temporary icon/name for the keepsake answering a notice item. */
  showAnsweringKeepsake?: boolean;
}

interface NoticeColors {
  labelColor: string;
  textColor: string;
  wakeColor: number;
}

function noticeColorsFor(label: string): NoticeColors {
  switch (label) {
    case "heart":
      return {
        labelColor: "#d6754a",
        textColor: "#ffe0cf",
        wakeColor: UI_HEX.ember,
      };
    case "spell":
    case "one-shot":
      return {
        labelColor: "#d7b965",
        textColor: "#fff1c9",
        wakeColor: UI_HEX.brass,
      };
    case "difficulty":
      return {
        labelColor: "#d8c8a3",
        textColor: "#f3ead2",
        wakeColor: UI_HEX.parchment,
      };
    case "task":
      return {
        labelColor: "#a59b89",
        textColor: "#f3ead2",
        wakeColor: UI_HEX.brass,
      };
    default:
      return {
        labelColor: "#d7b965",
        textColor: "#fff1c9",
        wakeColor: UI_HEX.parchment,
      };
  }
}

function displayedSatchelTileCount(
  scene: Phaser.Scene,
  iconIds: readonly string[],
): number {
  const drawableCount = iconIds.filter((id) => {
    const icon = satchelIconFor(id);
    return icon !== null && scene.textures.exists(icon.key);
  }).length;
  const visibleCount = Math.min(drawableCount, MAX_VISIBLE_SATCHEL_TILES);
  const overflowCount = drawableCount - visibleCount;
  return visibleCount + (overflowCount > 0 ? 1 : 0);
}

function satchelShelfWidthFor(displayedCount: number, labelText: string): number {
  const trimmedLabel = labelText.trim();
  if (trimmedLabel === "") return SATCHEL_SHELF_FULL_W;
  if (trimmedLabel === "satchel" && displayedCount === 0) return 0;
  const rowW =
    displayedCount > 0
      ? displayedCount * TILE + Math.max(0, displayedCount - 1) * TILE_GAP
      : 0;
  return Math.min(
    SATCHEL_SHELF_FULL_W,
    Math.max(SATCHEL_SHELF_MIN_W, rowW + SATCHEL_SHELF_CONTENT_PAD_W),
  );
}

export class ConsoleBand {
  /** World Y of the band's top edge — scenes keep the action above this. */
  readonly bandTopY: number;
  /** Absolute screen anchor for the HeartSoulHud (right-aligned, plate off). */
  readonly metersAnchor: { x: number; y: number };
  /** Absolute screen slots for one-shot charge cards, left → right. */
  readonly oneShotSlots: { x: number; y: number }[] = [];
  /** Absolute screen anchor for the satchel zone's content row — where a realm
   *  with no satchel docks its own meter (Winter candles, Bell breath). */
  readonly satchelAnchor: { x: number; y: number };
  private readonly scene: Phaser.Scene;
  private readonly container: Phaser.GameObjects.Container;
  private objectiveContainer!: Phaser.GameObjects.Container;
  private objectiveLabel!: Phaser.GameObjects.Text;
  private objectiveText!: Phaser.GameObjects.Text;
  private bandWidth = 0;
  private objectiveWidth = 0;
  private objectiveHeight = OBJECTIVE_FULL_H;
  private objectiveY = OBJECTIVE_FULL_Y;
  private objectiveCompact = false;
  private objectiveTextMaxWidth = 0;
  private objectiveValue = "";
  private renderedReadoutKey = "";
  private noticeActive = false;
  private noticeTimer: Phaser.Time.TimerEvent | null = null;
  private portraitImage?: Phaser.GameObjects.Image;
  private portraitFallback?: Phaser.GameObjects.Text;
  private portraitLabel?: Phaser.GameObjects.Text;
  private renderedPortraitKey = "";
  private portraitInitialized = false;
  private satchelTileCount = 0;
  private satchelShelfWidth = SATCHEL_SHELF_FULL_W;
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

    const maxOneShots = Math.max(0, opts.maxOneShots ?? 3);
    this.objectiveCompact = maxOneShots > 0;
    this.objectiveY = this.objectiveCompact ? OBJECTIVE_COMPACT_Y : OBJECTIVE_FULL_Y;
    this.objectiveHeight = this.objectiveCompact ? OBJECTIVE_COMPACT_H : OBJECTIVE_FULL_H;
    const passiveIconIds = opts.passiveIconIds ?? [];
    const satchelLabel = opts.satchelLabel ?? "satchel";
    this.satchelShelfWidth = satchelShelfWidthFor(
      displayedSatchelTileCount(scene, passiveIconIds),
      satchelLabel,
    );

    this.drawSurface(scene, W, opts.showMeterShelf ?? true, this.satchelShelfWidth);
    this.drawPortraitFrame(scene);
    this.setPortrait(opts.portraitKey, opts.portraitName);
    this.drawSatchel(scene, passiveIconIds, satchelLabel);
    if (opts.showAnsweringKeepsake) this.drawAnsweringKeepsake(scene);
    this.drawObjectiveReadout(scene, W);
    this.playBandEntryWake();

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

  /** Small persistent "what now" line inside the console band. It keeps wave,
   *  fork, and boss instructions in UI chrome instead of relying entirely on
   *  fast narration cards. */
  setObjective(text: string): void {
    const trimmed = text.trim();
    this.objectiveValue = trimmed;
    if (this.noticeActive) return;
    this.renderObjective("task", trimmed);
  }

  /** Temporary system/readout line in the same bottom strip as the task. This is
   *  for satchel/relic feedback that should not interrupt the narration card:
   *  loadout wakeups, one-shot ready/spent cues, and similar game-state notices.
   *  When it expires, the previous persistent task line is restored. */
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

  /** Immediately clear any active temporary notice (e.g. after removeAllEvents). */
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
    colors: { labelColor?: string; textColor?: string } = {},
  ): void {
    const trimmed = text.trim();
    if (trimmed.length === 0) {
      this.objectiveContainer.setVisible(false);
      this.renderedReadoutKey = "";
      return;
    }
    const readoutKey = [
      label,
      trimmed,
      colors.labelColor ?? "",
      colors.textColor ?? "",
    ].join("\n");
    const changed = readoutKey !== this.renderedReadoutKey;
    if (!changed && this.objectiveContainer.visible) return;
    this.objectiveLabel.setText(label);
    this.objectiveLabel.setColor(colors.labelColor ?? "#a59b89");
    this.objectiveText.setColor(colors.textColor ?? "#f3ead2");
    this.fitObjectiveText(trimmed);
    this.objectiveContainer.setVisible(true);
    this.scene.tweens.killTweensOf(this.objectiveContainer);
    this.objectiveContainer.setAlpha(0.78);
    this.scene.tweens.add({
      targets: this.objectiveContainer,
      alpha: 1,
      duration: 220,
      ease: "Sine.easeOut",
    });
    if (changed) this.playReadoutWake(label);
    this.renderedReadoutKey = readoutKey;
  }

  private fitObjectiveText(text: string): void {
    const startFont = this.objectiveCompact ? OBJECTIVE_COMPACT_FONT_SIZE : OBJECTIVE_FONT_SIZE;
    this.objectiveText.setFontSize(startFont);
    this.objectiveText.setText(text);
    for (
      let fontSize = startFont;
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
      this.objectiveText.setText(`${text.slice(0, mid).trimEnd()}...`);
      if (this.objectiveTextFits()) lo = mid;
      else hi = mid - 1;
    }
    this.objectiveText.setText(`${text.slice(0, lo).trimEnd()}...`);
  }

  private objectiveTextFits(): boolean {
    const maxH = this.objectiveCompact ? OBJECTIVE_COMPACT_MAX_TEXT_H : OBJECTIVE_MAX_TEXT_H;
    return (
      this.objectiveText.height <= maxH &&
      this.objectiveText.width <= this.objectiveTextMaxWidth
    );
  }

  private destroy(): void {
    this.noticeTimer?.remove(false);
    this.noticeTimer = null;
    if (this.container.active) this.container.destroy();
  }

  /** Swap the speaker portrait in the left nook. Scenes call this from the
   *  narration speaker hook so the band does not keep showing Runa while an
   *  in-world NPC is speaking. Passing no key (or an unloaded key) falls back
   *  to an intentional monogram inside the frame instead of an empty box. */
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
      // Tall full-body fallback sprites (e.g. Lantern-Lighter) frame face/shoulders cleanly.
      if (img.height > img.width * 1.45) {
        const cropH = Math.round(img.height * 0.56);
        img.setCrop(0, 0, img.width, cropH);
        const fit = Math.min((PORTRAIT_W - 8) / img.width, (PORTRAIT_H - 8) / cropH);
        img.setScale(fit * 0.96).setY(PORTRAIT_CY + Math.round((img.height - cropH) * fit * 0.5));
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
        const fit = Math.min(
          (PORTRAIT_W - 8) / img.width,
          (PORTRAIT_H - 8) / img.height,
        );
        img.setScale(fit * 0.96);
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
      const fallbackText = this.fallbackPortraitText(trimmedName);
      const fallback = this.scene.add
        .text(PORTRAIT_CX, PORTRAIT_CY - 2, fallbackText, {
          fontFamily: SERIF,
          fontSize: this.fallbackPortraitFontSize(trimmedName),
          fontStyle: "italic",
          color: this.fallbackPortraitColor(trimmedName),
          align: "center",
          wordWrap: { width: PORTRAIT_W - 10 },
        })
        .setOrigin(0.5)
        .setAlpha(0.68);
      fallback.setScale(0.94);
      this.container.add(fallback);
      this.portraitFallback = fallback;
      this.scene.tweens.add({
        targets: fallback,
        alpha: 0.9,
        scaleX: 1,
        scaleY: 1,
        duration: 160,
        ease: "Sine.easeOut",
      });
    }

    if (!this.portraitLabel) {
      this.portraitLabel = this.scene.add
        .text(PORTRAIT_CX, PORTRAIT_LABEL_Y, "", {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "13px",
          color: "#b4a792",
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

  private initialsForName(name: string): string {
    const parts = name.split(/[\s-]+/).filter(Boolean);
    const initials = parts.map((part) => part[0]).join("").slice(0, 2);
    return initials.toUpperCase();
  }

  private fallbackPortraitText(name: string): string {
    if (name === "Again") return "Again";
    return this.initialsForName(name);
  }

  private fallbackPortraitFontSize(name: string): string {
    if (name === "Again") return "22px";
    return "28px";
  }

  private fallbackPortraitColor(name: string): string {
    if (name === "Again") return "#d4b8ff";
    return "#e8dcc0";
  }

  private drawSurface(
    scene: Phaser.Scene,
    W: number,
    showMeterShelf: boolean,
    satchelShelfW: number,
  ): void {
    this.bandWidth = W;
    const showSatchelShelf = satchelShelfW > 0;
    const g = scene.add.graphics();
    // Soft cast shadow rising onto the world, so the band reads as foreground.
    g.fillStyle(0x000000, 0.32);
    g.fillRect(0, -14, W, 14);
    // Wood body (painted walnut texture when loaded; procedural fallback otherwise).
    if (scene.textures.exists(UI_TEXTURES.consoleWood)) {
      const wood = scene.add
        .image(W / 2, BAND_H / 2, UI_TEXTURES.consoleWood)
        .setDisplaySize(W, BAND_H);
      this.container.add(wood);
      // Soft ambient edge shadow + shelf recesses over the painted wood.
      g.fillStyle(0x0b0806, 0.34);
      g.fillRect(0, BAND_H - 28, W, 28);
    } else {
      g.fillStyle(0x2c2218, 1);
      g.fillRect(0, 0, W, BAND_H);
      g.fillStyle(0x241b12, 1);
      g.fillRect(0, MID_Y, W, MID_Y);
      g.lineStyle(1, 0x6e5a36, 0.12);
      for (let y = 24; y < BAND_H - 18; y += 31) {
        const inset = y % 62 === 24 ? 34 : 58;
        g.beginPath();
        g.moveTo(inset, y);
        g.lineTo(W - inset, y + 3);
        g.strokePath();
      }
      g.fillStyle(UI_HEX.brass, 1);
      g.fillRect(0, 0, W, 3);
      g.fillStyle(0x5a4a2c, 0.7);
      g.fillRect(0, 3, W, 2);
    }
    // Quiet carved furniture recesses behind meters and satchel icons.
    g.fillStyle(0x0f0c08, 0.36);
    if (showMeterShelf) {
      g.fillRoundedRect(114, SHELF_TOP, 330, SHELF_H, 10);
    }
    if (showSatchelShelf) {
      g.fillRoundedRect(SATCHEL_X - 18, SHELF_TOP, satchelShelfW, SHELF_H, 10);
    }
    g.lineStyle(1.2, UI_HEX.frame, 0.48);
    if (showMeterShelf) {
      g.strokeRoundedRect(114, SHELF_TOP, 330, SHELF_H, 10);
    }
    if (showSatchelShelf) {
      g.strokeRoundedRect(SATCHEL_X - 18, SHELF_TOP, satchelShelfW, SHELF_H, 10);
    }
    g.lineStyle(1, UI_HEX.brass, 0.24);
    g.beginPath();
    if (showMeterShelf) {
      g.moveTo(134, SHELF_TOP + 22);
      g.lineTo(426, SHELF_TOP + 22);
    }
    if (showSatchelShelf) {
      g.moveTo(SATCHEL_X, SHELF_TOP + 22);
      g.lineTo(SATCHEL_X + Math.max(0, satchelShelfW - 36), SHELF_TOP + 22);
    }
    g.strokePath();
    this.container.add(g);

    // Brass corner brackets at the band's top corners.
    const b = scene.add.graphics();
    b.lineStyle(2, UI_HEX.brass, 0.9);
    const s = 12, m = 10;
    b.beginPath(); b.moveTo(m, m + s); b.lineTo(m, m); b.lineTo(m + s, m); b.strokePath();
    b.beginPath(); b.moveTo(W - m - s, m); b.lineTo(W - m, m); b.lineTo(W - m, m + s); b.strokePath();
    this.container.add(b);
  }

  private playBandEntryWake(): void {
    const rail = this.scene.add.graphics().setAlpha(0);
    rail.fillStyle(UI_HEX.brass, 0.3);
    rail.fillRect(0, 0, this.bandWidth, 3);
    rail.fillStyle(UI_HEX.brass, 0.08);
    rail.fillRect(0, 3, this.bandWidth, 16);
    rail.lineStyle(1, UI_HEX.parchment, 0.2);
    rail.beginPath();
    rail.moveTo(PAD, MID_Y + 12);
    rail.lineTo(this.bandWidth - PAD, MID_Y + 12);
    rail.strokePath();
    this.container.add(rail);

    const brackets = this.scene.add.graphics().setAlpha(0);
    brackets.lineStyle(2, UI_HEX.brass, 0.56);
    const size = 16;
    const inset = 10;
    brackets.beginPath();
    brackets.moveTo(inset, inset + size);
    brackets.lineTo(inset, inset);
    brackets.lineTo(inset + size, inset);
    brackets.strokePath();
    brackets.beginPath();
    brackets.moveTo(this.bandWidth - inset - size, inset);
    brackets.lineTo(this.bandWidth - inset, inset);
    brackets.lineTo(this.bandWidth - inset, inset + size);
    brackets.strokePath();
    this.container.add(brackets);

    this.scene.tweens.add({
      targets: [rail, brackets],
      alpha: { from: 0.72, to: 0 },
      delay: BAND_ENTRY_WAKE_DELAY_MS,
      duration: 680,
      ease: "Sine.easeOut",
      onComplete: () => {
        rail.destroy();
        brackets.destroy();
      },
    });
  }

  private drawPortraitFrame(scene: Phaser.Scene): void {
    const x = PORTRAIT_CX, y = PORTRAIT_CY;
    const frame = scene.add.graphics();
    frame.fillStyle(0x0f0c08, 1);
    frame.fillRoundedRect(x - PORTRAIT_W / 2, y - PORTRAIT_H / 2, PORTRAIT_W, PORTRAIT_H, 7);
    frame.lineStyle(2, UI_HEX.brass, 0.9);
    frame.strokeRoundedRect(x - PORTRAIT_W / 2, y - PORTRAIT_H / 2, PORTRAIT_W, PORTRAIT_H, 7);
    this.container.add(frame);
  }

  private playPortraitWake(): void {
    const x = PORTRAIT_CX;
    const y = PORTRAIT_CY;
    const frame = this.scene.add.graphics().setPosition(x, y).setAlpha(0.68);
    frame.lineStyle(2, UI_HEX.brass, 0.64);
    frame.strokeRoundedRect(
      -PORTRAIT_W / 2 - 4,
      -PORTRAIT_H / 2 - 4,
      PORTRAIT_W + 8,
      PORTRAIT_H + 8,
      9,
    );
    frame.lineStyle(1, UI_HEX.parchment, 0.28);
    frame.strokeRoundedRect(
      -PORTRAIT_W / 2 + 5,
      -PORTRAIT_H / 2 + 5,
      PORTRAIT_W - 10,
      PORTRAIT_H - 10,
      5,
    );
    frame.fillStyle(UI_HEX.brass, 0.08);
    frame.fillRoundedRect(
      -PORTRAIT_W / 2 - 2,
      -PORTRAIT_H / 2 - 2,
      PORTRAIT_W + 4,
      PORTRAIT_H + 4,
      8,
    );
    this.container.add(frame);
    if (this.portraitImage) this.container.bringToTop(this.portraitImage);
    if (this.portraitFallback) this.container.bringToTop(this.portraitFallback);
    if (this.portraitLabel) this.container.bringToTop(this.portraitLabel);

    this.scene.tweens.add({
      targets: frame,
      alpha: 0,
      scaleX: 1.04,
      scaleY: 1.035,
      duration: 320,
      ease: "Sine.easeOut",
      onComplete: () => frame.destroy(),
    });
  }

  private drawSatchel(
    scene: Phaser.Scene,
    iconIds: readonly string[],
    labelText: string,
  ): void {
    this.satchelIconTiles.clear();
    const divider = scene.add.graphics();
    divider.fillStyle(0x6e5a36, 0.45);
    divider.fillRect(DIVIDER_X, PAD, 1, BAND_H - PAD * 2);
    this.container.add(divider);

    // Only relics with a loadable icon get a tile — no empty boxes for an id
    // whose art is missing or not yet preloaded; the row stays contiguous.
    const drawable = iconIds.filter((id) => {
      const icon = satchelIconFor(id);
      return icon !== null && scene.textures.exists(icon.key);
    });
    const visibleDrawable = drawable.slice(0, MAX_VISIBLE_SATCHEL_TILES);
    const overflowCount = drawable.length - visibleDrawable.length;
    const displayedCount = visibleDrawable.length + (overflowCount > 0 ? 1 : 0);
    this.satchelTileCount = displayedCount;
    const trimmedLabel = labelText.trim();
    if (trimmedLabel !== "" && (trimmedLabel !== "satchel" || displayedCount > 0)) {
      const label = scene.add
        .text(SATCHEL_X, SATCHEL_LABEL_Y, labelText, {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "15px",
          color: "#a59b89",
        })
        .setOrigin(0, 0.5);
      this.container.add(label);
    }
    if (displayedCount > 0) {
      this.playSatchelRowWake(displayedCount);
    }
    visibleDrawable.forEach((id, i) => {
      const x = SATCHEL_X + i * (TILE + TILE_GAP);
      const iconContainer = scene.add
        .container(x + TILE / 2, TILE_Y)
        .setAlpha(0)
        .setScale(0.92);
      const tile = scene.add.graphics();
      tile.fillStyle(0x0f0c08, 1);
      tile.fillRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 5);
      tile.lineStyle(1, UI_HEX.frame, 0.9);
      tile.strokeRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 5);
      iconContainer.add(tile);

      const icon = satchelIconFor(id)!;
      const img = scene.add.image(0, 0, icon.key);
      img.setScale(Math.min((TILE - 6) / img.width, (TILE - 6) / img.height));
      iconContainer.add(img);
      const hit = scene.add
        .rectangle(0, 0, TILE, TILE, 0, 0)
        .setInteractive({ useHandCursor: true });
      iconContainer.add(hit);
      attachRelicTooltip(
        scene,
        hit,
        id,
        x + TILE / 2,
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
        delay: SATCHEL_WAKE_DELAY_MS + i * 65,
        duration: 220,
        ease: "Sine.easeOut",
      });
    });
    if (overflowCount > 0) {
      const i = visibleDrawable.length;
      const x = SATCHEL_X + i * (TILE + TILE_GAP);
      const overflowContainer = scene.add
        .container(x + TILE / 2, TILE_Y)
        .setAlpha(0)
        .setScale(0.92);
      const tile = scene.add.graphics();
      tile.fillStyle(0x0f0c08, 1);
      tile.fillRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 5);
      tile.lineStyle(1, UI_HEX.brass, 0.95);
      tile.strokeRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 5);
      tile.fillStyle(UI_HEX.brass, 0.1);
      tile.fillRoundedRect(-TILE / 2 + 3, -TILE / 2 + 3, TILE - 6, TILE - 6, 4);
      overflowContainer.add(tile);

      const count = scene.add
        .text(0, 0, `+${overflowCount}`, {
          fontFamily: SERIF,
          fontStyle: "italic",
          fontSize: "17px",
          color: "#f3ead2",
          align: "center",
        })
        .setOrigin(0.5);
      overflowContainer.add(count);
      this.container.add(overflowContainer);

      scene.tweens.add({
        targets: overflowContainer,
        alpha: 1,
        scaleX: 1,
        scaleY: 1,
        delay: SATCHEL_WAKE_DELAY_MS + i * 65,
        duration: 220,
        ease: "Sine.easeOut",
      });
    }
  }

  /** A scene with a sparse satchel shelf can opt into one momentary keepsake
   *  answer without rendering an empty row of passive tiles. */
  private drawAnsweringKeepsake(scene: Phaser.Scene): void {
    this.answeringKeepsakeLabel = scene.add
      .text(ANSWERING_KEEP_TEXT_X, ANSWERING_KEEP_LABEL_Y, "answering", {
        fontFamily: SERIF,
        fontStyle: "italic",
        fontSize: "12px",
        color: "#a59b89",
      })
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.answeringKeepsakeName = scene.add
      .text(ANSWERING_KEEP_TEXT_X, TILE_Y, "", {
        fontFamily: SERIF,
        fontSize: "12px",
        color: "#f3ead2",
        wordWrap: { width: ANSWERING_KEEP_TEXT_W },
      })
      .setFixedSize(ANSWERING_KEEP_TEXT_W, TILE + 6)
      .setOrigin(0, 0.5)
      .setVisible(false);
    this.container.add(this.answeringKeepsakeLabel);
    this.container.add(this.answeringKeepsakeName);
  }

  private playSatchelRowWake(count: number): void {
    const rowW = count * TILE + Math.max(0, count - 1) * TILE_GAP;
    const w = rowW + 16;
    const h = TILE + 16;
    const wake = this.scene.add
      .graphics()
      .setPosition(SATCHEL_X + rowW / 2, TILE_Y)
      .setAlpha(0);
    wake.fillStyle(UI_HEX.brass, 0.08);
    wake.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    wake.lineStyle(1, UI_HEX.brass, 0.36);
    wake.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    wake.lineStyle(1, UI_HEX.parchment, 0.22);
    wake.beginPath();
    wake.moveTo(-rowW / 2, TILE / 2 + 10);
    wake.lineTo(rowW / 2, TILE / 2 + 10);
    wake.strokePath();
    this.container.add(wake);

    this.scene.tweens.add({
      targets: wake,
      alpha: { from: 0.54, to: 0 },
      scaleX: 1.02,
      duration: 640,
      delay: SATCHEL_WAKE_DELAY_MS,
      ease: "Sine.easeOut",
      onComplete: () => wake.destroy(),
    });
  }

  private playNoticeSatchelWake(label: string, itemId?: string): void {
    if (this.showAnsweringKeepsake(itemId)) return;
    this.clearAnsweringKeepsake();
    const tile = itemId ? this.satchelIconTiles.get(itemId) : undefined;
    if (tile) {
      this.playSatchelTileWake(tile);
      return;
    }
    if (!itemId && !["satchel", "relic", "companion", "ally"].includes(label)) return;
    const hasTiles = this.satchelTileCount > 0;
    const rowW = hasTiles
      ? this.satchelTileCount * TILE + Math.max(0, this.satchelTileCount - 1) * TILE_GAP
      : Math.max(TILE, this.satchelShelfWidth - 20);
    const w = rowW + 20;
    const h = TILE + 20;
    const wake = this.scene.add
      .graphics()
      .setPosition(SATCHEL_X + rowW / 2, TILE_Y)
      .setAlpha(0);
    wake.fillStyle(UI_HEX.brass, hasTiles ? 0.075 : 0.045);
    wake.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    wake.lineStyle(1, UI_HEX.brass, hasTiles ? 0.4 : 0.24);
    wake.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    wake.lineStyle(1, UI_HEX.parchment, hasTiles ? 0.2 : 0.12);
    wake.beginPath();
    wake.moveTo(-rowW / 2, TILE / 2 + 16);
    wake.lineTo(rowW / 2, TILE / 2 + 16);
    wake.strokePath();
    this.container.add(wake);

    this.scene.tweens.add({
      targets: wake,
      alpha: { from: 0.64, to: 0 },
      scaleX: 1.018,
      scaleY: 1.05,
      duration: 540,
      ease: "Sine.easeOut",
      onComplete: () => wake.destroy(),
    });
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
        .setAlpha(0.88);
      const tile = this.scene.add.graphics();
      tile.fillStyle(0x0f0c08, 1);
      tile.fillRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 5);
      tile.lineStyle(1, UI_HEX.frame, 0.9);
      tile.strokeRoundedRect(-TILE / 2, -TILE / 2, TILE, TILE, 5);
      iconContainer.add(tile);

      const image = this.scene.add.image(0, 0, icon.key);
      image.setScale(Math.min((TILE - 6) / image.width, (TILE - 6) / image.height));
      iconContainer.add(image);
      this.container.add(iconContainer);
      this.answeringKeepsakeIcon = iconContainer;
      this.answeringKeepsakeItemId = itemId;
      this.answeringKeepsakeLabel.setVisible(true);
      this.answeringKeepsakeName
        .setText(RELICS[itemId]?.name ?? itemId)
        .setVisible(true)
        .setAlpha(0.72);
      this.scene.tweens.add({
        targets: [iconContainer, this.answeringKeepsakeName],
        alpha: 1,
        duration: 160,
        ease: "Sine.easeOut",
      });
    }

    const keepsake = this.answeringKeepsakeIcon;
    if (!keepsake) return false;
    this.playSatchelTileWake(keepsake);
    this.container.bringToTop(this.answeringKeepsakeLabel);
    this.container.bringToTop(this.answeringKeepsakeName);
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
    const wake = this.scene.add
      .graphics()
      .setPosition(tile.x, tile.y)
      .setAlpha(0);
    wake.fillStyle(UI_HEX.brass, 0.12);
    wake.fillRoundedRect(
      -TILE / 2 - 8,
      -TILE / 2 - 8,
      TILE + 16,
      TILE + 16,
      8,
    );
    wake.lineStyle(2, UI_HEX.brass, 0.58);
    wake.strokeRoundedRect(
      -TILE / 2 - 8,
      -TILE / 2 - 8,
      TILE + 16,
      TILE + 16,
      8,
    );
    wake.lineStyle(1, UI_HEX.parchment, 0.24);
    wake.strokeRoundedRect(
      -TILE / 2 + 4,
      -TILE / 2 + 4,
      TILE - 8,
      TILE - 8,
      4,
    );
    this.container.add(wake);
    this.container.bringToTop(tile);

    this.scene.tweens.add({
      targets: wake,
      alpha: { from: 0.72, to: 0 },
      scaleX: 1.12,
      scaleY: 1.12,
      duration: 420,
      ease: "Sine.easeOut",
      onComplete: () => wake.destroy(),
    });
    this.scene.tweens.killTweensOf(tile);
    tile.setScale(1);
    this.scene.tweens.add({
      targets: tile,
      scaleX: 1.08,
      scaleY: 1.08,
      duration: 120,
      yoyo: true,
      ease: "Sine.easeOut",
    });
  }

  private drawObjectiveReadout(scene: Phaser.Scene, W: number): void {
    const width = Math.max(620, W - OBJECTIVE_X - OBJECTIVE_RIGHT_PAD);
    this.objectiveWidth = width;
    this.objectiveTextMaxWidth = width - OBJECTIVE_TEXT_X - 24;
    this.objectiveContainer = scene.add
      .container(OBJECTIVE_X, this.objectiveY)
      .setVisible(false);

    const bg = scene.add.graphics();
    bg.fillStyle(0x0f0c08, this.objectiveCompact ? 0.56 : 0.42);
    bg.fillRoundedRect(0, -this.objectiveHeight / 2, width, this.objectiveHeight, this.objectiveCompact ? 7 : 10);
    bg.lineStyle(1.2, UI_HEX.frame, this.objectiveCompact ? 0.72 : 0.58);
    bg.strokeRoundedRect(0, -this.objectiveHeight / 2, width, this.objectiveHeight, this.objectiveCompact ? 7 : 10);
    if (!this.objectiveCompact) {
      bg.lineStyle(1, UI_HEX.brass, 0.22);
      bg.lineBetween(18, -this.objectiveHeight / 2 + 22, width - 18, -this.objectiveHeight / 2 + 22);
      const t = 10, m = 7;
      bg.lineStyle(1.5, UI_HEX.brass, 0.52);
      bg.beginPath(); bg.moveTo(m, -this.objectiveHeight / 2 + m + t); bg.lineTo(m, -this.objectiveHeight / 2 + m); bg.lineTo(m + t, -this.objectiveHeight / 2 + m); bg.strokePath();
      bg.beginPath(); bg.moveTo(width - m - t, -this.objectiveHeight / 2 + m); bg.lineTo(width - m, -this.objectiveHeight / 2 + m); bg.lineTo(width - m, -this.objectiveHeight / 2 + m + t); bg.strokePath();
      bg.beginPath(); bg.moveTo(m, this.objectiveHeight / 2 - m - t); bg.lineTo(m, this.objectiveHeight / 2 - m); bg.lineTo(m + t, this.objectiveHeight / 2 - m); bg.strokePath();
      bg.beginPath(); bg.moveTo(width - m - t, this.objectiveHeight / 2 - m); bg.lineTo(width - m, this.objectiveHeight / 2 - m); bg.lineTo(width - m, this.objectiveHeight / 2 - m - t); bg.strokePath();
    }
    this.objectiveContainer.add(bg);

    this.objectiveLabel = scene.add
      .text(OBJECTIVE_LABEL_X, this.objectiveCompact ? 0 : -this.objectiveHeight / 2 + 12, "task", {
        fontFamily: SERIF,
        fontSize: "13px",
        fontStyle: "italic",
        color: "#a59b89",
      })
      .setOrigin(0, 0.5);
    this.objectiveContainer.add(this.objectiveLabel);

    this.objectiveText = scene.add
      .text(
        this.objectiveCompact ? OBJECTIVE_TEXT_X : OBJECTIVE_LABEL_X + 6,
        this.objectiveCompact ? 0 : 12,
        "",
        {
          fontFamily: SERIF,
          fontSize: `${this.objectiveCompact ? OBJECTIVE_COMPACT_FONT_SIZE : OBJECTIVE_FONT_SIZE}px`,
          color: "#f3ead2",
          wordWrap: { width: this.objectiveCompact ? this.objectiveTextMaxWidth : width - 48 },
        },
      )
      .setOrigin(0, 0.5);
    if (!this.objectiveCompact) {
      this.objectiveTextMaxWidth = width - 48;
    }
    this.objectiveContainer.add(this.objectiveText);
    this.container.add(this.objectiveContainer);
  }

  private playReadoutWake(label: string): void {
    const notice = label !== "task";
    const color = noticeColorsFor(label).wakeColor;
    const rail = this.scene.add.graphics().setAlpha(0.78);
    rail.fillStyle(color, notice ? 0.34 : 0.26);
    rail.fillRect(0, 0, this.bandWidth, 3);
    rail.fillStyle(color, notice ? 0.11 : 0.08);
    rail.fillRect(0, 3, this.bandWidth, 14);
    this.container.add(rail);

    this.scene.tweens.add({
      targets: rail,
      alpha: 0,
      duration: notice ? 520 : 420,
      ease: "Sine.easeOut",
      onComplete: () => rail.destroy(),
    });

    const w = this.objectiveWidth + 16;
    const h = this.objectiveHeight + 6;
    const strip = this.scene.add
      .graphics()
      .setPosition(OBJECTIVE_X + this.objectiveWidth / 2, this.objectiveY)
      .setAlpha(0.62);
    strip.fillStyle(color, notice ? 0.12 : 0.08);
    strip.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    strip.lineStyle(1, color, notice ? 0.42 : 0.28);
    strip.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    this.container.add(strip);
    this.container.bringToTop(this.objectiveContainer);

    this.scene.tweens.add({
      targets: strip,
      alpha: 0,
      scaleX: 1.015,
      duration: notice ? 540 : 430,
      ease: "Sine.easeOut",
      onComplete: () => strip.destroy(),
    });
  }
}
