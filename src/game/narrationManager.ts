// Shared caption + narration component. Owns the top-centered Runa caption
// that every scene used to roll on its own — same font, same color, same
// wordWrap, same fade-in tween. Each scene just configures `y` (vertical
// position) and calls say(lineId) or sayRaw(text).
//
// say(lineId) looks up the canonical Runa line in runaLines.ts. When the
// voice work resumes and `runa_${id}.mp3` files land, playLine() is the
// single hook that activates audio playback alongside the caption — no
// scene changes needed at that point.

import Phaser from "phaser";
import { duckMusic, getAudioContext, getBusVolumes, getVoiceBus, isAudioMuted } from "../audio/context";
import { getRunaLine } from "../audio/runaLines";
import { playVoiceBlips, stopVoiceBlips } from "../audio/voiceBlips";
import { PALETTE, SERIF } from "./palette";
import {
  isNineSlicePlate,
  makeParchmentPlate,
  resizeUiPlate,
  type UiPlateObject,
  UI_CSS,
  UI_HEX,
} from "./ui/uiTheme";

/** Optional map of lineId -> recorded audio URL (served under public/audio/).
 *  When absent, NarrationManager falls back cleanly to character voice blips. */
export const VOICE_MANIFEST: Readonly<Record<string, string>> = {};

let activeVoiceEl: HTMLAudioElement | null = null;
let activeVoiceSource: MediaElementAudioSourceNode | null = null;

function stopActiveVoice(): void {
  stopVoiceBlips();
  if (activeVoiceEl) {
    try {
      activeVoiceEl.pause();
      activeVoiceEl.src = "";
    } catch { /* ignore */ }
    activeVoiceEl = null;
  }
  if (activeVoiceSource) {
    try { activeVoiceSource.disconnect(); } catch { /* ignore */ }
    activeVoiceSource = null;
  }
}

function playVoiceLine(lineId: string | null, speakerName: string | null, text: string): void {
  stopActiveVoice();
  if (isAudioMuted() || getBusVolumes().voice <= 0.01) return;
  const clipUrl = lineId ? VOICE_MANIFEST[lineId] : undefined;
  const duckMs = Math.min(3400, Math.max(1000, text.length * 42));
  duckMusic(duckMs, 0.45);
  if (clipUrl) {
    try {
      const el = new Audio(clipUrl);
      const audio = getAudioContext();
      const src = audio.createMediaElementSource(el);
      src.connect(getVoiceBus());
      activeVoiceEl = el;
      activeVoiceSource = src;
      void el.play().catch(() => {
        playVoiceBlips(speakerName, text);
      });
      return;
    } catch {
      // Fall through to voice blips.
    }
  }
  playVoiceBlips(speakerName, text);
}

const DEFAULT_Y = 150;
const DEFAULT_WORD_WRAP = 1400;
const FRAMED_WORD_WRAP = 920;
const FADE_DURATION_MS = 400;
const CARD_PAD_X = 30;
const CARD_PAD_Y = 18;
const DEFAULT_SPEAKER_NAME = "Runa";
const SPEAKER_TAB_MIN_W = 86;
const SPEAKER_TAB_PAD_X = 30;
const SPEAKER_TAB_SIDE_PAD = 56;

interface NarrationConfig {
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
}

export class NarrationManager {
  private readonly text: Phaser.GameObjects.Text;
  private readonly framed: boolean;
  private readonly defaultSpeakerName: string | null;
  /** Framed mode only: a container holding the card plate + corners + text, so
   *  the whole caption fades/positions as one and the plate resizes per line. */
  private container?: Phaser.GameObjects.Container;
  private cardShadow?: Phaser.GameObjects.Graphics;
  private cardPlate?: UiPlateObject;
  private cardCorners?: Phaser.GameObjects.Graphics;
  private speakerBg?: Phaser.GameObjects.Graphics;
  private speakerText?: Phaser.GameObjects.Text;
  private cardW = 0;
  private cardH = 0;
  private renderedLineKey = "";
  private readonly onSpeak?: (speakerName: string | null, text: string) => void;

  constructor(
    private readonly scene: Phaser.Scene,
    config: NarrationConfig = {},
  ) {
    this.framed = config.framed === true;
    this.defaultSpeakerName = config.speakerName === undefined
      ? DEFAULT_SPEAKER_NAME
      : config.speakerName;
    this.onSpeak = config.onSpeak;
    const cx = scene.scale.width / 2;
    const cy = config.y ?? DEFAULT_Y;

    if (this.framed) {
      // Card: dark ink text on a painted parchment plaque, sized to each line.
      this.container = scene.add.container(cx, cy).setAlpha(0);
      this.cardShadow = scene.add.graphics();
      this.cardPlate = makeParchmentPlate(scene, 360, 92, { alpha: 0.97 });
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
        this.cardShadow,
        this.cardPlate,
        this.cardCorners,
        this.speakerBg,
        this.speakerText,
        this.text,
      ]);
      this.container.setScrollFactor(0).setDepth(config.depth ?? 1350);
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
      this.text.setScrollFactor(0).setDepth(config.depth ?? 1350);
    }

    const root = this.container ?? this.text;
    const onTeardown = (): void => {
      stopActiveVoice();
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, onTeardown);
      scene.events.off(Phaser.Scenes.Events.DESTROY, onTeardown);
      root.destroy();
    };
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onTeardown);
    scene.events.once(Phaser.Scenes.Events.DESTROY, onTeardown);
  }

  /** Resize the parchment plate + corner brackets to wrap the current text,
   *  updating the painted NineSlice or Graphics fallback in place. */
  private redrawCard(): void {
    if (!this.cardPlate || !this.cardCorners) return;
    const usesPainted = isNineSlicePlate(this.cardPlate);
    const speakerTabW = this.speakerText?.visible
      ? Math.max(SPEAKER_TAB_MIN_W, this.speakerText.width + SPEAKER_TAB_PAD_X)
      : 0;
    const padX = usesPainted ? 52 : CARD_PAD_X;
    const padY = usesPainted ? 26 : CARD_PAD_Y;
    const w = Math.max(
      usesPainted ? 240 : 120,
      this.text.width + padX * 2,
      speakerTabW + SPEAKER_TAB_SIDE_PAD + (usesPainted ? 28 : 0),
    );
    const h = Math.max(usesPainted ? 86 : 56, this.text.height + padY * 2);
    this.cardW = w;
    this.cardH = h;

    if (this.cardShadow) {
      this.cardShadow.clear();
      this.cardShadow.fillStyle(0x060409, 0.34);
      this.cardShadow.fillRoundedRect(-w / 2 + 4, -h / 2 + 8, w, h, 12);
    }

    if (usesPainted) {
      resizeUiPlate(this.cardPlate, w, h);
      this.cardCorners.clear();
    } else {
      const g = this.cardPlate as Phaser.GameObjects.Graphics;
      g.clear();
      g.fillStyle(UI_HEX.parchment, 0.96);
      g.fillRoundedRect(-w / 2, -h / 2, w, h, 10);
      g.lineStyle(2, UI_HEX.frame, 0.9);
      g.strokeRoundedRect(-w / 2, -h / 2, w, h, 10);

      this.cardCorners.clear();
      const inset = 7, size = 8;
      const x = w / 2 - inset, y = h / 2 - inset;
      this.cardCorners.lineStyle(2, UI_HEX.brass, 0.9);
      this.cardCorners.beginPath(); this.cardCorners.moveTo(-x, -y + size); this.cardCorners.lineTo(-x, -y); this.cardCorners.lineTo(-x + size, -y); this.cardCorners.strokePath();
      this.cardCorners.beginPath(); this.cardCorners.moveTo(x - size, -y); this.cardCorners.lineTo(x, -y); this.cardCorners.lineTo(x, -y + size); this.cardCorners.strokePath();
      this.cardCorners.beginPath(); this.cardCorners.moveTo(-x, y - size); this.cardCorners.lineTo(-x, y); this.cardCorners.lineTo(-x + size, y); this.cardCorners.strokePath();
      this.cardCorners.beginPath(); this.cardCorners.moveTo(x - size, y); this.cardCorners.lineTo(x, y); this.cardCorners.lineTo(x, y - size); this.cardCorners.strokePath();
    }

    if (this.speakerBg && this.speakerText && this.speakerText.visible) {
      const tabW = Math.max(SPEAKER_TAB_MIN_W, this.speakerText.width + SPEAKER_TAB_PAD_X);
      const tabH = Math.max(28, this.speakerText.height + 10);
      const tabX = -w / 2 + (usesPainted ? 44 : 28);
      const tabY = -h / 2 - tabH / 2 + 6;
      this.speakerBg.clear();
      this.speakerBg.fillStyle(0x1e1710, 0.98);
      this.speakerBg.fillRoundedRect(tabX, tabY, tabW, tabH, 6);
      this.speakerBg.lineStyle(2, UI_HEX.brass, 0.92);
      this.speakerBg.strokeRoundedRect(tabX, tabY, tabW, tabH, 6);
      this.speakerText.setPosition(tabX + tabW / 2, tabY + tabH / 2 - 1);
    }
  }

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
      .setFontSize(label.includes("\n") ? 14 : 17)
      .setText(label)
      .setVisible(true);
    this.speakerBg.setVisible(true);
  }

  private formatSpeakerName(name: string): string {
    if (name.length <= 12) return name;
    if (name.includes("-")) return name.replace("-", "-\n");
    const words = name.split(/\s+/);
    if (words.length > 1) return `${words[0]}\n${words.slice(1).join(" ")}`;
    return name;
  }

  /** Render a canonical Runa line by ID. Falls back to sayRaw() if the ID is
   *  unknown (so a typo or stale ID degrades gracefully rather than blanking
   *  the caption). Plays VOICE_MANIFEST[lineId] or falls back to voiceBlips. */
  say(lineId: string, opts: NarrationOptions = {}): void {
    const line = getRunaLine(lineId);
    const speakerName = opts.speakerName === undefined
      ? this.defaultSpeakerName
      : opts.speakerName;
    if (!line) {
      this.sayRaw(`[missing line: ${lineId}]`, { speakerName });
      return;
    }
    this.sayRawInternal(line.text, { speakerName }, lineId);
  }

  /** Render an inline caption. Use for transitional/inline copy that isn't
   *  in runaLines.ts yet. Migrate to say(lineId) over time. */
  sayRaw(text: string, opts: NarrationOptions = {}): void {
    this.sayRawInternal(text, opts, null);
  }

  private sayRawInternal(text: string, opts: NarrationOptions, lineId: string | null): void {
    if (text.trim().length === 0) {
      this.clear();
      return;
    }
    const speakerName = opts.speakerName === undefined
      ? this.defaultSpeakerName
      : opts.speakerName;
    const lineKey = `${speakerName ?? ""}\n${text}`;
    const changed = lineKey !== this.renderedLineKey;
    this.text.setText(text);
    if (this.framed) this.setSpeaker(speakerName);
    if (this.framed) this.redrawCard();
    if (text) this.onSpeak?.(speakerName, text);
    const root = this.container ?? this.text;
    this.scene.tweens.killTweensOf(root);
    root.setAlpha(0);
    if (this.framed && changed) this.playCardWake();
    if (changed) playVoiceLine(lineId, speakerName, text);
    this.renderedLineKey = lineKey;
    this.scene.tweens.add({
      targets: root,
      alpha: 1,
      duration: FADE_DURATION_MS,
      ease: "Sine.easeOut",
    });
  }

  /** Clear the caption immediately (no fade). */
  clear(): void {
    stopActiveVoice();
    const root = this.container ?? this.text;
    this.scene.tweens.killTweensOf(root);
    this.text.setText("");
    this.renderedLineKey = "";
    if (this.framed) {
      this.setSpeaker(null);
      this.cardShadow?.clear();
      if (this.cardPlate && !isNineSlicePlate(this.cardPlate)) {
        this.cardPlate.clear();
      }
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

  /** Current visible caption — used by scenes that gate logic on "is the
   *  narrator already saying this?" */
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
