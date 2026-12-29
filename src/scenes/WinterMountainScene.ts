import Phaser from "phaser";
import { type AmbientHandle, playAmbientWinter } from "../audio/ambient";
import { playChime } from "../audio/chime";
import { playClack, playKeyHit, playKeyMiss, playSpaceClack } from "../audio/clack";
import { playCompanionChirp, playFrostShatter, playThunderclap } from "../audio/sfx";
import { playClaim } from "../audio/claim";
import { playDamageThud } from "../audio/damageThud";
import { playWaveSting } from "../audio/waveSting";
import {
  ensureParticleTextures,
  flashDamageVignette,
  playCameraPunch,
  playFootstepPuff,
  playForkedLightning,
  playFrostShatter as playFrostShatterVfx,
  playHitStop,
  playSnowSpray,
  playCameraShake,
  playCameraFlash,
} from "../game/vfx";
import { getActiveAccessibility } from "../game/accessibility";
import { loadTextureOnce, preloadPortraitBusts } from "../game/assets";
import { preloadStorybookUi } from "../game/ui/uiTextures";
import { UI_TEXTURES } from "../game/ui/uiTheme";
import { attachLoadingOverlay } from "../game/ui/loadingOverlay";
import { HeartSoulHud } from "../game/heartSoulHud";
import { promptCompanionName } from "../game/ui/namePromptOverlay";
import {
  showLowHeartFeedback,
  showSpellReadyFeedback,
} from "../game/lowHeartFeedback";
import { NarrationManager } from "../game/narrationManager";
import { buildRealmStampSummary, showAlmanacStampCard } from "../game/ui/almanacStamp";
import { ConsoleBand } from "../game/ui/consoleBand";
import { PauseOverlay } from "../game/ui/pauseOverlay";
import runaPortrait from "../../art/runa/runa-front.webp";
import { PALETTE_HEX, SERIF } from "../game/palette";
import { flashQuietLordFragment, playQuietLordIntrusion } from "../game/quietLordIntrusion";
import { isPuristToggleKey, togglePuristMode } from "../game/purist";
import type { SaveStore } from "../game/saveState";
import { SPELL_COST } from "../game/sessionStats";
import { TypingInputController } from "../game/typingInput";
import { WaveDirector } from "../game/waveDirector";
import {
  candleAfterCleanWave,
  candleAfterHit,
  CANDLE_RESET_FLOOR,
  circlerY,
} from "../game/winterMechanics";
import { MovingWordEnemy } from "../game/movingWordEnemy";
import {
  addAmbientDrift,
  addContainerWake,
  attachWordBodyAnchor,
  dismissCompanionCameo,
  fadeOutStagedSprite,
  addIdleBreath,
  addLocalGroundShadow,
  addLivingLight,
  playBodyContactCue,
  playBodyImpact,
  playBodyTypePulse,
  playClaimLine,
  playActorAttention,
  playPortalArrivalWake,
  pulseUiObject,
  playRealmClearResonance,
  playRealmReturnDeparture,
  playSceneEventPulse,
  stageContainerEntrance,
  stageAnchoredSprite,
  stageCompanionCameo,
  stageTrueNameSeal,
  dismissTrueNameSeal,
  type WordBodyAnchorHandle,
} from "../game/livingScene";
import { decodeKeyboardEvent } from "../game/keyboardRouter";
import { pickPrefixFreeWords, WINTER_WORD_BANK } from "../game/wordBank";
import { PlateStage } from "../game/plateStage";
import type { DevWinterBeat } from "../game/devUnlock";
import { TextWordTarget, type TextWordTargetOptions } from "../game/wordTarget";
import {
  makeHeldurSprite,
  makeHuntressSprite,
  preloadWinterNpcs,
} from "../game/winterNpcs";
import { makeWolfSprite, preloadWolves } from "../game/wolf";
import {
  bobWrenSprite,
  flashWrenMiss,
  isWrenHurtPlaying,
  makeWrenSprite,
  playWrenAction,
  playWrenDuck,
  playWrenFocus,
  playWrenHurt,
  playWrenLift,
  preloadWren,
  setWrenAmbientTint,
  setWrenPose,
  type WrenSprite,
} from "../game/wren";
import winterPlateTrail from "../../art/winter/plates/winter-trail.webp";
import winterBackdrop from "../../art/references/winter-mountain-clean.webp";
import winterPlateClearing from "../../art/winter/plates/winter-clearing.webp";
import winterPlateRidge from "../../art/winter/plates/winter-ridge.webp";
import snowFoxSprite from "../../art/companions/snow-fox.webp";
import winterFallenPine from "../../art/winter/props/fallen-pine.webp";
import winterCrackedIce from "../../art/winter/props/cracked-ice.webp";
import winterSnowBranch from "../../art/winter/props/snow-branch.webp";
import winterCampfire from "../../art/winter/props/campfire-kindling.webp";
import winterStoneCairn from "../../art/winter/props/stone-cairn.webp";
import winterWolfPelt from "../../art/winter/props/wolf-pelt.webp";
import winterFireflyBough from "../../art/winter/props/firefly-bough.webp";
import winterFgSnowbanks from "../../art/winter/props/fg-snowbanks.webp";

// Danger ramps in over the LAST 60% of a wolf's advance — earlier portion
// stays cream so players can read the word, then it shifts red as the wolf
// closes. Tweak this constant to make the warning earlier or later.
const DANGER_RAMP_START = 0.4;

interface WinterSceneData {
  store: SaveStore;
  revisit?: boolean;
  devWinterBeat?: DevWinterBeat;
}

type WinterPassageOwner = "huntress" | "firefly" | "cairn" | "pelt" | "none";

// Wolves (and the Pack-Leader boss) are now the shared MovingWordEnemy. The boss
// is tracked separately (this.boss) so the pack-vs-boss gate and its body-sprite
// ward flash stay legible.

// ─── Act 1 constants ──────────────────────────────────────────────────────────

/** Frozen river exploration beats */
const RIVER_BEATS = ["lift", "step", "duck"] as const;

/** Wren's side of the Heldur exchange — short prompts the player types as
 *  Wren's question/word, not Heldur's words. Each pairs with a narrator
 *  cue and a spoken response that surfaces above the knight. */
const HELDUR_QUESTIONS = ["name", "story", "Holdfast"] as const;

/** Narrator prompt that precedes each typed question, framing what Wren is
 *  about to ask. */
const HELDUR_NARRATOR_PROMPTS = [
  "Ask his name.",
  "Ask his story.",
  "Speak the name he last guarded.",
] as const;

/** Heldur's spoken responses — appear in dialog above the knight after each
 *  question is typed. Proper capitalization + quotes because they're speech. */
const HELDUR_RESPONSES = [
  "I am called Heldur.",
  "I held this pass once. A hundred years now.",
  "Holdfast...",
] as const;

// COLD_DECAY_NARRATOR moved into runaLines.ts as winter_cold_decay (Connection Pass).

/** Interval at which the cold snuffs one candle in Act 1 (ms) */
const COLD_DECAY_INTERVAL_MS = 55_000;

// ─── Act 2 constants ──────────────────────────────────────────────────────────

const WAVE_CANDLES = 3;
// Thunder is no longer a per-wave refill — it's bought with Soul (SPELL_COST
// each). This is just how many pips the "thunder" row draws: SOUL_MAX/SPELL_COST.
const WAVE_CHARGES = 2;
const WOLF_KNOCKBACK_PAUSE_MS = 1500;
// Keep Wren and trail props grounded cleanly above the 118px floating HUD reserve.
const WINTER_GROUND_Y = 890;
const WINTER_WREN_STAGE_Y = WINTER_GROUND_Y;
const WINTER_TRAIL_LIFT_Y = 886;
const WINTER_TRAIL_STEP_Y = 898;

// Plate texture keys for the 4-plate chapter journey.
const PLATE_TRAIL = "winter-plate-trail";
const PLATE_WAYSHRINE = "winter-backdrop";
const PLATE_CLEARING = "winter-plate-clearing";
const PLATE_RIDGE = "winter-plate-ridge";

// The Old One's true name is SPOKEN with its capitals — caseSensitive, so the
// caps demand Shift (required typing, free). Starts lowercase so the claim
// captures no Shift (else the first-letter Shift would fire the thunderclap
// spell instead of claiming — same lowercase-first trick as the Forge commands).
const BOSS_PHRASE = "the Old One, STIRRING.";
const BOSS_ADVANCE_MS = 17_000;
const BOSS_SPAWN_X = 1660;
const BOSS_SPAWN_Y = 852;

interface WolfLane {
  x: number;
  y: number;
  depth: number;
  scale: number;
  startX: number;
  wrenX: number;
}

const WAVE1_LANES: readonly WolfLane[] = [
  { x: 1480, y: 882, depth: 6, scale: 1.0, startX: 2050, wrenX: 520 },
];
const WAVE2_LANES: readonly WolfLane[] = [
  { x: 1400, y: 825, depth: 4, scale: 0.9, startX: 2060, wrenX: 510 },
  { x: 1580, y: 905, depth: 7, scale: 1.0, startX: 2060, wrenX: 510 },
];
const WAVE3_LANES: readonly WolfLane[] = [
  { x: 1240, y: 805, depth: 4, scale: 0.88, startX: 2080, wrenX: 500 },
  { x: 1420, y: 865, depth: 6, scale: 0.96, startX: 2080, wrenX: 500 },
  { x: 1560, y: 922, depth: 8, scale: 1.02, startX: 2080, wrenX: 500 },
  { x: 1680, y: 840, depth: 5, scale: 0.92, startX: 2080, wrenX: 500 },
];

interface WaveConfig {
  wolfCount: number;
  advanceMs: number;
  intro: string;
  hasBoss?: boolean;
  /** Spawn all wolves at the same instant (no stagger). Used by the paired
   *  Wave 2 — both wolves arrive together so the player must split
   *  attention between two targets instead of handling them one at a time. */
  simultaneous?: boolean;
  /** Boss spawn delay (ms) override. Default 600 — used by Wave 3 to make
   *  the alpha visible from the moment the pack arrives, not after. */
  bossSpawnDelayMs?: number;
}

// Three waves, three distinct encounter shapes (not "more wolves faster"):
//
//   Wave 1 — Solo. One wolf, slow advance. The player learns the verb
//            without panic. Long word so adaptive picking can stretch.
//   Wave 2 — Paired alternation. Two wolves arrive at the same instant,
//            forcing the player to split attention between two
//            advancing targets at once.
//   Wave 3 — Pack with alpha. Three regular wolves plus the named
//            alpha (Pack-Leader) visible from the start of the wave —
//            the alpha lurks unclaimable until the pack falls, then
//            engages with its long titled phrase.
const WAVES: readonly WaveConfig[] = [
  {
    wolfCount: 1,
    advanceMs: 16_000,
    intro:
      "one wolf, alone in the trees. type its name to drive it back. hold Shift on the first letter for a thunderclap.",
  },
  {
    wolfCount: 2,
    advanceMs: 12_500,
    intro: "two more — together, this time. they come as a pair.",
    simultaneous: true,
  },
  {
    wolfCount: 3,
    advanceMs: 11_500,
    intro: "the pack closes. something larger watches from behind them.",
    hasBoss: true,
    bossSpawnDelayMs: 200,
  },
];

// ─── Act 3 passages ──────────────────────────────────────────────────────────

const HUNTRESS_PASSAGES = ["free her hands", "she gives you her horn"];
const FIREFLY_PASSAGES = ["follow the lights", "take the lantern"];

/** Passage typed after bury-fork choice */
const BURY_PASSAGES = ["carry the stones", "let him rest here"];
/** Passage typed after pelt-fork choice */
const PELT_PASSAGES = ["claim the pelt", "carry it home"];

/** Realm-clear true-name passage — three short lines instead of one
 *  65-char block. The mountain "settles" line by line as Wren names it. */
const TRUE_NAME_LINES = [
  "the winter mountain settles",
  "its old breath warms",
  "the snow rests",
] as const;

const TRUE_NAME_REACTIONS = [
  "The wind drops by half.",
  "Color creeps back into the stones.",
  "",
] as const;

export class WinterMountainScene extends Phaser.Scene {
  private store!: SaveStore;
  private typingInput!: TypingInputController;
  private director!: WaveDirector;
  private narration!: NarrationManager;
  private band!: ConsoleBand;
  private wolves: MovingWordEnemy[] = [];
  /** The Pack-Leader, also a wolf in `this.wolves`; held separately for the
   *  pack-cleared ward gate and the body-sprite tint on release. */
  private boss: MovingWordEnemy | null = null;
  private bossBodySprite: Phaser.GameObjects.Sprite | null = null;
  private activeTargets: TextWordTarget[] = [];

  private wrenContainer!: Phaser.GameObjects.Container;
  private wrenGlow!: Phaser.GameObjects.Image;
  private wrenSprite!: WrenSprite;
  private heldurSprite: Phaser.GameObjects.Image | null = null;
  private heldurWordAnchors: WordBodyAnchorHandle[] = [];
  private huntressSprite: Phaser.GameObjects.Image | null = null;
  private riverCue: Phaser.GameObjects.Container | null = null;
  private riverCueBeat: (typeof RIVER_BEATS)[number] | null = null;
  private riverCueWordAnchor: WordBodyAnchorHandle | null = null;
  private revisitMemoryCue: Phaser.GameObjects.Container | null = null;
  private revisitMemoryWordAnchor: WordBodyAnchorHandle | null = null;
  private fireflyCue: Phaser.GameObjects.Container | null = null;
  private cairnCue: Phaser.GameObjects.Container | null = null;
  private peltCue: Phaser.GameObjects.Container | null = null;
  private forkChoiceWordAnchors: WordBodyAnchorHandle[] = [];
  private foxCompanion: Phaser.GameObjects.Container | null = null;
  private foxWordAnchors: WordBodyAnchorHandle[] = [];
  private candleGroup!: Phaser.GameObjects.Container;
  private chargeGroup!: Phaser.GameObjects.Container;
  private drawnCandles: number | null = null;
  private drawnThunderCharges: number | null = null;

  private candles = WAVE_CANDLES;
  // How many thunderclaps the current Soul can afford — derived from Soul
  // (floor(soul / SPELL_COST)), cached so the pip row only redraws on change.
  private castableThunder = 0;
  private shiftHeld = false;
  private altHeld = false;
  /** Did a wolf snuff a candle this wave? Drives the clean-wave relight. */
  private tookCandleHitThisWave = false;
  private waveActive = false;
  private waveIndex = 0;

  // Act 1 companion gate — set when the player shows kindness to the fox
  private foxSpared = false;

  // Cold-decay timer active in Act 1
  private coldDecayTimer: Phaser.Time.TimerEvent | null = null;
  // True once the combat candle-stake system takes over (Act 2+)
  private combatCandlesActive = false;

  // Fork 1 result — tracked for snow-fox compound gate
  private fork1Choice: "huntress" | "firefly" | null = null;
  // Fork 2 result
  private fork2Choice: "bury" | "pelt" | null = null;
  /** True after the Quiet Lord's §5.5.10 intrusion has fired this playthrough. */
  private quietLordIntruded = false;

  private plateStage!: PlateStage;
  private activePlateKey = PLATE_TRAIL;
  private plateProps: Phaser.GameObjects.GameObject[] = [];
  private persistentCampfire: Phaser.GameObjects.Container | null = null;
  private persistentFireImg: Phaser.GameObjects.Image | null = null;
  private persistentFireGlow: Phaser.GameObjects.Image | null = null;
  private persistentFireSparks: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private waveWrenRestX = 430;
  private devWinterBeat?: DevWinterBeat;
  private ambientHandle?: AmbientHandle;
  private revisit = false;

  constructor() {
    super("WinterMountainScene");
  }

  init(data: WinterSceneData): void {
    this.revisit = data.revisit === true;
    this.store = data.store;
    this.devWinterBeat = data.devWinterBeat;
    this.activePlateKey = this.initialPlateForStart();
    this.plateProps = [];
    this.persistentCampfire = null;
    this.persistentFireImg = null;
    this.persistentFireGlow = null;
    this.persistentFireSparks = null;
    this.waveWrenRestX = 430;
    // Stale sprite references from a previous visit point at destroyed
    // GameObjects; clear them so fadeInHeldur/fadeInHuntress create fresh ones.
    this.heldurSprite = null;
    this.heldurWordAnchors = [];
    this.huntressSprite = null;
    this.riverCue = null;
    this.riverCueBeat = null;
    this.riverCueWordAnchor = null;
    this.revisitMemoryCue = null;
    this.revisitMemoryWordAnchor = null;
    this.fireflyCue = null;
    this.cairnCue = null;
    this.peltCue = null;
    this.forkChoiceWordAnchors = [];
    this.foxCompanion = null;
    this.foxWordAnchors = [];
    this.wolves = [];
    this.boss = null;
    this.bossBodySprite = null;
    this.activeTargets = [];
    this.candles = WAVE_CANDLES;
    this.drawnCandles = -1;
    this.drawnThunderCharges = -1;
    this.castableThunder = 0;
    this.shiftHeld = false;
    this.altHeld = false;
    this.tookCandleHitThisWave = false;
    this.waveActive = false;
    this.waveIndex = 0;
    this.foxSpared = false;
    this.coldDecayTimer = null;
    this.combatCandlesActive = false;
    this.fork1Choice = null;
    this.fork2Choice = null;
    this.quietLordIntruded =
      this.store.get().realms["winter-mountain"]?.quietLordIntruded ?? false;
  }

  private initialPlateForStart(): string {
    if (this.revisit) return PLATE_RIDGE;
    if (this.devWinterBeat === "fox" || this.devWinterBeat === "fork1") return PLATE_CLEARING;
    if (this.devWinterBeat === "wave3") return PLATE_RIDGE;
    return PLATE_TRAIL;
  }

  preload(): void {
    attachLoadingOverlay(this, "Climbing into the snow…");
    preloadStorybookUi(this);
    loadTextureOnce(this, PLATE_TRAIL, winterPlateTrail);
    loadTextureOnce(this, PLATE_WAYSHRINE, winterBackdrop);
    loadTextureOnce(this, PLATE_CLEARING, winterPlateClearing);
    loadTextureOnce(this, PLATE_RIDGE, winterPlateRidge);
    loadTextureOnce(this, "band-portrait-runa", runaPortrait);
    preloadPortraitBusts(this);
    preloadWren(this);
    preloadWolves(this);
    preloadWinterNpcs(this);
    loadTextureOnce(this, "winter-companion-snow-fox", snowFoxSprite);
    loadTextureOnce(this, "winter-prop-fallen-pine", winterFallenPine);
    loadTextureOnce(this, "winter-prop-cracked-ice", winterCrackedIce);
    loadTextureOnce(this, "winter-prop-snow-branch", winterSnowBranch);
    loadTextureOnce(this, "winter-prop-campfire", winterCampfire);
    loadTextureOnce(this, "winter-prop-cairn", winterStoneCairn);
    loadTextureOnce(this, "winter-prop-pelt", winterWolfPelt);
    loadTextureOnce(this, "winter-prop-firefly-nook", winterFireflyBough);
    loadTextureOnce(this, "winter-fg-snowbanks", winterFgSnowbanks);
  }

  create(): void {
    ensureParticleTextures(this);
    this.cameras.main.fadeIn(500, 11, 10, 15);
    this.activePlateKey = this.initialPlateForStart();
    this.plateStage = new PlateStage(this, this.activePlateKey, { offsetY: 18 });
    addAmbientDrift(this, {
      kind: "snow",
      count: 70,
      depth: -2,
      area: { x: 0, y: 0, width: this.scale.width, height: 840 },
      alpha: 0.5,
      minSize: 2,
      maxSize: 6,
      driftX: -260,
      driftY: 620,
      minDurationMs: 5200,
      maxDurationMs: 10500,
    });
    addLivingLight(this, {
      x: 1100,
      y: 235,
      width: 650,
      height: 150,
      color: 0x8b7cff,
      alpha: 0.08,
      depth: -5,
      durationMs: 3600,
      scale: 1.045,
    });
    addLivingLight(this, {
      x: 1540,
      y: 245,
      width: 520,
      height: 120,
      color: 0x5cb7e8,
      alpha: 0.055,
      depth: -5,
      durationMs: 4100,
      delayMs: 900,
      scale: 1.05,
    });
    addLivingLight(this, {
      x: 258,
      y: 498,
      width: 180,
      height: 220,
      color: 0xbfd9ff,
      alpha: 0.06,
      depth: -4,
      durationMs: 3000,
      delayMs: 380,
    });
    addLivingLight(this, {
      x: 1818,
      y: 782,
      width: 120,
      height: 150,
      color: 0xf0ad58,
      alpha: 0.08,
      depth: -4,
      durationMs: 1800,
      delayMs: 700,
    });
    addAmbientDrift(this, {
      kind: "snow",
      count: 18,
      depth: -1.45,
      area: { x: -80, y: 240, width: this.scale.width + 160, height: 620 },
      alpha: 0.22,
      minSize: 5,
      maxSize: 11,
      driftX: -300,
      driftY: 560,
      minDurationMs: 4600,
      maxDurationMs: 9000,
    });
    addAmbientDrift(this, {
      kind: "snow",
      count: 16,
      depth: -0.35,
      area: { x: 360, y: WINTER_WREN_STAGE_Y - 150, width: 1200, height: 210 },
      alpha: 0.28,
      minSize: 2.5,
      maxSize: 7,
      driftX: -240,
      driftY: 165,
      minDurationMs: 3600,
      maxDurationMs: 7200,
    });
    const startWrenX = this.revisit
      ? this.scale.width / 2
      : this.devWinterBeat === "fox"
        ? 560
        : this.devWinterBeat === "fork1"
          ? 960
          : this.devWinterBeat === "wave3"
            ? 380
            : 140;
    this.wrenContainer = this.drawWren(startWrenX, WINTER_WREN_STAGE_Y).setDepth(6);
    this.plateStage.setParallaxForActorX(startWrenX);
    playSceneEventPulse(this, {
      kind: "snow",
      color: PALETTE_HEX.frost,
      x: this.wrenContainer.x,
      y: this.wrenContainer.y - 86,
      depth: -0.25,
      durationMs: 720,
      ringWidth: 260,
      ringHeight: 86,
      count: 8,
      alpha: 0.11,
      spreadX: 120,
      spreadY: 34,
    });

    // UI cohesion — floating illustrated storybook widgets over full-bleed plates.
    this.band = new ConsoleBand(this, {
      portraitKey: "band-portrait-runa",
      portraitName: "Runa",
      passiveIconIds: [],
      maxOneShots: 0,
      satchelLabel: "",
    });
    const band = this.band;

    this.narration = new NarrationManager(this, {
      y: 160,
      framed: true,
      depth: 80,
      onSpeak: (speakerName) => this.attendSpeaker(speakerName),
    });

    const showCombatMeters = !this.revisit;

    // Soft borderless dark walnut pill washes behind Winter's candle & thunder clusters
    // so the painted candles/coins pop over bright snow without looking like boxed UI.
    if (showCombatMeters) {
      const meterWash = this.add.graphics().setDepth(1450).setScrollFactor(0);
      meterWash.fillStyle(0x110d0a, 0.3);
      meterWash.fillRoundedRect(band.satchelAnchor.x + 28, band.bandTopY + 22, 164, 76, 36);
      meterWash.fillRoundedRect(band.satchelAnchor.x + 204, band.bandTopY + 22, 128, 76, 36);
      meterWash.fillStyle(0x110d0a, 0.36);
      meterWash.fillRoundedRect(band.satchelAnchor.x + 36, band.bandTopY + 28, 148, 64, 30);
      meterWash.fillRoundedRect(band.satchelAnchor.x + 212, band.bandTopY + 28, 112, 64, 30);
    }

    // Candle + thunder meters float beside Heart/Soul gems above the vignette.
    this.candleGroup = this.add
      .container(band.satchelAnchor.x + 110, band.satchelAnchor.y)
      .setDepth(1500)
      .setScrollFactor(0)
      .setVisible(showCombatMeters);
    this.chargeGroup = this.add
      .container(band.satchelAnchor.x + 268, band.satchelAnchor.y - 2)
      .setDepth(1500)
      .setScrollFactor(0)
      .setVisible(showCombatMeters);
    this.redrawCandles();
    this.redrawCharges();

    // Cream serif italic labels with dark ink stroke matching HeartSoulHud & ConsoleBand.
    const hudLabelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: SERIF,
      fontSize: "15px",
      fontStyle: "italic",
      color: "#e6d8b9",
      stroke: "#0e0b08",
      strokeThickness: 4,
    };
    const candleLabel = this.add
      .text(band.satchelAnchor.x + 110, band.satchelAnchor.y - 43, "candles", hudLabelStyle)
      .setOrigin(0.5)
      .setDepth(1500)
      .setScrollFactor(0)
      .setVisible(showCombatMeters);
    const thunderLabel = this.add
      .text(band.satchelAnchor.x + 268, band.satchelAnchor.y - 43, "thunder", hudLabelStyle)
      .setOrigin(0.5)
      .setDepth(1500)
      .setScrollFactor(0)
      .setVisible(showCombatMeters);
    if (showCombatMeters) {
      this.stageWinterMeterObject(candleLabel, 70, { offsetY: 5 });
      this.stageWinterMeterObject(this.candleGroup, 95, { offsetY: 8 });
      this.stageWinterMeterObject(thunderLabel, 115, { offsetY: 5 });
      this.stageWinterMeterObject(this.chargeGroup, 140, { offsetY: 8 });
    }

    this.typingInput = new TypingInputController(this.store);
    this.director = new WaveDirector(this.typingInput.getStats());
    new PauseOverlay(this, {
      store: this.store,
      hasActiveClaim: () => this.typingInput.hasClaim(),
    });
    this.typingInput.setKeystrokeHooks({
      onCorrect: (char) => {
        if (char === " ") playSpaceClack();
        else playKeyHit(this.typingInput.getStats().getCombo());
        bobWrenSprite(this.wrenSprite);
        // A clean keystroke filled Soul — the thunder pips may have ticked up.
        this.refreshThunderPips();
      },
      onMiss: () => {
        playKeyMiss();
        flashWrenMiss(this.wrenSprite);
        playCameraShake(this, 80, 0.002);
      },
      onClaim: () => playClaim(),
    });
    new HeartSoulHud(this, {
      getHeart: () => this.typingInput.getStats().getHeart(),
      getSoul: () => this.typingInput.getStats().getSoul(),
      showSoul: !this.revisit,
      getCombo: () => this.typingInput.getStats().getCombo(),
      getCastReady: () => this.typingInput.getStats().canCast(SPELL_COST),
      onCastReady: () =>
        showSpellReadyFeedback({
          scene: this,
          band: this.band,
          body: this.wrenContainer,
          kind: "mote",
          color: PALETTE_HEX.brass,
          noticeText: "Thunder is ready.",
        }),
      onSustainedLowHeart: () =>
        showLowHeartFeedback({
          scene: this,
          band: this.band,
          body: this.wrenContainer,
          kind: "snow",
          color: PALETTE_HEX.frost,
        }),
      anchor: band.metersAnchor,
      plate: false,
    });
    this.events.on(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate, this);
    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.input.keyboard?.on("keyup", this.onKeyUp, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate, this);
      this.typingInput.reset();
      this.coldDecayTimer?.remove();
      if (this.wrenContainer?.scene) this.tweens.killTweensOf(this.wrenContainer);
      this.riverCue = null;
      this.dismissRevisitMemoryCue(false);
      this.clearWinterForkCues();
      this.clearPlateProps();
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
      this.input.keyboard?.off("keyup", this.onKeyUp, this);
      this.ambientHandle?.stop();
    });

    this.ambientHandle = playAmbientWinter();

    if (this.revisit) {
      this.startRevisit();
      return;
    }
    if (this.devWinterBeat === "fox") {
      this.combatCandlesActive = true;
      setWrenPose(this.wrenSprite, "front", false);
      this.startWoundedFox(1);
      return;
    }
    if (this.devWinterBeat === "fork1") {
      this.combatCandlesActive = true;
      setWrenPose(this.wrenSprite, "front", false);
      this.startFork1(2);
      return;
    }
    if (this.devWinterBeat === "wave3") {
      this.combatCandlesActive = true;
      setWrenPose(this.wrenSprite, "front", false);
      this.startWave(2);
      return;
    }
    this.startAct1();
  }

  private onSceneUpdate(): void {
    if (this.plateStage && this.wrenContainer?.scene) {
      this.plateStage.setParallaxForActorX(this.wrenContainer.x);
    }
  }

  private trackPlateProp<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.plateProps.push(obj);
    return obj;
  }

  private clearPlateProps(): void {
    for (const obj of this.plateProps) {
      if (obj?.scene) {
        this.tweens.killTweensOf(obj);
        obj.destroy();
      }
    }
    this.plateProps = [];
    this.persistentCampfire = null;
    this.persistentFireImg = null;
    this.persistentFireGlow = null;
    this.persistentFireSparks = null;
  }

  private transitionPlate(
    textureKey: string,
    nextWrenX: number,
    onReady: () => void,
    opts: { offsetY?: number; durationMs?: number; endFaceLeft?: boolean } = {},
  ): void {
    this.clearActiveTargets();
    this.moveWrenTo(1860, WINTER_WREN_STAGE_Y, {
      durationMs: 780,
      quiet: true,
      endPose: "walk",
    });
    this.time.delayedCall(760, () => {
      this.plateStage.transitionTo(textureKey, {
        accentColor: 0xcbe4ff,
        offsetY: opts.offsetY ?? 18,
        durationMs: opts.durationMs ?? 760,
        onMidpoint: () => {
          this.clearPlateProps();
          this.activePlateKey = textureKey;
          if (this.wrenContainer?.scene) {
            this.tweens.killTweensOf(this.wrenContainer);
            this.wrenContainer.setPosition(140, WINTER_WREN_STAGE_Y);
            this.plateStage.setParallaxForActorX(140);
          }
        },
        onComplete: () => {
          this.moveWrenTo(nextWrenX, WINTER_WREN_STAGE_Y, {
            durationMs: 760,
            quiet: true,
            endPose: "front",
            endFaceLeft: opts.endFaceLeft ?? false,
          });
          this.time.delayedCall(800, onReady);
        },
      });
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // REVISIT MODE
  // ═══════════════════════════════════════════════════════════════════════════

  private startRevisit(): void {
    playPortalArrivalWake(this, this.wrenContainer, {
      kind: "snow",
      color: PALETTE_HEX.frost,
    });
    const choices = this.store.get().realms["winter-mountain"]?.choices ?? {};
    let narratorLine: string;
    let words: string[];

    if (choices["fork2"] === "bury") {
      narratorLine = "The cairn is still standing.";
      words = ["the", "snow", "keeps", "the", "quiet"];
    } else if (choices["fork2"] === "pelt") {
      narratorLine = "The mountain remembers the weight you carried.";
      words = ["the", "old", "one", "rests", "now"];
    } else {
      narratorLine = "The mountain is quieter than you left it.";
      words = ["cold,", "and", "still,", "and", "clean"];
    }

    this.setNarrator(narratorLine);
    this.band.setObjective("Type the mountain memory to return to the Almanac.");
    this.time.delayedCall(2400, () => this.deliverRevisitPassage(words));
  }

  private deliverRevisitPassage(words: string[]): void {
    let idx = 0;
    const advance = (): void => {
      if (idx >= words.length) {
        this.time.delayedCall(800, () => {
          this.cameras.main.fadeOut(700, 11, 10, 15);
          this.cameras.main.once(
            Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
            () => this.scene.start("PortalChamberScene", {
              store: this.store,
              arrival: "winter-mountain",
            }),
          );
        });
        return;
      }
      const word = words[idx];
      if (word === undefined) return;
      this.showRevisitMemoryCue(idx, words.length);
      const wordPos = this.revisitMemoryWordPosition(idx, words.length);
      const target = this.makeWord({
        scene: this,
        word,
        x: wordPos.x,
        y: wordPos.y,
        fontSize: 40,
        onClaim: () => {
          playWrenFocus(this.wrenSprite);
          this.pulseRevisitMemoryCue(false);
        },
        onComplete: () => {
          this.playWrenTrailAction();
          this.pulseRevisitMemoryCue(true);
          playChime();
          idx += 1;
          this.typingInput.unregister(target);
          const activeIdx = this.activeTargets.indexOf(target);
          if (activeIdx >= 0) this.activeTargets.splice(activeIdx, 1);
          this.time.delayedCall(260, () => {
            this.dismissRevisitMemoryCue();
            this.time.delayedCall(120, advance);
          });
        },
      });
      this.attachRevisitMemoryWordAnchor(target);
      this.registerActiveTarget(target);
    };
    advance();
  }

  private showRevisitMemoryCue(idx: number, total: number): void {
    this.dismissRevisitMemoryCue(false);
    const pos = this.revisitMemoryCuePosition(idx, total);
    const cue = this.add.container(pos.x, pos.y).setDepth(-1).setAlpha(0);
    this.revisitMemoryCue = cue;

    cue.add(addLocalGroundShadow(this, 132, 18, { y: 10, alpha: 0.18 }));

    const shimmer = this.add
      .image(0, -10, "pt-glow")
      .setDisplaySize(168, 72)
      .setTint(PALETTE_HEX.frost)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.38);
    cue.add(shimmer);

    const sparkles = this.add.particles(0, -8, "pt-snow", {
      x: { min: -46, max: 46 },
      y: { min: -14, max: 8 },
      speedY: { min: -18, max: -4 },
      speedX: { min: -10, max: 10 },
      scale: { start: 0.36, end: 0.05 },
      alpha: { start: 0.72, end: 0 },
      lifespan: { min: 600, max: 1200 },
      frequency: 260,
      tint: 0xf4fbff,
      blendMode: Phaser.BlendModes.ADD,
    });
    cue.add(sparkles);

    this.tweens.add({
      targets: shimmer,
      alpha: 0.56,
      scaleX: shimmer.scaleX * 1.12,
      scaleY: shimmer.scaleY * 1.12,
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    this.tweens.add({
      targets: cue,
      alpha: 0.82,
      y: pos.y - 5,
      duration: 320,
      ease: "Sine.easeOut",
      onComplete: () => addIdleBreath(this, cue, { dy: -2, durationMs: 2600 }),
    });
  }

  private revisitMemoryCuePosition(idx: number, total: number): { x: number; y: number } {
    const spacing = total <= 4 ? 185 : 160;
    const startX = this.scale.width / 2 - ((total - 1) * spacing) / 2;
    return {
      x: startX + idx * spacing,
      y: idx % 2 === 0 ? 818 : 790,
    };
  }

  private revisitMemoryWordPosition(idx: number, total: number): { x: number; y: number } {
    const cue = this.revisitMemoryCuePosition(idx, total);
    return { x: cue.x, y: cue.y - 112 };
  }

  private attachRevisitMemoryWordAnchor(target: TextWordTarget): void {
    const cue = this.revisitMemoryCue;
    if (!cue?.scene) return;
    this.releaseRevisitMemoryWordAnchor();
    this.revisitMemoryWordAnchor = attachWordBodyAnchor(
      this,
      cue,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.frost,
        alpha: 0.11,
        depth: 7,
        sourceOffsetY: -18,
        targetOffsetY: 24,
      },
    );
  }

  private releaseRevisitMemoryWordAnchor(): void {
    this.revisitMemoryWordAnchor?.destroy();
    this.revisitMemoryWordAnchor = null;
  }

  private pulseRevisitMemoryCue(completion: boolean): void {
    if (!this.revisitMemoryCue?.scene) return;
    playActorAttention(this, this.revisitMemoryCue, {
      scale: completion ? 1.04 : 1.018,
      durationMs: completion ? 260 : 170,
    });
    playBodyImpact(this, this.revisitMemoryCue, {
      kind: "snow",
      color: PALETTE_HEX.frost,
      offsetY: -16,
      depth: 10,
      ringRadius: completion ? 42 : 26,
      count: completion ? 8 : 5,
      durationMs: completion ? 430 : 240,
    });
  }

  private dismissRevisitMemoryCue(animate = true): void {
    this.releaseRevisitMemoryWordAnchor();
    const cue = this.revisitMemoryCue;
    if (!cue?.scene) {
      this.revisitMemoryCue = null;
      return;
    }
    this.revisitMemoryCue = null;
    this.tweens.killTweensOf(cue);
    if (!animate) {
      cue.destroy();
      return;
    }
    this.tweens.add({
      targets: cue,
      alpha: 0,
      y: cue.y + 14,
      duration: 220,
      ease: "Sine.easeIn",
      onComplete: () => cue.destroy(),
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ACT 1 — Down the Foothills
  // ═══════════════════════════════════════════════════════════════════════════

  private startAct1(): void {
    this.narration.say("winter_intro_arrival");
    playPortalArrivalWake(this, this.wrenContainer, {
      kind: "snow",
      color: PALETTE_HEX.frost,
    });
    this.showRiverCue("lift");
    this.time.delayedCall(420, () => this.stageWrenAtTrailEntrance());
    this.time.delayedCall(1000, () => this.runRiverBeats(0));
  }

  /** Three short exploration beats: lift / step / duck */
  private runRiverBeats(idx: number): void {
    if (idx >= RIVER_BEATS.length) {
      // Keep the cleared trail props in place as Wren walks off the right edge into Plate 2.
      this.releaseRiverCueWordAnchor();
      if (this.riverCue?.scene) {
        this.trackPlateProp(this.riverCue);
        this.riverCue = null;
        this.riverCueBeat = null;
      }
      this.transitionPlate(
        PLATE_WAYSHRINE,
        840,
        () => {
          setWrenPose(this.wrenSprite, "front", true);
          this.startHeldur();
        },
        { endFaceLeft: true },
      );
      return;
    }
    const beat = RIVER_BEATS[idx];
    const narrations: readonly string[] = [
      "A fallen pine blocks the path.",
      "The ice looks thin here. Place your feet carefully.",
      "A low branch catches the light. Duck under it.",
    ];
    if (idx === 0) {
      this.band.setObjective("Type each trail word to move through the pass.");
    }
    this.showRiverCue(beat);
    this.setNarrator(narrations[idx]);
    const wordPos = this.riverWordPosition(beat);
    const target = this.makeWord({
      scene: this,
      word: beat,
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 42,
      onClaim: () => {
        const destination = this.trailWrenPosition(beat);
        playWrenFocus(this.wrenSprite, {
          faceLeft: destination.x < this.wrenContainer.x,
        });
        this.walkWrenToTrailBeat(beat);
        this.pulseRiverCue(false);
      },
      onComplete: () => {
        this.performRiverBeatChoreography(beat);
        playChime();
        this.releaseRiverCueWordAnchor();
        this.time.delayedCall(beat === "duck" ? 780 : 720, () => this.runRiverBeats(idx + 1));
      },
    });
    this.attachRiverCueWordAnchor(target, beat);
    this.registerActiveTarget(target);
  }

  private performRiverBeatChoreography(beat: (typeof RIVER_BEATS)[number]): void {
    const cue = this.riverCue;
    if (beat === "lift") {
      playWrenLift(this.wrenSprite, { faceLeft: false, durationMs: 520 });
      playHitStop(this, 40);
      if (cue?.scene) {
        playSnowSpray(this, cue.x, cue.y - 24, 22, 1);
        // Roll the pine aside to the embankment and keep it visible in plateProps.
        this.riverCue = null;
        this.riverCueBeat = null;
        this.trackPlateProp(cue);
        this.tweens.killTweensOf(cue);
        this.tweens.add({
          targets: cue,
          x: 720,
          y: 852,
          angle: -8,
          alpha: 0.96,
          duration: 520,
          ease: "Cubic.easeOut",
        });
      }
      return;
    }

    if (beat === "step") {
      this.pulseRiverCue(true);
      playSnowSpray(this, this.wrenContainer.x, this.wrenContainer.y - 10, 12, -1);
      if (cue?.scene) {
        // Leave the cracked ice underfoot on the trail instead of popping it away.
        this.riverCue = null;
        this.riverCueBeat = null;
        this.trackPlateProp(cue);
        this.tweens.killTweensOf(cue);
        this.tweens.add({
          targets: cue,
          alpha: 0.82,
          duration: 280,
          ease: "Sine.easeOut",
        });
      }
      return;
    }

    // "duck" — crouch under the overhanging bough and slide forward.
    playWrenDuck(this.wrenSprite, { faceLeft: false, durationMs: 620 });
    playSnowSpray(this, 1480, 628, 18, -1);
    if (this.wrenContainer?.scene) {
      this.tweens.killTweensOf(this.wrenContainer);
      this.tweens.add({
        targets: this.wrenContainer,
        x: Math.min(1680, this.wrenContainer.x + 150),
        y: WINTER_WREN_STAGE_Y,
        duration: 540,
        ease: "Sine.easeOut",
        onComplete: () => {
          if (this.wrenContainer?.scene) {
            this.wrenContainer.y = WINTER_WREN_STAGE_Y;
            addIdleBreath(this, this.wrenContainer, { dy: -4, durationMs: 2100 });
          }
        },
      });
    }
    this.pulseRiverCue(true);
  }

  private showRiverCue(beat: (typeof RIVER_BEATS)[number]): void {
    if (this.riverCue?.scene && this.riverCueBeat === beat) return;
    this.dismissRiverCue(false);
    const pos = this.riverCuePosition(beat);
    const depth = beat === "step" ? -1.5 : beat === "duck" ? 18 : -1;
    const cue = this.add.container(pos.x, pos.y).setDepth(depth).setAlpha(0);
    this.riverCue = cue;
    this.riverCueBeat = beat;

    if (beat === "lift") {
      cue.add(addLocalGroundShadow(this, 320, 32, { y: 12, alpha: 0.34 }));
      const pine = this.add
        .image(0, 0, "winter-prop-fallen-pine")
        .setOrigin(0.5, 0.72)
        .setTint(0xe8f1fc);
      pine.setScale(350 / pine.width);
      cue.add(pine);
    } else if (beat === "step") {
      const ice = this.add
        .image(0, 0, "winter-prop-cracked-ice")
        .setOrigin(0.5, 0.55)
        .setTint(0xe8f3ff);
      ice.setScale(340 / ice.width);
      cue.add(ice);
    } else {
      const branch = this.add
        .image(0, 0, "winter-prop-snow-branch")
        .setOrigin(1, 0.25)
        .setTint(0xe6effa);
      branch.setScale(920 / branch.width);
      cue.add(branch);
      cue.setAngle(-1.5);
      if (!getActiveAccessibility().reducedMotion) {
        this.tweens.add({
          targets: cue,
          angle: 1.2,
          duration: 3200,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
      }
    }

    this.tweens.add({
      targets: cue,
      alpha: beat === "duck" ? 0.98 : 0.96,
      duration: 360,
      ease: "Sine.easeOut",
    });
  }

  private riverCuePosition(beat: (typeof RIVER_BEATS)[number]): { x: number; y: number } {
    if (beat === "lift") {
      return { x: 680, y: WINTER_TRAIL_LIFT_Y };
    }
    if (beat === "step") {
      return { x: 1080, y: WINTER_TRAIL_STEP_Y };
    }
    return { x: 1760, y: 725 };
  }

  private riverWordPosition(beat: (typeof RIVER_BEATS)[number]): { x: number; y: number } {
    const cue = this.riverCuePosition(beat);
    if (beat === "duck") {
      return { x: 1480, y: 645 };
    }
    if (beat === "lift") {
      return { x: cue.x, y: cue.y - 148 };
    }
    return {
      x: cue.x,
      y: cue.y - 250,
    };
  }

  private trailWrenPosition(beat: (typeof RIVER_BEATS)[number]): { x: number; y: number } {
    const cue = this.riverCuePosition(beat);
    if (beat === "lift") return { x: 492, y: WINTER_WREN_STAGE_Y };
    if (beat === "step") return { x: cue.x - 18, y: WINTER_WREN_STAGE_Y - 4 };
    return { x: 1360, y: WINTER_WREN_STAGE_Y };
  }

  private stageWrenAtTrailEntrance(): void {
    this.moveWrenTo(290, WINTER_WREN_STAGE_Y, {
      durationMs: 780,
      quiet: true,
      endFaceLeft: false,
    });
  }

  private walkWrenToTrailBeat(beat: (typeof RIVER_BEATS)[number]): void {
    const destination = this.trailWrenPosition(beat);
    this.moveWrenTo(destination.x, destination.y, {
      durationMs: beat === "step" ? 620 : 560,
      ringWidth: beat === "duck" ? 160 : 220,
      endFaceLeft: false,
    });
  }

  private moveWrenTo(
    x: number,
    y: number,
    opts: {
      durationMs?: number;
      ringWidth?: number;
      quiet?: boolean;
      endPose?: "front" | "cast" | "hurt" | "walk" | "duck" | "lift";
      endFaceLeft?: boolean;
    } = {},
  ): void {
    if (!this.wrenContainer?.scene) return;
    const duration = opts.durationMs ?? 560;
    const movingLeft = x < this.wrenContainer.x;
    this.tweens.killTweensOf(this.wrenContainer);
    setWrenPose(this.wrenSprite, "walk", movingLeft);

    const stepCount = duration >= 600 ? 3 : 2;
    for (let i = 1; i <= stepCount; i++) {
      this.time.delayedCall(Math.round((duration * i) / (stepCount + 1)), () => {
        if (!this.wrenContainer?.scene || !this.tweens.isTweening(this.wrenContainer)) return;
        playFootstepPuff(this, this.wrenContainer.x, this.wrenContainer.y - 4);
      });
    }

    this.tweens.add({
      targets: this.wrenContainer,
      x,
      y,
      duration,
      ease: "Sine.easeInOut",
      onComplete: () => {
        if (!this.wrenContainer?.scene) return;
        setWrenPose(this.wrenSprite, opts.endPose ?? "front", opts.endFaceLeft ?? movingLeft);
        addIdleBreath(this, this.wrenContainer, { dy: -4, durationMs: 2100 });
      },
    });
    if (opts.quiet) return;
    playSceneEventPulse(this, {
      kind: "snow",
      color: PALETTE_HEX.frost,
      x,
      y: y - 30,
      depth: -0.2,
      durationMs: 540,
      ringWidth: opts.ringWidth ?? 210,
      ringHeight: 58,
      count: 7,
      alpha: 0.1,
      spreadX: 82,
      spreadY: 24,
    });
  }

  private attachRiverCueWordAnchor(
    target: TextWordTarget,
    beat?: (typeof RIVER_BEATS)[number],
  ): void {
    const cue = this.riverCue;
    if (!cue?.scene || beat === "duck") return;
    this.releaseRiverCueWordAnchor();
    this.riverCueWordAnchor = attachWordBodyAnchor(
      this,
      cue,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.frost,
        alpha: 0.13,
        depth: 7,
        sourceOffsetY: -26,
        targetOffsetY: 24,
      },
    );
  }

  private releaseRiverCueWordAnchor(): void {
    this.riverCueWordAnchor?.destroy();
    this.riverCueWordAnchor = null;
  }

  private pulseRiverCue(completion: boolean): void {
    if (!this.riverCue?.scene) return;
    if (this.riverCueBeat === "step") {
      playActorAttention(this, this.wrenContainer, {
        scale: completion ? 1.025 : 1.012,
        durationMs: completion ? 220 : 150,
      });
      playBodyImpact(this, this.wrenContainer, {
        kind: "snow",
        color: PALETTE_HEX.frost,
        offsetY: -8,
        depth: 10,
        ringRadius: completion ? 30 : 20,
        count: completion ? 7 : 4,
        durationMs: completion ? 400 : 220,
      });
      return;
    }
    if (this.riverCueBeat === "lift") {
      this.tweens.add({
        targets: this.riverCue,
        x: this.riverCue.x + (completion ? 18 : 7),
        angle: completion ? -3 : -1.2,
        duration: completion ? 250 : 150,
        yoyo: true,
        ease: "Sine.easeOut",
      });
      playSceneEventPulse(this, {
        kind: "snow",
        color: PALETTE_HEX.frost,
        x: this.riverCue.x + 52,
        y: this.riverCue.y - 44,
        depth: 9,
        durationMs: completion ? 520 : 280,
        ringWidth: completion ? 190 : 120,
        ringHeight: completion ? 48 : 34,
        count: completion ? 9 : 5,
        alpha: completion ? 0.13 : 0.08,
        spreadX: completion ? 96 : 58,
        spreadY: completion ? 22 : 14,
      });
    }
    playActorAttention(this, this.riverCue, {
      scale: completion ? 1.025 : 1.012,
      durationMs: completion ? 240 : 160,
    });
    if (this.riverCueBeat !== "duck") {
      playBodyImpact(this, this.riverCue, {
        kind: "snow",
        color: PALETTE_HEX.frost,
        offsetY: -22,
        depth: 10,
        ringRadius: completion ? 44 : 28,
        count: completion ? 9 : 5,
        durationMs: completion ? 460 : 260,
      });
    }
  }

  private dismissRiverCue(animate = true): void {
    this.releaseRiverCueWordAnchor();
    const cue = this.riverCue;
    if (!cue?.scene) {
      this.riverCue = null;
      this.riverCueBeat = null;
      return;
    }
    this.riverCue = null;
    this.riverCueBeat = null;
    this.tweens.killTweensOf(cue);
    if (!animate) {
      cue.destroy();
      return;
    }
    this.tweens.add({
      targets: cue,
      alpha: 0,
      y: cue.y - 18,
      duration: 240,
      ease: "Sine.easeIn",
      onComplete: () => cue.destroy(),
    });
  }

  /** The Wayshrine Knight — Heldur */
  private startHeldur(): void {
    this.narration.say("winter_wayshrine_intro");
    this.band.setObjective("Ask Heldur the words that wake the wayshrine.");
    this.fadeInHeldur();
    this.time.delayedCall(1800, () => this.runHeldurExchange(0));
  }

  /** A back-and-forth where Wren types a short question and Heldur answers
   *  in dialog above him. After the third exchange, the eye-open flash
   *  fires and the scene moves on to cold-decay. */
  private runHeldurExchange(idx: number): void {
    if (idx >= HELDUR_QUESTIONS.length) {
      this.narration.say("winter_heldur_eyes_open");
      this.band.setObjective("The wayshrine wakes; keep Wren's candles lit.");
      if (this.heldurSprite) {
        this.heldurSprite.setTintFill(0xffd277);
        this.time.delayedCall(180, () => this.heldurSprite?.setTint(0xe6effa));
      }
      this.time.delayedCall(1800, () => {
        this.onHeldurSpoken();
      });
      return;
    }

    this.setNarrator(HELDUR_NARRATOR_PROMPTS[idx]);
    const heldurPromptX = 665;
    const heldurPromptY = 635;

    const target = this.makeHeldurWord({
      scene: this,
      word: HELDUR_QUESTIONS[idx],
      x: heldurPromptX,
      y: heldurPromptY,
      fontSize: 44,
      onClaim: () => playWrenFocus(this.wrenSprite, { faceLeft: true }),
      onComplete: () => {
        this.playWrenTrailAction();
        playClack();
        this.clearActiveTargets();
        this.setNarrator(HELDUR_RESPONSES[idx], "Heldur");
        this.time.delayedCall(1800, () => this.runHeldurExchange(idx + 1));
      },
    });
    this.registerActiveTarget(target);
  }

  private onHeldurSpoken(): void {
    this.clearActiveTargets();
    // Almanac lore pages 1 + 5 — Heldur's history + the wayshrine carvings
    // beneath it. Both fire on the same beat per §5.5.6.
    this.store.update((s) => {
      if (!s.almanacLore.includes("the-hundred-quiet-years")) {
        s.almanacLore.push("the-hundred-quiet-years");
      }
      if (!s.almanacLore.includes("wayshrine-runes")) {
        s.almanacLore.push("wayshrine-runes");
      }
    });
    playChime();
    this.time.delayedCall(800, () => this.fadeOutHeldur());
    this.time.delayedCall(1400, () => this.startColdDecay());
  }

  private fadeInHeldur(): void {
    if (this.heldurSprite) return;
    this.heldurSprite = makeHeldurSprite(this);
    this.heldurSprite.setTint(0xe6effa);
    // Place Heldur on the path to the left of Wren, facing her at the wayshrine.
    this.heldurSprite.setPosition(470, WINTER_WREN_STAGE_Y);
    stageAnchoredSprite(this, this.heldurSprite, {
      shadowWidth: 132,
      shadowHeight: 24,
      shadowAlpha: 0.28,
      entranceOffsetY: 20,
      entranceMs: 760,
      breathDy: -3,
      breathMs: 2400,
    });
  }

  private fadeOutHeldur(): void {
    if (!this.heldurSprite) return;
    this.clearHeldurWordAnchors();
    const sprite = this.heldurSprite;
    this.heldurSprite = null;
    fadeOutStagedSprite(this, sprite, {
      durationMs: 620,
      ease: "Sine.easeIn",
    });
    if (this.cameras.main.zoom !== 1) {
      this.cameras.main.zoomTo(1, getActiveAccessibility().reducedMotion ? 0 : 720, "Sine.easeInOut");
    }
  }

  private ensureCampfireProp(): Phaser.GameObjects.Container {
    if (this.persistentCampfire?.scene) return this.persistentCampfire;
    const cue = this.add.container(620, 896).setDepth(3).setAlpha(0);
    cue.add(addLocalGroundShadow(this, 148, 22, { y: 4, alpha: 0.3 }));

    const fireGlow = this.add
      .image(0, -32, "pt-glow")
      .setDisplaySize(210, 165)
      .setTint(PALETTE_HEX.ember)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0);
    cue.add(fireGlow);

    const campfire = this.add
      .image(0, 10, "winter-prop-campfire")
      .setOrigin(0.5, 0.92)
      .setTint(0x9bb0c8);
    campfire.setScale(165 / campfire.width);
    cue.add(campfire);

    const sparks = this.add.particles(0, -24, "pt-spark", {
      speedX: { min: -24, max: 24 },
      speedY: { min: -75, max: -28 },
      scale: { start: 0.45, end: 0.05 },
      alpha: { start: 0.9, end: 0 },
      lifespan: { min: 450, max: 920 },
      frequency: 110,
      tint: [0xffd07a, PALETTE_HEX.ember],
      blendMode: Phaser.BlendModes.ADD,
      emitting: false,
    });
    cue.add(sparks);

    this.tweens.add({
      targets: cue,
      alpha: 0.96,
      duration: 420,
      ease: "Sine.easeOut",
    });

    this.persistentCampfire = this.trackPlateProp(cue);
    this.persistentFireImg = campfire;
    this.persistentFireGlow = fireGlow;
    this.persistentFireSparks = sparks;
    return cue;
  }

  /** Edge of the Dark Wood — cold-decay candle mechanic begins */
  private startColdDecay(): void {
    this.narration.say("winter_cold_decay");
    this.band.setObjective("Keep the candles lit as the cold presses in.");
    // Show the unlit frost-covered kindling ring right as the cold sets in.
    this.ensureCampfireProp();
    this.startColdDecayTimer();
    // First `kindle` prompt — gives Aiden ~3s to read before timer fires
    this.time.delayedCall(3200, () => this.promptKindle());
  }

  private startColdDecayTimer(): void {
    this.coldDecayTimer = this.time.addEvent({
      delay: COLD_DECAY_INTERVAL_MS,
      callback: () => {
        if (this.combatCandlesActive) return;
        this.snuffCandle(false);
      },
      loop: true,
    });
  }

  private promptKindle(): void {
    if (this.combatCandlesActive) return;
    this.narration.say("winter_kindle_prompt");
    this.band.setObjective("Type kindle before the cold takes a candle.");
    const cue = this.ensureCampfireProp();
    const fireGlow = this.persistentFireGlow!;
    const campfire = this.persistentFireImg!;
    const sparks = this.persistentFireSparks!;

    let cueAnchor: WordBodyAnchorHandle | null = null;
    const releaseCueAnchor = (): void => {
      cueAnchor?.destroy();
      cueAnchor = null;
    };
    const target = this.makeWord({
      scene: this,
      word: "kindle",
      x: cue.x,
      y: cue.y - 160,
      fontSize: 40,
      burstColor: PALETTE_HEX.ember,
      onClaim: () => {
        playWrenFocus(this.wrenSprite, { faceLeft: true });
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          cue.x,
          cue.y - 26,
          { color: PALETTE_HEX.ember, depth: 58 },
        );
        playActorAttention(this, cue, {
          scale: 1.028,
          durationMs: 180,
        });
      },
      onAdvance: () =>
        playBodyTypePulse(this, cue, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          offsetY: -26,
          depth: 58,
          ringRadius: 22,
        }),
      onComplete: () => {
        releaseCueAnchor();
        this.playWrenTrailAction();
        // Ignite the persistent campfire in place — stays burning through Wave 1!
        campfire.setTint(0xf5e5cf);
        sparks.start();
        sparks.explode(18);
        this.tweens.add({
          targets: fireGlow,
          alpha: 0.72,
          scaleX: fireGlow.scaleX * 1.12,
          scaleY: fireGlow.scaleY * 1.12,
          duration: 620,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
        playBodyImpact(this, cue, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          offsetY: -26,
          depth: 58,
          ringRadius: 48,
          count: 14,
        });
        playChime();
        this.restoreCandles();
        this.narration.say("winter_kindle_steady");
        this.time.delayedCall(1800, () => this.transitionToAct2());
      },
    });
    cueAnchor = attachWordBodyAnchor(
      this,
      cue,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.ember,
        alpha: 0.2,
        depth: 43,
        sourceOffsetY: -26,
        targetOffsetY: 24,
      },
    );
    cue.once(Phaser.GameObjects.Events.DESTROY, releaseCueAnchor);
    this.registerActiveTarget(target);
  }

  private restoreCandles(): void {
    this.candles = WAVE_CANDLES;
    this.redrawCandles();
  }

  private transitionToAct2(): void {
    this.clearActiveTargets();
    this.coldDecayTimer?.remove();
    this.coldDecayTimer = null;
    this.combatCandlesActive = true;
    this.candles = WAVE_CANDLES;
    this.redrawCandles();
    // Move Wren behind the burning campfire, facing right toward the treeline.
    this.moveWrenTo(430, WINTER_WREN_STAGE_Y, {
      durationMs: 680,
      quiet: true,
      endPose: "front",
      endFaceLeft: false,
    });
    this.time.delayedCall(700, () => this.startWave(0));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ACT 2 — Through the Pack
  // ═══════════════════════════════════════════════════════════════════════════

  private startWave(idx: number): void {
    this.waveIndex = idx;
    this.waveActive = true;
    this.tookCandleHitThisWave = false;
    this.wolves = [];
    this.boss = null;
    this.bossBodySprite = null;
    // Thunder no longer refills per wave — it carries over as banked Soul, so
    // a fast clean wave can stockpile casts and a sloppy one starts dry.
    this.refreshThunderPips();
    const config = WAVES[idx];
    this.ambientHandle?.setIntensity?.(config.hasBoss ? "boss" : "combat");
    this.setNarrator(config.intro);
    this.band.setObjective(
      idx === 0
        ? "Type the wolf word before it reaches Wren."
        : idx === 1
          ? "Track both wolves and keep the candles lit."
          : "Clear the pack, then name the Pack-Leader.",
    );

    // Wave-start bookend — audio sting + screen shake so each wave feels
    // like an event, not just "more text appears."
    playWaveSting();
    if (this.cameras.main.zoom !== 1) {
      this.cameras.main.zoomTo(1, getActiveAccessibility().reducedMotion ? 0 : 480, "Sine.easeOut");
    }
    playCameraShake(this, 220, 0.005);
    playSceneEventPulse(this, {
      kind: "snow",
      color: 0xb7dcff,
      x: this.scale.width / 2,
      y: 690,
      ringWidth: 980,
      ringHeight: 170,
      count: 14,
    });

    // Speed-axis director: a fast, accurate typist draws faster-closing wolves
    // and longer words on EVERY wave — the floor rises to meet them, all bounded
    // by the director's tier cap. Concurrency escalates only on the pack wave,
    // the one whose narration ("the pack closes") supports a variable count; the
    // solo opener and the named pair state their counts in dialogue, so they
    // keep them (and still escalate on advance-speed + word-length).
    const advanceMs = this.director.advanceMs(config.advanceMs);
    const minLength = this.director.wordLengthBias();
    const lanes = idx === 0 ? WAVE1_LANES : idx === 1 ? WAVE2_LANES : WAVE3_LANES;
    this.waveWrenRestX = lanes[0].wrenX - 90;
    const wolfCount = config.hasBoss
      ? Math.min(this.director.enemyCount(config.wolfCount), lanes.length)
      : config.wolfCount;

    const chosenLanes = lanes.slice(0, wolfCount);
    const words = pickPrefixFreeWords(
      WINTER_WORD_BANK,
      wolfCount,
      this.store.get().keyStats,
      minLength,
    );

    chosenLanes.forEach((lane, i) => {
      const delay = config.simultaneous ? 0 : config.hasBoss ? i * 480 : i * 220;
      const circles = config.hasBoss && i === chosenLanes.length - 1;
      this.spawnWolf(
        lane.startX,
        lane.x,
        lane.y,
        words[i],
        delay,
        advanceMs,
        circles,
        lane,
      );
    });

    if (config.hasBoss) {
      this.spawnBoss(config.bossSpawnDelayMs);
    }

    // §5.5.10 — once per playthrough, a wolf's floating word briefly scratches
    // into the Quiet Lord's text. Fires on Wave 2 (paired alternation) so it
    // lands when the player is already split-tracking words.
    if (!this.quietLordIntruded && idx === 1) {
      this.quietLordIntruded = true;
      this.store.update((s) => {
        const realm = s.realms["winter-mountain"] ?? { cleared: false, choices: {} };
        realm.quietLordIntruded = true;
        s.realms["winter-mountain"] = realm;
      });
      this.time.delayedCall(1400, () => {
        const anchor = this.quietLordIntrusionAnchor();
        playQuietLordIntrusion(this, {
          x: anchor.x,
          y: anchor.y,
          text: "i have been listening from the cold.",
        });
      });
    }
  }

  private quietLordIntrusionAnchor(): { x: number; y: number } {
    let threat: MovingWordEnemy | null = null;
    for (const wolf of this.wolves) {
      if (wolf.isDefeated() || !wolf.container.scene) continue;
      if (!threat || wolf.advanceProgress() > threat.advanceProgress()) {
        threat = wolf;
      }
    }

    if (!threat) return { x: this.scale.width / 2, y: 340 };
    return {
      x: Phaser.Math.Clamp(threat.container.x, 260, this.scale.width - 260),
      y: Phaser.Math.Clamp(threat.container.y - 150, 280, this.scale.height - 360),
    };
  }

  /** UI-cohesion: every Winter word target gets the legibility outline by default
   *  (TTT-style). Fork choices pass frame: "banner". */
  private makeWord(opts: TextWordTargetOptions): TextWordTarget {
    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    return new TextWordTarget({
      depth: 60,
      outline: true,
      ...opts,
      onClaim: (mods) => {
        if (opts.frame === "banner") playWrenFocus(this.wrenSprite);
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        this.playWrenTypingPulse();
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        if (opts.frame === "banner") playWrenAction(this.wrenSprite);
        onComplete();
      },
    });
  }

  private registerActiveTarget(...targets: TextWordTarget[]): void {
    const entryMs = 180;
    targets.forEach((target, index) => {
      this.typingInput.register(target);
      this.activeTargets.push(target);
      target.playEntryWake({
        durationMs: entryMs,
        offsetY: 0,
      });
      target.playIdleFloat({
        delayMs: entryMs + 120 + index * 70,
        dy: -2,
        durationMs: 1800 + index * 90,
      });
    });
  }

  private makeHeldurWord(opts: TextWordTargetOptions): TextWordTarget {
    const body = this.heldurSprite;
    if (!body?.scene) return this.makeWord(opts);

    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    let anchor: WordBodyAnchorHandle | null = null;
    const releaseAnchor = (): void => {
      if (!anchor) return;
      anchor.destroy();
      const idx = this.heldurWordAnchors.indexOf(anchor);
      if (idx >= 0) this.heldurWordAnchors.splice(idx, 1);
      anchor = null;
    };

    const target = this.makeWord({
      ...opts,
      burstColor: opts.burstColor ?? PALETTE_HEX.frost,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          body.x,
          body.y - 170,
          { color: PALETTE_HEX.frost, depth: 58 },
        );
        playActorAttention(this, body, {
          tint: PALETTE_HEX.frost,
          scale: 1.018,
          durationMs: 180,
        });
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, body, {
          kind: "snow",
          color: PALETTE_HEX.frost,
          offsetY: -170,
          depth: 58,
          ringRadius: 30,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playBodyImpact(this, body, {
          kind: "snow",
          color: PALETTE_HEX.frost,
          offsetY: -170,
          depth: 58,
          ringRadius: 54,
          count: 11,
        });
        onComplete();
      },
    });

    anchor = attachWordBodyAnchor(
      this,
      body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.frost,
        alpha: 0.18,
        depth: 44,
        sourceOffsetY: -170,
        targetOffsetY: 24,
      },
    );
    this.heldurWordAnchors.push(anchor);
    body.once(Phaser.GameObjects.Events.DESTROY, releaseAnchor);
    return target;
  }

  private makeFoxWord(opts: TextWordTargetOptions): TextWordTarget {
    const body = this.foxCompanion;
    if (!body?.scene) return this.makeWord(opts);

    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    let anchor: WordBodyAnchorHandle | null = null;
    const releaseAnchor = (): void => {
      if (!anchor) return;
      anchor.destroy();
      const idx = this.foxWordAnchors.indexOf(anchor);
      if (idx >= 0) this.foxWordAnchors.splice(idx, 1);
      anchor = null;
    };

    const target = this.makeWord({
      ...opts,
      burstColor: opts.burstColor ?? PALETTE_HEX.frost,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          body.x,
          body.y - 60,
          { color: PALETTE_HEX.frost, depth: 58 },
        );
        this.pulseFoxCompanion();
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, body, {
          kind: "snow",
          color: PALETTE_HEX.frost,
          offsetY: -60,
          depth: 58,
          ringRadius: 24,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playBodyImpact(this, body, {
          kind: "snow",
          color: PALETTE_HEX.frost,
          offsetY: -60,
          depth: 58,
          ringRadius: 42,
          count: 9,
        });
        onComplete();
      },
    });

    anchor = attachWordBodyAnchor(
      this,
      body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.frost,
        alpha: 0.18,
        depth: 44,
        sourceOffsetY: -60,
        targetOffsetY: 24,
      },
    );
    this.foxWordAnchors.push(anchor);
    body.once(Phaser.GameObjects.Events.DESTROY, releaseAnchor);
    return target;
  }

  private makeWinterForkWord(
    body: Phaser.GameObjects.Container | Phaser.GameObjects.Image | null | undefined,
    opts: TextWordTargetOptions,
    vfx: { kind: "snow" | "mote"; color: number; sourceOffsetY: number },
  ): TextWordTarget {
    if (!body?.scene) return this.makeWord(opts);

    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    let anchor: WordBodyAnchorHandle | null = null;
    const releaseAnchor = (): void => {
      if (!anchor) return;
      anchor.destroy();
      const idx = this.forkChoiceWordAnchors.indexOf(anchor);
      if (idx >= 0) this.forkChoiceWordAnchors.splice(idx, 1);
      anchor = null;
    };

    const target = this.makeWord({
      ...opts,
      burstColor: opts.burstColor ?? vfx.color,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          body.x,
          body.y + vfx.sourceOffsetY,
          { color: vfx.color, depth: 58 },
        );
        playBodyTypePulse(this, body, {
          kind: vfx.kind,
          color: vfx.color,
          offsetY: vfx.sourceOffsetY,
          depth: 58,
          ringRadius: 24,
        });
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, body, {
          kind: vfx.kind,
          color: vfx.color,
          offsetY: vfx.sourceOffsetY,
          depth: 58,
          ringRadius: 22,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playBodyImpact(this, body, {
          kind: vfx.kind,
          color: vfx.color,
          offsetY: vfx.sourceOffsetY,
          depth: 58,
          ringRadius: 44,
          count: 9,
        });
        onComplete();
      },
    });

    anchor = attachWordBodyAnchor(
      this,
      body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: vfx.color,
        alpha: 0.18,
        depth: 44,
        sourceOffsetY: vfx.sourceOffsetY,
        targetOffsetY: 24,
      },
    );
    this.forkChoiceWordAnchors.push(anchor);
    body.once(Phaser.GameObjects.Events.DESTROY, releaseAnchor);
    return target;
  }

  private clearHeldurWordAnchors(): void {
    for (const anchor of this.heldurWordAnchors) anchor.destroy();
    this.heldurWordAnchors = [];
  }

  private clearForkChoiceWordAnchors(): void {
    for (const anchor of this.forkChoiceWordAnchors) anchor.destroy();
    this.forkChoiceWordAnchors = [];
  }

  private clearFoxWordAnchors(): void {
    for (const anchor of this.foxWordAnchors) anchor.destroy();
    this.foxWordAnchors = [];
  }

  private playWrenTypingPulse(): void {
    playBodyTypePulse(this, this.wrenContainer, {
      kind: "snow",
      color: PALETTE_HEX.frost,
      offsetY: -108,
      depth: 58,
      ringRadius: 22,
    });
  }

  private spawnWolf(
    startX: number,
    targetX: number,
    targetY: number,
    word: string,
    delay: number,
    advanceMs: number,
    circles = false,
    lane?: WolfLane,
  ): void {
    const facingLeft = true;
    const container = this.add.container(startX, targetY);
    container.setDepth(lane?.depth ?? 6);
    if (lane && lane.scale !== 1) container.setScale(lane.scale);
    this.drawWolfInto(container, facingLeft);
    addContainerWake(this, container, {
      kind: "snow",
      intervalMs: circles ? 170 : 240,
      spreadX: 54,
      spreadY: 6,
      offsetY: 4,
      alpha: 0.34,
      size: 5,
      depth: -1,
      driftX: 30,
      driftY: -10,
      durationMs: 820,
    });
    container.setAlpha(0);

    const wolf = new MovingWordEnemy({
      scene: this,
      typingInput: this.typingInput,
      container,
      word,
      restX: targetX,
      restY: targetY,
      wrenX: lane?.wrenX ?? 510,
      advanceMs,
      entranceMs: 700,
      entranceDelayMs: delay,
      knockbackMs: 700,
      knockbackPauseMs: WOLF_KNOCKBACK_PAUSE_MS,
      dangerRampStart: DANGER_RAMP_START,
      anchorOffsetY: -222,
      idleBobDy: 6,
      idleBobMs: 900,
      defeatRiseY: -60,
      defeatMs: 500,
      fontSize: 34,
      // Frost burst on completion — wolves go "down in snow," not "down in brass."
      burstColor: PALETTE_HEX.frost,
      defeatImpactKind: "snow",
      defeatImpactColor: PALETTE_HEX.frost,
      arrivalImpactKind: "snow",
      arrivalImpactColor: PALETTE_HEX.frost,
      claimLineFrom: () => ({
        x: this.wrenContainer.x,
        y: this.wrenContainer.y - 116,
      }),
      claimLineColor: PALETTE_HEX.frost,
      outline: true,
      // The circler (flanking) wolf weaves vertically as it closes.
      verticalOffset: circles ? circlerY : undefined,
      isWaveActive: () => this.waveActive,
      onTargetAttached: (t) => this.activeTargets.push(t),
      onTargetDetached: (t) => {
        const idx = this.activeTargets.indexOf(t);
        if (idx >= 0) this.activeTargets.splice(idx, 1);
      },
      onClaim: () => this.leanWrenToward(container.x),
      onRelease: () => this.returnWrenToRest(),
      onDefeated: (self) => {
        playChime();
        this.afterWolfDefeated(self);
      },
      onReachWren: (self) => this.onWolfHit(self),
      // Shift = thunderclap (knock the pack back), Alt = frost-shatter (kill the
      // nearest too). Any claim first returns Wren to rest.
      onComplete: (mods, self) => {
        this.returnWrenToRest();
        if (mods.alt) this.frostShatter(self);
        else if (mods.spell) this.castThunderclap(self);
      },
    });

    this.wolves.push(wolf);
  }

  private spawnBoss(delayMs: number = 600): void {
    const startX = 2220;
    const container = this.add.container(startX, BOSS_SPAWN_Y).setDepth(5);
    this.bossBodySprite = this.drawBossInto(container, true);
    addContainerWake(this, container, {
      kind: "snow",
      intervalMs: 180,
      spreadX: 78,
      spreadY: 8,
      offsetY: 8,
      alpha: 0.4,
      size: 7,
      depth: -1,
      driftX: 34,
      driftY: -12,
      durationMs: 900,
    });
    container.setAlpha(0);

    const boss = new MovingWordEnemy({
      scene: this,
      typingInput: this.typingInput,
      container,
      word: BOSS_PHRASE,
      restX: BOSS_SPAWN_X,
      restY: BOSS_SPAWN_Y,
      wrenX: 510,
      // The alpha closes faster for a fast typist — its titled phrase is long, so
      // a shorter advance is fair pressure, not a spike.
      advanceMs: this.director.advanceMs(BOSS_ADVANCE_MS),
      entranceMs: 1100,
      entranceDelayMs: delayMs,
      knockbackMs: 700,
      knockbackPauseMs: WOLF_KNOCKBACK_PAUSE_MS,
      dangerRampStart: DANGER_RAMP_START,
      anchorOffsetY: -286,
      idleBobDy: 6,
      idleBobMs: 900,
      defeatRiseY: -60,
      defeatMs: 500,
      fontSize: 32,
      burstColor: PALETTE_HEX.frost,
      defeatImpactKind: "snow",
      defeatImpactColor: PALETTE_HEX.frost,
      arrivalImpactKind: "snow",
      arrivalImpactColor: PALETTE_HEX.frost,
      claimLineFrom: () => ({
        x: this.wrenContainer.x,
        y: this.wrenContainer.y - 116,
      }),
      claimLineColor: PALETTE_HEX.frost,
      outline: true,
      // Warded: the boss advances mute until the pack falls; releaseBossWard()
      // attaches its true name then.
      manualAttach: true,
      holdUntilAttached: true,
      // The Old One's true name is SPOKEN with its capitals — caseSensitive, so the
      // caps demand Shift (required typing, free). No spell routes — you name it,
      // you can't thunderclap or shatter it away.
      caseSensitive: true,
      isWaveActive: () => this.waveActive,
      onTargetAttached: (t) => this.activeTargets.push(t),
      onTargetDetached: (t) => {
        const idx = this.activeTargets.indexOf(t);
        if (idx >= 0) this.activeTargets.splice(idx, 1);
      },
      onClaim: () => this.leanWrenToward(container.x),
      onRelease: () => this.returnWrenToRest(),
      onDefeated: (self) => {
        playChime();
        this.afterWolfDefeated(self);
      },
      onReachWren: (self) => this.onWolfHit(self),
      onComplete: () => this.returnWrenToRest(),
    });

    this.boss = boss;
    this.wolves.push(boss);
  }

  private releaseBossWard(): void {
    const boss = this.boss;
    if (!boss || boss.isDefeated() || boss.target) return;
    // Snow-drift sensory beat: 2s of falling snow obscures words briefly
    this.triggerSnowDrift(() => {
      this.narration.say("winter_boss_rise");
      if (this.bossBodySprite) {
        this.bossBodySprite.setTintFill(0xffd277);
        this.time.delayedCall(140, () => this.bossBodySprite?.setTint(0xe6effa));
      }
      this.band.setObjective("Type the Pack-Leader's true name.");
      playBodyImpact(this, boss.container, {
        kind: "snow",
        color: PALETTE_HEX.frost,
        offsetY: -132,
        depth: 58,
        ringRadius: 66,
        count: 14,
        durationMs: 520,
      });
      playCameraShake(this, 180, 0.003);
      playHitStop(this, 45);
      boss.attachWord();
    });
  }

  private triggerSnowDrift(onDone: () => void): void {
    // Overlay a translucent white rect that fades in and out over 2s
    const overlay = this.add.graphics();
    overlay.fillStyle(0xe8f0f8, 1);
    overlay.fillRect(0, 0, this.scale.width, this.scale.height);
    overlay.setAlpha(0).setDepth(10);
    this.tweens.add({
      targets: overlay,
      alpha: 0.7,
      duration: 400,
      ease: "Sine.easeOut",
      onComplete: () => {
        this.time.delayedCall(1200, () => {
          this.tweens.add({
            targets: overlay,
            alpha: 0,
            duration: 600,
            ease: "Sine.easeIn",
            onComplete: () => {
              overlay.destroy();
              onDone();
            },
          });
        });
      },
    });
  }

  /** While the player is typing this wolf's name, Wren leans forward toward the
   *  pack without leaving her defensive side-facing stance. */
  private leanWrenToward(targetX: number): void {
    const restX = this.waveWrenRestX;
    const direction = targetX < restX ? -1 : 1;
    const lean = 58 * direction;
    this.tweens.killTweensOf(this.wrenContainer);
    this.tweens.add({
      targets: this.wrenContainer,
      x: restX + lean,
      y: WINTER_WREN_STAGE_Y,
      duration: 240,
      ease: "Sine.easeOut",
    });
  }

  private returnWrenToRest(): void {
    const restX = this.waveWrenRestX;
    if (this.wrenContainer.x === restX && this.wrenContainer.y === WINTER_WREN_STAGE_Y) {
      return;
    }
    this.tweens.killTweensOf(this.wrenContainer);
    this.tweens.add({
      targets: this.wrenContainer,
      x: restX,
      y: WINTER_WREN_STAGE_Y,
      duration: 280,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (this.wrenContainer?.scene) {
          this.wrenContainer.y = WINTER_WREN_STAGE_Y;
          addIdleBreath(this, this.wrenContainer, { dy: -4, durationMs: 2100 });
        }
      },
    });
  }

  /** The hit feel when a wolf reaches Wren — shared by pack and boss. Snuffing a
   *  candle may end the wave (a wipe at zero), which the enemy's reachWren detects
   *  and halts on, so there's nothing to knock back. */
  private onWolfHit(source: MovingWordEnemy): void {
    playBodyContactCue(this, source.container, this.wrenContainer, {
      kind: "snow",
      color: PALETTE_HEX.frost,
      sourceOffsetY: -82,
      targetOffsetY: -110,
      sourceRadius: 34,
      targetRadius: 38,
    });
    playCameraShake(this, 220, 0.005);
    playDamageThud();
    flashDamageVignette(this);
    this.snuffCandle(true);
  }

  /** Wave bookkeeping after a wolf is felled (player completion OR a frost-shatter
   *  chain). The enemy handled the body teardown + chime; here we relight a candle
   *  on a clean clear, fire the wave/boss transition, or release the boss ward once
   *  the pack is down. NOT called for a candle-loss wipe (that uses dismiss()). */
  private afterWolfDefeated(self: MovingWordEnemy): void {
    if (this.wolves.every((w) => w.isDefeated())) {
      this.waveActive = false;
      // Clean-wave economy: clear a wave without losing a candle and you relight
      // one (capped). Candles are a persistent pool now — skill refills it.
      if (!this.tookCandleHitThisWave && this.candles < WAVE_CANDLES) {
        this.candles = candleAfterCleanWave(this.candles, WAVE_CANDLES);
        this.redrawCandles();
        this.flashCandleRelight();
      }
      if (self === this.boss || (this.boss && this.wolves.includes(this.boss))) {
        this.narration.say("winter_boss_defeated");
        this.time.delayedCall(2200, () => this.onBossDefeated());
      } else {
        this.time.delayedCall(900, () => this.onWaveCleared());
      }
      return;
    }

    // Release boss ward when all regular wolves are down.
    const boss = this.boss;
    if (boss && !boss.isDefeated() && !boss.target) {
      const regularsAllDown = this.wolves
        .filter((w) => w !== this.boss)
        .every((w) => w.isDefeated());
      if (regularsAllDown) this.releaseBossWard();
    }
  }

  private onWaveCleared(): void {
    const nextIdx = this.waveIndex + 1;

    // Between wave 1 and wave 2: travel right into Plate 3 (Moonlit Clearing) -> Wounded Fox
    if (this.waveIndex === 0) {
      this.transitionPlate(PLATE_CLEARING, 560, () => this.startWoundedFox(nextIdx));
      return;
    }

    // Between wave 2 and wave 3: CYOA Fork 1 on Plate 3 (Moonlit Clearing)
    if (this.waveIndex === 1) {
      this.moveWrenTo(960, WINTER_WREN_STAGE_Y, {
        durationMs: 680,
        quiet: true,
        endPose: "front",
        endFaceLeft: false,
      });
      this.time.delayedCall(700, () => this.startFork1(nextIdx));
      return;
    }

    // Should not reach here in normal flow — boss defeat handles Act 3
    if (nextIdx < WAVES.length) {
      this.time.delayedCall(1800, () => this.startWave(nextIdx));
    }
  }

  // ─── Wounded Fox (between Wave 1 and Wave 2) ─────────────────────────────

  private startWoundedFox(nextWave: number): void {
    this.narration.say("winter_fox_intro");
    this.band.setObjective("Choose how Wren answers the wounded fox.");
    this.showFoxCompanion({
      x: 1240,
      y: 886,
      startX: 1380,
      height: 118,
      shadowWidth: 96,
    });

    const beginWave2AfterFox = (): void => {
      this.moveWrenTo(420, WINTER_WREN_STAGE_Y, {
        durationMs: 620,
        quiet: true,
        endPose: "front",
        endFaceLeft: false,
      });
      this.time.delayedCall(660, () => this.startWave(nextWave));
    };

    const kindTarget = this.makeFoxWord({
      scene: this,
      word: "i mean no harm",
      x: 880,
      y: 620,
      frame: "banner",
      fontSize: 30,
      onComplete: () => {
        this.clearActiveTargets();
        this.foxSpared = true;
        this.store.update((s) => {
          if (!s.almanacLore.includes("the-wounded-foxs-name")) {
            s.almanacLore.push("the-wounded-foxs-name");
          }
        });
        this.narration.say("winter_fox_spared_ear");
        this.band.setObjective("The fox watches from the trees; ready for the next wave.");
        this.time.delayedCall(1200, () => this.dismissFoxCompanion(1520, 886));
        this.time.delayedCall(1800, beginWave2AfterFox);
      },
    });

    const hurtTarget = this.makeFoxWord({
      scene: this,
      word: "i don't have time",
      x: 1380,
      y: 620,
      frame: "banner",
      fontSize: 30,
      onComplete: () => {
        this.clearActiveTargets();
        this.foxSpared = false;
        this.narration.say("winter_fox_dismissed");
        this.band.setObjective("The trail quiets; ready for the next wave.");
        this.dismissFoxCompanion(1520, 886);
        this.time.delayedCall(1400, beginWave2AfterFox);
      },
    });

    this.registerActiveTarget(kindTarget, hurtTarget);
  }

  // ─── CYOA Fork 1 (after Wave 2, before Wave 3) ───────────────────────────

  private startFork1(nextWave: number): void {
    this.narration.say("winter_fork1_intro");
    this.band.setObjective("Choose: save the huntress or follow the fireflies.");
    this.fadeInHuntress();
    const fireflies = this.showFireflyCue();

    const huntressPos = { x: 450, y: 560 };
    const fireflyPos = { x: 1460, y: 560 };
    const hintTags: Phaser.GameObjects.Text[] = [];
    const clearHints = (): void => {
      for (const h of hintTags) if (h.scene) h.destroy();
      hintTags.length = 0;
    };
    const makeHint = (x: number, y: number, label: string, color: string): void => {
      const t = this.add
        .text(x, y + 36, label, {
          fontFamily: SERIF,
          fontSize: "17px",
          fontStyle: "italic",
          color,
        })
        .setOrigin(0.5)
        .setDepth(62);
      t.setStroke("#0b0a0f", 3);
      hintTags.push(t);
    };
    makeHint(huntressPos.x, huntressPos.y, "Kindness · Ally", "#c7e6a8");
    makeHint(fireflyPos.x, fireflyPos.y, "Force · Tool", "#f0c878");
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, clearHints);

    const huntress = this.makeWinterForkWord(this.huntressSprite, {
      scene: this,
      word: "save the huntress",
      ...huntressPos,
      frame: "banner",
      fontSize: 32,
      onComplete: () => {
        clearHints();
        this.fork1Choice = "huntress";
        this.startHuntressBranch(nextWave);
      },
    }, { kind: "snow", color: PALETTE_HEX.frost, sourceOffsetY: -150 });
    const firefly = this.makeWinterForkWord(fireflies, {
      scene: this,
      word: "follow the fireflies",
      ...fireflyPos,
      frame: "banner",
      fontSize: 32,
      onComplete: () => {
        clearHints();
        this.fork1Choice = "firefly";
        this.startFireflyBranch(nextWave);
      },
    }, { kind: "mote", color: PALETTE_HEX.brass, sourceOffsetY: -34 });
    this.registerActiveTarget(huntress, firefly);
  }

  private startHuntressBranch(nextWave: number): void {
    this.clearActiveTargets();
    this.dismissFireflyCue();
    this.narration.say("winter_huntress_intro");
    this.band.setObjective("Type the passage words to free Sigrid.");
    this.fadeInHuntress();
    this.store.update((s) => {
      if (!s.almanacLore.includes("the-huntress-song")) {
        s.almanacLore.push("the-huntress-song");
      }
    });
    this.time.delayedCall(1100, () => {
      this.runPassageChain(
        HUNTRESS_PASSAGES,
        [
          "She speaks a few words in the wolf-tongue. The howls behind you fade.",
          "She presses a spiral horn into your hand and gestures uphill.",
        ],
        () => {
          this.fadeOutHuntress();
          this.transitionPlate(PLATE_RIDGE, 380, () => this.startWave(nextWave));
        },
        "huntress",
      );
    });
  }

  private fadeInHuntress(): void {
    if (this.huntressSprite) return;
    this.huntressSprite = makeHuntressSprite(this);
    this.huntressSprite.setTint(0xe6effa);
    // Half-buried in the drift to Wren's left.
    this.huntressSprite.setPosition(420, 886);
    stageAnchoredSprite(this, this.huntressSprite, {
      shadowWidth: 118,
      shadowHeight: 20,
      shadowAlpha: 0.22,
      entranceOffsetY: 16,
      entranceMs: 720,
      breathDy: -2,
      breathMs: 2300,
    });
  }

  private fadeOutHuntress(): void {
    if (!this.huntressSprite) return;
    const sprite = this.huntressSprite;
    this.huntressSprite = null;
    fadeOutStagedSprite(this, sprite, {
      durationMs: 620,
      ease: "Sine.easeIn",
    });
  }

  private startFireflyBranch(nextWave: number): void {
    this.clearActiveTargets();
    this.fadeOutHuntress();
    this.narration.say("winter_firefly_intro");
    this.band.setObjective("Type the passage words to follow the fireflies.");
    this.store.update((s) => {
      if (!s.almanacLore.includes("the-firefly-trail")) {
        s.almanacLore.push("the-firefly-trail");
      }
    });
    this.time.delayedCall(1100, () => {
      this.runPassageChain(
        FIREFLY_PASSAGES,
        [
          "The lights bob between the pines, patient, waiting for you.",
          "They settle inside a paper lantern hidden in a hollow tree.",
        ],
        () => {
          this.dismissFireflyCue();
          this.transitionPlate(PLATE_RIDGE, 380, () => this.startWave(nextWave));
        },
        "firefly",
      );
    });
  }

  private showFireflyCue(): Phaser.GameObjects.Container {
    if (this.fireflyCue?.scene) return this.fireflyCue;

    const c = this.add.container(1500, 902).setDepth(43).setAlpha(0);
    c.add(addLocalGroundShadow(this, 160, 22, { y: 8, alpha: 0.26 }));

    const halo = this.add
      .image(4, -56, "pt-glow")
      .setDisplaySize(220, 220)
      .setTint(0xf5c868)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.46);
    c.add(halo);

    const nook = this.add
      .image(0, 12, "winter-prop-firefly-nook")
      .setOrigin(0.5, 0.9)
      .setTint(0xebf2fa);
    nook.setScale(185 / nook.width);
    c.add(nook);

    addContainerWake(this, c, {
      kind: "mote",
      intervalMs: 170,
      offsetY: -52,
      spreadX: 48,
      spreadY: 30,
      color: PALETTE_HEX.brass,
      depth: 44,
      alpha: 0.42,
    });
    this.tweens.add({
      targets: c,
      alpha: 0.98,
      y: 888,
      duration: 620,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (c.scene) addIdleBreath(this, c, { dy: -3, durationMs: 2200 });
      },
    });
    this.tweens.add({
      targets: halo,
      alpha: 0.62,
      scaleX: halo.scaleX * 1.12,
      scaleY: halo.scaleY * 1.12,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });

    this.fireflyCue = c;
    return c;
  }

  private dismissFireflyCue(): void {
    const cue = this.fireflyCue;
    this.clearForkChoiceWordAnchors();
    if (!cue?.scene) {
      this.fireflyCue = null;
      return;
    }
    this.fireflyCue = null;
    this.tweens.killTweensOf(cue);
    this.tweens.add({
      targets: cue,
      alpha: 0,
      y: cue.y - 26,
      duration: 420,
      ease: "Sine.easeIn",
      onComplete: () => cue.destroy(),
    });
  }

  // ─── Stakes: wolf reaches Wren ───────────────────────────────────────────

  /**
   * @param combat - true means a wolf knocked it out (wave-reset on 0);
   *                 false means cold-decay in Act 1 (no wave reset).
   */
  private snuffCandle(combat: boolean): void {
    this.candles = candleAfterHit(this.candles);
    if (combat) this.tookCandleHitThisWave = true;
    this.redrawCandles();
    this.flashHurt();
    if (combat && this.candles === 0) {
      this.resetWave();
    }
  }

  private resetWave(): void {
    if (!this.waveActive) return;
    this.waveActive = false;
    this.narration.say("winter_wave_reset");

    for (const w of this.wolves) w.dismiss();

    playCameraFlash(this, 300, 20, 18, 30);
    this.time.delayedCall(1600, () => {
      this.wolves = [];
      this.boss = null;
      this.bossBodySprite = null;
      this.activeTargets = [];
      // Non-refilling economy: a wipe relights only to the floor (1), not a
      // full tank — you retry the wave on the brink. Clean play earns the rest
      // back. (Was a free reset to 3, which made the candle stake theater.)
      this.candles = CANDLE_RESET_FLOOR;
      this.redrawCandles();
      this.startWave(this.waveIndex);
    });
  }

  /** Brief warm pulse on the candle row when a clean wave relights one. */
  private flashCandleRelight(): void {
    playChime();
    this.tweens.add({
      targets: this.candleGroup,
      scale: { from: 1, to: 1.15 },
      yoyo: true,
      duration: 180,
      ease: "Sine.easeOut",
    });
  }

  // ─── Thunderclap (Shift spell) ────────────────────────────────────────────

  private castThunderclap(source: MovingWordEnemy): void {
    const others = this.wolves.filter((w) => !w.isDefeated() && w !== source);
    if (others.length === 0) {
      this.band.showNotice("No other wolves to drive back — Soul spared.", {
        label: "spell",
        durationMs: 1300,
      });
      return;
    }
    this.typingInput.getStats().spendSoul(SPELL_COST);
    this.refreshThunderPips();
    this.band.showNotice("Thunder rolls from Wren.", {
      label: "spell",
      durationMs: 1300,
    });
    playCameraFlash(this, 220, 240, 230, 200);
    playThunderclap();
    playHitStop(this, 40);
    playCameraPunch(this, 1.018, 160);
    this.playWrenTrailAction();

    for (const w of others) {
      playForkedLightning(this, w.container.x, w.container.y - 88, PALETTE_HEX.frost);
      this.playWinterSpellLine(
        this.wrenContainer.x,
        this.wrenContainer.y - 116,
        w.container.x,
        w.container.y - 88,
        PALETTE_HEX.brass,
      );
      this.playWinterSpellImpact(w, PALETTE_HEX.brass, "mote");
      w.knockBack(450, 2500);
    }
  }

  /** Alt spell — frost-shatter. The wolf whose name was typed with Alt held is
   *  already defeated by the enemy; the ice cracks to the nearest live pack wolf,
   *  taking it too (a 2-for-1, distinct from the thunderclap's knock-back). Costs
   *  Soul; the warded boss is never a target (no live target until the pack falls). */
  private frostShatter(source: MovingWordEnemy): void {
    const others = this.wolves.filter(
      (w) => !w.isDefeated() && w !== source && w.target,
    );
    if (others.length === 0) {
      this.band.showNotice("No nearby target for frost-shatter — Soul spared.", {
        label: "spell",
        durationMs: 1300,
      });
      return;
    }
    this.typingInput.getStats().spendSoul(SPELL_COST);
    this.refreshThunderPips();
    this.band.showNotice("Frost shatters through the pack.", {
      label: "spell",
      durationMs: 1300,
    });
    playCameraFlash(this, 220, 150, 200, 240);
    playFrostShatter();
    playHitStop(this, 45);

    let nearest = others[0]!;
    let best = Infinity;
    for (const w of others) {
      const d = Math.abs(w.container.x - source.container.x);
      if (d < best) {
        best = d;
        nearest = w;
      }
    }
    playFrostShatterVfx(this, nearest.container.x, nearest.container.y - 88, PALETTE_HEX.frost);
    this.playWinterSpellLine(
      source.container.x,
      source.container.y - 98,
      nearest.container.x,
      nearest.container.y - 88,
      PALETTE_HEX.frost,
    );
    this.playWinterSpellImpact(nearest, PALETTE_HEX.frost, "snow");
    nearest.defeat();
  }

  private playWinterSpellLine(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color: number,
  ): void {
    playClaimLine(this, fromX, fromY, toX, toY, {
      color,
      depth: 62,
      durationMs: 420,
    });
  }

  private playWinterSpellImpact(
    target: MovingWordEnemy,
    color: number,
    kind: "mote" | "snow",
  ): void {
    playBodyImpact(this, target.container, {
      kind,
      color,
      offsetY: -88,
      depth: 63,
      ringRadius: 36,
      count: 7,
      durationMs: 360,
    });
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // ACT 3 — The Boss Aftermath
  // ═══════════════════════════════════════════════════════════════════════════

  private onBossDefeated(): void {
    // Quiet Lord fragment ~~A~~ — first letter of the accumulating word.
    // Once per playthrough — skip if already revealed on a previous run.
    const alreadyRevealed =
      this.store.get().realms["winter-mountain"]?.quietLordFragmentRevealed ?? false;
    if (!alreadyRevealed) {
      this.store.update((s) => {
        const realm = s.realms["winter-mountain"] ?? { cleared: false, choices: {} };
        realm.quietLordFragmentRevealed = true;
        s.realms["winter-mountain"] = realm;
      });
      const boss = this.boss;
      flashQuietLordFragment(this, {
        text: "A",
        x: boss
          ? Phaser.Math.Clamp(boss.container.x || boss.restX, 320, this.scale.width - 320)
          : this.scale.width / 2,
        y: boss
          ? Phaser.Math.Clamp((boss.container.y || boss.restY) - 126, 260, this.scale.height - 360)
          : this.scale.height / 2 - 40,
      });
    }
    // Almanac lore page 4 — the pack leader's true name. Stamped at the
    // moment of defeat, alongside the fragment flash.
    this.store.update((s) => {
      if (!s.almanacLore.includes("the-pack-leader-true-name")) {
        s.almanacLore.push("the-pack-leader-true-name");
      }
    });
    this.time.delayedCall(1200, () => {
      this.moveWrenTo(960, WINTER_WREN_STAGE_Y, {
        durationMs: 680,
        quiet: true,
        endPose: "front",
        endFaceLeft: false,
      });
    });
    this.time.delayedCall(1900, () => this.startFork2());
  }

  /** Renders a brief strikethrough-text flash in the centre of the screen */
  /** Fork 2 — Aftermath: bury under cairn stones OR take the pelt */
  private startFork2(): void {
    this.narration.say("winter_fork2_intro");
    this.band.setObjective("Choose how Wren answers the Pack-Leader.");
    const cairn = this.showCairnCue();
    const pelt = this.showPeltCue();

    const buryTarget = this.makeWinterForkWord(cairn, {
      scene: this,
      word: "bury the pack leader",
      x: 520,
      y: 585,
      frame: "banner",
      fontSize: 30,
      onComplete: () => {
        this.fork2Choice = "bury";
        this.clearActiveTargets();
        this.band.setObjective("Type the cairn passage to lay the Pack-Leader down.");
        this.runPassageChain(
          BURY_PASSAGES,
          [
            "Stone by stone, you build the cairn. The mountain is quiet.",
            "The pack will not follow here again.",
          ],
          () => {
            this.clearWinterForkCues();
            this.startFoxGate();
          },
          "cairn",
        );
      },
    }, { kind: "snow", color: PALETTE_HEX.frost, sourceOffsetY: -42 });

    const peltTarget = this.makeWinterForkWord(pelt, {
      scene: this,
      word: "take the pelt",
      x: 1420,
      y: 585,
      frame: "banner",
      fontSize: 30,
      onComplete: () => {
        this.fork2Choice = "pelt";
        this.clearActiveTargets();
        this.band.setObjective("Type the pelt passage to carry the winter home.");
        this.runPassageChain(
          PELT_PASSAGES,
          [
            "The old one's pelt is heavy with winter. You roll it carefully.",
            "It smells of frost and old forests. It will mean something at the battle.",
          ],
          () => {
            this.clearWinterForkCues();
            this.startFoxGate();
          },
          "pelt",
        );
      },
    }, { kind: "snow", color: PALETTE_HEX.frost, sourceOffsetY: -38 });

    this.registerActiveTarget(buryTarget, peltTarget);
  }

  private showCairnCue(): Phaser.GameObjects.Container {
    if (this.cairnCue?.scene) return this.cairnCue;

    const c = this.add.container(520, 900).setDepth(43).setAlpha(0);
    c.add(addLocalGroundShadow(this, 160, 22, { y: 4, alpha: 0.28 }));
    const cairn = this.add
      .image(0, 8, "winter-prop-cairn")
      .setOrigin(0.5, 0.92)
      .setTint(0xe8f1fc);
    cairn.setScale(175 / cairn.width);
    c.add(cairn);
    this.tweens.add({
      targets: c,
      alpha: 1,
      y: 886,
      duration: 560,
      ease: "Sine.easeOut",
    });
    this.cairnCue = c;
    return c;
  }

  private showPeltCue(): Phaser.GameObjects.Container {
    if (this.peltCue?.scene) return this.peltCue;

    const c = this.add.container(1420, 900).setDepth(43).setAlpha(0);
    c.add(addLocalGroundShadow(this, 190, 24, { y: 8, alpha: 0.28 }));
    const pelt = this.add
      .image(0, 12, "winter-prop-pelt")
      .setOrigin(0.5, 0.85)
      .setTint(0xe8f1fc);
    pelt.setScale(210 / pelt.width);
    c.add(pelt);
    this.tweens.add({
      targets: c,
      alpha: 1,
      y: 886,
      duration: 560,
      ease: "Sine.easeOut",
    });
    this.peltCue = c;
    return c;
  }

  private clearWinterForkCues(): void {
    this.clearForkChoiceWordAnchors();
    const cues = [this.fireflyCue, this.cairnCue, this.peltCue];
    this.fireflyCue = null;
    this.cairnCue = null;
    this.peltCue = null;
    for (const cue of cues) {
      if (!cue?.scene) continue;
      this.tweens.killTweensOf(cue);
      cue.destroy();
    }
  }

  /** Snow-fox companion gate — only if all three kindness conditions met.
   *  Two out of three gets a specific near-miss line from Runa so the player
   *  understands what they'd change on a replay, without being punished. */
  private startFoxGate(): void {
    const condFox      = this.foxSpared;
    const condHuntress = this.fork1Choice === "huntress";
    const condBury     = this.fork2Choice === "bury";
    const foxEarned    = condFox && condHuntress && condBury;

    if (!foxEarned) {
      this.band.setObjective("The mountain waits for its true name.");
      const metCount = [condFox, condHuntress, condBury].filter(Boolean).length;
      if (metCount === 2) {
        // Near-miss: acknowledge specifically what was one step away
        let nearMissLine: string;
        if (!condFox) {
          // Fox was never spared — she can't return
          nearMissLine =
            "You made this place kinder than you found it. But there was a fox in the snow on the way up — she would have followed you home, if you had paused for her.";
        } else if (!condHuntress) {
          // Firefly branch taken — fox returns but looks for Sigrid
          nearMissLine =
            "The fox steps into the clearing, nose working. She looks past you — searching for something, or someone. She waits a long moment. Then turns back into the pines.";
          this.showFoxCompanion({
            x: 1260,
            y: 886,
            startX: 1420,
            height: 118,
            shadowWidth: 96,
          });
          this.time.delayedCall(2200, () => this.dismissFoxCompanion(1500, 886));
        } else {
          // Pelt taken — fox sees what Wren carries and steps away
          nearMissLine =
            "The fox pads to the clearing's edge. Her eye finds the pelt in your hands. She holds very still. Then she steps back. She is gone.";
          this.showFoxCompanion({
            x: 1260,
            y: 886,
            startX: 1420,
            height: 118,
            shadowWidth: 96,
          });
          this.time.delayedCall(2200, () => this.dismissFoxCompanion(1500, 886));
        }
        this.setNarrator(nearMissLine);
        this.time.delayedCall(3200, () => this.startTrueNamePassage());
      } else {
        this.startTrueNamePassage();
      }
      return;
    }

    this.moveWrenTo(600, WINTER_WREN_STAGE_Y, {
      durationMs: 620,
      quiet: true,
      endPose: "front",
      endFaceLeft: false,
    });
    this.showFoxCompanion({
      x: 1260,
      y: 886,
      startX: 1420,
      height: 118,
      shadowWidth: 96,
    });
    this.narration.say("winter_fox_companion_accept");
    this.band.setObjective("Choose whether the snow-fox joins your satchel.");

    const whisperTarget = this.makeFoxWord({
      scene: this,
      word: "whisper to her",
      x: 980,
      y: 620,
      frame: "banner",
      fontSize: 32,
      onComplete: () => {
        this.clearActiveTargets();
        this.store.update((s) => {
          if (!s.satchel.includes("snow-fox-cub")) s.satchel.push("snow-fox-cub");
        });
        playCompanionChirp();
        this.narration.say("winter_fox_companion_yes");
        this.band.setObjective("The snow-fox joins you; the true name waits.");
        promptCompanionName(this, this.store, {
          companionId: "snow-fox-cub",
          defaultName: "Snow-Fox",
          promptText: "What will you call your snow-fox?",
          onDone: () => this.time.delayedCall(600, () => this.startTrueNamePassage()),
        });
      },
    });

    const letGoTarget = this.makeFoxWord({
      scene: this,
      word: "let her go",
      x: 1420,
      y: 620,
      frame: "banner",
      fontSize: 32,
      onComplete: () => {
        this.clearActiveTargets();
        this.narration.say("winter_fox_companion_no");
        this.band.setObjective("The snow-fox stays behind; the true name waits.");
        this.dismissFoxCompanion(1500, 886);
        this.time.delayedCall(2000, () => this.startTrueNamePassage());
      },
    });

    this.registerActiveTarget(whisperTarget, letGoTarget);
  }

  private showFoxCompanion(
    opts: {
      x?: number;
      y?: number;
      startX?: number;
      startY?: number;
      height?: number;
      shadowWidth?: number;
    } = {},
  ): void {
    if (this.foxCompanion?.scene) return;
    this.foxCompanion = stageCompanionCameo(this, {
      textureKey: "winter-companion-snow-fox",
      startX: opts.startX ?? 610,
      startY: opts.startY,
      x: opts.x ?? 700,
      y: opts.y ?? 830,
      height: opts.height ?? 108,
      depth: 43,
      shadowWidth: opts.shadowWidth ?? 88,
      shadowHeight: 16,
      shadowAlpha: 0.24,
      breathDy: -3,
      breathMs: 1900,
      wake: {
        kind: "snow",
        intervalMs: 210,
        offsetY: -12,
        spreadX: 18,
        spreadY: 8,
        depth: 42,
        alpha: 0.35,
      },
    });
  }

  private pulseFoxCompanion(): void {
    playActorAttention(this, this.foxCompanion, {
      scale: 1.035,
      durationMs: 220,
    });
  }

  private dismissFoxCompanion(x: number, y: number): void {
    this.clearFoxWordAnchors();
    dismissCompanionCameo(this, this.foxCompanion, { x, y, durationMs: 760 });
    this.foxCompanion = null;
  }

  /** The realm's true-name passage — three short lines, the mountain
   *  settling one line at a time. */
  private startTrueNamePassage(): void {
    this.narration.say("winter_truename_intro");
    this.band.setObjective("Type the true-name passage to settle the mountain.");
    this.time.delayedCall(900, () => {
      const sealY = this.scale.height / 2 + 116;
      const seal = stageTrueNameSeal(this, {
        color: PALETTE_HEX.frost,
        kind: "snow",
        y: sealY,
        depth: 42,
      });
      this.runPassageChain(
        [...TRUE_NAME_LINES],
        [...TRUE_NAME_REACTIONS],
        () => {
          dismissTrueNameSeal(this, seal);
          playChime();
          this.time.delayedCall(600, () => this.startEnding());
        },
        "none",
        seal,
      );
    });
  }

  // ─── Ending ───────────────────────────────────────────────────────────────

  private startEnding(): void {
    this.ambientHandle?.setIntensity?.("quiet");
    this.clearActiveTargets();
    this.narration.say("winter_almanac_stamp");
    this.band.setObjective("The Almanac stamps the Winter Mountain.");

    this.store.update((s) => {
      s.realms["winter-mountain"] = {
        ...s.realms["winter-mountain"],
        cleared: true,
        choices: {
          fox: this.foxSpared ? "spared" : "ignored",
          fork1: this.fork1Choice ?? "none",
          fork2: this.fork2Choice ?? "none",
        },
      };
      const fork1Relic = this.fork1Choice === "huntress" ? "hunters-horn" : "firefly-lantern";
      const fork2Relic = this.fork2Choice === "bury" ? "cairn-token" : "pelt-of-the-old-one";
      if (!s.satchel.includes(fork1Relic)) s.satchel.push(fork1Relic);
      if (!s.satchel.includes(fork2Relic)) s.satchel.push(fork2Relic);
    });

    this.showAlmanacStamp(() => {
      playRealmReturnDeparture(this, this.wrenContainer, {
        kind: "snow",
        color: PALETTE_HEX.frost,
      });
      this.time.delayedCall(360, () => {
        this.cameras.main.fadeOut(700, 11, 10, 15);
        this.cameras.main.once(
          Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
          () => this.scene.start("PortalChamberScene", {
            store: this.store,
            arrival: "winter-mountain",
          }),
        );
      });
    });
  }

  private showAlmanacStamp(onDone: () => void): void {
    playRealmClearResonance(this, {
      color: PALETTE_HEX.frost,
      y: this.scale.height / 2 - 70,
    });
    showAlmanacStampCard(this, "the winter mountain", onDone, {
      onReveal: playChime,
      summary: buildRealmStampSummary(this.typingInput.getStats(), this.store, "winter-mountain"),
    });
  }

  // ─── Shared utilities ─────────────────────────────────────────────────────

  /**
   * Run an alternating sequence: typed passage → narrator line → … → onDone.
   */
  private winterPassageOwnerBinding(owner: WinterPassageOwner): {
    body: Phaser.GameObjects.Container | Phaser.GameObjects.Image | null | undefined;
    vfx: { kind: "snow" | "mote"; color: number; sourceOffsetY: number };
  } | null {
    if (owner === "huntress") {
      return {
        body: this.huntressSprite,
        vfx: { kind: "snow", color: PALETTE_HEX.frost, sourceOffsetY: -150 },
      };
    }
    if (owner === "firefly") {
      return {
        body: this.fireflyCue,
        vfx: { kind: "mote", color: PALETTE_HEX.brass, sourceOffsetY: -34 },
      };
    }
    if (owner === "cairn") {
      return {
        body: this.cairnCue,
        vfx: { kind: "snow", color: PALETTE_HEX.frost, sourceOffsetY: -42 },
      };
    }
    if (owner === "pelt") {
      return {
        body: this.peltCue,
        vfx: { kind: "snow", color: PALETTE_HEX.frost, sourceOffsetY: -38 },
      };
    }
    return null;
  }

  private winterPassageWordPosition(
    body: Phaser.GameObjects.Container | Phaser.GameObjects.Image | null | undefined,
    sourceOffsetY: number,
    word: string,
    opts: { side?: "left" | "right"; long?: boolean } = {},
  ): { x: number; y: number } {
    const width = this.scale.width;
    const height = this.scale.height;
    if (!body?.scene) return { x: width / 2, y: height / 2 };

    const long = opts.long ?? word.length > 16;
    const side =
      opts.side === "left" ? -1 : opts.side === "right" ? 1 : body.x < width / 2 ? 1 : -1;
    const lateral = long ? 220 : 180;
    const xInset = long ? 420 : 300;
    const lift = long ? 116 : 102;

    return {
      x: Phaser.Math.Clamp(body.x + side * lateral, xInset, width - xInset),
      y: Phaser.Math.Clamp(body.y + sourceOffsetY - lift, 280, height - 410),
    };
  }

  private runPassageChain(
    passages: string[],
    narratorLines: string[],
    onDone: () => void,
    owner: WinterPassageOwner = "none",
    trueNameSeal?: Phaser.GameObjects.Container,
  ): void {
    let step = 0;

    const advance = (): void => {
      if (step >= passages.length) {
        this.time.delayedCall(900, onDone);
        return;
      }
      let trueNameAnchor: WordBodyAnchorHandle | null = null;
      const releaseTrueNameAnchor = (): void => {
        trueNameAnchor?.destroy();
        trueNameAnchor = null;
      };
      const word = passages[step];
      if (!word) return;
      const ownerBinding = trueNameSeal ? null : this.winterPassageOwnerBinding(owner);
      const pos = trueNameSeal
        ? { x: trueNameSeal.x, y: trueNameSeal.y - 118 }
        : ownerBinding
          ? this.winterPassageWordPosition(
              ownerBinding.body,
              ownerBinding.vfx.sourceOffsetY,
              word,
            )
          : { x: this.scale.width / 2, y: this.scale.height / 2 };
      const opts: TextWordTargetOptions = {
        scene: this,
        word,
        x: pos.x,
        y: pos.y,
        fontSize: 36,
        burstColor: trueNameSeal ? PALETTE_HEX.frost : undefined,
        onClaim: () => {
          playWrenFocus(this.wrenSprite);
          if (!trueNameSeal?.scene) return;
          playClaimLine(
            this,
            this.wrenContainer.x,
            this.wrenContainer.y - 112,
            trueNameSeal.x,
            trueNameSeal.y - 8,
            { color: PALETTE_HEX.frost, depth: 58 },
          );
          playActorAttention(this, trueNameSeal, {
            tint: PALETTE_HEX.frost,
            scale: 1.024,
            durationMs: 180,
          });
        },
        onAdvance: () => {
          if (!trueNameSeal?.scene) return;
          playBodyTypePulse(this, trueNameSeal, {
            kind: "snow",
            color: PALETTE_HEX.frost,
            offsetY: -8,
            depth: 58,
            ringRadius: 24,
          });
        },
        onComplete: () => {
          releaseTrueNameAnchor();
          playWrenAction(this.wrenSprite);
          if (trueNameSeal?.scene) {
            playBodyImpact(this, trueNameSeal, {
              kind: "snow",
              color: PALETTE_HEX.frost,
              offsetY: -8,
              depth: 58,
              ringRadius: 54,
              count: 12,
            });
          } else if (owner === "huntress") {
            playActorAttention(this, this.huntressSprite, {
              tint: PALETTE_HEX.frost,
            });
          }
          playBodyImpact(this, this.wrenContainer, {
            kind: "snow",
            color: PALETTE_HEX.frost,
            offsetY: -108,
            ringRadius: 30,
            count: 7,
            depth: 58,
          });
          step += 1;
          this.setNarrator(narratorLines[step - 1] ?? "");
          this.time.delayedCall(900, advance);
        },
      };
      const target =
        ownerBinding && !trueNameSeal
          ? this.makeWinterForkWord(ownerBinding.body, opts, ownerBinding.vfx)
          : this.makeWord(opts);
      if (trueNameSeal?.scene) {
        trueNameAnchor = attachWordBodyAnchor(
          this,
          trueNameSeal,
          () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
          {
            color: PALETTE_HEX.frost,
            alpha: 0.2,
            depth: 43,
            sourceOffsetY: -12,
            targetOffsetY: 24,
          },
        );
        trueNameSeal.once(Phaser.GameObjects.Events.DESTROY, releaseTrueNameAnchor);
      }
      this.registerActiveTarget(target);
    };

    advance();
  }

  private playWrenTrailAction(): void {
    playWrenAction(this.wrenSprite);
    playBodyImpact(this, this.wrenContainer, {
      kind: "snow",
      color: PALETTE_HEX.frost,
      offsetY: -108,
      ringRadius: 26,
      count: 6,
      depth: 58,
    });
  }

  // ─── Input ────────────────────────────────────────────────────────────────

  private onKeyDown(event: KeyboardEvent): void {
    // Ctrl+Shift+P: toggle purist mode.
    if (isPuristToggleKey(event)) {
      togglePuristMode(this, this.store);
      return;
    }
    if (event.key === "Shift") {
      this.setShiftHeld(true);
      return;
    }
    if (event.key === "Alt") {
      this.setAltHeld(true);
      event.preventDefault();
      return;
    }
    const decoded = decodeKeyboardEvent(event, { allowEnter: true });
    if (!decoded) return;
    this.setShiftHeld(decoded.spell);
    this.setAltHeld(decoded.alt);
    const canCast =
      this.typingInput.getStats().canCast(SPELL_COST) && this.waveActive;
    this.typingInput.handleChar(decoded.key, {
      spell: decoded.spell && canCast,
      alt: decoded.alt && canCast,
    });
  }

  private onKeyUp(event: KeyboardEvent): void {
    if (event.key === "Shift") this.setShiftHeld(false);
    if (event.key === "Alt") this.setAltHeld(false);
  }

  private setShiftHeld(held: boolean): void {
    if (this.shiftHeld === held) return;
    this.shiftHeld = held;
    this.updateWrenGlow();
  }

  private setAltHeld(held: boolean): void {
    if (this.altHeld === held) return;
    this.altHeld = held;
    this.updateWrenGlow();
  }

  private updateWrenGlow(): void {
    // redrawCharges() calls this during create(), before typingInput exists.
    if (!this.typingInput) return;
    const armed =
      (this.shiftHeld || this.altHeld) &&
      this.typingInput.getStats().canCast(SPELL_COST) &&
      this.waveActive;
    this.wrenGlow.setAlpha(armed ? 0.55 : 0);
    // Don't overwrite a hurt pose mid-flash; the timer restores from there.
    if (isWrenHurtPlaying(this.wrenSprite)) return;
    setWrenPose(this.wrenSprite, armed ? "cast" : "front");
  }

  /** Briefly flash the hurt pose, then restore the resting pose. */
  private flashHurt(): void {
    if (!this.wrenSprite) return;
    playWrenHurt(this.wrenSprite, {
      durationMs: 420,
      knockX: 0,
      onComplete: () => this.updateWrenGlow(),
    });
  }

  private setNarrator(text: string, speakerName: string | null = null): void {
    this.narration.sayRaw(text, { speakerName });
  }

  private attendSpeaker(speakerName: string | null): void {
    this.setBandSpeaker(speakerName);
    if (speakerName === "Heldur") {
      playActorAttention(this, this.heldurSprite, {
        tint: PALETTE_HEX.frost,
      });
    } else if (speakerName === "Huntress") {
      playActorAttention(this, this.huntressSprite, {
        tint: PALETTE_HEX.frost,
      });
    }
  }

  private setBandSpeaker(speakerName: string | null): void {
    if (!speakerName || speakerName === "Runa") {
      this.band.setPortrait("band-portrait-runa", "Runa");
    } else if (speakerName === "Heldur") {
      this.band.setPortrait("heldur", "Heldur");
    } else if (speakerName === "Huntress") {
      this.band.setPortrait("huntress", "Huntress");
    } else {
      this.band.setPortrait(undefined, speakerName);
    }
  }

  private clearActiveTargets(): void {
    this.clearHeldurWordAnchors();
    this.clearForkChoiceWordAnchors();
    this.clearFoxWordAnchors();
    this.dismissRevisitMemoryCue(false);
    for (const t of this.activeTargets) {
      this.typingInput.unregister(t);
      t.destroy();
    }
    this.activeTargets = [];
  }

  // ─── HUD: candles + charges ──────────────────────────────────────────────

  private redrawCandles(): void {
    const previous = this.drawnCandles;
    this.candleGroup.removeAll(true);
    const hasArt = this.textures.exists(UI_TEXTURES.hudCandle);
    for (let i = 0; i < WAVE_CANDLES; i++) {
      const lit = i < this.candles;
      const x = (i - (WAVE_CANDLES - 1) / 2) * (hasArt ? 38 : 26);
      if (hasArt) {
        if (lit) {
          const glow = this.add.graphics();
          glow.fillStyle(0xf6c25b, 0.24);
          glow.fillCircle(x, -14, 19);
          this.candleGroup.add(glow);
        }
        const img = this.add.image(x, 18, UI_TEXTURES.hudCandle).setOrigin(0.5, 1);
        img.setScale(48 / Math.max(1, img.height));
        if (!lit) {
          img.setTint(0x524942).setAlpha(0.42);
        }
        this.candleGroup.add(img);
      } else {
        const g = this.add.graphics();
        g.fillStyle(0xe8dcb5, 1);
        g.fillRect(x - 4, -10, 8, 28);
        g.fillStyle(0x2a1f12, 1);
        g.fillRect(x - 1, -16, 2, 6);
        if (lit) {
          g.fillStyle(PALETTE_HEX.ember, 1);
          g.fillEllipse(x, -22, 10, 16);
          g.fillStyle(PALETTE_HEX.brass, 1);
          g.fillEllipse(x, -22, 5, 10);
        } else {
          g.fillStyle(0x8a8275, 0.45);
          g.fillEllipse(x, -22, 6, 10);
        }
        this.candleGroup.add(g);
      }
    }
    if (previous !== null && previous !== this.candles) {
      pulseUiObject(this, this.candleGroup, { scale: 1.14 });
    }
    this.drawnCandles = this.candles;
  }

  /** Recompute affordable thunderclaps from banked Soul; redraw the pip row
   *  only when that discrete count changes. Soul moves on every keystroke and
   *  every cast, so this is driven from the keystroke hook and after a cast —
   *  Winter has no per-frame update loop. */
  private refreshThunderPips(): void {
    const castable = Math.min(
      WAVE_CHARGES,
      Math.floor(this.typingInput.getStats().getSoul() / SPELL_COST),
    );
    if (castable === this.castableThunder) return;
    this.castableThunder = castable;
    this.redrawCharges();
  }

  private redrawCharges(): void {
    const previous = this.drawnThunderCharges;
    this.chargeGroup.removeAll(true);
    const hasArt = this.textures.exists(UI_TEXTURES.hudThunderRune);
    for (let i = 0; i < WAVE_CHARGES; i++) {
      const ready = i < this.castableThunder;
      const x = (i - (WAVE_CHARGES - 1) / 2) * (hasArt ? 42 : 24);
      if (hasArt) {
        if (ready) {
          const glow = this.add.graphics();
          glow.fillStyle(0xf5cc5c, 0.26);
          glow.fillCircle(x, 0, 20);
          glow.setBlendMode(Phaser.BlendModes.ADD);
          this.chargeGroup.add(glow);
        }
        const img = this.add.image(x, 4, UI_TEXTURES.hudThunderRune).setOrigin(0.5, 0.5);
        img.setScale(36 / Math.max(1, img.height));
        if (!ready) {
          img.setTint(0xa89b87).setAlpha(0.66);
        }
        this.chargeGroup.add(img);
      } else {
        const g = this.add.graphics();
        if (ready) {
          g.fillStyle(PALETTE_HEX.brass, 0.9);
          g.fillCircle(x, -10, 8);
          g.lineStyle(2, 0xf3ead2, 0.9);
          g.strokeCircle(x, -10, 8);
        } else {
          g.lineStyle(2, 0x8a8275, 0.6);
          g.strokeCircle(x, -10, 8);
        }
        this.chargeGroup.add(g);
      }
    }
    if (previous !== null && previous !== this.castableThunder) {
      pulseUiObject(this, this.chargeGroup, { scale: 1.16 });
    }
    this.drawnThunderCharges = this.castableThunder;
    this.updateWrenGlow();
  }

  private stageWinterMeterObject(
    object: Phaser.GameObjects.GameObject,
    delayMs: number,
    opts: { offsetY?: number } = {},
  ): void {
    const item = object as Phaser.GameObjects.GameObject & {
      alpha: number;
      y: number;
      setAlpha: (value: number) => unknown;
      setY: (value: number) => unknown;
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
        duration: 230,
        ease: "Sine.easeOut",
      });
    });
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────

  private drawWren(x: number, y: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, y);
    c.add(addLocalGroundShadow(this, 98, 22, { y: 7, alpha: 0.34 }));
    this.wrenGlow = this.add
      .image(0, -108, "pt-glow")
      .setDisplaySize(210, 240)
      .setTint(PALETTE_HEX.brass)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0);
    c.add(this.wrenGlow);

    this.wrenSprite = makeWrenSprite(this);
    setWrenAmbientTint(this.wrenSprite, 0xe8f1fc);
    c.add(this.wrenSprite);
    stageContainerEntrance(this, c, {
      breathDy: -4,
      breathMs: 2100,
    });
    addContainerWake(this, c, {
      kind: "snow",
      intervalMs: 420,
      spreadX: 34,
      spreadY: 12,
      offsetY: -82,
      color: PALETTE_HEX.frost,
      alpha: 0.28,
      size: 3.2,
      depth: -0.2,
      driftX: -36,
      driftY: 22,
      durationMs: 980,
    });
    return c;
  }

  private drawWolfInto(c: Phaser.GameObjects.Container, facingLeft: boolean): void {
    c.add(addLocalGroundShadow(this, 224, 36, { y: 12, alpha: 0.46 }));
    const sprite = makeWolfSprite(this, false, facingLeft);
    sprite.setTint(0xe6effa);
    c.add(sprite);
  }

  private drawBossInto(
    c: Phaser.GameObjects.Container,
    facingLeft = false,
  ): Phaser.GameObjects.Sprite {
    c.add(addLocalGroundShadow(this, 286, 46, { y: 14, alpha: 0.5 }));
    const sprite = makeWolfSprite(this, true, facingLeft);
    sprite.setTint(0xe6effa);
    c.add(sprite);
    return sprite;
  }
}
