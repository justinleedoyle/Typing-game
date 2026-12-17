import { playBrassTrill, playChime, playClack, playClaim, playInteraction } from "../audio/interactions";
import { spellLetter } from "../mobileInput";
import { MEMORY_HOLD_MS, rememberWords } from "../game/revisitMemory";
import { chapterReadout, type PlayReadout } from "../game/ui/playReadout";
import { beginAssetLoad, assetLoadBlocked } from "../game/assetLoadRecovery";
import { installChapterMenu } from "../game/ui/pauseMenu";
import { realmExitHint } from "../game/ui/navigationPolicy";
import { checkpointIndex } from "../game/chapterFlow";
import { ForgeRoom } from "../game/forgeRoom";
import { CommandGolem, Keeper } from "../game/forgeGolems";
import { BrassBird, lightMaker } from "../game/forgeActors";
import { pump } from "../game/forgeMechanisms";
import { part, trace, wash } from "../game/paintingLight";
import { forgePassageIndex, forgeStep, type ForgeStep } from "../game/forgeCheckpoint";
import { rememberRealmFork, resolveRealmFork, resolveCompanionDecision, rememberCompanionDecision, type RealmFork } from "../game/realmChoices";
import { ChapterReading } from "../game/ui/chapterReading";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "../game/presentation";
import Phaser from "phaser";
import { stageRealmFooting } from "../game/realmFooting";
import { installSoundscape, type SceneSoundscape } from "../audio/soundscapes";
import { forgeSoundscapeMood } from "../audio/forgeSoundscape";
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
import { TypingInputController } from "../game/typingInput";
import { WaveDirector } from "../game/waveDirector";
import { MovingWordEnemy } from "../game/movingWordEnemy";
import {
  addAmbientDrift,
  addIdleBreath,
  attachWordBodyAnchor,
  dismissCompanionCameo,
  fadeOutStagedSprite,
  addLocalGroundShadow,
  addSoftLocalLight,
  addLivingLight,
  playBodyContactCue,
  playBodyImpact,
  playClaimLine,
  playActorAttention,
  playMeterPulse,
  playPortalArrivalWake,
  playRealmClearResonance,
  playRealmReturnDeparture,
  playSceneEventPulse,
  stageContainerEntrance,
  stageAnchoredSprite,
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
import { applySceneActorLighting } from "../game/actorLighting";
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

// Stationary guards and Gregor’s demonstration do not own an advance timer.
interface StaticGolem {
  keeper: Keeper;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
}

type ForgePassageOwner = "forn" | "apprentices" | "peaceful-order" | "none";
type ForgeChoiceCueKey = "apprentice" | "standDown";

// ─── Constants ────────────────────────────────────────────────────────────────

const CATWALK_Y = 440;
const FLOOR_Y = 780;

const GOLEM_ADVANCE_MS = 15000;

// Painted-sprite display heights (px). Regular golems started at the old
// procedural body height. Only the Command-Golem uses a scaled container.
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
  "A corner of the grate has come loose. Step carefully across it.",
  "A steam jet blasts from a pipe overhead. Duck beneath it.",
  "The railing trembles. Grip the iron to steady it.",
] as const;
const CATWALK_RESPONSES = [
  "The grate settles under your last step.",
  "You duck beneath the pipe as steam hisses overhead.",
  "The rail holds. Old Gregor is waiting for you.",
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
  private room?: ForgeRoom;
  private catwalkDeck?: Phaser.GameObjects.Graphics;
  private catwalkLip?: Phaser.GameObjects.Graphics;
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
  private catwalkResponse?: (f: number) => void;
  private catwalkCueIndex: number | null = null;
  private catwalkCueWordAnchor: WordBodyAnchorHandle | null = null;
  private apprenticeCue: Phaser.GameObjects.Container | null = null;
  private bellowsWorkstation: Phaser.GameObjects.Container | null = null;
  private standDownCue: Phaser.GameObjects.Container | null = null;
  /** Smith Forn's standing portrait — only on screen during the Fork 1 beat. */
  private fornSprite?: Phaser.GameObjects.Image;
  /** Retired smith at the catwalk teaching station; distinct from Smith Forn. */
  private gregorSprite?: Phaser.GameObjects.Image;
  /** The apprentices' speaker stays beside their valve during the first fork. */
  private apprenticeSprite?: Phaser.GameObjects.Image;
  private keepsakeSprite?: Phaser.GameObjects.Image;
  private fallenHeart?: Phaser.GameObjects.Image;
  private lastGuardX?: number;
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

  /** fork1: "forn" | "cabal" */
  private fork1Choice: "forn" | "cabal" | null = null;
  /** fork2: "peaceful" | "fought" */
  private fork2Choice: "peaceful" | "fought" | null = null;
  private companionAwarded = false;
  private bird?: BrassBird;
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
    this.apprenticeCue = null;
    this.bellowsWorkstation = null;
    this.standDownCue = null;
    this.gregorSprite = undefined;
    this.fornSprite = undefined;
    this.apprenticeSprite = undefined;
    this.bossContainer = undefined!;
    this.commandGolem = undefined;
    this.keepsakeSprite = undefined;
    this.fallenHeart = undefined;
    this.lastGuardX = undefined;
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
    this.bird = undefined;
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
    this.room = new ForgeRoom(this);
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
    // The three furnace doors are painted into the lower wall. Their
    // reflected light follows those openings and stays behind the cast.
    for (const gx of [276, 544, 1055]) {
      addLivingLight(this, {
        x: gx * this.scale.width / 1672,
        y: 743,
        width: 239,
        height: 159,
        color: PALETTE_HEX.ember,
        alpha: 0.09,
        depth: -34,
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

    this.typingInput = new TypingInputController(this.store, playClack);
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
      onCorrect: () => {
        // A second scale tween would lift Wren's hands off the handle.
        if (this.wrenSprite.texture.key !== "wren-press" && !this.catwalkCue) bobWrenSprite(this.wrenSprite);
      },
      onMiss: () => {
        if (this.revisit) return;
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
      showMeterShelf: !this.revisit,
      quietMeterRows: 2,
      activity: () => (
        this.waveActive
        || (Boolean(this.bossContainer?.scene) && this.activeTargets.some(target => !target.isComplete()))) ? "combat" : "story",
      portraitKey: "band-portrait-runa",
      portraitName: "Runa",
      passiveIconIds: this.combat.passiveRelicIds,
      maxOneShots: this.combat.oneShots.filter(isOffensiveOneShot).length,
    });
    const band = this.band;

    if (!this.revisit) new HeartSoulHud(this, {
      getHeart: () => this.typingInput.getStats().getHeart(),
      getSoul: () => this.typingInput.getStats().getSoul(),
      showSoul: true,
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
      this.room = undefined;
      this.catwalkDeck = this.catwalkLip = undefined;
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
      this.catwalkResponse = undefined;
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

  /** Capture the accepted last key, before the word's short exit animation. */
  private settleStep(step: ForgeStep, data: SaveCheckpoint["data"] = {}): void {
    this.checkpoint(step, data);
    void this.store.flush().catch(() => {});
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
    this.room?.restore(step, this.fork1Choice, this.fork2Choice);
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
    if (this.companionAwarded && this.fork1Choice === "forn" && this.fork2Choice === "peaceful" &&
        ["companion-gate", "true-name-intro", "true-name", "ending"].includes(step)) {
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
      case "boss3": this.spawnBossVisual(); this.startBossPhase3(checkpointIndex(index, 2)); break;
      case "boss-defeated": this.bossDefeated(); break;
      case "fork2": this.startFork2(); break;
      case "peaceful": this.startFork2PeacefulBranch(); break;
      case "peaceful-answer": this.showPeacefulGuards(); this.showPeacefulOrderAnswer(saved?.data.spell === true); break;
      case "fight": this.startFork2FightBranch(); break;
      case "fight-answer": this.showFightAnswer(); break;
      case "fork2-reward":
        if (this.fork2Choice) this.afterFork2(this.fork2Choice, this.fork2Choice === "peaceful" ? "master-key" : "golem-heart", true);
        else this.startFork2();
        break;
      case "companion-gate": this.startCompanionGate(); break;
      case "companion-answer":
        this.showSongbirdCompanion();
        this.perchSongbirdOnWren(() => this.showSongbirdAnswer(true), true); break;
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
    if (this.companionAwarded && first === "forn" && second === "peaceful") {
      this.showSongbirdCompanion();
      this.perchSongbirdOnWren(() => {}, true);
    }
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
    if (first) this.room?.operate(first, 4);
    this.room?.settleGuards(second);
    this.room?.remember(0);
    if ((second === "peaceful" || second === "fought") && !this.revisitGolem?.scene) {
      const container = this.add.container(1500, FLOOR_Y).setDepth(37);
      const sprite = this.drawGolemInto(container, false);
      const keeper = new Keeper(this, container, sprite);
      keeper.respond(1, 1, 1);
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
        this.time.delayedCall(MEMORY_HOLD_MS, () => {
          this.cameras.main.fadeOut(700, 26, 16, 8);
          this.cameras.main.once(
            Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
            () => this.scene.start("PortalChamberScene", {
              store: this.store,
              arrival: "clockwork-forge",
              revisit: true,
            }),
          );
        });
        return;
      }
      const word = words[idx];
      if (word === undefined) return;
      const pos = this.revisitMemoryWordPosition(idx, words.length);
      if (!this.songbirdCompanion?.scene) listenToSpeaker(this.wrenSprite, pos.x);
      const target = this.makeWord({
        scene: this,
        word, ...pos, fontSize: 40,
        onProgress: (cursor, length) => this.room?.remember((idx + cursor / length) / words.length),
        onSettled: rememberWords(words, idx, line => this.setNarrator(line), this.band),
        onComplete: () => {
          playChime();
          idx++;
          this.clearActiveTargets();
          this.time.delayedCall(380, advance);
        },
      });
      this.registerActiveTarget(target);
    };
    advance();
  }

  private revisitMemoryWordPosition(idx: number, total: number): { x: number; y: number } {
    // Trace the tops of the two wheels, below the growing memory and above Wren.
    const f = total > 1 ? idx / (total - 1) : .5;
    return { x: this.scale.width * (.305 + f * .45), y: idx === 0 || idx === total - 1 ? 430 : 292 };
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
    this.band.setObjective(`Cross the catwalk · ${idx + 1} of ${CATWALK_WORDS.length}`);
    this.showCatwalkCue(idx, cueX);
    this.setNarrator(narration);
    const target = this.makeWord({
      scene: this,
      word,
      x: wordPos.x,
      y: wordPos.y,
      depth: 40,
      fontSize: 34,
      onClaim: () => playWrenFocus(this.wrenSprite),
      onProgress: (cursor, length) => this.crossCatwalk(idx, cursor / length),
      onSettled: () => this.settleStep("catwalk-answer", { index: idx }),
      onComplete: () => {
        this.soundscape?.cue(idx === 0 ? "forge-gear" : idx === 1 ? "forge-flame" : "forge-lock");
        this.releaseCatwalkCueWordAnchor();
        this.clearActiveTargets();
        this.showCatwalkAnswer(idx);
      },
    });
    this.attachCatwalkCueWordAnchor(idx, target);
    this.registerActiveTarget(target);
  }

  private showCatwalkAnswer(idx: number): void {
    this.catwalkResponse?.(1);
    if (idx !== 0) setWrenPose(this.wrenSprite, "duck");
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

    const light = this.gregorSprite ? lightMaker(this, this.gregorSprite, "gregor") : undefined;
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
      onClaim: () => playWrenFocus(this.wrenSprite, { faceLeft: true }),
      onProgress: (c, n) => light?.(c / n),
      onSettled: () => this.settleStep("gregor-lesson"),
      onComplete: () => {
        releaseReplyAnchor();
        playWrenAction(this.wrenSprite);
        this.gregorStep2(light);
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

  private gregorStep2(light = this.gregorSprite ? lightMaker(this, this.gregorSprite, "gregor") : undefined): void {
    this.checkpoint("gregor-lesson");
    this.clearActiveTargets();
    // The warm hands belong to Gregor's answer, even on a resumed lesson.
    light?.(1);
    this.setNarrator(
      "Lowercase moves them. CAPITALS command them. Try both.",
      "Old Gregor",
    );
    this.readThen(() => {
      light?.(0);
      this.gregorTutorialMove();
    });
  }

  private gregorTutorialMove(): void {
    this.checkpoint("tutorial-move");
    this.band.setObjective("Use lowercase to move the golem.");
    this.setNarrator(
      "Watch its eye.",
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
      onProgress: c => tutorialGolem.keeper.read("turn", c),
      onSettled: () => this.settleStep("tutorial-move-answer"),
      onComplete: () => {
        this.clearActiveTargets();
        this.showTutorialMoveAnswer(tutorialGolem);
      },
    });
    this.registerActiveTarget(target);
  }

  private showTutorialMoveAnswer(tutorialGolem: StaticGolem): void {
    this.checkpoint("tutorial-move-answer");
    tutorialGolem.keeper.respond(1);
    this.setNarrator("The golem turns its head. It heard you.");
    this.band.setObjective("Lowercase tested. Press Enter or Space to continue.");
    this.readThen(() => this.gregorTutorialCommand(tutorialGolem));
  }

  private gregorTutorialCommand(tutorialGolem: StaticGolem): void {
    this.checkpoint("tutorial-command");
    tutorialGolem.keeper.respond(1);
    this.clearActiveTargets();
    this.band.setObjective("Command the golem in capitals.");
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
      onProgress: c => tutorialGolem.keeper.read("TURN", c),
      onSettled: () => {
        this.store.update(s => {
          const realm = s.realms["clockwork-forge"] ?? { cleared: false, choices: {} };
          realm.choices["almanacLore-golem-keepers-code"] = "learned";
          s.realms["clockwork-forge"] = realm;
        });
        this.settleStep("tutorial-command-answer");
      },
      onComplete: () => {
        this.clearActiveTargets();
        this.showTutorialCommandAnswer(tutorialGolem);
      },
    });
    this.registerActiveTarget(target);
  }

  private showTutorialCommandAnswer(tutorialGolem: StaticGolem): void {
    this.checkpoint("tutorial-command-answer");
    tutorialGolem.keeper.respond(1, 1);
    this.setNarrator("The golem stands at attention. The sprig on its chest shines. CAPITALS command.");
    this.band.setObjective("Command tested. Press Enter or Space to continue.");
    this.readThen(() => this.startTutorialGolemFight(tutorialGolem));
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

  private startTutorialGolemFight(training?: StaticGolem): void {
    this.checkpoint("tutorial-fight");
    // This is still Gregor's keeper, even if a satchel announcement or
    // a checkpoint separates the stationary lesson from its first steps.
    const guard = training ?? this.spawnStaticGolem(1340, TUTORIAL_GOLEM_Y, false, TUTORIAL_GOLEM_GROUND_Y);
    guard.keeper.respond(1, 1);
    // Tier 4 — announce the relic loadout once before the realm's first combat,
    // then begin. Empty loadout (incl. revisits) passes straight through.
    this.announceCombatLoadout(() => this.beginTutorialGolemFight(guard));
  }

  private beginTutorialGolemFight(guard: StaticGolem): void {
    this.clearActiveTargets();
    this.setNarrator(
      "Now do it for real. That one won't wait.",
      "Old Gregor",
    );
    this.band.setObjective("Redirect the training golem before it reaches Wren.");

    const golem = this.spawnAdvancingGolem(
      1340,
      TUTORIAL_GOLEM_Y,
      "walk",
      GOLEM_ADVANCE_MS * 1.4,
      false,
      TUTORIAL_GOLEM_GROUND_Y,
      guard,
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
    this.room?.station(key, c, prop);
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

  private dismissForgeChoiceCue(kind: ForgeChoiceCueKey, animate = true): void {
    const cue = kind === "apprentice" ? this.apprenticeCue : this.standDownCue;
    if (kind === "apprentice") this.apprenticeCue = null;
    else this.standDownCue = null;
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
      this.settleStep(this.fork1Choice, { intro: true });
    } else {
      this.fork2Choice = this.commitFork("fork2", choice) as "peaceful" | "fought";
      this.settleStep(this.fork2Choice === "peaceful" ? "peaceful" : "fight");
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
      onProgress: (c,n) => this.room?.operate("forn", .18 * c/n, true),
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
        onProgress: (c,n) => this.room?.operate("cabal", .18 * c/n, true),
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
    this.room?.operate("forn", 0);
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
    if (!resumedPassage) this.approachForgeWork(1100);
    this.room?.operate("cabal", 0);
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
        "cabal",
      );
    };
    if (resumedPassage) sabotage();
    else this.readThen(sabotage);
  }

  private afterFork1(choice: "forn" | "cabal", relicId: string, restored = false): void {
    this.room?.operate(choice, 4);
    this.showForgeKeepsake(relicId, choice === "forn" ? 300 : 1534, restored);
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

  private bossContainer!: Phaser.GameObjects.Container;
  private commandGolem?: CommandGolem;

  private spawnBossVisual(): void {
    const cx = this.scale.width / 2 + 200;
    const cy = FOUNDRY_GROUND_Y - COMMAND_GOLEM_SPRITE_HEIGHT * COMMAND_GOLEM_SCALE / 2;
    const body = this.bossContainer = this.add.container(cx, cy);
    body.setScale(COMMAND_GOLEM_SCALE);
    this.commandGolem = new CommandGolem(this, body, this.drawCommandGolemInto(body, false));
    if (!reducedMotion(this)) {
      body.setAlpha(0);
      this.tweens.add({ targets: body, alpha: 1, duration: 900, ease: "Sine.easeOut" });
    }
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

  private startBossPhase1(startIndex = 0): void {
    this.checkpoint("boss1", { index: startIndex });
    this.spawnBossVisual();
    playWaveSting();
    this.setNarrator("Three points on an iron crown. Each is waiting for a word.");
    this.band.setObjective("Watch the golem’s crown.");
    this.commandGolem?.show(startIndex);
    this.time.delayedCall(1040, () => this.bossWord("boss1", startIndex));
  }

  private startBossPhase2(startIndex = 0): void {
    this.narration.say("forge_command_golem_phase2");
    this.bossWord("boss2", startIndex);
  }

  private startBossPhase3(startIndex = 0): void {
    this.bossWord("boss3", startIndex);
  }

  /** A phase owns one target at a time. The two identical final orders
   * extinguish different lanterns, so the repeat index matters on reload. */
  private bossWord(phase: "boss1" | "boss2" | "boss3", index: number): void {
    const final = phase === "boss3";
    const words = phase === "boss1" ? BOSS_PHASE1_WORDS : phase === "boss2" ? BOSS_PHASE2_WORDS : ["stand DOWN", "stand DOWN"];
    const start = (phase === "boss1" ? 0 : phase === "boss2" ? 3 : 6) + index;
    const last = index + 1 === words.length;
    const next = !last ? phase : phase === "boss1" ? "boss2" : phase === "boss2" ? "boss3" : "boss-defeated";

    this.clearActiveTargets();
    this.checkpoint(phase, { index });
    this.commandGolem?.show(start);
    if (final) {
      this.setNarrator(index ? "Once more, Wren. One lantern still burns."
        : "Its true name is a command turned on itself, half spoken and half shouted.");
      this.band.setObjective(`Command ${index + 1} of 2. Type stand in lowercase, a space, then DOWN in capitals.`);
    } else {
      this.band.setObjective(phase === "boss1" ? "Type the word to light the crown." : "Type the command in capitals to turn a gear.");
    }

    const target = this.makeCommandGolemWord({
      scene: this, word: words[index],
      // The high edge of the pressure gauge is near y=390. Keep even the
      // enlarged mixed command between the caption and the brass rim.
      x: this.bossContainer.x, y: 320, fontSize: 40,
      caseSensitive: phase !== "boss1",
      onProgress: (cursor, length) => this.commandGolem?.show(start + cursor / length),
      onSettled: () => {
        this.band.setObjective("");
        if (final) this.narration.clear();
        this.settleStep(next, last ? {} : { index: index + 1 });
      },
      onComplete: () => {
        playChime();
        if (final) {
          if (last) this.time.delayedCall(600, () => this.bossDefeated());
          else {
            this.setNarrator("The first lantern goes dark.");
            this.time.delayedCall(1000, () => this.bossWord(phase, index + 1));
          }
          return;
        }
        this.time.delayedCall(700, () => {
          if (!last) { this.bossWord(phase, index + 1); return; }
          this.band.interlude = phase === "boss1" ? "A glint of brass shines through the iron."
            : "The golem waits for its true name.";
          this.time.delayedCall(1000, () => phase === "boss1" ? this.startBossPhase2() : this.startBossPhase3());
        });
      },
    });
    this.registerActiveTarget(target);
  }

  private bossDefeated(): void {
    this.checkpoint("boss-defeated");
    this.clearActiveTargets();
    const boss = this.bossContainer;
    if (boss?.scene) {
      this.tweens.killTweensOf(boss);
      if (reducedMotion(this)) boss.destroy();
      else this.tweens.add({ targets: boss, alpha: 0, duration: 800, ease: "Sine.easeIn", onComplete: () => boss.destroy() });
    }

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
    this.showPeacefulGuards();
    this.setNarrator(
      "Two command-golems remain. Give them a peaceful order for the Master Key, or fight them for a Golem Heart.",
    );
    this.band.setObjective("Choose the final order for the forge.");

    const peaceful: TextWordTarget = this.makeForgeChoiceWord(
      this.standDownCue,
      {
        scene: this,
        word: "give the peaceful order",
        x: 608, y: 532,
        onProgress: (cursor, length) => this.room?.lock?.turn(cursor / length, true),
        fontSize: 32,
        frame: "banner",
        ...this.storyChoice(() => peaceful, () => this.settleForgeFork("peaceful"), () => this.startFork2PeacefulBranch()),
      },
      { color: PALETTE_HEX.brass, sourceOffsetY: -54 },
    );
    const fight: TextWordTarget = this.makeForgeChoiceWord(
      this.peacefulGuards[1]?.container,
      {
        scene: this,
        word: "fight to the end",
        x: 1450, y: 532,
        onProgress: (cursor, length) => {
          for (const guard of this.peacefulGuards) guard.keeper.respond(cursor / length);
        },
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
    this.room?.lock?.turn(0);
    this.setNarrator(
      "The last two guards wait. One command will open the lock and let them rest.",
    );
    this.band.setObjective("Give the order in capitals.");

    let spell = false;
    const standDown = this.makeForgeChoiceWord(
      this.standDownCue,
      {
        scene: this,
        word: "STAND DOWN",
        x: 682, y: 540,
        onClaim: mods => { spell = mods.spell || mods.alt; },
        onProgress: (cursor, length) => this.orderGuards(cursor / length),
        onSettled: () => this.settleStep("peaceful-answer", { spell }),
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
          this.showPeacefulOrderAnswer(true);
        },
      },
      { color: PALETTE_HEX.brass, sourceOffsetY: -54 },
    );
    this.registerActiveTarget(standDown);
  }

  private orderGuards(f: number): void {
    this.room?.lock?.turn(f);
    // STAND straightens both keepers. The space holds the pose, and
    // DOWN lowers the two eyes together as the lock opens.
    const up = Math.min(1, f * 2);
    for (const guard of this.peacefulGuards) guard.keeper.respond(up, up, Math.max(0, (f - .6) / .4));
  }

  private showPeacefulOrderAnswer(spell: boolean): void {
    this.orderGuards(1);
    this.checkpoint("peaceful-answer", { spell });
    this.setNarrator(spell ? "The command rings out. Every golem in the forge stills at once."
      : "The guards bow their heads. Their eyes go dark. The forge grows quiet.");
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
    // Hand the same actors to the wave. A checkpoint may skip the choice.
    this.showPeacefulGuards();
    const sentries = this.peacefulGuards.splice(0);
    this.setNarrator(
      "The two guards march toward you. Each command starts small and ends in CAPITALS.",
    );
    this.band.setObjective("Stop the last two command-golems.");

    this.waveActive = true;
    // Keep the usual adaptive word lengths and advance times.
    const minLength = this.director.wordLengthBias();
    const advanceMs = this.director.advanceMs(GOLEM_ADVANCE_MS * 0.75);
    const words = pickAdaptiveWords(
      FORGE_COMMAND_BANK,
      2,
      this.store.get().keyStats,
      minLength,
    );
    const slots = [FLOOR_SLOTS[0], FLOOR_SLOTS[3]];
    this.golems = [];
    for (let i = 0; i < 2; i++) {
      const g = this.spawnAdvancingGolem(
        slots[i].x,
        slots[i].y,
        words[i],
        advanceMs,
        true,
        undefined,
        sentries[i],
      );
      this.golems.push(g);
    }

    this.beginCombatWave();
    this.watchForWaveClear(() => {
      this.waveActive = false;
      this.golems = [];
      this.showFightAnswer();
    });
  }

  private showFightAnswer(): void {
    this.checkpoint("fight-answer");
    // The last guard leaves its heart on the floor. A restored encounter
    // has no moving positions, so it uses the outer guard's original lane.
    this.layGolemHeart(this.lastGuardX ?? FLOOR_SLOTS[3].x);
    this.setNarrator("The last golem falls. The forge is yours.");
    this.band.setObjective("Guards defeated. Press Enter or Space to collect the Golem Heart.");
    this.readThen(() => this.afterFork2("fought", "golem-heart"));
  }

  private afterFork2(choice: "peaceful" | "fought", relicId: string, restored = false): void {
    this.clearPeacefulGuards();
    this.room?.settleGuards(choice);
    this.showForgeKeepsake(relicId, choice === "peaceful" ? 690 : this.fallenHeart?.x, restored);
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
        x: 1196, y: 337,
        onProgress: (cursor, length) => this.bird?.pivot(cursor / length, true),
        fontSize: 32,
        frame: "banner",
        ...this.storyChoice(() => whistle, () => this.settleSongbird(true), () => this.answerSongbird()),
      });
      const leave: TextWordTarget = this.makeSongbirdWord({
        scene: this,
        word: "leave it be",
        x: 1594, y: 337,
        onProgress: (cursor, length) => this.bird?.pivot(cursor / length, false),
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
      this.showSongbirdCompanion();
      this.time.delayedCall(1450, () => this.dismissSongbirdCompanion(1560, 380));
      this.readThen(() => {
        if (this.songbirdCompanion) this.dismissSongbirdCompanion(1560, 380);
        this.startTrueNamePassage();
      });
    } else {
      this.time.delayedCall(600, () => this.startTrueNamePassage());
    }
  }

  private settleSongbird(call: boolean): void {
    this.store.update(s => {
      this.companionAwarded = rememberCompanionDecision(s, "clockwork-forge", call ? "accepted" : "declined") === "accepted";
      if (this.companionAwarded && !s.satchel.includes("brass-songbird")) s.satchel.push("brass-songbird");
    });
    this.settleStep(this.companionAwarded ? "companion-answer" : "true-name-intro");
  }

  private answerSongbird(): void {
    if (!this.companionAwarded) {
      this.dismissSongbirdCompanion(1590, 420);
      this.startTrueNamePassage();
      return;
    }
    const choice = this.pendingChoice;
    this.setNarrator("At your whistle, the brass bird lifts from the pipe.");
    this.band.setObjective("The brass songbird flies closer.");
    this.perchSongbirdOnWren(() => {
      if (choice !== this.pendingChoice) return;
      playBrassTrill();
      this.showSongbirdAnswer();
    });
  }

  private showSongbirdAnswer(restored = false): void {
    if (!this.pendingChoice) this.checkpoint("companion-answer");
    this.pendingChoice = null;
    this.setNarrator("The brass bird lands on your shoulder. It trills three notes — then goes still.");
    this.band.setObjective("Brass Songbird joined you. Press Enter or Space to continue.");
    if (!restored) this.pulseSongbirdCompanion();
    this.readThen(() => this.startTrueNamePassage());
  }

  private perchSongbirdOnWren(onLanded: () => void, restored = false): void {
    const bird = this.songbirdCompanion;
    if (!bird?.scene) { onLanded(); return; }
    // The shadow belongs on the pipe. Change pose only once before the
    // flight so a reload can go directly to the same settled shoulder.
    this.tweens.killTweensOf(bird);
    bird.setScale(1);
    bird.getAt<Phaser.GameObjects.Graphics>(0)?.setVisible(false);
    this.bird?.perch();
    if (this.wrenSprite?.scene) this.resetWrenToFront();
    const offset = { x: 35, y: -144 };
    const shoulder = { x: this.wrenContainer.x + offset.x, y: this.wrenContainer.y + offset.y };
    const arrive = () => {
      // Keep the near claw with the cloak, including the idle breath.
      this.bird?.land(this.wrenContainer, offset);
      onLanded();
    };
    if (restored || reducedMotion(this)) {
      bird.setPosition(shoulder.x, shoulder.y).setAlpha(1);
      arrive();
      return;
    }
    const startY = bird.y;
    this.tweens.add({
      targets: bird,
      onUpdate: (tween: Phaser.Tweens.Tween) => {
        const f = tween.progress;
        bird.y = startY + (shoulder.y - startY) * f - Math.sin(f * Math.PI) * 131;
      },
      ...shoulder,
      alpha: 1,
      duration: 640,
      ease: "Sine.easeInOut",
      onComplete: arrive,
    });
  }

  private showSongbirdCompanion(): void {
    if (this.songbirdCompanion?.scene) return;
    this.bird = new BrassBird(this);
    this.songbirdCompanion = this.bird.body;
    if (!this.companionAwarded && !reducedMotion(this)) {
      this.tweens.add({ targets: this.songbirdCompanion.setAlpha(0), alpha: 1, duration: 340 });
    }
  }

  private pulseSongbirdCompanion(): void {
    playActorAttention(this, this.songbirdCompanion, {
      scale: 1.045,
      durationMs: 940,
    });
  }

  private dismissSongbirdCompanion(x: number, y: number): void {
    this.clearSongbirdWordAnchors();
    if (!this.songbirdCompanion) return;
    if (reducedMotion(this)) this.songbirdCompanion.destroy();
    else dismissCompanionCameo(this, this.songbirdCompanion, { x, y, durationMs: 1350 });
    this.bird = undefined;
    this.songbirdCompanion = null;
  }

  // ─── True-name passage + ending ──────────────────────────────────────────────

  private startTrueNamePassage(): void {
    if (!this.pendingChoice) this.checkpoint("true-name-intro");
    this.pendingChoice = null;
    this.clearActiveTargets();
    this.room?.engrave(0, this.fork2Choice);
    this.narration.say("forge_truename_intro");
    this.band.setObjective("Read the forge's final passage. Press Enter or Space to begin.");
    this.readThen(() => this.deliverTrueNamePassage());
  }

  private deliverTrueNamePassage(): void {
    this.narration.clear();
    const passages = [
      "the forge breathes.",
      "the brass remembers.",
      "its makers are remembered.",
    ];

    this.runPassageChain(passages, ["", "", ""], () => {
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
    }, "none", "true-name");
  }

  private startEnding(): void {
    this.clearActiveTargets();
    this.room?.engrave(3, this.fork2Choice);
    this.setNarrator("Feel how warm the page is. The Forge is still breathing.");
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
    // FOUNDRY_GROUND_Y. Only the fight route hands them an advance timer.
    this.peacefulGuards = [FLOOR_SLOTS[0], FLOOR_SLOTS[3]].map(({ x }) => {
      const container = this.add.container(x, FLOOR_Y).setDepth(37);
      const sprite = this.drawGolemInto(container, false);
      return { container, sprite, keeper: new Keeper(this, container, sprite, x < this.wrenContainer.x ? 1 : -1) };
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
    return { container, sprite, keeper: new Keeper(this, container, sprite) };
  }

  /** The moving body and its timer still belong to MovingWordEnemy.
   * Its painted face and breastplate read the same cursor as the label. */
  private spawnAdvancingGolem(
    x: number,
    y: number,
    word: string,
    advanceMs: number,
    isCapitalized: boolean,
    groundY = GOLEM_SPRITE_HEIGHT / 2 + 4,
    stationed?: StaticGolem,
  ): MovingWordEnemy {
    const startX = x < this.scale.width / 2 ? -120 : this.scale.width + 120;
    const container = stationed?.container.setDepth(0) ?? this.add.container(startX, y).setAlpha(0);
    const playerX = this.wrenContainer.x;
    const facing = x < playerX ? 1 : -1;
    const keeper = stationed?.keeper ?? new Keeper(this, container, this.drawGolemInto(container, false, groundY), facing);
    // Once the decision commits, the first lowercase letter must move
    // the head from its own resting position on both live and resumed paths.
    if (stationed) keeper.respond(0);

    return new MovingWordEnemy({
      scene: this,
      typingInput: this.typingInput,
      container,
      word,
      restX: x,
      restY: y,
      // Meet the edge of the cloak instead of sliding through Wren.
      wrenX: playerX - facing * 100,
      advanceMs,
      advanceMult: this.combat.advanceMult,
      entranceMs: 700,
      idleBobDy: 0,
      bodyBreathScale: 0,
      arrivalSettleScale: 0,
      arrivalImpactKind: null,
      defeatRiseY: 0,
      knockbackMs: 600,
      knockbackPauseMs: 1200,
      dangerRampStart: DANGER_RAMP_START,
      anchorOffsetY: -118,
      // Keep readable lanes even after the body closes in on the hood.
      wordAnchorX: y === FLOOR_Y ? x : 1530,
      wordAnchorY: y === FLOOR_Y ? 602 : 300,
      fontSize: 34,
      burstColor: PALETTE_HEX.ember,
      defeatImpactKind: "ember",
      defeatImpactColor: PALETTE_HEX.ember,
      onClaim: () => listenToSpeaker(this.wrenSprite, container.x),
      onRelease: () => listenToSpeaker(this.wrenSprite, null),
      onProgress: cursor => keeper.read(word, cursor),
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
      onDefeated: self => {
        if (this.fork2Choice === "fought") this.lastGuardX = self.container.x;
        playChime();
      },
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
      onComplete: (mods, self) => {
        if (!this.typingInput.hasClaim()) listenToSpeaker(this.wrenSprite, null);
        if (mods.alt) this.chainSpark(self);
        else if (mods.spell && !isCapitalized) keeper.respond(1, 1);
      },
    });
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
      const worker = word === CABAL_PASSAGES[1] || word === CABAL_PASSAGES[2];
      const base = worker ? this.apprenticeSprite : this.apprenticeCue;
      return { x: (base?.x ?? 1280) - (worker ? 104 : 0), y: FOUNDRY_GROUND_Y - 392 };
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
    // The handle has already returned. Neither the base nor Wren's feet move.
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

  /** The near rim of the valve is left of its axle. Wren leans into it
   * from that side, then frees both hands for the apprentice. */
  private stageValveWork(step: number, f: number): void {
    const actor = this.wrenContainer;
    if (!actor?.scene || this.keepsakeSprite?.scene) return;
    this.tweens.killTweensOf(actor);
    if (step !== 0) {
      actor.x = 1100;
      setWrenPose(this.wrenSprite, "listen");
      return;
    }
    const drive = reducedMotion(this) ? 0 : pump(f);
    actor.x = 1119 - drive * 12;
    setWrenPose(this.wrenSprite, "press");
    this.wrenSprite.scaleY *= 1 - .158 * drive;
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

  private layGolemHeart(x: number): void {
    const icon = satchelIconFor("golem-heart");
    if (!icon || !this.textures.exists(icon.key) || this.fallenHeart?.scene) return;
    const heart = this.add.image(x, FOUNDRY_GROUND_Y - 22, icon.key).setDepth(5);
    heart.setScale(46 / Math.max(heart.width, heart.height));
    applySceneActorLighting(this, heart);
    this.fallenHeart = heart;
  }

  /** The same painted keepsake moves from its maker into Wren's hands. This
   * flourish never gates Continue or owns reward/save progression. */
  private showForgeKeepsake(id: string, fromX: number | undefined, restored = false): void {
    const icon = satchelIconFor(id);
    if (!icon || !this.textures.exists(icon.key)) return;
    // Keep either maker's gift in hand through the last phrase and reward.
    if (this.keepsakeSprite?.scene && this.keepsakeSprite.texture.key === icon.key) return;
    const pickup = id === "golem-heart" && this.fallenHeart?.scene ? this.fallenHeart : undefined;
    if (pickup) this.fallenHeart = undefined;
    this.clearForgeKeepsake();
    const hand = { x: 42, y: -68 };
    const end = { x: this.wrenContainer.x + hand.x, y: this.wrenContainer.y + hand.y };
    const immediate = fromX === undefined || restored || reducedMotion(this);
    const item = pickup ?? this.add.image(immediate ? end.x : fromX,
      immediate ? end.y : FOUNDRY_GROUND_Y - (id === "sabotage-wrench" ? 211 : id === "master-key" ? 115 : 190), icon.key);
    item.setDepth(61);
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
    this.fallenHeart?.destroy();
    this.fallenHeart = undefined;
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
    checkpointStep?: ForgeStep,
  ): void {
    const resume = checkpointStep ? this.savedStageData(checkpointStep) : {};
    let step = forgePassageIndex(resume.index, passages.length);
    let resumeReading = resume.reading === true;
    if (checkpointStep && this.resumeCheckpoint?.step === checkpointStep) this.resumeCheckpoint = null;
    // Restore the actual maker's handoff before the final line. The satchel
    // remains unchanged until the original reward gate.
    if (step > 2 || (step === 2 && resumeReading)) {
      if (owner === "forn") {
        this.showFornEmptyHands();
        this.showForgeKeepsake("bellows-hammer", 300, true);
      } else if (owner === "apprentices") this.showForgeKeepsake("sabotage-wrench", 1534, true);
    }
    const maker = owner === "forn" ? this.fornSprite : owner === "apprentices" ? this.apprenticeSprite : undefined;
    const light = maker ? lightMaker(this, maker, owner === "forn" ? "forn" : "apprentice") : undefined;
    const progress = (f: number) => {
      light?.(step > 2 || (step === 2 && resumeReading) ? 0 : step + f);
      if (checkpointStep === "true-name") this.room?.engrave(step + f, this.fork2Choice);
      if (checkpointStep === "forn" || checkpointStep === "cabal") {
        this.room?.operate(checkpointStep, step + f);
      }
    };
    progress(resumeReading ? 1 : 0);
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
      if (owner === "apprentices" && this.apprenticeCue?.scene && step < 3) {
        this.stageValveWork(step, resumeReading ? 1 : 0);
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
      this.band.setObjective(`Phrase ${step + 1} of ${passages.length} · Include spaces and punctuation.`);
      const naming = checkpointStep === "true-name";
      const pos = naming
        ? { x: this.scale.width * .517, y: 130 }
        : owner === "forn" && step < 2 && this.bellowsWorkstation?.scene
          ? { x: this.bellowsWorkstation.x, y: FOUNDRY_GROUND_Y - 350 }
          : this.forgePassageWordPosition(owner, word);
      // The first stroke belongs to both the machine and Wren. If motion
      // changes while typing, update the two poses from the same fraction.
      let stroke = 0;
      const machine = step !== 0 ? null : owner === "forn" ? this.bellowsWorkstation
        : owner === "apprentices" ? this.apprenticeCue : null;
      const brace = () => {
        if (step || !machine || !machine.scene || !this.wrenSprite?.scene) return;
        if (owner === "apprentices") {
          this.stageValveWork(0, stroke);
        } else {
          this.stageBellowsWork(0, true);
          if (!reducedMotion(this)) this.wrenSprite.scaleY *= 1 - .071 * pump(stroke);
        }
      };
      if (machine && machine.scene) {
        this.events.on(PRESENTATION_CHANGED, brace);
        machine.once("destroy", () => this.events.off(PRESENTATION_CHANGED, brace));
      }
      const opts: TextWordTargetOptions = {
        scene: this,
        word,
        x: pos.x,
        y: pos.y,
        fontSize: 36,
        onClaim: () => {
          if (naming && !this.companionAwarded) playWrenFocus(this.wrenSprite);
        },
        onProgress: (cursor, length) => {
          stroke = cursor / length;
          progress(stroke);
          brace();
        },
        onSettled: () => {
          const line = narratorLines[step] ?? "";
          if (checkpointStep) {
            this.settleStep(checkpointStep, { index: line ? step : step + 1, reading: !!line });
          }
        },
        onComplete: () => {
          if (checkpointStep === "forn" && step === 0) this.soundscape?.cue("forge-flame");
          else if (checkpointStep === "forn" && step === 1) this.soundscape?.cue("forge-gear");
          else if (checkpointStep === "cabal" && step === 0) this.soundscape?.cue("forge-wheel");
          if (machine?.scene) this.events.off(PRESENTATION_CHANGED, brace);
          if (step === 2) light?.(0);
          if (!this.keepsakeSprite?.scene && !this.companionAwarded) playWrenAction(this.wrenSprite, {
            faceLeft: owner === "forn" ? step >= 2 : owner === "apprentices" ? false : undefined,
            cast: naming,
          });
          if (owner === "forn" && step < 2 && this.bellowsWorkstation?.scene) this.workBellows(step === 1);
          if (owner === "forn") {
            playActorAttention(this, this.fornSprite, {
              tint: PALETTE_HEX.ember,
            });
          }
          const line = narratorLines[step] ?? "";
          step++;
          this.clearActiveTargets();
          if (owner === "forn" && word === FORN_PASSAGES[2]) {
            this.showFornEmptyHands();
            // The painted hammer is in his screen-left glove, 100px left of his anchor.
            this.showForgeKeepsake("bellows-hammer", 300);
          } else if (owner === "apprentices" && word === CABAL_PASSAGES[2]) {
            this.showForgeKeepsake("sabotage-wrench", 1534);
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
      if (owner === "forn" && step < 2 && this.bellowsWorkstation?.scene) {
        target = this.makeForgeChoiceWord(this.bellowsWorkstation, opts, {
          sourceOffsetX: step === 0 ? -125 : 6,
          sourceOffsetY: step === 0 ? -168 : -84,
        });
      } else if (owner === "apprentices") {
        target = step === 1 || step === 2
          ? this.makeForgeChoiceWord(this.apprenticeSprite, opts, { sourceOffsetX: -62, sourceOffsetY: -202 })
          : this.makeForgeChoiceWord(this.apprenticeCue, opts, { sourceOffsetX: -64, sourceOffsetY: -58 });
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
    if (idx === 0) return { x: cueX + 232, y: CATWALK_Y - 91 };
    if (idx === 1) return { x: cueX + 226, y: CATWALK_Y - 159 };
    return { x: cueX + 68, y: CATWALK_Y - 133 };
  }

  /** Walk to the typed position, including when the cursor backtracks.
   * Collapse a run of fast keys into one step, never a queue of tweens. */
  private crossCatwalk(index: number, f: number): void {
    const wren = this.wrenContainer;
    if (!wren?.scene) return;
    const start = index ? this.catwalkWrenX(index - 1) : this.catwalkEntranceWrenX();
    const x = start + (this.catwalkWrenX(index) - start) * f;
    const crouch = index === 1 && f > 0 || index === 2 && f >= .75;
    const settle = () => {
      wren.x = x;
      setWrenPose(this.wrenSprite, crouch ? "duck" : f ? "listen" : "front");
    };
    this.catwalkResponse?.(f);
    this.tweens.killTweensOf(wren);
    wren.setY(CATWALK_SURFACE_Y);
    if (reducedMotion(this) || Math.abs(wren.x - x) < 2) { settle(); return; }
    setWrenPose(this.wrenSprite, crouch ? "duck" : "walk", !crouch && x < wren.x);
    this.tweens.add({ targets: wren, x, duration: Math.min(215, 90 + Math.abs(x - wren.x)),
      ease: "Sine.easeOut", onComplete: settle });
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
    setWrenPose(this.wrenSprite, "walk", x < this.wrenContainer.x);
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

    if (reducedMotion(this)) {
      this.tweens.killTweensOf(this.wrenContainer);
      this.wrenContainer.setPosition(this.scale.width / 2, FOUNDRY_GROUND_Y);
      this.swapWrenFootingToFoundry();
      setWrenPose(this.wrenSprite, "front");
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
            playInteraction("step");
            walkStep(idx + 1);
            return;
          }
          this.swapWrenFootingToFoundry(true);
          setWrenPose(this.wrenSprite, "front");
          playInteraction("step");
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

  private swapWrenFootingToFoundry(descending = false): void {
    this.wrenFootLock?.destroy();
    // The upper walkway falls out of sight as the foreground steps fade.
    for (const layer of [this.catwalkDeck, this.catwalkLip]) {
      if (!layer?.scene) continue;
      if (!descending) layer.destroy();
      else this.tweens.add({ targets: layer, alpha: 0, duration: 420, onComplete: () => layer.destroy() });
    }
    this.catwalkDeck = this.catwalkLip = undefined;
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
    // Redraw a half-crossed obstacle immediately if motion is disabled.
    let fraction = 0;
    const draw = this.catwalkResponse;
    const refresh = () => draw?.(fraction);
    this.catwalkResponse = f => { fraction = f; refresh(); };
    this.events.on(PRESENTATION_CHANGED, refresh);
    cue.once("destroy", () => this.events.off(PRESENTATION_CHANGED, refresh));
    refresh();
    if (reducedMotion(this)) cue.setAlpha(1);
    else this.tweens.add({ targets: cue, alpha: 1, duration: 310, ease: "Sine.easeOut" });
  }

  private drawLooseGrateCue(x: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, CATWALK_Y + 5).setDepth(-2).setAlpha(0);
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

    const corner = this.add.graphics().setPosition(56, -22).setName("loose-grate");
    corner.fillStyle(0x301f16).fillRoundedRect(0, -7, 50, 15, 3);
    corner.lineStyle(2, 0x9a6740, .8).strokeRoundedRect(0, -7, 50, 15, 3);
    corner.fillStyle(0xc6915a).fillCircle(5,1,3).fillCircle(43,0,3);
    const slivers = this.add.graphics();
    c.add([g, corner, slivers]);
    this.catwalkResponse = f => {
      if (!corner.active) return;
      const weight = part((f - .5) * 2);
      corner.setRotation(reducedMotion(this) ? 0 : -.48 * (1 - weight));
      const light = slivers.clear().setAlpha(reducedFlashes(this) ? .56 : 1);
      for (const [i,sx] of [-63,-22,18,59].entries()) {
        trace(light, [[sx,-20],[sx+4,17]], f*4-i, 0xffb462, 2.6);
      }
      wash(light, 91, -28, 92, 69, 0xff9f46, .5 * (1 - weight));
      wash(light, -93+186*f, 7, 147, 60, 0xffba60, .62 * pump(f));
    };
    return c;
  }

  private drawSteamPipeCue(x: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, CATWALK_Y - 41).setDepth(-2).setAlpha(0);
    const pipe = this.add.graphics();
    // Bring the overhead section above Wren's lowered hood. The bottom of
    // the cross pipe settles at 287, the crouched head at 304.
    pipe.y = -37;
    // The right elbow returns into a riser bolted onto the actual catwalk.
    const footY = CATWALK_SURFACE_Y - c.y - pipe.y;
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
    pipe.lineBetween(-70, -86, 124, -86);
    pipe.lineStyle(14, 0x1a1411, 0.96);
    pipe.lineBetween(-70, -84, 126, -84);
    pipe.lineStyle(5, 0x6f5338, 0.68);
    pipe.lineBetween(-70, -92, 118, -92);
    pipe.fillStyle(0x3c3026).fillRoundedRect(-80, -100, 22, 29, 4);
    pipe.lineStyle(2, 0x927557, .72).strokeRoundedRect(-80, -100, 22, 29, 4);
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

    const jet = this.add.graphics().setPosition(88, pipe.y - 59).setName("steam-jet");
    c.add(jet);
    let amount = 0;
    const mist = (time: number) => {
      const g = jet.clear().setAlpha(reducedFlashes(this) ? .54 : 1);
      const phase = reducedMotion(this) ? 0 : time / 1650;
      const air = 1 - .86 * part((amount - .25) / .75);
      wash(g, 0, 5, 55, 27, 0xffe6ae, .8 * air);
      for (let i = 0; i < 9; i++) {
        const r = (phase + i/9) % 1;
        const dx = Math.sin(r*10 + i) * 18 * r;
        const dy = 94 * r * air;
        wash(g, dx - 46*r*amount, dy, 23+76*r, 28+33*r, 0xffecd2, (1-r) * .58 * air);
      }
      trace(g, [[0,-9],[26,-9],[34,-28],[38,-28],[38,footY+55]], amount, 0xeab577, 2.4, .78);
    };
    this.catwalkResponse = f => { amount = f; mist(this.time.now); };
    // Render only while this jet is on screen and motion is enabled.
    let previous = 0;
    const drift = (time: number) => {
      if (time - previous < 66 || reducedMotion(this) || amount >= 1) return;
      previous = time;
      mist(time);
    };
    this.events.on("update", drift);
    jet.once("destroy", () => this.events.off("update", drift));
    return c;
  }

  private drawRailGripCue(x: number): Phaser.GameObjects.Container {
    const c = this.add.container(x, CATWALK_Y - 11).setDepth(-2).setAlpha(0);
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

    const brace = this.add.graphics().setName("rail-brace");
    c.add([g, brace]);
    let amount = 0;
    this.catwalkResponse = f => {
      amount = f;
      g.rotation = brace.rotation = 0;
      const light = brace.clear().setAlpha(reducedFlashes(this) ? .6 : 1);
      // Fixed uprights, a worn brass grip at the kneeling hand, and two bolts.
      light.lineStyle(7, 0x906137, .88).lineBetween(-61, -15, -20, -13);
      trace(light,[[-48,-15],[0,-12],[94,-8],[94,-47]], f, 0xffc06d, 3.4);
      wash(light,-43,-15,96,81,0xffba67,.34+.51*f);
      for (const [i,bx] of [62,94].entries()) {
        wash(light,bx,-47,75,58,0xffcd74,.75*part(4*f-2-i));
      }
    };
    const rattle = (time: number) => {
      const motion = reducedMotion(this) ? 0 : 1-amount;
      g.rotation = brace.rotation = Math.sin(time / 112) * .018 * motion;
    };
    this.events.on("update", rattle);
    g.once("destroy", () => this.events.off("update", rattle));
    return c;
  }

  private dismissCatwalkCue(animate = true): void {
    this.releaseCatwalkCueWordAnchor();
    this.catwalkResponse = undefined;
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
    if (!animate || reducedMotion(this)) {
      cue.destroy();
      return;
    }
    this.tweens.add({
      targets: cue,
      alpha: 0,
      duration: 240,
      ease: "Sine.easeIn",
      onComplete: () => cue.destroy(),
    });
  }

  private attachCatwalkCueWordAnchor(idx: number, target: TextWordTarget): void {
    const cue = this.catwalkCue;
    if (!cue?.scene) return;
    this.releaseCatwalkCueWordAnchor();
    const sourceOffsetY = idx === 1 ? -100 : idx === 2 ? -50 : -16;
    this.catwalkCueWordAnchor = attachWordBodyAnchor(
      this,
      cue,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      {
        color: PALETTE_HEX.ember,
        alpha: 0.14,
        depth: -1,
        sourceOffsetX: idx === 1 ? 88 : idx === 2 ? 79 : 87,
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
    // On a pair of story banners, erasing the entire choice must bring
    // both options back. Keep a lone command or a moving enemy targeted.
    if (key === "Backspace" && this.typingInput.hasClaim() && !this.typingInput.hasTypedPrefix()
        && this.typingInput.visibleWords()[0]?.choice) {
      this.typingInput.handleChar("Escape");
    }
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
    if (!this.songbirdCompanion?.scene || !this.revisit) {
      listenToSpeaker(this.wrenSprite, speaker?.scene ? speaker.getWorldTransformMatrix().tx : memory);
    }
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
    // The object the player is touching owns its response and the final stroke.
    return new TextWordTarget({ outline: true, depth: 70, burstColor: null, ...opts });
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

  private makeCommandGolemWord(opts: TextWordTargetOptions): TextWordTarget {
    return this.makeForgeChoiceWord(this.bossContainer, opts, { sourceOffsetY: -150 }, this.bossWordAnchors);
  }

  private makeStaticGolemWord(golem: StaticGolem, opts: TextWordTargetOptions): TextWordTarget {
    return this.makeForgeChoiceWord(golem.container, opts, { sourceOffsetY: -76 }, this.tutorialWordAnchors);
  }

  private makeFornWord(opts: TextWordTargetOptions): TextWordTarget {
    return this.makeForgeChoiceWord(this.fornSprite, opts, { sourceOffsetY: -128 }, this.fornWordAnchors);
  }

  private makeSongbirdWord(opts: TextWordTargetOptions): TextWordTarget {
    return this.makeForgeChoiceWord(this.songbirdCompanion, opts, { sourceOffsetY: -54 }, this.songbirdWordAnchors);
  }

  /** A quiet guide from the lettering to the part doing the work. Use the
   * same lifetime for ordinary typing, Shift, Alt and interrupted choices. */
  private makeForgeChoiceWord(
    body: Phaser.GameObjects.Container | Phaser.GameObjects.Image | null | undefined,
    opts: TextWordTargetOptions,
    cue: { color?: number; sourceOffsetX?: number; sourceOffsetY?: number } = {},
    anchors = this.forkChoiceWordAnchors,
  ): TextWordTarget {
    if (!body?.scene) return this.makeWord(opts);
    const release = () => {
      body.off("destroy", release);
      guide.destroy();
      const index = anchors.indexOf(handle);
      if (index >= 0) anchors.splice(index, 1);
    };
    const target = this.makeWord({
      ...opts,
      onClaim: mods => {
        if (body.active) listenToSpeaker(this.wrenSprite, body.x);
        opts.onClaim?.(mods);
      },
      onRelease: () => {
        listenToSpeaker(this.wrenSprite, null);
        opts.onRelease?.();
      },
      onSettled: () => {
        release();
        opts.onSettled?.();
      },
    });
    const guide = attachWordBodyAnchor(this, body,
      () => ({ x: target.getAnchorX(), y: target.getAnchorY() }),
      { color: PALETTE_HEX.ember, alpha: .14, depth: 44, sourceOffsetY: -56, targetOffsetY: 24, ...cue });
    const handle = { update: () => guide.update(), destroy: release };
    anchors.push(handle);
    body.once("destroy", release);
    return target;
  }

  private clearBossWordAnchors(): void {
    for (const anchor of this.bossWordAnchors.splice(0)) anchor.destroy();
  }

  private clearTutorialWordAnchors(): void {
    for (const anchor of this.tutorialWordAnchors.splice(0)) anchor.destroy();
  }

  private clearFornWordAnchors(): void {
    for (const anchor of this.fornWordAnchors.splice(0)) anchor.destroy();
  }

  private clearForkChoiceWordAnchors(): void {
    for (const anchor of this.forkChoiceWordAnchors.splice(0)) anchor.destroy();
  }

  private clearSongbirdWordAnchors(): void {
    for (const anchor of this.songbirdWordAnchors.splice(0)) anchor.destroy();
  }

  private clearActiveTargets(): void {
    this.clearBossWordAnchors();
    this.clearTutorialWordAnchors();
    this.clearFornWordAnchors();
    this.clearForkChoiceWordAnchors();
    this.clearSongbirdWordAnchors();
    this.releaseCatwalkCueWordAnchor();
    for (const t of this.activeTargets) {
      this.typingInput.unregister(t);
      t.destroy();
    }
    this.activeTargets = [];
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────────

  private drawCatwalk(): void {
    // A suspended iron walkway for Wren to stand on. Keep it tied to Wren's
    // actual foot line; a taller full-width plate reads like UI chrome over the
    // painting instead of a ledge inside the forge.
    const g = this.catwalkDeck = this.add.graphics().setDepth(-4);
    const w = this.scale.width;
    const surfaceY = CATWALK_Y + 20;
    // Short brackets return into the underside of the deck. Long vertical
    // posts would end unsupported in front of the open heart below.
    for (const sx of [150, 470, 820, 1100, 1450, 1770]) {
      g.fillStyle(0x17100d, .94).fillTriangle(sx-30, surfaceY+9, sx+30, surfaceY+9, sx, surfaceY+34);
      g.lineStyle(2,0x795538,.53).lineBetween(sx-25,surfaceY+11,sx,surfaceY+31);
      g.fillStyle(0xb78642,.64).fillCircle(sx,surfaceY+19,3);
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
    const lip = this.catwalkLip = this.add.graphics().setDepth(4);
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

  /** The Command-Golem's scale is set on the parent, including its contact shadow. */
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
