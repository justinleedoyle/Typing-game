import { spellLetter } from "../mobileInput";
import { chapterReadout, type PlayReadout } from "../game/ui/playReadout";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import { installChapterMenu } from "../game/ui/pauseMenu";
import { realmExitHint } from "../game/ui/navigationPolicy";
import { checkpointIndex } from "../game/chapterFlow";
import { forgePassageIndex, forgeStep, type ForgeStep } from "../game/forgeCheckpoint";
import { rememberRealmFork, resolveRealmFork, resolveCompanionDecision, rememberCompanionDecision, type RealmFork } from "../game/realmChoices";
import { ChapterReading } from "../game/ui/chapterReading";
import { decorativeTween, reducedFlashes, reducedMotion } from "../game/presentation";
import Phaser from "phaser";
import { stageRealmFooting } from "../game/realmFooting";
import { installSoundscape, type SceneSoundscape } from "../audio/soundscapes";
import { forgeSoundscapeMood } from "../audio/forgeSoundscape";
import { playChime } from "../audio/chime";
import { playClack } from "../audio/clack";
import { playClaim } from "../audio/claim";
import { playDamageThud } from "../audio/damageThud";
import { playSparkZap } from "../audio/sparkZap";
import { playWaveSting } from "../audio/waveSting";
import { playBellToll } from "../audio/bellToll";
import {
  flashDamageVignette,
  playChainSpark,
  playWordCompleteBurst,
} from "../game/vfx";
import { HeartSoulHud } from "../game/heartSoulHud";
import {
  showLowHeartFeedback,
  showSpellReadyFeedback,
} from "../game/lowHeartFeedback";
import { NarrationManager } from "../game/narrationManager";
import { flashQuietLordFragment, playQuietLordIntrusion } from "../game/quietLordIntrusion";
import { PALETTE, PALETTE_HEX, SERIF } from "../game/palette";
import { isPuristToggleKey, togglePuristMode } from "../game/purist";
import {
  type CombatLoadout,
  COMPANION_TRIP_DELAY_MS,
  ONESHOT_SOUL_COST,
  resolveCombatLoadout,
} from "../game/relicEffects";
import {
  OFFENSIVE_ONE_SHOTS,
  isOffensiveOneShot,
  type OffensiveOneShot,
} from "../game/oneShotInvocation";
import { OneShotInvoker, type OneShotThreat } from "../game/oneShotInvoker";
import { tripMostAdvancedFoe } from "../game/companionTrip";
import type { SaveCheckpoint, SaveStore } from "../game/saveState";
import { SPELL_COST } from "../game/sessionStats";
import { type ClaimMods, TypingInputController } from "../game/typingInput";
import { WaveDirector } from "../game/waveDirector";
import { MovingWordEnemy } from "../game/movingWordEnemy";
import {
  addAmbientDrift,
  addContainerWake,
  addIdleBreath,
  attachWordBodyAnchor,
  dismissCompanionCameo,
  fadeOutStagedSprite,
  addLocalGroundShadow,
  addSoftLocalLight,
  addLivingLight,
  playBodyContactCue,
  playBodyImpact,
  playBodyTypePulse,
  playClaimLine,
  playActorAttention,
  playMeterPulse,
  playPortalArrivalWake,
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
import { pickAdaptiveWords, FORGE_COMMAND_BANK } from "../game/wordBank";
import { TextWordTarget, type TextWordTargetOptions } from "../game/wordTarget";
import {
  attachWrenHeldProp,
  bobWrenSprite,
  flashWrenMiss,
  makeWrenSprite,
  playWrenAction,
  playWrenFocus,
  playWrenHurt,
  listenToSpeaker,
  preloadWren,
  setWrenPose,
} from "../game/wren";
import { showAlmanacStampCard } from "../game/ui/almanacStamp";
import { ConsoleBand } from "../game/ui/consoleBand";
import { preloadSatchelIcons, satchelIconFor } from "../game/ui/satchelIcons";
import { applySceneActorLighting, restoreSceneActorLighting } from "../game/actorLighting";
import forgeBackdrop from "../../art/references/clockwork-forge-clean.png";
import forgeGolemSprite from "../../art/forge/golem.png";
import forgeCommandGolemSprite from "../../art/forge/command-golem.png";
import forgeBellowsWorkstation from "../../art/forge/bellows-workstation.png";
import forgeValveWorkstation from "../../art/forge/valve-workstation.png";
import forgeCommandConsole from "../../art/forge/command-console.png";
import fornSprite from "../../art/forge/forn.png";
import fornEmptyHandsSprite from "../../art/forge/forn-empty-hands.png";
import gregorSprite from "../../art/forge/gregor.png";
import apprenticeSprite from "../../art/forge/apprentice.png";
import runaPortrait from "../../art/runa/runa-front.png";
import brassSongbirdSprite from "../../art/companions/brass-songbird.png";
import snowFoxSprite from "../../art/companions/snow-fox.png";

// Danger ramps in over the LAST 60% of a golem's advance — earlier portion
// stays cream so players can read the word, then it shifts ember as the
// golem closes. Mirrors Winter Mountain.
const DANGER_RAMP_START = 0.4;

// ─── Scene data ───────────────────────────────────────────────────────────────

interface ForgeSceneData {
  store: SaveStore;
  revisit?: boolean;
}

// ─── Golem entity ─────────────────────────────────────────────────────────────

// Advancing golems are now the shared MovingWordEnemy (this.golems). Only the
// stationary tutorial golem needs a bespoke record — it never advances or carries
// a word; Gregor's lesson drives it through golemTurnHead / golemCommandFlash.
interface StaticGolem {
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
}

type ForgePassageOwner = "forn" | "apprentices" | "peaceful-order" | "none";
type ForgeChoiceCueKey = "apprentice" | "standDown" | "fight";

// ─── Constants ────────────────────────────────────────────────────────────────

const CATWALK_Y = 440;
const FLOOR_Y = 780;

const GOLEM_ADVANCE_MS = 15000;

// Painted-sprite display heights (px). Regular golems started at the old
// procedural body height, but the living-scene pass needs the painted automaton
// to carry more of the threat against the foundry floor. The boss is drawn
// inside a ×1.8 container, so its on-screen height is
// COMMAND_GOLEM_SPRITE_HEIGHT × COMMAND_GOLEM_SCALE. Tune on live.
const GOLEM_SPRITE_HEIGHT = 172;
const COMMAND_GOLEM_SPRITE_HEIGHT = 150;
const COMMAND_GOLEM_SCALE = 2.4;
// FLOOR_Y is the centered golems' body lane. Feet-origin actors need the
// painted boot line, half a regular golem below that center.
const FOUNDRY_GROUND_Y = FLOOR_Y + GOLEM_SPRITE_HEIGHT / 2;
const CATWALK_SURFACE_Y = CATWALK_Y + 20;
const FORGE_BELLOWS = { x: 800, width: 300 } as const;
const TUTORIAL_GOLEM_GROUND_Y = GOLEM_SPRITE_HEIGHT / 2 + 6;
const TUTORIAL_GOLEM_Y = CATWALK_SURFACE_Y - TUTORIAL_GOLEM_GROUND_Y;

// Smith Forn's standing portrait — a believable character height (px). He's a
// narration NPC, so this only affects his on-screen figure, not any hit/word
// anchor. Placed left-third, feet on the foundry ground line.
const FORN_SPRITE_HEIGHT = 360;
const GREGOR_SPRITE_HEIGHT = 300;
const APPRENTICE_SPRITE_HEIGHT = 310;

/** Spawn slots on the foundry floor — same pattern as WinterMountainScene. */
const FLOOR_SLOTS = [
  { x: 340, y: FLOOR_Y },
  { x: 680, y: FLOOR_Y },
  { x: 1240, y: FLOOR_Y },
  { x: 1580, y: FLOOR_Y },
] as const;

/** Act 1: catwalk obstacle words */
const CATWALK_WORDS = ["step", "duck", "grip"] as const;
const CATWALK_NARRATIONS = [
  "A loose grate rattles under your boot. Step carefully across it.",
  "A steam jet blasts from a pipe overhead. Duck beneath it.",
  "The railing shakes violently. Grip the iron before moving on.",
] as const;
const CATWALK_RESPONSES = [
  "You cross the loose grate without losing your footing.",
  "You duck beneath the pipe as steam hisses overhead.",
  "Your grip steadies you. Gregor's station is just ahead.",
] as const;

/** Fork 1 passage chains */
const FORN_PASSAGES = [
  "work the bellows",
  "seal the seam",
  "forn gives you his hammer",
  "the forge breathes again",
] as const;

const CABAL_PASSAGES = [
  "block the valve",
  "the apprentices cheer",
  "they hand you a wrench",
  "the forge chokes and slows",
] as const;

/** Boss phases */
const BOSS_PHASE1_WORDS = ["forge", "iron", "brass"] as const;
const BOSS_PHASE2_WORDS = ["HOLD", "STAND", "YIELD"] as const;

// ─── Scene ────────────────────────────────────────────────────────────────────

export class ClockworkForgeScene extends Phaser.Scene {
  private store!: SaveStore;
  private typingInput!: TypingInputController;
  private director!: WaveDirector;
  private narration!: NarrationManager;
  private reading!: ChapterReading;
  private chapterMenu?: ReturnType<typeof installChapterMenu>;
  private band!: ConsoleBand;
  private golems: MovingWordEnemy[] = [];
  /** Silent subjects of the peaceful final order; never enter combat/input. */
  private peacefulGuards: StaticGolem[] = [];
  private activeTargets: TextWordTarget[] = [];
  private pendingChoice: TextWordTarget | null = null;
  private bossWordAnchors: WordBodyAnchorHandle[] = [];
  private tutorialWordAnchors: WordBodyAnchorHandle[] = [];
  private fornWordAnchors: WordBodyAnchorHandle[] = [];
  private forkChoiceWordAnchors: WordBodyAnchorHandle[] = [];
  private wrenContainer!: Phaser.GameObjects.Container;
  private wrenSprite!: Phaser.GameObjects.Image;
  private wrenFootLock: Phaser.GameObjects.Graphics | null = null;
  private catwalkCue: Phaser.GameObjects.Container | null = null;
  private catwalkCueIndex: number | null = null;
  private catwalkCueWordAnchor: WordBodyAnchorHandle | null = null;
  private revisitMemoryCue: Phaser.GameObjects.Container | null = null;
  private revisitMemoryWordAnchor: WordBodyAnchorHandle | null = null;
  private apprenticeCue: Phaser.GameObjects.Container | null = null;
  private bellowsWorkstation: Phaser.GameObjects.Container | null = null;
  private standDownCue: Phaser.GameObjects.Container | null = null;
  private fightCue: Phaser.GameObjects.Container | null = null;
  /** Smith Forn's standing portrait — only on screen during the Fork 1 beat. */
  private fornSprite?: Phaser.GameObjects.Image;
  /** Retired smith at the catwalk teaching station; distinct from Smith Forn. */
  private gregorSprite?: Phaser.GameObjects.Image;
  /** The apprentices' speaker stays beside their valve during the first fork. */
  private apprenticeSprite?: Phaser.GameObjects.Image;
  private keepsakeSprite?: Phaser.GameObjects.Image;
  private revisitGolem: Phaser.GameObjects.Container | null = null;

  private shiftHeld = false;
  private altHeld = false;
  private waveActive = false;

  // Tier 4 — relics from earlier realms shape this realm's combat. The Forge is
  // the only forward realm with a Soul-cast economy, so it's the home of
  // soul-banked (king-aurland) and soul-thrift (bellows-hammer). Resolved once
  // in create(); the hooks read it. `spellCost` folds in soul-thrift so every
  // cast site charges one shared, discounted price. Grace is gated OUT of the
  // Forge in the descriptor (no losable economy here).
  private combat: CombatLoadout = resolveCombatLoadout([], "clockwork-forge");
  private combatSatchel: string[] = [];
  private spellCost = SPELL_COST;
  private waveForgivenessReady = false;
  private snowFoxTripNoticed = false;
  private shrineForgivenessNoticed = false;
  // Tier 4 — the Soul-charged, typed invocation for offensive one-shots. In the
  // Forge that's toll-strike (bells-tongue, earned in the Bell on a force fork):
  // a charged "toll" word strikes the strongest live golem. Null until create().
  private oneShotInvoker: OneShotInvoker<MovingWordEnemy> | null = null;
  private usedOneShots: OffensiveOneShot[] = [];

  /** Forge glow pools drawn on the floor. */
  private forgeGlowGraphics!: Phaser.GameObjects.Graphics;

  /** fork1: "forn" | "cabal" */
  private fork1Choice: "forn" | "cabal" | null = null;
  /** fork2: "peaceful" | "fought" */
  private fork2Choice: "peaceful" | "fought" | null = null;
  private companionAwarded = false;
  private songbirdCompanion: Phaser.GameObjects.Container | null = null;
  private songbirdWordAnchors: WordBodyAnchorHandle[] = [];
  /** True after the Quiet Lord's §5.5.10 intrusion has fired this playthrough. */
  private quietLordIntruded = false;
  private soundscape?: SceneSoundscape;
  private revisit = false;
  private resumeCheckpoint: SaveCheckpoint | null = null;

  playReadout(): PlayReadout {
    const display = chapterReadout(this.typingInput, this.narration, this.reading, this.band);
    if (this.waveActive) {
      const stats = this.typingInput.getStats();
      display.status = `Heart\u00a0${stats.getHeart()}% Soul\u00a0${stats.getSoul()}`;
    }
    display.large = this.store.get().textScale === "large";
    return display;
  }

  constructor() {
    super("ClockworkForgeScene");
  }

  // ─── Lifecycle ──────────────────────────────────────────────────────────────

  init(data: ForgeSceneData): void {
    this.clearForgeKeepsake();
    this.revisit = data.revisit === true;
    this.store = data.store;
    this.chapterMenu = undefined;
    const savedCheckpoint = this.store.get().checkpoint;
    this.resumeCheckpoint = !this.revisit && !this.store.get().realms["clockwork-forge"]?.cleared
      && savedCheckpoint?.scene === "ClockworkForgeScene" ? savedCheckpoint : null;
    const combatSatchel = this.resumeCheckpoint?.data.combatSatchel;
    this.combatSatchel = typeof combatSatchel === "string"
      ? combatSatchel.split(",").filter(Boolean) : [...this.store.get().satchel];
    const spent = this.resumeCheckpoint?.data.spentOneShots;
    this.usedOneShots = typeof spent === "string" ? spent.split(",").filter((effect): effect is OffensiveOneShot =>
      (OFFENSIVE_ONE_SHOTS as readonly string[]).includes(effect)) : [];
    this.golems = [];
    this.peacefulGuards = [];
    this.activeTargets = [];
    this.pendingChoice = null;
    this.bossWordAnchors = [];
    this.tutorialWordAnchors = [];
    this.fornWordAnchors = [];
    this.forkChoiceWordAnchors = [];
    this.wrenFootLock = null;
    this.catwalkCue = null;
    this.catwalkCueIndex = null;
    this.catwalkCueWordAnchor = null;
    this.revisitMemoryCue = null;
    this.revisitMemoryWordAnchor = null;
    this.apprenticeCue = null;
    this.bellowsWorkstation = null;
    this.standDownCue = null;
    this.fightCue = null;
    this.gregorSprite = undefined;
    this.fornSprite = undefined;
    this.apprenticeSprite = undefined;
    this.bossContainer = undefined!;
    this.bossSprite = undefined!;
    this.keepsakeSprite = undefined;
    this.revisitGolem = null;
    this.oneShotInvoker = null;
    this.shiftHeld = false;
    this.altHeld = false;
    this.waveActive = false;
    this.snowFoxTripNoticed = false;
    this.shrineForgivenessNoticed = false;
    this.fork1Choice = resolveRealmFork("clockwork-forge", "fork1", this.store.get().realms["clockwork-forge"], this.store.get().satchel) as typeof this.fork1Choice;
    this.fork2Choice = resolveRealmFork("clockwork-forge", "fork2", this.store.get().realms["clockwork-forge"], this.store.get().satchel) as typeof this.fork2Choice;
    this.companionAwarded = resolveCompanionDecision("clockwork-forge", this.store.get().realms["clockwork-forge"], this.store.get().satchel) === "accepted";
    this.songbirdCompanion = null;
    this.songbirdWordAnchors = [];
    this.quietLordIntruded =
      this.store.get().realms["clockwork-forge"]?.quietLordIntruded ?? false;
  }

  preload(): void {
    beginAssetLoad(this);
    this.load.image("forge-backdrop", forgeBackdrop);
    this.load.image("forge-golem", forgeGolemSprite);
    this.load.image("forge-command-golem", forgeCommandGolemSprite);
    this.load.image("forge-bellows-workstation", forgeBellowsWorkstation);
    this.load.image("forge-valve-workstation", forgeValveWorkstation);
    this.load.image("forge-command-console", forgeCommandConsole);
    this.load.image("forn", fornSprite);
    this.load.image("forn-empty-hands", fornEmptyHandsSprite);
    this.load.image("forge-gregor", gregorSprite);
    this.load.image("forge-apprentice", apprenticeSprite);
    this.load.image("forge-companion-songbird", brassSongbirdSprite);
    this.load.image("forge-companion-snow-fox", snowFoxSprite);
    this.load.image("band-portrait-runa", runaPortrait);
    preloadSatchelIcons(this, this.store.get().satchel ?? []);
    preloadSatchelIcons(this, ["bellows-hammer", "sabotage-wrench", "master-key", "golem-heart"]);
    preloadWren(this, { profile: true, kneel: true, press: true });
  }

  create(): void {
    if (assetLoadBlocked(this)) return;
    this.chapterMenu = installChapterMenu(this, {
      store: this.store,
      hasClaim: () => !!this.typingInput && (this.typingInput.hasClaim() || this.typingInput.getTypingBuffer().length > 0),
      onLeave: () => this.scene.start("PortalChamberScene", { store: this.store }),
      leaveHint: state => realmExitHint("Clockwork Forge", this.revisit || !!state.realms["clockwork-forge"]?.cleared),
    });
    this.cameras.main.fadeIn(600, 26, 16, 8);
    this.add
      .image(0, 0, "forge-backdrop")
      .setOrigin(0)
      .setDisplaySize(this.scale.width, this.scale.height)
      .setDepth(-100);
    // The catwalk, floor and workstation pipes share one fixed painted room.
    addAmbientDrift(this, {
      kind: "ember",
      count: 44,
      depth: -1,
      area: { x: 0, y: 360, width: this.scale.width, height: 480 },
      alpha: 0.55,
      minSize: 1.5,
      maxSize: 4.5,
      driftX: 70,
      driftY: -300,
      minDurationMs: 3600,
      maxDurationMs: 8200,
    });
    for (const gx of [380, 960, 1540]) {
      addLivingLight(this, {
        x: gx,
        y: FLOOR_Y + 12,
        width: 430,
        height: 170,
        color: PALETTE_HEX.ember,
        alpha: 0.07,
        depth: -5,
        durationMs: 1900 + gx / 4,
        delayMs: gx / 3,
        scale: 1.035,
      });
    }
    addAmbientDrift(this, {
      kind: "ember",
      count: 16,
      depth: -1.35,
      area: { x: 0, y: 420, width: this.scale.width, height: 360 },
      alpha: 0.22,
      minSize: 4,
      maxSize: 9,
      driftX: 85,
      driftY: -250,
      minDurationMs: 3400,
      maxDurationMs: 7600,
    });
    addAmbientDrift(this, {
      kind: "ember",
      count: 14,
      depth: -0.25,
      area: { x: 240, y: CATWALK_Y - 120, width: this.scale.width - 480, height: 210 },
      alpha: 0.24,
      minSize: 2.5,
      maxSize: 7,
      driftX: 80,
      driftY: -155,
      minDurationMs: 3000,
      maxDurationMs: 6800,
    });
    this.drawForgeGlow();
    this.drawCatwalk();
    this.drawWren(this.catwalkEntranceWrenX(), CATWALK_Y + 20);
    playSceneEventPulse(this, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      x: this.wrenContainer.x,
      y: this.wrenContainer.y - 78,
      depth: -0.25,
      durationMs: 620,
      ringWidth: 245,
      ringHeight: 74,
      count: 8,
      alpha: 0.12,
      spreadX: 118,
      spreadY: 30,
    });

    this.narration = new NarrationManager(this, {
      y: 150,
      framed: true,
      onSpeak: (speakerName) => this.attendSpeaker(speakerName),
    });
    this.reading = new ChapterReading(this, {
      below: () => this.narration.bottom(),
      minCenterY: () => this.readingHintFloorY(),
    });

    this.typingInput = new TypingInputController(this.store);
    this.director = new WaveDirector(this.typingInput.getStats());
    if (this.resumeCheckpoint) this.typingInput.getStats().restoreCheckpoint(this.resumeCheckpoint.data);

    // Tier 4 — a revisit is a free-passage replay (no combat) → neutral loadout.
    // soul-thrift folds into one shared spellCost used at every cast site.
    this.combat = resolveCombatLoadout(
      this.revisit ? [] : this.combatSatchel,
      "clockwork-forge",
    );
    this.spellCost = Math.ceil(SPELL_COST * this.combat.soulThriftMult);

    this.typingInput.setKeystrokeHooks({
      onCorrect: () => bobWrenSprite(this.wrenSprite),
      onMiss: () => {
        // forgive-wave-miss (Shrine-Token): the first miss of a wave is spared
        // the flinch. Revisit-only (Shrine-Token is a later realm's relic).
        if (this.waveForgivenessReady) {
          this.waveForgivenessReady = false;
          this.flashForgiven();
          this.noticeShrineForgiveness();
          return;
        }
        flashWrenMiss(this.wrenSprite);
        if (!reducedMotion(this)) this.cameras.main.shake(80, 0.002);
      },
      onClaim: () => playClaim(),
    });
    // UI cohesion — the console band: the crafted bottom zone (TTT two-zone
    // composition) that houses the meters + satchel. Passive relics show as icon
    // tiles ("always on"); the offensive one-shots drop in as charge cards. This
    // replaces the floating top-right HUD and the centered one-shot stack.
    this.band = new ConsoleBand(this, {
      quietPanels: true,
      quietMeterRows: this.revisit ? 1 : 2,
      activity: () => (
        this.waveActive
        || (Boolean(this.bossContainer?.scene) && this.activeTargets.some(target => !target.isComplete()))) ? "combat" : "story",
      portraitKey: "band-portrait-runa",
      portraitName: "Runa",
      passiveIconIds: this.combat.passiveRelicIds,
      maxOneShots: this.combat.oneShots.filter(isOffensiveOneShot).length,
    });
    const band = this.band;

    new HeartSoulHud(this, {
      getHeart: () => this.typingInput.getStats().getHeart(),
      getSoul: () => this.typingInput.getStats().getSoul(),
      showSoul: !this.revisit,
      getCombo: () => this.typingInput.getStats().getCombo(),
      getCastReady: () => this.typingInput.getStats().canCast(this.spellCost),
      onCastReady: () => this.waveActive &&
        showSpellReadyFeedback({
          scene: this,
          band: this.band,
          body: this.wrenContainer,
          kind: "ember",
          color: PALETTE_HEX.brass,
          noticeText: "Spell is ready.",
        }),
      onSustainedLowHeart: () =>
        showLowHeartFeedback({
          scene: this,
          band: this.band,
          body: this.wrenContainer,
          kind: "ember",
          color: PALETTE_HEX.ember,
        }),
      anchor: band.metersAnchor,
      plate: false,
    });

    // Tier 4 — offensive one-shots fired by a Soul-charged, typed invocation
    // word. In the Forge the only forward-usable one is toll-strike (bells-tongue
    // from the Bell's force fork); a charged "toll" strikes the strongest golem.
    // The boss is NOT in `this.golems`, so its true-name challenge is never
    // skipped by a one-shot. Inert when no offensive relic is owned (empty list).
    const offensiveOneShots = this.combat.oneShots.filter(isOffensiveOneShot);
    this.oneShotInvoker = new OneShotInvoker<MovingWordEnemy>({
      scene: this,
      typingInput: this.typingInput,
      available: offensiveOneShots,
      initialSpent: offensiveOneShots.filter(effect => this.usedOneShots.includes(effect)),
      cost: ONESHOT_SOUL_COST,
      getSoul: () => this.typingInput.getStats().getSoul(),
      spendSoul: (cost) => this.typingInput.getStats().spendSoul(cost),
      getThreats: () => this.liveGolemThreats(),
      applyEffect: (effect, targets) => this.applyOneShot(effect, targets),
      isActive: () => this.waveActive,
      announce: (text) => this.band.showNotice(text, { label: "one-shot" }),
      slots: band.oneShotSlots,
      compact: true,
    });

    this.input.keyboard?.on("keydown", this.onKeyDown, this);
    this.input.keyboard?.on("keyup", this.onKeyUp, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.reading.destroy();
      this.chapterMenu?.destroy();
      this.pendingChoice = null;
      this.typingInput.reset();
      this.oneShotInvoker?.destroy();
      this.oneShotInvoker = null;
      this.input.keyboard?.off("keydown", this.onKeyDown, this);
      this.input.keyboard?.off("keyup", this.onKeyUp, this);
      this.soundscape?.stop();
      this.releaseCatwalkCueWordAnchor();
      this.catwalkCue?.destroy();
      this.catwalkCue = null;
      this.catwalkCueIndex = null;
      this.dismissRevisitMemoryCue(false);
      this.clearFornWordAnchors();
      this.clearForkChoiceWordAnchors();
      this.clearForgeChoiceCues(false);
      this.dismissBellowsWorkstation(false);
      this.clearPeacefulGuards();
      this.fornSprite?.destroy();
      this.fornSprite = undefined;
      this.gregorSprite?.destroy();
      this.gregorSprite = undefined;
      this.apprenticeSprite?.destroy();
      this.apprenticeSprite = undefined;
      this.clearForgeKeepsake();
    });

    this.soundscape = installSoundscape(this, forgeSoundscapeMood(this.resumeCheckpoint?.step,
      this.fork1Choice, this.fork2Choice, this.resumeCheckpoint?.data));

    if (this.revisit) {
      this.startRevisit();
      return;
    }
    this.resumeForge();
  }

  private checkpoint(step: ForgeStep, data: SaveCheckpoint["data"] = {}): void {
    this.soundscape?.setMood(forgeSoundscapeMood(step, this.fork1Choice, this.fork2Choice, data));
    if (this.revisit || this.store.get().realms["clockwork-forge"]?.cleared) return;
    this.store.setCheckpoint({ scene: "ClockworkForgeScene", step, data: {
      ...this.typingInput.getStats().captureCheckpoint(), ...data,
      spentOneShots: [...new Set([...this.usedOneShots, ...(this.oneShotInvoker?.getSpent() ?? [])])].join(","),
      combatSatchel: this.combatSatchel.join(","),
    } });
  }

  private savedStageData(step: ForgeStep): SaveCheckpoint["data"] {
    return this.resumeCheckpoint?.step === step ? this.resumeCheckpoint.data : {};
  }

  private hasSavedPassage(step: ForgeStep, length: number): boolean {
    const index = this.savedStageData(step).index;
    return typeof index === "number" && Number.isInteger(index) && index >= 0 && index <= length;
  }

  private restoreForgeStage(step: ForgeStep, index: unknown): void {
    if (step === "arrival") return;
    const catwalk = ["catwalk", "catwalk-answer", "gregor", "gregor-lesson", "tutorial-move",
      "tutorial-move-answer", "tutorial-command", "tutorial-command-answer", "tutorial-fight", "act2"].includes(step);
    let x = this.scale.width / 2;
    if (step === "catwalk" || step === "catwalk-answer") {
      const beat = checkpointIndex(index, CATWALK_WORDS.length);
      x = step === "catwalk-answer" ? this.catwalkWrenX(beat)
        : beat === 0 ? this.catwalkEntranceWrenX() : this.catwalkWrenX(beat - 1);
    } else if (!catwalk) {
      x = step === "forn" || (step === "fork1-reward" && this.fork1Choice === "forn") ? 665
        : step === "cabal" || (step === "fork1-reward" && this.fork1Choice === "cabal") ? 1100
        : ["wave1", "forn-encounter", "wave2", "fork1"].includes(step) ? this.scale.width / 2
        : this.scale.width / 2 - 100;
      this.swapWrenFootingToFoundry();
    }
    this.tweens.killTweensOf(this.wrenContainer);
    this.wrenContainer.setPosition(x, catwalk ? CATWALK_SURFACE_Y : FOUNDRY_GROUND_Y).setAlpha(1).setScale(1);
    addIdleBreath(this, this.wrenContainer, { dy: catwalk ? -3 : -4, durationMs: catwalk ? 1900 : 2200 });
    this.resetWrenToFront();
    if (catwalk && !["catwalk", "catwalk-answer", "act2"].includes(step)) this.showGregorSprite();
    if (step === "forn" || step === "cabal") {
      this.showFornSprite();
      this.showFork1ChoiceCues();
    }
    if (["peaceful", "peaceful-answer", "fight"].includes(step)) this.showFork2ChoiceCues();
    if (this.companionAwarded && ["companion-gate", "true-name-intro", "true-name", "ending"].includes(step)) {
      this.showSongbirdCompanion();
      this.perchSongbirdOnWren(() => {}, true);
    }
  }

  private resumeForge(): void {
    const saved = this.resumeCheckpoint;
    const step = forgeStep(saved?.step);
    const index = saved?.data.index;
    this.restoreForgeStage(step, index);
    switch (step) {
      case "catwalk": this.startCatwalkBeats(checkpointIndex(index, CATWALK_WORDS.length)); break;
      case "catwalk-answer": {
        const beat = checkpointIndex(index, CATWALK_WORDS.length);
        this.showCatwalkCue(beat, this.catwalkCueX(beat));
        this.showCatwalkAnswer(beat); break;
      }
      case "gregor": this.startGregorConversation(); break;
      case "gregor-lesson": this.gregorStep2(); break;
      case "tutorial-move": this.gregorTutorialMove(); break;
      case "tutorial-move-answer": {
        const golem = this.spawnStaticGolem(1340, TUTORIAL_GOLEM_Y, false, TUTORIAL_GOLEM_GROUND_Y);
        this.showTutorialMoveAnswer(golem); break;
      }
      case "tutorial-command": this.gregorTutorialCommand(this.spawnStaticGolem(1340, TUTORIAL_GOLEM_Y, false, TUTORIAL_GOLEM_GROUND_Y)); break;
      case "tutorial-command-answer": this.showTutorialCommandAnswer(this.spawnStaticGolem(1340, TUTORIAL_GOLEM_Y, false, TUTORIAL_GOLEM_GROUND_Y)); break;
      case "tutorial-fight": this.startTutorialGolemFight(); break;
      case "act2": this.startAct2(); break;
      case "wave1": this.startWave1(); break;
      case "forn-encounter": this.startFornEncounter(); break;
      case "wave2": this.startWave2(); break;
      case "fork1": this.startFork1(); break;
      case "forn": this.startFornBranch(); break;
      case "cabal": this.startCabalBranch(); break;
      case "fork1-reward":
        if (this.fork1Choice) this.afterFork1(this.fork1Choice, this.fork1Choice === "forn" ? "bellows-hammer" : "sabotage-wrench", true);
        else this.startFork1();
        break;
      case "boss-intro": this.startAct3(); break;
      case "boss1": this.startBossPhase1(checkpointIndex(index, BOSS_PHASE1_WORDS.length)); break;
      case "boss2": this.spawnBossVisual(); this.startBossPhase2(checkpointIndex(index, BOSS_PHASE2_WORDS.length)); break;
      case "boss3": this.spawnBossVisual(); this.flashGolemCommanded(this.bossSprite, true); this.startBossPhase3(checkpointIndex(index, 2)); break;
      case "boss-defeated": this.bossDefeated(); break;
      case "fork2": this.startFork2(); break;
      case "peaceful": this.startFork2PeacefulBranch(); break;
      case "peaceful-answer": this.showPeacefulGuards(); this.dismissForgeChoiceCue("fight"); this.showPeacefulOrderAnswer(saved?.data.spell === true); break;
      case "fight": this.startFork2FightBranch(); break;
      case "fight-answer": this.showFightAnswer(); break;
      case "fork2-reward":
        if (this.fork2Choice) this.afterFork2(this.fork2Choice, this.fork2Choice === "peaceful" ? "master-key" : "golem-heart", true);
        else this.startFork2();
        break;
      case "companion-gate": this.startCompanionGate(); break;
      case "companion-answer":
        this.showSongbirdCompanion();
        this.perchSongbirdOnWren(() => this.showSongbirdAnswer(), true); break;
      case "true-name-intro": this.startTrueNamePassage(); break;
      case "true-name": this.deliverTrueNamePassage(); break;
      case "ending": this.startEnding(); break;
      default: this.startAct1Arrival();
    }
  }

  // ─── Revisit mode ────────────────────────────────────────────────────────────

  private startRevisit(): void {
    const state = this.store.get();
    const progress = state.realms["clockwork-forge"];
    // Use the same precedence as chapter recovery: explicit forks outrank the
    // historical combined ending and any stale keepsakes in an old satchel.
    const first = resolveRealmFork("clockwork-forge", "fork1", progress, state.satchel);
    const second = resolveRealmFork("clockwork-forge", "fork2", progress, state.satchel);
    this.soundscape?.setMood(forgeSoundscapeMood("ending", first, second));
    this.restoreForgeRevisitAftermath(first, second);
    playPortalArrivalWake(this, this.wrenContainer, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      ringWidth: 148,
      ringHeight: 42,
    });
    let narratorLine: string;
    let words: string[];

    if (second === "peaceful") {
      narratorLine = first === "forn"
        ? "The repaired bellows breathe steadily. Forn is still at his work, and the last golems rest."
        : first === "cabal"
          ? "The apprentices keep the furnace low. The last golems still rest with lowered arms."
          : "The Forge is quiet. Its last golems still rest with lowered arms.";
      words = ["iron", "holds", "the", "heat"];
    } else if (second === "fought") {
      const aftermath = "Where the Golem Heart once beat, you hear only steam.";
      narratorLine = first === "forn"
        ? `The repaired bellows breathe steadily. ${aftermath}`
        : first === "cabal"
          ? `The apprentices keep the furnace low. ${aftermath}`
          : aftermath;
      words = ["gears", "turn", "without", "orders"];
    } else {
      narratorLine = first === "forn"
        ? "The repaired bellows breathe steadily. The forge remembers your work."
        : first === "cabal"
          ? "The apprentices have kept their slower rhythm. The foundry is quieter now."
          : "The foundry holds its old heat. The words you left here still linger.";
      words = ["the", "forge", "remembers", "everything"];
    }

    this.setNarrator(narratorLine);
    this.band.setObjective("Type the forge memory to return to the library.");
    this.readThen(() => this.deliverRevisitPassage(words));
  }

  /** Return to the established foundry floor and leave the work the player
   * actually chose in the room. These are silent scenery, never new rewards. */
  private restoreForgeRevisitAftermath(first: string | null, second: string | null): void {
    this.restoreForgeStage("fork2", undefined);
    if (first === "forn") {
      this.showFornSprite();
      this.showFornEmptyHands();
      // Revisit the same repaired machine; Wren uses the clear lane beside it.
      // Keep the existing foundry footing and its already-running idle motion.
      this.wrenContainer.setPosition(1060, this.wrenContainer.y);
      this.bellowsWorkstation ??= this.drawForgeWorkstation(FORGE_BELLOWS.x, FOUNDRY_GROUND_Y,
        "forge-bellows-workstation", FORGE_BELLOWS.width);
    } else if (first === "cabal") {
      this.showApprenticeSprite();
      this.apprenticeSprite?.setPosition(400, FOUNDRY_GROUND_Y).setFlipX(false);
      this.apprenticeCue ??= this.drawApprenticeCue(650, FOUNDRY_GROUND_Y);
    }
    if ((second === "peaceful" || second === "fought") && !this.revisitGolem?.scene) {
      const container = this.add.container(1500, FLOOR_Y).setDepth(37);
      const sprite = this.drawGolemInto(container, false);
      if (second === "fought") sprite.setTint(0x68615b);
      container.setData("forge-aftermath", second);
      this.revisitGolem = container;
    }
  }

  private deliverRevisitPassage(words: string[]): void {
    let idx = 0;
    const advance = (): void => {
      if (idx >= words.length) {
        this.band.returningToLibrary = true;
        this.band.setObjective("Returning to the portal library…");
        this.time.delayedCall(800, () => {
          this.cameras.main.fadeOut(700, 26, 16, 8);
          this.cameras.main.once(
            Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
            () => this.scene.start("PortalChamberScene", {
              store: this.store,
              arrival: "clockwork-forge",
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
          playWrenAction(this.wrenSprite);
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
    if (Math.abs(pos.x - this.wrenContainer.x) > 64) listenToSpeaker(this.wrenSprite, pos.x);
    const cue = this.add.container(pos.x, pos.y).setDepth(42).setAlpha(0);
    this.revisitMemoryCue = cue;

    cue.add(addLocalGroundShadow(this, 124, 20, { y: 12, alpha: 0.2 }));

    const gear = this.add.graphics();
    gear.fillStyle(PALETTE_HEX.ember, 0.1);
    gear.fillEllipse(0, 0, 120, 40);
    gear.lineStyle(2, PALETTE_HEX.ember, 0.38);
    gear.strokeEllipse(0, 0, 100, 30);
    gear.lineStyle(2, 0xf3c36a, 0.42);
    gear.strokeCircle(0, -3, 22);
    gear.lineStyle(1.5, 0xf3c36a, 0.34);
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6;
      const innerX = Math.cos(angle) * 16;
      const innerY = -3 + Math.sin(angle) * 16;
      const outerX = Math.cos(angle) * 30;
      const outerY = -3 + Math.sin(angle) * 30;
      gear.lineBetween(innerX, innerY, outerX, outerY);
    }
    gear.fillStyle(0xffd277, 0.44);
    gear.fillCircle(0, -3, 4);
    gear.fillCircle(-42, 2, 2.8);
    gear.fillCircle(42, 2, 2.8);
    cue.add(gear);

    this.tweens.add({
      targets: cue,
      alpha: 0.84,
      y: pos.y - 5,
      duration: 320,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (cue.scene) this.idleBob(cue);
      },
    });
  }

  private revisitMemoryCuePosition(idx: number, total: number): { x: number; y: number } {
    const spacing = total <= 4 ? 190 : 165;
    const startX = this.scale.width / 2 - ((total - 1) * spacing) / 2;
    return {
      x: startX + idx * spacing,
      y: idx % 2 === 0 ? FLOOR_Y + 8 : FLOOR_Y - 28,
    };
  }

  private revisitMemoryWordPosition(idx: number, total: number): { x: number; y: number } {
    const cue = this.revisitMemoryCuePosition(idx, total);
    const y = Math.abs(cue.x - this.wrenContainer.x) < 165
      ? Math.min(cue.y - 108, this.wrenContainer.y - 280)
      : cue.y - 108;
    return { x: cue.x, y };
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
        color: PALETTE_HEX.ember,
        alpha: 0.13,
        depth: 44,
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
      kind: "ember",
      color: PALETTE_HEX.ember,
      offsetY: -18,
      depth: 48,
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

  // ─── ACT 1 — Descent into the Forge ─────────────────────────────────────────

  private startAct1Arrival(): void {
    this.checkpoint("arrival");
    this.band.setObjective("Cross the catwalk to Gregor's station. Press Enter or Space when ready.");
    this.narration.say("forge_intro_arrival");
    playPortalArrivalWake(this, this.wrenContainer, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      ringWidth: 148,
      ringHeight: 42,
    });
    this.showCatwalkCue(0, this.catwalkCueX(0));
    this.readThen(() => this.startCatwalkBeats(0));
  }

  private startCatwalkBeats(idx: number): void {
    if (idx === 2) this.resetWrenToFront();
    if (idx >= CATWALK_WORDS.length) {
      this.dismissCatwalkCue();
      this.walkWrenAlongCatwalk(this.scale.width / 2, () => {
        this.resetWrenToFront();
        this.time.delayedCall(420, () => this.startGregorConversation());
      });
      return;
    }
    this.checkpoint("catwalk", { index: idx });
    const word = CATWALK_WORDS[idx];
    const narration = CATWALK_NARRATIONS[idx];
    const cueX = this.catwalkCueX(idx);
    const wordPos = this.catwalkWordPosition(idx);
    this.band.setObjective(`Type ${word} to pass this catwalk obstacle.`);
    this.showCatwalkCue(idx, cueX);
    this.setNarrator(narration);
    const target = this.makeWord({
      scene: this,
      word,
      x: wordPos.x,
      y: wordPos.y,
      depth: 40,
      fontSize: 34,
      onClaim: () => {
        playWrenFocus(this.wrenSprite, {
          faceLeft: wordPos.x < this.wrenContainer.x,
        });
        this.walkWrenAlongCatwalk(this.catwalkWrenX(idx));
        this.pulseCatwalkCue(false);
      },
      onComplete: () => {
        this.soundscape?.cue(idx === 0 ? "forge-gear" : idx === 1 ? "forge-flame" : "forge-lock");
        playWrenAction(this.wrenSprite, {
          faceLeft: wordPos.x < this.wrenContainer.x,
        });
        this.releaseCatwalkCueWordAnchor();
        this.pulseCatwalkCue(true);
        this.clearActiveTargets();
        this.showCatwalkAnswer(idx);
      },
    });
    this.attachCatwalkCueWordAnchor(idx, target);
    this.registerActiveTarget(target);
  }

  private showCatwalkAnswer(idx: number): void {
    if (idx === 1) setWrenPose(this.wrenSprite, "duck");
    this.checkpoint("catwalk-answer", { index: idx });
    this.setNarrator(CATWALK_RESPONSES[idx]);
    this.band.setObjective("Obstacle cleared. Press Enter or Space to continue.");
    this.readThen(() => this.startCatwalkBeats(idx + 1));
  }

  // ─── Gregor tutorial ─────────────────────────────────────────────────────────

  private showGregorSprite(): void {
    if (this.gregorSprite?.scene) return;
    // Left of Wren's reply and the training golem; feet share the catwalk surface.
    const sprite = this.add.image(460, CATWALK_SURFACE_Y, "forge-gregor");
    sprite.setOrigin(0.5, 1);
    sprite.setScale(GREGOR_SPRITE_HEIGHT / sprite.height);
    sprite.setDepth(6);
    stageAnchoredSprite(this, sprite, {
      shadowWidth: 88,
      shadowHeight: 14,
      shadowOffsetY: 5,
      shadowAlpha: 0.3,
      shadowDepth: 5.9,
      entranceOffsetY: 10,
      entranceMs: 620,
      breathDy: -2,
      breathMs: 2400,
    });
    this.gregorSprite = sprite;
  }

  private hideGregorSprite(): void {
    const sprite = this.gregorSprite;
    if (!sprite) return;
    this.gregorSprite = undefined;
    fadeOutStagedSprite(this, sprite, { durationMs: 460 });
  }

  private startGregorConversation(): void {
    this.checkpoint("gregor");
    this.clearActiveTargets();
    this.showGregorSprite();
    this.band.setObjective("Answer Gregor and test lowercase against capitals.");
    this.setNarrator(
      "You hold it wrong. Typewriters are not hammers.",
      "Old Gregor",
    );

    // First exchange: Wren types "i know."
    let replyAnchor: WordBodyAnchorHandle | null = null;
    const releaseReplyAnchor = (): void => {
      replyAnchor?.destroy();
      replyAnchor = null;
    };
    const replyPos = {
      x: this.wrenContainer.x - 170,
      y: this.wrenContainer.y - 154,
    };
    const reply1 = this.makeWord({
      scene: this,
      word: "i know.",
      x: replyPos.x,
      y: replyPos.y,
      fontSize: 36,
      onClaim: () => playWrenFocus(this.wrenSprite),
      onComplete: () => {
        releaseReplyAnchor();
        playWrenAction(this.wrenSprite);
        this.gregorStep2();
      },
    });
    replyAnchor = attachWordBodyAnchor(
      this,
      this.wrenContainer,
      () => ({ x: reply1.getAnchorX(), y: reply1.getAnchorY() }),
      {
        color: PALETTE_HEX.ember,
        alpha: 0.17,
        depth: 43,
        sourceOffsetY: -112,
        targetOffsetY: 24,
      },
    );
    this.wrenContainer.once(Phaser.GameObjects.Events.DESTROY, releaseReplyAnchor);
    this.registerActiveTarget(reply1);
  }

  private gregorStep2(): void {
    this.checkpoint("gregor-lesson");
    this.clearActiveTargets();
    this.setNarrator(
      "Lowercase moves them. CAPITALS command them. Try both.",
      "Old Gregor",
    );
    this.readThen(() => this.gregorTutorialMove());
  }

  private gregorTutorialMove(): void {
    this.checkpoint("tutorial-move");
    this.band.setObjective("Type turn to nudge the training golem.");
    this.setNarrator(
      "Type 'turn' — watch it.",
      "Old Gregor",
    );
    // Spawn a tutorial golem that doesn't advance
    const tutorialGolem = this.spawnStaticGolem(
      1340,
      TUTORIAL_GOLEM_Y,
      false,
      TUTORIAL_GOLEM_GROUND_Y,
    );

    const wordPos = this.staticGolemWordPosition(tutorialGolem, "turn");
    const target = this.makeStaticGolemWord(tutorialGolem, {
      scene: this,
      word: "turn",
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 36,
      onComplete: () => {
        this.golemTurnHead(tutorialGolem);
        this.clearActiveTargets();
        this.showTutorialMoveAnswer(tutorialGolem);
      },
    });
    this.registerActiveTarget(target);
  }

  private showTutorialMoveAnswer(tutorialGolem: StaticGolem): void {
    this.checkpoint("tutorial-move-answer");
    this.setNarrator("The golem turns its head. It heard you.");
    this.band.setObjective("Lowercase tested. Press Enter or Space to continue.");
    this.readThen(() => this.gregorTutorialCommand(tutorialGolem));
  }

  private gregorTutorialCommand(tutorialGolem: StaticGolem): void {
    this.checkpoint("tutorial-command");
    this.clearActiveTargets();
    this.band.setObjective("Type TURN in capitals to command the golem.");
    this.setNarrator(
      "Now make the letters tall. A capital command tells the golem who’s in charge.",
      "Old Gregor",
    );

    const wordPos = this.staticGolemWordPosition(tutorialGolem, "TURN");
    const target = this.makeStaticGolemWord(tutorialGolem, {
      scene: this,
      word: "TURN",
      x: wordPos.x,
      y: wordPos.y,
      fontSize: 36,
      // Physical Caps Lock does not set Shift. Both ways to type capitals
      // must reach the same lesson and lore reward.
      caseSensitive: true,
      onComplete: () => {
        this.golemCommandFlash(tutorialGolem);
        this.store.update((s) => {
          if (!s.satchel.includes("gregor-lore-learned")) {
            // Record lore acquisition in realm choices
            const realm = s.realms["clockwork-forge"] ?? {
              cleared: false,
              choices: {},
            };
            realm.choices["almanacLore-golem-keepers-code"] = "learned";
            s.realms["clockwork-forge"] = realm;
          }
        });
        this.clearActiveTargets();
        this.showTutorialCommandAnswer(tutorialGolem);
      },
    });
    this.registerActiveTarget(target);
  }

  private showTutorialCommandAnswer(tutorialGolem: StaticGolem): void {
    this.checkpoint("tutorial-command-answer");
    this.tweens.add({
      targets: tutorialGolem.container,
      alpha: 0,
      duration: 500,
      delay: 1800,
      onComplete: () => tutorialGolem.container.destroy(),
    });
    this.setNarrator("The golem snaps to full attention. CAPITALS command. You understand now.");
    this.band.setObjective("Command tested. Press Enter or Space to continue.");
    this.readThen(() => this.startTutorialGolemFight());
  }

  private staticGolemWordPosition(golem: StaticGolem, word: string): { x: number; y: number } {
    // The tutorial golem stands beside Wren on the catwalk. Keep its words on
    // the outer side so neither native command crosses Wren's hood.
    const side = golem.container.x < this.scale.width / 2 ? -1 : 1;
    const lateral = word.length > 8 ? 220 : 190;
    return {
      x: Phaser.Math.Clamp(golem.container.x + side * lateral, 330, this.scale.width - 330),
      y: Phaser.Math.Clamp(golem.container.y - 132, 300, this.scale.height - 390),
    };
  }

  private startTutorialGolemFight(): void {
    this.checkpoint("tutorial-fight");
    // Tier 4 — announce the relic loadout once before the realm's first combat,
    // then begin. Empty loadout (incl. revisits) passes straight through.
    this.announceCombatLoadout(() => this.beginTutorialGolemFight());
  }

  private beginTutorialGolemFight(): void {
    this.clearActiveTargets();
    this.setNarrator(
      "Now do it for real. That one won't wait.",
      "Old Gregor",
    );
    this.band.setObjective("Redirect the training golem before it reaches Wren.");

    const golem = this.spawnAdvancingGolem(
      1060,
      TUTORIAL_GOLEM_Y,
      "walk",
      GOLEM_ADVANCE_MS * 1.4,
      false,
      TUTORIAL_GOLEM_GROUND_Y,
    );

    this.waveActive = true;
    this.time.delayedCall(2000, () => {
      if (!this.waveActive) return;
      this.setNarrator("The golem advances. Type 'walk' to redirect it.");
    });

    // Set up a watch: when all golems cleared, move to act 2
    this.golems.push(golem);
    this.beginCombatWave();
    this.time.delayedCall(800, () => this.watchForWaveClear(() => {
      this.checkpoint("act2");
      this.band.interlude = "The golem turns aside.";
      this.time.delayedCall(800, () => this.startAct2());
    }));
  }

  // ─── ACT 2 — Through the Foundry Floor ──────────────────────────────────────

  private startAct2(): void {
    this.checkpoint("act2");
    this.clearActiveTargets();
    this.hideGregorSprite();
    this.golems = [];
    this.waveActive = false;
    // Almanac lore pages 1 + 2 — Gregor's lesson is conclusively done, and
    // the foundry's three-century setup is now visible. Both stamp here.
    this.store.update((s) => {
      if (!s.almanacLore.includes("golem-keepers-code")) {
        s.almanacLore.push("golem-keepers-code");
      }
      if (!s.almanacLore.includes("the-broken-bellows")) {
        s.almanacLore.push("the-broken-bellows");
      }
    });
    this.setNarrator(
      "You descend to the foundry floor. The heat is immense. Iron shapes move through the dark.",
    );
    this.band.setObjective("Training complete. Press Enter or Space to descend to the foundry.");
    this.readThen(() => {
      this.band.setObjective("Training complete. Descending to the foundry.");
      this.band.interlude = this.narration.currentText();
      this.time.delayedCall(460, () => this.descendWrenToFoundry(() => {
        this.time.delayedCall(260, () => this.startWave1());
      }));
    });
  }

  private startWave1(): void {
    this.checkpoint("wave1");
    this.waveActive = true;
    this.golems = [];
    playWaveSting();
    if (!reducedMotion(this)) this.cameras.main.shake(220, 0.005);
    this.pulseForgeWave();
    this.narration.say("forge_wave1_intro");
    this.band.setObjective("Hold Shift for capitals.");

    // Tier 1 signature: every golem is a mixed-case command (lowercase head,
    // CAPITALIZED tail) — the brass only obeys when the capitals are typed with
    // Shift, so each kill demands a clean mid-word Shift-switch (canon §5.5.8).
    // Speed-axis director still scales word length + advance; count stays at the
    // narrated three ("Three golems stir."), concurrency is applied on wave 2.
    const minLength = this.director.wordLengthBias();
    const advanceMs = this.director.advanceMs(GOLEM_ADVANCE_MS);
    const words = pickAdaptiveWords(
      FORGE_COMMAND_BANK,
      3,
      this.store.get().keyStats,
      minLength,
    );
    const slots = shuffle(FLOOR_SLOTS).slice(0, 3);
    slots.forEach((slot, i) => {
      const g = this.spawnAdvancingGolem(slot.x, slot.y, words[i], advanceMs, true);
      this.golems.push(g);
    });

    this.beginCombatWave();
    this.watchForWaveClear(() => this.startFornEncounter());
  }

  private startFornEncounter(): void {
    this.checkpoint("forn-encounter");
    this.clearActiveTargets();
    this.golems = [];
    this.waveActive = false;
    this.setNarrator(
      "The bellows are broken. The forge fire dims. Someone needs to fix this — or let it fail.",
      "Runa",
    );
    this.band.setObjective("Reach Smith Forn through the moving foundry.");
    this.readThen(() => this.startWave2());
  }

  private startWave2(): void {
    this.checkpoint("wave2");
    this.waveActive = true;
    this.golems = [];
    playWaveSting();
    if (!reducedMotion(this)) this.cameras.main.shake(220, 0.005);
    this.pulseForgeWave();
    this.narration.say("forge_wave2_intro");
    this.band.setObjective("Use Shift for CAPITAL order fragments.");

    // §5.5.10 — a golem's CAPITALIZED command comes out as scratched-out caps.
    // Fires on Wave 2 (the wave that introduces the capitalized golem) so it
    // lands as part of the realm's signature mechanic.
    if (!this.quietLordIntruded) {
      this.quietLordIntruded = true;
      this.store.update((s) => {
        const realm = s.realms["clockwork-forge"];
        if (realm) realm.quietLordIntruded = true;
      });
      this.time.delayedCall(1800, () => {
        const anchor = this.quietLordIntrusionAnchor();
        playQuietLordIntrusion(this, {
          x: anchor.x,
          y: anchor.y,
          text: "THE BRASS REMEMBERS A DIFFERENT NAME.",
        });
      });
    }

    // Every golem is a mixed-case command now — the lone all-caps "VALVE" is
    // retired; Tier 1 makes the whole wave demand the Shift-switch. Speed-axis
    // director scales length, advance, AND concurrency here (the intro line
    // states no fixed count), clamped to the floor slots.
    const minLength = this.director.wordLengthBias();
    const advanceMs = this.director.advanceMs(GOLEM_ADVANCE_MS * 0.85);
    const count = Math.min(this.director.enemyCount(3), FLOOR_SLOTS.length);
    const words = pickAdaptiveWords(
      FORGE_COMMAND_BANK,
      count,
      this.store.get().keyStats,
      minLength,
    );
    const slots = shuffle(FLOOR_SLOTS).slice(0, count);
    for (let i = 0; i < count; i++) {
      const g = this.spawnAdvancingGolem(
        slots[i].x,
        slots[i].y,
        words[i],
        advanceMs,
        true,
      );
      this.golems.push(g);
    }

    this.beginCombatWave();
    this.watchForWaveClear(() => this.startFork1());
  }

  private quietLordIntrusionAnchor(): { x: number; y: number } {
    let threat: MovingWordEnemy | null = null;
    for (const golem of this.golems) {
      if (golem.isDefeated() || !golem.container.scene) continue;
      if (!threat || golem.advanceProgress() > threat.advanceProgress()) {
        threat = golem;
      }
    }

    if (!threat) return { x: this.scale.width / 2, y: 360 };
    return {
      x: Phaser.Math.Clamp(threat.container.x, 260, this.scale.width - 260),
      y: Phaser.Math.Clamp(threat.container.y - 170, 280, this.scale.height - 360),
    };
  }

  // ─── Fork 1 ──────────────────────────────────────────────────────────────────

  /** Fade Smith Forn's standing portrait in on the foundry floor, left-third.
   *  Narration NPC only — no word/hit anchor. Idempotent. */
  private showFornSprite(): void {
    if (this.fornSprite) return;
    const sprite = this.add.image(400, FOUNDRY_GROUND_Y, "forn");
    sprite.setOrigin(0.5, 1); // feet on the floor line
    sprite.setScale(FORN_SPRITE_HEIGHT / sprite.height);
    sprite.setDepth(40); // above backdrop (-100), below narration band (y≈150)
    stageAnchoredSprite(this, sprite, {
      shadowWidth: 120,
      shadowHeight: 22,
      shadowOffsetY: 8,
      shadowAlpha: 0.3,
      shadowDepth: 39.9,
      entranceOffsetY: 16,
      entranceMs: 720,
      breathDy: -3,
      breathMs: 2100,
    });
    this.fornSprite = sprite;
  }

  /** Fade Forn out and destroy him as the realm moves on past the fork. */
  private hideFornSprite(): void {
    const sprite = this.fornSprite;
    if (!sprite) return;
    this.clearFornWordAnchors();
    this.fornSprite = undefined;
    fadeOutStagedSprite(this, sprite, {
      durationMs: 620,
      ease: "Sine.easeIn",
    });
  }

  /** The gifted Hammer leaves the painted glove as the separate keepsake
   * leaves Forn. Normalize the alternate to his original texture frame so
   * the same origin, scale and already-running attention/idle tweens stay valid. */
  private showFornEmptyHands(): void {
    const sprite = this.fornSprite;
    if (!sprite?.scene || !this.textures.exists("forn-empty-hands")) return;
    const key = "forn-empty-hands-frame";
    if (!this.textures.exists(key)) {
      const original = this.textures.get("forn").getSourceImage() as HTMLImageElement;
      const empty = this.textures.get("forn-empty-hands").getSourceImage() as HTMLImageElement;
      const canvas = this.textures.createCanvas(key, original.width, original.height);
      if (!canvas) return;
      // Alpha-visible head/boot bounds: original[6,634), alternate[10,1387).
      // Align the painted body as well as its canvas, so giving the Hammer
      // cannot lift Forn's boots or alter his established displayed height.
      const bodyScaleY = (634 - 6) / (1387 - 10);
      canvas.context.drawImage(empty, 0, 6 - 10 * bodyScaleY,
        original.width, empty.height * bodyScaleY);
      canvas.refresh();
    }
    sprite.setTexture(key);
  }

  private showFork1ChoiceCues(): void {
    this.showApprenticeSprite();
    if (!this.bellowsWorkstation?.scene) {
      this.bellowsWorkstation = this.drawForgeWorkstation(FORGE_BELLOWS.x, FOUNDRY_GROUND_Y,
        "forge-bellows-workstation", FORGE_BELLOWS.width);
    }
    if (!this.apprenticeCue?.scene) {
      this.apprenticeCue = this.drawApprenticeCue(1280, FLOOR_Y + 4);
    }
  }

  private showApprenticeSprite(): void {
    if (this.apprenticeSprite?.scene) return;
    const sprite = this.add.image(1600, FOUNDRY_GROUND_Y, "forge-apprentice");
    sprite.setOrigin(0.5, 1);
    sprite.setScale(APPRENTICE_SPRITE_HEIGHT / sprite.height);
    sprite.setFlipX(true);
    sprite.setDepth(40);
    stageAnchoredSprite(this, sprite, {
      shadowWidth: 94,
      shadowHeight: 18,
      shadowOffsetY: 8,
      shadowAlpha: 0.28,
      shadowDepth: 39.9,
      entranceOffsetY: 16,
      entranceMs: 720,
      breathDy: -3,
      breathMs: 2100,
    });
    this.apprenticeSprite = sprite;
  }

  private hideApprenticeSprite(): void {
    const sprite = this.apprenticeSprite;
    if (!sprite) return;
    this.apprenticeSprite = undefined;
    fadeOutStagedSprite(this, sprite, { durationMs: 620, ease: "Sine.easeIn" });
  }

  /** Reuse the actor's painted face, with a readable head-and-shoulders frame. */
  private ensureApprenticePortrait(): void {
    if (this.textures.exists("forge-apprentice-portrait")) return;
    const portrait = this.textures.createCanvas("forge-apprentice-portrait", 240, 288);
    if (!portrait) return;
    const source = this.textures.get("forge-apprentice").getSourceImage() as HTMLImageElement;
    portrait.context.drawImage(source, 260, 0, 400, 480, 0, 0, 240, 288);
    portrait.refresh();
  }

  private showFork2ChoiceCues(): void {
    if (!this.standDownCue?.scene) {
      this.standDownCue = this.drawStandDownCue(690, FLOOR_Y + 8);
    }
    if (!this.fightCue?.scene) {
      this.fightCue = this.drawFightCue(1260, FLOOR_Y + 8);
    }
  }

  /** Trim transparent canvas padding once, so the painted metal base — rather
   * than the exported image bounds — rests on the foundry floor. */
  private forgeWorkstationTexture(key: string): string {
    const trimmedKey = `${key}-floor-trimmed`;
    if (this.textures.exists(trimmedKey)) return trimmedKey;
    const source = this.textures.get(key).getSourceImage() as HTMLImageElement;
    const width = source.naturalWidth || source.width;
    const height = source.naturalHeight || source.height;
    if (!width || !height) return key;
    const scan = document.createElement("canvas");
    scan.width = width;
    scan.height = height;
    const context = scan.getContext("2d", { willReadFrequently: true });
    if (!context) return key;
    context.drawImage(source, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (pixels[(y * width + x) * 4 + 3] < 32) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left || bottom < top) return key;
    const texture = this.textures.createCanvas(trimmedKey, right - left + 1, bottom - top + 1);
    if (!texture) return key;
    texture.context.drawImage(source, left, top, right - left + 1, bottom - top + 1,
      0, 0, right - left + 1, bottom - top + 1);
    texture.refresh();
    return trimmedKey;
  }

  /** Keep the old word-owner origin while the painted base sits at the same
   * floor as Wren. This preserves every authored target position and tether. */
  private drawForgeWorkstation(
    x: number, ownerY: number, key: string, visibleWidth: number,
  ): Phaser.GameObjects.Container {
    const c = this.add.container(x, ownerY).setDepth(5);
    const prop = this.add.image(0, FOUNDRY_GROUND_Y - ownerY, this.forgeWorkstationTexture(key));
    prop.setOrigin(0.5, 1);
    prop.setScale(visibleWidth / prop.width);
    applySceneActorLighting(this, prop);
    c.add(prop);
    if (!reducedMotion(this)) {
      c.setAlpha(0);
      this.tweens.add({ targets: c, alpha: 1, duration: 420, ease: "Sine.easeOut" });
    }
    return c;
  }

  private drawApprenticeCue(x: number, y: number): Phaser.GameObjects.Container {
    return this.drawForgeWorkstation(x, y, "forge-valve-workstation", 250);
  }

  private drawStandDownCue(x: number, y: number): Phaser.GameObjects.Container {
    return this.drawForgeWorkstation(x, y, "forge-command-console", 210);
  }

  private drawFightCue(x: number, y: number): Phaser.GameObjects.Container {
    // The choice belongs to the foundry and its actual guard-golems. A second
    // floating weapon emblem adds no physical object to this room.
    return this.add.container(x, y).setDepth(5);
  }

  private dismissBellowsWorkstation(animate = true): void {
    const workstation = this.bellowsWorkstation;
    this.bellowsWorkstation = null;
    if (!workstation?.scene) return;
    this.tweens.killTweensOf(workstation);
    if (!animate || reducedMotion(this)) { workstation.destroy(); return; }
    this.tweens.add({
      targets: workstation, alpha: 0, duration: 460, ease: "Sine.easeIn",
      onComplete: () => { if (workstation.scene) workstation.destroy(); },
    });
  }

  private pulseForgeChoiceCue(
    cue: Phaser.GameObjects.Container | null | undefined,
    color: number = PALETTE_HEX.ember,
  ): void {
    if (!cue?.scene) return;
    // Machinery is bolted to the room; feedback never bobs or scales its base.
    playBodyImpact(this, cue, {
      kind: "ember",
      color,
      offsetY: -54,
      depth: 58,
      ringRadius: 46,
      count: 9,
      durationMs: 420,
    });
  }

  private getForgeChoiceCue(kind: ForgeChoiceCueKey): Phaser.GameObjects.Container | null {
    if (kind === "apprentice") return this.apprenticeCue;
    if (kind === "standDown") return this.standDownCue;
    return this.fightCue;
  }

  private setForgeChoiceCue(kind: ForgeChoiceCueKey, cue: Phaser.GameObjects.Container | null): void {
    if (kind === "apprentice") {
      this.apprenticeCue = cue;
    } else if (kind === "standDown") {
      this.standDownCue = cue;
    } else {
      this.fightCue = cue;
    }
  }

  private dismissForgeChoiceCue(kind: ForgeChoiceCueKey, animate = true): void {
    const cue = this.getForgeChoiceCue(kind);
    this.setForgeChoiceCue(kind, null);
    if (!cue?.scene) return;
    this.tweens.killTweensOf(cue);
    for (const child of cue.list) this.tweens.killTweensOf(child);
    if (!animate || reducedMotion(this)) {
      cue.destroy();
      return;
    }
    this.tweens.add({
      targets: cue,
      alpha: 0,
      duration: 460,
      ease: "Sine.easeIn",
      onComplete: () => {
        if (cue.scene) cue.destroy();
      },
    });
  }

  private clearForgeChoiceCues(animate = true): void {
    this.dismissForgeChoiceCue("apprentice", animate);
    this.dismissForgeChoiceCue("standDown", animate);
    this.dismissForgeChoiceCue("fight", animate);
  }

  /** Settle only a paired story decision. Keep the winning banner alive for
   * its original exit, and let the pause menu interrupt that exit safely. */
  private storyChoice(
    winner: () => TextWordTarget,
    commit: () => void,
    respond: () => void,
  ): Pick<TextWordTargetOptions, "choice" | "onSettled" | "onComplete"> {
    let answered = false;
    return {
      choice: true,
      onSettled: () => {
        const target = winner();
        const index = this.activeTargets.indexOf(target);
        if (this.pendingChoice || index < 0) return;
        this.pendingChoice = target;
        this.activeTargets.splice(index, 1);
        this.clearActiveTargets();
        commit();
      },
      onComplete: () => {
        if (answered || this.pendingChoice !== winner()) return;
        answered = true;
        respond();
      },
    };
  }

  private settleForgeFork(choice: "forn" | "cabal" | "peaceful" | "fought"): void {
    if (choice === "forn" || choice === "cabal") {
      this.fork1Choice = this.commitFork("fork1", choice) as "forn" | "cabal";
      this.checkpoint(this.fork1Choice, { intro: true });
    } else {
      this.fork2Choice = this.commitFork("fork2", choice) as "peaceful" | "fought";
      this.checkpoint(this.fork2Choice === "peaceful" ? "peaceful" : "fight");
    }
  }

  private startFork1(): void {
    this.checkpoint("fork1");
    this.clearActiveTargets();
    this.golems = [];
    this.waveActive = false;
    this.narration.say("forge_fork1_intro");
    this.band.setObjective("Choose Forn or the apprentices.");
    this.showFornSprite();
    this.showFork1ChoiceCues();
    if (this.fork1Choice === "forn") { this.startFornBranch(); return; }
    if (this.fork1Choice === "cabal") { this.startCabalBranch(); return; }

    const helpForn: TextWordTarget = this.makeFornWord({
      scene: this,
      word: "help smith forn",
      ...this.forgeForkWordPosition("forn"),
      fontSize: 32,
      frame: "banner",
      ...this.storyChoice(() => helpForn, () => this.settleForgeFork("forn"), () => this.startFornBranch()),
    });
    const joinCabal: TextWordTarget = this.makeForgeChoiceWord(
      this.apprenticeCue,
      {
        scene: this,
        word: "join the apprentices",
        ...this.forgeForkWordPosition("apprentices"),
        fontSize: 32,
        frame: "banner",
        ...this.storyChoice(() => joinCabal, () => this.settleForgeFork("cabal"), () => this.startCabalBranch()),
      },
      { sourceOffsetY: -68 },
    );
    this.registerActiveTarget(helpForn, joinCabal);
  }

  private startFornBranch(): void {
    if (!this.pendingChoice) this.fork1Choice = this.commitFork("fork1", "forn") as typeof this.fork1Choice;
    if (this.fork1Choice !== "forn") { this.startCabalBranch(); return; }
    const resumedPassage = this.hasSavedPassage("forn", FORN_PASSAGES.length);
    if (!this.pendingChoice) this.checkpoint("forn", resumedPassage ? this.savedStageData("forn") : { intro: true });
    this.pendingChoice = null;
    this.clearActiveTargets();
    this.dismissForgeChoiceCue("apprentice");
    this.hideApprenticeSprite();
    if (!resumedPassage) this.approachForgeWork(610);
    this.band.setObjective("Forn accepts your help. Press Enter or Space to begin the repair.");
    this.setNarrator(
      "Aye. I could use steady hands.",
      "Forn",
    );
    const repair = (): void => {
      this.runPassageChain(
        [...FORN_PASSAGES],
        [
          "The iron bellows groan back to life under your hands.",
          "Forn guides your hands. The last stitch draws the seam shut.",
          "The old smith presses the hammer into your hands without a word.",
          "A deep breath moves through the entire foundry.",
        ],
        () => this.afterFork1("forn", "bellows-hammer"),
        "forn",
        undefined,
        "forn",
      );
    };
    if (resumedPassage) repair();
    else this.readThen(repair);
  }

  private startCabalBranch(): void {
    if (!this.pendingChoice) this.fork1Choice = this.commitFork("fork1", "cabal") as typeof this.fork1Choice;
    if (this.fork1Choice !== "cabal") { this.startFornBranch(); return; }
    const resumedPassage = this.hasSavedPassage("cabal", CABAL_PASSAGES.length);
    if (!this.pendingChoice) this.checkpoint("cabal", resumedPassage ? this.savedStageData("cabal") : { intro: true });
    this.pendingChoice = null;
    this.clearActiveTargets();
    this.dismissBellowsWorkstation();
    this.hideFornSprite();
    this.showApprenticeSprite();
    this.approachForgeWork(1100);
    this.pulseForgeChoiceCue(this.apprenticeCue);
    this.band.setObjective("The apprentices accept your help. Press Enter or Space to begin.");
    this.setNarrator(
      "About time someone helped us.",
      "Apprentice",
    );
    const sabotage = (): void => {
      this.runPassageChain(
        [...CABAL_PASSAGES],
        [
          "The valve groans shut. The fire stutters.",
          "A ragged cheer goes up from the apprentices in the shadows.",
          "Something cold and heavy is pressed into your palm.",
          "The foundry slows. A chill spreads through the brass pipes.",
        ],
        () => this.afterFork1("cabal", "sabotage-wrench"),
        "apprentices",
        undefined,
        "cabal",
      );
    };
    if (resumedPassage) sabotage();
    else this.readThen(sabotage);
  }

  private afterFork1(choice: "forn" | "cabal", relicId: string, restored = false): void {
    this.showForgeKeepsake(relicId, choice === "forn" ? 300 : 1450, restored);
    // The fork is resolved — the realm moves on to the boss; Forn leaves.
    this.hideFornSprite();
    this.hideApprenticeSprite();
    this.dismissForgeChoiceCue("apprentice");
    this.dismissBellowsWorkstation();
    // Almanac lore page 3 — Forn's hammer song OR the Apprentices' manifesto.
    // Mutually exclusive per fork branch.
    const lorePageId =
      choice === "forn" ? "forn-bellows-song" : "apprentices-manifesto";
    this.store.update((s) => {
      const realm = s.realms["clockwork-forge"] ?? {
        cleared: false,
        choices: {},
      };
      realm.choices["fork1"] = choice;
      s.realms["clockwork-forge"] = realm;
      if (!s.satchel.includes(relicId)) {
        s.satchel.push(relicId);
      }
      if (!s.almanacLore.includes(lorePageId)) {
        s.almanacLore.push(lorePageId);
      }
    });
    this.checkpoint("fork1-reward");
    this.setNarrator(choice === "forn"
      ? "Forn's Bellows Hammer rests in your hands. The repaired bellows breathe steadily."
      : "The apprentices' Sabotage Wrench rests in your hands. The foundry's fire burns lower.");
    this.band.setObjective("Keepsake collected. Press Enter or Space to continue through the forge.");
    this.readThen(() => this.startAct3());
  }

  // ─── ACT 3 — The Command-Golem ────────────────────────────────────────────────

  private startAct3(): void {
    this.checkpoint("boss-intro");
    this.clearForgeKeepsake();
    this.clearActiveTargets();
    this.golems = [];
    this.waveActive = false;
    this.approachForgeWork(this.scale.width / 2 - 100);
    this.playCommandGolemRiseCue();
    if (!reducedMotion(this)) this.cameras.main.shake(300, 0.006);
    this.narration.say("forge_command_golem_rise");
    this.band.setObjective("Read the Command-Golem's arrival. Press Enter or Space when ready.");
    this.readThen(() => this.startBossPhase1());
  }

  // Boss sprite — kept so phase 2 can flash it "commanded" (brass).
  private bossContainer!: Phaser.GameObjects.Container;
  private bossSprite!: Phaser.GameObjects.Image;

  private spawnBossVisual(): void {
    const cx = this.scale.width / 2 + 200;
    const cy = FOUNDRY_GROUND_Y - COMMAND_GOLEM_SPRITE_HEIGHT * COMMAND_GOLEM_SCALE / 2;
    this.bossContainer = this.add.container(cx, cy);
    this.bossContainer.setScale(COMMAND_GOLEM_SCALE);
    this.bossSprite = this.drawCommandGolemInto(this.bossContainer, false);

    this.bossContainer.setAlpha(0);
    this.tweens.add({
      targets: this.bossContainer,
      alpha: 1,
      duration: 900,
      ease: "Sine.easeOut",
      onComplete: () => this.playCommandGolemStagePulse(),
    });
    this.idleBob(this.bossContainer);
  }

  private playCommandGolemRiseCue(): void {
    playSceneEventPulse(this, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      x: this.scale.width / 2 + 200,
      y: FLOOR_Y - 92,
      depth: 42,
      ringWidth: 620,
      ringHeight: 112,
      count: 12,
      alpha: 0.1,
      spreadX: 270,
      spreadY: 38,
      durationMs: 760,
    });
  }

  private playCommandGolemStagePulse(intense = false): void {
    playBodyImpact(this, this.bossContainer, {
      kind: "ember",
      color: intense ? PALETTE_HEX.brass : PALETTE_HEX.ember,
      offsetY: -150,
      depth: 58,
      ringRadius: intense ? 78 : 64,
      count: intense ? 18 : 14,
      durationMs: intense ? 560 : 480,
    });
  }

  private startBossPhase1(startIndex = 0): void {
    this.checkpoint("boss1", { index: startIndex });
    this.spawnBossVisual();
    playWaveSting();
    if (!reducedMotion(this)) this.cameras.main.shake(220, 0.005);
    this.pulseForgeWave({ y: FLOOR_Y - 130, ringWidth: 980, ringHeight: 150, count: 16 });
    this.setNarrator(
      "The Command-Golem — massive, iron-crowned, its eye burning orange. Phase one begins.",
    );
    this.band.setObjective("Watch the golem’s crown.");

    let phaseIdx = startIndex;
    const nextWord = (): void => {
      if (phaseIdx >= BOSS_PHASE1_WORDS.length) {
        this.band.interlude = "A glint of brass shines through the iron.";
        this.time.delayedCall(1000, () => this.startBossPhase2());
        return;
      }
      this.checkpoint("boss1", { index: phaseIdx });
      this.band.setObjective("Break the Command-Golem’s words.");
      const word = BOSS_PHASE1_WORDS[phaseIdx];
      const target = this.makeCommandGolemWord({
        scene: this,
        word,
        x: this.bossContainer.x,
        y: this.bossContainer.y - 220,
        fontSize: 38,
        onSettled: () => this.band.setObjective(""),
        onComplete: () => {
          playChime();
          if (!reducedMotion(this)) this.cameras.main.shake(120, 0.003);
          phaseIdx++;
          this.checkpoint(phaseIdx >= BOSS_PHASE1_WORDS.length ? "boss2" : "boss1", { index: phaseIdx >= BOSS_PHASE1_WORDS.length ? 0 : phaseIdx });
          this.time.delayedCall(700, nextWord);
        },
        onSpellComplete: () => {
          playChime();
          if (!reducedFlashes(this)) this.cameras.main.flash(200, 200, 120, 20);
          if (!reducedMotion(this)) this.cameras.main.shake(200, 0.005);
          phaseIdx++;
          this.checkpoint(phaseIdx >= BOSS_PHASE1_WORDS.length ? "boss2" : "boss1", { index: phaseIdx >= BOSS_PHASE1_WORDS.length ? 0 : phaseIdx });
          this.time.delayedCall(700, nextWord);
        },
      });
      this.registerActiveTarget(target);
    };
    this.time.delayedCall(1040, nextWord);
  }

  private startBossPhase2(startIndex = 0): void {
    this.checkpoint("boss2", { index: startIndex });
    this.clearActiveTargets();
    // The Command-Golem is now under command — it glows brass for the rest of
    // the fight (persisted tint, no clear).
    this.flashGolemCommanded(this.bossSprite, true);
    this.playCommandGolemStagePulse(true);

    this.narration.say("forge_command_golem_phase2");

    let phaseIdx = startIndex;
    const nextWord = (): void => {
      if (phaseIdx >= BOSS_PHASE2_WORDS.length) {
        this.band.interlude = "The golem waits for its true name.";
        this.time.delayedCall(1000, () => this.startBossPhase3());
        return;
      }
      this.checkpoint("boss2", { index: phaseIdx });
      this.band.setObjective("Hold Shift through each all-caps command.");
      const word = BOSS_PHASE2_WORDS[phaseIdx];
      const target = this.makeCommandGolemWord({
        scene: this,
        word,
        x: this.bossContainer.x,
        y: this.bossContainer.y - 220,
        fontSize: 38,
        // BOSS_PHASE2_WORDS are all capitals, including with Caps Lock.
        caseSensitive: true,
        onSettled: () => this.band.setObjective(""),
        onComplete: () => {
          playChime();
          if (!reducedMotion(this)) this.cameras.main.shake(140, 0.003);
          phaseIdx++;
          this.checkpoint(phaseIdx >= BOSS_PHASE2_WORDS.length ? "boss3" : "boss2", { index: phaseIdx >= BOSS_PHASE2_WORDS.length ? 0 : phaseIdx });
          this.time.delayedCall(700, nextWord);
        },
        onSpellComplete: () => {
          // Camera flash — the command lands hard
          if (!reducedFlashes(this)) this.cameras.main.flash(280, 220, 160, 20);
          if (!reducedMotion(this)) this.cameras.main.shake(280, 0.006);
          playChime();
          // Golem staggers — brief displacement tween
          this.tweens.add({
            targets: this.bossContainer,
            x: this.bossContainer.x + 40,
            duration: 180,
            yoyo: true,
            ease: "Sine.easeOut",
          });
          phaseIdx++;
          this.checkpoint(phaseIdx >= BOSS_PHASE2_WORDS.length ? "boss3" : "boss2", { index: phaseIdx >= BOSS_PHASE2_WORDS.length ? 0 : phaseIdx });
          this.time.delayedCall(900, nextWord);
        },
      });
      this.registerActiveTarget(target);
    };
    nextWord();
  }

  private startBossPhase3(startIndex = 0): void {
    this.checkpoint("boss3", { index: startIndex });
    this.clearActiveTargets();
    this.playCommandGolemStagePulse(true);
    // The Command-Golem's true name is ONE mixed-case phrase (canon §5.5.8):
    // "stand" lowercase into "DOWN" capitalized — a single mid-phrase Shift-
    // switch the player must land, not two separate tokens. Repeated twice;
    // the second completion fells the boss. caseSensitive starts lowercase, so
    // the claim never captures Shift → completion routes through onComplete.
    let repeatCount = startIndex;
    const runSequence = (): void => {
      this.checkpoint("boss3", { index: repeatCount });
      this.setNarrator(repeatCount > 0 ? "Once more, Wren. He’s listening."
        : "Its true name is a command turned on itself, half spoken and half shouted.");
      this.band.setObjective(`Command ${repeatCount + 1} of 2. Type stand in lowercase, a space, then DOWN in capitals.`);
      const target = this.makeCommandGolemWord({
        scene: this,
        word: "stand DOWN",
        onSettled: () => {
          this.band.setObjective("");
          this.narration.clear();
        },
        x: this.bossContainer.x,
        y: this.bossContainer.y - 220,
        fontSize: 38,
        caseSensitive: true,
        burstColor: PALETTE_HEX.ember,
        onComplete: () => {
          playChime();
          if (!reducedFlashes(this)) this.cameras.main.flash(300, 220, 160, 20);
          if (!reducedMotion(this)) this.cameras.main.shake(260, 0.006);
          repeatCount++;
          this.checkpoint(repeatCount >= 2 ? "boss-defeated" : "boss3", { index: repeatCount });
          if (repeatCount >= 2) {
            this.time.delayedCall(600, () => this.bossDefeated());
          } else {
            this.setNarrator("The command rings through the forge.");
            this.time.delayedCall(1000, runSequence);
          }
        },
      });
      this.registerActiveTarget(target);
    };

    runSequence();
  }

  private bossDefeated(): void {
    this.checkpoint("boss-defeated");
    this.clearActiveTargets();
    // Boss falls
    if (this.bossContainer?.scene) this.tweens.add({
      targets: this.bossContainer,
      alpha: 0,
      y: this.bossContainer.y + 80,
      duration: 800,
      ease: "Sine.easeIn",
      onComplete: () => this.bossContainer.destroy(),
    });

    // Quiet Lord fragment ~~Aga~~ — third realm of the accumulating word.
    // Once per playthrough.
    const alreadyRevealedForge =
      this.store.get().realms["clockwork-forge"]?.quietLordFragmentRevealed ?? false;
    if (!alreadyRevealedForge) {
      this.store.update((s) => {
        const realm = s.realms["clockwork-forge"];
        if (realm) realm.quietLordFragmentRevealed = true;
      });
      flashQuietLordFragment(this, {
        text: "Aga",
        x: this.bossContainer?.scene ? this.bossContainer.x : this.scale.width / 2,
        y: this.bossContainer?.scene
          ? Phaser.Math.Clamp(this.bossContainer.y - 178, 260, this.scale.height - 360)
          : this.scale.height / 2 - 40,
      });
    }
    // Almanac lore page 4 — the Command-Golem's name, stamped at defeat.
    this.store.update((s) => {
      if (!s.almanacLore.includes("the-command-golems-name")) {
        s.almanacLore.push("the-command-golems-name");
      }
    });

    this.narration.say("forge_command_golem_defeated");
    this.band.setObjective("Command-Golem defeated. Press Enter or Space to choose the forge's future.");
    this.readThen(() => this.startFork2());
  }

  // ─── Fork 2 ──────────────────────────────────────────────────────────────────

  private startFork2(): void {
    this.checkpoint("fork2");
    this.clearActiveTargets();
    this.showFork2ChoiceCues();
    if (this.fork2Choice === "peaceful") { this.startFork2PeacefulBranch(); return; }
    if (this.fork2Choice === "fought") { this.startFork2FightBranch(); return; }
    this.setNarrator(
      "Two guard-golems remain. Give them a peaceful order for the Master Key, or fight them for a Golem Heart.",
    );
    this.band.setObjective("Choose the final order for the forge.");

    const peaceful: TextWordTarget = this.makeForgeChoiceWord(
      this.standDownCue,
      {
        scene: this,
        word: "give the peaceful order",
        ...this.forgeChoiceWordPosition(this.standDownCue, -54, "give the peaceful order", {
          side: "left",
          long: true,
        }),
        fontSize: 32,
        frame: "banner",
        ...this.storyChoice(() => peaceful, () => this.settleForgeFork("peaceful"), () => this.startFork2PeacefulBranch()),
      },
      { color: PALETTE_HEX.brass, sourceOffsetY: -54 },
    );
    const fight: TextWordTarget = this.makeForgeChoiceWord(
      this.fightCue,
      {
        scene: this,
        word: "fight to the end",
        ...this.forgeChoiceWordPosition(this.fightCue, -58, "fight to the end", {
          side: "right",
          long: true,
        }),
        fontSize: 32,
        frame: "banner",
        ...this.storyChoice(() => fight, () => this.settleForgeFork("fought"), () => this.startFork2FightBranch()),
      },
      { sourceOffsetY: -58 },
    );
    this.registerActiveTarget(peaceful, fight);
  }

  private startFork2PeacefulBranch(): void {
    if (!this.pendingChoice) this.fork2Choice = this.commitFork("fork2", "peaceful") as typeof this.fork2Choice;
    if (this.fork2Choice !== "peaceful") { this.startFork2FightBranch(); return; }
    if (!this.pendingChoice) this.checkpoint("peaceful");
    this.pendingChoice = null;
    this.clearActiveTargets();
    this.showPeacefulGuards();
    this.dismissForgeChoiceCue("fight");
    this.pulseForgeChoiceCue(this.standDownCue);
    this.setNarrator(
      "Raise the keys. The remaining golems await your final command.",
    );
    this.band.setObjective("Type STAND DOWN with capitals.");

    // Type "STAND DOWN" (capitalized, spell mode preferred)
    const standDown = this.makeForgeChoiceWord(
      this.standDownCue,
      {
        scene: this,
        word: "STAND DOWN",
        ...this.forgeChoiceWordPosition(this.standDownCue, -54, "STAND DOWN", {
          side: "right",
        }),
        fontSize: 40,
        // The peaceful-branch finale demands the full capitalized order.
        caseSensitive: true,
        onComplete: () => {
          this.soundscape?.cue("forge-lock");
          this.clearActiveTargets();
          this.showPeacefulOrderAnswer(false);
        },
        onSpellComplete: () => {
          this.soundscape?.cue("forge-lock");
          this.clearActiveTargets();
          if (!reducedFlashes(this)) this.cameras.main.flash(350, 200, 180, 40);
          this.showPeacefulOrderAnswer(true);
        },
      },
      { color: PALETTE_HEX.brass, sourceOffsetY: -54 },
    );
    this.registerActiveTarget(standDown);
  }

  private showPeacefulOrderAnswer(spell: boolean): void {
    this.checkpoint("peaceful-answer", { spell });
    this.setNarrator(spell ? "The command rings out. Every golem in the forge stills at once."
      : "The last golems lower their arms. The forge grows quiet.");
    this.band.setObjective("Order obeyed. Press Enter or Space to collect the Master Key.");
    this.readThen(() => this.afterFork2("peaceful", "master-key"));
  }

  private startFork2FightBranch(): void {
    if (!this.pendingChoice) this.fork2Choice = this.commitFork("fork2", "fought") as typeof this.fork2Choice;
    if (this.fork2Choice !== "fought") { this.startFork2PeacefulBranch(); return; }
    if (!this.pendingChoice) this.checkpoint("fight");
    this.pendingChoice = null;
    this.clearActiveTargets();
    this.dismissForgeChoiceCue("standDown");
    this.pulseForgeChoiceCue(this.fightCue);
    this.setNarrator(
      "Two more golems rise from the slag. You're not done yet.",
    );
    this.band.setObjective("Stop the last two command-golems.");

    this.waveActive = true;
    // Mixed-case command golems. Speed-axis director scales length + advance;
    // count stays at the narrated two ("Two more golems rise…").
    const minLength = this.director.wordLengthBias();
    const advanceMs = this.director.advanceMs(GOLEM_ADVANCE_MS * 0.75);
    const words = pickAdaptiveWords(
      FORGE_COMMAND_BANK,
      2,
      this.store.get().keyStats,
      minLength,
    );
    const slots = shuffle(FLOOR_SLOTS).slice(0, 2);
    this.golems = [];
    for (let i = 0; i < 2; i++) {
      const g = this.spawnAdvancingGolem(
        slots[i].x,
        slots[i].y,
        words[i],
        advanceMs,
        true,
      );
      this.golems.push(g);
    }

    this.beginCombatWave();
    this.time.delayedCall(650, () => this.dismissForgeChoiceCue("fight"));
    this.watchForWaveClear(() => {
      this.waveActive = false;
      this.golems = [];
      this.showFightAnswer();
    });
  }

  private showFightAnswer(): void {
    this.checkpoint("fight-answer");
    this.setNarrator("The last golem falls. The forge is yours.");
    this.band.setObjective("Guards defeated. Press Enter or Space to collect the Golem Heart.");
    this.readThen(() => this.afterFork2("fought", "golem-heart"));
  }

  private afterFork2(choice: "peaceful" | "fought", relicId: string, restored = false): void {
    this.clearPeacefulGuards();
    this.showForgeKeepsake(relicId, this.bossContainer?.x ?? 1160, restored);
    this.clearForgeChoiceCues();
    this.store.update((s) => {
      const realm = s.realms["clockwork-forge"] ?? {
        cleared: false,
        choices: {},
      };
      realm.choices["fork2"] = choice;
      s.realms["clockwork-forge"] = realm;
      if (!s.satchel.includes(relicId)) {
        s.satchel.push(relicId);
      }
    });
    this.checkpoint("fork2-reward");
    this.setNarrator(choice === "peaceful"
      ? "The Master Key rests in your hands. The forge's oldest lock will know it."
      : "A Golem Heart rests in your hands, recovered from the fallen brass. It still remembers the command.");
    this.band.setObjective("Keepsake collected. Press Enter or Space to continue.");
    this.readThen(() => this.startCompanionGate());
  }

  // ─── Brass Songbird companion gate ────────────────────────────────────────────

  private startCompanionGate(): void {
    this.checkpoint("companion-gate");
    this.clearForgeKeepsake();
    this.clearActiveTargets();
    if (resolveCompanionDecision("clockwork-forge", this.store.get().realms["clockwork-forge"], this.store.get().satchel)) {
      this.startTrueNamePassage(); return;
    }
    const fork1 = this.fork1Choice;
    const fork2 = this.fork2Choice;
    const fullGate = fork1 === "forn" && fork2 === "peaceful";
    const nearMiss =
      (fork1 === "forn" && fork2 === "fought") ||
      (fork1 === "cabal" && fork2 === "peaceful");

    if (fullGate) {
      this.band.setObjective("Choose whether to call the brass songbird or leave it in the forge.");
      this.setNarrator(
        "A small brass shape perches on a cooling pipe. It trills softly. Do you call to it?",
      );
      this.showSongbirdCompanion();
      const whistle: TextWordTarget = this.makeSongbirdWord({
        scene: this,
        word: "whistle softly",
        ...this.forgeChoiceWordPosition(this.songbirdCompanion, -54, "whistle softly", {
          side: "left",
          long: true,
        }),
        fontSize: 32,
        frame: "banner",
        ...this.storyChoice(() => whistle, () => this.settleSongbird(true), () => this.answerSongbird()),
      });
      const leave: TextWordTarget = this.makeSongbirdWord({
        scene: this,
        word: "leave it be",
        ...this.forgeChoiceWordPosition(this.songbirdCompanion, -54, "leave it be", {
          side: "right",
        }),
        fontSize: 32,
        frame: "banner",
        ...this.storyChoice(() => leave, () => this.settleSongbird(false), () => this.answerSongbird()),
      });
      this.registerActiveTarget(whistle, leave);
    } else if (nearMiss) {
      this.band.setObjective("The brass shape has gone. Press Enter or Space to continue.");
      this.setNarrator(
        "A flash of brass among the pipes — something small and bright — then it's gone.",
      );
      this.showSongbirdCompanion(1380, 470);
      this.time.delayedCall(900, () => this.dismissSongbirdCompanion(1450, 430));
      this.readThen(() => this.startTrueNamePassage());
    } else {
      this.time.delayedCall(600, () => this.startTrueNamePassage());
    }
  }

  private settleSongbird(call: boolean): void {
    this.store.update(s => {
      this.companionAwarded = rememberCompanionDecision(s, "clockwork-forge", call ? "accepted" : "declined") === "accepted";
      if (this.companionAwarded && !s.satchel.includes("brass-songbird")) s.satchel.push("brass-songbird");
    });
    this.checkpoint(this.companionAwarded ? "companion-answer" : "true-name-intro");
  }

  private answerSongbird(): void {
    if (!this.companionAwarded) {
      this.dismissSongbirdCompanion(1320, 470);
      this.startTrueNamePassage();
      return;
    }
    const choice = this.pendingChoice;
    this.setNarrator("At your whistle, the brass bird lifts from the pipe.");
    this.band.setObjective("The brass songbird flies closer.");
    this.perchSongbirdOnWren(() => {
      if (choice === this.pendingChoice) this.showSongbirdAnswer();
    });
  }

  private showSongbirdAnswer(): void {
    if (!this.pendingChoice) this.checkpoint("companion-answer");
    this.pendingChoice = null;
    this.setNarrator("The brass bird lands on your shoulder. It trills three notes — then goes still.");
    this.band.setObjective("Brass Songbird joined you. Press Enter or Space to continue.");
    this.pulseSongbirdCompanion();
    this.readThen(() => this.startTrueNamePassage());
  }

  private perchSongbirdOnWren(onLanded: () => void, restored = false): void {
    const bird = this.songbirdCompanion;
    if (!bird?.scene) { onLanded(); return; }
    // Stop the pipe's entrance/idle bob so it cannot pull the bird off its new perch.
    this.tweens.killTweensOf(bird);
    bird.setScale(1);
    bird.getAt<Phaser.GameObjects.Graphics>(0)?.setVisible(false);
    const shoulder = { x: this.wrenContainer.x + 52, y: this.wrenContainer.y - 148 };
    if (restored || reducedMotion(this)) {
      bird.setPosition(shoulder.x, shoulder.y).setAlpha(1);
      onLanded();
      return;
    }
    this.tweens.add({
      targets: bird,
      ...shoulder,
      alpha: 1,
      duration: 640,
      ease: "Sine.easeInOut",
      onComplete: onLanded,
    });
  }

  private showSongbirdCompanion(startX = 1380, startY = 430): void {
    if (this.songbirdCompanion?.scene) return;
    this.songbirdCompanion = stageCompanionCameo(this, {
      textureKey: "forge-companion-songbird",
      startX,
      startY,
      x: 1280,
      y: 470,
      height: 84,
      depth: 43,
      flipX: true,
      shadowWidth: 58,
      shadowHeight: 10,
      shadowOffsetY: 28,
      shadowAlpha: 0.14,
      breathDy: -14,
      breathMs: 1400,
      wake: {
        kind: "ember",
        intervalMs: 130,
        offsetY: -38,
        spreadX: 20,
        spreadY: 16,
        depth: 42,
        alpha: 0.46,
      },
    });
  }

  private pulseSongbirdCompanion(): void {
    playActorAttention(this, this.songbirdCompanion, {
      scale: 1.045,
      durationMs: 220,
    });
  }

  private dismissSongbirdCompanion(x: number, y: number): void {
    this.clearSongbirdWordAnchors();
    dismissCompanionCameo(this, this.songbirdCompanion, { x, y, durationMs: 640 });
    this.songbirdCompanion = null;
  }

  // ─── True-name passage + ending ──────────────────────────────────────────────

  private startTrueNamePassage(): void {
    if (!this.pendingChoice) this.checkpoint("true-name-intro");
    this.pendingChoice = null;
    this.clearActiveTargets();
    this.narration.say("forge_truename_intro");
    this.band.setObjective("Read the forge's final passage. Press Enter or Space to begin.");
    this.readThen(() => this.deliverTrueNamePassage());
  }

  private deliverTrueNamePassage(): void {
    const sealY = this.scale.height - 318;
    const seal = stageTrueNameSeal(this, {
      color: PALETTE_HEX.ember,
      kind: "ember",
      y: sealY,
      depth: 42,
    });

    const passages = [
      "the forge breathes.",
      "the brass remembers.",
      "its makers are remembered.",
    ];

    this.runPassageChain(passages, ["", "", ""], () => {
      dismissTrueNameSeal(this, seal);
      // Almanac lore page 5 — the Forge's true name, stamped at the end of
      // the realm's true-name passage.
      this.store.update((s) => {
        if (!s.almanacLore.includes("the-forge-true-name")) {
          s.almanacLore.push("the-forge-true-name");
        }
      });
      this.checkpoint("ending");
      const sealed = "The forge’s name is sealed.";
      this.band.setObjective(sealed);
      this.band.interlude = sealed;
      this.time.delayedCall(1000, () => this.startEnding());
    }, "none", seal, "true-name");
  }

  private startEnding(): void {
    this.clearActiveTargets();
    this.setNarrator("You return to the portal. The Almanac stamps a new page.");
    this.band.setObjective("Forge journey complete. Press Enter or Space to return to the library.");

    // Determine ending key for almanac lore
    const fork1 = this.fork1Choice ?? "forn";
    const fork2 = this.fork2Choice ?? "peaceful";
    const endingKey = `${fork1}-${fork2}`;

    this.store.update((s) => {
      const realm = s.realms["clockwork-forge"] ?? {
        cleared: false,
        choices: {},
      };
      realm.cleared = true;
      if (!realm.choices["ending"]) realm.choices["ending"] = endingKey;
      s.realms["clockwork-forge"] = realm;
      if (this.companionAwarded) rememberCompanionDecision(s, "clockwork-forge", "accepted");
    });
    if (!this.revisit && this.store.get().checkpoint?.scene === "ClockworkForgeScene") this.store.clearCheckpoint();

    this.readThen(() => this.showAlmanacStamp(() => {
      playRealmReturnDeparture(this, this.wrenContainer, {
        kind: "ember",
        color: PALETTE_HEX.brass,
      });
      this.time.delayedCall(360, () => {
        this.cameras.main.fadeOut(700, 26, 16, 8);
        this.cameras.main.once(
          Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
          () => {
            this.scene.start("PortalChamberScene", {
              store: this.store,
              arrival: "clockwork-forge",
            });
          },
        );
      });
    }));
  }

  private readingHintFloorY(): number {
    // The catwalk puts Wren's hood in the usual reading lane. Its figures
    // need the hint below their feet until the written descent has happened.
    return (this.wrenContainer?.y ?? Infinity) <= CATWALK_SURFACE_Y + 12
      ? CATWALK_SURFACE_Y + 64
      : 0;
  }

  private readThen(next: () => void): void {
    this.reading.show(next, () => this.narration.replay());
  }

  private commitFork(fork: RealmFork, requested: string): string {
    let chosen = requested;
    this.store.update(s => { chosen = rememberRealmFork(s, "clockwork-forge", fork, requested); });
    return chosen;
  }

  private showAlmanacStamp(onDone: () => void): void {
    this.band.returningToLibrary = true;
    this.band.setObjective("Clockwork Forge recorded. Returning to Holdfast…");
    playRealmClearResonance(this, {
      color: PALETTE_HEX.brass,
      y: this.scale.height / 2 - 40,
    });
    showAlmanacStampCard(this, "Clockwork Forge", onDone, { realm: "clockwork-forge", onReveal: playChime });
  }

  // ─── Golem spawning ───────────────────────────────────────────────────────────

  private showPeacefulGuards(): void {
    if (this.peacefulGuards.length > 0) return;
    // Outer lanes leave Wren, the order cue and its single word unobscured.
    // FLOOR_Y is a body-center lane; the painted boots share Wren's floor at
    // FOUNDRY_GROUND_Y. Unlike a combat enemy, these guards do not advance.
    this.peacefulGuards = [340, 1580].map(x => {
      const container = this.add.container(x, FLOOR_Y).setDepth(37);
      const sprite = this.drawGolemInto(container, false);
      return { container, sprite };
    });
  }

  private clearPeacefulGuards(): void {
    for (const guard of this.peacefulGuards) {
      this.tweens.killTweensOf(guard.container);
      guard.container.destroy();
    }
    this.peacefulGuards = [];
  }

  /** Spawn a static (non-advancing) tutorial golem. Returns the golem object. */
  private spawnStaticGolem(
    x: number,
    y: number,
    _isBoss: boolean,
    groundY = GOLEM_SPRITE_HEIGHT / 2 + 4,
  ): StaticGolem {
    const container = this.add.container(x, y);
    const sprite = this.drawGolemInto(container, false, groundY);
    this.idleBob(container);
    return { container, sprite };
  }

  /** Spawn a golem that advances toward Wren and can be defeated — now the shared
   *  MovingWordEnemy. The Forge keeps the body art (the eye it brightens on a
   *  command) and the consequence (onGolemComplete); the enemy owns the
   *  entrance / advance / knock-back / defeat lifecycle and the word target. */
  private spawnAdvancingGolem(
    x: number,
    y: number,
    word: string,
    advanceMs: number,
    isCapitalized: boolean,
    groundY = GOLEM_SPRITE_HEIGHT / 2 + 4,
  ): MovingWordEnemy {
    const startX = x < this.scale.width / 2 ? -120 : this.scale.width + 120;
    const container = this.add.container(startX, y);
    container.setAlpha(0);
    const sprite = this.drawGolemInto(container, false, groundY);
    addContainerWake(this, container, {
      kind: "ember",
      intervalMs: 190,
      spreadX: 40,
      spreadY: 8,
      offsetY: 12,
      alpha: 0.38,
      size: 4,
      depth: -1,
      driftX: 20,
      driftY: -30,
      durationMs: 760,
    });

    return new MovingWordEnemy({
      scene: this,
      typingInput: this.typingInput,
      container,
      word,
      restX: x,
      restY: y,
      wrenX: this.scale.width / 2,
      advanceMs,
      advanceMult: this.combat.advanceMult,
      entranceMs: 700,
      knockbackMs: 600,
      knockbackPauseMs: 1200,
      dangerRampStart: DANGER_RAMP_START,
      anchorOffsetY: -118,
      // Floor commands keep their authored lanes as the golems converge.
      // Gregor's solo catwalk training target still follows its body.
      wordAnchorX: y === FLOOR_Y ? x : undefined,
      fontSize: 34,
      // Forge-fire burst on completion — an "ember bloom" rather than brass.
      burstColor: PALETTE_HEX.ember,
      defeatImpactKind: "ember",
      defeatImpactColor: PALETTE_HEX.ember,
      claimLineFrom: () => ({
        x: this.wrenContainer.x,
        y: this.wrenContainer.y - 112,
      }),
      claimLineColor: PALETTE_HEX.ember,
      // Mixed-case command golems enforce case — the CAPITALIZED tail misses
      // unless typed with Shift, so Gregor's lesson ("Lowercase moves them.
      // CAPITALS command them.") is a real mid-word demand, not a VFX gate.
      caseSensitive: isCapitalized,
      outline: true,
      isWaveActive: () => this.waveActive,
      onTargetAttached: (t) => this.activeTargets.push(t),
      onTargetDetached: (t) => {
        const idx = this.activeTargets.indexOf(t);
        if (idx >= 0) this.activeTargets.splice(idx, 1);
      },
      onDefeated: () => playChime(),
      onReachWren: (self) => {
        // Golem retreats and tries again (no candle system in the Forge).
        playBodyContactCue(this, self.container, this.wrenContainer, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          sourceOffsetY: -86,
          targetOffsetY: -108,
          sourceRadius: 32,
          targetRadius: 36,
        });
        if (!reducedMotion(this)) this.cameras.main.shake(180, 0.004);
        playWrenHurt(this.wrenSprite, { knockX: 0 });
        playDamageThud();
        flashDamageVignette(this);
      },
      onComplete: (mods, self) =>
        this.onGolemComplete(self, sprite, isCapitalized, mods),
    });
  }

  /** Apply the Forge consequence after a player completes a golem's word. The
   *  shared MovingWordEnemy has already felled this golem and chimed; here we add
   *  the realm flourish, keyed on how the word was claimed:
   *   - Alt → chain-spark to the nearest live golem.
   *   - Shift, OR a mixed-case command finished with its required mid-word Shift
   *     (`isCapitalized` — the claim captured no Shift but finishing it demanded
   *     one) → the "command lands" flash (Gregor's lesson: CAPITALS command).
   *   - a plain lowercase nudge → the defeat alone. */
  private onGolemComplete(
    self: MovingWordEnemy,
    sprite: Phaser.GameObjects.Image,
    isCapitalized: boolean,
    mods: ClaimMods,
  ): void {
    if (mods.alt) {
      this.chainSpark(self);
    } else if (mods.spell || isCapitalized) {
      this.commandEffect(sprite);
    }
  }

  /** Alt-spell variant: chain spark. The Alt-claimed golem is already defeated by
   *  the shared enemy; the spark arcs to the nearest live golem and fells it too.
   *  If no other golems are alive, the spell is still a defeat — just no arc. */
  private chainSpark(self: MovingWordEnemy): void {
    // Spend the Soul this chain was armed against (canCast was checked when the
    // Alt-claim landed). The guard in spendSoul makes a stale arm a no-op.
    // spellCost folds in soul-thrift (bellows-hammer) so arm + spend agree.
    this.typingInput.getStats().spendSoul(this.spellCost);
    this.band.showNotice("Chain-spark fires.", {
      label: "spell",
      durationMs: 1300,
    });
    playSparkZap();
    const nearest = this.findNearestLiveGolem(self);
    if (!nearest) return;
    playChainSpark(
      this,
      self.container.x,
      self.restY - 80,
      nearest.container.x,
      nearest.restY - 80,
      PALETTE_HEX.brass,
    );
    // Brief delay before the chain target falls — gives the arc time to
    // visually land before the second defeat fires its own burst.
    this.time.delayedCall(140, () => {
      if (nearest.isDefeated()) return;
      playBodyImpact(this, nearest.container, {
        kind: "ember",
        color: PALETTE_HEX.brass,
        offsetY: -82,
        depth: 63,
        ringRadius: 42,
        count: 10,
        durationMs: 380,
      });
      nearest.defeat();
    });
  }

  private findNearestLiveGolem(
    from: MovingWordEnemy,
  ): MovingWordEnemy | null {
    let best: MovingWordEnemy | null = null;
    let bestDist = Infinity;
    for (const g of this.golems) {
      if (g === from || g.isDefeated()) continue;
      const dx = g.container.x - from.container.x;
      const dy = g.container.y - from.container.y;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best;
  }

  /** Flash a golem sprite brass — the "command landed" tell (replaces the old
   *  eye-brighten now that golems are painted sprites). `persist` leaves the tint
   *  on (the boss stays commanded through phase 2); otherwise it clears shortly. */
  private flashGolemCommanded(
    sprite: Phaser.GameObjects.Image,
    persist = false,
  ): void {
    sprite.setTint(PALETTE_HEX.brass);
    if (!persist) this.time.delayedCall(220, () => restoreSceneActorLighting(sprite));
  }

  /** Visual "command" effect when the player uses Shift on a golem — the camera
   *  flash and the golem flaring brass before the body falls. */
  private commandEffect(sprite: Phaser.GameObjects.Image): void {
    if (!reducedFlashes(this)) this.cameras.main.flash(180, 200, 140, 20);
    this.flashGolemCommanded(sprite);
  }

  /** Visual effect for tutorial golem head-turn. */
  private golemTurnHead(golem: StaticGolem): void {
    this.tweens.add({
      targets: golem.container,
      x: golem.container.x - 20,
      duration: 200,
      yoyo: true,
      ease: "Sine.easeInOut",
    });
  }

  /** Visual effect for full-command response. */
  private golemCommandFlash(golem: StaticGolem): void {
    if (!reducedFlashes(this)) this.cameras.main.flash(200, 200, 140, 20);
    this.flashGolemCommanded(golem.sprite);
    this.tweens.add({
      targets: golem.container,
      scaleX: 1.15,
      scaleY: 1.15,
      duration: 200,
      yoyo: true,
      ease: "Sine.easeOut",
    });
  }

  // ─── Wave-clear watcher ───────────────────────────────────────────────────────

  /**
   * Poll every 300 ms until all golems in `this.golems` are defeated,
   * then call `onClear`.
   */
  private watchForWaveClear(onClear: () => void): void {
    const check = (): void => {
      if (this.golems.length > 0 && this.golems.every((g) => g.isDefeated())) {
        this.waveActive = false;
        onClear();
      } else if (this.waveActive || this.golems.some((g) => !g.isDefeated())) {
        this.time.delayedCall(300, check);
      }
    };
    this.time.delayedCall(300, check);
  }

  // ─── Passage chain ────────────────────────────────────────────────────────────

  private forgePassageWordPosition(
    owner: ForgePassageOwner,
    word: string,
  ): { x: number; y: number } {
    const width = this.scale.width;
    const height = this.scale.height;
    const fallback = { x: width / 2, y: height - 340 };
    const long = word.length > 16;
    let body: Phaser.GameObjects.Container | Phaser.GameObjects.Image | null | undefined;
    let sourceOffsetY = -56;
    let side = 1;
    let lift = long ? 116 : 102;

    if (owner === "forn") {
      body = this.fornSprite;
      sourceOffsetY = -128;
      side = 1;
      lift = 92;
    } else if (owner === "apprentices") {
      body = this.apprenticeCue;
      sourceOffsetY = -68;
      side = -1;
    } else if (owner === "peaceful-order") {
      body = this.standDownCue;
      sourceOffsetY = -54;
      side = 1;
    } else {
      return fallback;
    }

    if (!body?.scene) return fallback;

    const lateral = long ? 220 : 180;
    const xInset = long ? 420 : 300;
    const actorClearanceY = owner === "forn"
      ? Math.min(this.wrenContainer.y - 300, body.y - FORN_SPRITE_HEIGHT - 64)
      : this.wrenContainer.y - 300;
    return {
      x: Phaser.Math.Clamp(body.x + side * lateral, xInset, width - xInset),
      y: Math.min(actorClearanceY,
        Phaser.Math.Clamp(body.y + sourceOffsetY - lift, 280, height - 430)),
    };
  }

  private forgeChoiceWordPosition(
    body: Phaser.GameObjects.Container | Phaser.GameObjects.Image | null | undefined,
    sourceOffsetY: number,
    word: string,
    opts: { side?: "left" | "right"; long?: boolean; lift?: number } = {},
  ): { x: number; y: number } {
    const width = this.scale.width;
    const height = this.scale.height;
    if (!body?.scene) return { x: width / 2, y: height - 340 };

    const long = opts.long ?? word.length > 16;
    const side =
      opts.side === "left" ? -1 : opts.side === "right" ? 1 : body.x < width / 2 ? 1 : -1;
    const lateral = long ? 220 : 180;
    const xInset = long ? 420 : 300;
    const lift = opts.lift ?? (long ? 116 : 102);

    return {
      x: Phaser.Math.Clamp(body.x + side * lateral, xInset, width - xInset),
      y: Phaser.Math.Clamp(body.y + sourceOffsetY - lift, 280, height - 430),
    };
  }

  /** Each choice sits above its speaker, clear of all three silhouettes. */
  private forgeForkWordPosition(owner: "forn" | "apprentices"): { x: number; y: number } {
    return {
      x: this.scale.width * (owner === "forn" ? 0.26 : 0.74),
      y: Math.min(440, this.scale.height - 620),
    };
  }

  /** The painted nozzle is 147px right and 80px above the foot of the
   * bellows. The blast escapes there; the second phrase closes the seam. */
  private workBellows(seal: boolean): void {
    const station = this.bellowsWorkstation;
    if (!station?.scene) return;
    const x = seal ? 6 : 147;
    const y = FOUNDRY_GROUND_Y - station.y - (seal ? 86 : 80);
    // Keep the light on the stitched leather while the heating iron settles.
    if (!seal && !reducedMotion(this)) {
      const pump = { stroke: 0 };
      const wren = this.wrenSprite;
      this.tweens.add({
        targets: pump, stroke: 1, duration: 245, yoyo: true, ease: "Sine.easeInOut",
        onUpdate: () => {
          if (!station.scene) return;
          station.scaleY = 1 - .065 * pump.stroke;
          if (wren?.scene && wren.texture.key === "wren-press") wren.scaleY = (268 / wren.height) * station.scaleY;
        },
      });
    }
    const glow = addSoftLocalLight(this, seal ? 34 : 92, seal ? 95 : 74, 0xff872f, reducedFlashes(this) ? .18 : .5)
      .setPosition(x, y);
    const spill = addSoftLocalLight(this, 265, 44, 0xff9633, .27).setPosition(x + 22, y + (seal ? 87 : 81));
    station.add([spill, glow]);
    this.tweens.add({ targets: [glow, spill], alpha: 0, delay: 155, duration: 830, ease: "Sine.easeInOut",
      onComplete: () => { glow.destroy(); spill.destroy(); } });
    if (reducedMotion(this) || reducedFlashes(this)) return;
    for (let i = 0; i < 11; i++) {
      const start = seal ? x + Math.sin(i * .7) * 5 : x;
      const dy = (i * 13 % 47) - 26;
      const spark = this.add.graphics().setPosition(start, y + (seal ? 31 - i * 6.2 : 0));
      spark.lineStyle(1.7, i % 3 ? 0xffab32 : 0xffedc0, .94).lineBetween(0, 0, seal ? -2 : -8, 2);
      station.add(spark);
      this.tweens.add({ targets: spark, x: start + (seal ? 18 : 58 + i * 6),
        y: y + dy - (seal ? 26 : 8), alpha: 0, duration: 350 + i * 31, delay: i * 19,
        ease: "Quad.easeOut", onComplete: () => spark.destroy() });
    }
  }

  /** Locations of the handle and bottom stitch in the trimmed painting.
   * The third phrase leaves both hands free for the existing hammer transfer. */
  private stageBellowsWork(step: number, immediate: boolean): void {
    const actor = this.wrenContainer;
    if (!actor?.scene || !this.bellowsWorkstation?.scene) return;
    this.tweens.killTweensOf(actor);
    const x = this.bellowsWorkstation.x + (step === 0 ? -190 : step === 1 ? -83 : -135);
    const pose = () => {
      if (!this.wrenSprite?.scene || this.keepsakeSprite?.scene) return;
      actor.x = x;
      setWrenPose(this.wrenSprite, step === 0 ? "press" : step === 1 ? "duck" : "listen", step === 2);
    };
    if (immediate || reducedMotion(this) || Math.abs(actor.x - x) < 4) { pose(); return; }
    setWrenPose(this.wrenSprite, "walk", x < actor.x);
    this.tweens.add({ targets: actor, x, duration: 255, ease: "Sine.easeInOut", onComplete: pose });
  }

  private approachForgeWork(x: number): void {
    const actor = this.wrenContainer;
    if (!actor?.scene) return;
    this.tweens.killTweensOf(actor);
    if (reducedMotion(this)) { actor.x = x; return; }
    setWrenPose(this.wrenSprite, "walk", x < actor.x);
    this.tweens.add({
      targets: actor, x, duration: 520, ease: "Sine.easeInOut",
      onComplete: () => { if (this.wrenSprite?.scene) setWrenPose(this.wrenSprite, "front"); },
    });
  }

  /** The same painted keepsake moves from its maker into Wren's hands. This
   * flourish never gates Continue or owns reward/save progression. */
  private showForgeKeepsake(id: string, fromX: number, restored = false): void {
    const icon = satchelIconFor(id);
    if (!icon || !this.textures.exists(icon.key)) return;
    // Forn's phrase has already put this same hammer in Wren's hands. Keep it
    // through the final repair phrase and reward card rather than handing it twice.
    if (this.keepsakeSprite?.scene && this.keepsakeSprite.texture.key === icon.key) return;
    this.clearForgeKeepsake();
    const hand = { x: 42, y: -68 };
    const end = { x: this.wrenContainer.x + hand.x, y: this.wrenContainer.y + hand.y };
    const immediate = restored || reducedMotion(this);
    const item = this.add.image(immediate ? end.x : fromX,
      immediate ? end.y : FOUNDRY_GROUND_Y - 190, icon.key).setDepth(61);
    item.setOrigin(0.5, id === "golem-heart" ? 0.5 : 0.75);
    item.setScale((id === "golem-heart" ? 46 : 58) / Math.max(item.width, item.height));
    this.keepsakeSprite = item;
    applySceneActorLighting(this, item);
    const settle = (): void => {
      if (!item.scene || this.keepsakeSprite !== item) return;
      attachWrenHeldProp(this, this.wrenContainer, this.wrenSprite, item, hand);
    };
    if (immediate) { settle(); return; }
    this.tweens.add({ targets: item, ...end, duration: 650,
      ease: "Sine.easeInOut", onComplete: settle });
  }

  private clearForgeKeepsake(): void {
    const item = this.keepsakeSprite;
    this.keepsakeSprite = undefined;
    if (!item?.scene) return;
    this.tweens.killTweensOf(item);
    item.destroy();
  }

  private runPassageChain(
    passages: string[],
    narratorLines: string[],
    onDone: () => void,
    owner: ForgePassageOwner = "forn",
    trueNameSeal?: Phaser.GameObjects.Container,
    checkpointStep?: ForgeStep,
  ): void {
    const resume = checkpointStep ? this.savedStageData(checkpointStep) : {};
    let step = forgePassageIndex(resume.index, passages.length);
    let resumeReading = resume.reading === true;
    if (checkpointStep && this.resumeCheckpoint?.step === checkpointStep) this.resumeCheckpoint = null;
    // The gift phrase owns the Hammer's visual transfer. Restore its settled
    // hand position during its acknowledgment and all following repair beats.
    if (owner === "forn" && (step > 2 || (step === 2 && resumeReading))) {
      this.showFornEmptyHands();
      this.showForgeKeepsake("bellows-hammer", 300, true);
    }
    if (!resumeReading && step > 0) {
      const previousResponse = narratorLines[step - 1] ?? "";
      if (previousResponse) this.setNarrator(previousResponse);
    }

    const advance = (): void => {
      if (step >= passages.length) {
        onDone();
        return;
      }
      if (owner === "forn" && this.bellowsWorkstation?.scene && step <= 2 && !this.keepsakeSprite?.scene) {
        this.stageBellowsWork(step, resumeReading || resume.index === step);
      }
      if (resumeReading) {
        resumeReading = false;
        const line = narratorLines[step] ?? "";
        if (line) {
          this.setNarrator(line);
          this.band.setObjective("Phrase complete. Press Enter or Space to continue.");
          this.readThen(() => { step++; advance(); });
        } else { step++; advance(); }
        return;
      }
      if (checkpointStep) this.checkpoint(checkpointStep, { index: step, reading: false });
      const word = passages[step];
      // Skip empty narrator-only steps
      if (!word) {
        step++;
        advance();
        return;
      }
      this.band.setObjective(`Type the shown phrase (${step + 1}/${passages.length}), including spaces and punctuation.`);
      let trueNameAnchor: WordBodyAnchorHandle | null = null;
      const releaseTrueNameAnchor = (): void => {
        trueNameAnchor?.destroy();
        trueNameAnchor = null;
      };
      const pos = trueNameSeal
        ? { x: trueNameSeal.x, y: Math.min(trueNameSeal.y - 118, this.wrenContainer.y - 300) }
        : owner === "forn" && step < 2 && this.bellowsWorkstation?.scene
          ? { x: this.bellowsWorkstation.x, y: FOUNDRY_GROUND_Y - 350 }
          : this.forgePassageWordPosition(owner, word);
      const opts: TextWordTargetOptions = {
        scene: this,
        word,
        x: pos.x,
        y: pos.y,
        fontSize: 36,
        burstColor: trueNameSeal ? PALETTE_HEX.ember : undefined,
        onClaim: () => {
          // The settled palm stays on the carried handle during the remaining
          // repair phrase; a walk/cast texture would move that hand away.
          if (!this.keepsakeSprite?.scene) playWrenFocus(this.wrenSprite);
          if (!trueNameSeal?.scene) return;
          playClaimLine(
            this,
            this.wrenContainer.x,
            this.wrenContainer.y - 112,
            trueNameSeal.x,
            trueNameSeal.y - 8,
            { color: PALETTE_HEX.ember, depth: 58 },
          );
          playActorAttention(this, trueNameSeal, {
            tint: PALETTE_HEX.ember,
            scale: 1.024,
            durationMs: 180,
          });
        },
        onAdvance: () => {
          if (!trueNameSeal?.scene) return;
          playBodyTypePulse(this, trueNameSeal, {
            kind: "ember",
            color: PALETTE_HEX.ember,
            offsetY: -8,
            depth: 58,
            ringRadius: 24,
          });
        },
        onSettled: () => {
          const line = narratorLines[step] ?? "";
          if (checkpointStep) {
            this.checkpoint(checkpointStep, { index: line ? step : step + 1, reading: !!line });
            // A reload may precede the250ms autosave and320ms visual exit.
            // Queue local durability now; existing save errors remain available
            // through the store, and input never waits for optional cloud work.
            void this.store.flush().catch(() => {});
          }
        },
        onComplete: () => {
          releaseTrueNameAnchor();
          if (checkpointStep === "forn" && step === 0) this.soundscape?.cue("forge-flame");
          else if (checkpointStep === "forn" && step === 1) this.soundscape?.cue("forge-gear");
          else if (checkpointStep === "cabal" && step === 0) this.soundscape?.cue("forge-wheel");
          if (!this.keepsakeSprite?.scene) playWrenAction(this.wrenSprite, {
            faceLeft: owner === "forn" ? step >= 2 : owner === "apprentices" ? false : undefined,
            cast: !!trueNameSeal,
          });
          if (owner === "forn" && step < 2 && this.bellowsWorkstation?.scene) this.workBellows(step === 1);
          if (trueNameSeal?.scene) {
            playBodyImpact(this, trueNameSeal, {
              kind: "ember",
              color: PALETTE_HEX.ember,
              offsetY: -8,
              depth: 58,
              ringRadius: 54,
              count: 12,
            });
          } else if (owner === "forn") {
            playActorAttention(this, this.fornSprite, {
              tint: PALETTE_HEX.ember,
            });
          }
          const line = narratorLines[step] ?? "";
          if (checkpointStep) this.checkpoint(checkpointStep, { index: line ? step : step + 1, reading: !!line });
          step++;
          this.clearActiveTargets();
          if (owner === "forn" && word === FORN_PASSAGES[2]) {
            this.showFornEmptyHands();
            // The painted hammer is in his screen-left glove, 100px left of his anchor.
            this.showForgeKeepsake("bellows-hammer", 300);
          }
          if (line) {
            this.setNarrator(line);
            this.band.setObjective("Phrase complete. Press Enter or Space to continue.");
            this.readThen(advance);
          } else {
            this.time.delayedCall(400, advance);
          }
        },
      };
      let target: TextWordTarget;
      if (trueNameSeal) {
        target = this.makeWord(opts);
      } else if (owner === "forn" && step < 2 && this.bellowsWorkstation?.scene) {
        target = this.makeForgeChoiceWord(this.bellowsWorkstation, opts, {
          sourceOffsetX: step === 0 ? -125 : 6,
          sourceOffsetY: step === 0 ? -168 : -84,
        });
      } else if (owner === "apprentices") {
        target = this.makeForgeChoiceWord(this.apprenticeCue, opts, {
          sourceOffsetY: -68,
        });
      } else if (owner === "peaceful-order") {
        target = this.makeForgeChoiceWord(this.standDownCue, opts, {
          color: PALETTE_HEX.brass,
          sourceOffsetY: -54,
        });
      } else if (owner === "none") {
        target = this.makeWord(opts);
      } else {
        target = this.makeFornWord(opts);
      }
      if (trueNameSeal?.scene) {
        trueNameAnchor = attachWordBodyAnchor(
          this,
          trueNameSeal,
          () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
          {
            color: PALETTE_HEX.ember,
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

  private catwalkCueX(idx: number): number {
    return this.scale.width / 2 + (idx - 1) * 260;
  }

  private catwalkEntranceWrenX(): number {
    return this.catwalkCueX(0) - 178;
  }

  private catwalkWrenX(idx: number): number {
    const cueX = this.catwalkCueX(idx);
    if (idx === 0) return cueX + 112;
    if (idx === 2) return cueX - 112;
    return cueX;
  }

  private catwalkWordPosition(idx: number): { x: number; y: number } {
    const cueX = this.catwalkCueX(idx);
    if (idx === 0) return { x: cueX - 28, y: CATWALK_Y - 78 };
    if (idx === 1) return { x: cueX + 128, y: CATWALK_Y - 124 };
    return { x: cueX + 74, y: CATWALK_Y - 92 };
  }

  private walkWrenAlongCatwalk(x: number, onComplete?: () => void): void {
    if (!this.wrenContainer?.scene) {
      onComplete?.();
      return;
    }
    const distance = Math.abs(this.wrenContainer.x - x);
    if (distance < 4) {
      onComplete?.();
      return;
    }
    playActorAttention(this, this.wrenContainer, {
      scale: 1.012,
      durationMs: 220,
    });
    this.tweens.killTweensOf(this.wrenContainer);
    this.wrenContainer.setAlpha(1).setY(CATWALK_SURFACE_Y);
    if (reducedMotion(this)) {
      this.wrenContainer.x = x;
      onComplete?.();
      return;
    }
    this.tweens.add({
      targets: this.wrenContainer,
      x,
      duration: Phaser.Math.Clamp(distance * 2.2, 280, 620),
      ease: "Sine.easeInOut",
      onComplete: () => {
        addIdleBreath(this, this.wrenContainer, { dy: -3, durationMs: 1900 });
        onComplete?.();
      },
    });
  }

  /** Stage the written descent so the first foundry-floor wave starts where Wren is. */
  private descendWrenToFoundry(onComplete: () => void): void {
    if (!this.wrenContainer?.scene) {
      onComplete();
      return;
    }

    const start = { x: this.wrenContainer.x, y: this.wrenContainer.y };
    const route = this.drawFoundryDescentRoute(start);
    const steps = [
      { x: start.x + 118, y: start.y + 90 },
      { x: start.x + 38, y: start.y + 210 },
      { x: this.scale.width / 2, y: FOUNDRY_GROUND_Y },
    ];

    this.tweens.add({
      targets: route,
      alpha: 0.82,
      duration: 220,
      ease: "Sine.easeOut",
    });
    this.tweens.killTweensOf(this.wrenContainer);

    const walkStep = (idx: number): void => {
      const next = steps[idx];
      setWrenPose(this.wrenSprite, "walk", next.x < this.wrenContainer.x);
      this.tweens.add({
        targets: this.wrenContainer,
        x: next.x,
        y: next.y,
        duration: idx === steps.length - 1 ? 500 : 360,
        ease: "Sine.easeInOut",
        onComplete: () => {
          if (idx < steps.length - 1) {
            playClack();
            walkStep(idx + 1);
            return;
          }
          this.swapWrenFootingToFoundry();
          setWrenPose(this.wrenSprite, "front");
          playClack();
          playBodyImpact(this, this.wrenContainer, {
            kind: "ember",
            color: PALETTE_HEX.ember,
            offsetY: -6,
            depth: 44,
            ringRadius: 34,
            count: 7,
            durationMs: 360,
          });
          addIdleBreath(this, this.wrenContainer, { dy: -4, durationMs: 2200 });
          this.tweens.add({
            targets: route,
            alpha: 0,
            duration: 280,
            delay: 180,
            ease: "Sine.easeIn",
            onComplete: () => route.destroy(),
          });
          onComplete();
        },
      });
    };

    walkStep(0);
  }

  /** A temporary set of low steel steps carries the catwalk into the foreground foundry. */
  private drawFoundryDescentRoute(start: { x: number; y: number }): Phaser.GameObjects.Container {
    const c = this.add.container(0, 0).setDepth(2).setAlpha(0);
    const g = this.add.graphics();
    const steps = [
      { x: start.x + 118, y: start.y + 96, width: 116 },
      { x: start.x + 38, y: start.y + 216, width: 126 },
      { x: this.scale.width / 2, y: FOUNDRY_GROUND_Y + 2, width: 148 },
    ];

    g.lineStyle(3, 0x2b1a12, 0.68);
    for (let i = 0; i < steps.length - 1; i += 1) {
      g.lineBetween(steps[i].x, steps[i].y + 5, steps[i + 1].x, steps[i + 1].y + 5);
    }
    for (const step of steps) {
      g.fillStyle(0x100b09, 0.76);
      g.fillRoundedRect(step.x - step.width / 2, step.y - 8, step.width, 16, 4);
      g.lineStyle(2, 0x725238, 0.42);
      g.lineBetween(step.x - step.width / 2 + 8, step.y - 5, step.x + step.width / 2 - 8, step.y - 5);
      g.lineStyle(1, PALETTE_HEX.ember, 0.24);
      g.lineBetween(step.x - step.width / 2 + 16, step.y + 2, step.x + step.width / 2 - 16, step.y + 2);
      g.fillStyle(PALETTE_HEX.ember, 0.28);
      g.fillCircle(step.x - step.width / 2 + 14, step.y + 1, 2.4);
      g.fillCircle(step.x + step.width / 2 - 14, step.y + 1, 2.4);
    }
    c.add(g);
    return c;
  }

  private swapWrenFootingToFoundry(): void {
    this.wrenFootLock?.destroy();
    this.wrenFootLock = this.makeFoundryFootLock();
    this.wrenContainer.add(this.wrenFootLock);
  }

  private resetWrenToFront(): void {
    if (!this.wrenSprite?.scene) return;
    this.tweens.killTweensOf(this.wrenSprite);
    setWrenPose(this.wrenSprite, "front");
    this.wrenSprite.x = 0;
    this.wrenSprite.y = 0;
  }

  private showCatwalkCue(idx: number, x: number): void {
    if (this.catwalkCue?.scene && this.catwalkCueIndex === idx) return;
    this.dismissCatwalkCue(false);
    const cue =
      idx === 0
        ? this.drawLooseGrateCue(x)
        : idx === 1
          ? this.drawSteamPipeCue(x)
          : this.drawRailGripCue(x);
    this.catwalkCue = cue;
    this.catwalkCueIndex = idx;
    this.tweens.add({
      targets: cue,
      alpha: 0.86,
      y: cue.y - 5,
      duration: 320,
      ease: "Sine.easeOut",
    });
  }

  private drawLooseGrateCue(x: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, CATWALK_Y + 10).setDepth(-2).setAlpha(0);
    const g = this.add.graphics();
    const fillPoly = (points: Array<{ x: number; y: number }>, color: number, alpha: number): void => {
      g.fillStyle(color, alpha);
      g.beginPath();
      g.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) g.lineTo(point.x, point.y);
      g.closePath();
      g.fillPath();
    };
    const strokePoly = (points: Array<{ x: number; y: number }>, color: number, alpha: number, width: number): void => {
      g.lineStyle(width, color, alpha);
      g.beginPath();
      g.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) g.lineTo(point.x, point.y);
      g.closePath();
      g.strokePath();
    };

    g.fillStyle(0x070504, 0.52);
    g.fillEllipse(2, 27, 218, 24);
    fillPoly(
      [
        { x: -103, y: -10 },
        { x: -70, y: -25 },
        { x: 75, y: -28 },
        { x: 105, y: -9 },
        { x: 86, y: 23 },
        { x: -88, y: 23 },
      ],
      0x080605,
      0.82,
    );
    g.fillStyle(PALETTE_HEX.ember, 0.07);
    g.fillEllipse(20, 14, 142, 14);

    const slats: Array<Array<{ x: number; y: number }>> = [
      [
        { x: -98, y: -13 },
        { x: -68, y: -24 },
        { x: -61, y: 20 },
        { x: -93, y: 20 },
      ],
      [
        { x: -59, y: -24 },
        { x: -24, y: -27 },
        { x: -22, y: 19 },
        { x: -53, y: 22 },
      ],
      [
        { x: -14, y: -26 },
        { x: 19, y: -25 },
        { x: 17, y: 18 },
        { x: -16, y: 21 },
      ],
      [
        { x: 29, y: -25 },
        { x: 59, y: -27 },
        { x: 56, y: 18 },
        { x: 25, y: 19 },
      ],
      [
        { x: 67, y: -26 },
        { x: 93, y: -15 },
        { x: 84, y: 19 },
        { x: 63, y: 18 },
      ],
    ];
    for (const slat of slats) {
      fillPoly(slat, 0x1b130f, 0.98);
      strokePoly(slat, 0x5e432c, 0.24, 1.4);
    }

    g.lineStyle(3, 0x120d0a, 0.88);
    for (const gx of [-64, -23, 18, 59]) {
      g.lineBetween(gx, -22, gx + 4, 20);
    }
    g.lineStyle(1.5, 0x8f6844, 0.2);
    g.lineBetween(-88, -9, 86, -17);
    g.lineBetween(-88, 15, 77, 11);
    g.lineStyle(1.5, PALETTE_HEX.ember, 0.16);
    g.lineBetween(-74, 21, 78, 19);

    const liftedCorner = [
      { x: 56, y: -26 },
      { x: 103, y: -43 },
      { x: 93, y: -24 },
      { x: 63, y: -15 },
    ];
    fillPoly(liftedCorner, 0x241811, 0.98);
    strokePoly(liftedCorner, 0x705033, 0.3, 1.5);
    g.lineStyle(1.5, 0xd99a5a, 0.16);
    g.lineBetween(62, -29, 98, -41);
    g.lineStyle(2, 0x0d0907, 0.66);
    g.lineBetween(63, -15, 92, -24);

    g.fillStyle(0x9b7048, 0.38);
    for (const bolt of [
      { x: -82, y: -5, r: 2.6 },
      { x: -45, y: 11, r: 2.2 },
      { x: -4, y: -8, r: 2.1 },
      { x: 36, y: 8, r: 2.1 },
      { x: 72, y: -7, r: 2.4 },
    ]) {
      g.fillCircle(bolt.x, bolt.y, bolt.r);
      g.fillStyle(0x140d08, 0.45);
      g.fillCircle(bolt.x + 1, bolt.y + 1, bolt.r * 0.45);
      g.fillStyle(0x9b7048, 0.38);
    }

    g.fillStyle(0x070504, 0.18);
    g.fillEllipse(-40, 2, 44, 10);
    g.fillEllipse(36, -3, 52, 9);
    g.fillStyle(0xb78356, 0.13);
    g.fillEllipse(-62, -15, 32, 5);
    g.fillEllipse(54, 15, 38, 5);

    g.lineStyle(1.5, PALETTE_HEX.ember, 0.16);
    g.lineBetween(102, -38, 116, -44);
    g.lineBetween(100, -31, 117, -30);
    c.add(g);
    this.tweens.add({
      targets: c,
      rotation: { from: -0.01, to: 0.012 },
      duration: 540,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    return c;
  }

  private drawSteamPipeCue(x: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, CATWALK_Y - 36).setDepth(-2).setAlpha(0);
    const pipe = this.add.graphics();
    // Bring the overhead section above Wren's lowered hood. The bottom of
    // the cross pipe settles at 287, the crouched head at 304.
    pipe.y = -37;
    // The right elbow returns into a riser bolted onto the actual catwalk.
    // The entrance lifts this container 5px, so place its foot at the
    // settled deck height used by Wren and the painted catwalk.
    const footY = CATWALK_SURFACE_Y - (c.y - 5) - pipe.y;
    pipe.lineStyle(20, 0x090706, 0.46);
    pipe.lineBetween(126, -84, 126, footY - 6);
    pipe.lineStyle(14, 0x1a1411, 0.96);
    pipe.lineBetween(126, -84, 126, footY - 6);
    pipe.lineStyle(4, 0x6f5338, 0.68);
    pipe.lineBetween(121, -78, 121, footY - 8);
    pipe.fillStyle(0x17100d, 1);
    pipe.fillRoundedRect(110, footY - 7, 32, 7, 2);
    pipe.lineStyle(1.5, 0x76573b, 0.6);
    pipe.lineBetween(112, footY - 7, 140, footY - 7);
    pipe.fillStyle(0x8b6843, 0.72);
    pipe.fillCircle(115, footY - 4, 1.8);
    pipe.fillCircle(137, footY - 4, 1.8);
    pipe.fillStyle(0x060403, 0.32);
    pipe.fillEllipse(98, footY - 3, 126, 13);
    pipe.lineStyle(18, 0x090706, 0.46);
    pipe.lineBetween(-142, -86, 124, -86);
    pipe.lineStyle(14, 0x1a1411, 0.96);
    pipe.lineBetween(-140, -84, 126, -84);
    pipe.lineStyle(5, 0x6f5338, 0.68);
    pipe.lineBetween(-132, -92, 118, -92);
    pipe.fillStyle(0x2a211b, 1);
    pipe.fillRoundedRect(54, -102, 62, 33, 7);
    pipe.fillStyle(0x0d0907, 0.94);
    pipe.fillRoundedRect(70, -78, 38, 19, 6);
    pipe.lineStyle(3, 0x8b6843, 0.55);
    pipe.strokeRoundedRect(54, -102, 62, 33, 7);
    pipe.fillStyle(PALETTE_HEX.ember, 0.18);
    pipe.fillEllipse(88, -62, 66, 13);
    pipe.lineStyle(2, 0xf0c074, 0.42);
    pipe.strokeEllipse(88, -68, 42, 18);
    pipe.fillStyle(0xe0a15d, 0.34);
    pipe.fillCircle(88, -68, 3.5);
    pipe.fillCircle(105, -75, 2.4);
    pipe.lineStyle(2, PALETTE_HEX.ember, 0.28);
    pipe.lineBetween(63, -112, 45, -119);
    pipe.lineBetween(110, -111, 125, -119);
    c.add(pipe);

    const steam = this.add.graphics().setPosition(0, pipe.y);
    // Keep the jet as loose vapor strokes instead of a filled column; a solid
    // oval reads like selection UI against the painted forge.
    steam.lineStyle(5, 0xf3dfbd, 0.18);
    steam.lineBetween(82, -62, 68, 18);
    steam.lineBetween(98, -63, 92, 31);
    steam.lineBetween(113, -62, 126, 20);
    steam.lineStyle(2, 0xf5d195, 0.3);
    steam.lineBetween(74, -51, 56, -28);
    steam.lineBetween(122, -49, 142, -31);
    steam.lineBetween(71, 8, 46, 20);
    steam.lineBetween(122, 9, 148, 21);
    steam.fillStyle(0xf3dfbd, 0.12);
    steam.fillEllipse(86, -41, 42, 16);
    steam.fillEllipse(109, -17, 52, 18);
    steam.fillEllipse(78, 9, 40, 15);
    steam.fillEllipse(121, 24, 45, 14);
    steam.fillStyle(0xffffff, 0.09);
    steam.fillEllipse(95, -56, 26, 10);
    steam.fillEllipse(96, 31, 36, 12);
    c.add(steam);

    const deckCue = this.add.graphics();
    deckCue.fillStyle(0x140c08, 0.6);
    deckCue.fillRoundedRect(52, 42, 90, 13, 5);
    deckCue.lineStyle(2, 0x7d6043, 0.36);
    deckCue.strokeRoundedRect(52, 42, 90, 13, 5);
    deckCue.fillStyle(PALETTE_HEX.ember, 0.3);
    deckCue.fillCircle(69, 48, 2.8);
    deckCue.fillCircle(125, 48, 2.8);
    c.add(deckCue);

    decorativeTween(this, this.tweens.add({
      targets: steam,
      x: { from: -4, to: 5 },
      y: pipe.y - 8,
      alpha: 0.64,
      duration: 680,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    }));
    return c;
  }

  private drawRailGripCue(x: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, CATWALK_Y - 6).setDepth(-2).setAlpha(0);
    const g = this.add.graphics();
    g.fillStyle(0x070504, 0.38);
    g.fillEllipse(2, 42, 218, 24);
    g.lineStyle(16, 0x090706, 0.44);
    g.lineBetween(-116, -54, 124, -43);
    g.lineStyle(12, 0x1a120d, 0.98);
    g.lineBetween(-112, -52, 126, -42);
    g.lineStyle(5, 0x6b5036, 0.82);
    g.lineBetween(-106, -58, 118, -48);
    g.lineStyle(3, 0xf0c074, 0.2);
    g.lineBetween(-76, -62, 16, -58);

    g.lineStyle(11, 0x140f0b, 0.98);
    g.lineBetween(-94, -52, -94, 32);
    g.lineBetween(94, -44, 94, 32);
    g.lineStyle(4, 0x5e4631, 0.75);
    g.lineBetween(-100, -48, -100, 26);
    g.lineBetween(88, -41, 88, 28);

    g.lineStyle(6, 0x2e2118, 0.84);
    g.lineBetween(-86, -16, 88, -8);
    g.lineStyle(2, 0x7e5d3b, 0.36);
    g.lineBetween(-82, -20, 84, -12);

    g.fillStyle(0x241810, 0.96);
    g.fillRoundedRect(48, -63, 60, 28, 6);
    g.lineStyle(3, 0x8a6541, 0.58);
    g.strokeRoundedRect(48, -63, 60, 28, 6);
    g.fillStyle(PALETTE_HEX.ember, 0.26);
    g.fillCircle(62, -49, 3.5);
    g.fillCircle(94, -47, 3.5);

    g.lineStyle(2, PALETTE_HEX.ember, 0.34);
    g.lineBetween(134, -60, 150, -66);
    g.lineBetween(132, -45, 153, -43);
    g.lineBetween(132, -30, 148, -24);
    g.fillStyle(PALETTE_HEX.ember, 0.17);
    g.fillEllipse(74, -48, 84, 18);
    c.add(g);
    this.tweens.add({
      targets: c,
      x: x + 7,
      rotation: { from: -0.006, to: 0.008 },
      duration: 115,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    return c;
  }

  private pulseCatwalkCue(completion: boolean): void {
    if (!this.catwalkCue?.scene) return;
    if (this.catwalkCueIndex === 1) {
      if (completion && !reducedMotion(this)) {
        const steam = addSoftLocalLight(this, 80, 35, 0xffebb9, .24).setPosition(87, -100);
        this.catwalkCue.add(steam);
        this.tweens.add({ targets: steam, x: 104, y: 0, alpha: 0, scaleX: 1.6, scaleY: 2.4,
          duration: 640, ease: "Sine.easeOut", onComplete: () => steam.destroy() });
      }
      return;
    }
    if (this.catwalkCueIndex === 2 && completion) this.tweens.killTweensOf(this.catwalkCue);
    playBodyImpact(this, this.catwalkCue, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      offsetY: completion ? -28 : -20,
      depth: 16,
      ringRadius: completion ? 42 : 26,
      count: completion ? 8 : 5,
      durationMs: completion ? 420 : 250,
    });
  }

  private dismissCatwalkCue(animate = true): void {
    this.releaseCatwalkCueWordAnchor();
    const cue = this.catwalkCue;
    if (!cue?.scene) {
      this.catwalkCue = null;
      this.catwalkCueIndex = null;
      return;
    }
    this.catwalkCue = null;
    this.catwalkCueIndex = null;
    this.tweens.killTweensOf(cue);
    for (const child of cue.list) this.tweens.killTweensOf(child);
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

  private attachCatwalkCueWordAnchor(idx: number, target: TextWordTarget): void {
    const cue = this.catwalkCue;
    if (!cue?.scene) return;
    this.releaseCatwalkCueWordAnchor();
    const sourceOffsetY = idx === 1 ? -54 : idx === 2 ? -50 : -8;
    this.catwalkCueWordAnchor = attachWordBodyAnchor(
      this,
      cue,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.ember,
        alpha: 0.14,
        depth: 7,
        sourceOffsetY,
        targetOffsetY: 24,
      },
    );
  }

  private releaseCatwalkCueWordAnchor(): void {
    this.catwalkCueWordAnchor?.destroy();
    this.catwalkCueWordAnchor = null;
  }

  // ─── Input ────────────────────────────────────────────────────────────────────

  private onKeyDown(event: KeyboardEvent): void {
    if (isPuristToggleKey(event)) {
      event.preventDefault();
      togglePuristMode(this, this.store);
      return;
    }
    if (event.ctrlKey || event.metaKey) return;
    if (this.chapterMenu?.handleKey(event)) return;
    if (this.reading.handleKey(event)) return;
    if (this.pendingChoice) { event.preventDefault(); return; }
    if (event.key === "Shift") {
      this.shiftHeld = true;
      return;
    }
    if (event.key === "Alt") {
      this.altHeld = true;
      // Browser default for Alt is to focus the menu bar — preventDefault
      // so Alt doesn't steal focus mid-spell.
      event.preventDefault();
      return;
    }
    const key = spellLetter(event);
    if (key.length === 1 || key === " ") {
      playClack();
    }
    if (key.length === 1) {
      this.shiftHeld = event.shiftKey;
      this.altHeld = event.altKey;
    }
    this.typingInput.handleChar(key, {
      // Shift stays free: capitalized command golems are caseSensitive, so
      // holding Shift is *required typing*, not a bonus — gating it on Soul
      // could soft-lock a required golem when the meter is empty.
      spell: this.shiftHeld,
      // Alt is the chain-spark (a 2-for-1 bonus), so it costs Soul. When the
      // meter is dry the Alt-claim falls through to a normal defeat — no chain,
      // never a block. spellCost folds in soul-thrift (bellows-hammer).
      alt: this.altHeld && this.typingInput.getStats().canCast(this.spellCost),
    });
  }

  private onKeyUp(event: KeyboardEvent): void {
    if (event.key === "Shift") this.shiftHeld = false;
    if (event.key === "Alt") this.altHeld = false;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  private setNarrator(text: string, speakerName: string | null = null): void {
    this.narration.sayRaw(text, { speakerName });
  }

  private attendSpeaker(speakerName: string | null): void {
    this.setBandSpeaker(speakerName);
    const speaker = speakerName === "Forn" ? this.fornSprite
      : speakerName === "Old Gregor" ? this.gregorSprite
      : speakerName === "Apprentice" ? this.apprenticeSprite : null;
    const memory = this.revisit ? this.bellowsWorkstation?.x ?? this.apprenticeCue?.x ?? this.revisitGolem?.x ?? null : null;
    listenToSpeaker(this.wrenSprite, speaker?.scene ? speaker.getWorldTransformMatrix().tx : memory);
    if (speaker?.scene) playActorAttention(this, speaker, {
      towardX: this.wrenContainer.x, lightFrom: "below", tint: PALETTE_HEX.ember,
    });
  }

  private setBandSpeaker(speakerName: string | null): void {
    if (!speakerName || speakerName === "Runa") {
      this.band.setPortrait("band-portrait-runa", "Runa");
    } else if (speakerName === "Forn") {
      this.band.setPortrait("forn", "Forn");
    } else if (speakerName === "Old Gregor") {
      this.band.setPortrait("forge-gregor", "Old Gregor");
    } else if (speakerName === "Apprentice") {
      this.ensureApprenticePortrait();
      this.band.setPortrait("forge-apprentice-portrait", "Apprentice");
    } else {
      this.band.setPortrait(undefined, speakerName);
    }
  }

  private pulseForgeWave(
    opts: { y?: number; ringWidth?: number; ringHeight?: number; count?: number } = {},
  ): void {
    playSceneEventPulse(this, {
      kind: "ember",
      color: 0xd6754a,
      x: this.scale.width / 2,
      y: FLOOR_Y - 90,
      ringWidth: 1100,
      ringHeight: 130,
      count: 14,
      alpha: 0.15,
      ...opts,
    });
  }

  // ─── Tier 4 relic helpers ───────────────────────────────────────────────────

  /** Surface that the satchel is doing something here — once, briefly. The old
   *  version flashed every relic's line in sequence (a flood with a full satchel);
   *  the persistent loadout bar now shows WHAT you carry, so this is a single quiet
   *  beat. A lone relic still gets its own line. Empty loadout passes straight through. */
  private announceCombatLoadout(onDone: () => void): void {
    const lines = this.combat.announcements;
    if (lines.length === 0) {
      onDone();
      return;
    }
    this.band.showNotice(
      lines.length === 1
        ? lines[0]!
        : "Your satchel stirs — its relics answer here.",
      { label: "satchel" },
    );
    this.time.delayedCall(1900, onDone);
  }

  /** Per-combat-wave relic procs: re-arm forgive-wave-miss, pre-bank Soul
   *  (soul-banked / king-aurland — a spell head-start), and mark the easiest
   *  golem (auto-ease). Call at each golem-wave start. */
  private beginCombatWave(): void {
    this.waveForgivenessReady =
      this.combat.perWaveProcs.includes("forgive-wave-miss");
    this.typingInput.getStats().bankSoulFraction(this.combat.soulBankedFraction);
    this.playSoulBankCue();
    this.applyAutoEase();
    this.applyCompanionTrip();
  }

  private playSoulBankCue(): void {
    if (this.combat.soulBankedFraction <= 0) return;
    const soulX = this.band.metersAnchor.x - 86;
    const soulY = this.band.metersAnchor.y + 22;
    playClaimLine(
      this,
      this.band.satchelAnchor.x + 58,
      this.band.bandTopY - 10,
      soulX,
      soulY,
      { color: PALETTE_HEX.brass, depth: 2001, durationMs: 360 },
    );
    playMeterPulse(this, {
      x: soulX,
      y: soulY,
      width: 220,
      height: 34,
      color: PALETTE_HEX.brass,
      depth: 2002,
      durationMs: 420,
    });
  }

  /** companion-trip (snow-fox-cub): a short while into each wave the fox darts in
   *  and trips the most-advanced golem (a stumble). No-op without the relic. */
  private applyCompanionTrip(): void {
    if (!this.combat.perWaveProcs.includes("companion-trip")) return;
    this.time.delayedCall(COMPANION_TRIP_DELAY_MS, () => {
      const tripped = tripMostAdvancedFoe(this, this.golems, {
        textureKey: "forge-companion-snow-fox",
        startX: this.wrenContainer.x - 120,
        startY: this.wrenContainer.y - 18,
        height: 74,
        depth: 58,
        color: PALETTE_HEX.frost,
        kind: "snow",
      });
      if (tripped && !this.snowFoxTripNoticed) {
        this.snowFoxTripNoticed = true;
        this.band.showNotice("Snow-fox trips the lead golem.", {
          label: "companion",
          itemId: "snow-fox-cub",
          durationMs: 1600,
        });
      }
    });
  }

  /** auto-ease (Etta's Ledger): glow the easiest (shortest-word) golem of the
   *  wave. Revisit-only in the Forge (Etta's Ledger is a later realm's relic).
   *  No-op without the relic or with no golems. */
  private applyAutoEase(): void {
    if (!this.combat.perWaveProcs.includes("auto-ease")) return;
    if (this.golems.length === 0) return;
    let easiest = this.golems[0]!;
    for (const g of this.golems) {
      if (g.word.length < easiest.word.length) easiest = g;
    }
    const glow = this.add.graphics();
    glow.fillStyle(PALETTE_HEX.brass, 0.22);
    glow.fillEllipse(0, 0, 110, 150);
    easiest.container.addAt(glow, 0);
    this.tweens.add({
      targets: glow,
      alpha: { from: 0.22, to: 0.5 },
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    this.time.delayedCall(980, () => {
      if (easiest.isDefeated() || !easiest.container.scene) return;
      playClaimLine(
        this,
        this.band.satchelAnchor.x + 58,
        this.band.bandTopY - 10,
        easiest.container.x,
        easiest.container.y - 86,
        { color: PALETTE_HEX.brass, depth: 58, durationMs: 340 },
      );
      playBodyImpact(this, easiest.container, {
        kind: "mote",
        color: PALETTE_HEX.brass,
        offsetY: -86,
        depth: 58,
        ringRadius: 32,
        count: 7,
        durationMs: 360,
      });
    });
  }

  /** Gentle "forgiven" cue when forgive-wave-miss spares a slip — distinct from
   *  the harsh miss flinch. */
  private flashForgiven(): void {
    const x = this.wrenContainer?.scene ? this.wrenContainer.x : this.scale.width / 2;
    const y = this.wrenContainer?.scene
      ? Math.max(300, Math.min(this.scale.height - 330, this.wrenContainer.y - 128))
      : CATWALK_Y + 120;
    const plate = this.add.graphics().setPosition(x, y).setDepth(59).setAlpha(0.78);
    plate.fillStyle(0x20150f, 0.4);
    plate.fillRoundedRect(-94, -23, 188, 46, 12);
    plate.lineStyle(2, PALETTE_HEX.brass, 0.5);
    plate.strokeRoundedRect(-86, -17, 172, 34, 10);
    plate.lineStyle(3, PALETTE_HEX.ember, 0.62);
    plate.lineBetween(-58, 4, -26, -8);
    plate.lineBetween(-26, -8, 6, 6);
    plate.lineBetween(6, 6, 54, -10);
    playBodyImpact(this, this.wrenContainer, {
      kind: "ember",
      color: PALETTE_HEX.brass,
      offsetY: -104,
      depth: 58,
      ringRadius: 34,
      count: 8,
      durationMs: 360,
    });
    const txt = this.add
      .text(x, y, "forgiven", {
        fontFamily: SERIF,
        fontSize: "24px",
        fontStyle: "italic",
        color: PALETTE.brass,
      })
      .setOrigin(0.5)
      .setDepth(60)
      .setAlpha(0.9);
    this.tweens.add({
      targets: [plate, txt],
      alpha: 0,
      y: "-=34",
      duration: 900,
      ease: "Sine.easeOut",
      onComplete: () => {
        plate.destroy();
        txt.destroy();
      },
    });
  }

  private noticeShrineForgiveness(): void {
    if (this.shrineForgivenessNoticed) return;
    this.shrineForgivenessNoticed = true;
    this.band.showNotice("Shrine-Token forgives the slip.", {
      label: "relic",
      itemId: "shrine-token",
      durationMs: 1600,
    });
  }

  /** The live, eligible golems summarised for an offensive one-shot's "strongest
   *  foe" pick. Only golems with an attached word are threats (during the entrance
   *  and between knock-backs they're mute); the boss isn't in `this.golems`, so
   *  its true-name challenge is excluded by construction. Progress is the
   *  horizontal close on Wren (the Forge advance is straight). */
  private liveGolemThreats(): OneShotThreat<MovingWordEnemy>[] {
    const threats: OneShotThreat<MovingWordEnemy>[] = [];
    for (const g of this.golems) {
      if (g.isDefeated() || g.isFrozen() || !g.target || g.target.isComplete()) continue;
      threats.push({
        enemy: g,
        progress: g.advanceProgress(),
        wordLength: g.word.length,
      });
    }
    return threats;
  }

  /** Run an offensive one-shot's consequence. The invoker has already picked the
   *  target(s) and spent the Soul; record the charge before an effect can
   *  synchronously advance to a saved boundary. The realm
   *  owns the kill/seize/freeze + VFX. The Forge only fires toll-strike forward;
   *  jam-foe / bind-beat arrive with the Sky / Wood migrations. */
  private applyOneShot(
    effect: OffensiveOneShot,
    targets: readonly MovingWordEnemy[],
  ): void {
    if (!this.usedOneShots.includes(effect)) this.usedOneShots.push(effect);
    if (effect === "toll-strike") this.tollStrike(targets[0]);
  }

  private oneShotSource(effect: OffensiveOneShot): { x: number; y: number } | null {
    const offensiveOneShots = this.combat.oneShots.filter(isOffensiveOneShot);
    const idx = offensiveOneShots.indexOf(effect);
    return idx >= 0 ? this.band.oneShotSlots[idx] ?? null : null;
  }

  private playOneShotSourceLine(
    effect: OffensiveOneShot,
    toX: number,
    toY: number,
    color: number,
  ): void {
    const source = this.oneShotSource(effect);
    if (!source) return;
    playClaimLine(this, source.x, source.y - 24, toX, toY, {
      color,
      depth: 62,
      durationMs: 420,
    });
  }

  /** toll-strike (bells-tongue): the bell's tongue rings and fells the strongest
   *  golem outright — a deep toll + an ember bloom where it stood. A programmatic
   *  defeat (like the chain-spark), so no command flourish, just the kill. */
  private tollStrike(target: MovingWordEnemy | undefined): void {
    if (!target || target.isDefeated()) return;
    this.playOneShotSourceLine(
      "toll-strike",
      target.container.x,
      target.restY - 80,
      PALETTE_HEX.ember,
    );
    playBellToll();
    playBodyImpact(this, target.container, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      offsetY: -82,
      depth: 63,
      ringRadius: 44,
      count: 10,
      durationMs: 380,
    });
    playWordCompleteBurst(this, target.container.x, target.restY - 80, {
      color: PALETTE_HEX.ember,
      count: 16,
      radius: 60,
    });
    if (!reducedMotion(this)) this.cameras.main.shake(160, 0.004);
    target.defeat();
  }

  /** UI-cohesion: every Forge word target goes through here so it picks up the
   *  legibility outline by default (TTT-style). Choices pass frame: "banner". */
  private makeWord(opts: TextWordTargetOptions): TextWordTarget {
    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    return new TextWordTarget({
      outline: true,
      depth: 70,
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

  private playWrenTypingPulse(): void {
    playBodyTypePulse(this, this.wrenContainer, {
      kind: "ember",
      color: PALETTE_HEX.ember,
      offsetY: -108,
      depth: 58,
      ringRadius: 22,
    });
  }

  private makeCommandGolemWord(opts: TextWordTargetOptions): TextWordTarget {
    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    const onSpellComplete = opts.onSpellComplete;
    const onAltSpellComplete = opts.onAltSpellComplete;
    let anchor: WordBodyAnchorHandle | null = null;
    const releaseAnchor = (): void => {
      if (!anchor) return;
      anchor.destroy();
      const idx = this.bossWordAnchors.indexOf(anchor);
      if (idx >= 0) this.bossWordAnchors.splice(idx, 1);
      anchor = null;
    };
    const playBossImpact = (): void => {
      playBodyImpact(this, this.bossContainer, {
        kind: "ember",
        color: PALETTE_HEX.ember,
        offsetY: -150,
        depth: 58,
        ringRadius: 58,
        count: 14,
      });
    };

    const target = this.makeWord({
      ...opts,
      burstColor: opts.burstColor ?? PALETTE_HEX.ember,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          this.bossContainer.x,
          this.bossContainer.y - 150,
          { color: PALETTE_HEX.ember, depth: 58 },
        );
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, this.bossContainer, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          offsetY: -150,
          depth: 58,
          ringRadius: 32,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playBossImpact();
        onComplete();
      },
      onSpellComplete: onSpellComplete
        ? () => {
            releaseAnchor();
            playBossImpact();
            onSpellComplete();
          }
        : undefined,
      onAltSpellComplete: onAltSpellComplete
        ? () => {
            releaseAnchor();
            playBossImpact();
            onAltSpellComplete();
          }
        : undefined,
    });

    anchor = attachWordBodyAnchor(
      this,
      this.bossContainer,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.ember,
        alpha: 0.2,
        depth: 44,
        sourceOffsetY: -150,
        targetOffsetY: 24,
      },
    );
    this.bossWordAnchors.push(anchor);
    return target;
  }

  private makeStaticGolemWord(
    golem: StaticGolem,
    opts: TextWordTargetOptions,
  ): TextWordTarget {
    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    const onSpellComplete = opts.onSpellComplete;
    const onAltSpellComplete = opts.onAltSpellComplete;
    let anchor: WordBodyAnchorHandle | null = null;
    const releaseAnchor = (): void => {
      if (!anchor) return;
      anchor.destroy();
      const idx = this.tutorialWordAnchors.indexOf(anchor);
      if (idx >= 0) this.tutorialWordAnchors.splice(idx, 1);
      anchor = null;
    };
    const playLessonImpact = (): void => {
      playBodyImpact(this, golem.container, {
        kind: "ember",
        color: PALETTE_HEX.ember,
        offsetY: -76,
        depth: 58,
        ringRadius: 42,
        count: 10,
      });
    };

    const target = this.makeWord({
      ...opts,
      burstColor: opts.burstColor ?? PALETTE_HEX.ember,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          golem.container.x,
          golem.container.y - 76,
          { color: PALETTE_HEX.ember, depth: 58 },
        );
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, golem.container, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          offsetY: -76,
          depth: 58,
          ringRadius: 24,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playLessonImpact();
        onComplete();
      },
      onSpellComplete: onSpellComplete
        ? () => {
            releaseAnchor();
            playLessonImpact();
            onSpellComplete();
          }
        : undefined,
      onAltSpellComplete: onAltSpellComplete
        ? () => {
            releaseAnchor();
            playLessonImpact();
            onAltSpellComplete();
          }
        : undefined,
    });

    anchor = attachWordBodyAnchor(
      this,
      golem.container,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.ember,
        alpha: 0.2,
        depth: 44,
        sourceOffsetY: -76,
        targetOffsetY: 24,
      },
    );
    this.tutorialWordAnchors.push(anchor);
    golem.container.once(Phaser.GameObjects.Events.DESTROY, releaseAnchor);
    return target;
  }

  private makeFornWord(opts: TextWordTargetOptions): TextWordTarget {
    const forn = this.fornSprite;
    if (!forn) return this.makeWord(opts);

    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    let anchor: WordBodyAnchorHandle | null = null;
    const releaseAnchor = (): void => {
      if (!anchor) return;
      anchor.destroy();
      const idx = this.fornWordAnchors.indexOf(anchor);
      if (idx >= 0) this.fornWordAnchors.splice(idx, 1);
      anchor = null;
    };

    const target = this.makeWord({
      ...opts,
      burstColor: opts.burstColor ?? PALETTE_HEX.ember,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          forn.x,
          forn.y - 128,
          { color: PALETTE_HEX.ember, depth: 58 },
        );
        playActorAttention(this, forn, {
          tint: PALETTE_HEX.ember,
          scale: 1.02,
          durationMs: 180,
        });
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, forn, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          offsetY: -128,
          depth: 58,
          ringRadius: 28,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playBodyImpact(this, forn, {
          kind: "ember",
          color: PALETTE_HEX.ember,
          offsetY: -128,
          depth: 58,
          ringRadius: 52,
          count: 12,
        });
        onComplete();
      },
    });

    anchor = attachWordBodyAnchor(
      this,
      forn,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.ember,
        alpha: 0.2,
        depth: 44,
        sourceOffsetY: -128,
        targetOffsetY: 24,
      },
    );
    this.fornWordAnchors.push(anchor);
    forn.once(Phaser.GameObjects.Events.DESTROY, releaseAnchor);
    return target;
  }

  private makeForgeChoiceWord(
    body: Phaser.GameObjects.Container | null | undefined,
    opts: TextWordTargetOptions,
    cueOpts: { color?: number; sourceOffsetX?: number; sourceOffsetY?: number } = {},
  ): TextWordTarget {
    if (!body?.scene) return this.makeWord(opts);

    const color = cueOpts.color ?? PALETTE_HEX.ember;
    const sourceOffsetX = cueOpts.sourceOffsetX ?? 0;
    const sourceOffsetY = cueOpts.sourceOffsetY ?? -56;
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
      burstColor: opts.burstColor ?? color,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          body.x + sourceOffsetX,
          body.y + sourceOffsetY,
          { color, depth: 58 },
        );
        if (body !== this.bellowsWorkstation) this.pulseForgeChoiceCue(body, color);
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, body, {
          kind: "ember",
          color,
          offsetX: sourceOffsetX,
          offsetY: sourceOffsetY,
          depth: 58,
          ringRadius: 25,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playBodyImpact(this, body, {
          kind: "ember",
          color,
          offsetX: sourceOffsetX,
          offsetY: sourceOffsetY,
          depth: 58,
          ringRadius: 48,
          count: 10,
        });
        onComplete();
      },
    });

    anchor = attachWordBodyAnchor(
      this,
      body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color,
        alpha: 0.18,
        depth: 44,
        sourceOffsetX,
        sourceOffsetY,
        targetOffsetY: 24,
      },
    );
    this.forkChoiceWordAnchors.push(anchor);
    body.once(Phaser.GameObjects.Events.DESTROY, releaseAnchor);
    return target;
  }

  private makeSongbirdWord(opts: TextWordTargetOptions): TextWordTarget {
    const body = this.songbirdCompanion;
    if (!body?.scene) return this.makeWord(opts);

    const onClaim = opts.onClaim;
    const onAdvance = opts.onAdvance;
    const onComplete = opts.onComplete;
    let anchor: WordBodyAnchorHandle | null = null;
    const releaseAnchor = (): void => {
      if (!anchor) return;
      anchor.destroy();
      const idx = this.songbirdWordAnchors.indexOf(anchor);
      if (idx >= 0) this.songbirdWordAnchors.splice(idx, 1);
      anchor = null;
    };

    const target = this.makeWord({
      ...opts,
      burstColor: opts.burstColor ?? PALETTE_HEX.brass,
      onClaim: (mods) => {
        playClaimLine(
          this,
          this.wrenContainer.x,
          this.wrenContainer.y - 112,
          body.x,
          body.y - 54,
          { color: PALETTE_HEX.brass, depth: 58 },
        );
        this.pulseSongbirdCompanion();
        onClaim?.(mods);
      },
      onAdvance: (cursor, wordLength) => {
        playBodyTypePulse(this, body, {
          kind: "ember",
          color: PALETTE_HEX.brass,
          offsetY: -54,
          depth: 58,
          ringRadius: 24,
        });
        onAdvance?.(cursor, wordLength);
      },
      onComplete: () => {
        releaseAnchor();
        playBodyImpact(this, body, {
          kind: "ember",
          color: PALETTE_HEX.brass,
          offsetY: -54,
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
        color: PALETTE_HEX.brass,
        alpha: 0.18,
        depth: 44,
        sourceOffsetY: -54,
        targetOffsetY: 24,
      },
    );
    this.songbirdWordAnchors.push(anchor);
    body.once(Phaser.GameObjects.Events.DESTROY, releaseAnchor);
    return target;
  }

  private clearBossWordAnchors(): void {
    for (const anchor of this.bossWordAnchors) anchor.destroy();
    this.bossWordAnchors = [];
  }

  private clearTutorialWordAnchors(): void {
    for (const anchor of this.tutorialWordAnchors) anchor.destroy();
    this.tutorialWordAnchors = [];
  }

  private clearFornWordAnchors(): void {
    for (const anchor of this.fornWordAnchors) anchor.destroy();
    this.fornWordAnchors = [];
  }

  private clearForkChoiceWordAnchors(): void {
    for (const anchor of this.forkChoiceWordAnchors) anchor.destroy();
    this.forkChoiceWordAnchors = [];
  }

  private clearSongbirdWordAnchors(): void {
    for (const anchor of this.songbirdWordAnchors) anchor.destroy();
    this.songbirdWordAnchors = [];
  }

  private clearActiveTargets(): void {
    this.clearBossWordAnchors();
    this.clearTutorialWordAnchors();
    this.clearFornWordAnchors();
    this.clearForkChoiceWordAnchors();
    this.clearSongbirdWordAnchors();
    this.releaseCatwalkCueWordAnchor();
    this.dismissRevisitMemoryCue(false);
    for (const t of this.activeTargets) {
      this.typingInput.unregister(t);
      t.destroy();
    }
    this.activeTargets = [];
  }

  private idleBob(c: Phaser.GameObjects.Container): void {
    decorativeTween(this, this.tweens.add({
      targets: c,
      y: { from: c.y, to: c.y - 5 },
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    }));
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────────

  private drawForgeGlow(): void {
    this.forgeGlowGraphics = this.add.graphics();
    // Orange glow pools on the floor at forge openings
    const glowColor = PALETTE_HEX.ember;
    for (const gx of [380, 960, 1540]) {
      this.forgeGlowGraphics.fillStyle(glowColor, 0.12);
      this.forgeGlowGraphics.fillEllipse(gx, FLOOR_Y + 30, 320, 80);
      this.forgeGlowGraphics.fillStyle(glowColor, 0.07);
      this.forgeGlowGraphics.fillEllipse(gx, FLOOR_Y + 20, 480, 110);
    }
  }

  private drawCatwalk(): void {
    // A suspended iron walkway for Wren to stand on. Keep it tied to Wren's
    // actual foot line; a taller full-width plate reads like UI chrome over the
    // painting instead of a ledge inside the forge.
    const g = this.add.graphics().setDepth(-4);
    const w = this.scale.width;
    const surfaceY = CATWALK_Y + 20;
    // Support trusses descending toward the foundry floor (drawn first, so the
    // deck sits in front of them and they read as holding it up).
    g.fillStyle(0x17100d, 0.74);
    for (const sx of [150, 470, 820, 1100, 1450, 1770]) {
      g.fillRect(sx, surfaceY + 14, 9, 132);
      g.fillRect(sx + 30, surfaceY + 14, 9, 132);
      // a cross-brace
      g.lineStyle(2, 0x17100d, 0.74);
      g.beginPath();
      g.moveTo(sx + 4, surfaceY + 24);
      g.lineTo(sx + 34, surfaceY + 124);
      g.moveTo(sx + 34, surfaceY + 24);
      g.lineTo(sx + 4, surfaceY + 124);
      g.strokePath();
    }
    // Deck — slim top rail, shallow front face, and a soft under-shadow. The
    // foot line is the readable surface; the rest stays transparent enough for
    // the painted machinery to remain visible.
    g.fillStyle(0x271e17, 0.9);
    g.fillRect(0, surfaceY - 5, w, 17);
    g.fillStyle(0x3a2d21, 0.82);
    g.fillRect(0, surfaceY - 5, w, 6);
    g.fillStyle(0x76573b, 0.42);
    g.fillRect(0, surfaceY - 4, w, 2);
    g.fillStyle(0x0d0907, 0.72);
    g.fillRect(0, surfaceY + 10, w, 3);
    // Local plates/rivets at the three obstacle beats keep the catwalk from
    // reading as a flat UI stripe and give Wren clear places to step through.
    const plateXs = [
      this.catwalkCueX(0),
      this.catwalkWrenX(0),
      this.catwalkCueX(1),
      this.catwalkCueX(2),
      this.catwalkWrenX(2),
      this.scale.width / 2,
    ];
    for (const px of plateXs) {
      g.fillStyle(0x120e0b, 0.2);
      g.fillEllipse(px, surfaceY + 8, 112, 8);
      g.fillStyle(0x7d6043, 0.18);
      g.fillRoundedRect(px - 70, surfaceY - 3, 140, 4, 2);
      g.lineStyle(1.2, 0x7d6043, 0.2);
      g.lineBetween(px - 78, surfaceY - 5, px - 78, surfaceY + 11);
      g.lineBetween(px + 78, surfaceY - 5, px + 78, surfaceY + 11);
      g.fillStyle(PALETTE_HEX.ember, 0.2);
      g.fillCircle(px - 54, surfaceY + 5, 2.1);
      g.fillCircle(px + 54, surfaceY + 5, 2.1);
    }
    // Soft cast shadow under the deck.
    g.fillStyle(0x000000, 0.2);
    g.fillRect(0, surfaceY + 13, w, 9);

    // Foreground lip: the deck body is intentionally behind Wren and the cue
    // props, but a thin front edge in front of them keeps feet/obstacles visually
    // tucked into the walkway instead of pasted over a flat stripe.
    const lip = this.add.graphics().setDepth(4);
    lip.fillStyle(0x0d0907, 0.5);
    lip.fillRect(0, surfaceY + 6, w, 5);
    lip.lineStyle(2, 0x725238, 0.32);
    lip.lineBetween(0, surfaceY + 5, w, surfaceY + 5);
    lip.lineStyle(1, 0xf0a35b, 0.14);
    lip.lineBetween(0, surfaceY + 8, w, surfaceY + 8);
    lip.fillStyle(0x000000, 0.14);
    lip.fillRect(0, surfaceY + 11, w, 8);

    for (const px of plateXs) {
      lip.fillStyle(0x050403, 0.28);
      lip.fillEllipse(px, surfaceY + 11, 112, 7);
      lip.fillStyle(PALETTE_HEX.ember, 0.18);
      lip.fillCircle(px - 58, surfaceY + 8, 2);
      lip.fillCircle(px + 58, surfaceY + 8, 2);
    }
  }

  private drawWren(x: number, y: number): void {
    const c = this.add.container(x, y).setDepth(6);
    this.wrenContainer = c;
    c.add(addLocalGroundShadow(this, 92, 18, { y: 6, alpha: 0.32 }));
    this.wrenSprite = makeWrenSprite(this);
    c.add(this.wrenSprite);
    this.wrenFootLock = this.makeCatwalkFootLock();
    c.add(this.wrenFootLock);
    stageContainerEntrance(this, c, {
      breathDy: -3,
      breathMs: 1900,
    });
    stageRealmFooting(this, c, this.wrenSprite, "iron");
  }

  private makeCatwalkFootLock(): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    // Drawn inside Wren's feet-origin container and after the sprite, so the
    // catwalk visually tucks around the boots instead of passing behind them.
    g.fillStyle(0x050403, 0.36);
    g.fillEllipse(0, 5, 118, 12);
    g.fillStyle(0x17100d, 0.54);
    g.fillRoundedRect(-56, -2, 112, 8, 3);
    g.lineStyle(1.5, 0x8a6040, 0.32);
    g.lineBetween(-50, -3, 50, -3);
    g.lineStyle(1, 0xf0a35b, 0.14);
    g.lineBetween(-42, 2, 42, 2);
    g.fillStyle(PALETTE_HEX.ember, 0.2);
    g.fillCircle(-40, 2, 2);
    g.fillCircle(40, 2, 2);
    return g;
  }

  private makeFoundryFootLock(): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(0x060403, 0.36);
    g.fillEllipse(0, 6, 118, 16);
    g.fillStyle(PALETTE_HEX.ember, 0.13);
    g.fillEllipse(0, 2, 84, 10);
    g.lineStyle(1.5, 0x6e442c, 0.32);
    g.lineBetween(-48, 3, -18, -2);
    g.lineBetween(10, -2, 48, 4);
    g.lineStyle(1, PALETTE_HEX.ember, 0.22);
    g.lineBetween(-8, 4, 10, 0);
    return g;
  }

  /** Add the painted golem sprite into a container. The local heat base keeps
   *  regular golems planted in the foundry rather than reading as small UI
   *  tokens under their words. Returns the sprite so the command-flash can tint
   *  it brass. */
  private drawGolemInto(
    c: Phaser.GameObjects.Container,
    _isBoss: boolean,
    groundY = GOLEM_SPRITE_HEIGHT / 2 + 4,
  ): Phaser.GameObjects.Image {
    c.add(addLocalGroundShadow(this, 190, 34, { y: groundY, alpha: 0.46 }));
    c.add(this.makeGolemFoundryBase(false, groundY + 2));
    const sprite = this.add.image(0, 0, "forge-golem");
    sprite.setScale(GOLEM_SPRITE_HEIGHT / sprite.height);
    applySceneActorLighting(this, sprite);
    c.add(sprite);
    return sprite;
  }

  /** Add the painted Command-Golem boss sprite (scaled to the procedural boss
   *  height; the container scales it up on screen). Returns it so phase 2
   *  can flash it "commanded". */
  private drawCommandGolemInto(
    c: Phaser.GameObjects.Container,
    _isBoss: boolean,
  ): Phaser.GameObjects.Image {
    c.add(addLocalGroundShadow(this, 164, 30, { y: COMMAND_GOLEM_SPRITE_HEIGHT / 2 + 2, alpha: 0.46 }));
    c.add(this.makeGolemFoundryBase(true));
    const sprite = this.add.image(0, 0, "forge-command-golem");
    sprite.setScale(COMMAND_GOLEM_SPRITE_HEIGHT / sprite.height);
    applySceneActorLighting(this, sprite);
    c.add(sprite);
    return sprite;
  }

  private makeGolemFoundryBase(
    isBoss: boolean,
    emberY = (isBoss ? COMMAND_GOLEM_SPRITE_HEIGHT : GOLEM_SPRITE_HEIGHT) / 2 + 2,
  ): Phaser.GameObjects.Graphics {
    const width = isBoss ? 190 : 174;
    const g = addLocalGroundShadow(this, width, isBoss ? 42 : 36,
      { y: emberY, color: 0x090604, alpha: 0.22 });
    g.fillStyle(PALETTE_HEX.ember, isBoss ? 0.12 : 0.1);
    g.fillEllipse(-width * 0.2, emberY - 4, width * 0.27, 9);
    g.fillEllipse(width * 0.21, emberY - 1, width * 0.24, 7);
    // Floor heat is a scattered reflection; an outlined oval reads as a disc
    // floating underneath the heavy automaton.
    g.lineStyle(2, PALETTE_HEX.ember, isBoss ? 0.28 : 0.24);
    g.lineBetween(-width * 0.34, emberY - 8, -width * 0.12, emberY - 14);
    g.lineBetween(width * 0.06, emberY - 13, width * 0.32, emberY - 7);
    g.fillStyle(0xf0ad58, isBoss ? 0.3 : 0.24);
    g.fillCircle(-width * 0.22, emberY - 6, 3.6);
    g.fillCircle(width * 0.24, emberY - 2, 3.2);
    return g;
  }
}

// ─── Utility ──────────────────────────────────────────────────────────────────

function shuffle<T>(arr: readonly T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
