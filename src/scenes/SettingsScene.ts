// Player-facing settings menu — purist toggle, audio level, profile rename,
// and a guarded save reset. Entered from the Hub (or any other scene that
// passes a `returnTo` key in scene data) by typing a word.
//
// The scene is typed-word driven like the rest of the game: each option has
// a labelled word the player types to act on it. Rename and reset both have
// a second-step mode — rename swallows raw keystrokes into a name buffer,
// reset demands a `confirm` word before wiping the save.
//
// The audio level field persists, but actual volume scaling lives in the
// audio modules and is wired in a separate change. Storing the preference
// here lets the menu work today; the audio side can read it whenever it
// lands.

import Phaser from "phaser";
import { playChime } from "../audio/chime";
import { playClack } from "../audio/clack";
import { playClaim } from "../audio/claim";
import { setAudioLevel, setBusVolumes } from "../audio/context";
import {
  addAmbientDrift,
  addBackdropDrift,
  addContainerWake,
  addLivingLight,
  attachWordBodyAnchor,
  type WordBodyAnchorHandle,
} from "../game/livingScene";
import { setActiveAccessibility } from "../game/accessibility";
import { SERIF } from "../game/palette";
import { difficultyLabel, togglePuristMode } from "../game/purist";
import {
  emptySave,
  type AudioLevel,
  type Difficulty,
  type SaveStore,
} from "../game/saveState";
import { TypingInputController } from "../game/typingInput";
import {
  cornerTicks,
  isNineSlicePlate,
  makeParchmentPlate,
  resizeUiPlate,
  type UiPlateObject,
  UI_CSS,
  UI_HEX,
  UI_TEXTURES,
} from "../game/ui/uiTheme";
import { preloadStorybookUi } from "../game/ui/uiTextures";
import { TextWordTarget } from "../game/wordTarget";
import { loadTextureOnce } from "../game/assets";
import { suppressNextMobileKeyboardFocus } from "../mobileInput";
import hubBackdrop from "../../art/references/hub-portal-chamber-clean.webp";

interface SettingsSceneData {
  store: SaveStore;
  /** Scene key to return to when the player types `back`. Defaults to the
   *  Portal Chamber so the Hub can omit it. */
  returnTo?: string;
}

type Mode = "normal" | "renaming" | "confirming-reset";

const AUDIO_CYCLE: readonly AudioLevel[] = ["loud", "medium", "quiet", "off"] as const;
const DIFFICULTY_CYCLE: readonly Difficulty[] = ["forgiving", "standard", "purist"] as const;
const MAX_NAME_LENGTH = 16;

// Clean 3-column grid inside main ledger shell (zero overlap with horizontal dividers)
const PANEL_W = 1420;
const PANEL_H = 680;
const PANEL_X = 960;
const PANEL_Y = 592;
const LABEL_X = 316;
const ACTION_X = 630;
const VALUE_X = 785;
const ACCESS_DIVIDER_X = 1322;
const ROW_START_Y = 352;
const ROW_SPACING = 104;

export class SettingsScene extends Phaser.Scene {
  private store!: SaveStore;
  private returnTo = "PortalChamberScene";
  private typingInput!: TypingInputController;
  private mode: Mode = "normal";

  // Rows of text we redraw whenever state changes — kept around so we can
  // tear them down before re-rendering instead of leaking through the scene.
  private rowTexts: Phaser.GameObjects.GameObject[] = [];
  private menuTargets: TextWordTarget[] = [];
  private menuAnchorReleases: Array<() => void> = [];
  private focusMarks: Phaser.GameObjects.GameObject[] = [];
  private uiTypingPulseTimes = new Map<string, number>();
  private closing = false;

  // Rename mode owns its own UI separate from the static rows.
  private renameBuffer = "";
  private renamePanel?: Phaser.GameObjects.GameObject;
  private renamePanelCorners?: Phaser.GameObjects.Graphics;
  private renamePrompt?: Phaser.GameObjects.Text;
  private renameField?: Phaser.GameObjects.Text;
  private renameHint?: Phaser.GameObjects.Text;
  private renameFieldPlate?: Phaser.GameObjects.Graphics;
  private renameSaveBtn?: Phaser.GameObjects.GameObject;
  private renameCancelBtn?: Phaser.GameObjects.GameObject;

  private narrator!: Phaser.GameObjects.Text;
  private narratorPlate?: UiPlateObject;
  private narratorPlateCorners?: Phaser.GameObjects.Graphics;
  private narratorPlateW = 0;
  private narratorPlateH = 0;

  constructor() {
    super("SettingsScene");
  }

  init(data: SettingsSceneData): void {
    this.store = data.store;
    this.returnTo = data.returnTo ?? "PortalChamberScene";
    this.mode = "normal";
    this.rowTexts = [];
    this.menuTargets = [];
    this.menuAnchorReleases = [];
    this.focusMarks = [];
    this.uiTypingPulseTimes.clear();
    this.closing = false;
    this.renameBuffer = "";
  }

  preload(): void {
    loadTextureOnce(this, "settings-hub-backdrop", hubBackdrop);
    preloadStorybookUi(this);
  }

  create(): void {
    this.cameras.main.fadeIn(350, 11, 10, 15);
    this.drawLedgerBackdrop();

    addAmbientDrift(this, {
      kind: "mote",
      count: 22,
      depth: -1,
      area: {
        x: 220,
        y: 120,
        width: this.scale.width - 440,
        height: this.scale.height - 220,
      },
      alpha: 0.2,
      minSize: 1.5,
      maxSize: 3.5,
      driftX: 70,
      driftY: -130,
      minDurationMs: 7000,
      maxDurationMs: 14000,
    });
    addAmbientDrift(this, {
      kind: "mote",
      count: 9,
      depth: -0.35,
      area: {
        x: PANEL_X - PANEL_W / 2 + 80,
        y: PANEL_Y - PANEL_H / 2 + 120,
        width: PANEL_W - 160,
        height: PANEL_H - 200,
      },
      alpha: 0.12,
      minSize: 3,
      maxSize: 6,
      driftX: 34,
      driftY: -62,
      minDurationMs: 6500,
      maxDurationMs: 12000,
    });
    addLivingLight(this, {
      x: PANEL_X - PANEL_W / 2 + 150,
      y: PANEL_Y - PANEL_H / 2 + 105,
      width: 360,
      height: 190,
      color: UI_HEX.brass,
      alpha: 0.032,
      depth: -4,
      durationMs: 3000,
    });
    addLivingLight(this, {
      x: PANEL_X + PANEL_W / 2 - 155,
      y: PANEL_Y + PANEL_H / 2 - 125,
      width: 330,
      height: 180,
      color: UI_HEX.parchment,
      alpha: 0.025,
      depth: -4,
      durationMs: 3600,
      delayMs: 700,
      scale: 1.035,
    });
    this.startSettingsSourceWakes();

    this.drawSettingsShell();

    // Narrator — painted parchment ribbon sitting cleanly between title and ledger.
    this.narratorPlate = makeParchmentPlate(this, 680, 74, { alpha: 0.98 });
    this.narratorPlate.setPosition(this.scale.width / 2, 186);
    this.narratorPlateCorners = this.add.graphics();
    this.narrator = this.add
      .text(
        this.scale.width / 2,
        186,
        "Type a word to change it. Type “back” to return.",
        {
          fontFamily: SERIF,
          fontSize: "26px",
          color: UI_CSS.ink,
          fontStyle: "italic",
          align: "center",
          wordWrap: { width: 920 },
        },
      )
      .setOrigin(0.5);
    this.redrawNarratorPlate();

    this.typingInput = new TypingInputController(this.store);
    this.typingInput.setKeystrokeHooks({
      onClaim: () => playClaim(),
    });

    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.typingInput.reset();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
    });

    this.renderMenu(true);
    this.playSettingsEntryWake();
  }

  private drawLedgerBackdrop(): void {
    const backdrop = this.add
      .image(0, 0, "settings-hub-backdrop")
      .setOrigin(0)
      .setDisplaySize(this.scale.width, this.scale.height)
      .setAlpha(0.38)
      .setDepth(-100);
    addBackdropDrift(this, backdrop, {
      durationMs: 22000,
      driftX: -2,
      driftY: -1,
      scale: 1.008,
    });

    // The ledger belongs to the Portal Chamber, but the menu still needs the
    // same calm contrast it had as a standalone settings screen.
    const wash = this.add.graphics();
    wash.fillStyle(0x0b0a0f, 0.78);
    wash.fillRect(0, 0, this.scale.width, this.scale.height);
    wash.setDepth(-90);
  }

  private startSettingsSourceWakes(): void {
    const titleEdge = this.add.container(this.scale.width / 2, 92);
    addContainerWake(this, titleEdge, {
      kind: "mote",
      intervalMs: 820,
      spreadX: 210,
      spreadY: 18,
      color: UI_HEX.brass,
      alpha: 0.13,
      size: 2.4,
      depth: 0.18,
      driftX: 16,
      driftY: -24,
      durationMs: 980,
    });

    const ledgerEdge = this.add.container(PANEL_X + PANEL_W / 2 - 78, PANEL_Y - 60);
    addContainerWake(this, ledgerEdge, {
      kind: "mote",
      intervalMs: 900,
      spreadX: 28,
      spreadY: PANEL_H * 0.36,
      color: UI_HEX.parchment,
      alpha: 0.1,
      size: 2.8,
      depth: 0.16,
      driftX: -18,
      driftY: -20,
      durationMs: 1080,
    });
  }

  // ─── Menu rendering ─────────────────────────────────────────────────────────

  private drawSettingsShell(): void {
    // Rich painted walnut backing inside hammered brass border.
    const shadow = this.add.graphics();
    shadow.fillStyle(0x040308, 0.48);
    shadow.fillRoundedRect(
      PANEL_X - PANEL_W / 2 + 10,
      PANEL_Y - PANEL_H / 2 + 14,
      PANEL_W,
      PANEL_H,
      12,
    );
    if (this.textures.exists(UI_TEXTURES.consoleWood)) {
      const wood = this.add.image(PANEL_X, PANEL_Y, UI_TEXTURES.consoleWood).setAlpha(0.76);
      const srcW = wood.width;
      const srcH = wood.height;
      const topCut = Math.round(srcH * 0.28);
      const cropH = srcH - topCut;
      const scaleX = PANEL_W / srcW;
      const scaleY = PANEL_H / cropH;
      wood
        .setCrop(0, topCut, srcW, cropH)
        .setScale(scaleX, scaleY)
        .setY(PANEL_Y - (topCut * scaleY) / 2);
      wood.setTint(0xc8b49a);
    }
    const bg = this.add.graphics();
    bg.fillStyle(0x140f0c, 0.72);
    bg.fillRoundedRect(
      PANEL_X - PANEL_W / 2,
      PANEL_Y - PANEL_H / 2,
      PANEL_W,
      PANEL_H,
      10,
    );
    bg.lineStyle(3, UI_HEX.brass, 0.88);
    bg.strokeRoundedRect(
      PANEL_X - PANEL_W / 2,
      PANEL_Y - PANEL_H / 2,
      PANEL_W,
      PANEL_H,
      10,
    );
    bg.lineStyle(1, UI_HEX.frame, 0.55);
    bg.strokeRoundedRect(
      PANEL_X - PANEL_W / 2 + 8,
      PANEL_Y - PANEL_H / 2 + 8,
      PANEL_W - 16,
      PANEL_H - 16,
      7,
    );

    cornerTicks(this, PANEL_W, PANEL_H, { inset: 12, size: 18, width: 2.5 })
      .setPosition(PANEL_X, PANEL_Y);

    // Painted parchment header plaque with miniature wax seal.
    const titleW = 480;
    const titleH = 92;
    const titleX = this.scale.width / 2;
    const titleY = 92;
    const titlePlate = makeParchmentPlate(this, titleW, titleH, { alpha: 0.99 });
    titlePlate.setPosition(titleX, titleY);
    if (!isNineSlicePlate(titlePlate)) {
      cornerTicks(this, titleW, titleH, { inset: 10, size: 16, width: 2.5 })
        .setPosition(titleX, titleY);
    }
    if (this.textures.exists(UI_TEXTURES.waxSeal)) {
      this.add
        .image(titleX + titleW / 2 - 52, titleY, UI_TEXTURES.waxSeal)
        .setDisplaySize(50, 50)
        .setAlpha(0.9);
    }

    this.add
      .text(titleX - 10, titleY - 2, "Settings", {
        fontFamily: SERIF,
        fontSize: "52px",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5);
  }

  /** Tear down and redraw every row + every typing target. Pass animateEntry=false
   *  on instant toggles so the menu never blanks or flashes. */
  private renderMenu(animateEntry = false): void {
    this.clearMenu();

    const state = this.store.get();

    this.drawRow(0, "Difficulty", undefined, animateEntry);
    this.drawTokenTrack(
      0,
      DIFFICULTY_CYCLE,
      state.difficulty,
      (tier) => difficultyLabel(tier),
      { tokenW: 138, tokenH: 40, gap: 12 },
      animateEntry,
    );
    this.drawAction(0, "difficulty", () => this.handleDifficulty(), 0, animateEntry);

    this.drawRow(1, "Sound", undefined, animateEntry);
    this.drawTokenTrack(
      1,
      AUDIO_CYCLE,
      state.audioLevel,
      (level) => level,
      { tokenW: 101, tokenH: 40, gap: 11 },
      animateEntry,
    );
    this.drawAction(1, "sound", () => this.handleSound(), 0, animateEntry);

    const namesStr = `${state.profileName} · ${state.typewriterName || "Bjarn"}`;
    this.drawRow(2, "Names", namesStr, animateEntry, { maxW: 480, offsetY: -12 });
    this.drawAction(2, "rename", () => this.handleRename(), 0, animateEntry);
    const twBtn = this.add
      .text(
        VALUE_X,
        ROW_START_Y + 2 * ROW_SPACING + 22,
        "rename typewriter",
        {
          fontFamily: SERIF,
          fontSize: "19px",
          fontStyle: "italic",
          color: UI_CSS.brass,
        },
      )
      .setOrigin(0, 0.5)
      .setInteractive({ useHandCursor: true });
    twBtn.on("pointerover", () => twBtn.setColor("#ffe6a0"));
    twBtn.on("pointerout", () => twBtn.setColor(UI_CSS.brass));
    twBtn.on("pointerdown", () => {
      suppressNextMobileKeyboardFocus();
      this.handleRenameTypewriter();
    });
    this.rowTexts.push(twBtn);
    if (animateEntry) this.stageLedgerObject(twBtn, 140);

    this.drawRow(3, "Reset save", "wipe everything", animateEntry);
    this.drawAction(3, "reset", () => this.handleReset(), 0, animateEntry);

    this.drawRow(4, "Return", `to ${returnLabel(this.returnTo)}`, animateEntry);
    this.drawAction(4, "back", () => this.handleBack(), -2, animateEntry);

    // Compact right-side Comfort & Access strip + Progress dashboard link.
    const st = this.store.get();
    const acc = st.accessibility;
    const ax = 1490;
    const divider = this.add.graphics();
    divider.lineStyle(1, UI_HEX.brass, 0.3);
    divider.lineBetween(ACCESS_DIVIDER_X, 294, ACCESS_DIVIDER_X, 858);
    this.rowTexts.push(divider);
    const header = this.add
      .text(ax, 326, "Access & Notes", {
        fontFamily: SERIF,
        fontSize: "24px",
        fontStyle: "italic",
        color: UI_CSS.brass,
      })
      .setOrigin(0.5);
    this.rowTexts.push(header);
    const items: Array<{ label: string; onClick: () => void }> = [
      {
        label: `Slow Mode: ${acc.slowMode ? "On" : "Off"}`,
        onClick: () => {
          this.store.update((s) => { s.accessibility.slowMode = !s.accessibility.slowMode; });
          setActiveAccessibility(this.store.get().accessibility);
          this.renderMenu(false);
        },
      },
      {
        label: `Font: ${acc.typingFont === "sans" ? "Atkinson" : "Serif"}`,
        onClick: () => {
          this.store.update((s) => { s.accessibility.typingFont = s.accessibility.typingFont === "sans" ? "serif" : "sans"; });
          setActiveAccessibility(this.store.get().accessibility);
          this.renderMenu(false);
        },
      },
      {
        label: `Words: ${acc.wordSize === "large" ? "Large" : "Std"}`,
        onClick: () => {
          this.store.update((s) => { s.accessibility.wordSize = s.accessibility.wordSize === "large" ? "standard" : "large"; });
          setActiveAccessibility(this.store.get().accessibility);
          this.renderMenu(false);
        },
      },
      {
        label: `Plates: ${acc.highContrastPlates ? "High" : "Std"}`,
        onClick: () => {
          this.store.update((s) => { s.accessibility.highContrastPlates = !s.accessibility.highContrastPlates; });
          setActiveAccessibility(this.store.get().accessibility);
          this.renderMenu(false);
        },
      },
      {
        label: `Motion: ${acc.reducedMotion ? "Reduced" : "Full"}`,
        onClick: () => {
          this.store.update((s) => { s.accessibility.reducedMotion = !s.accessibility.reducedMotion; });
          setActiveAccessibility(this.store.get().accessibility);
          this.renderMenu(false);
        },
      },
      {
        label: "progress notes",
        onClick: () => {
          if (this.closing) return;
          this.closing = true;
          this.cameras.main.fadeOut(240, 11, 10, 15);
          this.cameras.main.once(
            Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
            () => {
              this.scene.start("AlmanacScene", {
                store: this.store,
                startPage: "progress",
                returnTo: "SettingsScene",
              });
            },
          );
        },
      },
    ];
    items.forEach((item, idx) => {
      const iy = 386 + idx * 64;
      const isLink = idx === items.length - 1;
      const isActiveToggle = !isLink && (item.label.endsWith(": On") || item.label.endsWith(": Large") || item.label.endsWith(": High") || item.label.endsWith(": Reduced") || item.label.endsWith(": Atkinson"));
      const g = this.add.graphics();
      const paint = (hover: boolean): void => {
        g.clear();
        const fill = isActiveToggle
          ? (hover ? 0xf2e8cf : UI_HEX.parchment)
          : (hover ? 0x3b2d21 : isLink ? 0x2c2116 : 0x211912);
        g.fillStyle(fill, isActiveToggle ? 0.96 : 0.95);
        g.fillRoundedRect(ax - 124, iy - 22, 248, 44, 7);
        g.lineStyle(hover ? 2.2 : isActiveToggle ? 2 : 1.6, hover ? 0xf2cf76 : UI_HEX.brass, isLink || isActiveToggle ? 0.96 : 0.78);
        g.strokeRoundedRect(ax - 124, iy - 22, 248, 44, 7);
        g.lineStyle(1, isActiveToggle ? UI_HEX.frame : 0x8a6d38, hover ? 0.65 : 0.36);
        g.strokeRoundedRect(ax - 120, iy - 18, 240, 36, 5);
        g.fillStyle(isActiveToggle ? UI_HEX.ember : (hover ? 0xf2cf76 : UI_HEX.brass), 0.85);
        g.fillCircle(ax - 113, iy, 2);
        g.fillCircle(ax + 113, iy, 2);
      };
      paint(false);
      const baseColor = isActiveToggle ? UI_CSS.ink : isLink ? "#f5d484" : UI_CSS.cream;
      const t = this.add
        .text(ax, iy, item.label, {
          fontFamily: SERIF,
          fontSize: "19px",
          color: baseColor,
        })
        .setOrigin(0.5);
      const hit = this.add.rectangle(ax, iy, 248, 44, 0, 0).setInteractive({ useHandCursor: true });
      hit.on("pointerover", () => { paint(true); t.setColor(isActiveToggle ? UI_CSS.ink : "#ffeab2"); });
      hit.on("pointerout", () => { paint(false); t.setColor(baseColor); });
      hit.on("pointerdown", () => {
        suppressNextMobileKeyboardFocus();
        playChime();
        item.onClick();
      });
      this.rowTexts.push(g, t, hit);
    });
  }

  private clearMenu(): void {
    this.clearFocusMarks();
    for (const release of [...this.menuAnchorReleases]) {
      release();
    }
    this.menuAnchorReleases = [];
    for (const t of this.rowTexts) t.destroy();
    this.rowTexts = [];
    for (const t of this.menuTargets) {
      this.typingInput.unregister(t);
      t.destroy();
    }
    this.menuTargets = [];
  }

  private drawRow(
    index: number,
    label: string,
    value: string | undefined,
    animateEntry: boolean,
    valueOpts: { maxW?: number; offsetY?: number } = {},
  ): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    if (index < 4) {
      const rowRule = this.add.graphics();
      rowRule.lineStyle(1, UI_HEX.brass, 0.22);
      rowRule.beginPath();
      rowRule.moveTo(LABEL_X, y + ROW_SPACING / 2);
      rowRule.lineTo(ACCESS_DIVIDER_X - 36, y + ROW_SPACING / 2);
      rowRule.strokePath();
      this.rowTexts.push(rowRule);
      if (animateEntry) this.stageLedgerObject(rowRule, 35 + index * 34, { offsetY: 5 });
    }

    const labelText = this.add
      .text(LABEL_X, y, label, {
        fontFamily: SERIF,
        fontSize: "30px",
        color: UI_CSS.cream,
      })
      .setOrigin(0, 0.5);
    this.rowTexts.push(labelText);
    if (animateEntry) this.stageLedgerObject(labelText, 50 + index * 34);

    if (value) {
      const valueText = this.add
        .text(VALUE_X, y + (valueOpts.offsetY ?? 0), value, {
          fontFamily: SERIF,
          fontSize: "27px",
          fontStyle: "italic",
          color: UI_CSS.brass,
          wordWrap: valueOpts.maxW ? { width: valueOpts.maxW, useAdvancedWrap: true } : undefined,
        })
        .setOrigin(0, 0.5);
      this.rowTexts.push(valueText);
      if (animateEntry) this.stageLedgerObject(valueText, 65 + index * 34);
    }
  }

  private drawTokenTrack<T extends string>(
    index: number,
    options: readonly T[],
    active: T,
    labelFor: (value: T) => string,
    opts: { tokenW: number; tokenH: number; gap: number },
    animateEntry: boolean,
  ): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    const totalW = options.length * opts.tokenW + (options.length - 1) * opts.gap;
    const startX = VALUE_X;
    const trackX = startX + totalW / 2;

    const rail = this.add.graphics();
    rail.setPosition(trackX, y);
    rail.fillStyle(0x130e09, 0.86);
    rail.fillRoundedRect(
      -totalW / 2 - 12,
      -opts.tokenH / 2 - 8,
      totalW + 24,
      opts.tokenH + 16,
      9,
    );
    rail.lineStyle(1.6, UI_HEX.brass, 0.58);
    rail.strokeRoundedRect(
      -totalW / 2 - 12,
      -opts.tokenH / 2 - 8,
      totalW + 24,
      opts.tokenH + 16,
      9,
    );
    rail.lineStyle(1, 0x6e5a36, 0.34);
    rail.strokeRoundedRect(
      -totalW / 2 - 8,
      -opts.tokenH / 2 - 4,
      totalW + 16,
      opts.tokenH + 8,
      6,
    );
    this.rowTexts.push(rail);
    if (animateEntry) this.stageLedgerObject(rail, 52 + index * 34, { offsetY: 5 });

    options.forEach((option, i) => {
      const x = startX + opts.tokenW / 2 + i * (opts.tokenW + opts.gap);
      const selected = option === active;
      const token = this.add.graphics();
      token.setPosition(x, y);
      token.fillStyle(selected ? UI_HEX.parchment : 0x241b13, selected ? 0.98 : 0.92);
      token.fillRoundedRect(-opts.tokenW / 2, -opts.tokenH / 2, opts.tokenW, opts.tokenH, 7);
      token.lineStyle(
        selected ? 2.2 : 1.4,
        selected ? UI_HEX.brass : 0x6e5a36,
        selected ? 0.98 : 0.72,
      );
      token.strokeRoundedRect(-opts.tokenW / 2, -opts.tokenH / 2, opts.tokenW, opts.tokenH, 7);
      if (selected) {
        token.lineStyle(1, UI_HEX.frame, 0.45);
        token.strokeRoundedRect(-opts.tokenW / 2 + 3, -opts.tokenH / 2 + 3, opts.tokenW - 6, opts.tokenH - 6, 5);
        token.fillStyle(UI_HEX.ember, 0.92);
        token.fillCircle(-opts.tokenW / 2 + 12, 0, 4);
      }
      this.rowTexts.push(token);
      if (animateEntry) this.stageLedgerObject(token, 64 + index * 34 + i * 18, { offsetY: 5 });

      const tokenLabel = this.add
        .text(x + (selected ? 6 : 0), y + 1, labelFor(option), {
          fontFamily: SERIF,
          fontSize: selected ? "18px" : "17px",
          fontStyle: selected ? "normal" : "italic",
          color: selected ? UI_CSS.ink : UI_CSS.cream,
        })
        .setOrigin(0.5);
      this.rowTexts.push(tokenLabel);
      if (animateEntry) this.stageLedgerObject(tokenLabel, 74 + index * 34 + i * 18, { offsetY: 5 });
    });
  }

  private drawAction(
    index: number,
    word: string,
    onComplete: () => void,
    priority = 0,
    animateEntry = true,
  ): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    const target = new TextWordTarget({
      scene: this,
      word,
      x: ACTION_X,
      y,
      fontSize: 21,
      outline: true,
      frame: "banner",
      priority,
      onClaim: () => this.pulseMenuRow(index),
      onAdvance: () => this.pulseMenuRowTyping(index),
      onComplete,
    });
    this.attachActionAnchor(target, index);
    this.typingInput.register(target);
    this.menuTargets.push(target);
    if (animateEntry) {
      target.playEntryWake({
        delayMs: 70 + index * 35,
        durationMs: 230,
        offsetY: 10,
      });
    }
    target.playIdleFloat({
      delayMs: (animateEntry ? 420 : 120) + index * 45,
      dy: -1.5,
      durationMs: 1850 + index * 65,
    });
  }

  private attachActionAnchor(target: TextWordTarget, index: number): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    this.attachTargetAnchor(target, VALUE_X - 30, y, {
      alpha: 0.14,
      targetOffsetY: 0,
    });
  }

  private attachResetTargetAnchor(
    target: TextWordTarget,
    xOffset: number,
  ): void {
    this.attachTargetAnchor(target, this.scale.width / 2 + xOffset, 478, {
      alpha: 0.12,
      targetOffsetY: -16,
    });
  }

  private attachTargetAnchor(
    target: TextWordTarget,
    sourceX: number,
    sourceY: number,
    opts: { alpha: number; targetOffsetY: number },
  ): void {
    const source = this.add.zone(sourceX, sourceY, 1, 1);
    const handle: WordBodyAnchorHandle = attachWordBodyAnchor(
      this,
      source,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: UI_HEX.brass,
        alpha: opts.alpha,
        depth: 11,
        sourceOffsetY: 0,
        targetOffsetY: opts.targetOffsetY,
      },
    );

    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      handle.destroy();
      source.destroy();
      const idx = this.menuAnchorReleases.indexOf(release);
      if (idx >= 0) this.menuAnchorReleases.splice(idx, 1);
    };
    this.menuAnchorReleases.push(release);
  }

  private pulseMenuRow(index: number): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    this.pulseFocusBox(800, y, 990, 86);
  }

  private pulseMenuRowTyping(index: number): void {
    if (!this.shouldPlayTypingPulse(`row-${index}`)) return;
    const y = ROW_START_Y + index * ROW_SPACING;
    this.pulseTypingBox(800, y, 990, 86);
  }

  private shouldPlayTypingPulse(key: string): boolean {
    const now = this.time.now;
    const last = this.uiTypingPulseTimes.get(key) ?? -Infinity;
    if (now - last < 90) return false;
    this.uiTypingPulseTimes.set(key, now);
    return true;
  }

  private pulseFocusBox(x: number, y: number, w: number, h: number): void {
    this.clearFocusMarks();
    const mark = this.add.graphics();
    mark.setPosition(x, y).setDepth(20);
    mark.fillStyle(UI_HEX.brass, 0.07);
    mark.fillRoundedRect(-w / 2, -h / 2, w, h, 10);
    mark.lineStyle(2, UI_HEX.brass, 0.72);
    mark.strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
    this.focusMarks.push(mark);
    this.tweens.add({
      targets: mark,
      alpha: 0,
      scaleX: 1.035,
      scaleY: 1.08,
      duration: 520,
      ease: "Sine.easeOut",
      onComplete: () => {
        mark.destroy();
        this.focusMarks = this.focusMarks.filter((m) => m !== mark);
      },
    });
  }

  private pulseTypingBox(x: number, y: number, w: number, h: number): void {
    const mark = this.add.graphics().setPosition(x, y).setDepth(19).setAlpha(0.42);
    mark.fillStyle(UI_HEX.brass, 0.035);
    mark.fillRoundedRect(-w / 2, -h / 2, w, h, 10);
    mark.lineStyle(1, UI_HEX.brass, 0.34);
    mark.strokeRoundedRect(-w / 2, -h / 2, w, h, 10);
    this.tweens.add({
      targets: mark,
      alpha: 0,
      scaleX: 1.018,
      scaleY: 1.045,
      duration: 190,
      ease: "Sine.easeOut",
      onComplete: () => mark.destroy(),
    });
  }

  private clearFocusMarks(): void {
    for (const mark of this.focusMarks) {
      this.tweens.killTweensOf(mark);
      mark.destroy();
    }
    this.focusMarks = [];
  }

  private playSettingsEntryWake(): void {
    this.time.delayedCall(140, () => {
      const frame = this.add.graphics().setDepth(18).setAlpha(0.48);
      frame.setPosition(PANEL_X, PANEL_Y);
      frame.lineStyle(2, UI_HEX.brass, 0.52);
      frame.strokeRoundedRect(
        -PANEL_W / 2 - 10,
        -PANEL_H / 2 - 10,
        PANEL_W + 20,
        PANEL_H + 20,
        16,
      );
      frame.fillStyle(UI_HEX.brass, 0.035);
      frame.fillRoundedRect(-PANEL_W / 2, -PANEL_H / 2, PANEL_W, PANEL_H, 12);

      this.tweens.add({
        targets: frame,
        alpha: 0,
        scaleX: 1.018,
        scaleY: 1.024,
        duration: 680,
        ease: "Sine.easeOut",
        onComplete: () => frame.destroy(),
      });

      for (let i = 0; i < 5; i += 1) {
        this.time.delayedCall(90 + i * 55, () => {
          this.pulseTypingBox(800, ROW_START_Y + i * ROW_SPACING, 990, 86);
        });
      }
    });
  }

  private playSettingsExitWake(): void {
    const frame = this.add.graphics().setDepth(22).setAlpha(0.46);
    frame.setPosition(PANEL_X, PANEL_Y);
    frame.fillStyle(UI_HEX.panel, 0.12);
    frame.fillRoundedRect(-PANEL_W / 2 - 8, -PANEL_H / 2 - 8, PANEL_W + 16, PANEL_H + 16, 16);
    frame.lineStyle(2, UI_HEX.brass, 0.5);
    frame.strokeRoundedRect(-PANEL_W / 2 - 8, -PANEL_H / 2 - 8, PANEL_W + 16, PANEL_H + 16, 16);

    this.tweens.add({
      targets: frame,
      alpha: 0,
      scaleX: 0.965,
      scaleY: 1.018,
      duration: 420,
      ease: "Sine.easeInOut",
      onComplete: () => frame.destroy(),
    });

    for (let i = 0; i < 5; i += 1) {
      this.time.delayedCall(i * 28, () => {
        const y = ROW_START_Y + i * ROW_SPACING;
        const lane = this.add.graphics().setDepth(23).setAlpha(0.4).setPosition(800, y);
        lane.fillStyle(UI_HEX.brass, 0.035);
        lane.fillRoundedRect(-495, -36, 990, 72, 10);
        lane.lineStyle(1, UI_HEX.brass, 0.28);
        lane.strokeRoundedRect(-495, -36, 990, 72, 10);
        this.tweens.add({
          targets: lane,
          alpha: 0,
          scaleX: 0.78,
          scaleY: 1.04,
          duration: 260,
          ease: "Sine.easeIn",
          onComplete: () => lane.destroy(),
        });
      });
    }
  }

  private stageLedgerObject(
    object: Phaser.GameObjects.GameObject,
    delayMs: number,
    opts: { offsetY?: number } = {},
  ): void {
    const item = object as Phaser.GameObjects.GameObject & {
      alpha: number;
      y: number;
      setAlpha: (value: number) => typeof object;
      setY: (value: number) => typeof object;
    };
    if (typeof item.y !== "number" || !item.setAlpha || !item.setY) return;

    const baseY = item.y;
    const finalAlpha = item.alpha;
    item.setAlpha(0);
    item.setY(baseY + (opts.offsetY ?? 8));
    this.time.delayedCall(delayMs, () => {
      if (!object.scene) return;
      this.tweens.add({
        targets: item,
        alpha: finalAlpha,
        y: baseY,
        duration: 220,
        ease: "Sine.easeOut",
      });
    });
  }

  // ─── Actions ────────────────────────────────────────────────────────────────

  private handleDifficulty(): void {
    const next = togglePuristMode(this, this.store, { announce: false });
    this.setNarrator(`Difficulty: ${difficultyLabel(next)}.`);
    this.renderMenu(false);
  }

  private handleSound(): void {
    const current = this.store.get().audioLevel;
    const i = AUDIO_CYCLE.indexOf(current);
    const next = AUDIO_CYCLE[(i + 1) % AUDIO_CYCLE.length];
    this.store.update((s) => {
      s.audioLevel = next;
    });
    setAudioLevel(next);
    this.setNarrator(`Sound: ${next}.`);
    this.renderMenu(false);
  }

  private makeModalBtn(
    x: number,
    y: number,
    w: number,
    label: string,
    onClick: () => void,
    accent = false,
  ): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    const paint = (hover: boolean): void => {
      g.clear();
      g.fillStyle(hover ? 0x3b2d21 : accent ? 0x261c15 : 0x30251c, 0.96);
      g.fillRoundedRect(-w / 2, -20, w, 40, 7);
      g.lineStyle(hover ? 2 : 1.5, hover ? 0xf2cf76 : UI_HEX.brass, 0.88);
      g.strokeRoundedRect(-w / 2, -20, w, 40, 7);
    };
    paint(false);
    const t = this.add
      .text(0, 0, label, {
        fontFamily: SERIF,
        fontSize: "20px",
        color: accent ? "#f5d88e" : UI_CSS.parchment,
      })
      .setOrigin(0.5);
    const hit = this.add.rectangle(0, 0, w, 40, 0, 0).setInteractive({ useHandCursor: true });
    hit.on("pointerover", () => { paint(true); t.setColor("#ffeab2"); });
    hit.on("pointerout", () => { paint(false); t.setColor(accent ? "#f5d88e" : UI_CSS.parchment); });
    hit.on("pointerdown", () => {
      suppressNextMobileKeyboardFocus();
      playClack();
      onClick();
    });
    c.add([g, t, hit]);
    return c;
  }

  private handleRenameTypewriter(): void {
    const current = this.store.get().typewriterName || "Bjarn";
    this.clearMenu();
    this.setNarrator(`Rename your brass typewriter (currently ${current}).`);
    const w = 680;
    const h = 280;
    const cx = this.scale.width / 2;
    const cy = 540;
    const root = this.add.container(cx, cy).setDepth(1150);
    const shadow = this.add.graphics();
    shadow.fillStyle(0x040308, 0.44);
    shadow.fillRoundedRect(-w / 2 + 8, -h / 2 + 12, w, h, 14);
    const bg = makeParchmentPlate(this, w, h, { alpha: 0.99 });
    const title = this.add
      .text(0, -82, "Typewriter name", {
        fontFamily: SERIF,
        fontSize: "28px",
        fontStyle: "italic",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5);
    const field = this.add.graphics();
    field.fillStyle(0x1f1712, 0.94);
    field.fillRoundedRect(-220, -40, 440, 62, 8);
    field.lineStyle(2, UI_HEX.brass, 0.88);
    field.strokeRoundedRect(-220, -40, 440, 62, 8);
    const txt = this.add
      .text(0, -9, current, { fontFamily: SERIF, fontSize: "34px", color: UI_CSS.parchment })
      .setOrigin(0.5);
    const hint = this.add
      .text(0, 46, "Enter to save · Escape to cancel", {
        fontFamily: SERIF,
        fontSize: "17px",
        fontStyle: "italic",
        color: UI_CSS.inkSoft,
      })
      .setOrigin(0.5);
    const saveBtn = this.makeModalBtn(-115, 92, 170, "Save", () => done(true), true);
    const cancelBtn = this.makeModalBtn(115, 92, 170, "Cancel", () => done(false), false);
    root.add([shadow, bg, title, field, txt, hint, saveBtn, cancelBtn]);
    let buf = current;
    const done = (save: boolean): void => {
      window.removeEventListener("keydown", onKey, true);
      if (save && buf.trim()) {
        this.store.update((s) => { s.typewriterName = buf.trim(); });
        this.setNarrator(`Your typewriter is named ${buf.trim()}.`);
      }
      root.destroy();
      this.renderMenu(false);
    };
    const onKey = (ev: KeyboardEvent): void => {
      ev.stopPropagation();
      if (ev.key === "Enter") { ev.preventDefault(); done(true); return; }
      if (ev.key === "Escape") { ev.preventDefault(); done(false); return; }
      if (ev.key === "Backspace") { ev.preventDefault(); buf = buf.slice(0, -1); txt.setText(buf || "_"); playClack(); return; }
      if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key.length === 1 && /^[a-zA-Z0-9 '\-]$/.test(ev.key) && buf.length < 18) {
        ev.preventDefault(); buf += ev.key; txt.setText(buf); playClack();
      }
    };
    window.addEventListener("keydown", onKey, true);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener("keydown", onKey, true));
  }

  private handleRename(): void {
    this.mode = "renaming";
    this.renameBuffer = this.store.get().profileName;
    this.clearMenu();

    const panelW = 680;
    const panelH = 300;
    const panelX = this.scale.width / 2;
    const panelY = 540;
    const plate = makeParchmentPlate(this, panelW, panelH, { alpha: 0.99 });
    plate.setPosition(panelX, panelY);
    this.renamePanel = plate;
    this.renamePanelCorners = isNineSlicePlate(plate)
      ? undefined
      : cornerTicks(this, panelW, panelH, { inset: 9, size: 14, width: 2 })
          .setPosition(panelX, panelY)
          .setAlpha(0.76);

    this.renamePrompt = this.add
      .text(this.scale.width / 2, panelY - 90, "Type a new name.", {
        fontFamily: SERIF,
        fontSize: "29px",
        color: UI_CSS.ink,
        fontStyle: "italic",
      })
      .setOrigin(0.5);

    this.renameFieldPlate = this.add.graphics();
    this.renameFieldPlate.fillStyle(0x1f1712, 0.94);
    this.renameFieldPlate.fillRoundedRect(
      this.scale.width / 2 - 240,
      panelY - 44,
      480,
      74,
      8,
    );
    this.renameFieldPlate.lineStyle(2, UI_HEX.brass, 0.9);
    this.renameFieldPlate.strokeRoundedRect(
      this.scale.width / 2 - 240,
      panelY - 44,
      480,
      74,
      8,
    );

    this.renameField = this.add
      .text(this.scale.width / 2, panelY - 7, this.renameBuffer || " ", {
        fontFamily: SERIF,
        fontSize: "42px",
        color: UI_CSS.parchment,
      })
      .setOrigin(0.5);

    this.renameHint = this.add
      .text(
        this.scale.width / 2,
        panelY + 52,
        "Enter to save  ·  Escape to cancel",
        {
          fontFamily: SERIF,
          fontSize: "18px",
          color: UI_CSS.inkSoft,
          fontStyle: "italic",
        },
      )
      .setOrigin(0.5);

    this.renameSaveBtn = this.makeModalBtn(this.scale.width / 2 - 115, panelY + 98, 170, "Save", () => this.commitRename(), true);
    this.renameCancelBtn = this.makeModalBtn(this.scale.width / 2 + 115, panelY + 98, 170, "Cancel", () => this.cancelRename(), false);

    this.pulseFocusBox(panelX, panelY, panelW + 44, panelH + 36);
  }

  private commitRename(): void {
    const trimmed = this.renameBuffer.trim();
    if (trimmed.length > 0) {
      this.store.update((s) => {
        s.profileName = trimmed;
      });
      this.setNarrator(`Your name is ${trimmed}.`);
    } else {
      this.setNarrator("Name unchanged.");
    }
    this.exitRenameMode();
  }

  private cancelRename(): void {
    this.setNarrator("Name unchanged.");
    this.exitRenameMode();
  }

  private exitRenameMode(): void {
    this.renamePanel?.destroy();
    this.renamePanelCorners?.destroy();
    this.renamePrompt?.destroy();
    this.renameFieldPlate?.destroy();
    this.renameField?.destroy();
    this.renameHint?.destroy();
    this.renameSaveBtn?.destroy();
    this.renameCancelBtn?.destroy();
    this.renamePanel = undefined;
    this.renamePanelCorners = undefined;
    this.renamePrompt = undefined;
    this.renameFieldPlate = undefined;
    this.renameField = undefined;
    this.renameHint = undefined;
    this.renameSaveBtn = undefined;
    this.renameCancelBtn = undefined;
    this.renameBuffer = "";
    this.mode = "normal";
    this.renderMenu(false);
  }

  private handleReset(): void {
    this.mode = "confirming-reset";
    this.clearMenu();

    this.setNarrator(
      "This will wipe your save. Type “confirm” to do it, or “back” to keep your progress.",
    );
    this.drawResetConfirmPanel();

    const confirmTarget = new TextWordTarget({
      scene: this,
      word: "confirm",
      x: this.scale.width / 2 - 180,
      y: 580,
      fontSize: 30,
      outline: true,
      frame: "banner",
      onClaim: () => this.pulseResetPanel(),
      onAdvance: () => this.pulseResetPanelTyping(),
      onComplete: () => this.performReset(),
    });
    this.attachResetTargetAnchor(confirmTarget, -180);
    this.typingInput.register(confirmTarget);
    this.menuTargets.push(confirmTarget);
    confirmTarget.playIdleFloat({ delayMs: 220, dy: -1.5, durationMs: 1850 });

    const cancelTarget = new TextWordTarget({
      scene: this,
      word: "back",
      x: this.scale.width / 2 + 180,
      y: 580,
      fontSize: 30,
      outline: true,
      frame: "banner",
      onClaim: () => this.pulseResetPanel(),
      onAdvance: () => this.pulseResetPanelTyping(),
      onComplete: () => {
        this.mode = "normal";
        this.setNarrator("Save kept. Nothing changed.");
        this.renderMenu(false);
      },
    });
    this.attachResetTargetAnchor(cancelTarget, 180);
    this.typingInput.register(cancelTarget);
    this.menuTargets.push(cancelTarget);
    cancelTarget.playIdleFloat({ delayMs: 280, dy: -1.5, durationMs: 1940 });
  }

  private pulseResetPanel(): void {
    this.pulseFocusBox(this.scale.width / 2, 540, 740, 260);
  }

  private pulseResetPanelTyping(): void {
    if (!this.shouldPlayTypingPulse("reset-panel")) return;
    this.pulseTypingBox(this.scale.width / 2, 540, 740, 260);
  }

  private drawResetConfirmPanel(): void {
    const panelW = 700;
    const panelH = 236;
    const panelX = this.scale.width / 2;
    const panelY = 540;
    const panel = makeParchmentPlate(this, panelW, panelH, { alpha: 0.99 });
    panel.setPosition(panelX, panelY);
    const title = this.add
      .text(panelX, panelY - 64, "Reset save?", {
        fontFamily: SERIF,
        fontSize: "34px",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5);
    const warning = this.add
      .text(panelX, panelY - 26, "Everything in this run will be erased.", {
        fontFamily: SERIF,
        fontSize: "20px",
        fontStyle: "italic",
        color: UI_CSS.inkSoft,
      })
      .setOrigin(0.5);

    this.rowTexts.push(panel, title, warning);
    if (!isNineSlicePlate(panel)) {
      const corners = cornerTicks(this, panelW, panelH, {
        inset: 9,
        size: 14,
        width: 2,
      }).setPosition(panelX, panelY);
      this.rowTexts.push(corners);
    }
  }

  private performReset(): void {
    const fresh = emptySave();
    this.store.update((s) => {
      s.profileName = fresh.profileName;
      s.typewriterName = fresh.typewriterName;
      s.typewriterAwakened = fresh.typewriterAwakened;
      s.wrenGender = fresh.wrenGender;
      s.companionNames = fresh.companionNames;
      s.walkAloneVow = fresh.walkAloneVow;
      s.realms = fresh.realms;
      s.satchel = fresh.satchel;
      s.keyStats = fresh.keyStats;
      s.almanacLore = fresh.almanacLore;
      s.difficulty = fresh.difficulty;
      s.audioLevel = fresh.audioLevel;
      s.audioMix = fresh.audioMix;
      s.accessibility = fresh.accessibility;
      s.codex = fresh.codex;
    });
    setAudioLevel(fresh.audioLevel);
    setBusVolumes(fresh.audioMix);
    playChime();
    const flushed = this.store.flushNow();
    this.cameras.main.fadeOut(600, 11, 10, 15);
    this.cameras.main.once(
      Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
      () => {
        void flushed.finally(() => this.scene.start("TitleScene"));
      },
    );
  }

  private handleBack(): void {
    if (this.closing) return;
    this.closing = true;
    playChime();
    this.clearMenu();
    this.playSettingsExitWake();
    this.time.delayedCall(220, () => {
      this.cameras.main.fadeOut(430, 11, 10, 15);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => {
          this.scene.start(this.returnTo, { store: this.store });
        },
      );
    });
  }

  // ─── Input ──────────────────────────────────────────────────────────────────

  private onKeyDown(event: KeyboardEvent): void {
    if (this.mode === "renaming") {
      this.handleRenameKey(event);
      return;
    }
    if (event.key.length === 1 || event.key === " ") playClack();
    this.typingInput.handleChar(event.key);
  }

  private handleRenameKey(event: KeyboardEvent): void {
    if (event.key === "Enter") {
      this.commitRename();
      return;
    }
    if (event.key === "Escape") {
      this.cancelRename();
      return;
    }
    if (event.key === "Backspace") {
      if (this.renameBuffer.length > 0) {
        this.renameBuffer = this.renameBuffer.slice(0, -1);
        playClack();
        this.renameField?.setText(this.renameBuffer || " ");
        this.pulseRenameField();
      }
      return;
    }
    // Accept printable characters and spaces up to the length cap.
    if (event.key.length === 1 && this.renameBuffer.length < MAX_NAME_LENGTH) {
      const code = event.key.charCodeAt(0);
      if (code >= 0x20 && code <= 0x7e) {
        this.renameBuffer += event.key;
        playClack();
        this.renameField?.setText(this.renameBuffer);
        this.pulseRenameField();
      }
    }
  }

  private pulseRenameField(): void {
    if (!this.renameFieldPlate) return;
    this.tweens.killTweensOf(this.renameFieldPlate);
    this.renameFieldPlate.setAlpha(1);
    this.tweens.add({
      targets: this.renameFieldPlate,
      alpha: 0.76,
      duration: 80,
      yoyo: true,
      ease: "Sine.easeOut",
    });
  }

  // ─── Narrator helper ────────────────────────────────────────────────────────

  private setNarrator(text: string): void {
    const changed = text !== this.narrator.text;
    this.narrator.setText(text);
    this.redrawNarratorPlate();
    if (changed) this.playNarratorCardWake();
    this.tweens.killTweensOf(this.narrator);
    this.narrator.setAlpha(0.6);
    this.narratorPlate?.setAlpha(0.95);
    this.narratorPlateCorners?.setAlpha(0.95);
    this.tweens.add({
      targets: [
        this.narrator,
        this.narratorPlate,
        this.narratorPlateCorners,
      ].filter(
        (
          target,
        ): target is Phaser.GameObjects.Text | Phaser.GameObjects.Graphics | Phaser.GameObjects.NineSlice =>
          !!target,
      ),
      alpha: 1,
      duration: 240,
      ease: "Sine.easeOut",
    });
  }

  private redrawNarratorPlate(): void {
    if (!this.narratorPlate) return;
    const usesPainted = isNineSlicePlate(this.narratorPlate);
    const bounds = this.narrator.getBounds();
    const padX = usesPainted ? 52 : 32;
    const padY = usesPainted ? 22 : 16;
    const w = Math.max(usesPainted ? 260 : 120, bounds.width + padX * 2);
    const h = Math.max(usesPainted ? 74 : 56, bounds.height + padY * 2);
    this.narratorPlateW = w;
    this.narratorPlateH = h;

    if (usesPainted) {
      resizeUiPlate(this.narratorPlate, w, h);
      this.narratorPlate.setPosition(this.narrator.x, this.narrator.y);
      this.narratorPlateCorners?.clear();
      return;
    }

    const g = this.narratorPlate as Phaser.GameObjects.Graphics;
    g.clear();
    g.fillStyle(UI_HEX.parchment, 0.96);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    g.lineStyle(2, UI_HEX.frame, 0.9);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    g.setPosition(this.narrator.x, this.narrator.y);

    this.narratorPlateCorners?.clear();
    if (!this.narratorPlateCorners) return;
    const inset = 7;
    const size = 8;
    const left = this.narrator.x - w / 2 + inset;
    const right = this.narrator.x + w / 2 - inset;
    const top = this.narrator.y - h / 2 + inset;
    const bottom = this.narrator.y + h / 2 - inset;
    this.narratorPlateCorners.lineStyle(2, UI_HEX.brass, 0.9);
    this.narratorPlateCorners.beginPath();
    this.narratorPlateCorners.moveTo(left, top + size);
    this.narratorPlateCorners.lineTo(left, top);
    this.narratorPlateCorners.lineTo(left + size, top);
    this.narratorPlateCorners.strokePath();
    this.narratorPlateCorners.beginPath();
    this.narratorPlateCorners.moveTo(right - size, top);
    this.narratorPlateCorners.lineTo(right, top);
    this.narratorPlateCorners.lineTo(right, top + size);
    this.narratorPlateCorners.strokePath();
    this.narratorPlateCorners.beginPath();
    this.narratorPlateCorners.moveTo(left, bottom - size);
    this.narratorPlateCorners.lineTo(left, bottom);
    this.narratorPlateCorners.lineTo(left + size, bottom);
    this.narratorPlateCorners.strokePath();
    this.narratorPlateCorners.beginPath();
    this.narratorPlateCorners.moveTo(right - size, bottom);
    this.narratorPlateCorners.lineTo(right, bottom);
    this.narratorPlateCorners.lineTo(right, bottom - size);
    this.narratorPlateCorners.strokePath();
  }

  private playNarratorCardWake(): void {
    if (this.narratorPlateW <= 0 || this.narratorPlateH <= 0) return;
    const edge = this.add
      .graphics()
      .setPosition(this.narrator.x, this.narrator.y)
      .setAlpha(0.62);
    edge.lineStyle(2, UI_HEX.brass, 0.46);
    edge.strokeRoundedRect(
      -this.narratorPlateW / 2 - 5,
      -this.narratorPlateH / 2 - 5,
      this.narratorPlateW + 10,
      this.narratorPlateH + 10,
      10,
    );
    edge.fillStyle(UI_HEX.brass, 0.14);
    edge.fillRect(
      -this.narratorPlateW / 2,
      -this.narratorPlateH / 2,
      this.narratorPlateW,
      3,
    );
    this.tweens.add({
      targets: edge,
      alpha: 0,
      scaleX: 1.025,
      scaleY: 1.12,
      duration: 420,
      ease: "Sine.easeOut",
      onComplete: () => edge.destroy(),
    });
  }
}

/** Friendly label for the return-to scene key shown in the menu. */
function returnLabel(sceneKey: string): string {
  switch (sceneKey) {
    case "PortalChamberScene":
      return "the hub";
    case "TitleScene":
      return "the title";
    case "AlmanacScene":
      return "the almanac";
    default:
      return "where you came from";
  }
}
