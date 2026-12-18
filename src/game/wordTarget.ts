// A typeable word floating above an in-world thing.
//
// The text is rendered as two parts: the already-typed prefix (bright) and
// the remaining suffix (dim). When the player completes the word, the
// onComplete callback runs — that's where the scene applies the in-world
// effect (open the portal, defeat the wolf, light the lantern, etc.).

import Phaser from "phaser";
import { PALETTE, PALETTE_HEX, SERIF } from "./palette";
import type { WordTarget } from "./typingInput";
import { UI_HEX } from "./ui/uiTheme";
import { playWordCompleteBurst } from "./vfx";

export interface TextWordTargetOptions {
  scene: Phaser.Scene;
  word: string;
  x: number;
  y: number;
  /** Starting word lane on the painting. Only horizontal encounters use it. */
  laneX?: number;
  /** Optional render depth for scenes where the word must sit above an actor/body. */
  depth?: number;
  fontSize?: number;
  /** Higher wins on first-letter ties. Default 0. */
  priority?: number;
  onComplete: () => void;
  /** Durable bookkeeping when the typing controller settles the final character,
   * after its keystroke statistics are recorded. The visual onComplete response
   * still follows the original320ms exit animation. */
  onSettled?: () => void;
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
  direction?: string;
  relic?: boolean;
  /** Finishing one of these rules out its siblings, unlike a pack of foes. */
  choice?: boolean;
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
  /** Reflect the exact prefix in the scene, including edits, actual resets and
   * cancellation. Unlike onAdvance this never implies a successful keystroke. */
  onProgress?: (cursor: number, wordLength: number) => void;
  /** Optional anchor sprite to flash/shake when the player misses. */
  anchor?: Phaser.GameObjects.GameObject & {
    setTint?: (tint: number) => void;
    clearTint?: () => void;
  };
  /** A dark stroke separates letters from the painting. Sunlit surfaces
   * need a soft shadow and warmer gold to keep a typed prefix visible. */
  outline?: boolean | "sunlit";
  /** Choice banners retain a filled plate. Inscription labels use a quiet
   *  ruled baseline for commands attached to painted objects or architecture. */
  frame?: "banner" | "inscription";
  /** Inscribed on a prop. Only the prop may move it, even during the exit. */
  fixedToProp?: boolean;
  /** Ink on the study's light paper cards needs contrast even when dimmed. */
  paper?: boolean;
  /** Optional low-emphasis resting alpha. The word brightens while claimed or
   *  candidate-matched, then settles back to this value. */
  idleAlpha?: number;
}

/** Keep the masked ward slot visible even between narrow letters such as ll. */
const WARD_MARK_PLACEHOLDER = "\u2009·\u2009";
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
 *  Exported so the subtle double-call guard is unit-testable without Phaser. */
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
  private readonly container: Phaser.GameObjects.Container;
  private readonly word: string;
  private readonly caseWord: string;
  private readonly displayWord: string;
  private cursor = 0;
  private complete = false;
  private claimed = false;
  private dimmed = false;
  private candidate = false;
  private spellClaimed = false;
  private altClaimed = false;
  private danger = 0;
  private suffixMasked = false;
  private hidden = false;
  private bannerW = 0;
  private bannerH = 0;
  private inscriptionRule: Phaser.GameObjects.Graphics | null = null;
  private idleFloatTween: Phaser.Tweens.Tween | null = null;
  // Tier 4 `unseal`: number of cursor-resets to PARDON (keep progress) before
  // the target resets for real. `resetForgivenPending` collapses the two
  // resetCursor() calls a single miss triggers (the target's own resetOnMiss +
  // the controller's difficulty reset) into ONE token spend.
  private forgiveResets = 0;
  private resetForgivenPending = false;

  readonly priority: number;

  constructor(private readonly opts: TextWordTargetOptions) {
    const fontSize = opts.fontSize ?? 56;
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: SERIF,
      fontSize: `${fontSize}px`,
      fontStyle: opts.paper ? "bold" : "normal",
    };

    // Two views: `displayWord` keeps the original case for the UI; `word`
    // is lowercase so the typing controller's lowercased input compares
    // directly. Typed words can now be capitalized as proper nouns.
    // `caseWord` mirrors displayWord and is consumed by case-sensitive
    // matching via rawRemaining() — it's the preserved-case equivalent of
    // `word`.
    this.displayWord = opts.word;
    this.word = opts.word.toLowerCase();
    this.caseWord = opts.word;
    this.priority = opts.priority ?? 0;
    this.typedText = opts.scene.add
      .text(0, 0, "", { ...style, color: this.typedColor })
      .setOrigin(0, 0.5);
    this.remainingText = opts.scene.add
      .text(0, 0, this.displayWord, { ...style, color: this.inkColor })
      .setOrigin(0, 0.5);

    this.container = opts.scene.add
      .container(opts.x, opts.y, [this.typedText, this.remainingText])
      .setSize(this.remainingText.width, this.remainingText.height);
    if (opts.depth !== undefined) this.container.setDepth(opts.depth);

    // UI-cohesion: a dark stroke makes the word legible on busy painted art.
    if (opts.outline) {
      const width = opts.frame === "inscription" ? 3 : 5;
      const sunlit = opts.outline === "sunlit";
      for (const text of [this.typedText, this.remainingText]) {
        text.setStroke(sunlit ? "#1a1214" : "#0b0a0f", width);
        if (sunlit) text.setShadow(0, 1, "#150c0b", 6, true, true);
      }
    }
    // UI-cohesion: a framed plate behind the word turns a fork into a clear,
    // pickable banner. Sized to the full word (measured at construction) and
    // inserted behind the glyphs so the cream text reads on the dark plate.
    if (opts.frame === "banner") {
      this.fitBannerText(fontSize);
      this.container.setSize(this.remainingText.width, this.remainingText.height);
      const w = this.remainingText.width + BANNER_PAD_X;
      const h = this.remainingText.height + BANNER_PAD_Y;
      this.bannerW = w;
      this.bannerH = h;
      const plate = opts.scene.add.graphics();
      plate.fillStyle(UI_HEX.panel, 0.85);
      plate.fillRoundedRect(-w / 2, -h / 2, w, h, 9);
      plate.lineStyle(2, UI_HEX.brass, 0.9);
      plate.strokeRoundedRect(-w / 2, -h / 2, w, h, 9);
      this.container.addAt(plate, 0);
    }
    if (opts.frame === "inscription") {
      // A soft glyph shadow provides contrast on busy paintings without a
      // rectangular fill masking the object that owns the command.
      this.typedText.setShadow(0, 2, "#08090c", 5, true, true);
      this.remainingText.setShadow(0, 2, "#08090c", 5, true, true);
      this.inscriptionRule = opts.scene.add.graphics();
      const halfWidth = this.remainingText.width / 2 + 9;
      const y = this.remainingText.height / 2 + 3;
      this.inscriptionRule.lineStyle(1, UI_HEX.brass, 0.58);
      this.inscriptionRule.lineBetween(-halfWidth + 9, y, halfWidth - 9, y);
      this.inscriptionRule.lineStyle(1, UI_HEX.brass, 0.24);
      this.inscriptionRule.lineBetween(-halfWidth, y, -halfWidth + 9, y);
      this.inscriptionRule.lineBetween(halfWidth - 9, y, halfWidth, y);
      // Small cut marks belong to the same baseline; no second floating badge.
      this.inscriptionRule.lineStyle(1, UI_HEX.brass, 0.48);
      this.inscriptionRule.lineBetween(-halfWidth, y - 2, -halfWidth + 2, y + 2);
      this.inscriptionRule.lineBetween(halfWidth - 2, y + 2, halfWidth, y - 2);
      this.inscriptionRule.setAlpha(0.68);
      this.container.addAt(this.inscriptionRule, 0);
    }

    this.relayout();
    this.container.setAlpha(this.restingAlpha());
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

  visibleWord() {
    if (this.hidden || this.complete || !this.container.visible || this.container.alpha <= 0) return null;
    return { typed: this.typedText.text, remaining: this.remainingText.text, laneX: this.opts.laneX,
      direction: this.opts.direction, matchCase: this.opts.caseSensitive, relic: this.opts.relic, choice: this.opts.choice };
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

  private moveCursor(next: number): void {
    this.cursor = next;
    this.complete = next >= this.word.length;
    this.relayout();
    this.opts.onProgress?.(next, this.word.length);
  }

  advance(): void {
    this.moveCursor(this.cursor + 1);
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
    this.moveCursor(this.cursor - 1);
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
    // A pardon spends ONE token per miss even though a miss can call this twice
    // (the target's resetOnMiss path + the controller's difficulty path).
    // `resetForgivenPending` (cleared at the top of miss()) lets the second call
    // skip free; with no token left, the reset proceeds for real. The decision
    // is the pure applyForgiveReset() so the guard is unit-tested.
    const { didReset, next } = applyForgiveReset({
      tokens: this.forgiveResets,
      pending: this.resetForgivenPending,
    });
    this.forgiveResets = next.tokens;
    this.resetForgivenPending = next.pending;
    if (!didReset) return;
    this.moveCursor(0);
  }

  /**
   * Drive the word's color toward "danger" as a wolf advances on Wren.
   * `level` is 0..1 — at 0 the word stays cream, at 1 it's full ember-red.
   * Plays cleanly with the dim/candidate/spell color rules in applyDim().
   */
  setDanger(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    if (Math.abs(clamped - this.danger) < 0.01) return;
    this.danger = clamped;
    this.applyDim();
  }

  miss(): void | "pardoned" {
    const anchor = this.opts.anchor;
    if (anchor?.setTint) {
      anchor.setTint(0xff7766);
      this.opts.scene.time.delayedCall(120, () => anchor.clearTint?.());
    }
    this.opts.scene.tweens.add({
      targets: this.container,
      // A slide back to an old x would detach a moving log on fast edits.
      ...(this.opts.fixedToProp
        ? { scaleX: { from: .94, to: 1 } }
        : { x: { from: this.container.x - 6, to: this.container.x } }),
      duration: 80,
      ease: "Sine.easeOut",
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
      return "pardoned";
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
    // A capital on a paper card still uses the same two inks.
    if (!this.opts.paper && mods.alt) {
      // Alt = wild — brass tint reads as electric, distinct from ember spell.
      this.typedText.setColor(PALETTE.brass);
      this.remainingText.setColor(PALETTE.brass);
    } else if (!this.opts.paper && mods.spell) {
      this.typedText.setColor(PALETTE.ember);
      this.remainingText.setColor(PALETTE.ember);
    }
    this.applyDim();
    this.opts.onClaim?.(mods);
  }

  onRelease(): void {
    // On scene shutdown Phaser can destroy the text textures before the
    // input controller drops its last claim. There is then nothing to redraw.
    if (this.complete || !this.container.scene) return;
    this.container.setScale(1);
    this.claimed = false;
    this.spellClaimed = false;
    this.altClaimed = false;
    this.candidate = false;
    this.typedText.setColor(this.typedColor);
    this.remainingText.setColor(this.inkColor);
    if (this.cursor) this.moveCursor(0);
    else this.relayout();
    if (this.inscriptionRule) this.applyDim();
    this.opts.onRelease?.();
  }

  onComplete(): void {
    this.opts.onSettled?.();
    // The touch readout can follow a physical response back into the
    // artwork. Send only the position, never a hidden answer or a key.
    if (this.opts.onProgress && !this.opts.relic && !this.opts.direction && !this.hidden) {
      this.opts.scene.events?.emit?.("almanac-word-landed", this.container.x, this.container.y);
    }
    const spell = this.spellClaimed;
    const alt = this.altClaimed;

    // Burst on completion — turns "text fades" into "you hit the thing."
    // Default brass; scenes pass frost for wolves, etc. `null` opts out.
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

    this.opts.scene.tweens.add({
      targets: this.container,
      alpha: { from: 1, to: 0 },
      ...(!this.opts.fixedToProp && { y: { from: this.container.y, to: this.container.y - 30 } }),
      duration: 320,
      ease: "Sine.easeOut",
      onComplete: () => {
        // Alt has priority over Shift when both were held.
        if (alt && this.opts.onAltSpellComplete) {
          this.opts.onAltSpellComplete();
        } else if (spell && this.opts.onSpellComplete) {
          this.opts.onSpellComplete();
        } else {
          this.opts.onComplete();
        }
        this.destroy();
      },
    });
  }

  setDimmed(dimmed: boolean): void {
    this.dimmed = dimmed;
    this.applyDim();
  }

  /** Tween the container's alpha for a sensory-obscure beat (e.g. Wood's mist
   *  roll). Restoring goes back to the dimmed-state alpha so this composes
   *  with setDimmed. Typing input is unaffected — the word is just hidden. */
  setHidden(hidden: boolean, durationMs = 220): void {
    this.hidden = hidden;
    const targetAlpha = hidden ? 0 : this.dimmed ? 0.12 : this.restingAlpha();
    if (durationMs === 0) {
      this.container.setAlpha(targetAlpha);
      return;
    }
    this.opts.scene.tweens.add({
      targets: this.container,
      alpha: targetAlpha,
      duration: durationMs,
      ease: "Sine.easeInOut",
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
    const offsetY = this.opts.fixedToProp ? 0 : opts.offsetY ?? 12;
    const baseY = this.container.y;
    // Playable prompts (no staged delay) are visible to both the canvas
    // and the touch readout on their very first frame. Preserve hidden
    // clues and the deliberate staggering of room/menu labels.
    this.container.setAlpha(delayMs || this.hidden ? 0 : this.restingAlpha() * 0.82);
    this.container.setY(baseY + offsetY);
    this.container.setScale(0.98);

    this.opts.scene.time.delayedCall(delayMs, () => {
      if (!this.container.scene || this.complete) return;
      this.opts.scene.tweens.add({
        targets: this.container,
        alpha: this.hidden ? 0 : this.restingAlpha(),
        ...(!this.opts.fixedToProp && { y: baseY }),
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
    if (this.opts.fixedToProp) return;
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

  /** Keep combat words readable above nearby actors. */
  setDepth(depth: number): void {
    this.container.setDepth(depth);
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

  /** Leave finished ink on its paper. The old target can exit on schedule
   * while the page keeps the lettering in place, with no live input. */
  leaveInkOn(paper: Phaser.GameObjects.Container): void {
    if (!this.complete || !this.opts.paper || !this.opts.choice || !paper.scene) return;
    paper.add(this.typedText);
  }

  destroy(): void {
    this.idleFloatTween?.stop();
    this.idleFloatTween = null;
    this.container.destroy();
  }

  private playClaimPulse(): void {
    this.container.setScale(1.055);
    this.opts.scene.tweens.add({
      targets: this.container,
      scaleX: 1,
      scaleY: 1,
      duration: 180,
      ease: "Back.easeOut",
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
    // Display uses the original case; matching uses the lowercased word.
    const typed = this.displayWord.slice(0, this.cursor);
    const remaining = this.displayWord.slice(this.cursor);
    // Typed text always shows real glyphs (so correctly-typed letters appear as
    // confirmation); only the UNtyped remainder is masked. suffixMasked (the
    // Sky-Island blur) eats the whole remainder and wins over maskMarks.
    this.typedText.setText(typed);
    const displayRemaining = this.suffixMasked
      ? maskSuffix(remaining)
      : this.opts.maskMarks
        ? maskWardMarks(remaining)
        : remaining;
    this.remainingText.setText(displayRemaining);
    this.remainingText.x = this.typedText.width;

    const totalWidth = this.typedText.width + this.remainingText.width;
    this.typedText.x = -totalWidth / 2;
    this.remainingText.x = this.typedText.x + this.typedText.width;
  }

  private get typedColor(): string {
    if (this.opts.paper) return "#16665d";
    return this.opts.outline === "sunlit" ? "#ffcc64" : PALETTE.brass;
  }
  private get inkColor(): string { return this.opts.paper ? "#312015" : PALETTE.cream; }

  private applyDim(): void {
    // Releasing one word also asks all its neighbors to restore their ink.
    if (!this.container.scene) return;
    const alpha = this.dimmed ? (this.opts.paper ? 0.4 : 0.12) : this.restingAlpha();
    if (!this.hidden) this.container.setAlpha(alpha);
    this.inscriptionRule?.setAlpha(this.claimed || this.candidate ? 1 : 0.68);
    if (this.dimmed) return;
    if (this.opts.paper) {
      // Sky's moving manuscripts still warn as they reach the edge.
      this.remainingText.setColor(this.danger ? this.dangerColor() : this.inkColor);
      return;
    }
    // Color priority: alt > spell > candidate > danger > default.
    if (this.altClaimed) return; // brass, set in onClaim
    if (this.spellClaimed) return; // ember, set in onClaim
    if (this.candidate) {
      this.remainingText.setColor(PALETTE.frost ?? PALETTE.cream);
      return;
    }
    if (this.danger > 0) {
      this.remainingText.setColor(this.dangerColor());
      return;
    }
    this.remainingText.setColor(PALETTE.cream);
  }

  private restingAlpha(): number {
    if (this.claimed || this.candidate) return 1;
    return Math.max(0, Math.min(1, this.opts.idleAlpha ?? 1));
  }

  /** Fade toward ember on the scenery or dark russet on pale paper. */
  private dangerColor(): string {
    const t = this.danger;
    const lerp = (a: number, b: number): number =>
      Math.round(a + (b - a) * t);
    const r = this.opts.paper ? lerp(0x31, 0xa0) : lerp(0xf3, 0xd6);
    const g = this.opts.paper ? lerp(0x20, 0x20) : lerp(0xea, 0x75);
    const b = this.opts.paper ? lerp(0x15, 0x10) : lerp(0xd2, 0x4a);
    const hex = (n: number): string => n.toString(16).padStart(2, "0");
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }
}
