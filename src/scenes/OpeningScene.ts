import Phaser from "phaser";
import { playChime } from "../audio/chime";
import { playClack } from "../audio/clack";
import { playClaim } from "../audio/claim";
import { NarrationManager } from "../game/narrationManager";
import { PALETTE_HEX, SERIF } from "../game/palette";
import type { SaveStore } from "../game/saveState";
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
import {
  makeParchmentPlate,
  UI_CSS,
  UI_HEX,
  UI_TEXTURES,
} from "../game/ui/uiTheme";
import { preloadStorybookUi } from "../game/ui/uiTextures";
import {
  ensureParticleTextures,
  playWordCompleteBurst,
  playCameraShake,
  playCameraFlash,
} from "../game/vfx";
import { getActiveAccessibility } from "../game/accessibility";
import { loadSpritesheetOnce, loadTextureOnce } from "../game/assets";
import { isTouchDevice } from "../mobileInput";
import openingBackdrop from "../../art/references/opening-typewriter-study-clean.webp";
import portalActiveSheet from "../../art/portal/portal-active-sheet.webp";
import { makeWrenSprite, preloadWren, setWrenAmbientTint, setWrenPose } from "../game/wren";
import runaSprite from "../../art/runa/runa-front.webp";
import siblingSprite from "../../art/sibling/sibling-front.webp";
import magnusSprite from "../../art/sibling/magnus-front.webp";

interface OpeningSceneData {
  store: SaveStore;
}

const IDENTITY_CHOICE_TARGET = { x: 960, y: 650 };
const IDENTITY_CARD_W = 250;
const IDENTITY_CARD_H = 132;
const IDENTITY_CARD_OFFSET_X = 160;
const NAME_TARGET = { x: 910, y: 640 };
const TYPEWRITER_TARGET = { x: 790, y: 700 };
const PORTAL_TARGET = { x: 1458, y: 526 };
const PORTAL_SHEET_KEY = "portal-active-sheet";
const PORTAL_ANIM_KEY = "portal-swirl-anim";
const STUDY_RESPONSE = {
  identity: { ...IDENTITY_CHOICE_TARGET, color: PALETTE_HEX.cream },
  name: { ...NAME_TARGET, color: PALETTE_HEX.cream },
  typewriter: { ...TYPEWRITER_TARGET, color: PALETTE_HEX.brass },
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
  x: number;
  y: number;
  fontSize: number;
  response: StudyResponsePoint;
  frame?: "banner" | null;
  onComplete: () => void;
}

export class OpeningScene extends Phaser.Scene {
  private store!: SaveStore;
  private typingInput!: TypingInputController;
  private narration!: NarrationManager;

  private advanceCallback: (() => void) | null = null;
  private advanceHint: Phaser.GameObjects.Container | null = null;
  private advancePointerListener: (() => void) | null = null;
  private advancePointerTimer: Phaser.Time.TimerEvent | null = null;
  private runaActor: Phaser.GameObjects.Container | null = null;
  private siblingActor: Phaser.GameObjects.Container | null = null;
  private openingWren: Phaser.GameObjects.Container | null = null;
  private portalSwirl: Phaser.GameObjects.Sprite | null = null;
  private portalSwirlGlow: Phaser.GameObjects.Image | null = null;
  private studyTypingPulseTimes = new WeakMap<StudyResponsePoint, number>();
  private studyWordAnchorReleases: Array<() => void> = [];
  private identityChoiceCards: Phaser.GameObjects.Container[] = [];

  // §5.5.2 — Wren is gender-selectable. Cached from saveState in init(); set
  // by Beat 2.5 on first run; used by beat3 (sibling appearance + dialogue),
  // drawSibling() (sprite + scale), and beat9 (sibling farewell).
  private wrenGender: "girl" | "boy" | null = null;

  // Beat 2.5 spawns two simultaneous targets; track them so the unpicked
  // target can be cleared when its sibling is claimed.
  private beat2_5Targets: TextWordTarget[] = [];

  constructor() {
    super("OpeningScene");
  }

  init(data: OpeningSceneData): void {
    this.store = data.store;
    this.advanceCallback = null;
    this.advanceHint = null;
    this.advancePointerListener = null;
    this.advancePointerTimer = null;
    this.runaActor = null;
    this.siblingActor = null;
    this.openingWren = null;
    this.portalSwirl = null;
    this.portalSwirlGlow = null;
    this.studyTypingPulseTimes = new WeakMap();
    this.studyWordAnchorReleases = [];
    this.identityChoiceCards = [];
    // Honor an existing gender choice on revisit / New Game+; null on a
    // truly fresh save so Beat 2.5 will prompt.
    this.wrenGender = this.store.get().wrenGender;
    this.beat2_5Targets = [];
  }

  preload(): void {
    loadTextureOnce(this, "opening-backdrop", openingBackdrop);
    loadTextureOnce(this, "runa-sprite", runaSprite);
    loadTextureOnce(this, "sibling-sprite", siblingSprite);
    loadTextureOnce(this, "sibling-magnus", magnusSprite);
    preloadStorybookUi(this);
    loadSpritesheetOnce(this, PORTAL_SHEET_KEY, portalActiveSheet, {
      frameWidth: 168,
      frameHeight: 338,
    });
    preloadWren(this);
  }

  create(): void {
    const { width } = this.scale;
    ensureParticleTextures(this);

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
      x: 790,
      y: 740,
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
      y: 120,
      framed: true,
      onSpeak: (speakerName) => this.attendSpeaker(speakerName),
    });

    // ── Input ────────────────────────────────────────────────────────────────
    this.typingInput = new TypingInputController(this.store);
    // No Wren in the opening study; miss feedback is camera-only.
    this.typingInput.setKeystrokeHooks({
      onMiss: () => playCameraShake(this, 80, 0.002),
      onClaim: () => playClaim(),
    });
    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.typingInput.reset();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
      this.advancePointerTimer?.remove();
      this.advancePointerTimer = null;
      if (this.advancePointerListener) {
        this.input.off("pointerdown", this.advancePointerListener);
        this.advancePointerListener = null;
      }
      this.clearStudyWordAnchors();
      this.clearIdentityChoiceCards();
      this.advanceHint?.destroy();
      this.advanceHint = null;
      this.advanceCallback = null;
      this.portalSwirl = null;
      this.portalSwirlGlow = null;
      this.openingWren = null;
    });

    // ── Beat sequence ────────────────────────────────────────────────────────
    this.beat1();
  }

  private startStudySourceWakes(): void {
    const typewriter = this.add.container(TYPEWRITER_TARGET.x, TYPEWRITER_TARGET.y + 40);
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

  /** Beat 1 — Narrator intro, comfortable reading delay, no input. */
  private beat1(): void {
    this.narration.say("opening_beat1_intro");
    this.playStudyPrelude();
    this.time.delayedCall(4200, () => this.beat2());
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

  /** Beat 2 — Runa descends the staircase. Branches forward: if Wren's
   *  gender is already in saveState (revisit / New Game+), skip the identity
   *  prompt and go straight to the sibling appearance; otherwise route through
   *  Beat 2.5 to capture the choice. */
  private beat2(): void {
    this.narration.say("opening_beat2_runa_descends");
    this.drawRuna();
    const next = this.wrenGender === null ? () => this.beat2_5() : () => this.beat3();
    this.time.delayedCall(4200, () => next());
  }

  /** Beat 2.5 — §5.5.2 gender choice. Runa asks who Wren is; player types
   *  "boy" or "girl". Persisted to saveState so the rest of the opening
   *  (sibling sprite, dialogue, farewell) branches correctly and so future
   *  revisits skip the prompt. */
  private beat2_5(): void {
    this.setNarrator(
      "Before we begin, I should know who I am calling down into all of this. Type 'boy' or 'girl'.",
      "Runa",
    );
    this.drawIdentityChoiceCards();

    const pick = (gender: "boy" | "girl") => {
      // Clear the unpicked target; the picked one self-destroys via its
      // own burst+fade tween.
      for (const t of this.beat2_5Targets) {
        this.typingInput.unregister(t);
        t.destroy();
      }
      this.beat2_5Targets = [];
      this.clearStudyWordAnchors();
      this.clearIdentityChoiceCards(true);
      this.wrenGender = gender;
      this.store.update((s) => {
        s.wrenGender = gender;
      });
      playChime();
      this.playStudyPulse(STUDY_RESPONSE.identity);
      this.time.delayedCall(700, () => this.beat3());
    };
    const boyX = IDENTITY_CHOICE_TARGET.x - IDENTITY_CARD_OFFSET_X;
    const girlX = IDENTITY_CHOICE_TARGET.x + IDENTITY_CARD_OFFSET_X;
    const choiceY = IDENTITY_CHOICE_TARGET.y + 4;

    const boy = this.makeStudyTarget({
      word: "boy",
      x: boyX,
      y: choiceY,
      fontSize: 42,
      frame: null,
      response: { x: boyX, y: IDENTITY_CHOICE_TARGET.y - 34, color: PALETTE_HEX.cream },
      onComplete: () => pick("boy"),
    });
    const girl = this.makeStudyTarget({
      word: "girl",
      x: girlX,
      y: choiceY,
      fontSize: 42,
      frame: null,
      response: { x: girlX, y: IDENTITY_CHOICE_TARGET.y - 34, color: PALETTE_HEX.cream },
      onComplete: () => pick("girl"),
    });
    this.typingInput.register(boy);
    this.typingInput.register(girl);
    this.stageStudyTarget(boy);
    this.time.delayedCall(50, () => this.stageStudyTarget(girl));
    this.beat2_5Targets = [boy, girl];
  }

  /** Beat 3 — Sibling appears in the doorway. Branches on wrenGender:
   *  boy Wren → Saga (small, curious, drawing); girl Wren → Magnus (taller,
   *  half-amused, half-worried). Auto-advances after 5.2 s, or early on Space /
   *  Enter / pointer tap after 1.2 s so readers aren't rushed. */
  private beat3(): void {
    const isBoy = this.wrenGender === "boy";
    this.setNarrator(
      isBoy
        ? "At the doorway, a small figure in nightclothes hangs back, a drawing held to the chest like a shield. “Are the portals really real, Runa?”"
        : "At the doorway, a taller figure leans in the frame, arms folded over a worry they are trying to wear as a joke. “You don’t have to do this. There has to be another way.”",
      isBoy ? "Saga" : "Magnus",
    );
    this.drawSibling();

    let advanced = false;
    let allowSkip = false;
    const hint = this.add
      .text(this.scale.width / 2, 232, "Space or click to continue", {
        fontFamily: SERIF,
        fontSize: "16px",
        fontStyle: "italic",
        color: "#d8c8a3",
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(1355);
    this.tweens.add({
      targets: hint,
      alpha: 0.78,
      delay: 1200,
      duration: 380,
      ease: "Sine.easeOut",
    });

    const cleanup = (): void => {
      autoTimer.remove();
      skipGate.remove();
      this.input.keyboard?.off("keydown", onKey);
      this.input.off("pointerdown", onPointer);
      if (hint.scene) hint.destroy();
    };
    const advance = (force = false): void => {
      if (advanced || (!force && !allowSkip)) return;
      advanced = true;
      cleanup();
      this.beat4();
    };
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === " " || ev.key === "Enter") advance(false);
    };
    const onPointer = (): void => advance(false);
    const skipGate = this.time.delayedCall(1200, () => {
      allowSkip = true;
    });
    const autoTimer = this.time.delayedCall(5200, () => advance(true));
    this.input.keyboard?.on("keydown", onKey);
    this.input.on("pointerdown", onPointer);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
  }

  /** Beat 4 — Type your name. */
  private beat4(): void {
    this.narration.say("opening_beat4_type_name");

    const target = this.makeStudyTarget({
      word: "Wren",
      x: NAME_TARGET.x,
      y: NAME_TARGET.y,
      fontSize: 44,
      response: STUDY_RESPONSE.name,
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
    this.narration.say("opening_beat5_type_typewriter");

    const target = this.makeStudyTarget({
      word: "Bjarn",
      x: TYPEWRITER_TARGET.x,
      y: TYPEWRITER_TARGET.y,
      fontSize: 42,
      response: STUDY_RESPONSE.typewriter,
      onComplete: () => this.onBeat5Complete(),
    });
    this.typingInput.register(target);
    this.stageStudyTarget(target);
  }

  private onBeat5Complete(): void {
    playChime();
    this.playStudyPulse(STUDY_RESPONSE.typewriter);
    // Warm gold camera flash.
    playCameraFlash(this, 320, 201, 161, 74); // PALETTE_HEX.brass split to r/g/b
    this.time.delayedCall(400, () => this.beat6());
  }

  private waitForAdvance(next: () => void, label?: string): void {
    this.advanceCallback?.();
    this.advanceHint?.destroy();
    const text =
      label ??
      (isTouchDevice()
        ? "Tap anywhere or press Space to continue"
        : "Press Space or Enter to continue");
    const labelObj = this.add
      .text(0, 0, text, {
        fontFamily: SERIF,
        fontSize: "20px",
        fontStyle: "italic",
        color: UI_CSS.inkSoft,
      })
      .setOrigin(0.5);
    const plateW = Math.max(320, Math.round(labelObj.width + 68));
    const plateH = 46;
    const shadow = this.add.graphics();
    shadow.fillStyle(0x050408, 0.34);
    shadow.fillRoundedRect(-plateW / 2 + 4, -plateH / 2 + 6, plateW, plateH, 10);
    const plate = makeParchmentPlate(this, plateW, plateH, { alpha: 0.94 });
    const hit = this.add
      .rectangle(0, 0, plateW, plateH, 0, 0)
      .setInteractive({ useHandCursor: true });
    const hint = this.add
      .container(this.scale.width / 2, this.scale.height - 54, [shadow, plate, labelObj, hit])
      .setAlpha(0)
      .setDepth(30);
    this.tweens.add({ targets: hint, alpha: 0.94, duration: 360, delay: 420 });
    this.advanceHint = hint;

    let fired = false;
    const fire = (): void => {
      if (fired) return;
      fired = true;
      this.advanceCallback = null;
      this.advancePointerTimer?.remove();
      this.advancePointerTimer = null;
      if (this.advancePointerListener) {
        this.input.off("pointerdown", this.advancePointerListener);
        this.advancePointerListener = null;
      }
      this.tweens.killTweensOf(hint);
      hint.destroy();
      if (this.advanceHint === hint) this.advanceHint = null;
      next();
    };
    this.advanceCallback = fire;
    hit.once("pointerdown", fire);
    this.advancePointerTimer?.remove();
    this.advancePointerTimer = this.time.delayedCall(420, () => {
      this.advancePointerTimer = null;
      if (fired) return;
      this.advancePointerListener = fire;
      this.input.once("pointerdown", fire);
    });
  }

  /** Beat 6 — The Almanac speech. Subtle ink-flicker of a crossed-out "A"
   *  instead of revealing the Quiet Lord's full portrait in the opening study. */
  private beat6(): void {
    this.narration.say("opening_beat6_almanac_speech");
    this.flashAlmanacInkFlicker();
    this.waitForAdvance(() => this.beat7());
  }

  private flashAlmanacInkFlicker(): void {
    const x = 1480;
    const y = 690;
    const glyph = this.add
      .text(x, y, "A", {
        fontFamily: SERIF,
        fontSize: "86px",
        fontStyle: "italic",
        color: "#8b6ad8",
        stroke: "#05050a",
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(4);
    const strike = this.add.graphics().setPosition(x, y).setAlpha(0).setDepth(5);
    strike.lineStyle(4, 0x05050a, 0.9);
    strike.lineBetween(-36, 4, 38, -6);

    this.tweens.add({
      targets: [glyph, strike],
      alpha: 0.58,
      duration: 520,
      hold: 900,
      yoyo: true,
      ease: "Sine.easeInOut",
      onComplete: () => {
        glyph.destroy();
        strike.destroy();
      },
    });
  }

  /** Beat 7 — First portal wakes. */
  private beat7(): void {
    this.narration.say("opening_beat7_portal_wakes");
    this.wakeOpeningPortal();
    this.playStudyPulse(STUDY_RESPONSE.portal, { scale: 1.3, durationMs: 980 });
    this.time.delayedCall(900, () => this.beat8());
  }

  private wakeOpeningPortal(): void {
    if (this.portalSwirl?.scene) return;
    if (!this.textures.exists(PORTAL_SHEET_KEY)) return;
    if (!this.anims.exists(PORTAL_ANIM_KEY)) {
      this.anims.create({
        key: PORTAL_ANIM_KEY,
        frames: this.anims.generateFrameNumbers(PORTAL_SHEET_KEY, { start: 0, end: 7 }),
        frameRate: 10,
        repeat: -1,
      });
    }
    const glow = this.add
      .image(1458, 526, "pt-glow")
      .setDisplaySize(210, 260)
      .setTint(PALETTE_HEX.frost)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(-4);
    const swirl = this.add
      .sprite(1458, 528, PORTAL_SHEET_KEY)
      .setDisplaySize(78, 114)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setDepth(-3);
    swirl.play(PORTAL_ANIM_KEY);
    this.portalSwirlGlow = glow;
    this.portalSwirl = swirl;
    this.tweens.add({ targets: glow, alpha: 0.36, duration: 720, ease: "Sine.easeOut" });
    this.tweens.add({ targets: swirl, alpha: 0.85, duration: 720, ease: "Sine.easeOut" });
  }

  /** Beat 8 — Type the portal name. */
  private beat8(): void {
    this.narration.say("opening_beat8_winter_woken");

    const target = this.makeStudyTarget({
      word: "Winter Mountain",
      x: PORTAL_TARGET.x,
      y: PORTAL_TARGET.y,
      fontSize: 38,
      response: STUDY_RESPONSE.portal,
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

  /** Beat 9 — Sibling farewell (player-paced). */
  private beat9(): void {
    const isBoy = this.wrenGender === "boy";
    this.setNarrator(
      isBoy
        ? "At the doorway, she holds the drawing out at last — both hands, no more hiding it. ‘Wren. I made you something.’"
        : "At the doorway, the joke finally leaves his face. ‘Wren. I’ll be here. Don’t take long.’",
      isBoy ? "Saga" : "Magnus",
    );
    this.playSiblingFarewell();
    this.waitForAdvance(
      () => this.beat10(),
      isTouchDevice()
        ? "Tap anywhere or press Space to step through"
        : "Press Space or Enter to step through",
    );
  }

  /** Beat 10 — Smash-cut directly into the Winter Mountain first realm. */
  private beat10(): void {
    this.narration.say("opening_beat10_bridge_to_hub");
    this.store.update((s) => {
      s.typewriterAwakened = true;
    });
    this.playOpeningPortalTravel();
    this.time.delayedCall(620, () => {
      this.cameras.main.fadeOut(650, 11, 10, 15);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => {
          this.scene.start("WinterMountainScene", {
            store: this.store,
            revisit: false,
          });
        },
      );
    });
  }

  private playOpeningPortalTravel(): void {
    const portal = STUDY_RESPONSE.portal;
    this.wakeOpeningPortal();
    if (this.portalSwirlGlow?.scene) {
      this.tweens.add({ targets: this.portalSwirlGlow, alpha: 0.72, duration: 360 });
    }
    if (!getActiveAccessibility().reducedMotion) {
      this.cameras.main.zoomTo(1.05, 680, "Sine.easeInOut");
    }
    const wren = this.stageOpeningWrenDeparture();
    this.playStudyPulse(portal, {
      scale: 1.62,
      durationMs: 700,
      alpha: 0.5,
      flecks: 7,
    });
    playActorAttention(this, this.runaActor, { scale: 1.018, durationMs: 260 });
    playActorAttention(this, this.siblingActor, { scale: 1.035, durationMs: 300 });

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

  /** Wren only enters the study's visible staging for the final crossing, so
   * the player becomes the source of the portal handoff rather than a fade. */
  private stageOpeningWrenDeparture(): Phaser.GameObjects.Container | null {
    if (this.openingWren?.scene) return this.openingWren;

    const actor = this.add.container(982, 936).setDepth(0).setAlpha(0);
    const sprite = makeWrenSprite(this);
    setWrenAmbientTint(sprite, 0xf4e4ce);
    actor.add(addLocalGroundShadow(this, 92, 22, { y: 6, alpha: 0.3 }));
    actor.add(sprite);
    this.openingWren = actor;

    setWrenPose(sprite, "walk");
    this.tweens.add({
      targets: actor,
      alpha: 0.96,
      duration: 120,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (!actor.scene) return;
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
      },
    });
    return actor;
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
    if (this.advanceCallback && (event.key === " " || event.key === "Enter")) {
      event.preventDefault();
      playClack();
      this.advanceCallback();
      return;
    }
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
    }
  }

  private playSiblingFarewell(): void {
    playActorAttention(this, this.siblingActor, {
      scale: 1.03,
      durationMs: 260,
    });
  }

  private makeStudyTarget(opts: StudyTargetOptions): TextWordTarget {
    let target!: TextWordTarget;
    let releaseAnchor = (): void => {};
    target = new TextWordTarget({
      scene: this,
      word: opts.word,
      x: opts.x,
      y: opts.y,
      fontSize: opts.fontSize,
      theme: opts.frame === null ? "parchment" : "dark",
      outline: opts.frame !== null,
      frame: opts.frame === null ? undefined : opts.frame ?? "banner",
      clickable: true,
      onClaim: () => {
        this.playStudyClaimLine(opts.response, target);
        this.playStudyClaimPulse(opts.response);
      },
      onAdvance: () => this.playStudyTypingPulse(opts.response),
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
    shadow.fillStyle(0x07050a, 0.34);
    shadow.fillRoundedRect(
      -IDENTITY_CARD_W / 2 + 4,
      -IDENTITY_CARD_H / 2 + 7,
      IDENTITY_CARD_W,
      IDENTITY_CARD_H,
      10,
    );

    const paper = makeParchmentPlate(this, IDENTITY_CARD_W, IDENTITY_CARD_H, { alpha: 0.96 });
    const seal = this.textures.exists(UI_TEXTURES.waxSeal)
      ? this.add
          .image(-IDENTITY_CARD_W / 2 + 38, -IDENTITY_CARD_H / 2 + 36, UI_TEXTURES.waxSeal)
          .setDisplaySize(44, 44)
          .setTint(accent)
      : (() => {
          const fallback = this.add
            .graphics()
            .setPosition(-IDENTITY_CARD_W / 2 + 38, -IDENTITY_CARD_H / 2 + 36);
          fallback.fillStyle(accent, 0.35);
          fallback.fillCircle(0, 0, 16);
          fallback.lineStyle(2, UI_HEX.frame, 0.5);
          fallback.strokeCircle(0, 0, 16);
          return fallback;
        })();

    card.add([shadow, paper, seal]);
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

    const glow = this.add
      .image(point.x, point.y, "pt-glow")
      .setDepth(-2)
      .setDisplaySize(96, 96)
      .setTint(point.color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.28);

    this.tweens.add({
      targets: glow,
      alpha: 0,
      scaleX: glow.scaleX * 1.45,
      scaleY: glow.scaleY * 1.45,
      duration: 240,
      ease: "Sine.easeOut",
      onComplete: () => glow.destroy(),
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
    const alpha = opts.alpha ?? 0.55;
    const glow = this.add
      .image(point.x, point.y, "pt-glow")
      .setDepth(-3)
      .setDisplaySize(160, 160)
      .setTint(point.color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(alpha);
    this.tweens.add({
      targets: glow,
      alpha: 0,
      scaleX: glow.scaleX * (opts.scale ?? 1.85),
      scaleY: glow.scaleY * (opts.scale ?? 1.85),
      duration,
      ease: "Sine.easeOut",
      onComplete: () => glow.destroy(),
    });

    playWordCompleteBurst(this, point.x, point.y, {
      color: point.color,
      count: opts.flecks ?? 10,
      radius: 44,
      duration,
    });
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
    // Warm candlelight tint grounds Runa inside the study backdrop.
    img.setTint(0xf2e4cf);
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
   *  Boy Wren → younger sister Saga (`sibling-sprite`);
   *  Girl Wren → older brother Magnus (`sibling-magnus`).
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

    const doorwayRim = this.add
      .image(isBoy ? 12 : -4, -148, "pt-glow")
      .setDisplaySize(isBoy ? 220 : 250, isBoy ? 320 : 350)
      .setTint(isBoy ? 0xf5d6a4 : 0x9fd7ff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.22);
    actor.add(doorwayRim);

    actor.add(addLocalGroundShadow(this, isBoy ? 110 : 136, 22, { y: 7, alpha: 0.28 }));
    const useMagnus = !isBoy && this.textures.exists("sibling-magnus");
    const img = this.add
      .image(0, 0, useMagnus ? "sibling-magnus" : "sibling-sprite")
      .setOrigin(0.5, 1);
    // Magnus reads taller (older sibling) than Saga; both still sit below
    // doorway height so the painted portal stays legible past them.
    img.setScale((isBoy ? 292 : 300) / img.height);
    // Match ambient lamplight vs cooler doorway glow.
    img.setTint(useMagnus ? 0xdde5f0 : 0xeee0cc);
    actor.add(img);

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
