import { chapterReadout, type PlayReadout } from "../game/ui/playReadout";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import Phaser from "phaser";
import { installSoundscape, type SceneSoundscape } from "../audio/soundscapes";
import { playInteraction } from "../audio/interactions";
import { CloudSaveError, type SaveStore } from "../game/saveState";
import { homecomingLines } from "../game/homecoming";
import { NarrationManager } from "../game/narrationManager";
import { ChapterReading } from "../game/ui/chapterReading";
import { installChapterMenu } from "../game/ui/pauseMenu";
import { addIdleBreath, addLocalGroundShadow } from "../game/livingScene";
import { applySceneActorLighting } from "../game/actorLighting";
import { reducedMotion, rememberLocalSaveNotice } from "../game/presentation";
import { HomeStudy } from "../game/homeStudy";
import { selectFinalPhrase } from "../game/relicAlignment";
import { makeWrenCarryHands, makeWrenSprite, setWrenPose, preloadWren } from "../game/wren";
import { makeSiblingDrawing } from "../game/siblingDrawing";
import { SERIF } from "../game/palette";
import { cornerTicks, UI_CSS, UI_HEX } from "../game/ui/uiTheme";
import study from "../../art/references/opening-typewriter-study-clean.png";
import runa from "../../art/runa/runa-front.png";
import saga from "../../art/sibling/sibling-empty-hands.png";
import magnus from "../../art/sibling/magnus-front.png";
import sagaEmbrace from "../../art/sibling/saga-wren-embrace.png";
import magnusEmbrace from "../../art/sibling/magnus-wren-embrace.png";

/** A quiet return to the opening's people before the credits. No new choice,
 * reward, or automatic caption deadline is introduced after victory. */
export class HomecomingScene extends Phaser.Scene {
  private store!: SaveStore;
  private reading!: ChapterReading;
  private narration!: NarrationManager;
  private menu?: ReturnType<typeof installChapterMenu>;
  private leaving = false;
  private returnGeneration = 0;
  private wrenActor: Phaser.GameObjects.Container | null = null;
  private siblingActor: Phaser.GameObjects.Container | null = null;
  private reunionActor: Phaser.GameObjects.Container | null = null;
  private returnedDrawing: Phaser.GameObjects.Graphics | null = null;
  private study: HomeStudy | null = null;
  private wrenImage?: Phaser.GameObjects.Image;
  private fingers?: Phaser.GameObjects.Container;
  private drawingOnDesk = false;
  private returningDrawing = false;
  private returnStatus: Phaser.GameObjects.Text | null = null;
  private soundscape?: SceneSoundscape;

  playReadout(): PlayReadout {
    const display = chapterReadout(null, this.narration, this.reading);
    display.presentation = "story";
    display.automatic = this.leaving;
    if (this.returnStatus?.text) display.task = this.returnStatus.text;
    if (this.creditsText) display.caption = this.creditsText;
    display.large = this.store.get().textScale === "large";
    return display;
  }

  constructor() { super("HomecomingScene"); }
  init(data: { store: SaveStore }): void {
    this.returnGeneration++;
    this.clearDrawingReturn();
    this.returnStatus?.destroy(); this.returnStatus = null;
    this.store = data.store;
    this.creditsText = "";
    this.creditsPanel = undefined;
    this.touchReader = false;
    this.leaving = false;
    this.wrenActor = null;
    this.siblingActor = null;
    this.reunionActor = null;
  }
  preload(): void {
    beginAssetLoad(this);
    this.load.image("homecoming-study", study);
    this.load.image("homecoming-runa", runa);
    this.load.image("homecoming-saga", saga);
    this.load.image("homecoming-magnus", magnus);
    this.load.image("homecoming-saga-embrace", sagaEmbrace);
    this.load.image("homecoming-magnus-embrace", magnusEmbrace);
    preloadWren(this, { carry: this.store.get().wrenGender === "boy", profile: true });
  }
  create(): void {
    if (assetLoadBlocked(this)) return;
    this.soundscape = installSoundscape(this, "homecoming");
    this.menu = installChapterMenu(this, {
      store: this.store, hasClaim: () => false,
      onLeave: () => { void this.returnToLibrary(); },
      leaveLabel: "Return to library",
      leaveHint: "Your victory is saved. You can return to the library whenever you are ready.",
    });
    const bg = this.add.image(960, 540, "homecoming-study");
    bg.setScale(Math.max(1920 / bg.width, 1080 / bg.height)).setDepth(-10);
    this.add.rectangle(960, 540, 1920, 1080, 0x0b0a0f, 0.18).setDepth(-9);
    const title = this.add.text(960, 95, "Home, at last", {
      fontFamily: SERIF, fontSize: "46px", color: UI_CSS.parchment,
      stroke: "#18130e", strokeThickness: 6,
    }).setOrigin(0.5).setDepth(10);
    const { wrenGender: gender, satchel } = this.store.get();
    this.study = new HomeStudy(this, selectFinalPhrase(satchel));
    const runa = this.actor("homecoming-runa", 499, 950, 365);
    const wren = this.add.container(1000, 950).setDepth(2).setData("planted", true);
    this.wrenActor = wren;
    wren.add(addLocalGroundShadow(this, 150, 24, { alpha: .3, y: 6 }));
    const sprite = makeWrenSprite(this, gender === "boy" ? "carry" : gender ? "listen" : "front");
    this.wrenImage = sprite;
    sprite.setScale(320 / sprite.height);
    wren.add(sprite);
    addIdleBreath(this, wren, { dy: -2, durationMs: 2600 });
    this.showCarriedDrawing();
    if (gender) this.siblingActor = this.actor(gender === "boy" ? "homecoming-saga" : "homecoming-magnus", 1430, 950, gender === "boy" ? 270 : 350);
    this.narration = new NarrationManager(this, { store: this.store, framed: true, y: 260, depth: 20 });
    this.reading = new ChapterReading(this, 1005);
    this.returnStatus = this.add.text(960, 815, "", {
      fontFamily: SERIF, fontSize: "24px", color: UI_CSS.cream,
      backgroundColor: "#111724", padding: { x: 18, y: 12 },
      align: "center", wordWrap: { width: 1000 },
    }).setOrigin(.5).setDepth(1960).setVisible(false);
    const moveCredits = (enabled: boolean) => {
      this.touchReader = enabled;
      this.creditsPanel?.setVisible(!enabled);
      this.returnStatus?.setVisible(!enabled && !!this.returnStatus.text);
    };
    this.events.on("almanac-screen-keys", moveCredits);
    const lines = homecomingLines(gender, satchel);
    const generation = this.returnGeneration;
    const current = () => !this.leaving && generation === this.returnGeneration;
    const show = (index: number): void => {
      if (!current()) return;
      if (index === lines.length) { title.setText("The Portalwright's Almanac"); this.showCredits(); return; }
      if (index === 1 && !gender) this.study?.reunite();
      if (index === 2) this.study?.close(runa, () => playInteraction("close"));
      const line = lines[index];
      const finishReading = (): void => {
        if (!current()) return;
        this.reading.show(() => show(index + 1), () => this.narration.replay());
      };
      const present = (): void => {
        if (!current()) return;
        this.narration.sayRaw(line.text, { speakerName: line.speaker });
        finishReading();
      };
      if (index === 1 && gender) {
        this.narration.clear();
        if (gender === "boy") {
          this.narration.sayRaw(line.text, { speakerName: line.speaker });
          this.returnDrawingToDesk(() => this.showSiblingEmbrace(finishReading));
        } else this.showSiblingEmbrace(present);
      } else present();
    };
    show(0);
    const onKey = (event: KeyboardEvent): void => {
      if (this.leaving) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.menu?.handleKey(event)) return;
      this.reading.handleKey(event);
    };
    this.input.keyboard?.on("keydown", onKey);
    this.events.once("shutdown", () => {
      this.events.off("almanac-screen-keys", moveCredits);
      this.soundscape?.stop();
      this.returnGeneration++;
      this.leaving = true;
      this.clearDrawingReturn();
      this.returnStatus?.destroy(); this.returnStatus = null;
      this.input.keyboard?.off("keydown", onKey);
      this.reading.destroy();
      this.menu?.destroy();
    });
    this.cameras.main.fadeIn(reducedMotion(this) ? 0 : 700, 11, 10, 15);
  }
  private showCarriedDrawing(): void {
    if (this.store.get().wrenGender !== "boy" || !this.wrenActor || this.returnedDrawing) return;
    const sprite = this.wrenImage!;
    const drawing = makeSiblingDrawing(this).setPosition(0, -171).setScale(1.32, 1.28).setAngle(-2);
    this.fingers = makeWrenCarryHands(this, sprite).setScale(sprite.scaleX, sprite.scaleY);
    this.wrenActor.add([drawing, this.fingers]);
    this.returnedDrawing = drawing;
  }
  private returnDrawingToDesk(onReady: () => void): void {
    const drawing = this.returnedDrawing;
    const wren = this.wrenActor;
    if (this.leaving) return;
    if (!drawing?.scene || !wren?.scene || this.drawingOnDesk) { onReady(); return; }
    if (this.returningDrawing) return;
    this.returningDrawing = true;
    const generation = this.returnGeneration;
    const current = (): boolean => !this.leaving && generation === this.returnGeneration && !!drawing.scene && this.returnedDrawing === drawing;
    const settle = (): void => {
      if (!current()) return;
      drawing.setPosition(800, 651).setScale(1.3, .7).setAngle(-7).setDepth(3);
      playInteraction("page");
      this.drawingOnDesk = true;
      this.returningDrawing = false;
      onReady();
    };
    const place = (): void => {
      if (!current()) return;
      const at = drawing.getWorldTransformMatrix().transformPoint(0, 0);
      this.fingers?.destroy(); this.fingers = undefined;
      wren.remove(drawing);
      drawing.setPosition(at.x, at.y).setDepth(3);
      if (reducedMotion(this)) { settle(); return; }
      // Keep Wren's elbow beneath the paper until the last reach to the desk.
      const from = wren.x;
      this.tweens.add({ targets: drawing, x: 800, y: 651, scaleX: 1.3, scaleY: .7, angle: -7,
        duration: 480, ease: "Sine.easeInOut",
        onUpdate: t => {
          if (!current()) return;
          wren.x = from - 26 * Math.sin(Math.PI * t.progress);
          wren.angle = -6 - 5 * Math.sin(Math.PI * t.progress);
        }, onComplete: settle });
    };
    if (reducedMotion(this)) { place(); return; }
    const from = wren.x;
    this.tweens.add({ targets: drawing, scaleX: 1.65, scaleY: 1.52,
      duration: 390, ease: "Sine.easeInOut",
      onUpdate: t => {
        if (!current()) return;
        const k = Math.sin(t.progress * Math.PI / 2);
        wren.x = from - 110 * k;
        wren.angle = -6 * k;
      }, onComplete: place });
  }
  private clearDrawingReturn(): void {
    if (this.returnedDrawing?.scene) {
      this.tweens?.killTweensOf(this.returnedDrawing);
      this.returnedDrawing.destroy();
    }
    if (this.fingers?.scene) this.fingers.destroy();
    this.fingers = undefined;
    this.wrenImage = undefined;
    this.study?.destroy();
    this.study = null;
    this.returnedDrawing = null;
    this.drawingOnDesk = false;
    this.returningDrawing = false;
  }
  private actor(texture: string, x: number, y: number, height: number): Phaser.GameObjects.Container {
    const actor = this.add.container(x, y).setDepth(1).setData("planted", true);
    actor.add(addLocalGroundShadow(this, 180, 26, { y: 7, alpha: .3 }));
    const image = this.add.image(0, 0, texture).setOrigin(.5, 1);
    image.setScale(height / image.height);
    applySceneActorLighting(this, image);
    actor.add(image);
    addIdleBreath(this, actor, { dy: -2, durationMs: 2400 });
    return actor;
  }
  private showSiblingEmbrace(onReady: () => void): void {
    if (this.leaving) return;
    const gender = this.store.get().wrenGender;
    if (!gender || !this.wrenActor?.scene || !this.siblingActor?.scene || this.reunionActor?.scene) {
      onReady();
      return;
    }
    const generation = this.returnGeneration;
    const pair = this.add.container(1210, 950).setDepth(2).setVisible(false).setData("planted", true);
    pair.add(addLocalGroundShadow(this, 235, 26, { y: 7, alpha: 0.3 }));
    const image = this.add.image(0, 0,
      gender === "boy" ? "homecoming-saga-embrace" : "homecoming-magnus-embrace").setOrigin(0.5, 1);
    image.setScale((gender === "boy" ? 340 : 365) / image.height);
    applySceneActorLighting(this, image);
    pair.add(image);
    this.reunionActor = pair;
    const wren = this.wrenActor;
    const sibling = this.siblingActor;
    this.tweens.killTweensOf(wren);
    this.tweens.killTweensOf(sibling);
    const settle = (): void => {
      if (this.leaving || generation !== this.returnGeneration || !pair.scene || this.reunionActor !== pair) return;
      wren.setVisible(false);
      sibling.setVisible(false);
      pair.setVisible(true);
      this.study?.reunite();
      addIdleBreath(this, pair, { dy: -2, durationMs: 2700 });
      onReady();
    };
    if (reducedMotion(this)) {
      settle();
      return;
    }
    const sprite = this.wrenImage!;
    setWrenPose(sprite, "walk");
    sprite.setScale(320 / sprite.height);
    const duration = gender === "boy" ? 640 : 450;
    this.tweens.add({ targets: wren, x: 1165, angle: 2, duration, ease: "Sine.easeInOut",
      onUpdate: t => { sprite.y = -7 * Math.abs(Math.sin(3 * Math.PI * t.progress)); } });
    this.tweens.add({ targets: sibling, x: 1255, angle: -4, duration, ease: "Sine.easeInOut", onComplete: settle });
  }
  private creditsText = "";
  private creditsPanel?: Phaser.GameObjects.Container;
  private touchReader = false;

  private showCredits(): void {
    this.soundscape?.setMood("credits");
    this.narration.clear();
    const panel = this.add.container(960, 365).setDepth(25);
    this.creditsPanel = panel;
    panel.setVisible(!this.touchReader);
    const bg = this.add.graphics();
    bg.fillStyle(UI_HEX.panel, .97).fillRoundedRect(-500, -180, 1000, 360, 14);
    bg.lineStyle(2, UI_HEX.brass, .8).strokeRoundedRect(-500, -180, 1000, 360, 14);
    panel.add([bg, cornerTicks(this, 1000, 360, { inset: 12, size: 18, width: 2 })]);
    const credits = [
      ["A story about words and the people who keep them.", -108, 28],
      ["For my son, who dreamed up this world with me.", -20, 32],
      ["Written and built by Justin.", 42, 28],
      ["Continue to return to the library.", 116, 24],
    ] as const;
    // The touch reader labels its own Continue key.
    this.creditsText = credits.slice(0, -1).map(([line]) => line).join("\n");
    credits.forEach(([text, y, size]) => panel.add(this.add.text(0, y as number, text as string, {
      fontFamily: SERIF, fontSize: `${size}px`, color: UI_CSS.cream,
    }).setOrigin(.5)));
    this.reading.show(() => { void this.returnToLibrary(); }, null);
  }
  private async returnToLibrary(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    const generation = ++this.returnGeneration;
    const store = this.store;
    this.returnStatus?.setText("Keeping your victory before returning to the library…").setVisible(!this.touchReader);
    store.update((s) => {
      const battle = s.realms["great-battle"];
      if (battle?.cleared && battle.choices.homecomingStarted === "yes") {
        battle.choices.homecomingCompleted = "yes";
      }
    });
    try { await store.flush(); }
    catch (error) {
      if (generation !== this.returnGeneration) return;
      if (error instanceof CloudSaveError) rememberLocalSaveNotice(this);
      else {
        this.leaving = false;
        this.returnStatus?.setText("Saving could not finish. Your victory is still here.\nContinue to try again.").setVisible(!this.touchReader);
        this.reading.show(() => { void this.returnToLibrary(); }, null);
        return;
      }
    }
    if (generation !== this.returnGeneration) return;
    this.clearDrawingReturn();
    this.scene.start("PortalChamberScene", { store: this.store, arrival: "great-battle" });
  }
}
