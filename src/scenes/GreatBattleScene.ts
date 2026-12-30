import Phaser from "phaser";
import { type AmbientHandle, playAmbientBattle } from "../audio/ambient";
import { playChime } from "../audio/chime";
import { playKeyHit, playKeyMiss, playSpaceClack } from "../audio/clack";
import { playCandleRelight, playCandleSnuff } from "../audio/sfx";
import { playDamageThud } from "../audio/damageThud";
import { playPeriodSnapSting } from "../audio/quietLordSting";
import { getRunaLine } from "../audio/runaLines";
import { NarrationManager } from "../game/narrationManager";
import { ConsoleBand } from "../game/ui/consoleBand";
import { PauseOverlay } from "../game/ui/pauseOverlay";
import { preloadSatchelIcons } from "../game/ui/satchelIcons";
import { preloadStorybookUi } from "../game/ui/uiTextures";
import { makeParchmentPlate, UI_CSS, UI_HEX, UI_TEXTURES } from "../game/ui/uiTheme";
import {
  flashDamageVignette,
  playCameraShake,
  playCameraFlash,
  playEnemyShatter,
  playProjectileArc,
} from "../game/vfx";
import { flashQuietLordFragment } from "../game/quietLordIntrusion";
import { PALETTE_HEX, SERIF } from "../game/palette";
import { getSlowModeDurationMult } from "../game/accessibility";
import { candleAfterHit, candleAfterCleanWave } from "../game/winterMechanics";
import { COMPANION_IDS, selectFinalPhrase } from "../game/relicAlignment";
import { getActiveRelicEffects } from "../game/relicEffects";
import {
  type Facet,
  type FacetId,
  type FacetResolution,
  resolveFacets,
} from "../game/finaleFacets";
import type { SaveStore } from "../game/saveState";
import { decodeKeyboardEvent } from "../game/keyboardRouter";
import { isPuristToggleKey, togglePuristMode } from "../game/purist";
import { isTouchDevice } from "../mobileInput";
import { TypingInputController } from "../game/typingInput";
import { makeQuietLordSprite, preloadQuietLord } from "../game/quietLord";
import {
  pickAdaptiveWords,
  pickPrefixFreeWords,
  WINTER_WORD_BANK,
  SUNKEN_BELL_WORD_BANK,
  FORGE_WORD_BANK,
  SKY_ISLAND_WORD_BANK,
  HAUNTED_WOOD_WORD_BANK,
} from "../game/wordBank";
import { TextWordTarget, type TextWordTargetOptions } from "../game/wordTarget";
import {
  addAmbientDrift,
  addContainerWake,
  addIdleBreath,
  addLocalGroundShadow,
  attachWordBodyAnchor,
  addLivingLight,
  dismissCompanionCameo,
  playBodyImpact,
  playBodyTypePulse,
  playActorAttention,
  playClaimLine,
  playSceneEventPulse,
  pulseUiObject,
  stageContainerEntrance,
  stageCompanionCameo,
  type AmbientKind,
  type ContainerWakeOptions,
  type WordBodyAnchorHandle,
} from "../game/livingScene";
import {
  bobWrenSprite,
  makeWrenSprite,
  playWrenHurt,
  preloadWren,
  setWrenAmbientTint,
  type WrenSprite,
} from "../game/wren";
import { playBellToll } from "../audio/bellToll";
import type { DevFinalePhase } from "../game/devUnlock";
import { loadTextureOnce, preloadPortraitBusts } from "../game/assets";
import { attachLoadingOverlay } from "../game/ui/loadingOverlay";
import { playCameraPunch, playHitStop } from "../game/vfx";
import { PlateStage } from "../game/plateStage";
import {
  makeAnimatedEnemySprite,
  preloadEnemySheet,
  type AnimatedEnemyKind,
} from "../game/enemySprites";
import { makeWolfSprite, preloadWolves } from "../game/wolf";
import greatBattleBackdrop from "../../art/references/great-battle-clean.webp";
import battlePlateDuel from "../../art/battle/plates/battle-duel.webp";
import battlePlateDawn from "../../art/battle/plates/battle-dawn.webp";
import openingStudyBackdrop from "../../art/references/opening-typewriter-study-clean.webp";
import againScarProp from "../../art/battle/props/again-scar.webp";
import runaPortrait from "../../art/runa/runa-front.webp";
import finaleWolfSprite from "../../art/wolf/wolf-pack.webp";
import finaleBellGhostSprite from "../../art/bell/ghost.webp";
import finaleGolemSprite from "../../art/forge/golem.webp";
import finaleLanternSpiritSprite from "../../art/sky/lantern-spirit.webp";
import finaleWoodGhostSprite from "../../art/wood/ghost.webp";
import snowFoxSprite from "../../art/companions/snow-fox.webp";
import glassFishSprite from "../../art/companions/glass-fish.webp";
import brassSongbirdSprite from "../../art/companions/brass-songbird.webp";
import lanternMothSprite from "../../art/companions/lantern-moth.webp";
import wispCatSprite from "../../art/companions/wisp-cat.webp";
import allyHuntressSprite from "../../art/winter/huntress.webp";
import allyOlinSprite from "../../art/bell/olin.webp";
import allyAurlandSprite from "../../art/bell/aurland.webp";
import allyFornSprite from "../../art/forge/forn.webp";
import allyEttaSprite from "../../art/sky/etta.webp";
import allyGhostKingSprite from "../../art/wood/ghost-king.webp";
import allySiblingSprite from "../../art/sibling/sibling-front.webp";
import allyMagnusSprite from "../../art/sibling/magnus-front.webp";

const PLATE_SIEGE = "great-battle-backdrop";
const PLATE_DUEL = "battle-plate-duel";
const PLATE_DAWN = "battle-plate-dawn";
const PLATE_STUDY = "battle-epilogue-study";

// ─── Scene data ────────────────────────────────────────────────────────────────

interface BattleSceneData {
  store: SaveStore;
  devWaveRealmId?: string;
  devFinalePhase?: DevFinalePhase;
}

// ─── Constants ─────────────────────────────────────────────────────────────────

const WAVE_CANDLES = 3;
const WALL_WARD = {
  x: 960,
  y: 865,
  width: 960,
  height: 88,
} as const;
const QUIET_LORD_FOOT_Y = 825;
const QUIET_LORD_AURA_Y = QUIET_LORD_FOOT_Y - 220;
const QUIET_LORD_NAME_Y = QUIET_LORD_FOOT_Y - 240;
const QUIET_LORD_CLAIM_Y = QUIET_LORD_FOOT_Y - 70;
const QUIET_LORD_HIT_Y = QUIET_LORD_FOOT_Y - 52;
const FINAL_AGAIN_FONT_SIZE = 64;

const BATTLE_WORD_BANK = [
  "hold", "stand", "speak", "word", "voice", "again",
  "name", "ring", "light", "true", "still", "turn",
  "last", "kept", "long", "clear", "break", "found",
] as const;

// §5.5.11 — counter-loadout: how long Wren has to type a facet's defense word
// before it lands (uncountered facets only). "Tune on live build."
const FACET_CHALLENGE_MS = 6000;
const FINALE_START_DELAY_MS = 450;
const FINALE_FIRST_WAVE_DELAY_MS = 900;
const FINALE_ENEMY_WORD_ATTACH_DELAY_MS = 140;
const FINALE_ENEMY_WORD_OFFSET_Y = -88;
const FINALE_ENEMY_ANCHOR_SOURCE_OFFSET_Y = -54;

// Per-facet narration ids. Kept as string literals here (not built dynamically)
// so the sayResolution test's id-shaped-token scan over the scene source can
// verify each one resolves to a real Runa line. telegraph = the Lord channels
// it; countered = a relic answers it.
const FACET_LINES: Record<FacetId, { telegraph: string; countered: string }> = {
  cold: { telegraph: "finale_facet_cold_telegraph", countered: "finale_facet_cold_countered" },
  toll: { telegraph: "finale_facet_toll_telegraph", countered: "finale_facet_toll_countered" },
  armor: { telegraph: "finale_facet_armor_telegraph", countered: "finale_facet_armor_countered" },
  light: { telegraph: "finale_facet_light_telegraph", countered: "finale_facet_light_countered" },
  grief: { telegraph: "finale_facet_grief_telegraph", countered: "finale_facet_grief_countered" },
};

const FINALE_NOTICE_ITEM_IDS: Record<string, string> = {
  finale_ally_firefly_lantern: "firefly-lantern",
  finale_ally_untethered_wind: "untethered-wind",
  finale_relic_sabotage_wrench_wave: "sabotage-wrench",
  finale_ally_hunters_horn: "hunters-horn",
  finale_ally_etta_ledger: "ettas-ledger",
  finale_ally_ghost_king: "ghost-kings-promise",
  finale_relic_bells_tongue: "bells-tongue",
  finale_relic_sabotage_wrench: "sabotage-wrench",
  finale_relic_tether_cord: "tether-cord",
  finale_relic_master_key: "master-key",
  finale_companion_glass_fish: "glass-fish",
  finale_companion_lantern_moth: "lantern-moth",
  finale_relic_windphrase_chant: "wind-phrase",
  finale_companion_wisp_cat: "wisp-cat",
  finale_companion_songbird: "brass-songbird",
};

// ─── Wave definition ───────────────────────────────────────────────────────────

interface WaveDef {
  realmId: string;
  bank: readonly string[];
  baseY: number;
  companionId: string;
  companionLine: string;
  label: string;
}

interface CompanionCameoSpec {
  textureKey: string;
  startX: number;
  endX: number;
  exitX: number;
  y: number;
  height: number;
  shadowWidth: number;
  shadowHeight: number;
  shadowY: number;
  shadowAlpha: number;
  wake: ContainerWakeOptions;
  liftY?: number;
  bobMs?: number;
  flipX?: boolean;
}

type FinaleCompanionActionId =
  | "glass-fish"
  | "brass-songbird"
  | "lantern-moth"
  | "wisp-cat";

interface LordWordFxOptions {
  kind?: AmbientKind;
  color?: number;
  claimColor?: number;
  ringRadius?: number;
  pulseOffsetX?: number;
  impactOffsetX?: number;
}

interface WindowStrikeWordFxOptions {
  kind: AmbientKind;
  color: number;
  sourceX: number;
  sourceY: number;
  ringRadius?: number;
  impactOffsetX?: number;
}

interface FinaleEnemyArtSpec {
  textureKey: string;
  height: number;
  shadowWidth: number;
  shadowHeight: number;
  shadowY: number;
  shadowAlpha: number;
  spriteY: number;
  tint?: number;
  alpha?: number;
  flipX?: boolean;
  glowColor?: number;
  glowAlpha?: number;
  glowY?: number;
  glowWidth?: number;
  glowHeight?: number;
}

const WAVE_DEFS: WaveDef[] = [
  {
    realmId: "winter-mountain",
    bank: WINTER_WORD_BANK,
    baseY: 602,
    companionId: "snow-fox-cub",
    companionLine: "The fox darts through the shadows. They scatter.",
    label: "shadow-wolves",
  },
  {
    realmId: "sunken-bell",
    bank: SUNKEN_BELL_WORD_BANK,
    baseY: 560,
    companionId: "glass-fish",
    companionLine: "The glass-fish leaps the harbor wall. The wraiths follow it back.",
    label: "tide-wraiths",
  },
  {
    realmId: "clockwork-forge",
    bank: FORGE_WORD_BANK,
    baseY: 540,
    companionId: "brass-songbird",
    companionLine: "The songbird sings one note. The golems fall still.",
    label: "rogue-golems",
  },
  {
    realmId: "sky-island",
    bank: SKY_ISLAND_WORD_BANK,
    baseY: 560,
    companionId: "lantern-moth",
    companionLine: "The lantern-moth opens her wings. The shards lose their edge.",
    label: "sky-shards",
  },
  {
    realmId: "haunted-wood",
    bank: HAUNTED_WOOD_WORD_BANK,
    baseY: 580,
    companionId: "wisp-cat",
    companionLine: "The wisp-cat leads the haunts back into the deep wood.",
    label: "wood-haunts",
  },
];

function finaleEnemyArtForRealm(realmId: string): FinaleEnemyArtSpec {
  switch (realmId) {
    case "winter-mountain":
      return {
        textureKey: "finale-wolf-pack",
        height: 150,
        shadowWidth: 226,
        shadowHeight: 14,
        shadowY: 72,
        shadowAlpha: 0.08,
        spriteY: -6,
        alpha: 0.98,
        tint: 0xdfeaff,
        flipX: true,
        glowColor: PALETTE_HEX.frost,
        glowAlpha: 0.18,
        glowY: -4,
        glowWidth: 238,
        glowHeight: 104,
      };
    case "sunken-bell":
      return {
        textureKey: "finale-bell-ghost",
        height: 124,
        shadowWidth: 126,
        shadowHeight: 24,
        shadowY: 50,
        shadowAlpha: 0.22,
        spriteY: -8,
        alpha: 0.8,
        glowColor: 0xa7d2dd,
        glowAlpha: 0.14,
        glowY: -4,
        glowWidth: 118,
        glowHeight: 124,
      };
    case "clockwork-forge":
      return {
        textureKey: "finale-forge-golem",
        height: 152,
        shadowWidth: 184,
        shadowHeight: 36,
        shadowY: 58,
        shadowAlpha: 0.48,
        spriteY: -13,
        glowColor: PALETTE_HEX.ember,
        glowAlpha: 0.1,
        glowY: -8,
        glowWidth: 142,
        glowHeight: 124,
      };
    case "sky-island":
      return {
        textureKey: "finale-lantern-spirit",
        height: 126,
        shadowWidth: 110,
        shadowHeight: 22,
        shadowY: 48,
        shadowAlpha: 0.22,
        spriteY: -9,
        glowColor: 0xf5c842,
        glowAlpha: 0.2,
        glowY: -10,
        glowWidth: 132,
        glowHeight: 132,
      };
    case "haunted-wood":
      return {
        textureKey: "finale-wood-ghost",
        height: 120,
        shadowWidth: 128,
        shadowHeight: 24,
        shadowY: 50,
        shadowAlpha: 0.24,
        spriteY: -7,
        alpha: 0.84,
        tint: 0xd8e2cf,
        glowColor: 0xd8e2cf,
        glowAlpha: 0.13,
        glowY: -8,
        glowWidth: 118,
        glowHeight: 120,
      };
    default:
      return {
        textureKey: "finale-wood-ghost",
        height: 96,
        shadowWidth: 86,
        shadowHeight: 18,
        shadowY: 38,
        shadowAlpha: 0.18,
        spriteY: 0,
        alpha: 0.74,
      };
  }
}

function finaleWakeForRealm(realmId: string): ContainerWakeOptions {
  switch (realmId) {
    case "winter-mountain":
      return {
        kind: "snow",
        intervalMs: 230,
        spreadX: 46,
        spreadY: 8,
        alpha: 0.34,
        size: 5,
        driftX: 30,
        driftY: -10,
        durationMs: 820,
      };
    case "sunken-bell":
      return {
        kind: "bubble",
        intervalMs: 320,
        spreadX: 24,
        spreadY: 10,
        alpha: 0.3,
        size: 4,
        driftX: 18,
        driftY: -38,
        durationMs: 1200,
      };
    case "clockwork-forge":
      return {
        kind: "ember",
        intervalMs: 190,
        spreadX: 38,
        spreadY: 8,
        alpha: 0.38,
        size: 4,
        driftX: 20,
        driftY: -30,
        durationMs: 760,
      };
    case "sky-island":
      return {
        kind: "mote",
        intervalMs: 230,
        spreadX: 22,
        spreadY: 16,
        color: 0xf5c842,
        alpha: 0.42,
        size: 4,
        driftX: 22,
        driftY: -32,
        durationMs: 900,
      };
    default:
      return {
        kind: "mist",
        intervalMs: 300,
        spreadX: 34,
        spreadY: 10,
        alpha: 0.2,
        size: 8,
        driftX: 26,
        driftY: -18,
        durationMs: 1050,
      };
  }
}

function finaleClaimColorForRealm(realmId: string): number {
  switch (realmId) {
    case "winter-mountain":
      return PALETTE_HEX.frost;
    case "sunken-bell":
      return 0x4ab8d6;
    case "clockwork-forge":
      return PALETTE_HEX.ember;
    case "sky-island":
      return 0xf5c842;
    default:
      return 0xd8e2cf;
  }
}

function finaleTypedPulseForRealm(realmId: string): {
  kind: "bubble" | "ember" | "mist" | "mote" | "snow";
  color: number;
  ringRadius: number;
} {
  switch (realmId) {
    case "winter-mountain":
      return { kind: "snow", color: PALETTE_HEX.frost, ringRadius: 24 };
    case "sunken-bell":
      return { kind: "bubble", color: 0x4ab8d6, ringRadius: 22 };
    case "clockwork-forge":
      return { kind: "ember", color: PALETTE_HEX.ember, ringRadius: 24 };
    case "sky-island":
      return { kind: "mote", color: 0xf5c842, ringRadius: 22 };
    default:
      return { kind: "mist", color: 0xd8e2cf, ringRadius: 24 };
  }
}

function finaleEnemyWordOffsetForRealm(realmId: string): number {
  if (realmId === "sunken-bell") return -100;
  if (realmId === "sky-island") return -98;
  if (realmId === "haunted-wood") return -96;
  return realmId === "clockwork-forge" ? -108 : FINALE_ENEMY_WORD_OFFSET_Y;
}

// ─── Enemy entity ──────────────────────────────────────────────────────────────

interface Enemy {
  graphic: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Container;
  target: TextWordTarget | null;
  wordAnchor: WordBodyAnchorHandle | null;
  advanceTween: Phaser.Tweens.Tween | null;
  arrivalTimer: Phaser.Time.TimerEvent | null;
  x: number;
  y: number;
  realmId: string;
  word: string;
  defeated: boolean;
  waveIdx: number;
}

interface FinalPhraseWordTrace {
  prop: Phaser.GameObjects.Container;
  claim(): void;
  advance(): void;
  dissolve(): void;
}

// ─── Scene ─────────────────────────────────────────────────────────────────────

export class GreatBattleScene extends Phaser.Scene {
  private store!: SaveStore;
  private devWaveRealmId?: string;
  private devFinalePhase?: DevFinalePhase;
  private typingInput!: TypingInputController;
  private narration!: NarrationManager;
  private band!: ConsoleBand;
  private activeTargets: TextWordTarget[] = [];
  private targetAnchors = new Map<TextWordTarget, WordBodyAnchorHandle>();

  // HUD
  private candleGroup!: Phaser.GameObjects.Container;
  private wallWard?: Phaser.GameObjects.Container;
  private wrenDefender?: Phaser.GameObjects.Container;
  private wrenDefenderSprite?: WrenSprite;
  private drawnCandles: number | null = null;
  private candles = WAVE_CANDLES;

  // Fail state (Tier 3) — candles are now a real, losable economy across the
  // whole finale (not the old never-decrementing prop). A breach in Phase 1 or
  // a fumbled counter in Phase 2 snuffs a candle (candleAfterHit); a clean
  // Phase-1 wave relights one (candleAfterCleanWave, capped). At zero candles
  // the run is LOST → the canon "we begin again" loss ending (§5.5.11), not a
  // game-over. `runOver` severs the in-flight phase flow once that fires.
  private runOver = false;
  private waveCandleLost = false;

  // Phase 1
  private enemies: Enemy[] = [];
  private waveQueue: WaveDef[] = [];
  private currentWaveIdx = -1;

  // Phase 1 — ally modifier state
  // §5.5.11 — shrine-token: first miss per wave forgives the camera-shake
  // side effect. Accuracy still recorded (recordKeystroke path is inside
  // typingInput and not interceptable without deeper changes).
  private shrineTokenForgivenThisWave = false;
  private sabotageWrenchWaveNoticed = false;
  private untetheredWindSlowMult = 1.0; // untethered-wind: <1 slows advance
  // Damage-feedback parity (#73): onMiss fires per keystroke, so the thud +
  // edge vignette are throttled to avoid strobing on a burst of mistyping.
  private lastMissFeedbackAt = 0;

  // Phase 2
  private quietLordContainer!: Phaser.GameObjects.Container;
  private againText!: Phaser.GameObjects.Text;
  private strikeLineGraphic!: Phaser.GameObjects.Graphics;
  private phase2Round1Words: string[] = [];
  private facetSigil: Phaser.GameObjects.Graphics | null = null;
  private facetChannel: Phaser.GameObjects.Graphics | null = null;

  // Phase 2 — relic state
  private bellsTongueSuperHitAvailable = false;
  private masterKeyFlankUsed = false;
  private tetherCordBindUsed = false;
  // §5.5.11 fork — the duel alignment (≥3 force / ≥3 kindness), resolved once at
  // startPhase2 from getActiveRelicEffects. Force RAISES the input ceiling (a
  // SECOND mixed-case counter); kindness demands cleaner play (a duel miss costs
  // a candle). kindnessMissCharged throttles that to one per beat.
  private isForceDuel = false;
  private isKindnessDuel = false;
  private kindnessMissCharged = false;
  // §5.5.11 — Wind-Phrase + Quiet Chant (both): the Lord's whirlwind attack
  // is permanently canceled. First cancel is narrated; subsequent calls skip
  // silently so the duel just flows past where the whirlwind would have been.
  private whirlwindCanceled = false;
  private whirlwindCancelAnnounced = false;
  private whirlwindTimer: Phaser.Time.TimerEvent | null = null;
  private lordResolve = 10;
  private resolveHud: Phaser.GameObjects.Container | null = null;
  private resolvePips: Phaser.GameObjects.Container[] = [];

  // Phase 3
  private screenBrightnessOverlay!: Phaser.GameObjects.Graphics;
  private brightnessAlpha = 0;

  // Phase 3 — companion finale
  private brassSongbirdStallTimer: Phaser.Time.TimerEvent | null = null;
  private brassSongbirdActiveTarget: TextWordTarget | null = null;

  private allySprites = new Map<string, Phaser.GameObjects.Image>();
  private aurlandSurgeUsed = false;
  private fornWardUsed = false;
  private epilogueKeyHandler: ((ev: KeyboardEvent) => void) | null = null;
  private epiloguePointerListener: (() => void) | null = null;
  private epiloguePointerTimer: Phaser.Time.TimerEvent | null = null;
  private ambientHandle?: AmbientHandle;
  private ambientMutedByWalkAlone = false;
  private plateStage!: PlateStage;
  private activePlateKey = PLATE_SIEGE;

  constructor() {
    super("GreatBattleScene");
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  init(data: BattleSceneData): void {
    this.store = data.store;
    this.ambientMutedByWalkAlone = false;
    this.devWaveRealmId = WAVE_DEFS.some((wave) => wave.realmId === data.devWaveRealmId)
      ? data.devWaveRealmId
      : undefined;
    this.devFinalePhase =
      data.devFinalePhase === "phase2" ||
      data.devFinalePhase === "phase3" ||
      data.devFinalePhase === "epilogue1" ||
      data.devFinalePhase === "epilogue2" ||
      data.devFinalePhase === "credits"
        ? data.devFinalePhase
        : undefined;
    this.activePlateKey = this.initialPlateForStart();
    this.activeTargets = [];
    this.targetAnchors = new Map();
    this.enemies = [];
    this.waveQueue = [];
    this.currentWaveIdx = -1;
    this.candles = WAVE_CANDLES;
    this.drawnCandles = -1;
    this.wallWard = undefined;
    this.wrenDefender = undefined;
    this.wrenDefenderSprite = undefined;
    this.allySprites = new Map();
    this.aurlandSurgeUsed = false;
    this.fornWardUsed = false;
    this.epilogueKeyHandler = null;
    this.epiloguePointerListener = null;
    this.epiloguePointerTimer = null;
    this.runOver = false;
    this.waveCandleLost = false;
    this.phase2Round1Words = [];
    this.brightnessAlpha = 0;

    // Ally modifier state
    this.shrineTokenForgivenThisWave = false;
    this.sabotageWrenchWaveNoticed = false;
    this.untetheredWindSlowMult = 1.0;
    this.lastMissFeedbackAt = 0;

    // Phase 2 relic state
    this.bellsTongueSuperHitAvailable = false;
    this.masterKeyFlankUsed = false;
    this.tetherCordBindUsed = false;
    this.isForceDuel = false;
    this.isKindnessDuel = false;
    this.kindnessMissCharged = false;
    this.whirlwindCanceled = false;
    this.whirlwindCancelAnnounced = false;
    this.whirlwindTimer = null;
    this.lordResolve = 10;
    this.resolveHud = null;
    this.resolvePips = [];

    // Phase 3
    this.brassSongbirdStallTimer = null;
    this.brassSongbirdActiveTarget = null;
    this.facetSigil = null;
    this.facetChannel = null;
  }

  private initialPlateForStart(): string {
    if (
      this.devFinalePhase === "phase3" ||
      this.devFinalePhase === "epilogue1" ||
      this.devFinalePhase === "epilogue2"
    ) {
      return PLATE_DAWN;
    }
    if (this.devFinalePhase === "phase2") return PLATE_DUEL;
    return PLATE_SIEGE;
  }

  private onSceneUpdate(): void {
    if (this.plateStage && this.wrenDefender?.scene) {
      this.plateStage.setParallaxForActorX(this.wrenDefender.x);
    }
  }

  private transitionToPlate(
    textureKey: string,
    accentColor: number,
    onReady: () => void,
    opts: { onMidpoint?: () => void; durationMs?: number; offsetY?: number } = {},
  ): void {
    if (this.activePlateKey === textureKey) {
      opts.onMidpoint?.();
      onReady();
      return;
    }
    this.activePlateKey = textureKey;
    this.plateStage.transitionTo(textureKey, {
      accentColor,
      offsetY: opts.offsetY ?? 34,
      durationMs: opts.durationMs ?? 820,
      onMidpoint: opts.onMidpoint,
      onComplete: onReady,
    });
  }

  preload(): void {
    attachLoadingOverlay(this, "Lighting the Holdfast wall…");
    loadTextureOnce(this, PLATE_SIEGE, greatBattleBackdrop);
    loadTextureOnce(this, PLATE_DUEL, battlePlateDuel);
    loadTextureOnce(this, PLATE_DAWN, battlePlateDawn);
    loadTextureOnce(this, PLATE_STUDY, openingStudyBackdrop);
    loadTextureOnce(this, "battle-prop-again-scar", againScarProp);
    loadTextureOnce(this, "band-portrait-runa", runaPortrait);
    preloadStorybookUi(this);
    loadTextureOnce(this, "finale-wolf-pack", finaleWolfSprite);
    loadTextureOnce(this, "finale-bell-ghost", finaleBellGhostSprite);
    loadTextureOnce(this, "finale-forge-golem", finaleGolemSprite);
    loadTextureOnce(this, "finale-lantern-spirit", finaleLanternSpiritSprite);
    loadTextureOnce(this, "finale-wood-ghost", finaleWoodGhostSprite);
    loadTextureOnce(this, "finale-companion-snow-fox", snowFoxSprite);
    loadTextureOnce(this, "finale-companion-glass-fish", glassFishSprite);
    loadTextureOnce(this, "finale-companion-brass-songbird", brassSongbirdSprite);
    loadTextureOnce(this, "finale-companion-lantern-moth", lanternMothSprite);
    loadTextureOnce(this, "finale-companion-wisp-cat", wispCatSprite);
    loadTextureOnce(this, "finale-ally-huntress", allyHuntressSprite);
    loadTextureOnce(this, "finale-ally-olin", allyOlinSprite);
    loadTextureOnce(this, "finale-ally-aurland", allyAurlandSprite);
    loadTextureOnce(this, "finale-ally-forn", allyFornSprite);
    loadTextureOnce(this, "finale-ally-etta", allyEttaSprite);
    loadTextureOnce(this, "finale-ally-ghost-king", allyGhostKingSprite);
    loadTextureOnce(this, "finale-ally-sibling", allySiblingSprite);
    loadTextureOnce(this, "finale-ally-magnus", allyMagnusSprite);
    preloadSatchelIcons(this, this.effectiveSatchel() ?? []);
    preloadPortraitBusts(this);
    preloadQuietLord(this);
    preloadWren(this);
    preloadWolves(this);
    preloadEnemySheet(this, "bell-ghost");
    preloadEnemySheet(this, "forge-golem");
    preloadEnemySheet(this, "sky-lantern");
    preloadEnemySheet(this, "wood-ghost");
  }

  create(): void {
    this.cameras.main.fadeIn(700, 11, 10, 15);

    this.activePlateKey = this.initialPlateForStart();
    this.plateStage = new PlateStage(this, this.activePlateKey, { offsetY: 34 });
    this.events.on(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate, this);
    addAmbientDrift(this, {
      kind: "ash",
      count: 48,
      depth: -2,
      area: { x: 0, y: 120, width: this.scale.width, height: 700 },
      alpha: 0.28,
      minSize: 1.5,
      maxSize: 4.5,
      driftX: 110,
      driftY: -220,
      minDurationMs: 5200,
      maxDurationMs: 12500,
    });
    addLivingLight(this, {
      x: 1210,
      y: 640,
      width: 900,
      height: 360,
      color: 0xd6754a,
      alpha: 0.045,
      depth: -5,
      durationMs: 3800,
      scale: 1.035,
    });
    addLivingLight(this, {
      x: 1540,
      y: 510,
      width: 320,
      height: 190,
      color: 0xf0ad58,
      alpha: 0.05,
      depth: -5,
      durationMs: 2600,
      delayMs: 700,
    });
    addLivingLight(this, {
      x: 420,
      y: 650,
      width: 520,
      height: 240,
      color: 0xb34b45,
      alpha: 0.035,
      depth: -6,
      durationMs: 4300,
      delayMs: 1100,
      scale: 1.04,
    });
    addAmbientDrift(this, {
      kind: "ash",
      count: 18,
      depth: -1.45,
      area: { x: 0, y: 260, width: this.scale.width, height: 540 },
      alpha: 0.17,
      minSize: 3.5,
      maxSize: 8,
      driftX: 150,
      driftY: -260,
      minDurationMs: 4200,
      maxDurationMs: 9800,
    });
    this.drawWallWard();
    this.drawWrenDefender();

    // UI cohesion — the console band. The finale has no heart/soul HUD; its
    // truthful fail-state meter is the candle pool docked into the band, with
    // Runa at the portrait nook.
    this.band = new ConsoleBand(this, {
      portraitKey: "band-portrait-runa",
      portraitName: "Runa",
      passiveIconIds: [],
      maxOneShots: 0,
      satchelLabel: "",
      showMeterShelf: true,
      showAnsweringKeepsake: true,
    });
    const band = this.band;

    // Narrator (framed dialogue card)
    this.narration = new NarrationManager(this, {
      y: 112,
      wordWrapWidth: 1500,
      depth: 1350,
      framed: true,
      onSpeak: (speakerName) => this.attendSpeaker(speakerName),
    });

    // Candle HUD, docked centered inside the soft walnut pill wash beside Runa.
    const satchel = this.effectiveSatchel();
    const meterY = band.bandTopY + 72;
    const candleX = 286;
    this.candleGroup = this.add.container(candleX, meterY).setDepth(1500).setScrollFactor(0);
    const finaleHudLabel: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: SERIF,
      fontStyle: "italic",
      fontSize: "15px",
      color: "#e6d8b9",
      stroke: "#0e0b08",
      strokeThickness: 4,
    };
    const candleLabel = this.add
      .text(candleX, band.bandTopY + 34, "candles", finaleHudLabel)
      .setOrigin(0.5)
      .setDepth(1500)
      .setScrollFactor(0);
    this.redrawCandles();
    this.stageFinaleMeterObject(candleLabel, 70, { offsetY: 5 });
    this.stageFinaleMeterObject(this.candleGroup, 95, { offsetY: 8 });
    this.band.setObjective("Guard the last wall; keep the candles lit.");

    // Untethered Wind: slow enemy advance by ~15%
    if (satchel.includes("untethered-wind")) {
      this.untetheredWindSlowMult = 0.85;
    }
    this.stageWallAllies(satchel);

    // Screen brightness overlay (phase 3)
    this.screenBrightnessOverlay = this.add.graphics().setDepth(30).setAlpha(0);

    // Input
    this.typingInput = new TypingInputController(this.store);
    new PauseOverlay(this, {
      store: this.store,
      hasActiveClaim: () => this.typingInput.hasClaim(),
    });
    // §5.5.11 — shrine-token: forgive the camera-shake on the first miss of
    // each Phase 1 wave. Accuracy is still counted by recordKeystroke (inside
    // typingInput) — we only suppress the visible flinch.
    this.typingInput.setKeystrokeHooks({
      onCorrect: (char) => {
        if (char === " ") playSpaceClack();
        else playKeyHit(this.typingInput.getStats().getCombo());
        if (this.wrenDefenderSprite?.scene) bobWrenSprite(this.wrenDefenderSprite);
      },
      onMiss: () => {
        playKeyMiss();
        const hasShrineToken = this.effectiveSatchel().includes("shrine-token");
        if (hasShrineToken && !this.shrineTokenForgivenThisWave) {
          this.shrineTokenForgivenThisWave = true;
          this.playShrineForgivenessCue();
          return;
        }
        playCameraShake(this, 100, 0.003);
        // Damage-feedback parity (#73): a slip under the Lord's pressure reads
        // as a hit — same thud + edge vignette the five realms use. Throttled so
        // a burst of mistyping doesn't strobe (onMiss is per-keystroke).
        const now = Date.now();
        if (now - this.lastMissFeedbackAt > 700) {
          this.lastMissFeedbackAt = now;
          playDamageThud();
          flashDamageVignette(this);
        }
      },
    });
    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.events.on(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown, this);

    this.ambientHandle = playAmbientBattle();

    // Begin
    this.time.delayedCall(FINALE_START_DELAY_MS, () => this.startInitialFinalePhase());
  }

  private startInitialFinalePhase(): void {
    if (this.devFinalePhase === "phase2") {
      this.narration.say("finale_phase1_lord_arrives");
      this.transitionToPhase2();
      return;
    }

    if (this.devFinalePhase === "phase3") {
      this.startDirectFinalPhraseDevRoute();
      return;
    }

    if (this.devFinalePhase === "epilogue1") {
      this.runEpilogueBeat1();
      return;
    }

    if (this.devFinalePhase === "epilogue2") {
      this.runEpilogueBeat2();
      return;
    }

    if (this.devFinalePhase === "credits") {
      this.showCredits();
      return;
    }

    this.startPhase1();
  }

  private startDirectFinalPhraseDevRoute(): void {
    this.clearActiveTargets();
    this.dismissWallWard(520);
    this.preparePhase2RelicState();
    this.band.setObjective("Again is loose; rebuild the final phrase.");
    this.drawQuietLord(this.isForceDuel, this.isKindnessDuel);
    this.setNarrator("Again is loose. Rebuild the final phrase.", "Again");

    this.time.delayedCall(900, () => {
      if (this.runOver || !this.quietLordContainer?.scene) return;
      this.tweens.killTweensOf(this.quietLordContainer);
      this.quietLordContainer.setAlpha(1);
      this.tweens.add({
        targets: this.quietLordContainer,
        alpha: 0,
        duration: 620,
        ease: "Sine.easeIn",
        onComplete: () => this.startPhase3(),
      });
    });
  }

  private onShutdown(): void {
    this.typingInput.reset();
    this.clearTargetAnchors();
    this.dismissWrenDefender(0);
    this.input.keyboard?.off("keydown", this.onKeyDown, this);
    this.events.off(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate, this);
    if (this.epilogueKeyHandler) {
      window.removeEventListener("keydown", this.epilogueKeyHandler, true);
      this.epilogueKeyHandler = null;
    }
    this.epiloguePointerTimer?.remove();
    this.epiloguePointerTimer = null;
    if (this.epiloguePointerListener) {
      this.input.off("pointerdown", this.epiloguePointerListener);
      this.epiloguePointerListener = null;
    }
    this.whirlwindTimer?.remove();
    this.whirlwindTimer = null;
    this.destroyResolveBar();
    this.ambientHandle?.stop();
    this.clearFacetSigil(false);
    if (this.brassSongbirdStallTimer) {
      this.brassSongbirdStallTimer.remove();
      this.brassSongbirdStallTimer = null;
    }
  }

  /** Effective satchel honoring the Walk Alone vow (bare-satchel finale challenge). */
  private effectiveSatchel(): string[] {
    const st = this.store.get();
    return st.walkAloneVow ? [] : st.satchel;
  }

  private ensureResolveBar(): void {
    if (this.resolveHud?.scene) return;
    const hud = this.add.container(this.scale.width / 2, 210).setDepth(1500).setScrollFactor(0);
    const barW = 420;
    const barH = 62;
    const shadow = this.add.graphics();
    shadow.fillStyle(0x050408, 0.42);
    shadow.fillRoundedRect(-barW / 2 + 4, -barH / 2 + 6, barW, barH, 10);
    const bg = makeParchmentPlate(this, barW, barH, { alpha: 0.96 });
    const tabW = 204;
    const tabH = 22;
    const tab = this.add.graphics();
    tab.fillStyle(0x211912, 0.96);
    tab.fillRoundedRect(-tabW / 2, -barH / 2 - tabH + 6, tabW, tabH, { tl: 6, tr: 6, bl: 2, br: 2 });
    tab.lineStyle(1.2, UI_HEX.brass, 0.8);
    tab.strokeRoundedRect(-tabW / 2, -barH / 2 - tabH + 6, tabW, tabH, { tl: 6, tr: 6, bl: 2, br: 2 });
    const label = this.add
      .text(0, -barH / 2 - tabH / 2 + 5, "QUIET LORD · RESOLVE", {
        fontFamily: SERIF,
        fontSize: "12px",
        color: "#ecd59d",
        letterSpacing: 1.5,
      })
      .setOrigin(0.5);
    hud.add([shadow, bg, tab, label]);
    this.resolvePips = [];
    for (let i = 0; i < 10; i++) {
      const pip = this.add.container(-153 + i * 34, 4);
      hud.add(pip);
      this.resolvePips.push(pip);
    }
    this.resolveHud = hud;
    this.refreshResolveBar();
  }

  private refreshResolveBar(): void {
    const hasArt = this.textures.exists(UI_TEXTURES.hudMeterGem);
    this.resolvePips.forEach((pip, i) => {
      const intact = i < this.lordResolve;
      pip.removeAll(true);
      if (hasArt) {
        if (intact) {
          const glow = this.add.graphics();
          glow.fillStyle(0x7fd4ff, 0.28);
          glow.fillCircle(0, 0, 14);
          glow.setBlendMode(Phaser.BlendModes.ADD);
          pip.add(glow);
        }
        const img = this.add.image(0, 0, UI_TEXTURES.hudMeterGem);
        img.setScale(24 / Math.max(1, img.height));
        if (intact) img.setTint(0x7fd4ff).setAlpha(1);
        else img.setTint(0x6b6078).setAlpha(0.45);
        pip.add(img);
      } else {
        const g = this.add.graphics();
        g.fillStyle(intact ? 0x7fd4ff : 0x1d1a26, intact ? 0.92 : 0.72);
        g.fillRoundedRect(-11, -7, 22, 14, 3);
        g.lineStyle(1.2, intact ? 0xdff6ff : 0x4b425c, 0.85);
        g.strokeRoundedRect(-11, -7, 22, 14, 3);
        pip.add(g);
      }
    });
  }

  private damageLordResolve(amount: number): void {
    this.ensureResolveBar();
    this.lordResolve = Math.max(0, this.lordResolve - amount);
    this.refreshResolveBar();
    if (this.resolveHud?.scene) {
      this.tweens.killTweensOf(this.resolveHud);
      this.resolveHud.setScale(1);
      this.tweens.add({
        targets: this.resolveHud,
        scaleX: 1.04,
        scaleY: 1.06,
        duration: 90,
        yoyo: true,
        ease: "Sine.easeOut",
      });
    }
  }

  private destroyResolveBar(): void {
    this.resolveHud?.destroy();
    this.resolveHud = null;
    this.resolvePips = [];
  }

  // ─── Input ──────────────────────────────────────────────────────────────────

  private onKeyDown(event: KeyboardEvent): void {
    if (isPuristToggleKey(event)) {
      event.preventDefault();
      togglePuristMode(this, this.store);
      return;
    }
    const decoded = decodeKeyboardEvent(event, { allowEnter: true });
    if (!decoded) return;
    // The finale's Phase-2 climax is mixed-case caseSensitive (unMAKE): the
    // browser already encodes Shift into the keystroke's case, so no spell/Shift
    // tracking is needed here.
    this.typingInput.handleChar(decoded.key);
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────

  private setNarrator(text: string, speakerName: string | null = null): void {
    this.narration.sayRaw(text, { speakerName });
  }

  private attendSpeaker(speakerName: string | null): void {
    this.setBandSpeaker(speakerName);

    if (speakerName === "Quiet Lord") {
      playActorAttention(this, this.quietLordContainer, {
        tint: this.isForceDuel ? UI_HEX.ember : 0x6b5ea8,
        scale: 1.012,
        durationMs: 220,
      });
    } else if (speakerName === "Again") {
      playActorAttention(this, this.againText, {
        tint: 0xd4b8ff,
        scale: 1.025,
        durationMs: 220,
      });
    }
  }

  private setBandSpeaker(speakerName: string | null): void {
    if (!speakerName || speakerName === "Runa") {
      this.band.setPortrait("band-portrait-runa", "Runa");
    } else if (speakerName === "Quiet Lord") {
      this.band.setPortrait("quiet-lord", "Quiet Lord");
    } else if (speakerName === "Again") {
      this.band.setPortrait(undefined, "Again");
    } else {
      this.band.setPortrait(undefined, speakerName);
    }
  }

  private showRelicNotice(id: string, label = "relic", durationMs = 2200): void {
    this.band.showNotice(getRunaLine(id)?.text ?? id, {
      label,
      itemId: FINALE_NOTICE_ITEM_IDS[id],
      durationMs,
    });
  }

  private playShrineForgivenessCue(): void {
    this.playWallWardPulse("hold");
    this.band.showNotice("Shrine-Token holds the wall.", {
      label: "relic",
      itemId: "shrine-token",
      durationMs: 1800,
    });
  }

  private playUntetheredWindCue(): void {
    this.playWallWardPulse("hold");
    playSceneEventPulse(this, {
      kind: "mote",
      color: 0xd8e9ff,
      x: WALL_WARD.x,
      y: WALL_WARD.y - 26,
      depth: 5,
      durationMs: 720,
      ringWidth: WALL_WARD.width * 0.58,
      ringHeight: 62,
      count: 10,
      alpha: 0.07,
      spreadX: WALL_WARD.width * 0.26,
      spreadY: 28,
    });
  }

  private playFireflyLanternCue(): void {
    this.playWallWardPulse("hold");
    playSceneEventPulse(this, {
      kind: "mote",
      color: 0xfff1ad,
      x: WALL_WARD.x,
      y: WALL_WARD.y - 32,
      depth: 5,
      durationMs: 700,
      ringWidth: WALL_WARD.width * 0.54,
      ringHeight: 56,
      count: 10,
      alpha: 0.065,
      spreadX: WALL_WARD.width * 0.24,
      spreadY: 26,
    });
  }

  private playSabotageWrenchWaveCue(): void {
    this.playWallWardPulse("hold");
    playSceneEventPulse(this, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      x: WALL_WARD.x,
      y: WALL_WARD.y - 20,
      depth: 5,
      durationMs: 520,
      ringWidth: WALL_WARD.width * 0.5,
      ringHeight: 54,
      count: 8,
      alpha: 0.065,
      spreadX: WALL_WARD.width * 0.22,
      spreadY: 24,
    });
  }

  private playBellsTongueStrikeCue(): void {
    if (!this.quietLordContainer?.scene) return;
    playBodyImpact(this, this.quietLordContainer, {
      kind: "bubble",
      color: 0xa7d2dd,
      offsetY: QUIET_LORD_HIT_Y,
      depth: 7,
      ringRadius: 70,
      count: 14,
      durationMs: 520,
    });
  }

  private playForceLordCrackCue(mode: "strike" | "open" = "strike"): void {
    if (!this.quietLordContainer?.scene) return;
    const body = this.quietLordBodyTarget();
    const stronger = mode === "open";

    playBodyImpact(this, this.quietLordContainer, {
      kind: "ember",
      color: UI_HEX.ember,
      offsetY: QUIET_LORD_HIT_Y,
      depth: 8,
      ringRadius: stronger ? 84 : 58,
      count: stronger ? 16 : 10,
      durationMs: stronger ? 540 : 380,
    });

    const crack = this.add
      .graphics()
      .setPosition(body.x, body.y - 12)
      .setDepth(9)
      .setAlpha(stronger ? 0.9 : 0.68);
    crack.lineStyle(stronger ? 4 : 3, UI_HEX.ember, stronger ? 0.86 : 0.62);
    crack.beginPath();
    crack.moveTo(0, stronger ? -78 : -52);
    crack.lineTo(stronger ? -14 : -9, stronger ? -38 : -24);
    crack.lineTo(stronger ? 12 : 8, stronger ? -10 : -4);
    crack.lineTo(stronger ? -8 : -5, stronger ? 34 : 24);
    crack.lineTo(stronger ? 18 : 12, stronger ? 78 : 50);
    crack.strokePath();
    crack.lineStyle(2, UI_HEX.brass, stronger ? 0.42 : 0.28);
    crack.lineBetween(
      stronger ? -14 : -9,
      stronger ? -38 : -24,
      stronger ? -46 : -28,
      stronger ? -20 : -12,
    );
    crack.lineBetween(
      stronger ? 12 : 8,
      stronger ? -10 : -4,
      stronger ? 46 : 28,
      stronger ? 6 : 4,
    );
    crack.lineBetween(
      stronger ? -8 : -5,
      stronger ? 34 : 24,
      stronger ? -38 : -24,
      stronger ? 52 : 34,
    );

    this.tweens.add({
      targets: crack,
      alpha: 0,
      scaleX: stronger ? 1.2 : 1.12,
      scaleY: stronger ? 1.16 : 1.08,
      duration: stronger ? 560 : 360,
      ease: "Sine.easeOut",
      onComplete: () => crack.destroy(),
    });
  }

  private playWhirlwindCancelCue(): void {
    this.playWallWardPulse("hold");

    const swirl = this.add
      .graphics()
      .setPosition(this.scale.width / 2, 250)
      .setDepth(4)
      .setAlpha(0.76);
    swirl.lineStyle(2, PALETTE_HEX.frost, 0.62);
    for (let radius = 32; radius <= 112; radius += 26) {
      swirl.strokeCircle(0, 0, radius);
    }
    swirl.lineStyle(3, UI_HEX.brass, 0.38);
    swirl.strokeEllipse(0, 0, 260, 76);
    this.tweens.add({
      targets: swirl,
      rotation: -Math.PI * 1.1,
      scaleX: 0.35,
      scaleY: 0.35,
      alpha: 0,
      duration: 680,
      ease: "Sine.easeInOut",
      onComplete: () => swirl.destroy(),
    });
  }

  private playGlassFishCorridorCue(): void {
    playSceneEventPulse(this, {
      kind: "bubble",
      color: 0xa7d2dd,
      x: this.scale.width * 0.64,
      y: 560,
      depth: 5,
      durationMs: 620,
      ringWidth: 360,
      ringHeight: 118,
      count: 9,
      alpha: 0.08,
      spreadX: 142,
      spreadY: 34,
    });
  }

  private playLanternMothThroneCue(): void {
    playSceneEventPulse(this, {
      kind: "mote",
      color: 0xffd080,
      x: this.scale.width * 0.15,
      y: 460,
      depth: 5,
      durationMs: 620,
      ringWidth: 300,
      ringHeight: 116,
      count: 8,
      alpha: 0.075,
      spreadX: 120,
      spreadY: 34,
    });
  }

  private playWispCatFlankCue(): void {
    playSceneEventPulse(this, {
      kind: "mist",
      color: 0x9fb69a,
      x: this.scale.width * 0.85,
      y: 500,
      depth: 5,
      durationMs: 620,
      ringWidth: 310,
      ringHeight: 118,
      count: 8,
      alpha: 0.07,
      spreadX: 124,
      spreadY: 34,
    });
  }

  private playBrassSongbirdHintCue(target: TextWordTarget): void {
    const songX = this.scale.width * 0.66;
    const songY = 470;
    playClaimLine(
      this,
      songX,
      songY,
      target.getAnchorX(),
      target.getAnchorY() - 8,
      { color: UI_HEX.brass, depth: 11, durationMs: 520 },
    );
    playBodyImpact(this, this.againText, {
      kind: "mote",
      color: UI_HEX.brass,
      offsetY: 4,
      depth: 11,
      ringRadius: 42,
      count: 8,
      durationMs: 430,
    });
  }

  private playTetherCordBindCue(): void {
    if (!this.quietLordContainer?.scene) return;
    playActorAttention(this, this.quietLordContainer, {
      tint: 0x9fcbd1,
      scale: 0.988,
      durationMs: 240,
    });
    playBodyImpact(this, this.quietLordContainer, {
      kind: "mote",
      color: 0x9fcbd1,
      offsetY: QUIET_LORD_HIT_Y,
      depth: 7,
      ringRadius: 54,
      count: 10,
      durationMs: 430,
    });
  }

  private playMasterKeyOpeningCue(): void {
    playSceneEventPulse(this, {
      kind: "mote",
      color: UI_HEX.brass,
      x: this.scale.width * 0.15,
      y: 500,
      depth: 5,
      durationMs: 560,
      ringWidth: 330,
      ringHeight: 126,
      count: 7,
      alpha: 0.07,
      spreadX: 128,
      spreadY: 38,
    });
  }

  /** UI-cohesion: every finale word target gets the legibility outline (TTT-style). */
  private makeWord(opts: TextWordTargetOptions): TextWordTarget {
    return new TextWordTarget({ outline: true, depth: 6, ...opts });
  }

  private registerActiveTarget(
    target: TextWordTarget,
    opts: { idleFloat?: boolean; idleIndex?: number } = {},
  ): void {
    const entryMs = 180;
    this.typingInput.register(target);
    this.activeTargets.push(target);
    target.playEntryWake({
      durationMs: entryMs,
      offsetY: 0,
    });
    if (opts.idleFloat) {
      const idleIndex = opts.idleIndex ?? 0;
      target.playIdleFloat({
        delayMs: entryMs + 120 + idleIndex * 70,
        dy: -2,
        durationMs: 1800 + idleIndex * 90,
      });
    }
  }

  private lordDuelWordPosition(
    index: number,
    total: number,
    y = 500,
  ): { x: number; y: number } {
    const cx = this.quietLordContainer?.x ?? this.scale.width / 2;

    if (total >= 3) {
      const lane = Math.max(0, Math.min(2, index));
      const offsets = [-360, 0, 360];
      return {
        x: cx + offsets[lane]!,
        y: y + (lane === 1 ? -44 : 18),
      };
    }

    if (total === 2) {
      return { x: cx + (index === 0 ? -250 : 250), y };
    }

    return { x: cx + (index % 2 === 0 ? 235 : -235), y };
  }

  private facetDefenseWordPosition(facet: Facet): { x: number; y: number } {
    const cx = this.facetSigil?.x ?? this.scale.width / 2;
    const cy = this.facetSigil?.y ?? 300;
    const offsets: Record<FacetId, { dx: number; dy: number }> = {
      cold: { dx: -260, dy: 210 },
      toll: { dx: 260, dy: 210 },
      armor: { dx: -230, dy: 165 },
      light: { dx: 230, dy: 165 },
      grief: { dx: 0, dy: 250 },
    };
    const offset = offsets[facet.id];
    return { x: cx + offset.dx, y: cy + offset.dy };
  }

  private facetClaimOrigin(): { x: number; y: number } {
    const sigil = this.facetSigil;
    if (!sigil?.scene) {
      return { x: this.scale.width / 2, y: 300 };
    }
    return { x: sigil.x, y: sigil.y };
  }

  private quietLordBodyTarget(): { x: number; y: number } {
    const lord = this.quietLordContainer;
    if (!lord?.scene) {
      return { x: this.scale.width / 2, y: QUIET_LORD_FOOT_Y };
    }
    return { x: lord.x, y: lord.y + QUIET_LORD_FOOT_Y };
  }

  private quietLordClaimOrigin(offsetX = 0, offsetY = QUIET_LORD_CLAIM_Y): { x: number; y: number } {
    const lord = this.quietLordContainer;
    if (!lord?.scene) {
      return { x: this.scale.width / 2 + offsetX, y: offsetY };
    }
    return { x: lord.x + offsetX, y: lord.y + offsetY };
  }

  private finalPhraseWordPosition(index: number): { x: number; y: number } {
    const cx = this.againText?.x ?? this.scale.width / 2;
    const cy = this.againText?.y ?? 430;
    const path = [
      // Physical stepping points on the rising courtyard path from Wren to
      // the scar. Keep the first word clear of Wren's silhouette so its trace
      // reads as a placed mark, not a second layer on the actor.
      { x: -330, y: 300 },
      { x: -190, y: 250 },
      { x: -60, y: 195 },
    ] as const;
    const point = path[index % path.length]!;
    return {
      x: cx + point.x,
      y: cy + point.y,
    };
  }

  /** Phase-2 boss words are attacks against the Quiet Lord, not free UI text. */
  private makeLordWord(
    opts: TextWordTargetOptions,
    fx: LordWordFxOptions = {},
  ): TextWordTarget {
    const originalOnClaim = opts.onClaim;
    const originalOnAdvance = opts.onAdvance;
    const originalOnComplete = opts.onComplete;
    const kind = fx.kind ?? "mist";
    const color = fx.color ?? (this.isForceDuel ? UI_HEX.ember : UI_HEX.brass);
    const claimColor = fx.claimColor ?? color;
    const sideOffset =
      fx.impactOffsetX ?? (opts.x - this.scale.width / 2) * 0.18;

    let target!: TextWordTarget;
    target = this.makeWord({
      ...opts,
      onClaim: (mods) => {
        const from = this.quietLordClaimOrigin(sideOffset);
        playClaimLine(
          this,
          from.x,
          from.y,
          opts.x,
          opts.y,
          { color: claimColor, depth: 6 },
        );
        originalOnClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, this.quietLordContainer, {
          kind,
          color,
          offsetX: fx.pulseOffsetX ?? sideOffset,
          offsetY: QUIET_LORD_HIT_Y,
          depth: 7,
          ringRadius: fx.ringRadius ?? 34,
          durationMs: 250,
        });
        originalOnAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        this.clearTargetAnchor(target);
        playBodyImpact(this, this.quietLordContainer, {
          kind,
          color,
          offsetX: sideOffset,
          offsetY: QUIET_LORD_HIT_Y,
          depth: 7,
          ringRadius: (fx.ringRadius ?? 42) + 18,
          count: 12,
          durationMs: 420,
        });
        originalOnComplete();
      },
    });

    this.trackTargetAnchor(
      target,
      attachWordBodyAnchor(
        this,
        this.quietLordContainer,
        () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
        {
          color: claimColor,
          alpha: 0.14,
          depth: 7,
          sourceOffsetX: sideOffset,
          sourceOffsetY: 490,
          targetOffsetY: 24,
        },
      ),
    );
    return target;
  }

  /** Hit-window words come from a local opening, then strike the Lord. */
  private makeWindowStrikeWord(
    opts: TextWordTargetOptions,
    fx: WindowStrikeWordFxOptions,
  ): TextWordTarget {
    const originalOnClaim = opts.onClaim;
    const originalOnAdvance = opts.onAdvance;
    const originalOnComplete = opts.onComplete;
    const sideOffset =
      fx.impactOffsetX ?? (opts.x - this.scale.width / 2) * 0.18;
    const sourceAnchor = this.add
      .container(fx.sourceX, fx.sourceY)
      .setDepth(5)
      .setAlpha(0);

    let target!: TextWordTarget;
    target = this.makeWord({
      ...opts,
      onClaim: (mods) => {
        playClaimLine(
          this,
          sourceAnchor.x,
          sourceAnchor.y,
          target.getAnchorX(),
          target.getAnchorY(),
          { color: fx.color, depth: 6, durationMs: 420 },
        );
        originalOnClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        if (sourceAnchor.scene) {
          playBodyTypePulse(this, sourceAnchor, {
            kind: fx.kind,
            color: fx.color,
            depth: 6,
            ringRadius: fx.ringRadius ?? 36,
            durationMs: 240,
          });
        }
        originalOnAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        const hit = this.quietLordClaimOrigin(sideOffset, QUIET_LORD_HIT_Y);
        this.clearTargetAnchor(target);
        playClaimLine(
          this,
          target.getAnchorX(),
          target.getAnchorY() - 6,
          hit.x,
          hit.y,
          { color: fx.color, depth: 6, durationMs: 360 },
        );
        playBodyImpact(this, this.quietLordContainer, {
          kind: fx.kind,
          color: fx.color,
          offsetX: sideOffset,
          offsetY: QUIET_LORD_HIT_Y,
          depth: 7,
          ringRadius: (fx.ringRadius ?? 40) + 18,
          count: 12,
          durationMs: 420,
        });
        originalOnComplete();
      },
    });

    const anchor = attachWordBodyAnchor(
      this,
      sourceAnchor,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: fx.color,
        alpha: 0.15,
        depth: 6,
        targetOffsetY: 24,
      },
    );
    this.trackTargetAnchor(target, {
      update: anchor.update,
      destroy: () => {
        anchor.destroy();
        if (sourceAnchor.scene) sourceAnchor.destroy();
      },
    });
    return target;
  }

  /** Whirlwind defense belongs to the visible storm, not the Quiet Lord body. */
  private makeWhirlwindDefenseWord(
    opts: TextWordTargetOptions,
    swirl: Phaser.GameObjects.Graphics,
  ): TextWordTarget {
    const originalOnClaim = opts.onClaim;
    const originalOnAdvance = opts.onAdvance;
    const originalOnComplete = opts.onComplete;
    const frost = PALETTE_HEX.frost;

    let target!: TextWordTarget;
    target = this.makeWord({
      ...opts,
      onClaim: (mods) => {
        const from = this.wrenDefenderClaimOrigin();
        playClaimLine(
          this,
          from.x,
          from.y,
          opts.x,
          opts.y,
          { color: frost, depth: 6, durationMs: 420 },
        );
        originalOnClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        if (swirl.scene) {
          playBodyTypePulse(this, swirl, {
            kind: "snow",
            color: frost,
            depth: 6,
            ringRadius: 42,
            durationMs: 240,
          });
        }
        originalOnAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        this.clearTargetAnchor(target);
        if (swirl.scene) {
          playClaimLine(
            this,
            target.getAnchorX(),
            target.getAnchorY() - 6,
            swirl.x,
            swirl.y,
            { color: frost, depth: 6, durationMs: 360 },
          );
          playBodyImpact(this, swirl, {
            kind: "snow",
            color: frost,
            depth: 6,
            ringRadius: 72,
            count: 14,
            durationMs: 440,
          });
        }
        this.playWallWardPulse("hold");
        originalOnComplete();
      },
    });

    this.trackTargetAnchor(
      target,
      attachWordBodyAnchor(
        this,
        swirl,
        () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
        {
          color: frost,
          alpha: 0.15,
          depth: 6,
          targetOffsetY: 24,
        },
      ),
    );
    return target;
  }

  /** A short-lived ground mark lets each final phrase word read as part of the courtyard. */
  private createFinalPhraseWordTrace(
    x: number,
    y: number,
    word: string,
  ): FinalPhraseWordTrace {
    const halfWidth = Math.max(68, Math.min(126, word.length * 16 + 28));
    const floorY = 30;
    const trace = this.add.container(x, y).setDepth(5).setAlpha(0).setScale(0.96);
    const paving = this.add.graphics();
    const fragments = this.add.graphics().setAlpha(0.64);

    paving.fillStyle(0x0b0a0d, 0.34);
    paving.fillPoints(
      [
        { x: -halfWidth + 8, y: floorY + 18 },
        { x: -halfWidth + 26, y: floorY + 2 },
        { x: -halfWidth / 3, y: floorY - 7 },
        { x: halfWidth - 18, y: floorY + 1 },
        { x: halfWidth + 4, y: floorY + 17 },
        { x: halfWidth - 14, y: floorY + 29 },
        { x: -halfWidth / 2, y: floorY + 34 },
        { x: -halfWidth + 18, y: floorY + 29 },
      ],
      true,
    );
    paving.fillStyle(0x2a2427, 0.78);
    paving.fillPoints(
      [
        { x: -halfWidth + 4, y: floorY + 10 },
        { x: -halfWidth + 26, y: floorY - 7 },
        { x: -halfWidth / 4, y: floorY - 14 },
        { x: halfWidth - 22, y: floorY - 6 },
        { x: halfWidth - 3, y: floorY + 10 },
        { x: halfWidth - 20, y: floorY + 20 },
        { x: -halfWidth / 2, y: floorY + 25 },
        { x: -halfWidth + 18, y: floorY + 21 },
      ],
      true,
    );
    paving.fillStyle(0x3a3030, 0.38);
    paving.fillPoints(
      [
        { x: -halfWidth + 30, y: floorY - 4 },
        { x: -halfWidth / 3, y: floorY - 11 },
        { x: -halfWidth / 2 + 9, y: floorY + 5 },
        { x: -halfWidth + 35, y: floorY + 11 },
      ],
      true,
    );
    paving.lineStyle(1.5, 0x100d12, 0.76);
    paving.beginPath();
    paving.moveTo(-halfWidth + 20, floorY + 13);
    paving.lineTo(-halfWidth / 2 + 2, floorY + 2);
    paving.lineTo(-halfWidth / 5, floorY + 12);
    paving.lineTo(halfWidth / 7, floorY + 1);
    paving.lineTo(halfWidth / 2, floorY + 11);
    paving.lineTo(halfWidth - 20, floorY + 3);
    paving.strokePath();
    paving.beginPath();
    paving.moveTo(-halfWidth / 4, floorY + 12);
    paving.lineTo(-halfWidth / 7, floorY + 28);
    paving.lineTo(halfWidth / 12, floorY + 20);
    paving.lineTo(halfWidth / 6, floorY + 32);
    paving.strokePath();
    paving.lineStyle(1, UI_HEX.brass, 0.16);
    paving.lineBetween(-halfWidth + 32, floorY - 1, -halfWidth / 3, floorY - 7);
    paving.lineBetween(halfWidth / 3, floorY + 2, halfWidth - 24, floorY + 8);

    fragments.fillStyle(0x120d15, 0.62);
    fragments.fillTriangle(-halfWidth - 9, floorY + 14, -halfWidth + 1, floorY + 10, -halfWidth + 4, floorY + 19);
    fragments.fillTriangle(halfWidth + 6, floorY + 17, halfWidth + 15, floorY + 10, halfWidth + 19, floorY + 21);
    fragments.fillStyle(PALETTE_HEX.ember, 0.38);
    fragments.fillCircle(-halfWidth / 3, floorY + 23, 2.2);
    fragments.fillCircle(halfWidth / 2, floorY + 18, 1.8);
    fragments.fillStyle(0xd4b8ff, 0.22);
    fragments.fillCircle(-halfWidth / 7, floorY + 5, 1.6);
    fragments.fillCircle(halfWidth / 5, floorY + 26, 1.5);
    trace.add([paving, fragments]);

    this.tweens.add({
      targets: trace,
      alpha: 0.88,
      scale: 1,
      duration: 220,
      ease: "Sine.easeOut",
    });

    let dissolved = false;
    const pulse = (color: number, radius: number, durationMs: number): void => {
      if (dissolved || !trace.scene) return;
      playBodyTypePulse(this, trace, {
        kind: "ember",
        color,
        offsetY: floorY + 10,
        depth: 6,
        ringRadius: radius,
        durationMs,
      });
      this.tweens.add({
        targets: fragments,
        alpha: { from: 0.64, to: 0.96 },
        duration: Math.max(120, durationMs - 30),
        yoyo: true,
        ease: "Sine.easeOut",
      });
    };

    return {
      prop: trace,
      claim: () => {
        pulse(UI_HEX.brass, Math.min(42, halfWidth * 0.38), 260);
        this.tweens.add({
          targets: trace,
          scaleX: { from: 1, to: 1.025 },
          scaleY: { from: 1, to: 1.012 },
          duration: 160,
          yoyo: true,
          ease: "Sine.easeOut",
        });
      },
      advance: () => pulse(0xd4b8ff, Math.min(34, halfWidth * 0.3), 210),
      dissolve: () => {
        if (dissolved || !trace.scene) return;
        dissolved = true;
        playBodyImpact(this, trace, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          offsetY: floorY + 10,
          depth: 6,
          ringRadius: Math.min(44, halfWidth * 0.42),
          count: 6,
          durationMs: 280,
        });
        this.tweens.add({
          targets: trace,
          alpha: 0,
          scaleX: 0.9,
          scaleY: 0.82,
          y: trace.y + 8,
          duration: 240,
          ease: "Sine.easeIn",
          onComplete: () => trace.destroy(),
        });
      },
    };
  }

  /** Final phrase words rebuild the revealed `Again`, rather than floating alone. */
  private makeFinalPhraseWord(opts: TextWordTargetOptions): TextWordTarget {
    const originalOnClaim = opts.onClaim;
    const originalOnAdvance = opts.onAdvance;
    const originalOnComplete = opts.onComplete;
    const phraseColor = 0xd4b8ff;
    const trace = this.createFinalPhraseWordTrace(opts.x, opts.y, opts.word);

    let target!: TextWordTarget;
    target = this.makeWord({
      ...opts,
      onClaim: (mods) => {
        const from = this.wrenDefenderClaimOrigin();
        playClaimLine(
          this,
          from.x,
          from.y,
          trace.prop.x,
          trace.prop.y + 40,
          { color: phraseColor, depth: 8, durationMs: 440 },
        );
        trace.claim();
        this.pulseWrenDefender("hold");
        originalOnClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        trace.advance();
        playBodyTypePulse(this, this.againText, {
          kind: "mote",
          color: phraseColor,
          offsetY: 4,
          depth: 11,
          ringRadius: 30,
          durationMs: 240,
        });
        originalOnAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        this.clearTargetAnchor(target);
        playClaimLine(
          this,
          trace.prop.x,
          trace.prop.y + 40,
          this.againText.x,
          this.againText.y + 4,
          { color: phraseColor, depth: 8, durationMs: 300 },
        );
        trace.dissolve();
        playBodyImpact(this, this.againText, {
          kind: "mote",
          color: phraseColor,
          offsetY: 4,
          depth: 11,
          ringRadius: 54,
          count: 10,
          durationMs: 430,
        });
        this.pulseWrenDefender("clean");
        originalOnComplete();
      },
    });

    this.trackTargetAnchor(
      target,
      attachWordBodyAnchor(
        this,
        this.againText,
        () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
        {
          color: phraseColor,
          alpha: 0.15,
          depth: 9,
          sourceOffsetY: 22,
          targetOffsetY: 24,
        },
      ),
    );
    return target;
  }

  private trackTargetAnchor(
    target: TextWordTarget,
    anchor: WordBodyAnchorHandle,
  ): void {
    this.clearTargetAnchor(target);
    this.targetAnchors.set(target, anchor);
  }

  private clearTargetAnchor(target: TextWordTarget): void {
    this.targetAnchors.get(target)?.destroy();
    this.targetAnchors.delete(target);
  }

  private clearTargetAnchors(): void {
    for (const anchor of this.targetAnchors.values()) anchor.destroy();
    this.targetAnchors.clear();
  }

  private clearActiveTargets(): void {
    for (const t of this.activeTargets) {
      this.clearTargetAnchor(t);
      this.typingInput.unregister(t);
      t.destroy();
    }
    this.activeTargets = [];
  }

  // ─── HUD ────────────────────────────────────────────────────────────────────

  private drawWallWard(): void {
    this.wallWard?.destroy();

    const ward = this.add
      .container(WALL_WARD.x, WALL_WARD.y)
      .setDepth(2)
      .setAlpha(0.76);
    const base = this.add.graphics();
    base.fillStyle(0x15100d, 0.28);
    base.fillEllipse(0, 23, WALL_WARD.width * 0.9, 28);
    base.lineStyle(1, 0x8b6ad8, 0.18);
    base.lineBetween(-WALL_WARD.width / 2 + 116, 14, WALL_WARD.width / 2 - 116, 14);
    base.lineStyle(2, UI_HEX.brass, 0.22);
    const arcHalf = WALL_WARD.width * 0.36;
    let previousX = -arcHalf;
    let previousY = 18;
    for (let step = 1; step <= 24; step++) {
      const t = -1 + (step / 24) * 2;
      const nextX = t * arcHalf;
      const nextY = 14 + Math.abs(t) * 12;
      base.lineBetween(previousX, previousY, nextX, nextY);
      previousX = nextX;
      previousY = nextY;
    }
    base.lineStyle(1, 0x8b6ad8, 0.13);
    base.lineBetween(-arcHalf + 28, 26, -arcHalf - 48, 38);
    base.lineBetween(arcHalf - 28, 26, arcHalf + 48, 38);

    for (let i = -4; i <= 4; i++) {
      const tickX = i * 92;
      base.lineStyle(1, UI_HEX.brass, i === 0 ? 0.34 : 0.2);
      base.lineBetween(tickX, 5, tickX, 23);
      if (Math.abs(i) <= 2) {
        base.fillStyle(0x8b6ad8, i === 0 ? 0.16 : 0.09);
        base.fillCircle(tickX, 14, i === 0 ? 5 : 3);
      }
    }

    ward.add(base);
    this.wallWard = ward;
    this.redrawWallWardCandles();
  }

  private redrawWallWardCandles(): void {
    const ward = this.wallWard;
    if (!ward?.scene) return;
    const ratio = Math.max(0, Math.min(1, this.candles / Math.max(1, WAVE_CANDLES)));
    ward.setAlpha(0.28 + 0.5 * ratio);
  }

  private playWallWardPulse(
    mode: "arrival" | "wave" | "breach" | "clean" | "hold",
  ): void {
    if (!this.wallWard?.active) return;

    const color = mode === "breach"
      ? 0xb34b45
      : mode === "clean"
        ? 0xf5e3a2
        : mode === "arrival"
          ? 0x8b6ad8
          : UI_HEX.brass;
    const impactKind: AmbientKind = mode === "breach" ? "ash" : "mote";

    pulseUiObject(this, this.wallWard, {
      scale: mode === "breach" ? 1.055 : 1.025,
      durationMs: mode === "breach" ? 320 : 240,
    });
    this.pulseWrenDefender(mode);
    playSceneEventPulse(this, {
      kind: impactKind,
      color,
      x: WALL_WARD.x,
      y: WALL_WARD.y,
      depth: 6,
      durationMs: mode === "breach" ? 580 : 460,
      ringWidth: mode === "breach" ? WALL_WARD.width * 0.88 : WALL_WARD.width * 0.72,
      ringHeight: mode === "breach" ? 58 : 34,
      count: mode === "breach" ? 12 : 8,
      alpha: mode === "breach" ? 0.12 : 0.075,
      spreadX: WALL_WARD.width * 0.32,
      spreadY: mode === "breach" ? 42 : 28,
    });
  }

  private dismissWallWard(durationMs = 520): void {
    const ward = this.wallWard;
    if (!ward?.active) return;
    this.wallWard = undefined;
    this.tweens.killTweensOf(ward);
    this.tweens.add({
      targets: ward,
      alpha: 0,
      scaleX: 1.08,
      scaleY: 1.16,
      duration: durationMs,
      ease: "Sine.easeIn",
      onComplete: () => ward.destroy(),
    });
    // Keep Wren visible facing the Quiet Lord through Phases 2–3 instead of
    // vanishing when the Phase 1 wall drops.
    if (this.wrenDefender?.scene) {
      this.tweens.add({
        targets: this.wrenDefender,
        x: 620,
        y: WALL_WARD.y,
        duration: Math.max(260, durationMs),
        ease: "Sine.easeInOut",
      });
    } else {
      this.drawWrenDefender(620, WALL_WARD.y, 6);
    }
  }

  private drawWrenDefender(
    x: number = WALL_WARD.x,
    y: number = WALL_WARD.y,
    depth: number = 1.8,
  ): void {
    this.dismissWrenDefender(0);

    const c = this.add
      .container(x, y)
      .setDepth(depth)
      .setAlpha(0);
    c.add(addLocalGroundShadow(this, 122, 22, { y: 5, alpha: 0.34 }));

    const sprite = makeWrenSprite(this);
    const displayHeight = 204;
    const scale = displayHeight / sprite.height;
    sprite.setScale(scale);
    setWrenAmbientTint(sprite, 0xd8d0dc);
    c.add(sprite);

    this.wrenDefender = c;
    this.wrenDefenderSprite = sprite;

    stageContainerEntrance(this, c, {
      breathDy: -3,
      breathMs: 2400,
    });
    addContainerWake(this, c, {
      kind: "ash",
      intervalMs: 420,
      spreadX: 42,
      spreadY: 8,
      alpha: 0.12,
      size: 3,
      driftX: 58,
      driftY: -42,
      durationMs: 1100,
      depth: 4,
      offsetY: -72,
    });
  }

  private pulseWrenDefender(mode: "arrival" | "wave" | "breach" | "clean" | "hold"): void {
    const defender = this.wrenDefender;
    if (!defender?.scene) return;
    if (mode === "breach") {
      if (this.wrenDefenderSprite?.scene) {
        playWrenHurt(this.wrenDefenderSprite, { knockX: 0 });
      }
      playBodyImpact(this, defender, {
        kind: "ash",
        color: 0xb34b45,
        offsetY: -88,
        depth: 7,
        ringRadius: 34,
        count: 8,
        durationMs: 420,
      });
      return;
    }
    playActorAttention(this, defender, {
      scale: mode === "clean" ? 1.028 : 1.015,
      durationMs: mode === "clean" ? 260 : 190,
    });
  }

  private wrenDefenderClaimOrigin(): { x: number; y: number } {
    const defender = this.wrenDefender;
    if (!defender?.scene) {
      return { x: this.scale.width / 2, y: this.scale.height - 250 };
    }
    return { x: defender.x, y: defender.y - 112 };
  }

  private dismissWrenDefender(durationMs = 420): void {
    const defender = this.wrenDefender;
    this.wrenDefender = undefined;
    this.wrenDefenderSprite = undefined;
    if (!defender?.scene) return;
    this.tweens.killTweensOf(defender);
    if (durationMs <= 0) {
      defender.destroy();
      return;
    }
    this.tweens.add({
      targets: defender,
      alpha: 0,
      y: defender.y + 18,
      duration: durationMs,
      ease: "Sine.easeIn",
      onComplete: () => defender.destroy(),
    });
  }

  private redrawCandles(): void {
    const previous = this.drawnCandles;
    this.candleGroup.removeAll(true);
    const hasArt = this.textures.exists(UI_TEXTURES.hudCandle);
    for (let i = 0; i < WAVE_CANDLES; i++) {
      const lit = i < this.candles;
      const x = (i - (WAVE_CANDLES - 1) / 2) * (hasArt ? 46 : 26);
      if (hasArt) {
        if (lit) {
          const glow = this.add.graphics();
          glow.fillStyle(0xf6c25b, 0.28);
          glow.fillCircle(x, -14, 22);
          this.candleGroup.add(glow);
        }
        const img = this.add.image(x, 18, UI_TEXTURES.hudCandle).setOrigin(0.5, 1);
        img.setScale(48 / Math.max(1, img.height));
        if (!lit) {
          img.setTint(0x524942).setAlpha(0.4);
        }
        this.candleGroup.add(img);
      } else {
        const g = this.add.graphics();
        // Candle body
        g.fillStyle(0xe8dcb5, 1);
        g.fillRect(x - 4, -10, 8, 28);
        // Wick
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
    this.redrawWallWardCandles();
  }

  private stageFinaleMeterObject(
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

  private stageWallAllies(satchel: readonly string[]): void {
    const siblingKey =
      this.store.get().wrenGender === "girl" && this.textures.exists("finale-ally-magnus")
        ? "finale-ally-magnus"
        : "finale-ally-sibling";
    const specs: Array<{ id: string; key: string; required: boolean; x: number; y: number; h: number }> = [
      { id: "sibling", key: siblingKey, required: true, x: 140, y: 862, h: 148 },
      { id: "huntress", key: "finale-ally-huntress", required: satchel.includes("hunters-horn"), x: 245, y: 838, h: 162 },
      { id: "olin", key: "finale-ally-olin", required: satchel.includes("quiet-chant"), x: 358, y: 856, h: 154 },
      { id: "aurland", key: "finale-ally-aurland", required: satchel.includes("king-aurland") || satchel.includes("trident-token"), x: 472, y: 830, h: 168 },
      { id: "forn", key: "finale-ally-forn", required: satchel.includes("bellows-hammer"), x: 1446, y: 836, h: 164 },
      { id: "etta", key: "finale-ally-etta", required: satchel.includes("ettas-ledger"), x: 1568, y: 858, h: 148 },
      { id: "ghost-king", key: "finale-ally-ghost-king", required: satchel.includes("ghost-kings-promise"), x: 1696, y: 826, h: 184 },
    ];
    for (const s of specs) {
      if (!s.required || !this.textures.exists(s.key)) continue;
      const shadow = addLocalGroundShadow(this, s.id === "ghost-king" ? 116 : 92, 18, {
        x: s.x,
        y: s.y + 4,
        alpha: s.id === "ghost-king" ? 0.24 : 0.34,
      }).setDepth(1.3);
      shadow.setAlpha(0);
      this.tweens.add({
        targets: shadow,
        alpha: s.id === "ghost-king" ? 0.24 : 0.34,
        duration: 750,
        ease: "Sine.easeOut",
      });
      const img = this.add.image(s.x, s.y, s.key).setOrigin(0.5, 1).setDepth(1.5).setAlpha(0);
      img.setScale(s.h / img.height);
      const targetAlpha =
        s.id === "etta" ? 0.85 : s.id === "ghost-king" ? 0.82 : 0.92;
      if (s.id === "etta") {
        img.setTint(0xd8c89c);
      } else if (s.id === "ghost-king") {
        img.setTint(0x9ebec8);
      } else {
        img.setTint(0xbeb4cc);
      }
      if (s.x > this.scale.width / 2) img.setFlipX(true);
      this.allySprites.set(s.id, img);
      this.tweens.add({ targets: img, alpha: targetAlpha, duration: 750, ease: "Sine.easeOut" });
      addIdleBreath(this, img, { dy: -2.5, durationMs: 2200 + Math.random() * 600 });
    }
  }

  private pulseAlly(id: string, tint: number = UI_HEX.brass): void {
    const sprite = this.allySprites.get(id);
    if (sprite?.scene) {
      playActorAttention(this, sprite, { tint, scale: 1.07, durationMs: 280 });
    }
  }

  /** Snuff one candle — a Phase-1 breach or a fumbled Phase-2 counter. */
  private loseCandle(): void {
    if (this.runOver) return;
    const satchel = this.effectiveSatchel();
    // Smith Forn (bellows-hammer) reinforces Holdfast's wall once against a breach.
    if (satchel.includes("bellows-hammer") && !this.fornWardUsed) {
      this.fornWardUsed = true;
      this.pulseAlly("forn", 0xf2a65a);
      this.playWallWardPulse("hold");
      this.band.showNotice("Smith Forn braces the wall — candle spared!", {
        label: "forn",
        itemId: "bellows-hammer",
        durationMs: 2100,
      });
      return;
    }

    this.candles = candleAfterHit(this.candles);
    playCandleSnuff();
    this.redrawCandles();
    this.playWallWardPulse("breach");

    // King Aurland / Trident-Token surges once with a tide that relights one candle.
    if (
      this.candles === 1 &&
      !this.aurlandSurgeUsed &&
      (satchel.includes("king-aurland") || satchel.includes("trident-token"))
    ) {
      this.aurlandSurgeUsed = true;
      this.candles = candleAfterCleanWave(this.candles, WAVE_CANDLES);
      playCandleRelight();
      this.redrawCandles();
      this.pulseAlly("aurland", 0x6fc9ff);
      this.playWallWardPulse("clean");
      this.setNarrator("“Holdfast endures! The tide answers my oath.”", "Aurland");
      this.band.showNotice("King Aurland's tide relights a candle!", {
        label: "aurland",
        itemId: "king-aurland",
        durationMs: 2400,
      });
      return;
    }

    if (this.candles <= 0) {
      this.runLossEnding();
    }
  }

  /** A Phase-1 enemy reached the wall undefeated — it breaks through, costs a
   *  candle, and leaves the board (so the wave can still clear). Marked
   *  `defeated` only to take it off the board: no chime/burst (it wasn't a
   *  kill), and the realms' hit cue (shake + thud + edge vignette) fires. */
  private breachEnemy(enemy: Enemy): void {
    if (enemy.defeated || this.runOver) return;
    enemy.defeated = true;
    enemy.advanceTween?.stop();
    enemy.advanceTween = null;
    enemy.arrivalTimer?.remove(false);
    enemy.arrivalTimer = null;
    enemy.wordAnchor?.destroy();
    enemy.wordAnchor = null;
    this.stopFinaleEnemyMotion(enemy);
    if (enemy.target) {
      this.typingInput.unregister(enemy.target);
      const idx = this.activeTargets.indexOf(enemy.target);
      if (idx >= 0) this.activeTargets.splice(idx, 1);
      enemy.target.destroy();
      enemy.target = null;
    }
    playCameraShake(this, 180, 0.006);
    playDamageThud();
    flashDamageVignette(this);
    const wake = finaleWakeForRealm(enemy.realmId);
    playBodyImpact(this, enemy.graphic, {
      kind: wake.kind,
      color: wake.color,
      offsetX: enemy.body.x,
      offsetY: enemy.body.y + 34,
      depth: 48,
      ringRadius: 58,
    });
    this.tweens.add({
      targets: enemy.graphic,
      alpha: 0,
      duration: 250,
      onComplete: () => enemy.graphic.destroy(),
    });
    this.waveCandleLost = true;
    this.loseCandle();
  }

  /** The candles are out — the canon loss ending (§5.5.11). The Lord still
   *  whispers "Again."; Runa closes with "we begin again, then." A losing run
   *  is its own ending, not a game-over: we return to the hub with all realm
   *  progress + the satchel intact so the finale can be re-entered, and the
   *  great-battle realm is deliberately NOT marked cleared. */
  private runLossEnding(): void {
    if (this.runOver) return;
    this.runOver = true;
    // Sever the in-flight phase flow: cancel every pending timer, drop all live
    // targets, and stop listening for keystrokes.
    this.time.removeAllEvents();
    this.band.clearNotice();
    this.clearActiveTargets();
    this.dismissWallWard(760);
    this.input.keyboard?.off("keydown", this.onKeyDown, this);
    this.ambientHandle?.stop();

    playCameraShake(this, 260, 0.008);
    const dim = this.add.graphics().setDepth(40).setAlpha(0);
    dim.fillStyle(0x05050a, 1);
    dim.fillRect(0, 0, this.scale.width, this.scale.height);
    this.tweens.add({ targets: dim, alpha: 0.55, duration: 900, ease: "Sine.easeIn" });

    // His word lands. On a loss the period is simply there (his victory); the
    // triumphant period click-in is the WIN seal, saved for the Phase-3 rebuild.
    this.time.delayedCall(700, () => {
      const parent = this.againText?.parentContainer;
      const x = this.againText?.scene
        ? (parent ? parent.x + this.againText.x : this.againText.x)
        : this.scale.width / 2;
      const y = this.againText?.scene
        ? (parent ? parent.y + this.againText.y : this.againText.y)
        : this.scale.height / 2 - 40;
      flashQuietLordFragment(this, { text: "Again.", durationMs: 2600, x, y });
    });
    this.time.delayedCall(2600, () =>
      this.narration.say("finale_loss_we_begin_again"),
    );
    this.time.delayedCall(7000, () => {
      this.cameras.main.fadeOut(1200, 0, 0, 0);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => this.scene.start("PortalChamberScene", {
          store: this.store,
          arrival: "great-battle",
        }),
      );
    });
  }

  // ─── PHASE 1 — The Wall ─────────────────────────────────────────────────────

  private startPhase1(): void {
    this.narration.say("finale_phase1_arrival");
    playSceneEventPulse(this, {
      kind: "ash",
      color: 0xc9a14a,
      x: WALL_WARD.x,
      y: WALL_WARD.y + 18,
      ringWidth: WALL_WARD.width * 0.76,
      ringHeight: 34,
      count: 10,
      alpha: 0.075,
      spreadX: WALL_WARD.width * 0.32,
      spreadY: 24,
    });
    this.playWallWardPulse("arrival");

    // Build wave queue from cleared realms
    this.waveQueue = [];
    const state = this.store.get();
    for (const waveDef of WAVE_DEFS) {
      if (state.realms[waveDef.realmId]?.cleared) {
        this.waveQueue.push(waveDef);
      }
    }
    if (this.devWaveRealmId) {
      this.waveQueue = this.waveQueue.filter(
        (waveDef) => waveDef.realmId === this.devWaveRealmId,
      );
    }

    // §5.5.11 — Zero allies: Walked Alone tone — no chorus, quiet music
    if (this.waveQueue.length === 0) {
      this.narration.say("finale_phase1_walked_alone");
      this.time.delayedCall(2000, () => this.transitionToPhase2());
      return;
    }

    // §5.5.11 — Firefly Drift: dusk becomes dawn — all enemy words render brighter
    if (this.effectiveSatchel().includes("firefly-lantern")) {
      // Lay a very subtle warm-light overlay; individual enemy targets will use
      // brighter color (handled in spawnEnemy via this flag)
      const dawnLight = this.add.graphics().setDepth(1);
      dawnLight.fillStyle(0xfff4c0, 0.06);
      dawnLight.fillRect(0, 0, this.scale.width, this.scale.height);
      this.time.delayedCall(900, () => {
        this.playFireflyLanternCue();
        this.showRelicNotice("finale_ally_firefly_lantern", "lantern");
      });
    }

    // §5.5.11 — Untethered Wind narration cue
    if (this.effectiveSatchel().includes("untethered-wind")) {
      this.time.delayedCall(400, () => {
        this.playUntetheredWindCue();
        this.showRelicNotice("finale_ally_untethered_wind", "wind");
      });
    }

    this.time.delayedCall(FINALE_FIRST_WAVE_DELAY_MS, () => this.runNextWave());
  }

  private runNextWave(): void {
    if (this.runOver) return;
    const satchel = this.effectiveSatchel();

    if (this.waveQueue.length === 0) {
      // All waves done
      this.time.delayedCall(1000, () => {
        this.narration.say("finale_phase1_lord_arrives");
        this.time.delayedCall(1800, () => this.transitionToPhase2());
      });
      return;
    }

    const waveDef = this.waveQueue.shift()!;
    this.currentWaveIdx += 1;

    // Reset per-wave ally state
    // §5.5.11 — shrine-token: each new wave gets a fresh forgiveness slot
    this.shrineTokenForgivenThisWave = false;
    // Fail state: track whether this wave costs a candle, for the clean-wave
    // relight in onWaveCleared.
    this.waveCandleLost = false;

    this.setNarrator(`The ${waveDef.label} pour over the wall.`);
    this.band.setObjective("Hold the wall: clear the realm echoes before candles fall.");
    playSceneEventPulse(this, {
      kind: "ash",
      color: 0xc9a14a,
      x: WALL_WARD.x,
      y: WALL_WARD.y - 24,
      ringWidth: WALL_WARD.width * 0.6,
      ringHeight: 64,
      count: 10,
      alpha: 0.075,
      spreadX: WALL_WARD.width * 0.28,
      spreadY: 28,
    });
    this.playWallWardPulse("wave");

    const hasEtta = satchel.includes("ettas-ledger");
    const hasGhostKing = satchel.includes("ghost-kings-promise");
    const enemyCount = hasEtta || hasGhostKing ? 4 : 3;

    const useWrench = satchel.includes("sabotage-wrench");
    const bankPool = useWrench
      ? [...(waveDef.bank as readonly string[])].sort((a, b) => a.length - b.length).slice(0, Math.max(8, Math.ceil(waveDef.bank.length * 0.45)))
      : (waveDef.bank as readonly string[]);
    const words = pickPrefixFreeWords(
      bankPool,
      enemyCount,
      this.store.get().keyStats,
    );

    if (useWrench && !this.sabotageWrenchWaveNoticed) {
      this.sabotageWrenchWaveNoticed = true;
      this.time.delayedCall(360, () => {
        if (this.runOver) return;
        this.playSabotageWrenchWaveCue();
        this.showRelicNotice("finale_relic_sabotage_wrench_wave", "wrench");
      });
    }

    const baseXs = this.waveSpawnXs(waveDef);
    const xPositions = enemyCount === 4
      ? [0.18, 0.39, 0.62, 0.84].map((r) => this.scale.width * r)
      : baseXs;

    for (let i = 0; i < enemyCount; i++) {
      this.spawnEnemy(waveDef, xPositions[i]!, words[i]!, this.currentWaveIdx);
    }

    // Old Olin (quiet-chant): tolls a calm bell that briefly freezes this wave's advance.
    if (satchel.includes("quiet-chant")) {
      this.time.delayedCall(900, () => {
        if (this.runOver) return;
        const active = this.enemies.filter((e) => e.waveIdx === this.currentWaveIdx && !e.defeated && e.advanceTween);
        if (active.length === 0) return;
        playBellToll();
        this.pulseAlly("olin", 0x9cd8e8);
        this.band.showNotice("Old Olin's bell stills the tide for a breath.", {
          label: "olin",
          itemId: "quiet-chant",
          durationMs: 1800,
        });
        for (const e of active) {
          e.advanceTween?.pause();
          this.time.delayedCall(1800, () => {
            if (!e.defeated && !this.runOver) e.advanceTween?.resume();
          });
        }
      });
    }

    // §5.5.11 — Sigrid (hunters-horn): pause one live enemy's advance tween for 2.0s.
    if (satchel.includes("hunters-horn")) {
      this.time.delayedCall(1200, () => this.applyHuntersHornInterrupt());
    }

    // Cap auto-kills to at most 1 per wave so Wren always fights ≥3 enemies.
    if (hasEtta && hasGhostKing) {
      if (this.currentWaveIdx % 2 === 0) {
        this.time.delayedCall(2200, () => {
          this.pulseAlly("etta", PALETTE_HEX.brass);
          this.applyEttasLedgerAutoComplete();
        });
      } else {
        this.time.delayedCall(1800, () => {
          this.pulseAlly("ghost-king", 0x9fe0c2);
          this.applyGhostKingIntercept();
        });
      }
    } else if (hasEtta) {
      this.time.delayedCall(2200, () => {
        this.pulseAlly("etta", PALETTE_HEX.brass);
        this.applyEttasLedgerAutoComplete();
      });
    } else if (hasGhostKing) {
      this.time.delayedCall(1800, () => {
        this.pulseAlly("ghost-king", 0x9fe0c2);
        this.applyGhostKingIntercept();
      });
    }

    this.watchForWaveClear(waveDef);
  }

  private waveSpawnXs(waveDef: WaveDef): number[] {
    if (waveDef.realmId === "winter-mountain") {
      // Wolves are broad enough that the default center lane covers Wren.
      // Keep the three-target wave, but make the pack pour around the ward.
      return [0.22, 0.64, 0.84].map((ratio) => this.scale.width * ratio);
    }

    return [0.25, 0.5, 0.75].map((ratio) => this.scale.width * ratio);
  }

  // §5.5.11 — hunters-horn: pause one live enemy's advance tween for 2.0s with pulse
  private applyHuntersHornInterrupt(): void {
    const waveEnemies = this.enemies.filter(
      (e) => e.waveIdx === this.currentWaveIdx && !e.defeated,
    );
    if (waveEnemies.length === 0) return;
    const target = waveEnemies[Math.floor(Math.random() * waveEnemies.length)]!;
    this.pulseAlly("huntress", PALETTE_HEX.brass);
    this.showRelicNotice("finale_ally_hunters_horn", "horn");
    playBodyImpact(this, target.graphic, {
      kind: "ash",
      color: PALETTE_HEX.brass,
      offsetX: target.body.x,
      offsetY: target.body.y - 16,
      depth: 48,
      ringRadius: 42,
      count: 8,
      durationMs: 360,
    });
    if (target.advanceTween) {
      target.advanceTween.pause();
      this.time.delayedCall(2000, () => {
        if (!target.defeated && !this.runOver) target.advanceTween?.resume();
      });
    }
    this.tweens.add({
      targets: target.graphic,
      x: { from: target.graphic.x - 10, to: target.graphic.x + 10 },
      duration: 80,
      yoyo: true,
      repeat: 3,
    });
  }

  private enemyCuePoint(enemy: Enemy): { x: number; y: number } {
    if (enemy.target) {
      return { x: enemy.target.getAnchorX(), y: enemy.target.getAnchorY() };
    }
    return {
      x: enemy.graphic.x + enemy.body.x,
      y: enemy.graphic.y + enemy.body.y - 54,
    };
  }

  private playEttasLedgerMarkCue(enemy: Enemy): void {
    const mark = this.enemyCuePoint(enemy);
    playClaimLine(
      this,
      mark.x - 48,
      mark.y - 42,
      mark.x + 18,
      mark.y - 4,
      { color: UI_HEX.brass, depth: 49, durationMs: 420 },
    );
    playBodyImpact(this, enemy.graphic, {
      kind: "mote",
      color: UI_HEX.brass,
      offsetX: enemy.body.x,
      offsetY: enemy.body.y - 44,
      depth: 48,
      ringRadius: 34,
      count: 8,
      durationMs: 360,
    });
  }

  private playGhostKingInterceptCue(enemy: Enemy): void {
    const mark = this.enemyCuePoint(enemy);
    playClaimLine(
      this,
      this.scale.width * 0.14,
      520,
      mark.x,
      mark.y - 2,
      { color: 0xd8e2cf, depth: 49, durationMs: 520 },
    );
    playBodyImpact(this, enemy.graphic, {
      kind: "mist",
      color: 0xd8e2cf,
      offsetX: enemy.body.x,
      offsetY: enemy.body.y - 18,
      depth: 48,
      ringRadius: 44,
      count: 10,
      durationMs: 430,
    });
  }

  // §5.5.11 — ettas-ledger: defeat the shortest-word live enemy automatically
  private applyEttasLedgerAutoComplete(): void {
    const waveEnemies = this.enemies.filter(
      (e) => e.waveIdx === this.currentWaveIdx && !e.defeated,
    );
    if (waveEnemies.length === 0) return;
    // Find shortest word
    const easiest = waveEnemies.reduce((a, b) =>
      a.word.length <= b.word.length ? a : b,
    );
    this.showRelicNotice("finale_ally_etta_ledger", "ledger");
    this.playEttasLedgerMarkCue(easiest);
    this.defeatEnemy(easiest);
  }

  // §5.5.11 — ghost-kings-promise: kill one random minion before it engages
  private applyGhostKingIntercept(): void {
    const waveEnemies = this.enemies.filter(
      (e) => e.waveIdx === this.currentWaveIdx && !e.defeated,
    );
    if (waveEnemies.length === 0) return;
    const victim = waveEnemies[Math.floor(Math.random() * waveEnemies.length)]!;
    this.showRelicNotice("finale_ally_ghost_king", "ally");
    this.playGhostKingInterceptCue(victim);
    this.defeatEnemy(victim);
  }

  private spawnEnemy(waveDef: WaveDef, x: number, word: string, waveIdx: number): void {
    const enemyArt = this.drawFinaleEnemyBody(waveDef.realmId, x, waveDef.baseY);
    const graphic = enemyArt.container
      .setDepth(3)
      .setAlpha(0);
    addContainerWake(this, graphic, {
      ...finaleWakeForRealm(waveDef.realmId),
      offsetX: x,
      offsetY: waveDef.baseY + 8,
      depth: 2,
    });
    graphic.y = -95;

    const enemy: Enemy = {
      graphic,
      body: enemyArt.body,
      target: null,
      wordAnchor: null,
      advanceTween: null,
      arrivalTimer: null,
      x,
      y: waveDef.baseY,
      realmId: waveDef.realmId,
      word,
      defeated: false,
      waveIdx,
    };

    this.enemies.push(enemy);

    const laneOffset = (x / this.scale.width - 0.5) * 50;
    this.tweens.add({
      targets: graphic,
      y: 0,
      alpha: 1,
      duration: 560,
      delay: Math.abs(laneOffset) * 8,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (enemy.defeated || this.runOver) return;
        this.beginEnemyThreat(enemy, waveDef);
      },
    });
    this.tweens.add({
      targets: enemy.body,
      scaleX: { from: 0.98, to: 1.03 },
      scaleY: { from: 1, to: 0.97 },
      duration: 1300 + Math.abs(laneOffset) * 10,
      delay: 560,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private beginEnemyThreat(enemy: Enemy, waveDef: WaveDef): void {
    const wake = finaleWakeForRealm(enemy.realmId);
    playBodyImpact(this, enemy.graphic, {
      kind: wake.kind,
      color: wake.color,
      offsetX: enemy.body.x,
      offsetY: enemy.body.y - 12,
      depth: 6,
      ringRadius: 34,
      count: 7,
      durationMs: 300,
    });
    enemy.arrivalTimer?.remove(false);
    enemy.arrivalTimer = this.time.delayedCall(
      FINALE_ENEMY_WORD_ATTACH_DELAY_MS,
      () => {
        enemy.arrivalTimer = null;
        if (enemy.defeated || this.runOver || !enemy.graphic.scene) return;
        this.attachEnemyWord(enemy, waveDef);
        this.beginEnemyAdvance(enemy);
      },
    );
  }

  private attachEnemyWord(enemy: Enemy, waveDef: WaveDef): void {
    // §5.5.11 — firefly-lantern: enemy word text rendered brighter via the
    // dawn-light overlay applied in startPhase1 (TextWordTarget doesn't expose
    // a per-instance color override; the overlay tints the whole battlefield).
    const wordOffsetY = finaleEnemyWordOffsetForRealm(waveDef.realmId);
    const target = this.makeWord({
      scene: this,
      word: enemy.word,
      x: enemy.graphic.x + enemy.body.x,
      y: enemy.graphic.y + enemy.body.y + wordOffsetY,
      fontSize: 34,
      onClaim: () => {
        const from = this.wrenDefenderClaimOrigin();
        playClaimLine(
          this,
          from.x,
          from.y,
          enemy.graphic.x + enemy.body.x,
          enemy.graphic.y + enemy.body.y + wordOffsetY,
          { color: finaleClaimColorForRealm(waveDef.realmId) },
        );
      },
      onAdvance: () =>
        playBodyTypePulse(this, enemy.graphic, {
          ...finaleTypedPulseForRealm(waveDef.realmId),
          offsetX: enemy.body.x,
          offsetY: enemy.body.y + wordOffsetY,
          depth: 6,
        }),
      onComplete: () => this.defeatEnemy(enemy, { byPlayer: true }),
    });
    enemy.target = target;
    enemy.wordAnchor?.destroy();
    enemy.wordAnchor = attachWordBodyAnchor(
      this,
      enemy.graphic,
      () =>
        enemy.target
          ? { x: enemy.target.getAnchorX(), y: enemy.target.getAnchorY() }
          : null,
      {
        color: finaleClaimColorForRealm(waveDef.realmId),
        alpha: 0.16,
        depth: 5,
        sourceOffsetX: enemy.body.x,
        sourceOffsetY: enemy.body.y + FINALE_ENEMY_ANCHOR_SOURCE_OFFSET_Y,
        targetOffsetY: 24,
      },
    );
    this.registerActiveTarget(target);
  }

  private beginEnemyAdvance(enemy: Enemy): void {
    // §5.5.11 — untethered-wind: slow enemy advance by ~15% via longer tween.
    // Enemy advance is a slow downward drift toward the wall; if it completes
    // before the enemy is defeated, the line is breached → a candle is snuffed
    // (the fail-state stake). untethered-wind buys more time to clear it.
    const advanceDuration = 12000 * (1 / this.untetheredWindSlowMult);
    this.startFinaleEnemyGait(enemy);
    enemy.advanceTween = this.tweens.add({
      targets: enemy.graphic,
      y: `+=${80}`,
      duration: advanceDuration,
      ease: "Linear",
      onUpdate: () => {
        enemy.target?.setAnchorX(enemy.graphic.x + enemy.body.x);
        enemy.target?.setAnchorY(
          enemy.graphic.y + enemy.body.y + finaleEnemyWordOffsetForRealm(enemy.realmId),
        );
      },
      onComplete: () => {
        enemy.advanceTween = null;
        this.breachEnemy(enemy);
      },
    });
  }

  private startFinaleEnemyGait(enemy: Enemy): void {
    const body = enemy.body;
    this.tweens.killTweensOf(body);
    body.setScale(1).setAngle(0);

    const dir = body.x < this.scale.width / 2 ? 1 : -1;
    const homeX = body.x;
    const homeY = body.y;

    if (enemy.realmId === "winter-mountain") {
      this.tweens.add({
        targets: body,
        x: homeX + dir * 10,
        y: homeY - 4,
        angle: dir * -1.8,
        duration: 360,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
      return;
    }

    if (enemy.realmId === "clockwork-forge") {
      this.tweens.add({
        targets: body,
        x: homeX + dir * 5,
        y: homeY - 2,
        angle: dir * -0.9,
        duration: 430,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
      return;
    }

    const floatMs =
      enemy.realmId === "sky-island"
        ? 760
        : enemy.realmId === "sunken-bell"
          ? 900
          : 820;
    const lift =
      enemy.realmId === "sky-island"
        ? -14
        : enemy.realmId === "sunken-bell"
          ? -10
          : -8;

    this.tweens.add({
      targets: body,
      x: homeX + dir * (enemy.realmId === "sky-island" ? 9 : 6),
      y: homeY + lift,
      angle: dir * (enemy.realmId === "sky-island" ? 2.2 : 1.2),
      duration: floatMs,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private stopFinaleEnemyMotion(enemy: Enemy): void {
    this.tweens.killTweensOf(enemy.graphic);
    this.tweens.killTweensOf(enemy.body);
  }

  private drawFinaleEnemyBody(
    realmId: string,
    x: number,
    y: number,
  ): { container: Phaser.GameObjects.Container; body: Phaser.GameObjects.Container } {
    const c = this.add.container(0, 0);
    const spec = finaleEnemyArtForRealm(realmId);
    const body = this.add.container(x, y);
    c.add(body);

    body.add(addLocalGroundShadow(this, spec.shadowWidth, spec.shadowHeight, {
      y: spec.shadowY,
      alpha: spec.shadowAlpha,
    }));

    if (spec.glowColor) {
      const glow = this.add.graphics();
      glow.fillStyle(spec.glowColor, spec.glowAlpha ?? 0.14);
      glow.fillEllipse(
        0,
        spec.glowY ?? 0,
        spec.glowWidth ?? 92,
        spec.glowHeight ?? 92,
      );
      body.add(glow);
    }

    this.addFinaleEnemyContactMark(realmId, body);

    const enemyKindMap: Record<string, AnimatedEnemyKind> = {
      "sunken-bell": "bell-ghost",
      "clockwork-forge": "forge-golem",
      "sky-island": "sky-lantern",
      "haunted-wood": "wood-ghost",
    };
    const flip = this.shouldFlipFinaleEnemySprite(realmId, spec, x);
    let sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
    if (realmId === "winter-mountain") {
      const wolf = makeWolfSprite(this, false, flip).setOrigin(0.5, 0.5);
      const scale = spec.height / wolf.height;
      wolf.setScale(flip ? -scale : scale, scale);
      wolf.setPosition(0, spec.spriteY);
      sprite = wolf;
    } else if (enemyKindMap[realmId]) {
      const animSprite = makeAnimatedEnemySprite(this, enemyKindMap[realmId]!, {
        displayHeight: spec.height,
        fallbackTextureKey: spec.textureKey,
      });
      animSprite.setPosition(0, spec.spriteY);
      if (flip) animSprite.setFlipX(true);
      sprite = animSprite;
    } else {
      const img = this.add.image(0, spec.spriteY, spec.textureKey);
      img.setScale(spec.height / img.height);
      if (flip) img.setFlipX(true);
      sprite = img;
    }
    if (spec.tint) sprite.setTint(spec.tint);
    if (spec.alpha !== undefined) sprite.setAlpha(spec.alpha);
    body.add(sprite);
    return { container: c, body };
  }

  private shouldFlipFinaleEnemySprite(
    realmId: string,
    spec: FinaleEnemyArtSpec,
    x: number,
  ): boolean {
    if (realmId === "winter-mountain") {
      return x >= this.scale.width / 2;
    }
    return spec.flipX === true;
  }

  private addFinaleEnemyContactMark(
    realmId: string,
    body: Phaser.GameObjects.Container,
  ): void {
    const footing = this.add.graphics();

    if (realmId === "winter-mountain") {
      footing.fillStyle(0xbfd3e4, 0.04);
      footing.fillEllipse(8, 72, 184, 12);
      footing.fillStyle(0x071018, 0.05);
      footing.fillEllipse(12, 79, 194, 10);
      footing.lineStyle(2, 0xe6f3ff, 0.075);
      footing.lineBetween(-104, 62, -76, 61);
      footing.lineBetween(-52, 60, -16, 59);
      footing.lineBetween(26, 60, 62, 59);
      footing.lineBetween(92, 62, 122, 61);
      footing.lineStyle(1.2, 0x9fd7ff, 0.08);
      footing.lineBetween(-88, 72, -50, 74);
      footing.lineBetween(-10, 75, 34, 73);
      footing.lineBetween(72, 74, 108, 72);
      footing.fillStyle(0xe6f3ff, 0.085);
      footing.fillCircle(-76, 62, 1.9);
      footing.fillCircle(-24, 61, 1.5);
      footing.fillCircle(54, 60, 1.8);
      footing.fillStyle(0xbfd3e4, 0.06);
      footing.fillEllipse(-36, 68, 22, 4);
      footing.fillEllipse(48, 69, 24, 4);
      body.add(footing);
      return;
    }

    if (realmId === "sunken-bell") {
      footing.fillStyle(0x102c3a, 0.18);
      footing.fillEllipse(0, 52, 136, 20);
      footing.lineStyle(2, 0xa7d2dd, 0.2);
      footing.strokeEllipse(-14, 47, 82, 10);
      footing.strokeEllipse(20, 54, 68, 9);
      footing.lineStyle(1, 0x4ab8d6, 0.16);
      footing.lineBetween(-60, 48, -28, 45);
      footing.lineBetween(-18, 54, 16, 50);
      footing.lineBetween(32, 51, 68, 48);
      footing.fillStyle(0xa7d2dd, 0.14);
      footing.fillCircle(-42, 47, 2.2);
      footing.fillCircle(46, 52, 2);
      body.add(footing);
      return;
    }

    if (realmId === "clockwork-forge") {
      footing.fillStyle(0x1d100c, 0.24);
      footing.fillEllipse(0, 62, 194, 32);
      footing.lineStyle(3, PALETTE_HEX.ember, 0.16);
      footing.lineBetween(-76, 52, -36, 59);
      footing.lineBetween(-28, 61, 20, 54);
      footing.lineBetween(30, 57, 86, 63);
      footing.lineStyle(2, PALETTE_HEX.brass, 0.11);
      footing.lineBetween(-68, 66, -18, 69);
      footing.lineBetween(26, 68, 78, 65);
      footing.fillStyle(PALETTE_HEX.ember, 0.16);
      footing.fillCircle(-58, 56, 3.2);
      footing.fillCircle(62, 59, 3);
      footing.fillStyle(PALETTE_HEX.brass, 0.14);
      footing.fillCircle(-28, 62, 2.4);
      footing.fillCircle(38, 64, 2.2);
      body.add(footing);
      return;
    }

    if (realmId === "sky-island") {
      footing.fillStyle(0xf5c842, 0.08);
      footing.fillEllipse(0, 51, 136, 18);
      footing.fillStyle(0xffe6a6, 0.1);
      footing.fillTriangle(-56, 43, -45, 31, -36, 44);
      footing.fillTriangle(36, 44, 49, 33, 58, 45);
      footing.fillTriangle(-8, 47, 4, 34, 15, 47);
      footing.lineStyle(2, 0xffe6a6, 0.18);
      footing.lineBetween(-58, 44, -24, 47);
      footing.lineBetween(-18, 49, 16, 43);
      footing.lineBetween(22, 45, 62, 48);
      footing.lineStyle(1, 0xf5c842, 0.22);
      footing.lineBetween(-42, 37, -22, 42);
      footing.lineBetween(18, 38, 42, 42);
      footing.fillStyle(0xfff0bd, 0.18);
      footing.fillCircle(-32, 42, 2.4);
      footing.fillCircle(33, 43, 2.2);
      footing.fillCircle(2, 39, 2);
      body.add(footing);
      return;
    }

    if (realmId === "haunted-wood") {
      footing.fillStyle(0x11180f, 0.24);
      footing.fillEllipse(0, 52, 138, 24);
      footing.fillStyle(0xd8e2cf, 0.07);
      footing.fillEllipse(-12, 47, 94, 14);
      footing.lineStyle(3, 0x6f8b68, 0.14);
      footing.lineBetween(-62, 48, -30, 52);
      footing.lineBetween(-36, 52, -4, 46);
      footing.lineBetween(2, 47, 40, 53);
      footing.lineBetween(32, 52, 68, 49);
      footing.lineStyle(1, 0xd8e2cf, 0.12);
      footing.lineBetween(-54, 43, -20, 39);
      footing.lineBetween(20, 43, 56, 40);
      footing.fillStyle(0xd8e2cf, 0.12);
      footing.fillCircle(-44, 43, 2.8);
      footing.fillCircle(44, 46, 2.4);
      footing.fillCircle(6, 41, 1.8);
      body.add(footing);
      return;
    }

    footing.destroy();
  }

  private defeatEnemy(enemy: Enemy, opts: { byPlayer?: boolean } = {}): void {
    if (enemy.defeated) return;
    playChime();
    enemy.defeated = true;
    enemy.advanceTween?.stop();
    enemy.advanceTween = null;
    enemy.arrivalTimer?.remove(false);
    enemy.arrivalTimer = null;
    enemy.wordAnchor?.destroy();
    enemy.wordAnchor = null;
    this.stopFinaleEnemyMotion(enemy);
    const wake = finaleWakeForRealm(enemy.realmId);
    const impactX = enemy.graphic.x + enemy.body.x;
    const impactY = enemy.graphic.y + enemy.body.y - 18;
    if (opts.byPlayer) {
      const from = this.wrenDefenderClaimOrigin();
      const color = finaleClaimColorForRealm(enemy.realmId);
      playProjectileArc(this, from.x, from.y, impactX, impactY, color);
      playEnemyShatter(this, impactX, impactY, color);
      const pushDir = impactX >= this.scale.width / 2 ? 1 : -1;
      this.tweens.add({
        targets: enemy.body,
        y: enemy.body.y - 28,
        angle: pushDir * 10,
        duration: 360,
        ease: "Cubic.easeOut",
      });
    }
    playBodyImpact(this, enemy.graphic, {
      kind: wake.kind,
      color: wake.color,
      offsetX: enemy.body.x,
      offsetY: enemy.body.y - 10,
      depth: 48,
    });
    if (enemy.target) {
      const target = enemy.target;
      this.typingInput.unregister(enemy.target);
      const idx = this.activeTargets.indexOf(enemy.target);
      if (idx >= 0) this.activeTargets.splice(idx, 1);
      if (!target.isComplete()) target.destroy();
      enemy.target = null;
    }
    this.tweens.add({
      targets: enemy.graphic,
      alpha: 0,
      duration: 400,
      ease: "Sine.easeOut",
      onComplete: () => enemy.graphic.destroy(),
    });
  }

  private watchForWaveClear(waveDef: WaveDef): void {
    const waveIdx = this.currentWaveIdx;
    const check = (): void => {
      if (this.runOver) return;
      const waveEnemies = this.enemies.filter((e) => e.waveIdx === waveIdx);
      if (waveEnemies.length > 0 && waveEnemies.every((e) => e.defeated)) {
        this.onWaveCleared(waveDef);
      } else {
        this.time.delayedCall(300, check);
      }
    };
    this.time.delayedCall(300, check);
  }

  private onWaveCleared(waveDef: WaveDef): void {
    if (this.runOver) return;
    const satchel = this.effectiveSatchel();

    // Clean-wave recovery (§5.5.11 economy, mirrors Winter): clearing a wave
    // without a breach relights one candle, capped — skill refills the pool, so
    // the fail state is real but recoverable. A wave that cost a candle earns
    // nothing back here.
    if (!this.waveCandleLost) {
      const before = this.candles;
      this.candles = candleAfterCleanWave(this.candles, WAVE_CANDLES);
      if (this.candles !== before) {
        playCandleRelight();
        this.redrawCandles();
        this.playWallWardPulse("clean");
      } else {
        this.playWallWardPulse("hold");
      }
    }

    if (satchel.includes(waveDef.companionId)) {
      this.showCompanionCameo(waveDef);
      this.band.showNotice(waveDef.companionLine, {
        label: "ally",
        itemId: waveDef.companionId,
        durationMs: 2400,
      });
      this.time.delayedCall(2600, () => this.runNextWave());
    } else {
      // Brief pause, no cameo
      this.time.delayedCall(800, () => this.runNextWave());
    }
  }

  private showCompanionCameo(waveDef: WaveDef): void {
    const spec = this.companionCameoSpec(waveDef);
    if (!spec) return;

    const container = this.add
      .container(spec.startX, spec.y)
      .setDepth(7)
      .setAlpha(0);
    container.add(
      addLocalGroundShadow(this, spec.shadowWidth, spec.shadowHeight, {
        y: spec.shadowY,
        alpha: spec.shadowAlpha,
      }),
    );

    const sprite = this.add.image(0, 0, spec.textureKey).setOrigin(0.5, 1);
    sprite.setScale(spec.height / Math.max(1, sprite.height));
    if (spec.flipX) sprite.setFlipX(true);
    container.add(sprite);

    addContainerWake(this, container, {
      ...spec.wake,
      depth: spec.wake.depth ?? 6,
    });

    this.tweens.add({
      targets: container,
      x: spec.endX,
      alpha: 1,
      duration: 640,
      ease: "Sine.easeOut",
    });
    this.tweens.add({
      targets: container,
      y: spec.y - (spec.liftY ?? 8),
      duration: spec.bobMs ?? 820,
      yoyo: true,
      repeat: 1,
      ease: "Sine.easeInOut",
    });
    this.tweens.add({
      targets: sprite,
      angle: { from: -2, to: 2 },
      duration: 360,
      yoyo: true,
      repeat: 3,
      ease: "Sine.easeInOut",
    });
    this.time.delayedCall(1780, () => {
      if (!container.scene) return;
      this.tweens.add({
        targets: container,
        x: spec.exitX,
        alpha: 0,
        duration: 680,
        ease: "Sine.easeIn",
        onComplete: () => container.destroy(),
      });
    });
  }

  private showFinaleCompanionAction(
    companionId: FinaleCompanionActionId,
  ): Phaser.GameObjects.Container {
    const width = this.scale.width;
    switch (companionId) {
      case "glass-fish":
        return stageCompanionCameo(this, {
          textureKey: "finale-companion-glass-fish",
          startX: width + 110,
          startY: 700,
          x: width * 0.62,
          y: 650,
          height: 94,
          depth: 8,
          flipX: true,
          shadowWidth: 78,
          shadowHeight: 12,
          shadowOffsetY: 24,
          shadowAlpha: 0.13,
          breathDy: -16,
          breathMs: 1450,
          wake: {
            kind: "bubble",
            intervalMs: 140,
            offsetY: -34,
            spreadX: 24,
            spreadY: 20,
            depth: 7,
            alpha: 0.34,
          },
        });
      case "lantern-moth":
        return stageCompanionCameo(this, {
          textureKey: "finale-companion-lantern-moth",
          startX: width + 95,
          startY: 530,
          x: width * 0.32,
          y: 575,
          height: 92,
          depth: 8,
          flipX: true,
          shadowWidth: 62,
          shadowHeight: 10,
          shadowOffsetY: 34,
          shadowAlpha: 0.12,
          breathDy: -22,
          breathMs: 1450,
          wake: {
            kind: "mote",
            intervalMs: 120,
            offsetY: -42,
            spreadX: 28,
            spreadY: 22,
            depth: 7,
            alpha: 0.42,
          },
        });
      case "wisp-cat":
        return stageCompanionCameo(this, {
          textureKey: "finale-companion-wisp-cat",
          startX: -100,
          startY: 770,
          x: width * 0.73,
          y: 760,
          height: 108,
          depth: 8,
          shadowWidth: 86,
          shadowHeight: 16,
          shadowOffsetY: 10,
          shadowAlpha: 0.2,
          breathDy: -5,
          breathMs: 1800,
          wake: {
            kind: "mist",
            intervalMs: 160,
            offsetY: -8,
            spreadX: 22,
            spreadY: 10,
            depth: 7,
            alpha: 0.24,
          },
        });
      case "brass-songbird":
        return stageCompanionCameo(this, {
          textureKey: "finale-companion-brass-songbird",
          startX: width + 90,
          startY: 485,
          x: width * 0.66,
          y: 510,
          height: 78,
          depth: 8,
          flipX: true,
          shadowWidth: 56,
          shadowHeight: 10,
          shadowOffsetY: 28,
          shadowAlpha: 0.14,
          breathDy: -14,
          breathMs: 1350,
          wake: {
            kind: "ember",
            intervalMs: 125,
            offsetY: -34,
            spreadX: 22,
            spreadY: 16,
            depth: 7,
            alpha: 0.42,
          },
        });
    }
  }

  private dismissFinaleCompanionAction(
    companion: Phaser.GameObjects.Container,
    exitX: number,
    exitY: number,
  ): void {
    dismissCompanionCameo(this, companion, {
      x: exitX,
      y: exitY,
      durationMs: 680,
    });
  }

  private companionCameoSpec(waveDef: WaveDef): CompanionCameoSpec | null {
    const width = this.scale.width;
    const wake = finaleWakeForRealm(waveDef.realmId);

    switch (waveDef.companionId) {
      case "snow-fox-cub":
        return {
          textureKey: "finale-companion-snow-fox",
          startX: -110,
          endX: width * 0.24,
          exitX: width * 0.36,
          y: 788,
          height: 118,
          shadowWidth: 96,
          shadowHeight: 18,
          shadowY: 9,
          shadowAlpha: 0.26,
          wake: { ...wake, intervalMs: 150, offsetY: -8, depth: 6 },
          liftY: 7,
          bobMs: 620,
        };
      case "glass-fish":
        return {
          textureKey: "finale-companion-glass-fish",
          startX: width + 100,
          endX: width * 0.72,
          exitX: width * 0.58,
          y: 690,
          height: 92,
          shadowWidth: 72,
          shadowHeight: 12,
          shadowY: 22,
          shadowAlpha: 0.16,
          wake: { ...wake, intervalMs: 150, offsetY: -32, spreadY: 18, depth: 6 },
          liftY: 18,
          bobMs: 720,
          flipX: true,
        };
      case "brass-songbird":
        return {
          textureKey: "finale-companion-brass-songbird",
          startX: width + 95,
          endX: width * 0.74,
          exitX: width * 0.61,
          y: 630,
          height: 82,
          shadowWidth: 58,
          shadowHeight: 10,
          shadowY: 28,
          shadowAlpha: 0.15,
          wake: { ...wake, intervalMs: 120, offsetY: -28, spreadY: 18, depth: 6 },
          liftY: 20,
          bobMs: 650,
          flipX: true,
        };
      case "lantern-moth":
        return {
          textureKey: "finale-companion-lantern-moth",
          startX: width + 90,
          endX: width * 0.7,
          exitX: width * 0.57,
          y: 615,
          height: 94,
          shadowWidth: 64,
          shadowHeight: 10,
          shadowY: 34,
          shadowAlpha: 0.14,
          wake: { ...wake, intervalMs: 120, offsetY: -30, spreadY: 22, depth: 6 },
          liftY: 24,
          bobMs: 700,
          flipX: true,
        };
      case "wisp-cat":
        return {
          textureKey: "finale-companion-wisp-cat",
          startX: -105,
          endX: width * 0.27,
          exitX: width * 0.41,
          y: 770,
          height: 112,
          shadowWidth: 90,
          shadowHeight: 16,
          shadowY: 10,
          shadowAlpha: 0.22,
          wake: { ...wake, intervalMs: 160, offsetY: -4, depth: 6 },
          liftY: 9,
          bobMs: 700,
        };
      default:
        return null;
    }
  }

  private transitionToPhase2(): void {
    this.clearActiveTargets();
    this.dismissWallWard();
    this.enemies = [];
    this.band.setObjective("The wall holds; the Quiet Lord is coming.");
    this.transitionToPlate(PLATE_DUEL, 0x8b6ad8, () => {
      this.time.delayedCall(260, () => this.startPhase2());
    });
  }

  // ─── PHASE 2 — The Duel ─────────────────────────────────────────────────────

  private startPhase2(): void {
    this.ambientHandle?.setIntensity?.("boss");
    this.preparePhase2RelicState();

    this.band.setObjective("Face the Quiet Lord; watch for realm facets.");
    this.drawQuietLord(this.isForceDuel, this.isKindnessDuel);
    playHitStop(this, 50);
    playCameraPunch(this, 1.028, 220);

    const lordX = this.quietLordContainer.x;
    const lordY = this.quietLordContainer.y + QUIET_LORD_FOOT_Y;
    playSceneEventPulse(this, {
      kind: "mist",
      color: this.isForceDuel ? 0x9b2424 : 0x6b5ea8,
      x: lordX,
      y: lordY,
      depth: 3,
      ringWidth: this.isForceDuel ? 760 : 640,
      ringHeight: 260,
      count: 14,
      alpha: 0.12,
    });
    this.showQuietLordDescription();
  }

  private preparePhase2RelicState(): void {
    const satchel = this.effectiveSatchel();

    // Resolve mutually exclusive duel alignment inside the finale while leaving
    // getActiveRelicEffects() returning both raw threshold booleans.
    const effects = getActiveRelicEffects(satchel);
    if (effects.isForceDuel && effects.isKindnessDuel) {
      this.isForceDuel = effects.forceCount > effects.kindnessCount;
      this.isKindnessDuel = !this.isForceDuel;
    } else {
      this.isForceDuel = effects.isForceDuel;
      this.isKindnessDuel = effects.isKindnessDuel;
    }

    // Stash relic availability for later methods.
    this.bellsTongueSuperHitAvailable = satchel.includes("bells-tongue");
    this.tetherCordBindUsed = false;
    this.whirlwindCanceled =
      satchel.includes("wind-phrase") && satchel.includes("quiet-chant");
    this.whirlwindCancelAnnounced = false;
  }

  private drawQuietLord(forceDuel = false, kindnessDuel = false): void {
    this.quietLordContainer = this.add.container(this.scale.width / 2, 0).setDepth(4);

    const aura = this.add.graphics();
    aura.fillStyle(forceDuel ? 0x26324d : 0x2a2038, forceDuel ? 0.16 : 0.1);
    aura.fillEllipse(0, QUIET_LORD_AURA_Y, 280, 520);

    const groundSeal = this.drawQuietLordGroundSeal(forceDuel);

    const shadow = addLocalGroundShadow(this, 230, 34, {
      y: QUIET_LORD_FOOT_Y + 5,
      alpha: forceDuel ? 0.5 : 0.4,
    });

    const lordFigure = this.add.container(0, 0);
    const lordSprite = makeQuietLordSprite(this).setPosition(0, QUIET_LORD_FOOT_Y);
    if (forceDuel) lordSprite.setTint(0xd6ecff);
    lordFigure.add(lordSprite);

    // §5.5.11 — ≥3 kindness relics: Lord is slightly smaller (he shrinks rather than cracks)
    if (kindnessDuel) {
      this.quietLordContainer.setScale(0.82);
      this.quietLordContainer.setY(QUIET_LORD_FOOT_Y * (1 - 0.82));
    }

    this.quietLordContainer.add([aura, groundSeal, shadow, lordFigure]);
    addIdleBreath(this, lordFigure, {
      dy: forceDuel ? -5 : -3,
      durationMs: forceDuel ? 1800 : 2400,
    });
    addContainerWake(this, this.quietLordContainer, {
      kind: forceDuel ? "ember" : "mist",
      intervalMs: 680,
      spreadX: 165,
      spreadY: 28,
      offsetY: QUIET_LORD_FOOT_Y - 22,
      color: forceDuel ? 0x9b2424 : 0x8b6ad8,
      alpha: forceDuel ? 0.1 : 0.08,
      size: 3,
      depth: 4.4,
      driftX: 18,
      driftY: -36,
      durationMs: 1080,
    });

    // The accumulating word, WITHOUT its period (§5.5.10): the realms revealed
    // it letter by letter (A → Ag → … → Again, no period); the period only
    // clicks into place at the win seal (runPeriodSeal). With strikethrough.
    this.againText = this.add
      .text(0, QUIET_LORD_NAME_Y, "Again", {
        fontFamily: SERIF,
        fontSize: "52px",
        color: "#8f79d6",
        stroke: "#0b0814",
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(5);

    // Strikethrough line overlay
    this.strikeLineGraphic = this.add.graphics().setDepth(6);
    this.updateStrikeLinePosition();

    this.quietLordContainer.add(this.againText);
    // Note: strikeLineGraphic is not in the container so we can control it separately

    this.quietLordContainer.setAlpha(0);
    this.tweens.add({
      targets: this.quietLordContainer,
      alpha: 1,
      duration: 1200,
      ease: "Sine.easeOut",
    });
  }

  private drawQuietLordGroundSeal(forceDuel: boolean): Phaser.GameObjects.Graphics {
    const seal = this.add.graphics();
    const y = QUIET_LORD_FOOT_Y + 12;
    const sigilColor = forceDuel ? 0x9b2424 : 0x8b6ad8;

    seal.fillStyle(0x000000, forceDuel ? 0.32 : 0.26);
    seal.fillEllipse(0, y + 13, 372, 46);
    seal.fillStyle(forceDuel ? 0x2a0808 : 0x141021, forceDuel ? 0.2 : 0.16);
    seal.fillEllipse(0, y + 7, 270, 28);

    // Broken floor marks keep the contact point ominous without reading as a
    // clean platform ring under the boss sprite.
    seal.lineStyle(2, sigilColor, forceDuel ? 0.3 : 0.24);
    for (const crack of [
      [-178, y + 5, -116, y - 7, -64, y - 1],
      [-142, y + 18, -72, y + 10, -20, y + 17],
      [32, y - 4, 98, y - 12, 164, y + 2],
      [56, y + 19, 118, y + 12, 184, y + 20],
    ] as const) {
      seal.beginPath();
      seal.moveTo(crack[0], crack[1]);
      seal.lineTo(crack[2], crack[3]);
      seal.lineTo(crack[4], crack[5]);
      seal.strokePath();
    }
    seal.lineStyle(1, UI_HEX.brass, 0.16);
    for (const seam of [
      [-118, y + 2, -56, y + 4],
      [52, y + 5, 116, y + 1],
      [-34, y + 20, 34, y + 17],
    ] as const) {
      seal.lineBetween(seam[0], seam[1], seam[2], seam[3]);
    }
    seal.fillStyle(UI_HEX.brass, 0.2);
    seal.fillCircle(-154, y + 4, 3.2);
    seal.fillCircle(152, y + 7, 3.2);
    seal.fillStyle(sigilColor, forceDuel ? 0.22 : 0.16);
    seal.fillCircle(0, y + 8, 5);

    return seal;
  }

  private updateStrikeLinePosition(): void {
    this.strikeLineGraphic.clear();
    const ql = this.quietLordContainer;
    if (!ql) return;
    const tx = ql.x + this.againText.x * ql.scaleX;
    const ty = ql.y + this.againText.y * ql.scaleY;
    const hw = (this.againText.width * Math.abs(ql.scaleX)) / 2;
    this.strikeLineGraphic.lineStyle(3, 0x2f2457, 0.96);
    this.strikeLineGraphic.beginPath();
    this.strikeLineGraphic.moveTo(tx - hw, ty);
    this.strikeLineGraphic.lineTo(tx + hw, ty);
    this.strikeLineGraphic.strokePath();
  }

  private showQuietLordDescription(): void {
    const state = this.store.get();
    const clearedCount = Object.values(state.realms).filter((r) => r?.cleared).length;

    let descLine: string;
    if (clearedCount >= 5) {
      descLine = "He is smaller than the stories said. The allies you gathered flicker at his edges.";
    } else if (clearedCount >= 3) {
      descLine = "He is vast but unsteady. Each realm you visited is a crack in his silence.";
    } else {
      descLine = "He is immense. His silence fills the courtyard.";
    }

    this.time.delayedCall(1400, () => {
      this.setNarrator(descLine);
      this.time.delayedCall(3200, () => this.startFacetPhase());
    });
  }

  // ─── PHASE 2 — facet sequence (§5.5.11 counter-loadout) ─────────────────────
  //
  // The Lord channels one facet per cleared realm. A relic that counters it
  // neutralizes the facet (skip); a missing counter forces a timed defense —
  // failing it snuffs a candle. This is the duel's opening movement; the
  // existing counter rounds (startPhase2a onward) follow.

  private startFacetPhase(): void {
    if (this.runOver) return;
    const state = this.store.get();
    const clearedRealmIds = WAVE_DEFS.map((w) => w.realmId).filter(
      (id) => state.realms[id]?.cleared,
    );
    const facets = resolveFacets(clearedRealmIds, this.effectiveSatchel());
    if (facets.length === 0) {
      // No cleared realms → nothing to channel. Straight to the counter rounds.
      this.band.setObjective("No realm facets answer him; type the counter-words.");
      this.startPhase2a();
      return;
    }
    this.narration.say("finale_facets_intro");
    this.band.setObjective("Watch each realm facet and answer any defense word.");
    this.time.delayedCall(2000, () => this.runFacetSequence(facets, 0));
  }

  private runFacetSequence(facets: FacetResolution[], idx: number): void {
    if (this.runOver) return;
    if (idx >= facets.length) {
      this.time.delayedCall(700, () => this.startPhase2a());
      return;
    }
    const { facet, counteredBy } = facets[idx]!;
    // Telegraph — name the facet so the player learns the counter over replays.
    this.showFacetSigil(facet, counteredBy ? "countered" : "threat");
    this.narration.say(FACET_LINES[facet.id].telegraph);
    this.band.setObjective(
      counteredBy
        ? `${facet.name} rises; a relic is ready to answer.`
        : `${facet.name} rises; prepare to type its defense word.`,
    );
    this.time.delayedCall(1700, () => {
      if (this.runOver) return;
      if (counteredBy) {
        // A relic answers it — neutralized, no challenge. The Lord flickers.
        this.narration.say(FACET_LINES[facet.id].countered);
        this.band.setObjective(`${facet.name} is answered; hold steady.`);
        const from = this.facetClaimOrigin();
        const to = this.quietLordBodyTarget();
        playClaimLine(
          this,
          from.x,
          from.y,
          to.x,
          to.y,
          { color: UI_HEX.brass, depth: 6, durationMs: 520 },
        );
        this.playFacetImpact(facet, "countered");
        this.tweens.add({
          targets: this.quietLordContainer,
          alpha: { from: this.quietLordContainer.alpha, to: 0.7 },
          duration: 260,
          yoyo: true,
        });
        this.time.delayedCall(1400, () => this.clearFacetSigil());
        this.time.delayedCall(1800, () => this.runFacetSequence(facets, idx + 1));
      } else {
        // No counter — survive the facet by typing its defense word in time.
        this.runFacetChallenge(facet, () => this.runFacetSequence(facets, idx + 1));
      }
    });
  }

  private runFacetChallenge(facet: Facet, onDone: () => void): void {
    if (this.runOver) return;
    // Dynamic prompt (the word varies) — same shape as the Phase-2c spell cue.
    this.setNarrator(`${facet.name} crashes down — type:  ${facet.defenseWord}`);
    this.band.setObjective(`Type ${facet.defenseWord} before the facet lands.`);

    let resolved = false;
    const finish = (): void => {
      if (this.runOver) return;
      this.time.delayedCall(1200, () => {
        if (!this.runOver) onDone();
      });
    };

    let target!: TextWordTarget;
    const wordPos = this.facetDefenseWordPosition(facet);
    const timer = this.time.delayedCall(FACET_CHALLENGE_MS, () => {
      if (resolved) return;
      resolved = true;
      this.clearTargetAnchor(target);
      this.clearActiveTargets();
      this.playFacetImpact(facet, "landed");
      this.clearFacetSigil();
      // It lands — the realms' hit cue + a candle gutters.
      playCameraShake(this, 220, 0.006);
      playDamageThud();
      flashDamageVignette(this);
      this.narration.say("finale_facet_lands");
      this.loseCandle();
      finish(); // no-op if loseCandle emptied the pool (runOver guards it)
    });

    target = this.makeWord({
      scene: this,
      word: facet.defenseWord,
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 46,
      onClaim: () => {
        const from = this.facetClaimOrigin();
        playClaimLine(
          this,
          from.x,
          from.y,
          wordPos.x,
          wordPos.y,
          { color: UI_HEX.brass, depth: 6 },
        );
      },
      onAdvance: () =>
        this.facetSigil &&
        playBodyTypePulse(this, this.facetSigil, {
          kind: this.facetParticleKind(facet),
          color: UI_HEX.brass,
          offsetY: 0,
          depth: 7,
          ringRadius: 34,
          durationMs: 260,
        }),
      onComplete: () => {
        if (resolved) return;
        resolved = true;
        timer.remove();
        this.clearTargetAnchor(target);
        playChime();
        this.clearActiveTargets();
        this.playFacetImpact(facet, "held");
        this.clearFacetSigil();
        this.narration.say("finale_facet_held");
        finish();
      },
    });
    if (this.facetSigil) {
      this.trackTargetAnchor(
        target,
        attachWordBodyAnchor(
          this,
          this.facetSigil,
          () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
          {
            color: UI_HEX.brass,
            alpha: 0.15,
            depth: 6,
            sourceOffsetY: 0,
            targetOffsetY: 24,
          },
        ),
      );
    }
    this.registerActiveTarget(target, { idleFloat: true });
  }

  private showFacetSigil(facet: Facet, mode: "countered" | "threat"): void {
    this.clearFacetSigil(false);

    const color = mode === "countered" ? UI_HEX.brass : UI_HEX.ember;
    const alpha = mode === "countered" ? 0.46 : 0.6;
    const channel = this.add
      .graphics()
      .setDepth(2.8)
      .setAlpha(0)
      .setPosition(this.scale.width / 2, 0);
    this.drawFacetChannelInto(channel, color, mode);
    this.facetChannel = channel;

    const g = this.add.graphics().setDepth(3).setAlpha(0).setPosition(this.scale.width / 2, 300);
    this.drawFacetSigilInto(g, facet.id, color, mode);
    this.facetSigil = g;

    this.tweens.add({
      targets: g,
      alpha,
      scaleX: { from: 0.86, to: 1 },
      scaleY: { from: 0.86, to: 1 },
      duration: 520,
      ease: "Sine.easeOut",
    });
    this.tweens.add({
      targets: channel,
      alpha: mode === "countered" ? 0.34 : 0.46,
      duration: 520,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (!channel.scene || this.facetChannel !== channel) return;
        this.tweens.add({
          targets: channel,
          alpha: mode === "countered" ? 0.18 : 0.28,
          duration: 1400,
          yoyo: true,
          repeat: -1,
          ease: "Sine.easeInOut",
        });
      },
    });
    this.tweens.add({
      targets: g,
      angle: mode === "countered" ? 3 : -3,
      duration: 1700,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private clearFacetSigil(fade = true): void {
    const sigil = this.facetSigil;
    const channel = this.facetChannel;
    this.facetSigil = null;
    this.facetChannel = null;
    if (sigil) this.tweens.killTweensOf(sigil);
    if (channel) this.tweens.killTweensOf(channel);
    if (!fade) {
      sigil?.destroy();
      channel?.destroy();
      return;
    }
    if (sigil) {
      this.tweens.add({
        targets: sigil,
        alpha: 0,
        scaleX: 1.08,
        scaleY: 1.08,
        duration: 260,
        ease: "Sine.easeIn",
        onComplete: () => sigil.destroy(),
      });
    }
    if (channel) {
      this.tweens.add({
        targets: channel,
        alpha: 0,
        duration: 220,
        ease: "Sine.easeIn",
        onComplete: () => channel.destroy(),
      });
    }
  }

  private playFacetImpact(
    facet: Facet,
    outcome: "countered" | "held" | "landed",
  ): void {
    if (!this.facetSigil) return;
    playBodyImpact(this, this.facetSigil, {
      kind: this.facetParticleKind(facet),
      color: outcome === "landed" ? UI_HEX.ember : UI_HEX.brass,
      offsetY: 0,
      depth: 7,
      ringRadius: outcome === "landed" ? 86 : 64,
      count: outcome === "landed" ? 18 : 13,
      durationMs: outcome === "landed" ? 560 : 460,
    });
  }

  private facetParticleKind(facet: Facet): "ash" | "bubble" | "ember" | "mist" | "mote" | "snow" {
    switch (facet.id) {
      case "cold":
        return "snow";
      case "toll":
        return "bubble";
      case "armor":
        return "ember";
      case "light":
        return "mote";
      case "grief":
        return "mist";
    }
  }

  private drawFacetChannelInto(
    g: Phaser.GameObjects.Graphics,
    color: number,
    mode: "countered" | "threat",
  ): void {
    const alpha = mode === "countered" ? 0.38 : 0.48;
    g.clear();
    g.lineStyle(3, color, alpha);
    g.beginPath();
    g.moveTo(0, 372);
    g.lineTo(-72, 432);
    g.lineTo(-36, 505);
    g.lineTo(0, 548);
    g.lineTo(36, 505);
    g.lineTo(72, 432);
    g.lineTo(0, 372);
    g.strokePath();

    g.lineStyle(1, color, alpha * 0.72);
    g.lineBetween(0, 396, 0, 542);
    g.lineBetween(-58, 444, 58, 444);
    g.lineBetween(-28, 502, 28, 502);
    g.fillStyle(color, mode === "countered" ? 0.1 : 0.14);
    g.fillCircle(0, 548, 36);
  }

  private drawFacetSigilInto(
    g: Phaser.GameObjects.Graphics,
    facetId: FacetId,
    color: number,
    mode: "countered" | "threat",
  ): void {
    g.clear();
    g.lineStyle(3, color, mode === "countered" ? 0.82 : 0.74);
    g.strokeCircle(0, 0, 96);
    g.lineStyle(1, color, mode === "countered" ? 0.38 : 0.32);
    g.strokeCircle(0, 0, 122);

    if (facetId === "cold") {
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6;
        const x1 = Math.cos(a) * 26;
        const y1 = Math.sin(a) * 26;
        const x2 = Math.cos(a) * 82;
        const y2 = Math.sin(a) * 82;
        g.lineBetween(x1, y1, x2, y2);
        g.lineBetween(Math.cos(a + 0.28) * 58, Math.sin(a + 0.28) * 58, x2, y2);
        g.lineBetween(Math.cos(a - 0.28) * 58, Math.sin(a - 0.28) * 58, x2, y2);
      }
      return;
    }

    if (facetId === "toll") {
      g.strokeEllipse(0, 12, 72, 94);
      g.lineBetween(-42, 50, 42, 50);
      g.lineBetween(-28, -35, 28, -35);
      g.fillStyle(color, 0.6);
      g.fillCircle(0, 56, 7);
      return;
    }

    if (facetId === "armor") {
      g.strokeRoundedRect(-46, -62, 92, 118, 10);
      g.lineBetween(-34, -20, 34, -20);
      g.lineBetween(-34, 18, 34, 18);
      g.fillStyle(color, 0.2);
      g.fillTriangle(0, -42, -26, 48, 26, 48);
      return;
    }

    if (facetId === "light") {
      for (let i = 0; i < 12; i++) {
        const a = (Math.PI * 2 * i) / 12;
        g.lineBetween(Math.cos(a) * 34, Math.sin(a) * 34, Math.cos(a) * 88, Math.sin(a) * 88);
      }
      g.fillStyle(color, 0.18);
      g.fillCircle(0, 0, 42);
      g.strokeCircle(0, 0, 34);
      return;
    }

    // grief
    g.lineBetween(0, -72, 0, 58);
    g.lineBetween(0, -24, -46, -54);
    g.lineBetween(0, -6, 48, -40);
    g.lineBetween(0, 18, -38, 48);
    g.lineBetween(0, 18, 38, 48);
    g.strokeEllipse(0, 18, 58, 84);
  }

  private startPhase2a(): void {
    const satchel = this.effectiveSatchel();
    this.lordResolve = 10;
    this.ensureResolveBar();
    this.band.setObjective("Type the counter-words to unmake his silence.");

    // §5.5.11 — bells-tongue: one-shot massive hit — ends Phase 2a early
    if (this.bellsTongueSuperHitAvailable) {
      this.bellsTongueSuperHitAvailable = false; // consumed
      this.showRelicNotice("finale_relic_bells_tongue");
      this.band.setObjective("Bell's Tongue strikes; brace for the next counter.");
      this.time.delayedCall(1800, () => {
        this.damageLordResolve(2);
        this.playBellsTongueStrikeCue();
        playCameraFlash(this, 300, 200, 200, 255, false);
        this.tweens.add({
          targets: this.quietLordContainer,
          alpha: 0.5,
          scaleX: 0.95,
          scaleY: 0.95,
          duration: 400,
          yoyo: true,
          ease: "Sine.easeInOut",
          onComplete: () => {
            // Skip directly to Phase 2b
            this.startPhase2b();
          },
        });
      });
      return;
    }

    // §5.5.11 — sabotage-wrench: duel is shorter — skip 1 word from the counter-sequence
    const counterWords = satchel.includes("sabotage-wrench")
      ? ["unmake", "unsay"]  // one word skipped; Lord's armor jams
      : ["unmake", "unsay", "unfound"];

    if (satchel.includes("sabotage-wrench")) {
      this.showRelicNotice("finale_relic_sabotage_wrench");
    } else {
      this.narration.say("finale_phase2_unmake");
    }

    this.runSequentialWords(counterWords, 0, () => this.startPhase2b());
  }

  private runSequentialWords(words: string[], idx: number, onDone: () => void): void {
    if (idx >= words.length) {
      onDone();
      return;
    }
    const word = words[idx]!;
    this.band.setObjective(`Counter ${idx + 1}/${words.length}: type ${word}.`);
    const wordPos = this.lordDuelWordPosition(idx, words.length, 500);
    const target = this.makeLordWord({
      scene: this,
      word,
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 44,
      onComplete: () => {
        playChime();
        this.damageLordResolve(1);

        // §5.5.11 — force duel: camera flash + shake on each defeat
        if (this.isForceDuel) {
          this.playForceLordCrackCue("strike");
          playCameraFlash(this, 200, 255, 180, 100, false);
          playCameraShake(this, 180, 0.006);
        }

        this.tweens.add({
          targets: this.quietLordContainer,
          alpha: { from: this.quietLordContainer.alpha, to: 0.8 },
          duration: 300,
          yoyo: true,
          onComplete: () => {
            this.time.delayedCall(400, () => {
              this.runSequentialWords(words, idx + 1, onDone);
            });
          },
        });
      },
    });
    this.registerActiveTarget(target, { idleFloat: true, idleIndex: idx });
  }

  private startPhase2b(): void {
    this.clearActiveTargets();

    const satchel = this.effectiveSatchel();

    // §5.5.11 — tether-cord: bind the Lord for one beat — spawn an extra free phrase first
    if (satchel.includes("tether-cord") && !this.tetherCordBindUsed) {
      this.tetherCordBindUsed = true;
      this.showRelicNotice("finale_relic_tether_cord");
      this.playTetherCordBindCue();
      this.band.setObjective("Type bound while the tether-cord holds him.");
      const wordPos = this.lordDuelWordPosition(0, 1, 492);
      const bindTarget = this.makeLordWord({
        scene: this,
        word: "bound",
        x: wordPos.x,
        y: wordPos.y,
        fontSize: 44,
        onComplete: () => {
          playChime();
          this.damageLordResolve(2);
          this.clearActiveTargets();
          this.narration.say("finale_phase2_breaks_free");
          this.time.delayedCall(600, () => this.runPhase2bRounds());
        },
      });
      this.registerActiveTarget(bindTarget, { idleFloat: true });
      return;
    }

    this.runPhase2bRounds();
  }

  private runPhase2bRounds(): void {
    // §5.5.11 — master-key: unlock a flank route — extra hit window before round 1
    const satchel = this.effectiveSatchel();
    if (satchel.includes("master-key") && !this.masterKeyFlankUsed) {
      this.masterKeyFlankUsed = true;
      this.showRelicNotice("finale_relic_master_key");
      this.playMasterKeyOpeningCue();
      this.band.setObjective("Type flank through the Master-Key opening.");
      const flankTarget = this.makeWindowStrikeWord({
        scene: this,
        word: "flank",
        x: this.scale.width * 0.15,
        y: 500,
        fontSize: 38,
        onComplete: () => {
          playChime();
          this.damageLordResolve(2);
          this.clearActiveTargets();
          // Deal bonus damage — Lord flickers
          this.tweens.add({
            targets: this.quietLordContainer,
            alpha: { from: this.quietLordContainer.alpha, to: 0.55 },
            duration: 300,
            yoyo: true,
            onComplete: () => this.startPhase2bMainRounds(),
          });
        },
      }, {
        kind: "mote",
        color: UI_HEX.brass,
        sourceX: this.scale.width * 0.15,
        sourceY: 548,
        ringRadius: 36,
      });
      this.registerActiveTarget(flankTarget, { idleFloat: true });
      return;
    }

    this.startPhase2bMainRounds();
  }

  // §5.5.11 — Phase 2 companion payoffs:
  //   glass-fish  — lights a dark corridor when the Lord teleports (extra hit window)
  //   lantern-moth — lights the throne when shadow falls (extra hit window)
  //   wisp-cat   — opens a hidden flank (extra phrase target mid-phase)
  //
  // These are wired into startPhase2bMainRounds as injected hit windows.

  private startPhase2bMainRounds(): void {
    const satchel = this.effectiveSatchel();
    const hasGlassFish = satchel.includes("glass-fish");
    const hasLanternMoth = satchel.includes("lantern-moth");
    const hasWispCat = satchel.includes("wisp-cat");
    this.band.setObjective("Clear all three duel words before the Lord steadies.");

    // Round 1: 3 words from BATTLE_WORD_BANK simultaneously
    const round1Words = pickAdaptiveWords(
      BATTLE_WORD_BANK as readonly string[],
      3,
      this.store.get().keyStats,
    );
    this.phase2Round1Words = round1Words;

    let remaining = 3;
    for (let i = 0; i < 3; i++) {
      const word = round1Words[i]!;
      const wordPos = this.lordDuelWordPosition(i, 3, 518);
      const target = this.makeLordWord({
        scene: this,
        word,
        x: wordPos.x,
        y: wordPos.y,
        fontSize: 40,
        onComplete: () => {
          playChime();
          remaining -= 1;
          if (remaining === 0) {
            this.clearActiveTargets();

            // §5.5.9 — glass-fish: Lord teleports — light the dark corridor
            if (hasGlassFish) {
              this.applyGlassFishHitWindow(() => {
                // §5.5.9 — wisp-cat: open a hidden flank mid-phase
                if (hasWispCat) {
                  this.applyWispCatFlank(() => this.onPhase2Round1Done());
                } else {
                  this.onPhase2Round1Done();
                }
              });
            } else if (hasWispCat) {
              this.applyWispCatFlank(() => this.onPhase2Round1Done());
            } else {
              this.onPhase2Round1Done();
            }
          }
        },
      });
      this.registerActiveTarget(target, { idleFloat: true, idleIndex: i });
    }

    // §5.5.9 — lantern-moth: lights throne when shadow falls (injected ~halfway through)
    if (hasLanternMoth) {
      this.time.delayedCall(4000, () => this.applyLanternMothHitWindow());
    }
  }

  // §5.5.9 — glass-fish: brief flash + bonus hit window word
  private applyGlassFishHitWindow(onDone: () => void): void {
    this.showRelicNotice("finale_companion_glass_fish", "ally");
    this.band.setObjective("Type light while the glass-fish opens the corridor.");
    const companion = this.showFinaleCompanionAction("glass-fish");
    // Flash the screen briefly (light corridor effect)
    playCameraFlash(this, 400, 160, 220, 255, false);
    this.time.delayedCall(500, () => {
      const wordPos = { x: this.scale.width * 0.64, y: 560 };
      this.playGlassFishCorridorCue();
      const bonusTarget = this.makeWindowStrikeWord({
        scene: this,
        word: "light",
        x: wordPos.x,
        y: wordPos.y,
        fontSize: 40,
        onComplete: () => {
          playChime();
          this.clearActiveTargets();
          // Extra hit on the Lord
          this.tweens.add({
            targets: this.quietLordContainer,
            alpha: { from: this.quietLordContainer.alpha, to: 0.5 },
            duration: 300,
            yoyo: true,
            onComplete: () => {
              playActorAttention(this, companion, { scale: 1.05, durationMs: 220 });
              this.dismissFinaleCompanionAction(companion, this.scale.width * 0.48, 610);
              onDone();
            },
          });
        },
      }, {
        kind: "bubble",
        color: 0xa7d2dd,
        sourceX: wordPos.x,
        sourceY: wordPos.y + 46,
        ringRadius: 38,
      });
      this.registerActiveTarget(bonusTarget, { idleFloat: true });
    });
  }

  // §5.5.9 — lantern-moth: lights throne when shadow falls
  private applyLanternMothHitWindow(): void {
    // Only fires if there are still live targets in play (avoid double-clear)
    if (this.activeTargets.length === 0) return;
    this.showRelicNotice("finale_companion_lantern_moth", "ally");
    this.band.setObjective("Type throne before the lantern-moth's light fades.");
    const companion = this.showFinaleCompanionAction("lantern-moth");
    // Warm light overlay
    const throneLight = this.add.graphics().setDepth(3).setAlpha(0);
    throneLight.fillStyle(0xffd080, 0.18);
    throneLight.fillRect(0, 0, this.scale.width, this.scale.height);
    this.tweens.add({
      targets: throneLight,
      alpha: 1,
      duration: 400,
      yoyo: true,
      hold: 1200,
      onComplete: () => throneLight.destroy(),
    });
    this.playLanternMothThroneCue();

    // Spawn a bonus hit-window word on the side
    const bonusTarget = this.makeWindowStrikeWord({
      scene: this,
      word: "throne",
      x: this.scale.width * 0.15,
      y: 460,
      fontSize: 36,
      onComplete: () => {
        playChime();
        // Extra hit — Lord flickers
        this.tweens.add({
          targets: this.quietLordContainer,
          alpha: { from: this.quietLordContainer.alpha, to: 0.6 },
          duration: 250,
          yoyo: true,
        });
        playActorAttention(this, companion, { scale: 1.05, durationMs: 220 });
        this.dismissFinaleCompanionAction(companion, 330, 510);
        this.typingInput.unregister(bonusTarget);
        const idx = this.activeTargets.indexOf(bonusTarget);
        if (idx >= 0) this.activeTargets.splice(idx, 1);
        bonusTarget.destroy();
      },
    }, {
      kind: "mote",
      color: 0xffd080,
      sourceX: this.scale.width * 0.15,
      sourceY: 510,
      ringRadius: 36,
    });
    this.registerActiveTarget(bonusTarget, { idleFloat: true });
    this.time.delayedCall(5200, () => {
      if (companion.scene) this.dismissFinaleCompanionAction(companion, 330, 510);
    });
  }

  // §5.5.11 — the Lord's whirlwind attack between rounds. Wren must type
  // "hold" to clear it before the duel continues. If Wind-Phrase + Quiet
  // Chant are both in the satchel, the whirlwind is permanently canceled:
  // a one-time narration acknowledges the cancel on first call, subsequent
  // calls skip silently so the duel just flows past it.
  private runWhirlwindAttack(onDone: () => void): void {
    if (this.whirlwindCanceled) {
      if (!this.whirlwindCancelAnnounced) {
        this.whirlwindCancelAnnounced = true;
        this.showRelicNotice("finale_relic_windphrase_chant");
        this.band.setObjective("Wind-Phrase and Quiet-Chant cancel the whirlwind.");
        this.playWhirlwindCancelCue();
        const pulse = this.add.graphics().setDepth(3).setAlpha(0);
        pulse.fillStyle(PALETTE_HEX.frost, 0.22);
        pulse.fillRect(0, 0, this.scale.width, this.scale.height);
        this.tweens.add({
          targets: pulse,
          alpha: 1,
          duration: 350,
          yoyo: true,
          hold: 250,
          onComplete: () => {
            pulse.destroy();
            this.time.delayedCall(1100, () => onDone());
          },
        });
        return;
      }
      onDone();
      return;
    }

    this.narration.say("finale_phase2_whirlwind");
    this.band.setObjective("Type hold to brace through the whirlwind.");

    const overlay = this.add.graphics().setDepth(2).setAlpha(0);
    overlay.fillStyle(PALETTE_HEX.dim, 0.28);
    overlay.fillRect(0, 0, this.scale.width, this.scale.height);

    const swirl = this.add.graphics().setDepth(4).setAlpha(0);
    swirl.lineStyle(2, PALETTE_HEX.frost, 0.6);
    for (let r = 30; r <= 110; r += 20) {
      swirl.strokeCircle(0, 0, r);
    }
    swirl.x = this.scale.width / 2;
    swirl.y = 330;

    this.tweens.add({
      targets: [overlay, swirl],
      alpha: 1,
      duration: 350,
    });
    const swirlTween = this.tweens.add({
      targets: swirl,
      rotation: Math.PI * 4,
      duration: 6000,
    });

    playCameraShake(this, 240, 0.004);

    const wordPos = this.lordDuelWordPosition(1, 2, 480);
    const windowMs = Math.round(9500 * getSlowModeDurationMult());
    const barW = 240;
    const barBg = this.add.rectangle(wordPos.x, wordPos.y + 44, barW, 8, 0x1e1a24, 0.85).setDepth(5);
    const barFill = this.add.rectangle(wordPos.x - barW / 2, wordPos.y + 44, barW, 6, UI_HEX.brass, 0.95).setOrigin(0, 0.5).setDepth(6);
    const barTween = this.tweens.add({
      targets: barFill,
      displayWidth: 0,
      duration: windowMs,
      ease: "Linear",
    });

    let settled = false;
    const closeWhirlwind = (snuffed: boolean): void => {
      if (settled) return;
      settled = true;
      this.whirlwindTimer?.remove();
      this.whirlwindTimer = null;
      barTween.stop();
      barBg.destroy();
      barFill.destroy();
      swirlTween.stop();
      this.clearActiveTargets();
      if (snuffed) {
        this.candles = candleAfterHit(this.candles);
        this.waveCandleLost = true;
        this.redrawCandles();
        playCandleSnuff();
        playDamageThud();
        flashDamageVignette(this);
        this.band.showNotice("The whirlwind snuffs a candle!", { label: "whirlwind" });
      }
      this.tweens.add({
        targets: [overlay, swirl],
        alpha: 0,
        duration: 350,
        onComplete: () => {
          overlay.destroy();
          swirl.destroy();
          if (snuffed && this.candles <= 0) {
            this.runLossEnding();
            return;
          }
          this.time.delayedCall(400, () => onDone());
        },
      });
    };

    this.whirlwindTimer = this.time.delayedCall(windowMs, () => closeWhirlwind(true));

    const defenseTarget = this.makeWhirlwindDefenseWord({
      scene: this,
      word: "hold",
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 48,
      onComplete: () => {
        playChime();
        closeWhirlwind(false);
      },
    }, swirl);
    this.registerActiveTarget(defenseTarget, { idleFloat: true });
  }

  // §5.5.9 — wisp-cat: extra phrase target spawns mid-phase (flank)
  private applyWispCatFlank(onDone: () => void): void {
    this.showRelicNotice("finale_companion_wisp_cat", "ally");
    this.band.setObjective("Type flank through the wisp-cat opening.");
    const companion = this.showFinaleCompanionAction("wisp-cat");
    this.playWispCatFlankCue();
    const flankTarget = this.makeWindowStrikeWord({
      scene: this,
      word: "flank",
      x: this.scale.width * 0.85,
      y: 500,
      fontSize: 38,
      onComplete: () => {
        playChime();
        this.damageLordResolve(2);
        this.clearActiveTargets();
        // Extra hit
        this.tweens.add({
          targets: this.quietLordContainer,
          alpha: { from: this.quietLordContainer.alpha, to: 0.55 },
          duration: 300,
          yoyo: true,
          onComplete: () => {
            playActorAttention(this, companion, { scale: 1.05, durationMs: 220 });
            this.dismissFinaleCompanionAction(companion, this.scale.width * 0.88, 735);
            onDone();
          },
        });
      },
    }, {
      kind: "mist",
      color: 0x9fb69a,
      sourceX: this.scale.width * 0.85,
      sourceY: 550,
      ringRadius: 36,
    });
    this.registerActiveTarget(flankTarget, { idleFloat: true });
  }

  private onPhase2Round1Done(): void {
    this.narration.say("finale_phase2_wavers");
    this.band.setObjective("The Quiet Lord wavers; brace for his answer.");
    this.tweens.add({
      targets: this.quietLordContainer,
      alpha: { from: 1.0, to: 0.6 },
      duration: 500,
      ease: "Sine.easeOut",
      onComplete: () => {
        this.tweens.add({
          targets: this.quietLordContainer,
          alpha: 0.85,
          duration: 500,
          ease: "Sine.easeIn",
        });
      },
    });
    // Strikethrough fades to half opacity
    this.tweens.add({
      targets: this.strikeLineGraphic,
      alpha: 0.5,
      duration: 700,
    });

    this.time.delayedCall(1200, () =>
      this.runWhirlwindAttack(() => this.startPhase2bRound2()),
    );
  }

  private startPhase2bRound2(): void {
    // Round 2: 3 more words with no overlap
    this.band.setObjective("Clear the last three duel words.");
    const allWords = (BATTLE_WORD_BANK as readonly string[]).filter(
      (w) => !this.phase2Round1Words.includes(w),
    );
    const round2Words = pickAdaptiveWords(
      allWords,
      3,
      this.store.get().keyStats,
    );

    let remaining = 3;
    for (let i = 0; i < 3; i++) {
      const word = round2Words[i]!;
      const wordPos = this.lordDuelWordPosition(i, 3, 518);
      const target = this.makeLordWord({
        scene: this,
        word,
        x: wordPos.x,
        y: wordPos.y,
        fontSize: 40,
        onComplete: () => {
          playChime();
          remaining -= 1;
          if (remaining === 0) {
            this.clearActiveTargets();
            this.onPhase2Round2Done();
          }
        },
      });
      this.registerActiveTarget(target, { idleFloat: true, idleIndex: i });
    }
  }

  private onPhase2Round2Done(): void {
    this.narration.say("finale_phase3_word_burns");
    this.band.setObjective("His word burns open; prepare for the capital answer.");

    // §5.5.11 — force duel: Lord visually cracks open (camera shake)
    if (this.isForceDuel) {
      this.playForceLordCrackCue("open");
      playCameraShake(this, 300, 0.01);
    }

    // §5.5.11 — kindness duel: Lord shrinks rather than cracks
    const targetScale = this.isKindnessDuel ? 0.6 : 1.0;
    const targetAlpha = this.isKindnessDuel ? 0.5 : 0.4;

    this.tweens.add({
      targets: this.quietLordContainer,
      alpha: { from: 0.85, to: targetAlpha },
      scaleX: targetScale,
      scaleY: targetScale,
      duration: 400,
      ease: "Sine.easeOut",
      onComplete: () => {
        this.tweens.add({
          targets: this.quietLordContainer,
          alpha: 0.7,
          duration: 600,
          ease: "Sine.easeIn",
        });
      },
    });

    // Strikethrough line fully disappears
    this.tweens.add({
      targets: this.strikeLineGraphic,
      alpha: 0,
      duration: 500,
      onComplete: () => this.strikeLineGraphic.destroy(),
    });
    // "Again." now glows
    this.tweens.add({
      targets: this.againText,
      duration: 700,
      onComplete: () => {
        this.againText.setColor("#b8a8f0");
      },
    });

    this.time.delayedCall(1400, () =>
      this.runWhirlwindAttack(() => this.startPhase2Depth()),
    );
  }

  // ─── PHASE 2 — input-depth climax (§5.5.11 fork + goal 4) ───────────────────
  //
  // The duel's last counter is MIXED-CASE case-sensitive (`unMAKE` — lowercase
  // head, Shift for the capital tail), matching the Forge boss's `stand DOWN`
  // peak demand. A FORCE duel chains a SECOND mixed-case counter (past the Forge
  // boss). A KINDNESS duel keeps one, but punishes a slip: the first miss on a
  // word costs a candle (cleaner play demanded). Mixed-case (Shift) is used
  // rather than Alt: holding Alt while typing produces dead-keys/special chars
  // on macOS, which would make a required-Alt beat untypeable there.

  private startPhase2Depth(): void {
    if (this.runOver) return;
    this.band.setObjective("Mind the capitals in the Quiet Lord's word.");
    // Lowercase head so the claim captures no Shift (routes onComplete); the
    // capital tail then requires Shift via case-sensitive matching. Force gets a
    // second, deeper counter.
    const words = this.isForceDuel ? ["unMAKE", "unBIND"] : ["unMAKE"];
    this.runDepthWords(words, 0);
  }

  private runDepthWords(words: string[], idx: number): void {
    if (this.runOver) return;
    if (idx >= words.length) {
      this.onSpellWordComplete();
      return;
    }
    const word = words[idx]!;
    this.kindnessMissCharged = false; // throttle: one candle per beat
    const lead =
      idx === 0
        ? "Answer in his own hand — mind the capitals:"
        : "Again, deeper — his name this time:";
    this.setNarrator(`${lead}  ${word}`, "Runa");
    this.band.setObjective("Mind the capitals in the Quiet Lord's word.");

    const wordPos = this.lordDuelWordPosition(idx, words.length, 520);
    let target!: TextWordTarget;
    target = this.makeLordWord({
      scene: this,
      word,
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 52,
      caseSensitive: true,
      onMiss: this.isKindnessDuel ? () => this.chargeKindnessMiss(target) : undefined,
      onComplete: () => {
        if (this.runOver) return;
        playChime();
        this.clearActiveTargets();
        this.time.delayedCall(idx + 1 < words.length ? 500 : 0, () =>
          this.runDepthWords(words, idx + 1),
        );
      },
    }, {
      kind: "ember",
      color: this.isForceDuel ? UI_HEX.ember : UI_HEX.brass,
      ringRadius: 44,
    });
    this.registerActiveTarget(target, { idleFloat: true, idleIndex: idx });
  }

  // §5.5.11 kindness duel: a slip during a counter beat costs a candle, but at
  // most once per beat (kindnessMissCharged is reset when the beat spawns) so a
  // single fumble doesn't cascade into an instant loss.
  private chargeKindnessMiss(target?: TextWordTarget): void {
    if (this.runOver || this.kindnessMissCharged) return;
    this.kindnessMissCharged = true;
    this.playKindnessMissCue(target);
    this.narration.say("finale_kindness_slip");
    this.loseCandle();
  }

  private playKindnessMissCue(target?: TextWordTarget): void {
    const sourceX = target?.getAnchorX() ?? this.scale.width / 2;
    const sourceY = target?.getAnchorY() ?? this.scale.height / 2;
    const wardX = this.wallWard?.scene ? this.wallWard.x : WALL_WARD.x;
    const wardY = this.wallWard?.scene ? this.wallWard.y - 34 : WALL_WARD.y - 34;

    playClaimLine(
      this,
      sourceX,
      sourceY + 6,
      wardX,
      wardY,
      { color: UI_HEX.ember, depth: 9, durationMs: 420 },
    );

    const flare = this.add.container(sourceX, sourceY).setDepth(9);
    playBodyImpact(this, flare, {
      kind: "ember",
      color: UI_HEX.ember,
      depth: 10,
      ringRadius: 38,
      count: 9,
      durationMs: 380,
    });
    this.time.delayedCall(440, () => flare.destroy());
  }

  private onSpellWordComplete(): void {
    this.band.setObjective("Again is loose; rebuild the final phrase.");
    this.tweens.add({
      targets: this.quietLordContainer,
      alpha: 0,
      duration: 800,
      ease: "Sine.easeIn",
      onComplete: () => {
        // Again. text stays visible — move it to screen center
        this.startPhase3();
      },
    });
  }

  // ─── PHASE 3 — The Final Phrase ─────────────────────────────────────────────

  private startPhase3(): void {
    this.destroyResolveBar();
    this.clearActiveTargets();

    const satchel = this.effectiveSatchel();
    const hasAnyCompanion = COMPANION_IDS.some((id) => satchel.includes(id));
    const walkedAlone = satchel.length === 0;

    // §5.5.11 — Walked Alone (no allies, no creature): music fades smoothly out to silence
    if (walkedAlone || !hasAnyCompanion) {
      this.ambientHandle?.setVolume?.(0, 1200);
      this.ambientMutedByWalkAlone = true;
    }

    // Pull the surviving word out of the Quiet Lord, then bring Wren back into
    // the courtyard. The final phrase now travels between a visible speaker
    // and a wounded remnant instead of resolving as text floating over the UI.
    this.quietLordContainer.remove(this.againText);
    this.quietLordContainer.destroy();
    this.transitionToPlate(PLATE_DAWN, 0xf5c86b, () => {}, { durationMs: 1100 });
    if (this.strikeLineGraphic?.scene) {
      this.strikeLineGraphic.destroy();
    }
    const remnantX = this.scale.width / 2 + 180;
    const remnantY = QUIET_LORD_FOOT_Y - 240;
    this.drawWrenDefender(620, WALL_WARD.y, 6);
    this.againText.setPosition(remnantX, remnantY);
    this.againText.setColor("#d4b8ff");
    this.againText.setDepth(10);
    this.drawAgainRemnant();
    this.attendSpeaker("Again");
    playSceneEventPulse(this, {
      kind: "mote",
      color: 0xd4b8ff,
      x: this.againText.x,
      y: QUIET_LORD_FOOT_Y,
      depth: 6,
      ringWidth: 280,
      ringHeight: 68,
      spreadX: 150,
      spreadY: 34,
      count: 10,
      alpha: 0.1,
      durationMs: 560,
    });

    // Let the remnant settle into the scar while Wren steps into frame.
    this.tweens.add({
      targets: this.againText,
      x: remnantX,
      y: remnantY,
      duration: 600,
      ease: "Sine.easeOut",
      onComplete: () => {
        this.againText.setStyle({ fontSize: `${FINAL_AGAIN_FONT_SIZE}px` });
      },
    });

    // Softly dim the dawn sky slightly so the final phrase reads crisply.
    const dimOverlay = this.add.graphics().setDepth(2);
    dimOverlay.fillStyle(0x000000, 0.14);
    dimOverlay.fillRect(0, 0, this.scale.width, this.scale.height);

    this.time.delayedCall(800, () => this.deliverFinalPhrase());
  }

  private drawAgainRemnant(): void {
    const remnant = this.add
      .container(this.againText.x, QUIET_LORD_FOOT_Y)
      .setDepth(7)
      .setAlpha(0)
      .setScale(0.92);

    if (this.textures.exists("battle-prop-again-scar")) {
      const scarImg = this.add
        .image(0, 6, "battle-prop-again-scar")
        .setOrigin(0.5, 0.5);
      scarImg.setScale(420 / scarImg.width);
      remnant.add(scarImg);
    } else {
      const scar = this.add.graphics();
      scar.fillStyle(0x05040a, 0.4);
      scar.fillPoints([
        new Phaser.Geom.Point(-194, 18),
        new Phaser.Geom.Point(-148, -7),
        new Phaser.Geom.Point(-82, 4),
        new Phaser.Geom.Point(-28, -12),
        new Phaser.Geom.Point(36, 1),
        new Phaser.Geom.Point(92, -9),
        new Phaser.Geom.Point(154, 5),
        new Phaser.Geom.Point(196, 22),
        new Phaser.Geom.Point(132, 34),
        new Phaser.Geom.Point(52, 29),
        new Phaser.Geom.Point(-26, 37),
        new Phaser.Geom.Point(-112, 31),
      ], true);
      scar.fillStyle(0x21172f, 0.38);
      scar.fillTriangle(-142, 5, -112, -30, -86, 11);
      scar.fillTriangle(-32, 3, -6, -42, 20, 6);
      scar.fillTriangle(86, 7, 118, -25, 142, 14);

      scar.lineStyle(2, 0xd4b8ff, 0.4);
      for (const crack of [
        [-182, 18, -120, 6, -70, 15],
        [-96, 28, -38, 8, 18, 20],
        [24, 20, 78, 5, 152, 18],
        [-8, -5, -2, -26, 6, -39],
      ] as const) {
        scar.beginPath();
        scar.moveTo(crack[0], crack[1]);
        scar.lineTo(crack[2], crack[3]);
        scar.lineTo(crack[4], crack[5]);
        scar.strokePath();
      }
      scar.lineStyle(1, UI_HEX.brass, 0.28);
      scar.lineBetween(-146, 24, -78, 14);
      scar.lineBetween(42, 16, 116, 25);
      scar.fillStyle(0xd4b8ff, 0.24);
      scar.fillCircle(-64, 13, 4);
      scar.fillCircle(74, 10, 3.5);
      scar.fillStyle(UI_HEX.brass, 0.24);
      scar.fillCircle(164, 20, 3);

      remnant.add(scar);
    }
    this.tweens.add({
      targets: remnant,
      alpha: 0.82,
      scale: 1,
      duration: 420,
      ease: "Sine.easeOut",
    });

    addContainerWake(this, remnant, {
      kind: "mote",
      intervalMs: 520,
      spreadX: 165,
      spreadY: 28,
      color: 0xd4b8ff,
      alpha: 0.14,
      size: 2.6,
      depth: 7.2,
      driftX: 22,
      driftY: -40,
      durationMs: 1050,
    });
  }

  private deliverFinalPhrase(): void {
    const phrase = selectFinalPhrase(this.effectiveSatchel());
    const words = phrase.split(" ");
    this.band.setObjective("Type the final phrase into Again.");
    this.runFinalPhraseWords(words, 0);
  }

  private runFinalPhraseWords(words: string[], idx: number): void {
    if (idx >= words.length) {
      this.time.delayedCall(600, () => this.onFinalPhraseComplete());
      return;
    }
    const word = words[idx]!;
    this.band.setObjective(`Final phrase ${idx + 1}/${words.length}: type ${word}.`);

    const wordPos = this.finalPhraseWordPosition(idx);
    const target = this.makeFinalPhraseWord({
      scene: this,
      word,
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 44,
      onComplete: () => {
        // Cancel any pending brass-songbird stall timer for this word
        if (this.brassSongbirdStallTimer) {
          this.brassSongbirdStallTimer.remove();
          this.brassSongbirdStallTimer = null;
        }
        this.brassSongbirdActiveTarget = null;

        playChime();
        // Brighten the Again. text slightly
        const currentAlpha = this.againText.alpha;
        this.tweens.add({
          targets: this.againText,
          alpha: Math.min(1, currentAlpha + 0.05),
          duration: 200,
        });
        // Step up screen brightness overlay
        this.brightnessAlpha = Math.min(0.15, this.brightnessAlpha + 0.02);
        this.screenBrightnessOverlay.clear();
        this.screenBrightnessOverlay.fillStyle(0xffffff, this.brightnessAlpha);
        this.screenBrightnessOverlay.fillRect(0, 0, this.scale.width, this.scale.height);
        this.screenBrightnessOverlay.setAlpha(1);

        this.time.delayedCall(200, () => {
          this.runFinalPhraseWords(words, idx + 1);
        });
      },
    });
    this.registerActiveTarget(target, { idleFloat: true, idleIndex: idx });
    this.brassSongbirdActiveTarget = target;

    // §5.5.9 — brass-songbird: if Wren stalls >4s on a word, sing the next 3 letters
    const satchel = this.effectiveSatchel();
    if (satchel.includes("brass-songbird")) {
      this.brassSongbirdStallTimer = this.time.delayedCall(4000, () => {
        this.brassSongbirdStallTimer = null;
        if (this.brassSongbirdActiveTarget === target) {
          this.applyBrassSongbirdHint(target);
        }
      });
    }
  }

  // §5.5.9 — brass-songbird: auto-fill the next 3 characters of the stalled word
  private applyBrassSongbirdHint(target: TextWordTarget): void {
    this.showRelicNotice("finale_companion_songbird", "ally");
    const companion = this.showFinaleCompanionAction("brass-songbird");
    playActorAttention(this, companion, { scale: 1.05, durationMs: 220 });
    this.playBrassSongbirdHintCue(target);
    this.time.delayedCall(1350, () => {
      if (companion.scene) {
        this.dismissFinaleCompanionAction(companion, this.scale.width * 0.56, 485);
      }
    });

    // Simulate the song by injecting the next three untyped characters. Use the
    // target cursor's remaining text so a partial word gets continued, not
    // restarted from its first letter.
    const hintChars = target.rawRemaining().slice(0, 3);
    for (const ch of hintChars) {
      this.typingInput.handleChar(ch, { spell: false });
    }
  }

  private onFinalPhraseComplete(): void {
    this.clearActiveTargets();
    this.band.setObjective("Again is sealed; watch the final mark.");
    // §5.5.10 — the period click-in. The word the realms spelled out letter by
    // letter (A → Ag → … → Again, no period) completes HERE: after a still beat
    // on "Again", the period SNAPS into place — "that's been the word the whole
    // time." A discrete beat before the white-out.
    this.runPeriodSeal(() => this.runWinFlash());
  }

  private runPeriodSeal(onDone: () => void): void {
    // The period, slammed in at the right edge of the grounded "Again". Same
    // serif/size/colour so it reads as the word completing, not a new element.
    const rightEdge = this.againText.x + this.againText.width / 2;
    const period = this.add
      .text(rightEdge, this.againText.y, ".", {
        fontFamily: SERIF,
        fontSize: `${FINAL_AGAIN_FONT_SIZE}px`,
        color: "#d4b8ff",
      })
      .setOrigin(0, 0.5)
      .setDepth(10)
      .setAlpha(0)
      .setScale(3);

    // A still beat on "Again" (no period) so the absence registers — then snap.
    this.time.delayedCall(800, () => {
      playPeriodSnapSting();
      playCameraShake(this, 120, 0.004);
      playBodyImpact(this, this.againText, {
        kind: "mote",
        color: 0xd4b8ff,
        offsetX: this.againText.width / 2,
        offsetY: 4,
        depth: 11,
        ringRadius: 46,
        count: 9,
        durationMs: 360,
      });
      this.tweens.add({
        targets: period,
        alpha: 1,
        scale: 1,
        duration: 160,
        ease: "Back.easeOut",
      });
      // A small punch on the whole word as the period seats.
      this.tweens.add({
        targets: this.againText,
        scale: { from: 1, to: 1.06 },
        duration: 160,
        yoyo: true,
        ease: "Sine.easeOut",
      });
      this.time.delayedCall(600, () => {
        this.setNarrator(
          "He never wanted the story to end — so he kept scratching the pages back to the beginning. With a period, the sentence can finally rest.",
          "Runa",
        );
      });
      // Hold the realization, then carry on to the white-out.
      this.time.delayedCall(3400, onDone);
    });
  }

  private runWinFlash(): void {
    this.ambientHandle?.setIntensity?.("dawn");
    const whiteFlash = this.add.graphics().setDepth(50);
    whiteFlash.fillStyle(0xfff4dd, 1);
    whiteFlash.fillRect(0, 0, this.scale.width, this.scale.height);
    whiteFlash.setAlpha(0);

    this.tweens.add({
      targets: whiteFlash,
      alpha: 1,
      duration: 650,
      ease: "Sine.easeIn",
      onComplete: () => {
        this.time.delayedCall(500, () => {
          whiteFlash.setAlpha(0);
          this.cameras.main.fadeOut(900, 18, 14, 16);
          this.cameras.main.once(
            Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
            () => {
              this.store.update((s) => {
                s.realms["great-battle"] = { cleared: true, choices: {} };
                if (s.codex) {
                  s.codex.runsCompleted = (s.codex.runsCompleted ?? 0) + 1;
                }
              });
              this.runEpilogueBeat1();
            },
          );
        });
      },
    });
  }

  private bindEpilogueAdvance(onNext: () => void, label: string, delayMs = 900): void {
    if (this.epilogueKeyHandler) {
      window.removeEventListener("keydown", this.epilogueKeyHandler, true);
      this.epilogueKeyHandler = null;
    }
    this.epiloguePointerTimer?.remove();
    this.epiloguePointerTimer = null;
    if (this.epiloguePointerListener) {
      this.input.off("pointerdown", this.epiloguePointerListener);
      this.epiloguePointerListener = null;
    }
    const displayLabel = isTouchDevice()
      ? label
          .replace(/^Press Space, Enter, or click\b/, "Tap anywhere or press Enter")
          .replace(/^Press Space or Enter\b/, "Tap anywhere or press Enter")
      : label;
    const hint = this.add
      .text(this.scale.width / 2, this.scale.height - 74, displayLabel, {
        fontFamily: SERIF,
        fontSize: "22px",
        fontStyle: "italic",
        color: "#f2dfbc",
        stroke: "#0b0a0f",
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(20)
      .setInteractive({ useHandCursor: true });
    let fired = false;
    const go = (): void => {
      if (fired) return;
      fired = true;
      if (this.epilogueKeyHandler) {
        window.removeEventListener("keydown", this.epilogueKeyHandler, true);
        this.epilogueKeyHandler = null;
      }
      this.epiloguePointerTimer?.remove();
      this.epiloguePointerTimer = null;
      if (this.epiloguePointerListener) {
        this.input.off("pointerdown", this.epiloguePointerListener);
        this.epiloguePointerListener = null;
      }
      hint.destroy();
      onNext();
    };
    this.epiloguePointerTimer = this.time.delayedCall(delayMs, () => {
      this.epiloguePointerTimer = null;
      if (fired) return;
      this.tweens.add({ targets: hint, alpha: 0.9, duration: 480 });
      hint.once("pointerdown", go);
      this.epiloguePointerListener = go;
      this.input.once("pointerdown", go);
      const handler = (ev: KeyboardEvent): void => {
        if (ev.key === " " || ev.key === "Enter") {
          ev.preventDefault();
          go();
        }
      };
      this.epilogueKeyHandler = handler;
      window.addEventListener("keydown", handler, true);
    });
  }

  /** Epilogue Beat 1 — Dawn Over Holdfast + Runa's farewell. */
  private runEpilogueBeat1(): void {
    this.clearActiveTargets();
    this.input.keyboard?.off("keydown", this.onKeyDown, this);
    this.events.off(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate, this);
    this.tweens.killAll();
    this.children.removeAll(true);
    this.ambientHandle?.setIntensity?.("dawn");
    if (this.ambientMutedByWalkAlone) {
      this.ambientMutedByWalkAlone = false;
      this.ambientHandle?.setVolume?.(0.55, 2200);
    }

    const { width, height } = this.scale;
    const bg = this.add.image(width / 2, height / 2, PLATE_DAWN).setDepth(-20);
    bg.setScale(Math.max(width / Math.max(1, bg.width), height / Math.max(1, bg.height)));
    const dawnWash = this.add.graphics().setDepth(-10);
    dawnWash.fillGradientStyle(0x2d1e15, 0x2d1e15, 0x000000, 0x000000, 0.14, 0.14, 0.04, 0.04);
    dawnWash.fillRect(0, 0, width, height);

    if (this.textures.exists("band-portrait-runa")) {
      const runa = this.add.image(width * 0.24, height * 0.86, "band-portrait-runa").setOrigin(0.5, 1).setDepth(2).setAlpha(0);
      runa.setScale(340 / runa.height);
      this.tweens.add({ targets: runa, alpha: 0.96, duration: 900 });
    }

    const plateCx = width * 0.35 + 480;
    const plateCy = 425;
    const shadow = this.add.graphics().setDepth(4);
    shadow.fillStyle(0x160f08, 0.28);
    shadow.fillRoundedRect(plateCx - 480 + 8, plateCy - 150 + 12, 960, 300, 14);
    const plate = makeParchmentPlate(this, 960, 300, { alpha: 0.98 })
      .setPosition(plateCx, plateCy)
      .setDepth(5);
    void plate;
    if (this.textures.exists(UI_TEXTURES.waxSeal)) {
      this.add
        .image(plateCx, 280, UI_TEXTURES.waxSeal)
        .setDisplaySize(56, 56)
        .setDepth(6);
    }

    this.add
      .text(plateCx, 344, "Dawn Over Holdfast", {
        fontFamily: SERIF,
        fontSize: "46px",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5)
      .setDepth(6);
    this.add
      .text(
        plateCx,
        452,
        "“The ink dries warm this morning. Every realm you answered remembers its own voice again — and for the first time in a hundred quiet years, I do not need to keep watch alone.”\n— Runa",
        {
          fontFamily: SERIF,
          fontSize: "26px",
          fontStyle: "italic",
          color: UI_CSS.inkSoft,
          align: "center",
          wordWrap: { width: 840 },
        },
      )
      .setOrigin(0.5)
      .setDepth(6);

    this.cameras.main.fadeIn(800, 255, 240, 210);
    this.bindEpilogueAdvance(() => this.runEpilogueBeat2(), "Press Space or Enter for Homecoming");
  }

  /** Epilogue Beat 2 — Homecoming with sibling + named companions + typewriter. */
  private runEpilogueBeat2(): void {
    this.events.off(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate, this);
    this.tweens.killAll();
    this.children.removeAll(true);
    const { width, height } = this.scale;
    const state = this.store.get();
    const isBoy = state.wrenGender === "boy";
    const machine = state.typewriterName || "Bjarn";

    this.cameras.main.setBackgroundColor(0x1f1916);
    const studyBg = this.add.image(width / 2, height / 2, PLATE_STUDY).setDepth(-20);
    studyBg.setScale(
      Math.max(width / Math.max(1, studyBg.width), height / Math.max(1, studyBg.height)),
    );
    const veil = this.add.graphics().setDepth(-10);
    veil.fillStyle(0x16110e, 0.28);
    veil.fillRect(0, 0, width, height);

    // Sibling homecoming sprite (boy Wren → Saga, girl Wren → Magnus).
    const sibKey =
      !isBoy && this.textures.exists("finale-ally-magnus")
        ? "finale-ally-magnus"
        : "finale-ally-sibling";
    if (this.textures.exists(sibKey)) {
      const sib = this.add.image(width * 0.21, height * 0.86, sibKey).setOrigin(0.5, 1).setDepth(2);
      sib.setScale(310 / sib.height);
    }

    // Recruited companions arrayed along the hearthline.
    const compSpecs = [
      { id: "snow-fox-cub", key: "finale-companion-snow-fox", label: "Snow-Fox" },
      { id: "glass-fish", key: "finale-companion-glass-fish", label: "Glass-Fish" },
      { id: "brass-songbird", key: "finale-companion-brass-songbird", label: "Brass-Songbird" },
      { id: "lantern-moth", key: "finale-companion-lantern-moth", label: "Lantern-Moth" },
      { id: "wisp-cat", key: "finale-companion-wisp-cat", label: "Wisp-Cat" },
    ].filter((c) => this.effectiveSatchel().includes(c.id) && this.textures.exists(c.key));
    compSpecs.forEach((c, i) => {
      const x = width * 0.45 + i * 188;
      const img = this.add.image(x, 775, c.key).setOrigin(0.5, 1).setDepth(3);
      img.setScale(116 / img.height);
      const displayName = state.companionNames?.[c.id] || c.label;
      const lbl = this.add
        .text(x, 798, displayName, {
          fontFamily: SERIF,
          fontSize: "20px",
          fontStyle: "italic",
          color: "#f2dfbc",
        })
        .setOrigin(0.5)
        .setDepth(5);
      const pillW = Math.max(94, lbl.width + 26);
      const pill = this.add.graphics().setDepth(4);
      pill.fillStyle(0x120d0a, 0.72);
      pill.fillRoundedRect(x - pillW / 2, 798 - 16, pillW, 32, 16);
      pill.lineStyle(1, UI_HEX.brass, 0.4);
      pill.strokeRoundedRect(x - pillW / 2, 798 - 16, pillW, 32, 16);
    });

    const msg = isBoy
      ? `Saga pins her drawing above the desk — seven doorways, all lit gold. ${machine} clicks softly by the window, and even the snow-fox settles beside the hearth.`
      : `Magnus grins from the study doorway, pretending he wasn't waiting up. ${machine} rests warm beside the Almanac, and Holdfast hums awake beneath the morning bells.`;

    const cardCx = width * 0.62;
    const cardCy = 340;
    const cardW = 960;
    const cardH = 290;
    const cardShadow = this.add.graphics().setDepth(3);
    cardShadow.fillStyle(0x090604, 0.42);
    cardShadow.fillRoundedRect(cardCx - cardW / 2 + 8, cardCy - cardH / 2 + 12, cardW, cardH, 14);
    makeParchmentPlate(this, cardW, cardH, { alpha: 0.97 })
      .setPosition(cardCx, cardCy)
      .setDepth(4);
    if (this.textures.exists(UI_TEXTURES.waxSeal)) {
      this.add
        .image(cardCx, 198, UI_TEXTURES.waxSeal)
        .setDisplaySize(56, 56)
        .setDepth(6);
    }

    this.add
      .text(cardCx, 268, "Homecoming", {
        fontFamily: SERIF,
        fontSize: "46px",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5)
      .setDepth(6);
    this.add
      .text(cardCx, 378, msg, {
        fontFamily: SERIF,
        fontSize: "25px",
        fontStyle: "italic",
        color: UI_CSS.inkSoft,
        align: "center",
        wordWrap: { width: 840 },
      })
      .setOrigin(0.5)
      .setDepth(6);

    this.cameras.main.fadeIn(650, 28, 22, 18);
    this.bindEpilogueAdvance(() => this.showCredits(), "Press Space or Enter for Credits");
  }

  // ─── Personalized Credits ───────────────────────────────────────────────────

  private showCredits(): void {
    this.clearActiveTargets();
    this.input.keyboard?.off("keydown", this.onKeyDown, this);
    this.events.off(Phaser.Scenes.Events.UPDATE, this.onSceneUpdate, this);
    this.tweens.killAll();
    this.children.removeAll(true);

    const state = this.store.get();
    const effects = getActiveRelicEffects(this.effectiveSatchel());
    const finalPhrase = selectFinalPhrase(this.effectiveSatchel());
    const alignment = effects.forceCount > effects.kindnessCount
      ? "Path of Force"
      : effects.kindnessCount > effects.forceCount
        ? "Path of Kindness"
        : effects.companionCount === 0
          ? "Walked Alone"
          : "Balanced Quill";
    const namedCompanions = [
      ["snow-fox-cub", "Snow-Fox"],
      ["glass-fish", "Glass-Fish"],
      ["brass-songbird", "Brass-Songbird"],
      ["lantern-moth", "Lantern-Moth"],
      ["wisp-cat", "Wisp-Cat"],
    ]
      .filter(([id]) => this.effectiveSatchel().includes(id))
      .map(([id, def]) => state.companionNames?.[id] || def);
    let hits = 0;
    let misses = 0;
    for (const ks of Object.values(state.keyStats)) {
      hits += ks.hits;
      misses += ks.misses;
    }
    const acc = hits + misses > 0 ? Math.round((hits / (hits + misses)) * 100) : 100;

    this.cameras.main.setBackgroundColor(0x0b0a0f);
    this.cameras.main.fadeIn(500, 11, 10, 15);

    const plateW = 960;
    const plateH = 560;
    const plateCy = 430;
    const plate = this.add.container(this.scale.width / 2, plateCy).setDepth(1).setAlpha(0);
    const shadow = this.add.graphics();
    shadow.fillStyle(0x040308, 0.52);
    shadow.fillRoundedRect(-plateW / 2 + 8, -plateH / 2 + 12, plateW, plateH, 16);
    const bg = makeParchmentPlate(this, plateW, plateH, { alpha: 0.99 });
    const rule = this.add.graphics();
    rule.lineStyle(1.4, UI_HEX.brass, 0.55);
    rule.lineBetween(-plateW / 2 + 110, 62, plateW / 2 - 110, 62);
    plate.add([shadow, bg, rule]);
    if (this.textures.exists(UI_TEXTURES.waxSeal)) {
      plate.add(
        this.add
          .image(0, -plateH / 2 + 4, UI_TEXTURES.waxSeal)
          .setDisplaySize(72, 72),
      );
    }
    this.tweens.add({ targets: plate, alpha: 1, duration: 700, ease: "Sine.easeOut" });

    const lines: Array<{ text: string; y: number; fontSize: string; color: string; fontStyle?: string; delay: number }> = [
      { text: "The Portalwright's Almanac", y: 230, fontSize: "52px", color: UI_CSS.ink, delay: 0 },
      { text: `Keeper: ${state.profileName}  ·  Typewriter: ${state.typewriterName || "Bjarn"}`, y: 300, fontSize: "25px", color: UI_CSS.inkSoft, fontStyle: "italic", delay: 300 },
      { text: `Final Seal: “${finalPhrase}”`, y: 356, fontSize: "24px", color: UI_CSS.ink, delay: 600 },
      { text: `${alignment}  ·  ${state.almanacLore.length} Almanac Pages  ·  ${acc}% Key Accuracy`, y: 408, fontSize: "22px", color: UI_CSS.inkSoft, delay: 900 },
      {
        text: namedCompanions.length > 0
          ? `Companions: ${namedCompanions.join(", ")}`
          : "Companions: None (stood with the keys alone)",
        y: 454,
        fontSize: "21px",
        color: UI_CSS.inkSoft,
        fontStyle: "italic",
        delay: 1150,
      },
      { text: "Co-designed by Aiden.", y: 546, fontSize: "34px", color: "#8a5a18", delay: 1450 },
      { text: "Written and built by Justin.", y: 600, fontSize: "26px", color: UI_CSS.inkSoft, fontStyle: "italic", delay: 1750 },
    ];

    for (const line of lines) {
      const txt = this.add
        .text(this.scale.width / 2, line.y, line.text, {
          fontFamily: SERIF,
          fontSize: line.fontSize,
          fontStyle: line.fontStyle ?? "normal",
          color: line.color,
          align: "center",
          wordWrap: { width: 840 },
        })
        .setOrigin(0.5)
        .setAlpha(0)
        .setDepth(2);

      this.tweens.add({
        targets: txt,
        alpha: 1,
        duration: 650,
        delay: line.delay,
        ease: "Sine.easeOut",
      });
    }

    this.bindEpilogueAdvance(
      () => this.returnFromCredits(),
      "Press Space, Enter, or click to return to the library.",
      2100,
    );
  }

  private returnFromCredits(): void {
    if (this.epilogueKeyHandler) {
      window.removeEventListener("keydown", this.epilogueKeyHandler, true);
      this.epilogueKeyHandler = null;
    }
    this.epiloguePointerTimer?.remove();
    this.epiloguePointerTimer = null;
    if (this.epiloguePointerListener) {
      this.input.off("pointerdown", this.epiloguePointerListener);
      this.epiloguePointerListener = null;
    }
    const cx = this.scale.width / 2;
    const cy = 560;
    playSceneEventPulse(this, {
      kind: "mote",
      color: UI_HEX.brass,
      x: cx,
      y: cy,
      depth: 12,
      durationMs: 620,
      ringWidth: 520,
      ringHeight: 150,
      count: 12,
      alpha: 0.12,
      spreadX: 220,
      spreadY: 56,
    });

    const seal = this.add.graphics().setPosition(cx, cy).setDepth(11).setAlpha(0.7);
    seal.lineStyle(2, UI_HEX.brass, 0.58);
    seal.strokeEllipse(0, 0, 260, 74);
    seal.lineStyle(1, 0x8b6ad8, 0.42);
    seal.strokeEllipse(0, 0, 180, 48);
    seal.fillStyle(UI_HEX.brass, 0.035);
    seal.fillEllipse(0, 0, 260, 74);
    this.tweens.add({
      targets: seal,
      alpha: 0,
      scaleX: 1.32,
      scaleY: 1.18,
      duration: 540,
      ease: "Sine.easeOut",
      onComplete: () => seal.destroy(),
    });

    this.time.delayedCall(160, () => {
      this.cameras.main.fadeOut(560, 11, 10, 15);
      this.cameras.main.once(
        Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
        () => {
          this.scene.start("PortalChamberScene", {
            store: this.store,
            arrival: "great-battle",
          });
        },
      );
    });
  }

  // ─── Drawing: Castle Background ─────────────────────────────────────────────

}
