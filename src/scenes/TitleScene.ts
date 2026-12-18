import { playClack } from "../audio/interactions";
import Phaser from "phaser";
import { setAudioLevel } from "../audio/context";
import { applyDevUnlock, parseDevTarget } from "../game/devUnlock";
import { SceneRunGuard } from "../game/sceneRunGuard";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import { downloadSaveRecovery, saveRecoveryPresentation } from "../game/saveRecovery";
import { showRecoveryDialog, type RecoveryDialog } from "../game/ui/recoveryDialog";
import { defaultSaveBackend, DesktopSaveBackend } from "../game/desktopBackend";
import { showJourneyTransfer } from "../game/journeyTransferUI";
import { titleCheckpoint, titleHomecoming } from "../game/titleResume";
import { saveChoicePresentation } from "../game/saveChoice";
import { showSaveChoicePanel } from "../game/ui/saveChoicePanel";
import { returningFromGoogle } from "../game/supabaseClient";
import { canUseJourney, watchSaveOwner } from "../game/saveOwner";
import { showCloudSaves } from "../game/ui/cloudSaves";
import { showTitlePage } from "../game/ui/titlePage";
import {
  addAmbientDrift,
  addBackdropDrift,
  addContainerWake,
  addLivingLight,
} from "../game/livingScene";
import { UI_HEX } from "../game/ui/uiTheme";
import {
  emptySave,
  SaveStore,
  SyncedBackend,
  InvalidSaveError,
  UnsupportedSaveVersionError,
  CloudSaveError,
  type SaveBackend,
  type SaveConflict,
  type SaveSource,
  type SaveState,
  type SaveRecoverySnapshot,
} from "../game/saveState";
import openingBackdrop from "../../art/references/opening-typewriter-study-clean.png";

const TITLE_TYPEWRITER = { x: 546, y: 612 } as const;
const TITLE_PORTAL = { x: 1440, y: 551 } as const;
const TITLE_PORTAL_BLUE = 0x9fd7ff;

export class TitleScene extends Phaser.Scene {
  private cover?: ReturnType<typeof showTitlePage>;
  private store?: SaveStore;
  private storePromise?: Promise<SaveStore>;
  private backend?: SaveBackend;
  private saveChoicePanel?: ReturnType<typeof showSaveChoicePanel>;
  private resolvingSave = false;
  private recoveryDialog?: RecoveryDialog;
  private recoveringSave = false;
  private transfer?: { destroy(): void };
  private transferring = false;
  private readonly run = new SceneRunGuard();

  constructor() {
    super("TitleScene");
  }

  init(): void {
    this.resetTitleRun();
  }

  private resetTitleRun(): void {
    this.transfer?.destroy(); this.transfer = undefined; this.transferring = false;
    this.recoveryDialog?.destroy();
    this.recoveryDialog = undefined;
    this.recoveringSave = false;
    this.run.begin();
    this.store = undefined;
    this.storePromise = undefined;
    this.backend = undefined;
    this.saveChoicePanel?.destroy(); this.saveChoicePanel = undefined;
    this.resolvingSave = false;
    this.cover?.destroy(); this.cover = undefined;
  }

  preload(): void {
    beginAssetLoad(this);
    this.load.image("title-backdrop", openingBackdrop);
  }

  create(): void {
    if (assetLoadBlocked(this)) return;
    const opening = document.getElementById("arrival");
    if (opening) opening.hidden = true;
    this.resetTitleRun();
    const { width, height } = this.scale;

    const backdrop = this.add
      .image(0, 0, "title-backdrop")
      .setOrigin(0)
      .setDisplaySize(width, height)
      .setDepth(-100);
    addBackdropDrift(this, backdrop, { durationMs: 16500, driftX: -5, driftY: -4 });

    const shade = this.add.graphics().setDepth(-10);
    shade.fillStyle(0x0b0a0f, 0.06);
    shade.fillRect(0, 0, width, height);

    addAmbientDrift(this, {
      kind: "mote",
      count: 30,
      depth: -2,
      area: { x: 90, y: 80, width: width - 180, height: height - 180 },
      alpha: 0.2,
      minSize: 1.5,
      maxSize: 3.5,
      driftX: 42,
      driftY: -80,
      minDurationMs: 8500,
      maxDurationMs: 15000,
    });
    addLivingLight(this, {
      ...TITLE_TYPEWRITER,
      width: 240,
      height: 150,
      color: 0xf0ad58,
      alpha: 0.08,
      durationMs: 2200,
    });
    addLivingLight(this, {
      ...TITLE_PORTAL,
      width: 260,
      height: 360,
      color: 0x9fd7ff,
      alpha: 0.06,
      durationMs: 3200,
      delayMs: 600,
      scale: 1.045,
    });
    addAmbientDrift(this, {
      kind: "mote",
      count: 10,
      depth: -1.4,
      area: { x: 140, y: height * 0.38, width: width - 280, height: height * 0.46 },
      alpha: 0.14,
      minSize: 3,
      maxSize: 7,
      driftX: 26,
      driftY: -58,
      minDurationMs: 6800,
      maxDurationMs: 11800,
    });
    this.startTitleSourceWakes();

    const dev = parseDevTarget(location.search);
    this.cover = showTitlePage({
      play: () => this.play(),
      cloud: dev.unlock ? undefined : () => { void this.openTransfer("cloud"); },
      transfer: dev.unlock ? undefined : () => { void this.openTransfer(); },
    });
    const token = this.run.token();
    const loading = this.loadStore();
    // Claim the return before Play can start during an account lookup.
    if (!dev.unlock && returningFromGoogle()) void this.openTransfer("cloud", true);
    const stopWatching = this.backend?.matchesSaveOwner
      ? watchSaveOwner(() => {
          if (this.store) return this.store;
          // Account events can arrive during the initial lookup. Only act
          // on an established journey or an unresolved recovery choice.
          if (this.saveChoicePanel || (this.recoveryDialog && !this.transferring)) return this.backend;
        }, () => this.reloadForOwner(token))
      : undefined;
    void loading.then(store => {
      if (!this.run.isCurrent(token) || this.run.has("transition")) return;
      this.store = store;
      this.cover?.ready(store.get());
    }, () => {
      if (this.run.isCurrent(token)) this.cover?.message("Open your journey to review the saved copies.");
    });
    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      stopWatching?.();
      this.run.end();
      this.cover?.destroy(); this.cover = undefined;
      this.saveChoicePanel?.destroy(); this.saveChoicePanel = undefined;
      this.recoveryDialog?.destroy();
      this.recoveryDialog = undefined;
      this.recoveringSave = false;
      this.transfer?.destroy(); this.transfer = undefined; this.transferring = false;
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
      this.store = undefined;
      this.storePromise = undefined;
    });
  }

  private reloadForOwner(token: number): void {
    if (!this.run.isCurrent(token)) return;
    this.run.end();
    this.scene.restart();
  }

  private loadStore(): Promise<SaveStore> {
    const dev = parseDevTarget(typeof location !== "undefined" ? location.search : "");
    if (dev.unlock) {
      // Every review shortcut is a fresh, temporary journey. Never even open
      // the player's durable backend for a URL that can unlock progression.
      const satchel = dev.loadout === "bare" ? [] : dev.satchelOverride;
      const store = this.createTemporaryDevStore(undefined, satchel);
      this.storePromise = Promise.resolve(store);
      return this.storePromise;
    }
    const backend = this.backend ??
      (this.registry.get("saveBackend") as SaveBackend | undefined) ??
      defaultSaveBackend();
    this.backend = backend;
    const token = this.run.token();
    const pending = SaveStore.load(backend);
    this.storePromise = pending;
    // Loading can reject without destroying the original save. beginTransition
    // presents a retry; this separate audio listener must also handle rejection.
    void pending.then((store) => {
      if (this.run.isCurrent(token)) setAudioLevel(store.get().audioLevel);
    }, () => {});
    return pending;
  }

  private startTitleSourceWakes(): void {
    const typewriter = this.add.container(TITLE_TYPEWRITER.x, TITLE_TYPEWRITER.y - 16);
    addContainerWake(this, typewriter, {
      kind: "ember",
      intervalMs: 540,
      spreadX: 42,
      spreadY: 16,
      color: UI_HEX.ember,
      alpha: 0.22,
      size: 2.6,
      depth: -0.65,
      driftX: 18,
      driftY: -34,
      durationMs: 980,
    });

    const portal = this.add.container(TITLE_PORTAL.x, TITLE_PORTAL.y);
    addContainerWake(this, portal, {
      kind: "mote",
      intervalMs: 620,
      spreadX: 64,
      spreadY: 110,
      color: TITLE_PORTAL_BLUE,
      alpha: 0.16,
      size: 3,
      depth: -0.7,
      driftX: 26,
      driftY: -40,
      durationMs: 1180,
    });
  }

  private play(): void {
    if (this.run.has("transition") || this.transferring || this.recoveryDialog || this.saveChoicePanel) return;
    playClack();
    this.cover?.pending();
    void this.beginTransition();
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat ||
        this.transferring || this.recoveryDialog || this.saveChoicePanel || this.run.has("transition")) return;
    if (event.key.toLowerCase() === "t" && !parseDevTarget(location.search).unlock) {
      event.preventDefault();
      void this.openTransfer();
    } else if (event.key.toLowerCase() === "h") {
      event.preventDefault();
      this.cover?.displayHelp();
    } else if ((event.key === "Enter" || event.key === " ") && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      this.play();
    }
  }

  private async openTransfer(kind: "file" | "cloud" = "file", returning = false): Promise<void> {
    if (this.transferring || this.run.has("transition") || this.recoveringSave || this.saveChoicePanel) return;
    this.transferring = true;
    const token = this.run.token();
    this.recoveryDialog = showRecoveryDialog({ title: kind === "cloud" ? "Cloud saves" : "Opening journey transfer", message: "Reading the saved journey…", actions: [] });
    this.recoveryDialog.setBusy(true);
    try {
      const loaded = await (this.storePromise ?? this.loadStore());
      if (!this.run.isCurrent(token)) return;
      this.store = loaded;
      if (this.backend?.matchesSaveOwner && !await canUseJourney(loaded)) return this.reloadForOwner(token);
      if (!this.run.isCurrent(token)) return;
      this.recoveryDialog.destroy(); this.recoveryDialog = undefined;
      if (!this.backend) { this.transferring = false; return; }
      if (kind === "cloud" && this.backend instanceof SyncedBackend) {
        this.transfer = showCloudSaves({
          store: this.store, backend: this.backend, returning,
          close: reload => {
            if (!this.run.isCurrent(token)) return;
            this.transfer = undefined; this.transferring = false;
            if (reload) this.reloadForOwner(token);
          },
        });
        return;
      }
      this.transfer = showJourneyTransfer({ backend: this.backend,
        native: this.backend instanceof DesktopSaveBackend ? this.backend : undefined,
        onClose: () => { if (this.run.isCurrent(token)) this.scene.restart(); },
        onImported: () => { if (this.run.isCurrent(token)) this.scene.restart(); },
      });
    } catch (error) {
      if (!this.run.isCurrent(token)) return;
      this.recoveryDialog?.destroy(); this.recoveryDialog = undefined;
      this.transferring = false; this.storePromise = undefined;
      await this.presentSaveLoadFailure(error, token);
    }
  }

  private async beginTransition(): Promise<void> {
    if (!this.run.once("transition")) return;
    const token = this.run.token();
    const dev = parseDevTarget(
      typeof location !== "undefined" ? location.search : "",
    );
    // loadStore isolates every ?dev variant, including bare/unknown values.
    // Normal play continues through the actual durable save and conflict UI.
    try {
      const loaded = await (this.storePromise ?? this.loadStore());
      if (!this.run.isCurrent(token)) return;
      this.store = loaded;
      if (this.backend?.matchesSaveOwner && !await canUseJourney(loaded)) return this.reloadForOwner(token);
      if (!this.run.isCurrent(token)) return;
    } catch (error) {
      if (!this.run.isCurrent(token)) return;
      this.storePromise = undefined;
      this.run.release("transition");
      await this.presentSaveLoadFailure(error, token);
      return;
    }
    this.playTitleDepartureWake();
    this.time.delayedCall(240, () => {
      if (!this.run.isCurrent(token)) return;
      this.cameras.main.fadeOut(640, 11, 10, 15);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => {
          if (!this.run.isCurrent(token)) return;
          if (dev.realmSceneKey) {
            this.scene.start(dev.realmSceneKey, {
              store: this.store,
              revisit: false,
              devWaveRealmId: dev.finaleWaveRealmId,
              devFinalePhase: dev.finalePhase,
            });
            return;
          }
          const state = this.store?.get();
          if (state && titleHomecoming(state)) {
            this.scene.start("HomecomingScene", { store: this.store });
            return;
          }
          const checkpoint = state ? titleCheckpoint(state) : null;
          if (checkpoint) {
            this.scene.start(checkpoint.scene, { store: this.store, checkpoint });
            return;
          }
          this.scene.start("PortalChamberScene", { store: this.store });
        },
      );
    });
  }

  private async presentSaveLoadFailure(error: unknown, token: number, message?: string): Promise<void> {
    let snapshot: SaveRecoverySnapshot | null | undefined;
    let storageUnavailable = false;
    let recoveryFailed = false;
    try { snapshot = await this.backend?.getRecovery?.(); }
    catch (recoveryError) {
      recoveryFailed = true;
      storageUnavailable = !(recoveryError instanceof CloudSaveError);
    }
    if (!this.run.isCurrent(token)) return;
    // Damaged current bytes can coexist with a valid pending device choice.
    // That choice cannot safely resolve until the unreadable bytes are handled.
    if (!snapshot && !recoveryFailed && !(error instanceof InvalidSaveError) && !(error instanceof UnsupportedSaveVersionError)) {
      const conflict = this.backend?.getConflict?.();
      if (conflict && this.backend?.resolveConflict) { this.showSaveChoice(conflict); return; }
    }
    this.showSaveRecovery(error, snapshot, storageUnavailable, message);
  }

  private showSaveRecovery(error: unknown, snapshot?: SaveRecoverySnapshot | null, storageUnavailable = false, message?: string): void {
    this.recoveryDialog?.destroy();
    this.recoveringSave = false;
    const token = this.run.token();
    const copy = saveRecoveryPresentation(error, snapshot, storageUnavailable);
    const actions = [{ label: "Try loading again · R", shortcut: "r", onSelect: () => {
      if (!this.run.isCurrent(token)) return;
      this.recoveryDialog?.destroy(); this.recoveryDialog = undefined;
      this.storePromise = undefined;
      this.run.release("transition");
      this.cover?.message("Loading your saved journey…");
      void this.beginTransition();
    } }];
    if (snapshot) actions.push({ label: "Download a recovery copy · D", shortcut: "d", onSelect: () => {
      if (this.run.isCurrent(token)) void this.downloadRecovery(snapshot);
    } });
    if (snapshot?.canStartFresh && this.backend?.startFreshAfterRecovery) actions.push({ label: "Start a new journey… · N", shortcut: "n", onSelect: () => {
      if (this.run.isCurrent(token)) this.confirmRecoveryJourney(snapshot);
    } });
    this.recoveryDialog = showRecoveryDialog({ title: copy.title, message: message ?? copy.message, detail: copy.detail, actions });
  }

  private confirmRecoveryJourney(snapshot: SaveRecoverySnapshot): void {
    const token = this.run.token();
    this.recoveryDialog?.destroy();
    this.recoveryDialog = showRecoveryDialog({
      title: "Start a new journey?",
      message: "You will begin again at the opening. The unreadable saved data will first be kept in a separate recovery copy on this device.",
      detail: "This does not repair the old journey. Keep a downloaded recovery copy if you want one outside this device.",
      actions: [
        { label: "Go back · Esc", shortcut: "Escape", onSelect: () => {
          if (this.run.isCurrent(token)) this.showSaveRecovery(new InvalidSaveError(), snapshot);
        } },
        { label: "Keep the old data and start a new journey", onSelect: () => {
          if (this.run.isCurrent(token)) void this.startRecoveryJourney(snapshot);
        } },
      ],
    });
  }

  private async downloadRecovery(snapshot: SaveRecoverySnapshot): Promise<void> {
    if (this.recoveringSave || !this.backend?.getRecovery) return;
    const token = this.run.token();
    this.recoveringSave = true; this.recoveryDialog?.setBusy(true);
    try {
      // Recheck identity/current bytes before exposing an account-scoped file.
      const current = await this.backend.getRecovery();
      if (!this.run.isCurrent(token)) return;
      if (!current || current.token !== snapshot.token) {
        this.showSaveRecovery(new InvalidSaveError(), current, false, "The saved data changed. Review the current recovery choices before downloading a copy.");
        return;
      }
      downloadSaveRecovery(current);
      this.recoveryDialog?.setMessage("Your browser will save a recovery file. Keep it somewhere safe. The saved journey on this device has not changed.");
    } catch {
      if (this.run.isCurrent(token)) this.recoveryDialog?.setMessage("The recovery copy could not be downloaded. Your saved data has been kept. Try loading again to review its current recovery options.");
    } finally {
      if (this.run.isCurrent(token)) { this.recoveringSave = false; this.recoveryDialog?.setBusy(false); }
    }
  }

  private async startRecoveryJourney(snapshot: SaveRecoverySnapshot): Promise<void> {
    if (this.recoveringSave || !this.backend?.startFreshAfterRecovery) return;
    const token = this.run.token();
    if (!this.run.isCurrent(token)) return;
    this.recoveringSave = true; this.recoveryDialog?.setBusy(true);
    this.recoveryDialog?.setMessage("Keeping the old data before opening a new journey…");
    try {
      const state = await this.backend.startFreshAfterRecovery(snapshot);
      if (!this.run.isCurrent(token)) return;
      this.store = new SaveStore(this.backend, state);
      this.storePromise = Promise.resolve(this.store);
      setAudioLevel(state.audioLevel);
      this.recoveryDialog?.destroy(); this.recoveryDialog = undefined;
      this.recoveringSave = false;
      this.run.release("transition");
      void this.beginTransition();
    } catch (error) {
      if (!this.run.isCurrent(token)) return;
      this.recoveringSave = false;
      await this.presentSaveLoadFailure(error, token, "A new journey could not open safely. Your saved data has been kept. Review the current choices, or try loading again.");
    }
  }

  private showSaveChoice(conflict: SaveConflict, message?: string): void {
    this.saveChoicePanel?.destroy();
    this.resolvingSave = false;
    this.saveChoicePanel = showSaveChoicePanel(conflict, source => { void this.resolveSaveChoice(source); }, message);
  }

  private async resolveSaveChoice(source: SaveSource): Promise<void> {
    if (this.resolvingSave || !this.backend?.resolveConflict) return;
    this.resolvingSave = true;
    const token = this.run.token();
    this.saveChoicePanel?.message("Keeping both versions and opening your chosen journey…", true);
    try {
      const state = await this.backend.resolveConflict(source);
      if (!this.run.isCurrent(token)) return;
      this.store = new SaveStore(this.backend, state);
      this.storePromise = Promise.resolve(this.store);
      setAudioLevel(state.audioLevel);
      this.saveChoicePanel?.destroy();
      this.saveChoicePanel = undefined;
      this.resolvingSave = false;
      this.run.release("transition");
      void this.beginTransition();
    } catch {
      if (!this.run.isCurrent(token)) return;
      const refreshed = this.backend.getConflict?.();
      if (refreshed) {
        this.showSaveChoice(refreshed, saveChoicePresentation(refreshed).retry);
      } else {
        this.resolvingSave = false;
        this.saveChoicePanel?.message("Both versions are preserved. Select a save to retry.", false);
      }
    }
  }

  private createTemporaryDevStore(
    source: SaveStore | undefined,
    satchel?: readonly string[],
  ): SaveStore {
    const state = source
      ? (JSON.parse(JSON.stringify(source.get())) as SaveState)
      : emptySave();
    applyDevUnlock(state, satchel === undefined ? {} : { satchel });
    const backend: SaveBackend = {
      load: async () => state,
      save: async () => {
        // Review actions, rewards and resets never reach the player's save.
      },
    };
    return new SaveStore(backend, state);
  }

  private playTitleDepartureWake(): void {
    this.cover?.leave();
    if (this.store?.get().reducedMotion || this.store?.get().reducedFlashes) return;
    const wash = this.add.graphics().setDepth(5).setAlpha(0);
    wash.fillStyle(0x0b0a0f, 0.2);
    wash.fillRect(0, 0, this.scale.width, this.scale.height);
    this.tweens.add({
      targets: wash,
      alpha: 0.16,
      duration: 110,
      hold: 160,
      yoyo: true,
      ease: "Sine.easeInOut",
      onComplete: () => wash.destroy(),
    });

    const portalX = TITLE_PORTAL.x;
    const portalY = TITLE_PORTAL.y;
    for (let i = 0; i < 3; i += 1) {
      const ring = this.add
        .graphics()
        .setPosition(portalX, portalY)
        .setDepth(6 + i * 0.1)
        .setAlpha(0.66 - i * 0.1);
      ring.lineStyle(2, i === 1 ? UI_HEX.brass : TITLE_PORTAL_BLUE, 0.62 - i * 0.08);
      ring.strokeEllipse(0, 0, 150 + i * 54, 230 + i * 72);
      ring.fillStyle(TITLE_PORTAL_BLUE, 0.026);
      ring.fillEllipse(0, 0, 170 + i * 50, 250 + i * 72);
      ring.setScale(0.74 + i * 0.08);

      this.tweens.add({
        targets: ring,
        alpha: 0,
        scaleX: 1.22 + i * 0.08,
        scaleY: 1.14 + i * 0.06,
        duration: 520,
        delay: i * 56,
        ease: "Sine.easeOut",
        onComplete: () => ring.destroy(),
      });
    }

    this.playTitleDepartureFlecks(TITLE_TYPEWRITER.x, TITLE_TYPEWRITER.y, portalX, portalY, 7, 0);
  }

  private playTitleDepartureFlecks(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    count: number,
    delayMs: number,
  ): void {
    const colors = [UI_HEX.brass, TITLE_PORTAL_BLUE, UI_HEX.parchment];
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      const startX = fromX + Math.cos(angle) * Phaser.Math.Between(10, 34);
      const startY = fromY + Math.sin(angle) * Phaser.Math.Between(8, 24);
      const targetX = toX + Math.cos(angle + 0.7) * Phaser.Math.Between(28, 70);
      const targetY = toY + Math.sin(angle + 0.7) * Phaser.Math.Between(36, 92);
      const fleck = this.add.graphics().setPosition(startX, startY).setDepth(7).setAlpha(0.7);
      fleck.fillStyle(colors[i % colors.length], 0.76);
      fleck.fillCircle(0, 0, 2.2 + (i % 3) * 0.8);

      this.tweens.add({
        targets: fleck,
        x: targetX,
        y: targetY,
        alpha: 0,
        scaleX: 0.32,
        scaleY: 0.32,
        duration: 320 + i * 18,
        delay: delayMs + i * 14,
        ease: "Sine.easeIn",
        onComplete: () => fleck.destroy(),
      });
    }
  }
}
