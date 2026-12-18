import Phaser from "phaser";
import { CloudSaveError, SaveConflictError, SaveReloadRequiredError, type AudioLevel, type Difficulty, type SaveState, type SaveStore } from "../saveState";
import { setAudioLevel } from "../../audio/context";
import { stopInteractions } from "../../audio/interactions";
import { installPresentation, PRESENTATION_CHANGED, rememberLocalSaveNotice, localSaveNotice } from "../presentation";
import type { PlayReadout } from "./playReadout";
import { SERIF } from "../palette";
import { UI_CSS, UI_HEX } from "./uiTheme";
import { SceneRunGuard } from "../sceneRunGuard";
import { difficultyLabel } from "../purist";
import { navigationAction, cyclePreference } from "./navigationPolicy";
import { acknowledgeGameInterruption, installTweenPauseClock, needsInterruptionPause } from "../sceneInterruption";

interface ChapterMenuOptions {
  store: SaveStore;
  hasClaim: () => boolean;
  /** Idle Escape hint when the owner routes back instead of opening pause. */
  escapeHint?: () => string;
  onLeave: () => void;
  leaveLabel?: string;
  /** A realm can be completed while this menu is installed. Resolve its hint on pause. */
  leaveHint?: string | ((state: Readonly<SaveState>) => string);
}
interface PauseData extends ChapterMenuOptions { owner: Phaser.Scene }
const KEY = "ChapterPauseMenu";
const AUDIO: AudioLevel[] = ["off", "quiet", "medium", "loud"];
const DIFFICULTY: Difficulty[] = ["forgiving", "standard", "purist"];
const ROW_COUNT = 7;
const SHORTCUTS = "↑ / ↓ choose · Enter select · ← / → adjust · Esc resume";

class ChapterPauseMenu extends Phaser.Scene {
  private readonly run = new SceneRunGuard();
  private config!: PauseData;
  private selected = 0;
  private busy = false;
  private canResolve = false;
  private labels: string[] = [];
  private rows: Phaser.GameObjects.Text[] = [];
  private message!: Phaser.GameObjects.Text;
  private saveHint!: Phaser.GameObjects.Text;
  private openedAt = 0;

  constructor() { super(KEY); }
  init(data: PauseData): void {
    this.run.begin();
    this.config = data;
    this.selected = 0;
    this.busy = false;
    this.canResolve = false;
    this.rows = [];
  }
  create(): void {
    this.openedAt = this.time.now;
    this.add.rectangle(960, 540, 1920, 1080, 0x080b12, 0.88);
    const panel = this.add.graphics();
    panel.fillStyle(UI_HEX.panel, 0.99).fillRoundedRect(450, 150, 1020, 790, 18);
    panel.lineStyle(2, UI_HEX.brass, 0.9).strokeRoundedRect(450, 150, 1020, 790, 18);
    this.add.text(960, 208, "A moment by the fire", {
      fontFamily: SERIF, fontSize: "42px", color: UI_CSS.parchment,
    }).setOrigin(0.5);
    this.add.text(960, 268, "Paused · your words can wait", {
      fontFamily: SERIF, fontSize: "24px", color: UI_CSS.cream,
    }).setOrigin(0.5);
    for (let i = 0; i < ROW_COUNT; i++) {
      const row = this.add.text(960, 326 + i * 62, "", {
        fontFamily: SERIF, fontSize: "30px", color: UI_CSS.cream,
        padding: { x: 30, y: 10 },
      }).setOrigin(0.5).setInteractive({ useHandCursor: true });
      row.on("pointerover", () => { this.selected = i; this.render(); });
      row.on("pointerdown", () => { if (!this.busy) { this.selected = i; this.activate(1); } });
      this.rows.push(row);
    }
    this.message = this.add.text(960, 810, SHORTCUTS, {
      fontFamily: SERIF, fontSize: "22px", color: UI_CSS.cream,
      align: "center", wordWrap: { width: 900 },
    }).setOrigin(0.5);
    this.saveHint = this.add.text(960, 885, "", {
      fontFamily: SERIF, fontSize: "20px", color: UI_CSS.brass,
      align: "center", wordWrap: { width: 900 },
    }).setOrigin(0.5);
    // Leave the paused painting in place under the touch menu. Switching
    // back to hardware controls restores the original canvas menu.
    const moveMenu = (screenKeys: boolean) => {
      this.cameras.main.visible = !screenKeys;
      this.config.owner.events.emit("almanac-screen-keys", screenKeys);
    };
    this.events.on("almanac-screen-keys", moveMenu);
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.key === "Tab") return;
      event.preventDefault();
      // Resuming makes the owner active before Phaser finishes this queued
      // event. Consume it across scenes so Escape cannot immediately re-pause
      // (and Enter/Space cannot also advance or type in the resumed chapter).
      event.stopPropagation();
      if (event.repeat || this.time.now - this.openedAt < 180) return;
      if (event.key === "Escape") { this.resume(); return; }
      if (this.busy) return;
      if (this.canResolve && event.key.toLowerCase() === "t") { this.chooseSave(); return; }
      if (event.key === "ArrowUp") { this.selected = (this.selected + ROW_COUNT - 1) % ROW_COUNT; this.render(); }
      else if (event.key === "ArrowDown") { this.selected = (this.selected + 1) % ROW_COUNT; this.render(); }
      else if (event.key === "Enter" || event.key === " ") this.activate(1);
      else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (this.selected >= 2) this.activate(event.key === "ArrowLeft" ? -1 : 1);
      }
    };
    this.input.keyboard?.on("keydown", onKey);
    this.events.once("shutdown", () => {
      this.events.off("almanac-screen-keys", moveMenu);
      this.run.end();
      this.input.keyboard?.off("keydown", onKey);
    });
    this.message.on("pointerdown", () => { if (this.canResolve) this.chooseSave(); });
    this.render();
  }
  playReadout(): PlayReadout {
    const message = this.message.text;
    return {
      caption: message === SHORTCUTS ? "" : message.split("\nPress T or click here")[0]
        .replace("press Esc to keep playing", "tap Resume to keep playing"),
      task: this.saveHint.text,
      selected: this.labels[this.selected],
      pause: {
        labels: this.labels, selected: this.selected, busy: this.busy,
        choose: this.chooseRow, reviewSaves: this.canResolve ? this.reviewSaves : undefined,
      },
      back: this.labels[0], large: this.config.store.get().textScale === "large",
    };
  }
  private readonly chooseRow = (row: number) => {
    if (this.busy || !this.sys.isActive() || !this.labels[row]) return;
    this.selected = row;
    this.activate(1);
  };
  private readonly reviewSaves = () => {
    if (!this.busy && this.canResolve && this.sys.isActive()) this.chooseSave();
  };
  private chooseSave(): void {
    acknowledgeGameInterruption(this.config.owner.game);
    this.config.owner.scene.resume();
    this.scene.stop();
    this.config.owner.scene.start("TitleScene");
  }
  private render(): void {
    const s = this.config.store.get();
    const needsRetry = this.config.store.getLastError() !== null;
    const hint = this.config.leaveHint;
    this.saveHint.setText(needsRetry
      ? "Saving needs attention. Resume retries saving; Save & return checks it before leaving."
      : (typeof hint === "function" ? hint(s) : hint) ?? "Leaving saves the latest chapter checkpoint. An unfinished fight restarts safely.");
    this.labels = [needsRetry ? "Retry save & resume" : "Resume", this.config.leaveLabel ?? (this.config.owner.scene.key === "OpeningScene" ? "Save & return to title" : "Save & return to library"),
      `Difficulty: ${difficultyLabel(s.difficulty)}`, `Sound: ${s.audioLevel}`, `Dialogue text: ${s.textScale}`,
      `Reduced decorative motion: ${s.reducedMotion ? "on" : "off"}`,
      `Reduced flashes: ${s.reducedFlashes ? "on" : "off"}`];
    this.rows.forEach((row, i) => row.setText(`${i === this.selected ? "›  " : ""}${this.labels[i]}`)
      .setColor(i === this.selected ? UI_CSS.brass : UI_CSS.cream));
  }
  private activate(direction: number): void {
    const { store, owner } = this.config;
    if (this.selected === 0) { this.resume(); return; }
    if (this.selected === 1) { void this.leave(); return; }
    store.update(s => {
      if (this.selected === 2) s.difficulty = cyclePreference(DIFFICULTY, s.difficulty, direction);
      if (this.selected === 3) s.audioLevel = cyclePreference(AUDIO, s.audioLevel, direction);
      if (this.selected === 4) s.textScale = s.textScale === "large" ? "standard" : "large";
      if (this.selected === 5) s.reducedMotion = !s.reducedMotion;
      if (this.selected === 6) s.reducedFlashes = !s.reducedFlashes;
    });
    setAudioLevel(store.get().audioLevel);
    owner.events.emit(PRESENTATION_CHANGED);
    this.render();
  }
  private resume(): void {
    const { owner, store } = this.config;
    acknowledgeGameInterruption(owner.game);
    void store.flush().catch(() => { /* owner displays retry status */ });
    // Close and resume in the same deliberate action. Queuing these until a
    // later frame lets a new blur fall between acknowledgment and activation.
    this.scene.manager.stop(KEY);
    owner.scene.manager.resume(owner.scene.key);
  }
  private async leave(): Promise<void> {
    const token = this.run.token();
    const { owner, onLeave, store } = this.config;
    acknowledgeGameInterruption(owner.game);
    this.busy = true;
    this.message.setText("Saving…");
    try {
      await store.flush();
      if (!this.run.isCurrent(token)) return;
      owner.scene.resume();
      this.scene.stop();
      onLeave();
    } catch (error) {
      if (!this.run.isCurrent(token)) return;
      if (error instanceof CloudSaveError) {
        // SyncedBackend writes locally before attempting remote flush. Only
        // this typed cloud error permits leaving with the durable local copy.
        rememberLocalSaveNotice(owner);
        owner.scene.resume();
        this.scene.stop();
        onLeave();
        return;
      }
      this.busy = false;
      this.canResolve = error instanceof SaveConflictError || error instanceof SaveReloadRequiredError;
      this.message.setText(this.canResolve
        ? `${error instanceof Error ? error.message : "Saving needs attention."}\nPress T or click here to review saved journeys at the title.`
        : "Could not finish saving. Your session is still here.\nTry again, or press Esc to keep playing.");
      if (this.canResolve) this.message.setInteractive({ useHandCursor: true });
      this.render();
    }
  }
}

/** Installed before scene artwork so preferences also apply on the first frame. */
export function installChapterMenu(scene: Phaser.Scene, options: ChapterMenuOptions) {
  installPresentation(scene, options.store);
  const disposeTweenClock = installTweenPauseClock(scene);
  if (!scene.scene.get(KEY)) scene.scene.add(KEY, ChapterPauseMenu, false);
  const open = () => {
    if (!scene.scene.isActive() || scene.scene.isActive(KEY)) return;
    // The ScenePlugin queues pause until a future frame. Hide can stop frames
    // immediately, so pause the public Systems now: retain the real timestamp,
    // block intervening input and prevent paired blur/hide duplicate launches.
    scene.sys.pause();
    stopInteractions();
    scene.scene.launch(KEY, { ...options, owner: scene });
    scene.scene.bringToTop(KEY);
  };
  const onInterruption = () => {
    open();
    void options.store.flush().catch(() => { /* status remains visible; data retained for retry */ });
  };
  scene.game.events.on(Phaser.Core.Events.BLUR, onInterruption);
  // Visibility changes are a separate Phaser event: hiding a tab does not
  // guarantee window blur. Return to an explicit pause, never live combat.
  scene.game.events.on(Phaser.Core.Events.HIDDEN, onInterruption);
  // Loader completion can call create() while the tab is still hidden, or an
  // awaited Title save can navigate after the original interruption is over.
  // CREATE follows Phaser's final RUNNING status, so an immediate pause sticks.
  // A covered room can also lose focus while its book has the controls.
  // When the book closes, honour that interruption before play restarts.
  const checkInterruption = () => { if (needsInterruptionPause(scene.game)) onInterruption(); };
  scene.events.once(Phaser.Scenes.Events.CREATE, checkInterruption);
  const checkBookReturn = () => { if (covered) checkInterruption(); };
  scene.events.on("resume", checkBookReturn);
  const hint = scene.add.text(1880, 28, "Esc · pause", {
    fontFamily: SERIF, fontSize: "21px", color: UI_CSS.cream,
    backgroundColor: "#111724", padding: { x: 12, y: 8 },
  }).setOrigin(1, 0).setDepth(1950);
  // Match the next Escape action: a claimed word is released before pausing.
  // Read after scene creation, when its typing controller is installed.
  const updateHint = () => {
    const label = options.hasClaim() ? "Esc · release word" : options.escapeHint?.() ?? "Esc · pause";
    if (hint.text !== label) hint.setText(label);
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, updateHint);
  // In the library, the Profile inscription sits directly under Pause.
  const hub = scene.scene.key === "PortalChamberScene";
  const status = scene.add.text(hub ? 1630 : 1880, hub ? 30 : 80, "", {
    fontFamily: SERIF, fontSize: "19px", color: UI_CSS.brass,
    backgroundColor: "#111724", padding: { x: 10, y: 5 },
  }).setOrigin(1, 0).setDepth(1950).setVisible(false);
  let covered = false, usingScreenKeys = false;
  const updateStatus = () => {
    if (covered) { status.setVisible(false); return; }
    const error = options.store.getLastError();
    const notice = localSaveNotice(scene);
    status.setVisible(error !== null || notice !== null);
    if (error) status.setText("Save needs attention · Esc for options");
    else if (notice) status.setText(notice);
  };
  updateStatus();
  const moveHint = (toReadout: boolean) => {
    usingScreenKeys = toReadout;
    hint.setVisible(!covered && !usingScreenKeys);
  };
  scene.events.on("almanac-screen-keys", moveHint);
  const statusTimer = scene.time.addEvent({ delay: 1200, loop: true, callback: updateStatus });
  let destroyed = false;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    scene.game.events.off(Phaser.Core.Events.BLUR, onInterruption);
    scene.game.events.off(Phaser.Core.Events.HIDDEN, onInterruption);
    disposeTweenClock();
    scene.events.off(Phaser.Scenes.Events.CREATE, checkInterruption);
    scene.events.off("resume", checkBookReturn);
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, updateHint);
    scene.events.off("almanac-screen-keys", moveHint);
    hint.destroy();
    status.destroy();
    statusTimer.remove();
    if (scene.scene.isActive(KEY)) scene.scene.stop(KEY);
  };
  scene.events.once("shutdown", destroy);
  return {
    setCovered(value: boolean) {
      covered = value;
      moveHint(usingScreenKeys);
      updateStatus();
    },
    handleKey(event: KeyboardEvent): boolean {
      const action = navigationAction(event, "play", options.hasClaim());
      if (action === null || action === "cancel-typing") return false;
      if (action === "ignore") return true;
      event.preventDefault();
      if (action === "pause") open();
      return true;
    },
    destroy,
  };
}
