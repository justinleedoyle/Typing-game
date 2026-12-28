// In-realm Pause Overlay ("II" brass badge in top-right or Esc when no word
// is actively claimed). Cleanly freezes scene timers, tweens, and optional
// BeatClock while letting players tune 4-bus audio, Difficulty, Accessibility,
// read the compact Controls/Relics legend, or return to the Portal Chamber.

import Phaser from "phaser";
import { getAudioLevel, getBusVolumes, setAudioLevel, setBusVolumes } from "../../audio/context";
import { playChime } from "../../audio/chime";
import { setActiveAccessibility } from "../accessibility";
import { SERIF } from "../palette";
import type { AudioLevel, AudioMix, Difficulty, SaveStore } from "../saveState";
import { difficultyLabel } from "../purist";
import { cornerTicks, UI_CSS, UI_HEX } from "./uiTheme";

export interface PauseOverlayOptions {
  store: SaveStore;
  /** Returns true when a word target is currently claimed (so Esc cancels the
   *  word first instead of unexpectedly opening Pause). */
  hasActiveClaim?: () => boolean;
  /** Optional hooks to pause/resume realm-specific clocks (e.g. Bell BeatClock). */
  onPause?: () => void;
  onResume?: () => void;
  /** Optional override for Return to Hub navigation. */
  onReturnToHub?: () => void;
}

const AUDIO_LEVEL_CYCLE: readonly AudioLevel[] = ["loud", "medium", "quiet", "off"];
const DIFF_CYCLE: readonly Difficulty[] = ["forgiving", "standard", "purist"];
const VOL_STEPS = [0, 0.35, 0.65, 0.9, 1.0];

function nextVol(v: number): number {
  const idx = VOL_STEPS.findIndex((s) => s > v + 0.04);
  return idx === -1 ? 0 : VOL_STEPS[idx]!;
}

export class PauseOverlay {
  private paused = false;
  private overlay: Phaser.GameObjects.Container | null = null;
  private badge: Phaser.GameObjects.Container;
  private keyListener: (ev: KeyboardEvent) => void;
  private destroyed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly opts: PauseOverlayOptions,
  ) {
    // Sync active accessibility cache whenever a realm mounts.
    setActiveAccessibility(opts.store.get().accessibility);

    // Top-right clickable brass "II" Pause badge (generous touch target for thumbs).
    const bx = scene.scale.width - 46;
    const by = 42;
    const badgeBg = scene.add.graphics();
    badgeBg.fillStyle(UI_HEX.panel, 0.82);
    badgeBg.fillRoundedRect(-27, -24, 54, 48, 9);
    badgeBg.lineStyle(1.5, UI_HEX.brass, 0.88);
    badgeBg.strokeRoundedRect(-27, -24, 54, 48, 9);
    const badgeTxt = scene.add
      .text(0, -1, "II", {
        fontFamily: SERIF,
        fontSize: "21px",
        color: UI_CSS.parchment,
      })
      .setOrigin(0.5);
    const hit = scene.add.rectangle(0, 0, 72, 64, 0, 0).setInteractive({ useHandCursor: true });
    hit.on("pointerdown", () => this.toggle());
    hit.on("pointerover", () => badgeTxt.setColor("#ffe6a0"));
    hit.on("pointerout", () => badgeTxt.setColor(UI_CSS.parchment));
    this.badge = scene.add.container(bx, by, [badgeBg, badgeTxt, hit]).setDepth(2100).setScrollFactor(0);

    this.keyListener = (ev: KeyboardEvent) => {
      if (this.destroyed) return;
      if (this.paused) {
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopPropagation();
          this.resume();
          return;
        }
        ev.stopPropagation();
        if (ev.key === " " || ev.key === "Backspace" || ev.key === "Tab" || ev.key === "Enter") {
          ev.preventDefault();
        }
        return;
      }
      if (ev.key !== "Escape") return;
      if (this.opts.hasActiveClaim?.()) return;
      ev.preventDefault();
      ev.stopPropagation();
      this.open();
    };
    window.addEventListener("keydown", this.keyListener, true);

    const onTeardown = (): void => {
      this.destroy();
    };
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, onTeardown);
    scene.events.once(Phaser.Scenes.Events.DESTROY, onTeardown);
  }

  isPaused(): boolean {
    return this.paused;
  }

  toggle(): void {
    if (this.paused) this.resume();
    else this.open();
  }

  open(): void {
    if (this.paused || this.destroyed) return;
    this.paused = true;
    this.scene.time.paused = true;
    this.scene.tweens.pauseAll();
    this.opts.onPause?.();
    this.renderPanel();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.overlay?.destroy();
    this.overlay = null;
    this.scene.time.paused = false;
    this.scene.tweens.resumeAll();
    this.opts.onResume?.();
  }

  private renderPanel(): void {
    this.overlay?.destroy();
    const { width, height } = this.scene.scale;
    const panelW = 860;
    const panelH = 610;
    const root = this.scene.add.container(width / 2, height / 2).setDepth(2500).setScrollFactor(0);

    const dimmer = this.scene.add.rectangle(0, 0, width * 2, height * 2, 0x05050a, 0.62).setInteractive();
    const bg = this.scene.add.graphics();
    bg.fillStyle(UI_HEX.panel, 0.96);
    bg.fillRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 14);
    bg.lineStyle(2.5, UI_HEX.brass, 0.92);
    bg.strokeRoundedRect(-panelW / 2, -panelH / 2, panelW, panelH, 14);
    const corners = cornerTicks(this.scene, panelW, panelH, { inset: 10, size: 16, width: 2 });

    const title = this.scene.add
      .text(0, -panelH / 2 + 48, "Paused", {
        fontFamily: SERIF,
        fontSize: "44px",
        color: UI_CSS.parchment,
      })
      .setOrigin(0.5);

    root.add([dimmer, bg, corners, title]);

    const addBtn = (x: number, y: number, w: number, label: string, onClick: () => void): void => {
      const btn = this.scene.add.container(x, y);
      const g = this.scene.add.graphics();
      g.fillStyle(0x282019, 0.95);
      g.fillRoundedRect(-w / 2, -20, w, 40, 7);
      g.lineStyle(1.5, UI_HEX.brass, 0.65);
      g.strokeRoundedRect(-w / 2, -20, w, 40, 7);
      const t = this.scene.add
        .text(0, 0, label, { fontFamily: SERIF, fontSize: "20px", color: UI_CSS.parchment })
        .setOrigin(0.5);
      const zone = this.scene.add.rectangle(0, 0, w, 40, 0, 0).setInteractive({ useHandCursor: true });
      zone.on("pointerover", () => {
        t.setColor("#ffe6a0");
        g.clear();
        g.fillStyle(0x3a2e22, 0.98);
        g.fillRoundedRect(-w / 2, -20, w, 40, 7);
        g.lineStyle(1.8, UI_HEX.brass, 0.95);
        g.strokeRoundedRect(-w / 2, -20, w, 40, 7);
      });
      zone.on("pointerout", () => {
        t.setColor(UI_CSS.parchment);
        g.clear();
        g.fillStyle(0x282019, 0.95);
        g.fillRoundedRect(-w / 2, -20, w, 40, 7);
        g.lineStyle(1.5, UI_HEX.brass, 0.65);
        g.strokeRoundedRect(-w / 2, -20, w, 40, 7);
      });
      zone.on("pointerdown", () => {
        playChime();
        onClick();
      });
      btn.add([g, t, zone]);
      root.add(btn);
    };

    const st = this.opts.store.get();
    const mix = getBusVolumes();

    // Left column — Audio mixer
    root.add(this.scene.add.text(-210, -195, "Audio Mixer", { fontFamily: SERIF, fontSize: "22px", fontStyle: "italic", color: "#d4b878" }).setOrigin(0.5));
    addBtn(-210, -145, 320, `Master: ${getAudioLevel()}`, () => {
      const idx = AUDIO_LEVEL_CYCLE.indexOf(getAudioLevel());
      const next = AUDIO_LEVEL_CYCLE[(idx + 1) % AUDIO_LEVEL_CYCLE.length]!;
      this.opts.store.update((s) => { s.audioLevel = next; });
      setAudioLevel(next);
      this.renderPanel();
    });
    const buses: Array<[keyof AudioMix, string, number]> = [
      ["music", "Music", -95],
      ["sfx", "SFX", -45],
      ["voice", "Voice", 5],
      ["ambience", "Ambience", 55],
    ];
    for (const [key, label, by] of buses) {
      addBtn(-210, by, 320, `${label}: ${Math.round(mix[key] * 100)}%`, () => {
        const next = nextVol(mix[key]);
        this.opts.store.update((s) => { s.audioMix[key] = next; });
        setBusVolumes({ [key]: next });
        this.renderPanel();
      });
    }

    // Right column — Difficulty & Accessibility
    root.add(this.scene.add.text(210, -195, "Comfort & Access", { fontFamily: SERIF, fontSize: "22px", fontStyle: "italic", color: "#d4b878" }).setOrigin(0.5));
    addBtn(210, -145, 320, `Difficulty: ${difficultyLabel(st.difficulty)}`, () => {
      const idx = DIFF_CYCLE.indexOf(st.difficulty);
      const next = DIFF_CYCLE[(idx + 1) % DIFF_CYCLE.length]!;
      this.opts.store.update((s) => { s.difficulty = next; });
      this.renderPanel();
    });
    const acc = st.accessibility;
    addBtn(210, -95, 320, `Slow Mode (0.72×): ${acc.slowMode ? "On" : "Off"}`, () => {
      this.opts.store.update((s) => { s.accessibility.slowMode = !s.accessibility.slowMode; });
      setActiveAccessibility(this.opts.store.get().accessibility);
      this.renderPanel();
    });
    addBtn(210, -45, 320, `Typing Font: ${acc.typingFont === "sans" ? "Atkinson Sans" : "Storybook Serif"}`, () => {
      this.opts.store.update((s) => {
        s.accessibility.typingFont = s.accessibility.typingFont === "sans" ? "serif" : "sans";
      });
      setActiveAccessibility(this.opts.store.get().accessibility);
      this.renderPanel();
    });
    addBtn(210, 5, 320, `Word Size: ${acc.wordSize === "large" ? "Large" : "Standard"}`, () => {
      this.opts.store.update((s) => {
        s.accessibility.wordSize = s.accessibility.wordSize === "large" ? "standard" : "large";
      });
      setActiveAccessibility(this.opts.store.get().accessibility);
      this.renderPanel();
    });
    addBtn(210, 55, 320, `Plates: ${acc.highContrastPlates ? "High Contrast" : "Standard"}`, () => {
      this.opts.store.update((s) => {
        s.accessibility.highContrastPlates = !s.accessibility.highContrastPlates;
      });
      setActiveAccessibility(this.opts.store.get().accessibility);
      this.renderPanel();
    });
    addBtn(210, 105, 320, `Reduced Motion: ${acc.reducedMotion ? "On" : "Off"}`, () => {
      this.opts.store.update((s) => {
        s.accessibility.reducedMotion = !s.accessibility.reducedMotion;
      });
      setActiveAccessibility(this.opts.store.get().accessibility);
      this.renderPanel();
    });

    // Controls glossary line
    root.add(
      this.scene.add
        .text(
          0,
          172,
          "Shift+Letter: Spell   ·   Alt/Option+Letter: Wild Cast   ·   Enter/Space: Exact Match   ·   Esc: Cancel / Pause   ·   Ctrl+Shift+P: Difficulty",
          {
            fontFamily: SERIF,
            fontSize: "16px",
            fontStyle: "italic",
            color: "#c8bca6",
            align: "center",
            wordWrap: { width: panelW - 80 },
          },
        )
        .setOrigin(0.5),
    );

    // Primary footer actions
    addBtn(-160, 240, 240, "Resume", () => this.resume());
    addBtn(160, 240, 260, "Return to Hub", () => {
      this.resume();
      if (this.opts.onReturnToHub) {
        this.opts.onReturnToHub();
      } else {
        this.scene.scene.start("PortalChamberScene", { store: this.opts.store });
      }
    });

    this.overlay = root;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener("keydown", this.keyListener, true);
    if (this.paused) {
      this.scene.time.paused = false;
      this.scene.tweens.resumeAll();
      this.paused = false;
    }
    this.overlay?.destroy();
    this.overlay = null;
    if (this.badge.active) this.badge.destroy();
  }
}
