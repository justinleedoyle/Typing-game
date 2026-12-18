import { playChime, playClack, playClaim, playInteraction } from "../audio/interactions";
import { chapterReadout, type PlayReadout } from "../game/ui/playReadout";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import Phaser from "phaser";
import { applySceneActorLighting } from "../game/actorLighting";
import { NarrationManager } from "../game/narrationManager";
import { OPENING_STEPS, openingStep, type OpeningStep } from "../game/chapterFlow";
import { ChapterReading } from "../game/ui/chapterReading";
import { installChapterMenu } from "../game/ui/pauseMenu";
import { installSoundscape } from "../audio/soundscapes";
import { reducedMotion, reducedFlashes } from "../game/presentation";
import { PALETTE_HEX } from "../game/palette";
import type { SaveStore } from "../game/saveState";
import { TypingGuide } from "../game/ui/typingGuide";
import { TypingInputController } from "../game/typingInput";
import { StudyResponse, type StudyWord } from "../game/studyResponse";
import { TextWordTarget } from "../game/wordTarget";
import {
  addAmbientDrift,
  addBackdropDrift,
  addContainerWake,
  addIdleBreath,
  addLocalGroundShadow,
  addLivingLight,
  playActorAttention,
} from "../game/livingScene";
import openingBackdrop from "../../art/references/opening-typewriter-study-clean.png";
import { makeQuietLordSprite, preloadQuietLord } from "../game/quietLord";
import { makeWrenCarryHands, makeWrenSprite, preloadWren, setWrenPose } from "../game/wren";
import { makeSiblingDrawing } from "../game/siblingDrawing";
import runaSprite from "../../art/runa/runa-front.png";
import siblingSprite from "../../art/sibling/sibling-front.png";
import siblingEmptyHands from "../../art/sibling/sibling-empty-hands.png";
import magnusSprite from "../../art/sibling/magnus-front.png";

interface OpeningSceneData {
  store: SaveStore;
}

// Stand the two folded leaves on the bottom shelf, clear of the chair.
// Its right end is a few pixels lower in the painted perspective.
const IDENTITY_CHOICE_TARGET = { x: 985, y: 528 };
const IDENTITY_CARD_W = 203;
const IDENTITY_CARD_H = 116;
const IDENTITY_CARD_OFFSET_X = 122;
// The first paper edge, before the roller moves and the camera drifts.
const NAME_TARGET = { x: 494, y: 488 };
const TYPEWRITER_SOURCE = { x: 552, y: 625 };
const PORTAL_TARGET = { x: 1510, y: 610 };
const TREE_RUNE = { x: 1441, y: 528 };
interface PortalFleckPoint {
  x: number;
  y: number;
  color: number;
}

interface StudyTargetOptions {
  word: StudyWord;
  choice?: boolean;
  x: number;
  y: number;
  fontSize: number;
  frame?: "banner" | "inscription" | "paper";
  onSettled: () => void;
  onComplete: () => void;
}

export class OpeningScene extends Phaser.Scene {
  private store!: SaveStore;
  private guide?: TypingGuide;
  private typingInput!: TypingInputController;
  private narration!: NarrationManager;
  private reading!: ChapterReading;
  private chapterMenu?: ReturnType<typeof installChapterMenu>;

  // The Quiet Lord's first foreshadowing — faint silhouette during Beat 6.
  private quietLordSprite: Phaser.GameObjects.Image | null = null;
  private runaActor: Phaser.GameObjects.Container | null = null;
  private siblingActor: Phaser.GameObjects.Container | null = null;
  private siblingPortrait: Phaser.GameObjects.Image | null = null;
  private openingWren: Phaser.GameObjects.Container | null = null;
  private openingWrenSprite: Phaser.GameObjects.Image | null = null;
  private openingDepartureStarted = false;
  private carryingHands?: Phaser.GameObjects.Container;
  private carriedKeepsake: Phaser.GameObjects.Graphics | null = null;
  private study?: StudyResponse;
  private identityChoiceCards: Phaser.GameObjects.Container[] = [];

  // §5.5.2 — Wren is gender-selectable. Cached from saveState in init(); set
  // by Beat 2.5 on first run; used by beat3 (sibling appearance + dialogue),
  // drawSibling() (sprite tint + scale), and beat9 (sibling farewell).
  private wrenGender: "girl" | "boy" | null = null;

  // Beat 2.5 spawns two simultaneous targets; track them so the unpicked
  // target can be cleared when its sibling is claimed.
  private beat2_5Targets: TextWordTarget[] = [];

  private awaitingSibling = false;

  playReadout(): PlayReadout {
    const display = chapterReadout(this.typingInput, this.narration, this.reading);
    if (this.awaitingSibling) display.presentation = "story";
    display.storyAction = true;
    display.large = this.store.get().textScale === "large";
    if (display.words?.length) display.guide = this.guide?.cue;
    return display;
  }

  constructor() {
    super("OpeningScene");
  }

  init(data: OpeningSceneData): void {
    this.clearCarriedKeepsake();
    this.store = data.store;
    // Stale sprite reference from a previous run; clear before Beat 6.
    this.quietLordSprite = null;
    this.runaActor = null;
    this.siblingActor = null;
    this.siblingPortrait = null;
    this.openingWren = null;
    this.openingWrenSprite = null;
    this.openingDepartureStarted = false;
    this.awaitingSibling = false;
    this.study = undefined;
    this.identityChoiceCards = [];
    // Honor an existing gender choice on revisit / New Game+; null on a
    // truly fresh save so Beat 2.5 will prompt.
    this.wrenGender = this.store.get().wrenGender;
    this.beat2_5Targets = [];
    this.chapterMenu = undefined;
  }

  preload(): void {
    beginAssetLoad(this);
    this.load.image("opening-backdrop", openingBackdrop);
    this.load.image("runa-sprite", runaSprite);
    this.load.image("sibling-sprite", siblingSprite);
    this.load.image("sibling-empty-hands", siblingEmptyHands);
    this.load.image("magnus-sprite", magnusSprite);
    preloadQuietLord(this);
    preloadWren(this, { carry: this.wrenGender !== "girl", profile: true });
  }

  create(): void {
    if (assetLoadBlocked(this)) return;
    this.chapterMenu = installChapterMenu(this, {
      store: this.store,
      hasClaim: () => !!this.typingInput && (this.typingInput.hasClaim() || this.typingInput.getTypingBuffer().length > 0),
      onLeave: () => {
        this.scene.start("TitleScene");
      },
      leaveHint: "If you leave, choose Continue on the title screen to return to the study.",
    });
    const { width } = this.scale;

    // ── Painted study backdrop ───────────────────────────────────────────────
    const backdrop = this.add.image(0, 0, "opening-backdrop").setOrigin(0);
    const painting = this.add.container(0, 0, [backdrop]).setSize(backdrop.width, backdrop.height)
      .setDisplaySize(width, this.scale.height).setDepth(-100);
    this.study = new StudyResponse(this, painting);
    addBackdropDrift(this, painting, { durationMs: 15000, driftX: -4, driftY: -3 });
    addAmbientDrift(this, {
      kind: "mote",
      count: 26,
      depth: -2,
      area: { x: 80, y: 90, width: this.scale.width - 160, height: 760 },
      alpha: 0.18,
      minSize: 1.5,
      maxSize: 3.5,
      driftX: 42,
      driftY: -75,
      minDurationMs: 8500,
      maxDurationMs: 15000,
    });
    addLivingLight(this, {
      x: TYPEWRITER_SOURCE.x,
      y: TYPEWRITER_SOURCE.y,
      width: 250,
      height: 160,
      color: 0xf0ad58,
      alpha: 0.09,
      durationMs: 2200,
    });
    addLivingLight(this, {
      ...TREE_RUNE,
      width: 145,
      height: 215,
      color: 0x9fd7ff,
      alpha: 0.065,
      durationMs: 3200,
      delayMs: 600,
      scale: 1.045,
    });
    addAmbientDrift(this, {
      kind: "mote",
      count: 10,
      depth: -1.4,
      area: { x: 120, y: 360, width: this.scale.width - 240, height: 440 },
      alpha: 0.13,
      minSize: 3,
      maxSize: 7,
      driftX: 24,
      driftY: -62,
      minDurationMs: 6800,
      maxDurationMs: 12000,
    });
    this.startStudySourceWakes();

    // ── Narrator text ────────────────────────────────────────────────────────
    this.narration = new NarrationManager(this, {
      store: this.store,
      y: 120,
      framed: true,
      onSpeak: (speakerName) => this.attendSpeaker(speakerName),
    });

    // ── Input ────────────────────────────────────────────────────────────────
    this.typingInput = new TypingInputController(this.store, playClack);
    this.guide = new TypingGuide(this, this.typingInput,
      () => this.reading?.prompt() || this.awaitingSibling ? undefined
        : this.beat2_5Targets.length ? "identity" : "study",
      () => 1000);
    this.typingInput.setKeystrokeHooks({
      onCorrect: () => this.guide?.progress(),
      onMiss: () => {
        this.guide?.miss();
        if (!reducedMotion(this)) this.cameras.main.shake(80, 0.002);
      },
      onClaim: () => playClaim(),
    });
    this.reading = new ChapterReading(this, 1000);

    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.events.on(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.study = undefined;
      this.reading.destroy();
      this.chapterMenu?.destroy();
      this.typingInput.reset();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
      this.clearIdentityChoiceCards();
      this.clearCarriedKeepsake();
      this.siblingPortrait = null;
      this.openingWren = null;
      this.openingWrenSprite = null;
    });

    // ── Beat sequence ────────────────────────────────────────────────────────
    installSoundscape(this, "home");
    this.resumeOpening();
  }

  private checkpoint(step: OpeningStep): void {
    this.store.setCheckpoint({ scene: "OpeningScene", step, data: {} });
  }

  private readThen(next: () => void): void {
    this.reading.show(next, () => this.narration.replay());
  }

  private resumeOpening(): void {
    const saved = this.store.get().checkpoint;
    const step = openingStep(saved?.scene === "OpeningScene" ? saved.step : undefined);
    this.study?.restore(step);
    const index = OPENING_STEPS.indexOf(step);
    if (index > 1) this.drawRuna();
    if (index > 3) this.drawSibling();
    const routes: Record<OpeningStep, () => void> = {
      arrival: () => this.beat1(), runa: () => this.beat2(),
      identity: () => this.beat2_5(), sibling: () => this.beat3(),
      name: () => this.beat4(), typewriter: () => this.beat5(),
      almanac: () => this.beat6(), "portal-wakes": () => this.beat7(),
      "portal-name": () => this.beat8(), farewell: () => this.beat9(true),
      departure: () => this.beat10(),
    };
    routes[step]();
  }

  private startStudySourceWakes(): void {
    const typewriter = this.add.container(TYPEWRITER_SOURCE.x, TYPEWRITER_SOURCE.y);
    addContainerWake(this, typewriter, {
      kind: "ember",
      intervalMs: 520,
      spreadX: 44,
      spreadY: 18,
      color: PALETTE_HEX.brass,
      alpha: 0.22,
      size: 2.8,
      depth: -0.75,
      driftX: 18,
      driftY: -34,
      durationMs: 980,
    });

    const portal = this.add.container(TREE_RUNE.x, TREE_RUNE.y);
    addContainerWake(this, portal, {
      kind: "mote",
      intervalMs: 640,
      spreadX: 66,
      spreadY: 120,
      color: PALETTE_HEX.frost,
      alpha: 0.16,
      size: 3.1,
      depth: -0.8,
      driftX: 28,
      driftY: -44,
      durationMs: 1200,
    });
  }

  // ── Beats ──────────────────────────────────────────────────────────────────

  /** Beat 1 — Narrator intro, held until the reader continues. */
  private beat1(): void {
    this.checkpoint("arrival");
    this.narration.say("opening_beat1_intro", { speakerName: null });
    this.readThen(() => this.beat2());
  }

  /** Beat 2 — Reveal Runa by the lamp and wait for the reader. If Wren's
   *  gender is already in saveState (revisit / New Game+), skip the identity
   *  prompt and go straight to the sibling appearance; otherwise route through
   *  Beat 2.5 to capture the choice. */
  private beat2(): void {
    this.checkpoint("runa");
    this.narration.say("opening_beat2_runa_descends", { speakerName: null });
    this.drawRuna();
    const next = this.wrenGender === null ? () => this.beat2_5() : () => this.beat3();
    // Reading pace belongs to the player; continued/replayed lines do not alter identity.
    this.readThen(next);
  }

  /** Beat 2.5 — §5.5.2 gender choice. Runa asks who Wren is; player types
   *  "boy" or "girl". Persisted to saveState so the rest of the opening
   *  (sibling sprite, dialogue, farewell) branches correctly and so future
   *  revisits skip the prompt. */
  private beat2_5(): void {
    if (this.wrenGender !== null) { this.beat3(); return; }
    this.checkpoint("identity");
    this.setNarrator(
      "Who have I called downstairs? Type the word on one card.",
      "Runa",
    );
    this.drawIdentityChoiceCards();

    const pick = (gender: "boy" | "girl") => {
      // The controller has removed the winner. Retire its counterpart
      // now, leaving only the winner alive for its own completion effect.
      for (const t of this.beat2_5Targets) {
        this.typingInput.unregister(t);
        if (!t.isComplete()) t.destroy();
      }
      this.clearIdentityChoiceCards(gender);
      this.beat2_5Targets = [];
      this.narration.clear();
      this.awaitingSibling = true;
      this.wrenGender = gender;
      this.store.update((s) => {
        s.wrenGender = gender;
      });
      this.checkpoint("sibling");
    };
    const revealSibling = () => {
      playChime();
      this.time.delayedCall(700, () => this.beat3());
    };
    const boyX = IDENTITY_CHOICE_TARGET.x - IDENTITY_CARD_OFFSET_X;
    const girlX = IDENTITY_CHOICE_TARGET.x + IDENTITY_CARD_OFFSET_X;
    const choiceY = IDENTITY_CHOICE_TARGET.y;

    const boy = this.makeStudyTarget({
      word: "boy", choice: true,
      x: boyX,
      y: choiceY - 2,
      fontSize: 50,
      frame: "paper",
      onSettled: () => pick("boy"),
      onComplete: revealSibling,
    });
    const girl = this.makeStudyTarget({
      word: "girl", choice: true,
      x: girlX,
      y: choiceY + 2,
      fontSize: 50,
      frame: "paper",
      onSettled: () => pick("girl"),
      onComplete: revealSibling,
    });
    this.typingInput.register(boy);
    this.typingInput.register(girl);
    // The words belong to the paper. Leave both readable and still the
    // instant a player can choose, including on a resumed identity page.
    this.beat2_5Targets = [boy, girl];
  }

  /** Beat 3 — Sibling appears and the reader controls the farewell pace. Branches on wrenGender:
   *  boy Wren → Saga (small, curious, drawing); girl Wren → Magnus (taller,
   *  half-amused, half-worried). Dialogue lines are spec-locked per §5.5.2. */
  private beat3(): void {
    this.awaitingSibling = false;
    this.checkpoint("sibling");
    const isBoy = this.wrenGender === "boy";
    this.setNarrator(
      isBoy
        ? "At the doorway, a small figure in nightclothes hangs back, a drawing held to the chest like a shield. “Are the portals really real, Runa?”"
        : "At the doorway, a taller figure leans in the frame, arms folded over a worry they are trying to wear as a joke. “You don’t have to do this. There has to be another way.”",
      isBoy ? "Saga" : "Magnus",
    );
    this.drawSibling();
    this.readThen(() => this.beat4());
  }

  /** Beat 4 — Type your name. */
  private beat4(): void {
    this.checkpoint("name");
    this.narration.say("opening_beat4_type_name");

    const target = this.makeStudyTarget({
      word: "Wren",
      x: NAME_TARGET.x,
      y: NAME_TARGET.y,
      fontSize: 44,
      onSettled: () => this.checkpoint("typewriter"),
      onComplete: () => this.onBeat4Complete(),
    });
    this.typingInput.register(target);
    this.stageStudyTarget(target);
  }

  private onBeat4Complete(): void {
    playChime();
    this.time.delayedCall(500, () => this.beat5());
  }

  /** Beat 5 — Type the typewriter's name. */
  private beat5(): void {
    this.checkpoint("typewriter");
    this.narration.say("opening_beat5_type_typewriter");

    const target = this.makeStudyTarget({
      word: "Bjarn",
      x: NAME_TARGET.x,
      y: NAME_TARGET.y,
      fontSize: 42,
      onSettled: () => this.checkpoint("almanac"),
      onComplete: () => this.onBeat5Complete(),
    });
    this.typingInput.register(target);
    this.stageStudyTarget(target);
  }

  private onBeat5Complete(): void {
    playChime();
    this.time.delayedCall(400, () => this.beat6());
  }

  /** Beat 6 — The Almanac speech. Quiet Lord lingers visibly through the
   *  doorway so the player has time to notice him while reading the line. */
  private beat6(): void {
    this.checkpoint("almanac");
    this.narration.say("opening_beat6_almanac_speech");
    this.fadeInQuietLord();
    // The silhouette stays until the player has read the complete speech.
    this.readThen(() => {
      this.fadeOutQuietLord();
      this.beat7();
    });
  }

  /** First foreshadowing — a faint silhouette through the open doorway as
   *  Runa names him. Slower fade-in so the eye catches the change. */
  private fadeInQuietLord(): void {
    if (this.quietLordSprite) return;
    this.quietLordSprite = makeQuietLordSprite(this)
      .setPosition(1500, 980)
      .setDepth(-10)
      .setAlpha(0);
    this.tweens.add({
      targets: this.quietLordSprite,
      alpha: 0.55,
      duration: 1800,
      ease: "Sine.easeOut",
    });
  }

  private fadeOutQuietLord(): void {
    if (!this.quietLordSprite) return;
    const sprite = this.quietLordSprite;
    this.quietLordSprite = null;
    this.tweens.add({
      targets: sprite,
      alpha: 0,
      duration: 1100,
      ease: "Sine.easeIn",
      onComplete: () => sprite.destroy(),
    });
  }

  /** Start at the painted rune. Typing lights the arch and the stair treads. */
  private beat7(): void {
    this.checkpoint("portal-wakes");
    this.study?.wake(0);
    this.narration.say("opening_beat7_portal_wakes");
    this.readThen(() => this.beat8());
  }

  /** Beat 8 — Wake the arch. The player names the destination in the chamber. */
  private beat8(): void {
    this.checkpoint("portal-name");
    this.showOpeningWren();
    this.narration.say("opening_beat8_winter_woken");

    const target = this.makeStudyTarget({
      word: "wake",
      x: PORTAL_TARGET.x,
      y: PORTAL_TARGET.y,
      fontSize: 38,
      onSettled: () => this.checkpoint("farewell"),
      onComplete: () => this.onBeat8Complete(),
    });
    this.typingInput.register(target);
    this.stageStudyTarget(target);
  }

  private onBeat8Complete(): void {
    playInteraction("arch");
    this.beat9();
  }

  /** Beat 9 — Sibling farewell. Spec-locked dialogue per §5.5.2: Saga keeps
   *  the drawing line; Magnus says he'll be here, don't take long. */
  private beat9(restored = false): void {
    this.checkpoint("farewell");
    const isBoy = this.wrenGender === "boy";
    this.setNarrator(
      isBoy
        ? "Saga holds out the drawing at last. “Wren. I made you something.” A house, with a light in the window."
        : "Magnus looks from you to the open door. “Wren. I’ll be here. Don’t take long.”",
      isBoy ? "Saga" : "Magnus",
    );
    this.playSiblingFarewell(restored);
    this.readThen(() => this.beat10());
  }

  /** Beat 10 — Bridge to the Portal Chamber. Frames the hub as the next room
   *  Wren walks into, not a redundant second scene. */
  private beat10(): void {
    this.checkpoint("departure");
    this.showOpeningWren();
    this.receiveSiblingKeepsake(true);
    this.narration.say("opening_beat10_bridge_to_hub", { speakerName: null });
    this.readThen(() => {
      this.store.update((s) => {
        s.typewriterAwakened = true;
      });
      this.store.clearCheckpoint();
      this.playOpeningPortalTravel();
      this.time.delayedCall(560, () => {
        this.cameras.main.fadeOut(700, 11, 10, 15);
        this.cameras.main.once(
          Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
          () => {
            this.scene.start("PortalChamberScene", {
              store: this.store,
              arrival: "opening",
            });
          },
        );
      });
    });
  }

  private playOpeningPortalTravel(): void {
    const portal = { ...TREE_RUNE, color: PALETTE_HEX.frost };
    const wren = this.stageOpeningWrenDeparture();
    this.study?.departure();
    playActorAttention(this, this.runaActor, { scale: 1.018, durationMs: 260 });
    playActorAttention(this, this.siblingActor, { scale: 1.035, durationMs: 300 });

    if (reducedMotion(this) || reducedFlashes(this)) return;
    this.playOpeningPortalFlecks({ ...TYPEWRITER_SOURCE, color: PALETTE_HEX.brass }, portal, 7, 90);
    if (wren?.active) {
      this.playOpeningPortalFlecks(
        { x: wren.x, y: wren.y - 112, color: PALETTE_HEX.cream },
        portal,
        8,
        30,
      );
    }
    if (this.siblingActor?.active) {
      this.playOpeningPortalFlecks(
        { x: this.siblingActor.x, y: this.siblingActor.y - 150, color: PALETTE_HEX.brass },
        portal,
        6,
        40,
      );
    }
  }

  /** The same grounded Wren can receive Saga's drawing before crossing. */
  private showOpeningWren(): Phaser.GameObjects.Container {
    if (this.openingWren?.scene) return this.openingWren;

    const actor = this.add.container(982, 936).setDepth(0).setAlpha(0);
    const sprite = makeWrenSprite(this, this.textures.exists("wren-profile") ? "listen" : "front");
    sprite.setScale(320 / sprite.height);
    actor.add(addLocalGroundShadow(this, 140, 24, { y: 6, alpha: 0.3 }));
    actor.add(sprite);
    this.openingWren = actor;
    this.openingWrenSprite = sprite;

    this.tweens.add({
      targets: actor,
      alpha: 0.96,
      duration: reducedMotion(this) ? 0 : 120,
      ease: "Sine.easeOut",
    });
    return actor;
  }

  private stageOpeningWrenDeparture(): Phaser.GameObjects.Container | null {
    const actor = this.showOpeningWren();
    if (this.openingDepartureStarted) return actor;
    this.openingDepartureStarted = true;
    this.tweens.killTweensOf(actor);
    actor.setAlpha(1);
    // Tuck the paper away before changing to the stepping pose. Otherwise
    // both the paper and the painted carrying hands follow an empty sleeve.
    this.clearCarriedKeepsake();
    if (this.openingWrenSprite) {
      setWrenPose(this.openingWrenSprite, "walk");
      this.openingWrenSprite.setScale(320 / this.openingWrenSprite.height);
    }
    this.tweens.add({
      targets: actor,
      x: reducedMotion(this) ? actor.x : PORTAL_TARGET.x - 20,
      y: reducedMotion(this) ? actor.y : PORTAL_TARGET.y + 130,
      alpha: 0.14,
      scaleX: reducedMotion(this) ? 1 : 0.9,
      scaleY: reducedMotion(this) ? 1 : 0.9,
      duration: 520,
      ease: "Sine.easeIn",
    });
    return actor;
  }

  private receiveSiblingKeepsake(immediate = false): void {
    if (this.wrenGender !== "boy" || this.openingDepartureStarted) return;
    const finish = (paper: Phaser.GameObjects.Graphics) => {
      paper.setPosition(0, -171).setScale(1.32, 1.28).setAngle(-2).setAlpha(1);
    };
    if (this.carriedKeepsake?.scene) {
      if (immediate || reducedMotion(this)) {
        this.tweens.killTweensOf(this.carriedKeepsake);
        finish(this.carriedKeepsake);
      }
      return;
    }
    if (!this.siblingActor?.scene || !this.siblingPortrait?.scene ||
        !this.textures.exists("sibling-empty-hands")) return;
    const world = this.siblingActor.getWorldTransformMatrix().transformPoint(6, -110);
    const wren = this.showOpeningWren();
    const sprite = this.openingWrenSprite!;
    setWrenPose(sprite, "carry");
    sprite.setScale(320 / sprite.height);
    const start = wren.getWorldTransformMatrix().applyInverse(world.x, world.y);
    this.siblingPortrait.setTexture("sibling-empty-hands");
    this.siblingPortrait.setScale(270 / this.siblingPortrait.height);
    // The paper only becomes a separate object when Saga lets go.
    const paper = makeSiblingDrawing(this);
    this.carriedKeepsake = paper;
    wren.add(paper);
    this.carryingHands = makeWrenCarryHands(this, sprite).setScale(sprite.scaleX, sprite.scaleY);
    wren.add(this.carryingHands);
    if (immediate || reducedMotion(this)) {
      finish(paper);
      if (!immediate) playInteraction("page");
      return;
    }
    // Keep the paper at full opacity as the receiving figure comes into view.
    this.tweens.killTweensOf(wren);
    wren.setAlpha(1);
    paper.setPosition(start.x, start.y).setScale(1.08, 1.55).setAngle(-6);
    this.tweens.add({
      targets: paper, x: 0, y: -171, scaleX: 1.32, scaleY: 1.28, angle: -2,
      alpha: 1, duration: 780, ease: "Sine.easeInOut",
      // Let the arch finish ringing before the drawing reaches Wren's hands.
      onComplete: () => {
        if (this.carriedKeepsake === paper && paper.scene && !this.openingDepartureStarted) playInteraction("page");
      },
    });
  }

  private clearCarriedKeepsake(): void {
    this.carryingHands?.destroy();
    this.carryingHands = undefined;
    if (this.carriedKeepsake?.scene) {
      this.tweens?.killTweensOf(this.carriedKeepsake);
      this.carriedKeepsake.destroy();
    }
    this.carriedKeepsake = null;
  }

  private playOpeningPortalFlecks(
    from: PortalFleckPoint,
    to: PortalFleckPoint,
    count: number,
    delayMs: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const startX = from.x + Math.cos(angle) * Phaser.Math.Between(10, 34);
      const startY = from.y + Math.sin(angle) * Phaser.Math.Between(8, 24);
      const targetX = to.x + Math.cos(angle + 0.7) * Phaser.Math.Between(28, 70);
      const targetY = to.y + Math.sin(angle + 0.7) * Phaser.Math.Between(36, 92);
      const fleck = this.add
        .graphics()
        .setPosition(startX, startY)
        .setDepth(0.5)
        .setAlpha(0.72);
      fleck.fillStyle(i % 2 === 0 ? from.color : to.color, 0.8);
      fleck.fillCircle(0, 0, Phaser.Math.FloatBetween(2.2, 4.2));

      this.tweens.add({
        targets: fleck,
        x: targetX,
        y: targetY,
        alpha: 0,
        scaleX: 0.28,
        scaleY: 0.28,
        duration: 340 + i * 24,
        delay: delayMs + i * 18,
        ease: "Sine.easeIn",
        onComplete: () => fleck.destroy(),
      });
    }
  }

  // ── Input ──────────────────────────────────────────────────────────────────

  private onKeyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey) return;
    if (this.chapterMenu?.handleKey(event)) return;
    if (this.reading.handleKey(event)) return;
    this.typingInput.handleChar(event.key);
  }

  // ── Narrator helper ────────────────────────────────────────────────────────

  private setNarrator(text: string, speakerName: string | null = null): void {
    this.narration.sayRaw(text, { speakerName });
  }

  private attendSpeaker(speakerName: string | null): void {
    if (speakerName === "Runa") {
      playActorAttention(this, this.runaActor, { scale: 1.015, durationMs: 190 });
    } else if (speakerName === "Saga" || speakerName === "Magnus") {
      playActorAttention(this, this.siblingActor, { scale: 1.025, durationMs: 780 });
    }
  }

  private playSiblingFarewell(restored = false): void {
    playActorAttention(this, this.siblingActor, {
      scale: 1.03,
      durationMs: 1100,
    });
    const wren = this.showOpeningWren();
    this.receiveSiblingKeepsake(restored);
    if (this.wrenGender === "girl") {
      playActorAttention(this, this.openingWrenSprite, { towardX: wren.x + 240, scale: 1.045, durationMs: 1150 });
    }
  }

  private makeStudyTarget(opts: StudyTargetOptions): TextWordTarget {
    const onSheet = opts.word === "Wren" || opts.word === "Bjarn";
    const target = new TextWordTarget({
      scene: this,
      word: opts.word,
      choice: opts.choice,
      x: opts.x,
      y: opts.y,
      fontSize: opts.fontSize,
      outline: opts.frame !== "paper",
      paper: opts.frame === "paper",
      frame: opts.frame === "paper" ? undefined : opts.frame ?? "inscription",
      fixedToProp: true,
      burstColor: null,
      onProgress: cursor => this.study?.progress(opts.word, cursor),
      onSettled: opts.onSettled,
      onComplete: () => {
        if (onSheet) this.study?.releasePaperWord();
        opts.onComplete();
      },
    });
    if (onSheet) this.study?.bindPaperWord(target);
    return target;
  }

  private stageStudyTarget(target: TextWordTarget): void {
    target.playEntryWake({ delayMs: 80, durationMs: 250 });
  }

  private drawIdentityChoiceCards(): void {
    this.clearIdentityChoiceCards();
    this.identityChoiceCards = [this.drawIdentityChoiceCard("boy"), this.drawIdentityChoiceCard("girl")];
  }

  private drawIdentityChoiceCard(word: "boy" | "girl"): Phaser.GameObjects.Container {
    const side = word === "boy" ? -1 : 1;
    const x = IDENTITY_CHOICE_TARGET.x + IDENTITY_CARD_OFFSET_X * side;
    const y = IDENTITY_CHOICE_TARGET.y + 2 * side;
    const card = this.add.container(x, y).setName(word).setDepth(-0.35);
    const g = this.add.graphics();
    // A folded scrap held by a brass tack. The narrow spine follows the
    // book's shadow, and the near, lit edge meets the shelf under the word.
    const paper = [{ x: -93, y: -54 }, { x: -36, y: -52 }, { x: 66, y: -56 },
      { x: 92, y: -44 }, { x: 99, y: 54 }, { x: 24, y: 53 },
      { x: 18, y: 51 }, { x: 14, y: 54 }, { x: -98, y: 52 }];
    g.fillStyle(0x0d0907, 0.84).fillEllipse(7, 57, 215, 14);
    g.fillStyle(0x1f130d).fillPoints(paper.map(p => ({x: p.x + 5, y: p.y - 2})), true);
    g.fillStyle(0x714124).fillPoints(paper.map(p => ({x: p.x, y: p.y + 4})), true);
    g.fillStyle(side < 0 ? 0xd9ab75 : 0xd3a578).fillPoints(paper, true);
    g.fillStyle(0xffe8ad, 0.29).fillTriangle(-93, -53, 66, -55, -98, 51);
    g.fillStyle(0xffdc9e, 0.16).fillTriangle(-98, 51, 65, -55, 95, 51);
    g.fillStyle(0x7e4020, 0.16).fillTriangle(-95, 49, 85, 37, 99, 53);
    g.fillStyle(0x683a24, 0.3).fillTriangle(92, -44, 99, 54, 89, 52);
    g.fillStyle(0x6e381d, 0.27).fillTriangle(65, -55, 65, -25, 93, -43);
    g.fillStyle(0xffdfa2).fillTriangle(65, -55, 70, -34, 92, -44);
    g.lineStyle(2, 0xffd899, 0.77).lineBetween(-92, -53, -97, 50);
    g.lineStyle(2, 0x532411, 0.55).lineBetween(92, -42, 98, 52);
    g.lineStyle(1, 0x6e401e, 0.46).lineBetween(-75, 30, 75, 30);
    for (let i = 0; i < 90; i++) {
      g.fillStyle(i % 3 ? 0x95512c : 0xffefba, 0.13)
        .fillEllipse((i * 71) % 162 - 81, (i * 23) % 85 - 39, 1 + (i % 5), 1.1);
    }
    g.fillStyle(0x3b1d11, 0.7).fillEllipse(1, -34, 15, 9);
    g.fillStyle(0x9f6026).fillCircle(0, -38, 6);
    g.fillStyle(0xffdc90).fillEllipse(-1, -40, 7, 4);
    card.add(g);
    this.study?.bindCard(word, card);
    // A picture can teach the spelling, but only typing makes the choice.
    card.setSize(IDENTITY_CARD_W, IDENTITY_CARD_H).setInteractive({ useHandCursor: true })
      .on("pointerdown", () => this.guide?.explain(word));
    return card;
  }

  private clearIdentityChoiceCards(chosen?: "boy" | "girl"): void {
    const cards = [...this.identityChoiceCards];
    this.identityChoiceCards = [];
    for (const card of cards) {
      this.tweens.killTweensOf(card);
      if (!chosen || !card.scene) {
        card.destroy();
        continue;
      }
      card.disableInteractive();
      // Keep the chosen ink and its pen stroke together during the existing
      // sibling entrance. Both cards stop accepting input on the last key.
      const signed = card.name === chosen;
      if (signed) this.beat2_5Targets.find(t => t.isComplete())?.leaveInkOn(card);
      this.tweens.add({
        targets: card,
        alpha: 0,
        delay: signed ? 640 : 0,
        duration: signed ? 340 : 285,
        ease: "Sine.easeIn",
        onComplete: () => card.destroy(),
      });
    }
  }

  // ── Drawing ────────────────────────────────────────────────────────────────

  /** Leave a clear sightline to Bjarn between Runa and the chair. */
  private drawRuna(): void {
    const actor = this.add.container(244, 900).setAlpha(0).setDepth(-1).setData("planted", true);
    this.runaActor = actor;
    actor.add(addLocalGroundShadow(this, 180, 28, { y: 7, alpha: 0.32 }));
    addContainerWake(this, actor, {
      kind: "mote",
      intervalMs: 820,
      spreadX: 28,
      spreadY: 16,
      offsetY: -208,
      color: PALETTE_HEX.brass,
      alpha: 0.16,
      size: 2.6,
      depth: -0.45,
      driftX: 12,
      driftY: -26,
      durationMs: 920,
    });
    const img = this.add
      .image(0, 0, "runa-sprite")
      .setOrigin(0.5, 1);
    // The same study and the same scale as the reunion.
    img.setScale(365 / img.height);
    applySceneActorLighting(this, img);
    actor.add(img);
    this.tweens.add({
      targets: actor,
      x: 288,
      y: 945,
      alpha: 1,
      duration: reducedMotion(this) ? 0 : 850,
      ease: "Sine.easeOut",
      onComplete: () => addIdleBreath(this, actor, { dy: -4, durationMs: 2200 }),
    });
  }

  /** The sibling — fades in just left of the doorway. Doorway center is
   *  ≈x=1521; the sprite sits at x=1180 so the doorway frame, the painted
   *  portal through it, and the Quiet Lord (Beat 6) all stay visible past it.
   *
   *  Saga and Magnus use distinct painted portraits: a little sister with a
   *  drawing, or an older brother with his arms folded in the doorway.
   */
  private drawSibling(): void {
    const isBoy = this.wrenGender === "boy";
    const actor = this.add.container(isBoy ? 1240 : 1260, 950).setAlpha(0).setDepth(-1).setData("planted", true);
    this.siblingActor = actor;
    addContainerWake(this, actor, {
      kind: "mote",
      intervalMs: isBoy ? 760 : 900,
      spreadX: isBoy ? 24 : 30,
      spreadY: 16,
      offsetY: isBoy ? -136 : -164,
      color: isBoy ? PALETTE_HEX.brass : 0x9fd7ff,
      alpha: isBoy ? 0.15 : 0.13,
      size: isBoy ? 2.4 : 2.7,
      depth: -0.45,
      driftX: isBoy ? 10 : 18,
      driftY: -24,
      durationMs: isBoy ? 880 : 980,
    });

    // The room's actual lamplight and doorway light own the illumination;
    // a body-sized halo would make the sibling read as a separate cutout.
    actor.add(addLocalGroundShadow(this, isBoy ? 110 : 136, 22, { y: 7, alpha: 0.28 }));
    const img = this.add
      .image(0, 0, isBoy ? "sibling-sprite" : "magnus-sprite")
      .setOrigin(0.5, 1);
    // Magnus reads taller (older sibling) than Saga; both still sit below
    // doorway height so the painted portal stays legible past them.
    img.setScale((isBoy ? 270 : 350) / img.height);
    // Both siblings share the study's light, just like Runa and Wren.
    applySceneActorLighting(this, img);
    actor.add(img);
    this.siblingPortrait = img;

    // Saga's portrait already contains the paper, behind her fingers.
    this.tweens.add({
      targets: actor,
      x: isBoy ? 1180 : 1198,
      alpha: 1,
      duration: reducedMotion(this) ? 0 : 760,
      ease: "Sine.easeOut",
      onComplete: () => addIdleBreath(this, actor, { dy: -3, durationMs: 2100 }),
    });
  }
}
