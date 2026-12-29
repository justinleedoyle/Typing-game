// Prefix-match typing input — a target is claimed only once the typed prefix
// uniquely identifies it among all live targets.  This resolves conflicts when
// several targets share a first letter (e.g. "the winter mountain" vs
// "the almanac") without the player having to think about priorities.
//
// Backspace reverses one character mid-claim (the target stays claimed; only
// the typed prefix shrinks). If you backspace past the start of the claimed
// word, the target releases entirely and you're back to free buffer typing.
// Escape always releases the claim entirely (panic abort).

import { setMobileActiveWord } from "./mobilePromptBridge";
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

export interface WordTarget {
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
  /** Snap the cursor back to the start of the current word inside a multi-word
   *  phrase (so Standard-mode typos on a 45-char sentence don't wipe the whole
   *  sentence). Optional — falls back to resetCursor(). */
  resetWordCursor?(): void;
  /** Called when the user types a wrong character mid-claim. */
  miss(): void;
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
   * Tiebreaker when two targets share an exact prefix/match. Higher wins.
   * Default 0; chrome/UI targets (the almanac, settings, etc.) sit below
   * gameplay targets, and one-shot invocations sit above normal enemies.
   */
  priority?: number;
}

const MIN_LATENCY_MS = 40;
const MAX_LATENCY_MS = 3000;

export class TypingInputController {
  private targets: WordTarget[] = [];
  private claimed: WordTarget | null = null;
  private claimedTyped = "";
  private typingBuffer = "";
  /** Parallel to typingBuffer but case-preserved. Used to narrow against
   *  case-sensitive targets via rawRemaining(). Always kept in sync with
   *  typingBuffer length. */
  private rawTypingBuffer = "";
  /** Spell/Alt modifiers captured on the FIRST keystroke of a pre-claim buffer,
   *  so holding Shift on letter 1 still fires the spell even if disambiguation
   *  resolves on letter 2 or 3. */
  private pendingMods: ClaimMods | null = null;
  /** Timestamp (ms) of the prior keystroke for per-key latency telemetry. */
  private lastKeyAt: number | null = null;
  private onCorrectChar?: (char: string) => void;
  private onMissChar?: () => void;
  private onClaimChar?: (spell: boolean) => void;
  private readonly stats = new SessionStats();

  constructor(private readonly store?: SaveStore) {}

  /** Rolling Heart/Soul telemetry, ticked on every keystroke regardless of
   *  scene-level hooks. Scenes read this each frame to drive the HUD. */
  getStats(): SessionStats {
    return this.stats;
  }

  /** Wire per-keystroke feedback hooks.
   *  - `onCorrect` fires for every keystroke that lands a matching character
   *    (mid-claim or pre-claim narrowing), receiving the matched char.
   *  - `onMiss` fires for every keystroke that does not.
   *  - `onClaim` fires once when the prefix uniquely identifies a target and
   *    the controller locks onto it. Use for the "lock-on" sting. */
  setKeystrokeHooks(hooks: {
    onCorrect?: (char: string) => void;
    onMiss?: () => void;
    onClaim?: (spell: boolean) => void;
  }): void {
    this.onCorrectChar = hooks.onCorrect;
    this.onMissChar = hooks.onMiss;
    this.onClaimChar = hooks.onClaim;
  }

  register(target: WordTarget): void {
    this.targets.push(target);
    this.syncMobileWord();
  }

  unregister(target: WordTarget): void {
    const i = this.targets.indexOf(target);
    if (i >= 0) this.targets.splice(i, 1);
    if (this.claimed === target) this.releaseClaim();
    this.syncMobileWord();
  }

  /** Drop every registered target. Call on scene shutdown. */
  reset(): void {
    this.releaseClaim();
    this.targets = [];
    this.typingBuffer = "";
    this.rawTypingBuffer = "";
    this.pendingMods = null;
    this.lastKeyAt = null;
    this.stats.reset();
    this.syncMobileWord();
  }

  /** Drop active targets without resetting rolling SessionStats (for wave/temple retries). */
  clearTargets(): void {
    this.releaseClaim();
    this.targets = [];
    this.typingBuffer = "";
    this.rawTypingBuffer = "";
    this.pendingMods = null;
    this.syncMobileWord();
  }

  /** True when a target is currently claimed (prefix matched, mid-word). */
  hasClaim(): boolean {
    return this.claimed !== null;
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
    this.claimedTyped = "";
    this.syncMobileWord();
  }

  /** Current unconfirmed typed prefix (before a target is claimed). */
  getTypingBuffer(): string {
    return this.typingBuffer;
  }

  /**
   * Process a single key from the keyboard. Handles printable characters,
   * space, Enter (for exact-match prefix disambiguation), Backspace, and Escape.
   * Returns true if consumed.
   */
  handleChar(char: string, mods?: { spell?: boolean; alt?: boolean }): boolean {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const latencyMs = this.sampleLatency(now);

    // Backspace: reverse one character if mid-claim; otherwise trim the
    // pre-claim buffer. Falls through to a full release only when the
    // claimed target is already at its start.
    if (char === "Backspace") {
      if (this.claimed) {
        if (this.claimed.reverse?.()) {
          this.claimedTyped = this.claimedTyped.slice(0, -1);
          this.syncMobileWord();
          return true;
        }
        this.releaseClaim();
        this.typingBuffer = "";
        this.rawTypingBuffer = "";
        this.pendingMods = null;
        this.refreshCandidateDisplay();
        this.syncMobileWord();
        return true;
      }
      if (this.typingBuffer.length > 0) {
        this.typingBuffer = this.typingBuffer.slice(0, -1);
        this.rawTypingBuffer = this.rawTypingBuffer.slice(0, -1);
        if (this.typingBuffer.length === 0) this.pendingMods = null;
        this.refreshCandidateDisplay();
        this.syncMobileWord();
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
        this.pendingMods = null;
        this.refreshCandidateDisplay();
        this.syncMobileWord();
        return true;
      }
      if (this.typingBuffer.length > 0) {
        this.typingBuffer = "";
        this.rawTypingBuffer = "";
        this.pendingMods = null;
        this.refreshCandidateDisplay();
        this.syncMobileWord();
        return true;
      }
      return false;
    }

    // Enter confirms an exact-match target when prefix narrowing is still
    // ambiguous (e.g., "toll" vs "tolling").
    if (char === "Enter") {
      if (!this.claimed && this.typingBuffer.length > 0) {
        const exact = this.findExactMatches(this.typingBuffer, this.rawTypingBuffer);
        if (exact.length > 0) {
          this.claimAndAdvance(pickBest(exact), this.typingBuffer, this.pendingMods ?? { spell: false, alt: false });
          return true;
        }
      }
      return false;
    }

    const ch = normalize(char);
    if (!ch) return false;

    // ── Mid-claim: validate against the claimed target ───────────────────────
    if (this.claimed) {
      const isCaseSensitive =
        this.claimed.caseSensitive?.() === true && !!this.claimed.rawRemaining;
      const expectedRaw = isCaseSensitive
        ? this.claimed.rawRemaining!()[0]
        : this.claimed.remaining()[0];
      const expected = expectedRaw ?? ch;
      const inputChar = isCaseSensitive ? char : ch;

      if (inputChar === expectedRaw) {
        this.claimed.advance();
        this.claimedTyped += inputChar;
        this.lastKeyAt = now;
        this.store?.recordKeystroke(expected.toLowerCase(), true, latencyMs);
        this.stats.record(true);
        this.onCorrectChar?.(ch);
        if (this.claimed.isComplete()) {
          this.completeClaimed();
        } else {
          this.syncMobileWord();
        }
        return true;
      }
      this.claimed.miss();
      // Record the INTENDED key as missed so adaptive banks drill the key the
      // player actually struggled on, not the neighbor key they accidentally hit.
      this.store?.recordKeystroke(expected.toLowerCase(), false);
      this.stats.record(false);
      this.onMissChar?.();
      if (this.store && missResetsProgress(this.store)) {
        if (missReleasesClaim(this.store)) {
          this.claimed.resetCursor?.();
          this.releaseClaim();
          this.typingBuffer = "";
          this.rawTypingBuffer = "";
          this.pendingMods = null;
          this.refreshCandidateDisplay();
        } else if (this.claimed.resetWordCursor) {
          // Standard mode on multi-word phrases resets only the current word.
          this.claimed.resetWordCursor();
          const lastSpace = this.claimedTyped.lastIndexOf(" ");
          this.claimedTyped = lastSpace >= 0 ? this.claimedTyped.slice(0, lastSpace + 1) : "";
        } else {
          this.claimed.resetCursor?.();
          this.claimedTyped = "";
        }
        this.syncMobileWord();
      }
      return true;
    }

    // ── Pre-claim: extend the prefix buffer and check candidates ─────────────
    const newBuffer = this.typingBuffer + ch;
    const newRawBuffer = this.rawTypingBuffer + char;
    const candidates = this.findCandidates(newBuffer, newRawBuffer);

    if (candidates.length === 0) {
      // Pressing Space on an exact prefix-shadowed match (e.g. "toll" when
      // "tolling" is also live) claims and completes the exact match cleanly.
      if (ch === " " && this.typingBuffer.length > 0) {
        const exact = this.findExactMatches(this.typingBuffer, this.rawTypingBuffer);
        if (exact.length > 0) {
          this.lastKeyAt = now;
          this.claimAndAdvance(pickBest(exact), this.typingBuffer, this.pendingMods ?? { spell: false, alt: false });
          return true;
        }
      }
      this.store?.recordKeystroke(ch, false);
      this.stats.record(false);
      this.onMissChar?.();
      return false;
    }

    // Capture Shift/Alt on the VERY FIRST keystroke of the claim buffer so
    // holding Shift while typing letter #1 is never lost during narrowing.
    if (this.typingBuffer.length === 0) {
      this.pendingMods = {
        spell: mods?.spell === true,
        alt: mods?.alt === true,
      };
    }

    this.lastKeyAt = now;
    this.store?.recordKeystroke(ch, true, latencyMs);
    this.stats.record(true);
    this.onCorrectChar?.(ch);
    this.typingBuffer = newBuffer;
    this.rawTypingBuffer = newRawBuffer;

    if (candidates.length === 1) {
      this.claimAndAdvance(
        candidates[0],
        newBuffer,
        this.pendingMods ?? { spell: mods?.spell === true, alt: mods?.alt === true },
      );
      return true;
    }

    // If all remaining candidates are exact matches of identical length (e.g.
    // two identical words or a high-priority one-shot colliding with a word),
    // pick the highest-priority target immediately instead of deadlocking!
    const exact = this.findExactMatches(newBuffer, newRawBuffer);
    if (exact.length === candidates.length) {
      this.claimAndAdvance(
        pickBest(exact),
        newBuffer,
        this.pendingMods ?? { spell: mods?.spell === true, alt: mods?.alt === true },
      );
      return true;
    }

    // Multiple candidates still — update the highlighting.
    this.refreshCandidateDisplay();
    return true;
  }

  // ── Private ─────────────────────────────────────────────────────────────────

  private sampleLatency(now: number): number | undefined {
    if (this.lastKeyAt === null) return undefined;
    const delta = now - this.lastKeyAt;
    if (!Number.isFinite(delta) || delta < MIN_LATENCY_MS || delta > MAX_LATENCY_MS) {
      return undefined;
    }
    return Math.round(delta);
  }

  private claimAndAdvance(
    target: WordTarget,
    buffer: string,
    claimMods: ClaimMods,
  ): void {
    this.claimed = target;
    this.claimedTyped = buffer;
    this.pendingMods = null;
    this.typingBuffer = "";
    this.rawTypingBuffer = "";
    target.onClaim(claimMods);
    this.onClaimChar?.(claimMods.spell || claimMods.alt);
    for (let i = 0; i < buffer.length; i++) {
      target.advance();
    }
    for (const t of this.targets) t.setCandidate?.(false);
    this.dimOthers(true);
    if (target.isComplete()) {
      this.completeClaimed();
    } else {
      this.syncMobileWord();
    }
  }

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

  private findExactMatches(
    normBuffer: string,
    rawBuffer: string,
  ): WordTarget[] {
    return this.targets.filter((t) => {
      if (t.isComplete()) return false;
      if (t.caseSensitive?.() === true && t.rawRemaining) {
        return t.rawRemaining() === rawBuffer;
      }
      return t.remaining() === normBuffer;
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
    this.syncMobileWord();
  }

  private completeClaimed(): void {
    if (!this.claimed) return;
    const completed = this.claimed;
    this.claimed = null;
    this.claimedTyped = "";
    this.lastKeyAt = null;
    this.dimOthers(false);
    this.unregister(completed);
    this.stats.recordWordCompleted();
    completed.onComplete();
    this.syncMobileWord();
  }

  private releaseClaim(): void {
    if (!this.claimed) return;
    const released = this.claimed;
    this.claimed = null;
    this.claimedTyped = "";
    this.lastKeyAt = null;
    released.onRelease();
    this.dimOthers(false);
    this.syncMobileWord();
  }

  private syncMobileWord(): void {
    if (this.claimed) {
      const rem =
        this.claimed.caseSensitive?.() === true && this.claimed.rawRemaining
          ? this.claimed.rawRemaining()
          : this.claimed.remaining();
      setMobileActiveWord(this.claimedTyped, rem);
      return;
    }
    const pool =
      this.typingBuffer.length > 0
        ? this.findCandidates(this.typingBuffer, this.rawTypingBuffer)
        : this.targets.filter((t) => !t.isComplete());
    const hints = pool
      .slice()
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
      .slice(0, 3)
      .map((t) => (t.caseSensitive?.() === true && t.rawRemaining ? t.rawRemaining() : t.remaining()));
    setMobileActiveWord(this.typingBuffer, "", hints);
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

function normalize(char: string): string | null {
  if (char === " ") return " ";
  if (char.length !== 1) return null;
  const code = char.charCodeAt(0);
  if (code < 0x20 || code > 0x7e) return null;
  return char.toLowerCase();
}
