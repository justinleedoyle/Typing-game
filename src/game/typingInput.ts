// Prefix-match typing input — a target is claimed only once the typed prefix
// uniquely identifies it among all live targets.  This resolves conflicts when
// several targets share a first letter (e.g. "the winter mountain" vs
// "the almanac") without the player having to think about priorities. Identical
// labels select the highest-priority target, then the earliest registered one;
// the other target stays live and can be typed next. A complete shorter label
// also wins over labels that extend it ("ice" before "iceberg").
//
// Backspace reverses one character mid-claim (the target stays claimed; only
// the typed prefix shrinks). If you backspace past the start of the claimed
// word, the target releases entirely and you're back to free buffer typing.
// Escape always releases the claim entirely (panic abort).

import { missReleasesClaim, missResetsProgress } from "./purist";
import type { SaveStore } from "./saveState";
import { SessionStats } from "./sessionStats";

export interface ClaimMods {
  /** Shift was held when the first letter of this claim landed. */
  spell: boolean;
  /** Alt was held when the first letter of this claim landed. Alt has
   *  priority over Shift in the completion routing. */
  alt: boolean;
}

export interface VisibleWord {
  typed: string;
  remaining: string;
  /** Stable left-to-right order for foes, independent of spawn time. */
  laneX?: number;
  direction?: string;
  relic?: boolean;
  choice?: boolean;
  matchCase?: boolean;
}

export interface WordTarget {
  /** Deliberately independent of the answer. Hidden words and punctuation
   * stay hidden on a second display, even while a prefix is ambiguous. */
  visibleWord?(): VisibleWord | null;
  /** Lowercase characters yet to be typed. */
  remaining(): string;
  /** Case-preserved characters yet to be typed. Optional — only required
   *  when the target opts into case-sensitive matching via caseSensitive().
   *  Targets that don't implement this method are matched case-insensitively. */
  rawRemaining?(): string;
  /** True if this target enforces case in matching. When true, the controller
   *  compares raw (case-preserved) keystrokes against rawRemaining()[0] both
   *  for pre-claim prefix narrowing and mid-claim advancement. Default false —
   *  targets that don't implement this method behave case-insensitively. */
  caseSensitive?(): boolean;
  /** True when there are no more characters to type. */
  isComplete(): boolean;
  /** Advance the cursor by one matched character. */
  advance(): void;
  /** Reverse the cursor by one matched character. Returns true on success;
   *  false if the cursor is already at the word's start (caller should
   *  release the claim entirely). */
  reverse?(): boolean;
  /** Snap the cursor back to the word's start (no-op if already there).
   *  Used by purist mode — wipes typing progress without releasing the
   *  claim. */
  resetCursor?(): void;
  /** A consumed scroll pardon protects both the cursor and the claim. */
  miss(): void | "pardoned";
  /** Called when this target is claimed. `mods.spell` is true if Shift was
   *  held; `mods.alt` is true if Alt was held. Targets can react visually
   *  and the controller routes completion to the matching variant
   *  (onSpellComplete / onAltSpellComplete / onComplete). Alt has priority
   *  over Shift when both are held — Alt is the "wild" variant. */
  onClaim(mods: ClaimMods): void;
  /** Called when this target is released (canceled or completed). */
  onRelease(): void;
  /** Called once on completion, after the final advance(). */
  onComplete(): void;
  /** Called when the controller wants to dim/un-dim non-claimed targets. */
  setDimmed(dimmed: boolean): void;
  /**
   * Called to indicate whether this target is a live candidate for the current
   * typed prefix (true) or has been ruled out (false). Optional — targets that
   * don't implement it fall back to the standard dim/undim behaviour.
   */
  setCandidate?(candidate: boolean): void;
  /**
   * Tiebreaker when targets have identical or fully typed labels. Higher wins.
   * Equal priorities resolve in registration order. Default
   * 0; chrome/UI targets (the almanac, settings, etc.) should sit below
   * gameplay targets (a wolf, a portal, a choice).
   */
  priority?: number;
}

export class TypingInputController {
  private targets: WordTarget[] = [];
  private claimed: WordTarget | null = null;
  private startLength = 0;
  private typingBuffer = "";
  /** Parallel to typingBuffer but case-preserved. Used to narrow against
   *  case-sensitive targets via rawRemaining(). Always kept in sync with
   *  typingBuffer length. */
  private rawTypingBuffer = "";
  /** A shared prefix can outlast the Shift or Alt key that started it. */
  private prefixMods: ClaimMods = { spell: false, alt: false };
  private onCorrectChar?: () => void;
  private onMissChar?: () => void;
  private onClaimChar?: (spell: boolean) => void;
  private readonly stats = new SessionStats();

  constructor(
    private readonly store?: SaveStore,
    private readonly keyContact?: (key: string) => void,
  ) {}

  /** Rolling Heart/Soul telemetry, ticked on every playable keystroke regardless of
   *  scene-level hooks. Scenes read this each frame to drive the HUD. */
  getStats(): SessionStats {
    return this.stats;
  }

  /** Wire per-keystroke feedback hooks.
   *  - `onCorrect` fires for every keystroke that lands a matching character
   *    (mid-claim or pre-claim narrowing).
   *  - `onMiss` fires for every incorrect keystroke while a word is live.
   *  - `onClaim` fires once when the prefix uniquely identifies a target and
   *    the controller locks onto it. Use for the "lock-on" sting. */
  setKeystrokeHooks(hooks: {
    onCorrect?: () => void;
    onMiss?: () => void;
    onClaim?: (spell: boolean) => void;
  }): void {
    this.onCorrectChar = hooks.onCorrect;
    this.onMissChar = hooks.onMiss;
    this.onClaimChar = hooks.onClaim;
  }

  register(target: WordTarget): void {
    if (!this.targets.includes(target)) this.targets.push(target);
  }

  unregister(target: WordTarget): void {
    const i = this.targets.indexOf(target);
    if (i >= 0) this.targets.splice(i, 1);
    if (this.claimed === target) this.releaseClaim();
    // Moving targets can expire before a shared prefix identifies one of
    // them. Once its last candidate leaves, that prefix has no owner and
    // must not swallow the first input at the next encounter or story choice.
    if (!this.claimed && this.typingBuffer.length > 0) {
      if (this.findCandidates(this.typingBuffer, this.rawTypingBuffer).length === 0) {
        this.typingBuffer = "";
        this.rawTypingBuffer = "";
      }
      this.refreshCandidateDisplay();
    }
  }

  /** Drop every registered target. Call on scene shutdown. */
  reset(): void {
    this.releaseClaim();
    this.targets = [];
    this.typingBuffer = "";
    this.rawTypingBuffer = "";
    this.stats.reset();
  }

  /** A gap between words is not a typing attempt. Completed words may still
   * be visible during their exit animation, but cannot receive input. */
  hasLiveTarget(): boolean {
    return this.targets.some((target) => !target.isComplete());
  }

  /** True when a target is currently claimed (prefix matched, mid-word). */
  hasClaim(): boolean {
    return this.claimed !== null;
  }

  /** A word has started once its first prefix character is accepted, even
   *  while several matching targets are still being disambiguated. */
  hasPendingInput(): boolean {
    return this.claimed !== null || this.typingBuffer.length > 0;
  }

  /** A reset can leave a word selected for correction. Bell’s first beat
   * belongs to the first letter, even if the player keeps that selection. */
  hasTypedPrefix(): boolean {
    return this.claimed ? this.claimed.remaining().length < this.startLength : this.typingBuffer.length > 0;
  }

  /** An ally may clear a different word, never this one or any live
   * interpretation of a prefix the player is still spelling. */
  isTyping(target: WordTarget): boolean {
    return this.claimed === target || (this.typingBuffer.length > 0 &&
      this.findCandidates(this.typingBuffer, this.rawTypingBuffer).includes(target));
  }

  visibleWords(): VisibleWord[] {
    const options = this.claimed ? [this.claimed] : this.typingBuffer
      ? this.findCandidates(this.typingBuffer, this.rawTypingBuffer) : this.targets;
    const words: VisibleWord[] = [];
    for (const target of options) {
      if (target.isComplete()) continue;
      const rendered = target.visibleWord?.();
      if (!rendered) continue;
      // Use only the visible inscription, including any masks. The controller
      // has not advanced either word yet when the first letters are shared.
      const shared = this.claimed ? 0 : this.typingBuffer.length;
      words.push(shared ? { ...rendered,
        typed: rendered.typed + rendered.remaining.slice(0, shared),
        remaining: rendered.remaining.slice(shared),
      } : rendered);
    }
    return words;
  }

  /** Next expected (lowercase) char of the claimed word, or null when nothing
   *  is claimed. Rhythm scenes peek this to decide whether the next keystroke
   *  crosses a beat boundary that must land in the window. */
  peekClaimedNext(): string | null {
    return this.claimed ? (this.claimed.remaining()[0] ?? null) : null;
  }

  /** Wipe the claimed word's typed progress without releasing the claim — a
   *  de-sync stumble in a rhythm scene (the player must retype the metered
   *  word, landing each beat). No-op if nothing is claimed or the target
   *  doesn't support resetCursor. */
  resetClaimedProgress(): void {
    this.claimed?.resetCursor?.();
  }

  /** Current unconfirmed typed prefix (before a target is claimed). */
  getTypingBuffer(): string {
    return this.typingBuffer;
  }

  /** Companion help advances only the intended live word. It isn't a player
   * keystroke, a reason to gain Soul, or evidence for the practice model. */
  assist(target: WordTarget, count: number): void {
    if (!this.targets.includes(target) || target.isComplete() || this.typingBuffer || count <= 0) return;
    if (!this.claimed) {
      this.startLength = target.remaining().length;
      this.claimed = target;
      target.onClaim({ spell: false, alt: false });
      if (this.claimed !== target) return;
      this.dimOthers(true);
    }
    for (let i = 0; i < count && this.claimed === target && !target.isComplete(); i++) {
      target.advance();
    }
    if (this.claimed === target && target.isComplete()) this.completeClaimed();
  }

  /**
   * Process a single key from the keyboard. Handles printable characters,
   * space, Backspace, and Escape. Returns true if consumed.
   */
  handleChar(char: string, mods?: { spell?: boolean; alt?: boolean }): boolean {
    // Backspace: reverse one character if mid-claim; otherwise trim the
    // pre-claim buffer. Falls through to a full release only when the
    // claimed target is already at its start.
    if (char === "Backspace") {
      if (this.claimed) {
        if (this.claimed.reverse?.()) {
          this.keyContact?.(char);
          return true;
        }
        // At the start of the claimed word — release entirely.
        this.releaseClaim();
        this.typingBuffer = "";
        this.rawTypingBuffer = "";
        this.refreshCandidateDisplay();
        return true;
      }
      if (this.typingBuffer.length > 0) {
        this.keyContact?.(char);
        this.typingBuffer = this.typingBuffer.slice(0, -1);
        this.rawTypingBuffer = this.rawTypingBuffer.slice(0, -1);
        this.refreshCandidateDisplay();
        return true;
      }
      return false;
    }

    // Escape: panic abort — always release claim and clear buffer.
    if (char === "Escape") {
      if (this.claimed) {
        this.releaseClaim();
        this.typingBuffer = "";
        this.rawTypingBuffer = "";
        this.refreshCandidateDisplay();
        return true;
      }
      if (this.typingBuffer.length > 0) {
        this.typingBuffer = "";
        this.rawTypingBuffer = "";
        this.refreshCandidateDisplay();
        return true;
      }
      return false;
    }

    const ch = normalize(char);
    if (!ch || !this.hasLiveTarget()) return false;
    // Physical and on-screen keys reach the same point exactly once. Continue,
    // spell modifiers, assisted letters and gaps have no type strike.
    this.keyContact?.(char);

    // ── Mid-claim: validate against the claimed target ───────────────────────
    if (this.claimed) {
      const target = this.claimed;
      // Case-sensitive targets compare the RAW keystroke against the raw
      // expected char (preserves case). Non-case-sensitive targets compare
      // the lowercased forms (existing behavior; default for all targets
      // that don't opt in).
      const isCaseSensitive =
        target.caseSensitive?.() === true && !!target.rawRemaining;
      const expected = isCaseSensitive
        ? target.rawRemaining!()[0]
        : target.remaining()[0];
      const inputChar = isCaseSensitive ? char : ch;

      if (inputChar === expected) {
        target.advance();
        this.store?.recordKeystroke(ch, true);
        this.stats.record(true);
        this.onCorrectChar?.();
        if (this.claimed === target && target.isComplete()) {
          this.completeClaimed();
        }
        return true;
      }
      const outcome = target.miss();
      // Practice the key the player was asked for, rather than penalizing the
      // unrelated key they accidentally pressed. Ambiguous pre-claim misses
      // still have no single expected key and retain their existing logging.
      this.store?.recordKeystroke(expected?.toLowerCase() ?? ch, false);
      this.stats.record(false);
      this.onMissChar?.();
      // A miss can end the encounter synchronously (the finale's last candle),
      // or a feedback hook can replace its targets. Never reset or release a
      // different claim after those callbacks have handed input to a new beat.
      if (this.claimed !== target || outcome === "pardoned") return true;
      // Difficulty: standard+ wipes the word's typed progress; purist also
      // drops the claim, so the enemy keeps coming and you must re-acquire it.
      if (this.store && missResetsProgress(this.store)) {
        target.resetCursor?.();
        if (this.claimed === target && missReleasesClaim(this.store)) {
          this.releaseClaim();
          this.typingBuffer = "";
          this.rawTypingBuffer = "";
          this.refreshCandidateDisplay();
        }
      }
      return true;
    }

    // ── Pre-claim: extend the prefix buffer and check candidates ─────────────
    const newBuffer = this.typingBuffer + ch;
    const newRawBuffer = this.rawTypingBuffer + char;
    const candidates = this.findCandidates(newBuffer, newRawBuffer);

    if (candidates.length === 0) {
      // No target starts with this prefix.
      this.store?.recordKeystroke(ch, false);
      this.stats.record(false);
      this.onMissChar?.();
      return false;
    }

    // Replace the modifier snapshot on every new prefix, including after a
    // cancellation, empty Backspace, target expiry or a completed word.
    if (!this.typingBuffer) {
      this.prefixMods = { spell: mods?.spell === true, alt: mods?.alt === true };
    }
    this.typingBuffer = newBuffer;
    this.rawTypingBuffer = newRawBuffer;
    // Record the char as correct — it narrowed the field.
    this.store?.recordKeystroke(ch, true);
    this.stats.record(true);
    this.onCorrectChar?.();
    if (this.typingBuffer !== newBuffer || this.rawTypingBuffer !== newRawBuffer || this.claimed) return true;

    const fullyTyped = candidates.filter((target) =>
      target.remaining().length === newBuffer.length,
    );
    const sameLabels = candidates.every((target) =>
      matchingLabel(target) === matchingLabel(candidates[0]),
    );
    if (candidates.length === 1 || sameLabels || fullyTyped.length > 0) {
      // Unique action, duplicate label, or exact shorter word: pick one live
      // target deterministically, never leave an unfinishable full buffer.
      const target = pickBest(fullyTyped.length > 0 ? fullyTyped : candidates);
      const claimMods = this.prefixMods;
      if (!this.targets.includes(target)) return true;
      this.startLength = target.remaining().length;
      this.claimed = target;
      this.typingBuffer = "";
      this.rawTypingBuffer = "";
      target.onClaim(claimMods);
      if (this.claimed !== target) return true;
      // A single catch when the prefix identifies its target, even when
      // several buffered letters are about to advance together.
      this.onClaimChar?.(claimMods.spell || claimMods.alt);
      for (let i = 0; i < newBuffer.length; i++) {
        if (this.claimed !== target) return true;
        target.advance();
      }
      if (this.claimed !== target) return true;
      for (const t of this.targets) t.setCandidate?.(false);
      this.dimOthers(true);
      if (target.isComplete()) {
        this.completeClaimed();
      }
      return true;
    }

    // Multiple candidates still — update the highlighting.
    this.refreshCandidateDisplay();
    return true;
  }

  // ── Private ─────────────────────────────────────────────────────────────────

  /** Narrow the live targets to those whose remaining string starts with
   *  the current buffer. Case-sensitive targets are matched against the
   *  raw (case-preserved) buffer; all others use the normalized buffer. */
  private findCandidates(
    normBuffer: string,
    rawBuffer: string,
  ): WordTarget[] {
    return this.targets.filter((t) => {
      if (t.isComplete()) return false;
      if (t.caseSensitive?.() === true && t.rawRemaining) {
        return t.rawRemaining().startsWith(rawBuffer);
      }
      return t.remaining().startsWith(normBuffer);
    });
  }

  private refreshCandidateDisplay(): void {
    const candidates =
      this.typingBuffer.length > 0
        ? this.findCandidates(this.typingBuffer, this.rawTypingBuffer)
        : [];
    for (const t of this.targets) {
      if (t.isComplete() || t === this.claimed) continue;
      const isCandidate = candidates.includes(t);
      t.setCandidate?.(isCandidate);
      t.setDimmed(this.typingBuffer.length > 0 && !isCandidate);
    }
  }

  private completeClaimed(): void {
    if (!this.claimed) return;
    const completed = this.claimed;
    this.claimed = null;
    this.dimOthers(false);
    this.unregister(completed);
    completed.onComplete();
  }

  private releaseClaim(): void {
    if (!this.claimed) return;
    const released = this.claimed;
    this.claimed = null;
    released.onRelease();
    this.dimOthers(false);
  }

  private dimOthers(dim: boolean): void {
    for (const t of this.targets) {
      if (t !== this.claimed) t.setDimmed(dim);
    }
  }
}

function pickBest(candidates: WordTarget[]): WordTarget {
  return candidates.reduce((best, t) => {
    const p = t.priority ?? 0;
    const bp = best.priority ?? 0;
    return p > bp ? t : best;
  });
}

function matchingLabel(target: WordTarget): string {
  return target.caseSensitive?.() === true && target.rawRemaining
    ? `case:${target.rawRemaining()}`
    : `fold:${target.remaining()}`;
}

function normalize(char: string): string | null {
  if (char === " ") return " ";
  if (char.length !== 1) return null;
  const code = char.charCodeAt(0);
  if (code < 0x20 || code > 0x7e) return null;
  return char.toLowerCase();
}
