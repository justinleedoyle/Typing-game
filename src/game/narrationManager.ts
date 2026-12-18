// Shared caption + narration component. Owns the top-centered Runa caption
// that every scene used to roll on its own — same font, same color, same
// wordWrap and edge treatment. Each scene just configures `y` (vertical
// position) and calls say(lineId) or sayRaw(text).
//
// say(lineId) looks up the canonical Runa line in runaLines.ts. When the
// voice work resumes and `runa_${id}.mp3` files land, playLine() is the
// single hook that activates audio playback alongside the caption — no
// scene changes needed at that point.

import Phaser from "phaser";
import { getRunaLine } from "../audio/runaLines";
import { playQuietLordIntrusionSting } from "../audio/quietLordSting";
import { PALETTE, SERIF } from "./palette";
import { UI_CSS, UI_HEX } from "./ui/uiTheme";
import type { SaveStore } from "./saveState";
import { chapterPreferences, NARRATION_LAYOUT_CHANGED, PRESENTATION_CHANGED } from "./presentation";

const DEFAULT_Y = 150;
const DEFAULT_WORD_WRAP = 1400;
const FRAMED_WORD_WRAP = 920;
const CARD_PAD_X = 30;
const CARD_PAD_Y = 18;
const DEFAULT_SPEAKER_NAME = "Runa";
const SPEAKER_TAB_MIN_W = 86;
const SPEAKER_TAB_PAD_X = 30;
const SPEAKER_TAB_SIDE_PAD = 56;
const SPEAKER_TAB_BODY_GAP = 6;

interface NarrationConfig {
  /** Chapter accessibility preferences, opt in for finished chapters. */
  store?: SaveStore;
  /** Vertical position of the caption. Defaults to 150; Winter Mountain
   *  uses 160, Sunken Bell uses 120, GreatBattle uses 90. */
  y?: number;
  /** Wrap width in design pixels. Defaults to 1400; GreatBattle uses 1500. */
  wordWrapWidth?: number;
  /** Optional depth. Most scenes don't need it; GreatBattle layers caption
   *  above some HUD elements with depth 5. */
  depth?: number;
  /** UI-cohesion pass: render the caption inside a parchment dialogue card
   *  (brass-framed, dark ink text) instead of bare cream italic text. Opt-in so
   *  only re-skinned scenes change; the card sizes itself to each line. */
  framed?: boolean;
  /** Framed-card speaker ribbon. Framed cards default to "Runa" because the
   *  Almanac script is canonically delivered through Runa's voice. Pass null to
   *  suppress the ribbon for a special-purpose caption. */
  speakerName?: string | null;
  /** Optional scene hook fired whenever a line is rendered. Scenes use this to
   *  give a visible speaker a small attention beat without coupling narration
   *  to actor ownership. */
  onSpeak?: (speakerName: string | null, text: string) => void;
}

interface NarrationOptions {
  /** Override the framed-card ribbon for this one line. `null` suppresses it. */
  speakerName?: string | null;
  /** A held Quiet Lord line, distinct from the final word and boss fragments. */
  whisper?: boolean;
}

export class NarrationManager {
  private readonly text: Phaser.GameObjects.Text;
  private readonly framed: boolean;
  private readonly defaultSpeakerName: string | null;
  /** Framed mode only: a container holding the card plate + corners + text, so
   *  the whole caption fades/positions as one and the plate resizes per line. */
  private container?: Phaser.GameObjects.Container;
  private cardBg?: Phaser.GameObjects.Graphics;
  private cardCorners?: Phaser.GameObjects.Graphics;
  private speakerBg?: Phaser.GameObjects.Graphics;
  private speakerText?: Phaser.GameObjects.Text;
  private cardW = 0;
  private cardH = 0;
  private renderedLineKey = "";
  private currentSpeaker: string | null = null;
  private whisper = false;
  private quill?: Phaser.GameObjects.Graphics;
  private veil?: Phaser.GameObjects.Graphics;
  private readonly store?: SaveStore;
  private readonly preferredY: number;
  private readonly maxSpeakerTabWidth: number;
  private readonly onSpeak?: (speakerName: string | null, text: string) => void;

  constructor(
    private readonly scene: Phaser.Scene,
    config: NarrationConfig = {},
  ) {
    this.store = config.store;
    this.framed = config.framed === true;
    this.defaultSpeakerName = config.speakerName === undefined
      ? DEFAULT_SPEAKER_NAME
      : config.speakerName;
    this.onSpeak = config.onSpeak;
    const cx = scene.scale.width / 2;
    const cy = config.y ?? DEFAULT_Y;
    this.preferredY = cy;
    this.maxSpeakerTabWidth = Math.max(SPEAKER_TAB_MIN_W, Math.min(
      config.wordWrapWidth ?? FRAMED_WORD_WRAP,
      scene.scale.width - 96,
    ));

    if (this.framed) {
      // Card: dark ink text on a parchment plate, sized to each line in sayRaw.
      this.container = scene.add.container(cx, cy).setAlpha(0);
      this.cardBg = scene.add.graphics();
      this.cardCorners = scene.add.graphics();
      this.speakerBg = scene.add.graphics().setVisible(false);
      this.speakerText = scene.add
        .text(0, 0, "", {
          fontFamily: SERIF,
          fontSize: "17px",
          color: UI_CSS.parchment,
          fontStyle: "italic",
          align: "center",
        })
        .setOrigin(0.5)
        .setVisible(false);
      this.text = scene.add
        .text(0, 0, "", {
          fontFamily: SERIF,
          fontSize: "30px",
          color: UI_CSS.ink,
          fontStyle: "italic",
          align: "center",
          wordWrap: { width: config.wordWrapWidth ?? FRAMED_WORD_WRAP },
        })
        .setOrigin(0.5);
      this.container.add([
        this.cardBg,
        this.cardCorners,
        this.speakerBg,
        this.speakerText,
        this.text,
      ]);
      if (config.depth !== undefined) this.container.setDepth(config.depth);
    } else {
      this.text = scene.add
        .text(cx, cy, "", {
          fontFamily: SERIF,
          fontSize: "32px",
          color: PALETTE.cream,
          fontStyle: "italic",
          align: "center",
          wordWrap: { width: config.wordWrapWidth ?? DEFAULT_WORD_WRAP },
        })
        .setOrigin(0.5);
      if (config.depth !== undefined) this.text.setDepth(config.depth);
    }

    const moveCaption = (toReadout: boolean) => (this.container ?? this.text).setVisible(!toReadout);
    scene.events.on("almanac-screen-keys", moveCaption);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off("almanac-screen-keys", moveCaption));
    const apply = () => this.applyPreferences();
    scene.events.on(PRESENTATION_CHANGED, apply);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(PRESENTATION_CHANGED, apply));
    this.applyPreferences();
    const root = this.container ?? this.text;
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => root.destroy());
    scene.events.once(Phaser.Scenes.Events.DESTROY, () => root.destroy());
  }

  /** Resize the parchment plate + corner brackets to wrap the current text,
   *  drawing straight into the persistent graphics (framed mode). */
  private redrawCard(): void {
    if (!this.cardBg || !this.cardCorners) return;
    const speakerTabW = this.speakerText?.visible
      ? Math.max(SPEAKER_TAB_MIN_W, this.speakerText.width + SPEAKER_TAB_PAD_X)
      : 0;
    const w = Math.max(
      120,
      this.text.width + CARD_PAD_X * 2,
      speakerTabW + SPEAKER_TAB_SIDE_PAD,
    );
    const h = Math.max(56, this.text.height + CARD_PAD_Y * 2);
    this.cardW = w;
    this.cardH = h;
    // Long/large captions must leave room for the speaker tab above the card.
    this.container?.setY(Math.max(this.preferredY, h / 2 + 52));
    this.cardBg.clear();
    this.cardBg.fillStyle(this.whisper ? 0x18121f : UI_HEX.parchment, 0.96);
    this.cardBg.fillRoundedRect(-w / 2, -h / 2, w, h, 10);
    this.cardBg.lineStyle(2, this.whisper ? 0x946990 : UI_HEX.frame, 0.9);
    this.cardBg.strokeRoundedRect(-w / 2, -h / 2, w, h, 10);

    this.cardCorners.clear();
    const inset = 7, size = 8;
    const x = w / 2 - inset, y = h / 2 - inset;
    this.cardCorners.lineStyle(2, this.whisper ? 0xe0b8db : UI_HEX.brass, 0.9);
    this.cardCorners.beginPath(); this.cardCorners.moveTo(-x, -y + size); this.cardCorners.lineTo(-x, -y); this.cardCorners.lineTo(-x + size, -y); this.cardCorners.strokePath();
    this.cardCorners.beginPath(); this.cardCorners.moveTo(x - size, -y); this.cardCorners.lineTo(x, -y); this.cardCorners.lineTo(x, -y + size); this.cardCorners.strokePath();
    this.cardCorners.beginPath(); this.cardCorners.moveTo(-x, y - size); this.cardCorners.lineTo(-x, y); this.cardCorners.lineTo(-x + size, y); this.cardCorners.strokePath();
    this.cardCorners.beginPath(); this.cardCorners.moveTo(x - size, y); this.cardCorners.lineTo(x, y); this.cardCorners.lineTo(x, y - size); this.cardCorners.strokePath();

    if (this.speakerBg && this.speakerText && this.speakerText.visible) {
      const tabW = Math.max(SPEAKER_TAB_MIN_W, this.speakerText.width + SPEAKER_TAB_PAD_X);
      const tabH = Math.max(28, this.speakerText.height + 10);
      const tabX = -w / 2 + 28;
      const tabY = -h / 2 + CARD_PAD_Y - SPEAKER_TAB_BODY_GAP - tabH;
      this.speakerBg.clear();
      this.speakerBg.fillStyle(this.whisper ? 0x513555 : UI_HEX.frame, 0.98);
      this.speakerBg.fillRoundedRect(tabX, tabY, tabW, tabH, 6);
      this.speakerBg.lineStyle(2, UI_HEX.brass, 0.92);
      this.speakerBg.strokeRoundedRect(tabX, tabY, tabW, tabH, 6);
      this.speakerText.setPosition(tabX + tabW / 2, tabY + tabH / 2 - 1);
    }
    if (this.whisper) this.drawQuill();
    this.scene.events.emit(NARRATION_LAYOUT_CHANGED);
  }

  /** Pass the nib through the line once, then let the ink fall below it.
   * Re-measuring during a pause or text-size change leaves the ink settled. */
  private drawQuill(): void {
    const ink = this.quill ??= this.scene.add.graphics();
    if (!ink.parentContainer) this.container!.add(ink);
    this.scene.tweens.killTweensOf(ink);
    const w = this.text.width + 16;
    ink.clear().setPosition(-w / 2, this.text.height / 2 + 4).setScale(1);
    ink.lineStyle(6, 0x09060c, 1).lineBetween(0, 1, w, -2);
    ink.lineStyle(2, 0xd6a3d2, .88).lineBetween(0, 4, w * .8, 1);
  }

  private setWhisper(active: boolean): void {
    if (active === this.whisper) return;
    this.whisper = active;
    this.text.setColor(active ? PALETTE.cream : UI_CSS.ink);
    if (active) {
      const { width, height } = this.scene.scale;
      this.veil = this.scene.add.graphics().setDepth(this.container!.depth - .01);
      this.veil.fillStyle(0x130b21, .28).fillRect(0, 0, width, height);
    } else {
      this.veil?.destroy();
      this.veil = undefined;
      if (this.quill) {
        this.scene.tweens.killTweensOf(this.quill);
        this.quill.destroy();
        this.quill = undefined;
      }
    }
  }

  get isWhisper(): boolean { return this.whisper; }

  private setSpeaker(name: string | null): void {
    if (!this.speakerBg || !this.speakerText) return;
    if (!name) {
      this.speakerBg.clear();
      this.speakerBg.setVisible(false);
      this.speakerText.setText("").setVisible(false);
      return;
    }
    const label = this.formatSpeakerName(name);
    this.speakerText
      .setFontSize(17)
      .setText(label)
      .setVisible(true);
    // Measure one readable line rather than inserting a name break into a
    // short ribbon. Bound exceptional labels to the caption's normal width.
    const maxTextWidth = this.maxSpeakerTabWidth - SPEAKER_TAB_PAD_X;
    if (this.speakerText.width > maxTextWidth) {
      let lo = 0;
      let hi = label.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        this.speakerText.setText(`${label.slice(0, mid).trimEnd()}…`);
        if (this.speakerText.width <= maxTextWidth) lo = mid;
        else hi = mid - 1;
      }
      this.speakerText.setText(`${label.slice(0, lo).trimEnd()}…`);
    }
    this.speakerBg.setVisible(true);
  }

  private formatSpeakerName(name: string): string {
    return name.replace(/\s+/g, " ").trim();
  }

  /** Render a canonical Runa line by ID. Falls back to sayRaw() if the ID is
   *  unknown (so a typo or stale ID degrades gracefully rather than blanking
   *  the caption). When audio files land, this is the hook that plays them. */
  say(lineId: string, opts: NarrationOptions = {}): void {
    const line = getRunaLine(lineId);
    const speakerName = opts.speakerName === undefined
      ? this.defaultSpeakerName
      : opts.speakerName;
    if (!line) {
      // Unknown ID — render the ID itself as a hint during development.
      this.sayRaw(`[missing line: ${lineId}]`, { speakerName });
      return;
    }
    this.sayRaw(line.text, { speakerName });
    // Audio playback hook for when voice work resumes:
    //   playLine(lineId);
  }

  /** Render an inline caption. Use for transitional/inline copy that isn't
   *  in runaLines.ts yet. Migrate to say(lineId) over time. */
  sayRaw(text: string, opts: NarrationOptions = {}): void {
    if (text.trim().length === 0) {
      this.clear();
      return;
    }
    const speakerName = opts.speakerName === undefined
      ? this.defaultSpeakerName
      : opts.speakerName;
    const lineKey = `${opts.whisper ? "ink" : ""}\n${speakerName ?? ""}\n${text}`;
    const changed = lineKey !== this.renderedLineKey;
    this.applyPreferences();
    this.setWhisper(this.framed && !!opts.whisper);
    this.currentSpeaker = speakerName;
    this.text.setText(text);
    if (this.framed) this.setSpeaker(speakerName);
    if (this.framed) this.redrawCard();
    if (text) this.onSpeak?.(speakerName, text);
    const root = this.container ?? this.text;
    this.scene.tweens.killTweensOf(root);
    // Continue and the caption become available in the same frame.
    // A fade from transparent made it possible to skip an unseen line.
    root.setAlpha(1);
    const prefs = this.preferences();
    if (this.whisper) {
      if (changed) playQuietLordIntrusionSting();
      const ink = this.quill;
      if (ink && !prefs?.reducedMotion && !prefs?.reducedFlashes) {
        const rest = ink.y;
        ink.setY(-4).setScale(0, 1);
        this.scene.tweens.add({ targets: ink, scaleX: 1, duration: 360, ease: "Sine.easeOut" });
        this.scene.tweens.add({ targets: ink, y: rest, delay: 360, duration: 310, ease: "Sine.easeInOut" });
      }
    } else if (this.framed && changed && !prefs?.reducedMotion && !prefs?.reducedFlashes) this.playCardWake();
    this.renderedLineKey = lineKey;
  }

  /** Presentation only: no story callbacks or checkpoint/reward changes. */
  replay(): void {
    if (this.text.text) this.sayRaw(this.text.text, { speakerName: this.currentSpeaker, whisper: this.whisper });
  }

  private applyPreferences(): void {
    const large = this.preferences()?.textScale === "large";
    this.text.setFontSize(large ? (this.framed ? 37 : 40) : (this.framed ? 30 : 32));
    if (this.framed && this.text.text) this.redrawCard();
  }

  private preferences() {
    return this.store?.get() ?? chapterPreferences(this.scene);
  }

  /** Clear the caption immediately (no fade). */
  clear(): void {
    this.setWhisper(false);
    const root = this.container ?? this.text;
    this.scene.tweens.killTweensOf(root);
    this.text.setText("");
    this.renderedLineKey = "";
    if (this.framed) {
      this.setSpeaker(null);
      this.cardBg?.clear();
      this.cardCorners?.clear();
    }
    this.onSpeak?.(null, "");
    root.setAlpha(0);
  }

  /** Fade-clear the current caption later, but only if no newer line replaced it. */
  clearAfter(delayMs: number, fadeMs = 320): void {
    const lineKey = this.renderedLineKey;
    if (!lineKey) return;
    this.scene.time.delayedCall(delayMs, () => {
      if (this.renderedLineKey !== lineKey || this.text.text.trim().length === 0) return;
      const root = this.container ?? this.text;
      this.scene.tweens.killTweensOf(root);
      if (fadeMs <= 0) {
        this.clear();
        return;
      }
      this.scene.tweens.add({
        targets: root,
        alpha: 0,
        duration: fadeMs,
        ease: "Sine.easeIn",
        onComplete: () => {
          if (this.renderedLineKey === lineKey) this.clear();
        },
      });
    });
  }

  /** Bottom edge in design pixels, for positioning an explicit reading hint. */
  bottom(): number {
    return this.container ? this.container.y + this.cardH / 2 : this.text.y + this.text.height / 2;
  }

  /** Current visible caption — used by scenes that gate logic on "is the
   *  narrator already saying this?" */
  speaker(): string | undefined { return this.text.text ? this.currentSpeaker ?? undefined : undefined; }

  currentText(): string {
    return this.text.text;
  }

  private playCardWake(): void {
    if (!this.container || this.cardW <= 0 || this.cardH <= 0) return;

    const edge = this.scene.add.graphics().setAlpha(0.68);
    edge.lineStyle(2, UI_HEX.brass, 0.54);
    edge.strokeRoundedRect(
      -this.cardW / 2 - 5,
      -this.cardH / 2 - 5,
      this.cardW + 10,
      this.cardH + 10,
      12,
    );
    edge.fillStyle(UI_HEX.brass, 0.16);
    edge.fillRect(-this.cardW / 2, -this.cardH / 2, this.cardW, 3);
    this.container.add(edge);

    this.scene.tweens.add({
      targets: edge,
      alpha: 0,
      scaleX: 1.025,
      scaleY: 1.08,
      duration: 430,
      ease: "Sine.easeOut",
      onComplete: () => edge.destroy(),
    });

    const sweep = this.scene.add.graphics().setAlpha(0.24);
    sweep.fillStyle(UI_HEX.parchment, 0.42);
    sweep.fillRoundedRect(
      -this.cardW / 2 + 14,
      -this.cardH / 2 + 7,
      Math.min(90, this.cardW * 0.16),
      this.cardH - 14,
      7,
    );
    this.container.add(sweep);
    if (this.speakerBg?.visible) this.container.bringToTop(this.speakerBg);
    if (this.speakerText?.visible) this.container.bringToTop(this.speakerText);
    this.container.bringToTop(this.text);

    this.scene.tweens.add({
      targets: sweep,
      x: this.cardW - Math.min(120, this.cardW * 0.22),
      alpha: 0,
      duration: 500,
      ease: "Sine.easeOut",
      onComplete: () => sweep.destroy(),
    });
  }
}
