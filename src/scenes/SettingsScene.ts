import { type PlayReadout } from "../game/ui/playReadout";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import { CloudSaveError, SaveConflictError, SaveReloadRequiredError } from "../game/saveState";
import { installPresentation, PRESENTATION_CHANGED, rememberLocalSaveNotice } from "../game/presentation";
import { navigationAction } from "../game/ui/navigationPolicy";
import { SceneRunGuard } from "../game/sceneRunGuard";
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
import { setAudioLevel } from "../audio/context";
import {
  addAmbientDrift,
  addBackdropDrift,
  addContainerWake,
  addLivingLight,
  attachWordBodyAnchor,
  type WordBodyAnchorHandle,
} from "../game/livingScene";
import { SERIF } from "../game/palette";
import { difficultyLabel, togglePuristMode } from "../game/purist";
import {
  type AudioLevel,
  type Difficulty,
  type SaveStore,
} from "../game/saveState";
import { resetSave } from "../game/resetSave";
import { TypingInputController } from "../game/typingInput";
import { cornerTicks, UI_CSS, UI_HEX } from "../game/ui/uiTheme";
import { TextWordTarget } from "../game/wordTarget";
import hubBackdrop from "../../art/references/hub-portal-chamber-clean.png";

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
const RESET_ACTION_Y = 562;

const ROW_X = 960;
const ROW_START_Y = 322;
const ROW_SPACING = 84;
const LABEL_OFFSET_X = -470;
const VALUE_OFFSET_X = 38;
const ACTION_X = ROW_X - 88;
const PANEL_W = 1180;
const PANEL_H = 800;
const PANEL_X = 960;
const PANEL_Y = 560;

export class SettingsScene extends Phaser.Scene {
  private readonly run = new SceneRunGuard();
  private store!: SaveStore;
  private resetApplied = false;
  private saveConflict = false;
  private actionPending = false;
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
  private renamePanel?: Phaser.GameObjects.Graphics;
  private renamePanelCorners?: Phaser.GameObjects.Graphics;
  private renamePrompt?: Phaser.GameObjects.Text;
  private renameField?: Phaser.GameObjects.Text;
  private renameHint?: Phaser.GameObjects.Text;
  private renameFieldPlate?: Phaser.GameObjects.Graphics;

  private narrator!: Phaser.GameObjects.Text;
  private narratorPlate?: Phaser.GameObjects.Graphics;
  private narratorPlateCorners?: Phaser.GameObjects.Graphics;
  private narratorPlateW = 0;
  private narratorPlateH = 0;

  playReadout(): PlayReadout {
    const s = this.store.get();
    if (this.saveConflict) return {
      caption: this.narrator.text.replace("Press T", "Tap Title"), back: "Title", large: s.textScale === "large",
    };
    if (this.actionPending && this.mode === "confirming-reset") {
      return { caption: this.narrator.text, back: "Cancel", large: s.textScale === "large" };
    }
    if (this.actionPending || this.closing) return { automatic: true, caption: this.narrator.text, large: s.textScale === "large" };
    const typing = this.typingInput.hasPendingInput();
    const words = this.typingInput.visibleWords();
    const display: PlayReadout = {
      caption: this.narrator.text
        .replace("Type a word to change it. Esc cancels typing, then goes back.",
          typing ? "Finish the word or tap Release." : "Type a setting to change it.")
        .replace("Type back or press Esc to retry.", "Use Back to retry."),
      words: !typing && this.mode === "normal" ? words.filter(w => w.remaining !== "back") : words,
      task: this.mode === "renaming" ? "Enter saves. Back cancels." : this.mode === "normal"
        ? `${difficultyLabel(s.difficulty)} · ${s.audioLevel} sound · ${s.textScale} text\nMotion ${s.reducedMotion ? "reduced" : "full"} · Flashes ${s.reducedFlashes ? "reduced" : "full"} · ${s.profileName}`
        : this.resetApplied ? "Keep this window open until the save succeeds." : "All progress and settings will be erased.",
      selected: this.mode === "renaming" ? this.renameBuffer + "▏" : undefined,
      back: typing ? "Release" : "Back",
    };
    display.large = this.store.get().textScale === "large";
    return display;
  }

  constructor() {
    super("SettingsScene");
  }

  init(data: SettingsSceneData): void {
    this.run.begin();
    this.resetApplied = false;
    this.saveConflict = false;
    this.actionPending = false;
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
    beginAssetLoad(this);
    this.load.image("settings-hub-backdrop", hubBackdrop);
  }

  create(): void {
    if (assetLoadBlocked(this)) return;
    installPresentation(this, this.store);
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

    // Narrator — matches WinterMountainScene's setNarrator styling so the
    // game's voice stays consistent across scenes.
    this.narratorPlate = this.add.graphics();
    this.narratorPlateCorners = this.add.graphics();
    this.narrator = this.add
      .text(
        this.scale.width / 2,
        220,
        "Type a word to change it. Esc cancels typing, then goes back.",
        {
          fontFamily: SERIF,
          fontSize: this.store.get().textScale === "large" ? "38px" : "32px",
          color: UI_CSS.ink,
          fontStyle: "italic",
          align: "center",
          wordWrap: { width: 980 },
        },
      )
      .setOrigin(0.5);
    this.redrawNarratorPlate();
    this.narrator.on("pointerdown", () => {
      if (this.saveConflict && !this.closing) {
        this.closing = true;
        this.scene.start("TitleScene");
      }
    });

    this.typingInput = new TypingInputController(this.store);
    this.typingInput.setKeystrokeHooks({
      onClaim: () => playClaim(),
    });

    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.run.end();
      this.typingInput.reset();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
    });

    this.renderMenu();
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
    wash.fillStyle(0x0b0a0f, 0.76);
    wash.fillRect(0, 0, this.scale.width, this.scale.height);
    wash.setDepth(-90);
  }

  private startSettingsSourceWakes(): void {
    const titleEdge = this.add.container(this.scale.width / 2, 138);
    addContainerWake(this, titleEdge, {
      kind: "mote",
      intervalMs: 820,
      spreadX: 210,
      spreadY: 22,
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
    const bg = this.add.graphics();
    bg.fillStyle(UI_HEX.panel, 0.82);
    bg.fillRoundedRect(
      PANEL_X - PANEL_W / 2,
      PANEL_Y - PANEL_H / 2,
      PANEL_W,
      PANEL_H,
      10,
    );
    bg.lineStyle(3, UI_HEX.brass, 0.82);
    bg.strokeRoundedRect(
      PANEL_X - PANEL_W / 2,
      PANEL_Y - PANEL_H / 2,
      PANEL_W,
      PANEL_H,
      10,
    );

    cornerTicks(this, PANEL_W, PANEL_H, { inset: 10, size: 18, width: 3 })
      .setPosition(PANEL_X, PANEL_Y);

    const titleW = 520;
    const titleH = 98;
    const titleX = this.scale.width / 2;
    const titleY = 110;
    const titlePlate = this.add.graphics();
    titlePlate.fillStyle(UI_HEX.parchment, 0.96);
    titlePlate.fillRoundedRect(
      titleX - titleW / 2,
      titleY - titleH / 2,
      titleW,
      titleH,
      10,
    );
    titlePlate.lineStyle(3, UI_HEX.frame, 0.92);
    titlePlate.strokeRoundedRect(
      titleX - titleW / 2,
      titleY - titleH / 2,
      titleW,
      titleH,
      10,
    );
    cornerTicks(this, titleW, titleH, { inset: 10, size: 18, width: 3 })
      .setPosition(titleX, titleY);

    this.add
      .text(titleX, titleY - 4, "Settings", {
        fontFamily: SERIF,
        fontSize: "62px",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5);
  }

  /** Tear down and redraw every row + every typing target. Called whenever
   *  the underlying state changes so the menu reflects it. */
  private renderMenu(): void {
    this.clearMenu();

    const state = this.store.get();

    this.drawRow(0, "Difficulty");
    this.drawTokenTrack(
      0,
      DIFFICULTY_CYCLE,
      state.difficulty,
      (tier) => difficultyLabel(tier),
      { tokenW: 126, tokenH: 38, gap: 10 },
    );
    this.drawAction(0, "difficulty", () => this.handleDifficulty());

    this.drawRow(1, "Sound");
    this.drawTokenTrack(
      1,
      AUDIO_CYCLE,
      state.audioLevel,
      (level) => level,
      { tokenW: 92, tokenH: 38, gap: 9 },
    );
    this.drawAction(1, "sound", () => this.handleSound());

    this.drawRow(2, "Dialogue text");
    this.drawTokenTrack(2, ["standard", "large"] as const, state.textScale, value => value,
      { tokenW: 126, tokenH: 38, gap: 10 });
    this.drawAction(2, "text", () => this.handleComfort("textScale"));

    this.drawRow(3, "Decorative motion", state.reducedMotion ? "reduced" : "full");
    this.drawAction(3, "motion", () => this.handleComfort("reducedMotion"));
    this.drawRow(4, "Screen flashes", state.reducedFlashes ? "reduced" : "full");
    this.drawAction(4, "flashes", () => this.handleComfort("reducedFlashes"));

    this.drawRow(5, "Profile name", state.profileName);
    this.drawAction(5, "rename", () => this.handleRename());
    this.drawRow(6, "Reset save", "wipe everything");
    this.drawAction(6, "reset", () => this.handleReset());
    this.drawRow(7, "Return", `to ${returnLabel(this.returnTo)}`);
    this.drawAction(7, "back", () => { void this.handleBack(); }, -2);
  }

  // Seal the row on its last letter. A second command must not land while
  // the first banner is fading. Escape may still withdraw a pending reset.
  private settleAction(): void {
    this.actionPending = true;
    for (const item of this.menuTargets) {
      this.typingInput.unregister(item);
      if (!item.isComplete()) item.setDimmed(true);
    }
  }

  private clearMenu(): void {
    this.actionPending = false;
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

  private drawRow(index: number, label: string, value?: string): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    const rowRule = this.add.graphics();
    rowRule.lineStyle(1, UI_HEX.brass, 0.22);
    rowRule.beginPath();
    rowRule.moveTo(ROW_X + LABEL_OFFSET_X, y + ROW_SPACING / 2);
    rowRule.lineTo(ROW_X + 470, y + ROW_SPACING / 2);
    rowRule.strokePath();
    this.rowTexts.push(rowRule);
    this.stageLedgerObject(rowRule, 35 + index * 34, { offsetY: 5 });

    const labelText = this.add
      .text(ROW_X + LABEL_OFFSET_X, y, label, {
        fontFamily: SERIF,
        fontSize: "28px",
        color: UI_CSS.cream,
      })
      .setOrigin(0, 0.5);
    this.rowTexts.push(labelText);
    this.stageLedgerObject(labelText, 50 + index * 34);

    if (value) {
      const valueText = this.add
        .text(ROW_X + VALUE_OFFSET_X, y, value, {
          fontFamily: SERIF,
          fontSize: "28px",
          fontStyle: "italic",
          color: UI_CSS.brass,
        })
        .setOrigin(0, 0.5);
      // A long profile name still belongs inside the right-hand column.
      if (valueText.width > 458) valueText.setScale(458 / valueText.width);
      this.rowTexts.push(valueText);
      this.stageLedgerObject(valueText, 65 + index * 34);
    }
  }

  private drawTokenTrack<T extends string>(
    index: number,
    options: readonly T[],
    active: T,
    labelFor: (value: T) => string,
    opts: { tokenW: number; tokenH: number; gap: number },
  ): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    const totalW = options.length * opts.tokenW + (options.length - 1) * opts.gap;
    const startX = ROW_X + VALUE_OFFSET_X;
    const trackX = startX + totalW / 2;

    const rail = this.add.graphics();
    rail.setPosition(trackX, y);
    rail.fillStyle(UI_HEX.panel, 0.36);
    rail.fillRoundedRect(
      -totalW / 2 - 14,
      -opts.tokenH / 2 - 9,
      totalW + 28,
      opts.tokenH + 18,
      9,
    );
    rail.lineStyle(1, UI_HEX.brass, 0.3);
    rail.strokeRoundedRect(
      -totalW / 2 - 14,
      -opts.tokenH / 2 - 9,
      totalW + 28,
      opts.tokenH + 18,
      9,
    );
    this.rowTexts.push(rail);
    this.stageLedgerObject(rail, 52 + index * 34, { offsetY: 5 });

    options.forEach((option, i) => {
      const x = startX + opts.tokenW / 2 + i * (opts.tokenW + opts.gap);
      const selected = option === active;
      const token = this.add.graphics();
      token.setPosition(x, y);
      token.fillStyle(selected ? UI_HEX.parchment : UI_HEX.panel, selected ? 0.96 : 0.46);
      token.fillRoundedRect(-opts.tokenW / 2, -opts.tokenH / 2, opts.tokenW, opts.tokenH, 7);
      token.lineStyle(
        selected ? 2 : 1,
        selected ? UI_HEX.brass : UI_HEX.frame,
        selected ? 0.9 : 0.45,
      );
      token.strokeRoundedRect(-opts.tokenW / 2, -opts.tokenH / 2, opts.tokenW, opts.tokenH, 7);
      if (selected) {
        token.fillStyle(UI_HEX.ember, 0.84);
        token.fillCircle(-opts.tokenW / 2 + 13, -opts.tokenH / 2 + 11, 4);
      }
      this.rowTexts.push(token);
      this.stageLedgerObject(token, 64 + index * 34 + i * 18, { offsetY: 5 });

      const tokenLabel = this.add
        .text(x + (selected ? 6 : 0), y + 1, labelFor(option), {
          fontFamily: SERIF,
          fontSize: selected ? "18px" : "17px",
          fontStyle: selected ? "normal" : "italic",
          color: selected ? UI_CSS.ink : UI_CSS.cream,
        })
        .setOrigin(0.5);
      this.rowTexts.push(tokenLabel);
      this.stageLedgerObject(tokenLabel, 74 + index * 34 + i * 18, { offsetY: 5 });
    });
  }

  private drawAction(
    index: number,
    word: string,
    onComplete: () => void,
    priority = 0,
  ): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    const target = new TextWordTarget({
      scene: this,
      word,
      x: ACTION_X,
      y,
      fontSize: 22,
      outline: true,
      frame: "banner",
      priority,
      onClaim: () => this.pulseMenuRow(index),
      onAdvance: () => this.pulseMenuRowTyping(index),
      onSettled: () => this.settleAction(),
      onComplete: () => {
        if (!this.menuTargets.includes(target)) return;
        this.actionPending = false;
        onComplete();
      },
    });
    this.attachActionAnchor(target, index);
    this.typingInput.register(target);
    this.menuTargets.push(target);
    target.playEntryWake({
      delayMs: 70 + index * 35,
      durationMs: 230,
      offsetY: 10,
    });
    target.playIdleFloat({
      delayMs: 420 + index * 45,
      dy: -2,
      durationMs: 1850 + index * 65,
    });
  }

  private attachActionAnchor(target: TextWordTarget, index: number): void {
    const y = ROW_START_Y + index * ROW_SPACING;
    this.attachTargetAnchor(target, ROW_X + VALUE_OFFSET_X - 20, y, {
      alpha: 0.11,
      targetOffsetY: 0,
    });
  }

  private attachResetTargetAnchor(
    target: TextWordTarget,
    xOffset: number,
  ): void {
    this.attachTargetAnchor(target, this.scale.width / 2 + xOffset, RESET_ACTION_Y - 40, {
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
    this.pulseFocusBox(ROW_X, y, 984, 74);
  }

  private pulseMenuRowTyping(index: number): void {
    if (!this.shouldPlayTypingPulse(`row-${index}`)) return;
    const y = ROW_START_Y + index * ROW_SPACING;
    this.pulseTypingBox(ROW_X, y, 984, 74);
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

      for (let i = 0; i < 8; i += 1) {
        this.time.delayedCall(90 + i * 55, () => {
          this.pulseTypingBox(
            ROW_X,
            ROW_START_Y + i * ROW_SPACING,
            984,
            74,
          );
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

    for (let i = 0; i < 8; i += 1) {
      this.time.delayedCall(i * 28, () => {
        const y = ROW_START_Y + i * ROW_SPACING;
        const lane = this.add.graphics().setDepth(23).setAlpha(0.4).setPosition(ROW_X, y);
        lane.fillStyle(UI_HEX.brass, 0.035);
        lane.fillRoundedRect(-492, -37, 984, 74, 10);
        lane.lineStyle(1, UI_HEX.brass, 0.28);
        lane.strokeRoundedRect(-492, -37, 984, 74, 10);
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
    this.renderMenu();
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
    this.renderMenu();
  }

  private handleComfort(field: "textScale" | "reducedMotion" | "reducedFlashes"): void {
    this.store.update(state => {
      if (field === "textScale") state.textScale = state.textScale === "large" ? "standard" : "large";
      else state[field] = !state[field];
    });
    this.events.emit(PRESENTATION_CHANGED);
    const state = this.store.get();
    this.narrator.setFontSize(state.textScale === "large" ? 38 : 32);
    this.setNarrator(field === "textScale" ? `Dialogue text: ${state.textScale}.`
      : field === "reducedMotion" ? `Decorative motion: ${state.reducedMotion ? "reduced" : "full"}.`
      : `Screen flashes: ${state.reducedFlashes ? "reduced" : "full"}.`);
    this.renderMenu();
  }

  private handleRename(): void {
    this.mode = "renaming";
    this.setNarrator("Choose a profile name of up to 16 characters.");
    this.renameBuffer = this.store.get().profileName;
    this.clearMenu();

    const panelW = 640;
    const panelH = 244;
    const panelX = this.scale.width / 2;
    const panelY = 460;
    this.renamePanel = this.add.graphics();
    this.renamePanel.fillStyle(UI_HEX.panel, 0.58);
    this.renamePanel.fillRoundedRect(
      panelX - panelW / 2,
      panelY - panelH / 2,
      panelW,
      panelH,
      10,
    );
    this.renamePanel.lineStyle(2, UI_HEX.brass, 0.54);
    this.renamePanel.strokeRoundedRect(
      panelX - panelW / 2,
      panelY - panelH / 2,
      panelW,
      panelH,
      10,
    );
    this.renamePanelCorners = cornerTicks(this, panelW, panelH, {
      inset: 9,
      size: 14,
      width: 2,
    }).setPosition(panelX, panelY).setAlpha(0.56);
    this.stageLedgerObject(this.renamePanel, 35, { offsetY: 5 });
    this.stageLedgerObject(this.renamePanelCorners, 45, { offsetY: 5 });

    this.renamePrompt = this.add
      .text(this.scale.width / 2, 380, "Type a new name.", {
        fontFamily: SERIF,
        fontSize: "32px",
        color: UI_CSS.cream,
        fontStyle: "italic",
      })
      .setOrigin(0.5);
    this.stageLedgerObject(this.renamePrompt, 65);

    this.renameFieldPlate = this.add.graphics();
    this.renameFieldPlate.fillStyle(UI_HEX.parchment, 0.94);
    this.renameFieldPlate.fillRoundedRect(
      this.scale.width / 2 - 250,
      421,
      500,
      78,
      8,
    );
    this.renameFieldPlate.lineStyle(2, UI_HEX.frame, 0.88);
    this.renameFieldPlate.strokeRoundedRect(
      this.scale.width / 2 - 250,
      421,
      500,
      78,
      8,
    );
    this.stageLedgerObject(this.renameFieldPlate, 85, { offsetY: 6 });

    this.renameField = this.add
      .text(this.scale.width / 2, 460, this.renameBuffer || " ", {
        fontFamily: SERIF,
        fontSize: "48px",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5);
    this.refreshRenameField();
    this.stageLedgerObject(this.renameField, 105);

    this.renameHint = this.add
      .text(
        this.scale.width / 2,
        540,
        "Enter to save  ·  Escape to cancel",
        {
          fontFamily: SERIF,
          fontSize: "22px",
          color: UI_CSS.cream,
          fontStyle: "italic",
        },
      )
      .setOrigin(0.5);
    this.stageLedgerObject(this.renameHint, 130);
    this.pulseFocusBox(panelX, panelY, panelW + 54, panelH + 42);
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
    this.renamePanel = undefined;
    this.renamePanelCorners = undefined;
    this.renamePrompt = undefined;
    this.renameFieldPlate = undefined;
    this.renameField = undefined;
    this.renameHint = undefined;
    this.renameBuffer = "";
    this.mode = "normal";
    this.renderMenu();
  }

  private handleReset(): void {
    this.mode = "confirming-reset";
    this.clearMenu();

    this.setNarrator(this.resetApplied
      ? "Saving failed. Type retry or back to keep playing."
      : "Type confirm to erase this save or back to keep it.");
    this.drawResetConfirmPanel();

    const confirmTarget = new TextWordTarget({
      scene: this,
      word: this.resetApplied ? "retry" : "confirm",
      choice: true,
      x: this.scale.width / 2 - 160,
      y: RESET_ACTION_Y,
      fontSize: 34,
      outline: true,
      frame: "banner",
      onClaim: () => this.pulseResetPanel(),
      onAdvance: () => this.pulseResetPanelTyping(),
      onSettled: () => this.settleAction(),
      onComplete: () => {
        if (this.menuTargets.includes(confirmTarget)) void this.performReset();
      },
    });
    this.attachResetTargetAnchor(confirmTarget, -160);
    this.typingInput.register(confirmTarget);
    this.menuTargets.push(confirmTarget);
    confirmTarget.playEntryWake({ delayMs: 80, durationMs: 240, offsetY: 12 });
    confirmTarget.playIdleFloat({ delayMs: 440, dy: -2, durationMs: 1850 });

    const cancelTarget = new TextWordTarget({
      scene: this,
      word: "back",
      choice: true,
      x: this.scale.width / 2 + 160,
      y: RESET_ACTION_Y,
      fontSize: 34,
      outline: true,
      frame: "banner",
      onClaim: () => this.pulseResetPanel(),
      onAdvance: () => this.pulseResetPanelTyping(),
      onSettled: () => this.settleAction(),
      onComplete: () => {
        if (this.menuTargets.includes(cancelTarget)) this.cancelReset();
      },
    });
    this.attachResetTargetAnchor(cancelTarget, 160);
    this.typingInput.register(cancelTarget);
    this.menuTargets.push(cancelTarget);
    cancelTarget.playEntryWake({ delayMs: 125, durationMs: 240, offsetY: 12 });
    cancelTarget.playIdleFloat({ delayMs: 510, dy: -2, durationMs: 1940 });
  }

  private pulseResetPanel(): void {
    this.pulseFocusBox(this.scale.width / 2, 520, 700, 230);
  }

  private pulseResetPanelTyping(): void {
    if (!this.shouldPlayTypingPulse("reset-panel")) return;
    this.pulseTypingBox(this.scale.width / 2, 520, 700, 230);
  }

  private drawResetConfirmPanel(): void {
    const panelW = 620;
    const panelH = 194;
    const panelX = this.scale.width / 2;
    const panelY = 520;
    const panel = this.add.graphics();
    panel.fillStyle(UI_HEX.panel, 0.58);
    panel.fillRoundedRect(
      panelX - panelW / 2,
      panelY - panelH / 2,
      panelW,
      panelH,
      10,
    );
    panel.lineStyle(2, UI_HEX.brass, 0.54);
    panel.strokeRoundedRect(
      panelX - panelW / 2,
      panelY - panelH / 2,
      panelW,
      panelH,
      10,
    );
    const corners = cornerTicks(this, panelW, panelH, {
      inset: 9,
      size: 14,
      width: 2,
    }).setPosition(panelX, panelY).setAlpha(0.56);

    const title = this.add
      .text(panelX, panelY - 60, this.resetApplied ? "Save again?" : "Reset save?", {
        fontFamily: SERIF,
        fontSize: "34px",
        color: UI_CSS.cream,
      })
      .setOrigin(0.5);
    const warning = this.add
      .text(panelX, panelY - 22, this.resetApplied ? "The fresh start is still here." : "All progress and settings will be erased.", {
        fontFamily: SERIF,
        fontSize: "21px",
        fontStyle: "italic",
        color: UI_CSS.brass,
      })
      .setOrigin(0.5);

    this.rowTexts.push(panel, corners, title, warning);
    this.stageLedgerObject(panel, 35, { offsetY: 5 });
    this.stageLedgerObject(corners, 45, { offsetY: 5 });
    this.stageLedgerObject(title, 65);
    this.stageLedgerObject(warning, 90);
  }

  private async performReset(): Promise<void> {
    if (this.closing) return;
    const token = this.run.token();
    this.closing = true;
    this.clearMenu();
    this.setNarrator("Saving the fresh start…");
    if (!this.resetApplied) {
      resetSave(this.store);
      this.resetApplied = true;
    }
    try {
      // A title reload must never race the old cloud snapshot.
      await this.store.flush();
      if (!this.run.isCurrent(token)) return;
      setAudioLevel(this.store.get().audioLevel);
      playChime();
      this.cameras.main.fadeOut(600, 11, 10, 15);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => this.scene.start("TitleScene"),
      );
    } catch (error) {
      if (!this.run.isCurrent(token)) return;
      this.closing = false;
      if (!this.showSaveChoice(error)) this.handleReset();
    }
  }

  private showSaveChoice(error: unknown): boolean {
    if (!(error instanceof SaveConflictError || error instanceof SaveReloadRequiredError)) return false;
    this.clearMenu();
    this.saveConflict = true;
    this.narrator.setInteractive({ useHandCursor: true });
    this.setNarrator(error instanceof SaveConflictError
      ? "Both saves are kept. Press T to review them."
      : "An account save is ready. Press T to open it.");
    return true;
  }

  private cancelReset(): void {
    this.mode = "normal";
    this.setNarrator(this.resetApplied ? "This fresh start still needs saving. Use back to try again." : "Save kept. Nothing changed.");
    this.resetApplied = false;
    this.renderMenu();
  }

  private async handleBack(): Promise<void> {
    if (this.closing) return;
    const token = this.run.token();
    this.closing = true;
    try { await this.store.flush(); }
    catch (error) {
      if (!this.run.isCurrent(token)) return;
      if (error instanceof CloudSaveError) rememberLocalSaveNotice(this);
      else {
        this.closing = false;
        if (this.showSaveChoice(error)) return;
        this.setNarrator("Could not finish saving. Your changes are still here. Type back or press Esc to retry.");
        this.renderMenu();
        return;
      }
    }
    if (!this.run.isCurrent(token)) return;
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
    if (this.closing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.saveConflict) {
      if (!event.repeat && (event.key.toLowerCase() === "t" || event.key === "Escape")) {
        event.preventDefault();
        this.closing = true;
        this.scene.start("TitleScene");
      }
      return;
    }
    if (this.actionPending) {
      if (this.mode === "confirming-reset" && event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        this.cancelReset();
      }
      return;
    }
    if (this.mode === "renaming") {
      this.handleRenameKey(event);
      return;
    }
    const navigation = navigationAction(event, "settings", this.typingInput.hasClaim() || this.typingInput.getTypingBuffer().length > 0);
    if (navigation === "ignore") return;
    if (navigation === "back") {
      event.preventDefault();
      if (this.mode === "confirming-reset") this.cancelReset();
      else void this.handleBack();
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
        this.refreshRenameField();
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
        this.refreshRenameField();
        this.pulseRenameField();
      }
    }
  }

  private refreshRenameField(): void {
    if (!this.renameField) return;
    this.renameField.setText(this.renameBuffer || " ");
    this.renameField.setScale(Math.min(1, 462 / Math.max(1, this.renameField.width)));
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
    this.narrator.setAlpha(0);
    this.narratorPlate?.setAlpha(0.9);
    this.narratorPlateCorners?.setAlpha(0.9);
    this.tweens.add({
      targets: [
        this.narrator,
        this.narratorPlate,
        this.narratorPlateCorners,
      ].filter(
        (
          target,
        ): target is Phaser.GameObjects.Text | Phaser.GameObjects.Graphics =>
          !!target,
      ),
      alpha: 1,
      duration: 400,
      ease: "Sine.easeOut",
    });
  }

  private redrawNarratorPlate(): void {
    if (!this.narratorPlate) return;
    const bounds = this.narrator.getBounds();
    const padX = 32;
    const padY = 16;
    const w = Math.max(120, bounds.width + padX * 2);
    const h = Math.max(56, bounds.height + padY * 2);
    this.narratorPlateW = w;
    this.narratorPlateH = h;
    this.narratorPlate.clear();
    this.narratorPlate.fillStyle(UI_HEX.parchment, 0.96);
    this.narratorPlate.fillRoundedRect(
      this.narrator.x - w / 2,
      this.narrator.y - h / 2,
      w,
      h,
      8,
    );
    this.narratorPlate.lineStyle(2, UI_HEX.frame, 0.9);
    this.narratorPlate.strokeRoundedRect(
      this.narrator.x - w / 2,
      this.narrator.y - h / 2,
      w,
      h,
      8,
    );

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
