// A typeable word floating above an in-world thing.
//
// The text is rendered as two parts: the already-typed prefix (bright) and
// the remaining suffix (dim). When the player completes the word, the
// onComplete callback runs — that's where the scene applies the in-world
// effect (open the portal, defeat the wolf, light the lantern, etc.).

import type Phaser from "phaser";
import {
  getActiveAccessibility,
  getTypingFontFamily,
  getWordSizeScale,
  useCompactHighContrastPlates,
} from "./accessibility";
import { PALETTE, PALETTE_HEX, SERIF } from "./palette";
import type { WordTarget } from "./typingInput";
import {
  isNineSlicePlate,
  makeWordRibbon,
  type UiPlateObject,
  UI_HEX,
} from "./ui/uiTheme";
import { playWordCompleteBurst } from "./vfx";

export interface TextWordTargetOptions {
  scene: Phaser.Scene;
  word: string;
  x: number;
  y: number;
  /** Optional render depth for scenes where the word must sit above an actor/body. */
  depth?: number;
  /** Optional scroll factor (use 0 for screen-locked HUD/one-shot targets). */
  scrollFactor?: number;
  fontSize?: number;
  /** Higher wins on first-letter ties. Default 0. */
  priority?: number;
  onComplete: () => void;
  /** Fired instead of onComplete when the target was claimed in spell mode
   *  (first letter typed with Shift held). If omitted, onComplete runs
   *  normally and spell mode is purely cosmetic. */
  onSpellComplete?: () => void;
  /** Fired instead of onComplete/onSpellComplete when the claim landed with
   *  Alt held (the "wild" variant — Forge spark-chain, etc.). If omitted,
   *  Alt claims fall back to onSpellComplete or onComplete. */
  onAltSpellComplete?: () => void;
  /** Color (hex) for the radial burst when the word completes. Defaults to
   *  brass. Pass `null` to suppress the burst entirely (e.g. for very
   *  small text where the burst would feel oversized). */
  burstColor?: number | null;
  /** When true, matching is case-sensitive — uppercase characters require
   *  Shift, lowercase forbids it. The controller compares the raw keystroke
   *  against the preserved-case word both for pre-claim prefix narrowing
   *  and mid-claim advancement. Off by default; most targets are case-
   *  insensitive. Used by the Clockwork Forge's capital-as-command
   *  curriculum mechanic. */
  caseSensitive?: boolean;
  /** When true, UNtyped punctuation marks (. , ? ! ; :) render as a neutral
   *  placeholder (·) instead of the real glyph, so the player can't just read
   *  the mark off the word — they must supply it from context. Typed marks show
   *  real (correct-ward feedback). Matching is unaffected (display-only). Used
   *  by the Haunted Wood's directional warding. Off by default. */
  maskMarks?: boolean;
  /** When true, a mid-claim miss snaps the cursor back to the word's start in
   *  ALL difficulty modes (not just Standard/Purist) — the Sky-Island "sealed
   *  scroll" no-miss temple: one slip and the scroll reseals. Off by default. */
  resetOnMiss?: boolean;
  /** Fired on every mid-claim miss (a wrong character typed). The sealed-scroll
   *  temple uses it to flash the reseal. Independent of the controller's own
   *  difficulty-based miss handling. NOT fired when the miss is pardoned by a
   *  forgive-reset (see setForgiveResets) — onResetForgiven fires instead. */
  onMiss?: () => void;
  /** Fired instead of onMiss when a would-be cursor reset is PARDONED by a
   *  forgive-reset token (Tier 4 `unseal` — the Master Key reopening a resealed
   *  scroll). The typed progress is kept. */
  onResetForgiven?: () => void;
  /** Called when this target locks in to the typing controller (first matching
   *  letter typed). Use for character-facing reactions like Wren leaning toward
   *  the target. */
  onClaim?: (mods: { spell: boolean; alt: boolean }) => void;
  /** Called when a mid-claim target is released without completing — e.g. the
   *  player backspaced out of it. */
  onRelease?: () => void;
  /** Called after each correct character advances this target. Combat owners
   *  use this to make the body/banner react while typing is in progress. */
  onAdvance?: (cursor: number, wordLength: number) => void;
  /** Optional anchor sprite to flash/shake when the player misses. */
  anchor?: Phaser.GameObjects.GameObject & {
    setTint?: (tint: number) => void;
    clearTint?: () => void;
  };
  /** UI-cohesion pass: a dark legibility stroke around the glyphs so a word reads
   *  cleanly against busy painted art (TTT's outlined in-world words). Off by default. */
  outline?: boolean;
  /** UI-cohesion pass: draw a framed dark plate behind the word — used for choice
   *  "banners" so a fork reads as a pickable option, not bare floating text. */
  frame?: "banner";
  /** Visual ink theme. Use `"parchment"` on cream scrolls/cards so untyped text
   *  renders in deep ink instead of cream-on-cream. Defaults to `"dark"`. */
  theme?: "dark" | "parchment";
  /** Draw a compact dark pill behind the glyphs for high-contrast legibility. */
  highContrastPlate?: boolean;
  /** Optional low-emphasis resting alpha. The word brightens while claimed or
   *  candidate-matched, then settles back to this value. */
  idleAlpha?: number;
  /** Suppress the painted dark ribbon plate behind outlined in-world words
   *  (e.g. parchment modals or bespoke boss title treatments). */
  noPlate?: boolean;
  /** Allow clicking/tapping the word directly as an accessibility fallback for
   *  menu/navigation options and choice banners. Auto-enabled for frame:"banner". */
  clickable?: boolean;
}

/** Replace punctuation marks with a neutral placeholder for masked display. */
const WARD_MARK_PLACEHOLDER = "·";
function maskWardMarks(text: string): string {
  return text.replace(/[.,?!;:]/g, WARD_MARK_PLACEHOLDER);
}

/** Replace every non-space char with a faded placeholder — the Sky-Island
 *  lantern-beam "eats" the letters you haven't typed yet (read-ahead pressure).
 *  Spaces are kept so word breaks don't collapse. Display-only; matching is
 *  unaffected, so a player who read ahead can still type through the blur. */
const SUFFIX_EAT_PLACEHOLDER = "·";
export function maskSuffix(text: string): string {
  return text.replace(/[^ ]/g, SUFFIX_EAT_PLACEHOLDER);
}

const BANNER_TEXT_MAX_W = 520;
const BANNER_MIN_FONT_SIZE = 34;
const BANNER_PAD_X = 44;
const BANNER_PAD_Y = 22;
const PARCHMENT_INK = "#2a1f12";
const PARCHMENT_TYPED = "#9e4a1c";
const PARCHMENT_CANDIDATE = "#215a78";
const SPELL_TYPED = "#fff4cc";
const SPELL_EMBER = "#ff8b5a";
const SPELL_WILD = "#7be3ff";
const DIMMED_ALPHA = 0.4;

/** State for the Tier 4 forgive-reset (unseal) machine. `tokens` = pardons
 *  left; `pending` collapses the TWO resetCursor() calls a single miss triggers
 *  (the target's resetOnMiss path + the controller's difficulty path) into ONE
 *  token spend. Callers clear `pending` at the start of each miss. */
export interface ForgiveResetState {
  tokens: number;
  pending: boolean;
}

/** Pure decision for one resetCursor() call: pardon (keep progress) while a
 *  token is available or a pardon is already in flight this miss, else reset.
 *  Exported so the subtle double-call guard is unit-tested without Phaser. */
export function applyForgiveReset(s: ForgiveResetState): {
  didReset: boolean;
  next: ForgiveResetState;
} {
  if (s.tokens > 0 || s.pending) {
    if (!s.pending) {
      return { didReset: false, next: { tokens: s.tokens - 1, pending: true } };
    }
    return { didReset: false, next: { tokens: s.tokens, pending: true } };
  }
  return { didReset: true, next: s };
}

export class TextWordTarget implements WordTarget {
  private readonly typedText: Phaser.GameObjects.Text;
  private readonly remainingText: Phaser.GameObjects.Text;
  private readonly caretBar: Phaser.GameObjects.Rectangle;
  private readonly container: Phaser.GameObjects.Container;
  private readonly word: string;
  private readonly caseWord: string;
  private readonly displayWord: string;
  private readonly isParchment: boolean;
  private cursor = 0;
  private complete = false;
  private claimed = false;
  private dimmed = false;
  private candidate = false;
  private spellClaimed = false;
  private altClaimed = false;
  private danger = 0;
  private suffixMasked = false;
  private bannerW = 0;
  private bannerH = 0;
  private plateObject?: UiPlateObject;
  private idleFloatTween: Phaser.Tweens.Tween | null = null;
  private claimScaleTween: Phaser.Tweens.Tween | null = null;
  private hiddenTween: Phaser.Tweens.Tween | null = null;
  private shakeOffsetX = 0;
  private shakeTween: Phaser.Tweens.Tween | null = null;
  // Tier 4 `unseal`: number of cursor-resets to PARDON (keep progress) before
  // the target resets for real. `resetForgivenPending` collapses the two
  // resetCursor() calls a single miss triggers (the target's own resetOnMiss +
  // the controller's difficulty reset) into ONE token spend.
  private forgiveResets = 0;
  private resetForgivenPending = false;

  readonly priority: number;

  constructor(private readonly opts: TextWordTargetOptions) {
    const prefs = getActiveAccessibility();
    const fontSize = Math.round((opts.fontSize ?? 56) * getWordSizeScale());
    this.isParchment = opts.theme === "parchment";
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: getTypingFontFamily(SERIF),
      fontSize: `${fontSize}px`,
    };

    this.displayWord = opts.word;
    this.word = opts.word.toLowerCase();
    this.caseWord = opts.word;
    this.priority = opts.priority ?? 0;
    this.typedText = opts.scene.add
      .text(0, 0, "", {
        ...style,
        color: this.isParchment ? PARCHMENT_TYPED : PALETTE.brass,
      })
      .setOrigin(0, 0.5);
    this.remainingText = opts.scene.add
      .text(0, 0, this.displayWord, {
        ...style,
        color: this.isParchment ? PARCHMENT_INK : PALETTE.cream,
      })
      .setOrigin(0, 0.5);
    this.caretBar = opts.scene.add
      .rectangle(0, Math.round(fontSize * 0.44), Math.max(10, Math.round(fontSize * 0.42)), 3, this.isParchment ? 0x9e4a1c : PALETTE_HEX.brass)
      .setOrigin(0, 0.5)
      .setVisible(false);

    this.container = opts.scene.add
      .container(opts.x, opts.y, [this.typedText, this.remainingText, this.caretBar])
      .setSize(this.remainingText.width, this.remainingText.height);
    if (opts.depth !== undefined) this.container.setDepth(opts.depth);
    if (opts.scrollFactor !== undefined) this.container.setScrollFactor(opts.scrollFactor);

    // UI-cohesion: a dark stroke makes the word legible on busy painted art.
    // Parchment-theme ink omits the heavy dark halo so it reads as clean ink.
    if (opts.outline && !this.isParchment) {
      this.typedText.setStroke("#0b0a0f", 5);
      this.remainingText.setStroke("#0b0a0f", 5);
    }
    // Painted dark word ribbon behind outlined / combat / high-contrast words so
    // in-world prompts read as storybook nameplates instead of stray floating text.
    if (
      (opts.outline || opts.highContrastPlate || useCompactHighContrastPlates()) &&
      opts.frame !== "banner" &&
      !this.isParchment &&
      !opts.noPlate
    ) {
      const pw = Math.max(136, this.remainingText.width + 88);
      const ph = Math.max(44, this.remainingText.height + 20);
      const plate = makeWordRibbon(opts.scene, pw, ph, {
        alpha: prefs.highContrastPlates ? 0.98 : 0.88,
      });
      this.plateObject = plate;
      this.container.addAt(plate, 0);
    }
    // UI-cohesion: a painted hammered-brass ribbon behind the word turns a fork
    // or prompt into a tactile storybook banner.
    if (opts.frame === "banner") {
      this.fitBannerText(fontSize);
      this.container.setSize(this.remainingText.width, this.remainingText.height);
      const w = Math.max(176, this.remainingText.width + Math.max(BANNER_PAD_X, 118));
      const h = Math.max(56, this.remainingText.height + Math.max(BANNER_PAD_Y, 28));
      this.bannerW = w;
      this.bannerH = h;
      const plate = makeWordRibbon(opts.scene, w, h, {
        alpha: prefs.highContrastPlates ? 0.99 : 0.95,
      });
      this.plateObject = plate;
      this.container.addAt(plate, 0);
    }

    this.relayout();
    this.container.setAlpha(this.restingAlpha());
    if (opts.clickable || opts.frame === "banner") {
      this.enableClickFallback();
    }
  }

  private clickFallbackEnabled = false;

  /** Make this word target clickable/tappable as an accessibility fallback. */
  enableClickFallback(): void {
    if (this.clickFallbackEnabled) return;
    this.clickFallbackEnabled = true;
    const hitW = Math.max(80, (this.bannerW || this.remainingText.width + 28));
    const hitH = Math.max(40, (this.bannerH || this.remainingText.height + 16));
    const hit = this.opts.scene.add
      .rectangle(0, 0, hitW, hitH, 0x000000, 0)
      .setInteractive({ useHandCursor: true });
    hit.on("pointerover", () => {
      if (this.complete) return;
      this.remainingText.setColor(this.isParchment ? PARCHMENT_TYPED : "#ffe6a0");
      this.tweenScaleTo(1.03, 90);
    });
    hit.on("pointerout", () => {
      if (this.complete) return;
      this.applyDim();
      this.tweenScaleTo(1, 90);
    });
    hit.on("pointerdown", () => {
      if (this.complete) return;
      this.complete = true;
      this.cursor = this.caseWord.length;
      this.relayout();
      this.opts.onComplete();
    });
    this.container.add(hit);
  }

  private fitBannerText(initialFontSize: number): void {
    for (
      let size = initialFontSize;
      size > BANNER_MIN_FONT_SIZE && this.remainingText.width > BANNER_TEXT_MAX_W;
      size -= 1
    ) {
      const nextSize = size - 1;
      this.typedText.setFontSize(nextSize);
      this.remainingText.setFontSize(nextSize);
    }
  }

  remaining(): string {
    return this.word.slice(this.cursor);
  }

  /** Preserved-case version of remaining(). Used by the typing controller
   *  for case-sensitive prefix matching and mid-claim advancement. */
  rawRemaining(): string {
    return this.caseWord.slice(this.cursor);
  }

  caseSensitive(): boolean {
    return this.opts.caseSensitive === true;
  }

  isComplete(): boolean {
    return this.complete;
  }

  advance(): void {
    this.cursor += 1;
    if (this.cursor >= this.word.length) {
      this.complete = true;
    }
    this.relayout();
    this.opts.onAdvance?.(this.cursor, this.word.length);
  }

  /**
   * Reverse the cursor by one character. Returns true on success; false if
   * we're already at the word's start (caller should fall through to release
   * the claim entirely). The target stays claimed and stays visible — only
   * the typed prefix shrinks by one letter.
   */
  reverse(): boolean {
    if (this.cursor === 0) return false;
    this.cursor -= 1;
    this.complete = false;
    this.relayout();
    return true;
  }

  /**
   * Snap the cursor back to the word's start without releasing the claim.
   * Used by purist mode — a typo wipes typing progress on the claimed word
   * but the target stays selected, so the player doesn't have to re-find it.
   */
  /** Tier 4 `unseal`: pardon the next `n` cursor-resets (keep typed progress)
   *  before the target resets for real. Used by the Sky sealed-scroll temple,
   *  fed from the grace pool. */
  setForgiveResets(n: number): void {
    this.forgiveResets = Math.max(0, n);
  }

  resetCursor(): void {
    if (this.cursor === 0) return;
    const { didReset, next } = applyForgiveReset({
      tokens: this.forgiveResets,
      pending: this.resetForgivenPending,
    });
    this.forgiveResets = next.tokens;
    this.resetForgivenPending = next.pending;
    if (!didReset) return;
    this.cursor = 0;
    this.complete = false;
    this.relayout();
  }

  /** Reset only the current word inside a multi-word phrase (so a Standard-mode
   *  typo on a 45-char banner doesn't wipe the entire sentence). Falls back to
   *  full resetCursor() on single words or `resetOnMiss` sealed scrolls. */
  resetWordCursor(): void {
    if (this.cursor === 0) return;
    if (this.opts.resetOnMiss || !this.word.includes(" ")) {
      this.resetCursor();
      return;
    }
    const { didReset, next } = applyForgiveReset({
      tokens: this.forgiveResets,
      pending: this.resetForgivenPending,
    });
    this.forgiveResets = next.tokens;
    this.resetForgivenPending = next.pending;
    if (!didReset) return;
    const lastSpace = this.word.lastIndexOf(" ", Math.max(0, this.cursor - 1));
    this.cursor = lastSpace >= 0 ? lastSpace + 1 : 0;
    this.complete = false;
    this.relayout();
  }

  /**
   * Drive the word's color toward "danger" as a wolf advances on Wren.
   * `level` is 0..1 — at 0 the word stays cream/ink, at 1 it's full ember-red.
   * Plays cleanly with the dim/candidate/spell color rules in applyDim().
   */
  setDanger(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    if (Math.abs(clamped - this.danger) < 0.01) return;
    this.danger = clamped;
    this.applyDim();
  }

  miss(): void {
    const anchor = this.opts.anchor;
    if (anchor?.setTint) {
      anchor.setTint(0xff7766);
      this.opts.scene.time.delayedCall(120, () => {
        if ((anchor as { active?: boolean }).active !== false && anchor.scene) {
          anchor.clearTint?.();
        }
      });
    }
    // Shake inner glyph offset rather than container.x so rapid typos never
    // drift the anchor or fight MovingWordEnemy.setAnchorX().
    this.shakeTween?.stop();
    const state = { x: -6 };
    this.shakeOffsetX = -6;
    this.relayout();
    this.shakeTween = this.opts.scene.tweens.add({
      targets: state,
      x: 0,
      duration: 90,
      ease: "Sine.easeOut",
      onUpdate: () => {
        if (!this.container.scene) return;
        this.shakeOffsetX = state.x;
        this.relayout();
      },
      onComplete: () => {
        this.shakeTween = null;
        this.shakeOffsetX = 0;
        if (this.container.scene) this.relayout();
      },
    });
    // Sealed-scroll no-miss: snap back to the start regardless of difficulty,
    // then let the scene flash the reseal — UNLESS a forgive-reset token pardons
    // this miss (Tier 4 `unseal`), in which case progress is kept and the gentle
    // onResetForgiven cue fires instead of the harsh reseal.
    this.resetForgivenPending = false;
    const pardoned =
      this.opts.resetOnMiss && this.cursor > 0 && this.forgiveResets > 0;
    if (this.opts.resetOnMiss) this.resetCursor();
    if (pardoned) {
      this.opts.onResetForgiven?.();
    } else {
      this.opts.onMiss?.();
    }
  }

  /** Mask/unmask the untyped suffix — the Sky-Island lantern-beam "eats" the
   *  letters you haven't typed yet. Display-only; matching is unaffected, so a
   *  player who read ahead can still type through the blur. */
  setSuffixMasked(masked: boolean): void {
    if (this.suffixMasked === masked) return;
    this.suffixMasked = masked;
    this.relayout();
  }

  onClaim(mods: { spell: boolean; alt: boolean }): void {
    this.dimmed = false;
    this.claimed = true;
    this.spellClaimed = mods.spell;
    this.altClaimed = mods.alt;
    this.playClaimPulse();
    this.playBannerWake(false);
    if (mods.alt) {
      // High-contrast typed vs untyped split so the player always sees cursor position.
      this.typedText.setColor(SPELL_TYPED);
      this.remainingText.setColor(SPELL_WILD);
      this.caretBar.setFillStyle(0x7be3ff, 1);
    } else if (mods.spell) {
      this.typedText.setColor(SPELL_TYPED);
      this.remainingText.setColor(SPELL_EMBER);
      this.caretBar.setFillStyle(0xff8b5a, 1);
    } else {
      this.typedText.setColor(this.isParchment ? PARCHMENT_TYPED : PALETTE.brass);
      this.caretBar.setFillStyle(this.isParchment ? 0x9e4a1c : PALETTE_HEX.brass, 1);
    }
    this.relayout();
    this.applyDim();
    this.opts.onClaim?.(mods);
  }

  onRelease(): void {
    if (this.complete) return;
    this.tweenScaleTo(1, 100);
    this.cursor = 0;
    this.claimed = false;
    this.spellClaimed = false;
    this.altClaimed = false;
    this.candidate = false;
    this.typedText.setColor(this.isParchment ? PARCHMENT_TYPED : PALETTE.brass);
    this.remainingText.setColor(this.isParchment ? PARCHMENT_INK : PALETTE.cream);
    this.relayout();
    this.opts.onRelease?.();
  }

  onComplete(): void {
    const spell = this.spellClaimed;
    const alt = this.altClaimed;
    this.complete = true;
    this.idleFloatTween?.stop();
    this.idleFloatTween = null;
    this.claimScaleTween?.stop();
    this.claimScaleTween = null;
    this.hiddenTween?.stop();
    this.hiddenTween = null;
    this.caretBar.setVisible(false);

    // Burst on completion — turns "text fades" into "you hit the thing."
    const burstColor = this.opts.burstColor;
    if (burstColor !== null) {
      playWordCompleteBurst(
        this.opts.scene,
        this.container.x,
        this.container.y,
        { color: burstColor ?? PALETTE_HEX.brass },
      );
    }
    this.playBannerWake(true);

    // Animate fade-out asynchronously FIRST, then fire gameplay callback
    // synchronously so kills/spells have zero artificial 320ms latency.
    const fadeContainer = this.container;
    this.opts.scene.tweens.add({
      targets: fadeContainer,
      alpha: { from: fadeContainer.alpha, to: 0 },
      y: { from: fadeContainer.y, to: fadeContainer.y - 30 },
      duration: 240,
      ease: "Sine.easeOut",
      onComplete: () => {
        if (fadeContainer.scene) this.destroy();
      },
    });

    // Alt has priority over Shift when both were held.
    if (alt && this.opts.onAltSpellComplete) {
      this.opts.onAltSpellComplete();
    } else if (spell && this.opts.onSpellComplete) {
      this.opts.onSpellComplete();
    } else {
      this.opts.onComplete();
    }
  }

  setDimmed(dimmed: boolean): void {
    this.dimmed = dimmed;
    this.applyDim();
  }

  /** Tween the container's alpha for a sensory-obscure beat (e.g. Wood's mist
   *  roll). Restoring goes back to the dimmed-state alpha so this composes
   *  with setDimmed. Typing input is unaffected — the word is just hidden. */
  setHidden(hidden: boolean, durationMs = 220): void {
    const targetAlpha = hidden ? 0 : this.dimmed ? DIMMED_ALPHA : this.restingAlpha();
    this.hiddenTween?.stop();
    this.hiddenTween = this.opts.scene.tweens.add({
      targets: this.container,
      alpha: targetAlpha,
      duration: durationMs,
      ease: "Sine.easeInOut",
      onComplete: () => {
        this.hiddenTween = null;
      },
    });
  }

  /** Set the container alpha directly, bypassing the dimmed/hidden state. For
   *  owners that drive visual alpha externally on a per-frame basis (e.g.
   *  Sky-Island's lantern blur, where alpha is recomputed each tick from a
   *  proximity calculation). Caller is responsible for restoring alpha. */
  setVisualAlpha(alpha: number): void {
    this.container.setAlpha(alpha);
  }

  /** Short entrance motion for targets that are created by a room/surface
   *  state change. This keeps controls from popping on top of a painted scene
   *  while preserving immediate keyboard registration. */
  playEntryWake(opts: {
    delayMs?: number;
    durationMs?: number;
    offsetY?: number;
  } = {}): void {
    const delayMs = opts.delayMs ?? 0;
    const durationMs = opts.durationMs ?? 220;
    const offsetY = opts.offsetY ?? 12;
    const baseY = this.container.y;
    this.container.setAlpha(0);
    this.container.setY(baseY + offsetY);
    this.container.setScale(0.98);

    this.opts.scene.time.delayedCall(delayMs, () => {
      if (!this.container.scene) return;
      this.opts.scene.tweens.add({
        targets: this.container,
        alpha: this.restingAlpha(),
        y: baseY,
        scaleX: 1,
        scaleY: 1,
        duration: durationMs,
        ease: "Sine.easeOut",
      });
    });
  }

  /** Persistent, very small resting motion for static room targets. Combat
   *  owners generally drive position themselves, so scenes opt into this only
   *  for anchored hub/study labels after their entrance has settled. */
  playIdleFloat(opts: {
    delayMs?: number;
    dy?: number;
    durationMs?: number;
  } = {}): void {
    const delayMs = opts.delayMs ?? 0;
    const dy = opts.dy ?? -3;
    const durationMs = opts.durationMs ?? 1800;

    this.opts.scene.time.delayedCall(delayMs, () => {
      if (!this.container.scene || this.complete) return;
      this.idleFloatTween?.stop();
      this.idleFloatTween = this.opts.scene.tweens.add({
        targets: this.container,
        y: this.container.y + dy,
        duration: durationMs,
        yoyo: true,
        repeat: -1,
        ease: "Sine.easeInOut",
      });
    });
  }

  setCandidate(candidate: boolean): void {
    this.candidate = candidate;
    this.applyDim();
  }

  /** Reposition the floating word — used to keep it pinned above a moving
   *  enemy. */
  setAnchorX(x: number): void {
    this.container.x = x;
  }

  setAnchorY(y: number): void {
    this.container.y = y;
  }

  getAnchorX(): number {
    return this.container.x;
  }

  getAnchorY(): number {
    return this.container.y;
  }

  destroy(): void {
    this.idleFloatTween?.stop();
    this.idleFloatTween = null;
    this.claimScaleTween?.stop();
    this.claimScaleTween = null;
    this.hiddenTween?.stop();
    this.hiddenTween = null;
    this.shakeTween?.stop();
    this.shakeTween = null;
    this.container.destroy();
  }

  private tweenScaleTo(scale: number, durationMs: number): void {
    this.claimScaleTween?.stop();
    this.claimScaleTween = this.opts.scene.tweens.add({
      targets: this.container,
      scaleX: scale,
      scaleY: scale,
      duration: durationMs,
      ease: "Sine.easeOut",
      onComplete: () => {
        this.claimScaleTween = null;
      },
    });
  }

  private playClaimPulse(): void {
    this.claimScaleTween?.stop();
    this.container.setScale(1.05);
    this.claimScaleTween = this.opts.scene.tweens.add({
      targets: this.container,
      scaleX: 1,
      scaleY: 1,
      duration: 180,
      ease: "Sine.easeOut",
      onComplete: () => {
        this.claimScaleTween = null;
      },
    });
  }

  private playBannerWake(stronger: boolean): void {
    if (this.opts.frame !== "banner" || this.bannerW <= 0 || this.bannerH <= 0) {
      return;
    }
    const wake = this.opts.scene.add.graphics().setAlpha(stronger ? 0.74 : 0.58);
    wake.lineStyle(2, UI_HEX.brass, stronger ? 0.72 : 0.52);
    wake.strokeRoundedRect(
      -this.bannerW / 2 - 4,
      -this.bannerH / 2 - 4,
      this.bannerW + 8,
      this.bannerH + 8,
      10,
    );
    wake.fillStyle(
      stronger ? UI_HEX.parchment : UI_HEX.brass,
      stronger ? 0.14 : 0.09,
    );
    wake.fillRoundedRect(
      -this.bannerW / 2 + 6,
      -this.bannerH / 2 + 5,
      this.bannerW - 12,
      5,
      3,
    );
    this.container.addAt(wake, 1);
    this.opts.scene.tweens.add({
      targets: wake,
      alpha: 0,
      scaleX: stronger ? 1.055 : 1.025,
      scaleY: stronger ? 1.12 : 1.07,
      duration: stronger ? 360 : 280,
      ease: "Sine.easeOut",
      onComplete: () => wake.destroy(),
    });
  }

  private relayout(): void {
    const typed = this.displayWord.slice(0, this.cursor);
    const remaining = this.displayWord.slice(this.cursor);
    this.typedText.setText(typed);
    const displayRemaining = this.suffixMasked
      ? maskSuffix(remaining)
      : this.opts.maskMarks
        ? maskWardMarks(remaining)
        : remaining;
    this.remainingText.setText(displayRemaining);

    const totalWidth = this.typedText.width + this.remainingText.width;
    this.typedText.x = -totalWidth / 2 + this.shakeOffsetX;
    this.remainingText.x = this.typedText.x + this.typedText.width;

    const showCaret = this.claimed && !this.complete && remaining.length > 0;
    this.caretBar.setVisible(showCaret);
    if (showCaret) {
      const approxCharW = Math.max(
        10,
        displayRemaining.length > 0
          ? Math.round(this.remainingText.width / displayRemaining.length)
          : 14,
      );
      this.caretBar.setSize(approxCharW, 3);
      this.caretBar.x = this.remainingText.x;
    }
  }

  private applyDim(): void {
    const alpha = this.dimmed ? DIMMED_ALPHA : this.restingAlpha();
    this.container.setAlpha(alpha);
    const ribbon = isNineSlicePlate(this.plateObject) ? this.plateObject : null;
    if (this.dimmed) {
      ribbon?.clearTint();
      return;
    }
    // Color priority: alt > spell > candidate > danger > default.
    if (this.altClaimed) {
      ribbon?.setTint(0xbce8ff);
      return;
    }
    if (this.spellClaimed) {
      ribbon?.setTint(0xffc99e);
      return;
    }
    if (this.candidate) {
      this.remainingText.setColor(
        this.isParchment ? PARCHMENT_CANDIDATE : (PALETTE.frost ?? PALETTE.cream),
      );
      ribbon?.setTint(0xffe7b8);
      return;
    }
    if (this.danger > 0) {
      this.remainingText.setColor(this.dangerColor());
      ribbon?.setTint(this.danger > 0.55 ? 0xff9f80 : 0xffcfb8);
      return;
    }
    if (this.claimed) {
      ribbon?.setTint(0xffe9bd);
    } else {
      ribbon?.clearTint();
    }
    this.remainingText.setColor(this.isParchment ? PARCHMENT_INK : PALETTE.cream);
  }

  private restingAlpha(): number {
    if (this.claimed || this.candidate) return 1;
    return Math.max(0, Math.min(1, this.opts.idleAlpha ?? 1));
  }

  /** Linear interpolation between cream/ink and ember/crimson by the current danger level. */
  private dangerColor(): string {
    const t = this.danger;
    const lerp = (a: number, b: number): number =>
      Math.round(a + (b - a) * t);
    const r = this.isParchment ? lerp(0x2a, 0xa8) : lerp(0xf3, 0xd6);
    const g = this.isParchment ? lerp(0x1f, 0x22) : lerp(0xea, 0x75);
    const b = this.isParchment ? lerp(0x12, 0x18) : lerp(0xd2, 0x4a);
    const hex = (n: number): string => n.toString(16).padStart(2, "0");
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }
}
