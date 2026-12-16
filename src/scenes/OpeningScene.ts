import { chapterReadout, type PlayReadout } from "../game/ui/playReadout";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import Phaser from "phaser";
import { applySceneActorLighting } from "../game/actorLighting";
import { playChime } from "../audio/chime";
import { playClack } from "../audio/clack";
import { playClaim } from "../audio/claim";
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
import { TextWordTarget } from "../game/wordTarget";
import {
  addAmbientDrift,
  addBackdropDrift,
  addContainerWake,
  addIdleBreath,
  addLocalGroundShadow,
  addLivingLight,
  attachWordBodyAnchor,
  playActorAttention,
  playClaimLine,
  type WordBodyAnchorHandle,
} from "../game/livingScene";
import { cornerTicks, UI_HEX } from "../game/ui/uiTheme";
import openingBackdrop from "../../art/references/opening-typewriter-study-clean.png";
import { makeQuietLordSprite, preloadQuietLord } from "../game/quietLord";
import { makeWrenSprite, preloadWren, setWrenPose } from "../game/wren";
import runaSprite from "../../art/runa/runa-front.png";
import siblingSprite from "../../art/sibling/sibling-front.png";
import siblingEmptyHands from "../../art/sibling/sibling-empty-hands.png";
import magnusSprite from "../../art/sibling/magnus-front.png";

interface OpeningSceneData {
  store: SaveStore;
}

const IDENTITY_CHOICE_TARGET = { x: 980, y: 650 };
const IDENTITY_CARD_W = 230;
const IDENTITY_CARD_H = 124;
const IDENTITY_CARD_OFFSET_X = 150;
const NAME_TARGET = { x: 910, y: 640 };
// Keep the name above the machine's visible right edge, clear of Runa.
const TYPEWRITER_TARGET = { x: 650, y: 525 };
// The painted keyboard is lower than its label; light and feedback belong here.
const TYPEWRITER_SOURCE = { x: 600, y: 638 };
const PORTAL_TARGET = { x: 1510, y: 610 };
const STUDY_RESPONSE = {
  identity: { ...IDENTITY_CHOICE_TARGET, color: PALETTE_HEX.cream },
  name: { ...NAME_TARGET, color: PALETTE_HEX.cream },
  typewriter: { ...TYPEWRITER_SOURCE, color: PALETTE_HEX.brass },
  portal: { ...PORTAL_TARGET, color: PALETTE_HEX.frost },
} as const;
type StudyResponsePoint = (typeof STUDY_RESPONSE)[keyof typeof STUDY_RESPONSE];
interface PortalFleckPoint {
  x: number;
  y: number;
  color: number;
}

interface StudyTargetOptions {
  word: string;
  choice?: boolean;
  x: number;
  y: number;
  fontSize: number;
  response: StudyResponsePoint;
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
  private siblingKeepsake: Phaser.GameObjects.Graphics | null = null;
  private carriedKeepsake: Phaser.GameObjects.Graphics | null = null;
  private studyTypingPulseTimes = new WeakMap<StudyResponsePoint, number>();
  private studyWordAnchorReleases: Array<() => void> = [];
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
    this.siblingKeepsake = null;
    this.studyTypingPulseTimes = new WeakMap();
    this.studyWordAnchorReleases = [];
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
    preloadWren(this);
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
    const backdrop = this.add
      .image(0, 0, "opening-backdrop")
      .setOrigin(0)
      .setDisplaySize(width, this.scale.height)
      .setDepth(-100);
    addBackdropDrift(this, backdrop, { durationMs: 15000, driftX: -4, driftY: -3 });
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
      x: 1510,
      y: 610,
      width: 300,
      height: 380,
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
    this.typingInput = new TypingInputController(this.store);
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
      this.reading.destroy();
      this.chapterMenu?.destroy();
      this.typingInput.reset();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
      this.clearStudyWordAnchors();
      this.clearIdentityChoiceCards();
      this.clearCarriedKeepsake();
      this.siblingKeepsake = null;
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
    const index = OPENING_STEPS.indexOf(step);
    if (index > 1) this.drawRuna();
    if (index > 3) this.drawSibling();
    const routes: Record<OpeningStep, () => void> = {
      arrival: () => this.beat1(), runa: () => this.beat2(),
      identity: () => this.beat2_5(), sibling: () => this.beat3(),
      name: () => this.beat4(), typewriter: () => this.beat5(),
      almanac: () => this.beat6(), "portal-wakes": () => this.beat7(),
      "portal-name": () => this.beat8(), farewell: () => this.beat9(),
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

    const portal = this.add.container(PORTAL_TARGET.x, PORTAL_TARGET.y);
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
    this.narration.say("opening_beat1_intro");
    this.playStudyPrelude();
    this.readThen(() => this.beat2());
  }

  private playStudyPrelude(): void {
    const beats: Array<{
      delay: number;
      point: StudyResponsePoint;
      scale: number;
      alpha: number;
      flecks: number;
    }> = [
      { delay: 520, point: STUDY_RESPONSE.name, scale: 1.35, alpha: 0.28, flecks: 4 },
      { delay: 1320, point: STUDY_RESPONSE.typewriter, scale: 1.45, alpha: 0.32, flecks: 5 },
      { delay: 2140, point: STUDY_RESPONSE.portal, scale: 1.28, alpha: 0.24, flecks: 4 },
    ];
    for (const beat of beats) {
      this.time.delayedCall(beat.delay, () => {
        this.playStudyPulse(beat.point, {
          scale: beat.scale,
          alpha: beat.alpha,
          flecks: beat.flecks,
          durationMs: 640,
        });
      });
    }
  }

  /** Beat 2 — Runa descends, then waits for the reader. If Wren's
   *  gender is already in saveState (revisit / New Game+), skip the identity
   *  prompt and go straight to the sibling appearance; otherwise route through
   *  Beat 2.5 to capture the choice. */
  private beat2(): void {
    this.checkpoint("runa");
    this.narration.say("opening_beat2_runa_descends");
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
      "Who have I called downstairs? Type boy or girl, one letter at a time.",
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
      this.beat2_5Targets = [];
      this.clearStudyWordAnchors();
      this.clearIdentityChoiceCards(true);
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
      this.playStudyPulse(STUDY_RESPONSE.identity);
      this.time.delayedCall(700, () => this.beat3());
    };
    const boyX = IDENTITY_CHOICE_TARGET.x - IDENTITY_CARD_OFFSET_X;
    const girlX = IDENTITY_CHOICE_TARGET.x + IDENTITY_CARD_OFFSET_X;
    const choiceY = IDENTITY_CHOICE_TARGET.y + 4;

    const boy = this.makeStudyTarget({
      word: "boy", choice: true,
      x: boyX,
      y: choiceY,
      fontSize: 50,
      frame: "paper",
      response: { x: boyX, y: IDENTITY_CHOICE_TARGET.y - 34, color: PALETTE_HEX.cream },
      onSettled: () => pick("boy"),
      onComplete: revealSibling,
    });
    const girl = this.makeStudyTarget({
      word: "girl", choice: true,
      x: girlX,
      y: choiceY,
      fontSize: 50,
      frame: "paper",
      response: { x: girlX, y: IDENTITY_CHOICE_TARGET.y - 34, color: PALETTE_HEX.cream },
      onSettled: () => pick("girl"),
      onComplete: revealSibling,
    });
    this.typingInput.register(boy);
    this.typingInput.register(girl);
    this.stageStudyTarget(boy);
    this.time.delayedCall(50, () => { if (this.beat2_5Targets.includes(girl)) this.stageStudyTarget(girl); });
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
      response: STUDY_RESPONSE.name,
      onSettled: () => this.checkpoint("typewriter"),
      onComplete: () => this.onBeat4Complete(),
    });
    this.typingInput.register(target);
    this.stageStudyTarget(target);
  }

  private onBeat4Complete(): void {
    playChime();
    this.playStudyPulse(STUDY_RESPONSE.name);
    this.time.delayedCall(500, () => this.beat5());
  }

  /** Beat 5 — Type the typewriter's name. */
  private beat5(): void {
    this.checkpoint("typewriter");
    this.narration.say("opening_beat5_type_typewriter");

    const target = this.makeStudyTarget({
      word: "Bjarn",
      x: TYPEWRITER_TARGET.x,
      y: TYPEWRITER_TARGET.y,
      fontSize: 42,
      response: STUDY_RESPONSE.typewriter,
      onSettled: () => this.checkpoint("almanac"),
      onComplete: () => this.onBeat5Complete(),
    });
    this.typingInput.register(target);
    this.stageStudyTarget(target);
  }

  private onBeat5Complete(): void {
    playChime();
    this.playStudyPulse(STUDY_RESPONSE.typewriter);
    // Warm gold camera flash.
    if (!reducedFlashes(this)) this.cameras.main.flash(320, 201, 161, 74); // PALETTE_HEX.brass split to r/g/b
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

  /** Beat 7 — First portal wakes. The doorway already paints a glowing
   *  portal, so the narrator beat sells the awakening on its own — no
   *  extra overlay circles. */
  private beat7(): void {
    this.checkpoint("portal-wakes");
    this.narration.say("opening_beat7_portal_wakes");
    this.playStudyPulse(STUDY_RESPONSE.portal, { scale: 1.3, durationMs: 980 });
    this.readThen(() => this.beat8());
  }

  /** Beat 8 — Wake the arch. The player names the destination in the chamber. */
  private beat8(): void {
    this.checkpoint("portal-name");
    this.narration.say("opening_beat8_winter_woken");

    const target = this.makeStudyTarget({
      word: "wake",
      x: PORTAL_TARGET.x,
      y: PORTAL_TARGET.y,
      fontSize: 38,
      response: STUDY_RESPONSE.portal,
      onSettled: () => this.checkpoint("farewell"),
      onComplete: () => this.onBeat8Complete(),
    });
    this.typingInput.register(target);
    this.stageStudyTarget(target);
  }

  private onBeat8Complete(): void {
    playChime();
    this.playStudyPulse(STUDY_RESPONSE.portal, { scale: 1.45, durationMs: 900 });
    this.beat9();
  }

  /** Beat 9 — Sibling farewell. Spec-locked dialogue per §5.5.2: Saga keeps
   *  the drawing line; Magnus says he'll be here, don't take long. */
  private beat9(): void {
    this.checkpoint("farewell");
    const isBoy = this.wrenGender === "boy";
    this.setNarrator(
      isBoy
        ? "At the doorway, she holds the drawing out at last — both hands, no more hiding it. ‘Wren. I made you something.’"
        : "At the doorway, the joke finally leaves his face. ‘Wren. I’ll be here. Don’t take long.’",
      isBoy ? "Saga" : "Magnus",
    );
    this.playSiblingFarewell();
    this.readThen(() => this.beat10());
  }

  /** Beat 10 — Bridge to the Portal Chamber. Frames the hub as the next room
   *  Wren walks into, not a redundant second scene. */
  private beat10(): void {
    this.checkpoint("departure");
    this.receiveSiblingKeepsake(true);
    this.narration.say("opening_beat10_bridge_to_hub");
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
    const portal = STUDY_RESPONSE.portal;
    const wren = this.stageOpeningWrenDeparture();
    this.playStudyPulse(portal, {
      scale: 1.62,
      durationMs: 700,
      alpha: 0.5,
      flecks: 7,
    });
    playActorAttention(this, this.runaActor, { scale: 1.018, durationMs: 260 });
    playActorAttention(this, this.siblingActor, { scale: 1.035, durationMs: 300 });
    this.pulseSiblingKeepsake();

    const wash = this.add.graphics().setDepth(-0.5).setAlpha(0);
    wash.fillStyle(0x0b0a0f, 0.18);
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

    for (let i = 0; i < 3; i++) {
      const ring = this.add
        .graphics()
        .setPosition(portal.x, portal.y)
        .setDepth(0)
        .setAlpha(0.64 - i * 0.11);
      ring.lineStyle(2, i === 1 ? PALETTE_HEX.brass : portal.color, 0.62 - i * 0.08);
      ring.strokeEllipse(0, 0, 150 + i * 52, 230 + i * 72);
      ring.fillStyle(portal.color, 0.026);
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

    this.playOpeningPortalFlecks(STUDY_RESPONSE.name, portal, 5, 0);
    this.playOpeningPortalFlecks(STUDY_RESPONSE.typewriter, portal, 7, 90);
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
    const sprite = makeWrenSprite(this);
    actor.add(addLocalGroundShadow(this, 92, 22, { y: 6, alpha: 0.3 }));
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
    if (this.openingWrenSprite) setWrenPose(this.openingWrenSprite, "walk");
    this.tweens.add({
      targets: actor,
      x: PORTAL_TARGET.x - 20,
      y: PORTAL_TARGET.y + 130,
      alpha: 0.14,
      scaleX: 0.9,
      scaleY: 0.9,
      duration: 520,
      ease: "Sine.easeIn",
    });
    return actor;
  }

  private receiveSiblingKeepsake(immediate = false): void {
    if (this.wrenGender !== "boy") return;
    const held = { x: 20, y: -112 };
    if (this.carriedKeepsake?.scene) {
      if (immediate || reducedMotion(this)) {
        this.tweens.killTweensOf(this.carriedKeepsake);
        this.carriedKeepsake.setPosition(held.x, held.y).setScale(1).setAlpha(0.92);
      }
      return;
    }
    const prop = this.siblingKeepsake;
    if (!prop?.scene || !this.siblingActor?.scene || !this.siblingPortrait?.scene ||
        !this.textures.exists("sibling-empty-hands")) return;
    const world = prop.getWorldTransformMatrix().transformPoint(0, 0);
    const wren = this.showOpeningWren();
    const start = wren.getWorldTransformMatrix().applyInverse(world.x, world.y);
    this.tweens.killTweensOf(prop);
    this.siblingActor.remove(prop);
    wren.add(prop);
    this.siblingPortrait.setTexture("sibling-empty-hands");
    this.siblingPortrait.setScale(260 / this.siblingPortrait.height);
    this.siblingKeepsake = null;
    this.carriedKeepsake = prop;
    prop.setPosition(start.x, start.y).setScale(1).setAlpha(0.92);
    if (immediate || reducedMotion(this)) {
      prop.setPosition(held.x, held.y);
      return;
    }
    this.tweens.add({ targets: prop, x: held.x, y: held.y, duration: 420, ease: "Sine.easeInOut" });
  }

  private clearCarriedKeepsake(): void {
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
    if (event.key.length === 1 || event.key === " ") {
      playClack();
    }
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
      playActorAttention(this, this.siblingActor, { scale: 1.025, durationMs: 190 });
      if (speakerName === "Saga") this.pulseSiblingKeepsake();
    }
  }

  private playSiblingFarewell(): void {
    playActorAttention(this, this.siblingActor, {
      scale: 1.03,
      durationMs: 260,
    });
    this.receiveSiblingKeepsake();
  }

  private pulseSiblingKeepsake(): void {
    const prop = this.siblingKeepsake;
    if (!prop?.scene) return;
    const baseScaleX = prop.scaleX;
    const baseScaleY = prop.scaleY;
    prop.setScale(baseScaleX * 1.12, baseScaleY * 1.12);
    prop.setAlpha(Math.min(1, prop.alpha + 0.16));
    this.tweens.add({
      targets: prop,
      scaleX: baseScaleX,
      scaleY: baseScaleY,
      alpha: 0.92,
      duration: 260,
      ease: "Sine.easeOut",
    });
  }

  private makeStudyTarget(opts: StudyTargetOptions): TextWordTarget {
    let target!: TextWordTarget;
    let releaseAnchor = (): void => {};
    target = new TextWordTarget({
      scene: this,
      word: opts.word,
      choice: opts.choice,
      x: opts.x,
      y: opts.y,
      fontSize: opts.fontSize,
      outline: opts.frame !== "paper",
      paper: opts.frame === "paper",
      frame: opts.frame === "paper" ? undefined : opts.frame ?? "inscription",
      onClaim: () => {
        this.playStudyClaimLine(opts.response, target);
        this.playStudyClaimPulse(opts.response);
      },
      onAdvance: () => this.playStudyTypingPulse(opts.response),
      onSettled: opts.onSettled,
      onComplete: () => {
        releaseAnchor();
        opts.onComplete();
      },
    });
    releaseAnchor = this.attachStudyWordAnchor(target, opts.response);
    return target;
  }

  private stageStudyTarget(target: TextWordTarget): void {
    const delayMs = 80;
    const durationMs = 250;
    target.playEntryWake({
      delayMs,
      durationMs,
      offsetY: 12,
    });
    target.playIdleFloat({
      delayMs: delayMs + durationMs + 120,
      dy: -2,
      durationMs: 1850,
    });
  }

  private drawIdentityChoiceCards(): void {
    this.clearIdentityChoiceCards();
    this.identityChoiceCards = [
      this.drawIdentityChoiceCard(
        IDENTITY_CHOICE_TARGET.x - IDENTITY_CARD_OFFSET_X,
        IDENTITY_CHOICE_TARGET.y,
        PALETTE_HEX.brass,
        0,
      ),
      this.drawIdentityChoiceCard(
        IDENTITY_CHOICE_TARGET.x + IDENTITY_CARD_OFFSET_X,
        IDENTITY_CHOICE_TARGET.y,
        PALETTE_HEX.frost,
        60,
      ),
    ];
  }

  private drawIdentityChoiceCard(
    x: number,
    y: number,
    accent: number,
    delayMs: number,
  ): Phaser.GameObjects.Container {
    const card = this.add.container(x, y + 14).setDepth(-0.35).setAlpha(0);
    const shadow = this.add.graphics();
    shadow.fillStyle(0x07050a, 0.26);
    shadow.fillEllipse(0, IDENTITY_CARD_H / 2 - 4, IDENTITY_CARD_W * 0.86, 20);

    const paper = this.add.graphics();
    paper.fillStyle(UI_HEX.parchment, 0.92);
    paper.fillRoundedRect(
      -IDENTITY_CARD_W / 2,
      -IDENTITY_CARD_H / 2,
      IDENTITY_CARD_W,
      IDENTITY_CARD_H,
      9,
    );
    paper.lineStyle(2, UI_HEX.frame, 0.72);
    paper.strokeRoundedRect(
      -IDENTITY_CARD_W / 2,
      -IDENTITY_CARD_H / 2,
      IDENTITY_CARD_W,
      IDENTITY_CARD_H,
      9,
    );
    paper.lineStyle(1, UI_HEX.brass, 0.28);
    paper.lineBetween(-IDENTITY_CARD_W / 2 + 28, -18, IDENTITY_CARD_W / 2 - 28, -18);
    paper.lineBetween(-IDENTITY_CARD_W / 2 + 34, 30, IDENTITY_CARD_W / 2 - 34, 30);

    const ticks = cornerTicks(this, IDENTITY_CARD_W, IDENTITY_CARD_H, {
      inset: 8,
      size: 13,
      width: 2,
    });
    const seal = this.add.graphics().setPosition(-IDENTITY_CARD_W / 2 + 34, -IDENTITY_CARD_H / 2 + 32);
    seal.fillStyle(accent, 0.22);
    seal.fillCircle(0, 0, 17);
    seal.lineStyle(2, accent, 0.58);
    seal.strokeCircle(0, 0, 17);
    seal.lineStyle(1, UI_HEX.frame, 0.34);
    seal.lineBetween(-7, -2, 7, -2);
    seal.lineBetween(-4, 5, 4, 5);

    card.add([shadow, paper, ticks, seal]);
    // A picture can teach the spelling, but only typing makes the choice.
    card.setSize(IDENTITY_CARD_W, IDENTITY_CARD_H).setInteractive({ useHandCursor: true })
      .on("pointerdown", () => this.guide?.explain(x < IDENTITY_CHOICE_TARGET.x ? "boy" : "girl"));
    card.setScale(0.98);
    this.tweens.add({
      targets: card,
      alpha: 1,
      y,
      scaleX: 1,
      scaleY: 1,
      delay: delayMs,
      duration: 260,
      ease: "Sine.easeOut",
    });
    return card;
  }

  private clearIdentityChoiceCards(animated = false): void {
    const cards = [...this.identityChoiceCards];
    this.identityChoiceCards = [];
    for (const card of cards) {
      this.tweens.killTweensOf(card);
      if (!animated || !card.scene) {
        card.destroy();
        continue;
      }
      card.disableInteractive();
      this.tweens.add({
        targets: card,
        alpha: 0,
        y: card.y + 12,
        scaleX: 0.97,
        scaleY: 0.97,
        duration: 220,
        ease: "Sine.easeIn",
        onComplete: () => card.destroy(),
      });
    }
  }

  private attachStudyWordAnchor(
    target: TextWordTarget,
    point: StudyResponsePoint,
  ): () => void {
    const body = this.add.zone(point.x, point.y, 1, 1);
    const handle: WordBodyAnchorHandle = attachWordBodyAnchor(
      this,
      body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: point.color,
        alpha: 0.13,
        depth: -2,
        sourceOffsetY: point === STUDY_RESPONSE.typewriter ? 0 : -36,
        targetOffsetY: 24,
      },
    );

    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      handle.destroy();
      body.destroy();
      const idx = this.studyWordAnchorReleases.indexOf(release);
      if (idx >= 0) this.studyWordAnchorReleases.splice(idx, 1);
    };
    this.studyWordAnchorReleases.push(release);
    return release;
  }

  private clearStudyWordAnchors(): void {
    for (const release of [...this.studyWordAnchorReleases]) {
      release();
    }
    this.studyWordAnchorReleases = [];
  }

  private playStudyClaimLine(
    point: StudyResponsePoint,
    target: TextWordTarget,
  ): void {
    playClaimLine(
      this,
      point.x,
      point.y,
      target.getAnchorX(),
      target.getAnchorY(),
      {
        color: point.color,
        depth: -1,
        durationMs: 300,
      },
    );
  }

  private playStudyClaimPulse(point: StudyResponsePoint): void {
    this.studyTypingPulseTimes.set(point, this.time.now);
    this.playStudyPulse(point, {
      scale: 1.45,
      durationMs: 420,
      alpha: 0.42,
      flecks: 4,
    });
  }

  private playStudyTypingPulse(point: StudyResponsePoint): void {
    const now = this.time.now;
    const last = this.studyTypingPulseTimes.get(point) ?? -Infinity;
    if (now - last < 95) return;
    this.studyTypingPulseTimes.set(point, now);

    const pulse = this.add
      .graphics()
      .setPosition(point.x, point.y)
      .setDepth(-2)
      .setAlpha(0.32);
    pulse.lineStyle(1, point.color, 0.34);
    pulse.strokeCircle(0, 0, 28);
    pulse.lineStyle(1, point.color, 0.2);
    pulse.strokeCircle(0, 0, 44);

    this.tweens.add({
      targets: pulse,
      alpha: 0,
      scaleX: 1.35,
      scaleY: 1.35,
      duration: 210,
      ease: "Sine.easeOut",
      onComplete: () => pulse.destroy(),
    });
  }

  private playStudyPulse(
    point: StudyResponsePoint,
    opts: {
      scale?: number;
      durationMs?: number;
      alpha?: number;
      flecks?: number;
    } = {},
  ): void {
    const duration = opts.durationMs ?? 620;
    const alpha = opts.alpha ?? 0.7;
    const pulse = this.add
      .graphics()
      .setPosition(point.x, point.y)
      .setDepth(-3)
      .setAlpha(alpha);
    pulse.lineStyle(3, point.color, alpha);
    pulse.strokeCircle(0, 0, 44);
    pulse.lineStyle(1, point.color, alpha * 0.58);
    pulse.strokeCircle(0, 0, 70);
    this.tweens.add({
      targets: pulse,
      alpha: 0,
      scaleX: opts.scale ?? 2.2,
      scaleY: opts.scale ?? 2.2,
      duration,
      ease: "Sine.easeOut",
      onComplete: () => pulse.destroy(),
    });

    const fleckCount = opts.flecks ?? 10;
    for (let i = 0; i < fleckCount; i++) {
      const angle =
        (i / fleckCount) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.25, 0.25);
      const fleck = this.add
        .graphics()
        .setPosition(point.x, point.y)
        .setDepth(-2)
        .setAlpha(alpha + 0.06);
      fleck.fillStyle(point.color, Math.min(0.84, alpha + 0.08));
      fleck.fillCircle(0, 0, Phaser.Math.FloatBetween(2, 4));
      this.tweens.add({
        targets: fleck,
        x: point.x + Math.cos(angle) * Phaser.Math.Between(80, 180),
        y: point.y + Math.sin(angle) * Phaser.Math.Between(40, 110),
        alpha: 0,
        duration: duration + Phaser.Math.Between(-80, 120),
        ease: "Sine.easeOut",
        onComplete: () => fleck.destroy(),
      });
    }
  }

  // ── Drawing ────────────────────────────────────────────────────────────────

  /** Runa — the painted royal cartographer, steps down into the lamplight in
   *  front of the desk on the left. Positioned left of the painted chair
   *  (which sits at ≈x=900) so she doesn't appear to stand on it. */
  private drawRuna(): void {
    const actor = this.add.container(430, 900).setAlpha(0).setDepth(-1);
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
    // 420px tall — matches painted desk + chair proportions in this study.
    img.setScale(420 / img.height);
    applySceneActorLighting(this, img);
    actor.add(img);
    this.tweens.add({
      targets: actor,
      x: 480,
      y: 945,
      alpha: 1,
      duration: 850,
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
    const actor = this.add.container(isBoy ? 1240 : 1260, 950).setAlpha(0).setDepth(-1);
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
    img.setScale((isBoy ? 260 : 300) / img.height);
    // Both siblings share the study's light, just like Runa and Wren.
    applySceneActorLighting(this, img);
    actor.add(img);
    this.siblingPortrait = img;

    if (isBoy) {
      const drawing = this.add.graphics().setPosition(24, -116).setAlpha(0.92);
      drawing.fillStyle(0xf0dfbd, 0.92);
      drawing.fillRoundedRect(-22, -24, 44, 36, 4);
      drawing.lineStyle(2, 0xb98f49, 0.72);
      drawing.strokeRoundedRect(-22, -24, 44, 36, 4);
      drawing.lineStyle(1, 0x7b623d, 0.44);
      drawing.lineBetween(-14, -5, -3, -14);
      drawing.lineBetween(-3, -14, 10, 3);
      drawing.lineBetween(-10, 6, 14, 6);
      actor.add(drawing);
      this.siblingKeepsake = drawing;
    } else {
      this.siblingKeepsake = null;
    }

    this.tweens.add({
      targets: actor,
      x: isBoy ? 1180 : 1198,
      alpha: 1,
      duration: 760,
      ease: "Sine.easeOut",
      onComplete: () => addIdleBreath(this, actor, { dy: -3, durationMs: 2100 }),
    });
  }
}
