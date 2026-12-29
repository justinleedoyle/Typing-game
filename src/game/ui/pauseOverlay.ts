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
import { cornerTicks, isNineSlicePlate, makeParchmentPlate, UI_CSS, UI_HEX, UI_TEXTURES } from "./uiTheme";
import { suppressNextMobileKeyboardFocus } from "../../mobileInput";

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

    // Top-right painted brass medallion "II" Pause button (generous touch target).
    const bx = scene.scale.width - 46;
    const by = 42;
    const badgeBg = scene.add.graphics();
    const paintBadge = (hover: boolean): void => {
      badgeBg.clear();
      badgeBg.fillStyle(hover ? 0x3b2d20 : 0x1e1712, 0.92);
      badgeBg.fillCircle(0, 0, 26);
      badgeBg.lineStyle(2.5, hover ? 0xf2cf76 : UI_HEX.brass, 0.95);
      badgeBg.strokeCircle(0, 0, 26);
      badgeBg.lineStyle(1, 0x705832, 0.72);
      badgeBg.strokeCircle(0, 0, 20);
    };
    paintBadge(false);
    const badgeTxt = scene.add
      .text(0, -1, "II", {
        fontFamily: SERIF,
        fontSize: "20px",
        color: UI_CSS.parchment,
      })
      .setOrigin(0.5);
    const hit = scene.add.circle(0, 0, 34, 0, 0).setInteractive({ useHandCursor: true });
    hit.on("pointerdown", () => {
      suppressNextMobileKeyboardFocus();
      this.toggle();
    });
    hit.on("pointerover", () => {
      paintBadge(true);
      badgeTxt.setColor("#ffeab2");
    });
    hit.on("pointerout", () => {
      paintBadge(false);
      badgeTxt.setColor(UI_CSS.parchment);
    });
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
    suppressNextMobileKeyboardFocus();
    (document.activeElement as HTMLElement | null)?.blur?.();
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
    const panelW = 900;
    const panelH = 620;
    const root = this.scene.add.container(width / 2, height / 2 + 22).setDepth(2500).setScrollFactor(0);

    const dimmer = this.scene.add
      .rectangle(0, -22, width * 2, height * 2, 0x05050a, 0.84)
      .setInteractive();
    dimmer.on("pointerdown", () => suppressNextMobileKeyboardFocus());
    const shadow = this.scene.add.graphics();
    shadow.fillStyle(0x050408, 0.52);
    shadow.fillRoundedRect(-panelW / 2 + 8, -panelH / 2 + 12, panelW, panelH, 16);
    const bg = makeParchmentPlate(this.scene, panelW, panelH, { alpha: 0.99 });
    const usesPainted = isNineSlicePlate(bg);

    const title = this.scene.add
      .text(0, -panelH / 2 + 62, "Paused", {
        fontFamily: SERIF,
        fontSize: "48px",
        color: UI_CSS.ink,
      })
      .setOrigin(0.5);

    const headerRule = this.scene.add.graphics();
    headerRule.lineStyle(1.4, UI_HEX.frame, 0.42);
    headerRule.lineBetween(-panelW / 2 + 78, -panelH / 2 + 100, panelW / 2 - 78, -panelH / 2 + 100);
    // Subtle vertical divider between Audio and Comfort columns.
    headerRule.lineStyle(1, UI_HEX.frame, 0.28);
    headerRule.lineBetween(0, -185, 0, 145);

    const children: Phaser.GameObjects.GameObject[] = [dimmer, shadow, bg];
    if (!usesPainted) {
      children.push(cornerTicks(this.scene, panelW, panelH, { inset: 12, size: 16, width: 2 }));
    }
    if (this.scene.textures.exists(UI_TEXTURES.waxSeal)) {
      children.push(
        this.scene.add
          .image(panelW / 2 - 72, -panelH / 2 + 64, UI_TEXTURES.waxSeal)
          .setDisplaySize(56, 56)
          .setAlpha(0.92),
      );
    }
    children.push(headerRule, title);
    root.add(children);

    // Build tactile walnut-and-brass buttons with double bevel & corner rivets.
    const addBtn = (
      x: number,
      y: number,
      w: number,
      initialLabel: string,
      onClick: (labelObj: Phaser.GameObjects.Text) => void,
      opts: { accent?: boolean; level?: () => number; active?: () => boolean } = {},
    ): Phaser.GameObjects.Text => {
      const accent = opts.accent ?? false;
      const btn = this.scene.add.container(x, y);
      const g = this.scene.add.graphics();
      const hasBar = typeof opts.level === "function";
      const hasPip = typeof opts.active === "function";
      const paint = (hover: boolean): void => {
        g.clear();
        const activeOn = hasPip ? opts.active!() : false;
        g.fillStyle(hover ? 0x3f2f22 : accent ? 0x2a1c12 : activeOn ? 0x352618 : 0x261d15, 0.98);
        g.fillRoundedRect(-w / 2, -20, w, 40, 7);
        g.lineStyle(
          hover ? 2.2 : 1.8,
          hover ? 0xf2cf76 : activeOn ? 0xe0b95e : UI_HEX.brass,
          hover ? 1 : activeOn ? 0.96 : 0.88,
        );
        g.strokeRoundedRect(-w / 2, -20, w, 40, 7);
        g.lineStyle(1, 0x8a6d38, hover ? 0.65 : 0.38);
        g.strokeRoundedRect(-w / 2 + 4, -16, w - 8, 32, 5);
        g.fillStyle(hover ? 0xf2cf76 : UI_HEX.brass, 0.85);
        if (!hasPip) {
          g.fillCircle(-w / 2 + 11, 0, 2);
        }
        g.fillCircle(w / 2 - 11, 0, 2);

        if (hasBar) {
          const trackW = w - 44;
          const trackH = 4;
          const trackX = -trackW / 2;
          const trackY = 10;
          const frac = Math.max(0, Math.min(1, opts.level!()));
          g.fillStyle(0x120d09, 0.92);
          g.fillRoundedRect(trackX, trackY, trackW, trackH, 2);
          g.lineStyle(0.8, 0x6e5a36, 0.65);
          g.strokeRoundedRect(trackX, trackY, trackW, trackH, 2);
          if (frac > 0.005) {
            g.fillStyle(hover ? 0xf6d37c : 0xdcb255, 0.95);
            g.fillRoundedRect(trackX, trackY, Math.max(4, trackW * frac), trackH, 2);
          }
        }
        if (hasPip) {
          const px = -w / 2 + 24;
          if (activeOn) {
            g.fillStyle(0xf2b949, 0.28);
            g.fillCircle(px, 0, 8);
            g.fillStyle(0xf2b949, 0.96);
            g.fillCircle(px, 0, 4.5);
          } else {
            g.lineStyle(1.4, 0x8a6d38, 0.7);
            g.strokeCircle(px, 0, 4.2);
          }
        }
      };
      paint(false);
      const t = this.scene.add
        .text(hasPip ? 8 : 0, hasBar ? -4 : 0, initialLabel, {
          fontFamily: SERIF,
          fontSize: hasBar ? "17px" : "19px",
          color: accent ? "#f7da8c" : UI_CSS.parchment,
        })
        .setOrigin(0.5);
      const zone = this.scene.add.rectangle(0, 0, w, 40, 0, 0).setInteractive({ useHandCursor: true });
      let hovered = false;
      zone.on("pointerover", () => {
        hovered = true;
        t.setColor("#ffeab2");
        paint(true);
      });
      zone.on("pointerout", () => {
        hovered = false;
        t.setColor(accent ? "#f7da8c" : UI_CSS.parchment);
        paint(false);
      });
      zone.on("pointerdown", () => {
        suppressNextMobileKeyboardFocus();
        playChime();
        onClick(t);
        paint(hovered);
      });
      btn.add([g, t, zone]);
      root.add(btn);
      return t;
    };

    const st = this.opts.store.get();
    const mix = getBusVolumes();

    // Left column — Audio mixer
    root.add(
      this.scene.add
        .text(-210, -196, "Audio Mixer", {
          fontFamily: SERIF,
          fontSize: "23px",
          fontStyle: "italic",
          color: UI_CSS.inkSoft,
        })
        .setOrigin(0.5),
    );
    addBtn(-210, -145, 326, `Master: ${getAudioLevel()}`, (t) => {
      const idx = AUDIO_LEVEL_CYCLE.indexOf(getAudioLevel());
      const next = AUDIO_LEVEL_CYCLE[(idx + 1) % AUDIO_LEVEL_CYCLE.length]!;
      this.opts.store.update((s) => { s.audioLevel = next; });
      setAudioLevel(next);
      t.setText(`Master: ${next}`);
    });
    const buses: Array<[keyof AudioMix, string, number]> = [
      ["music", "Music", -95],
      ["sfx", "SFX", -45],
      ["voice", "Voice", 5],
      ["ambience", "Ambience", 55],
    ];
    for (const [key, label, by] of buses) {
      addBtn(
        -210,
        by,
        326,
        `${label}: ${Math.round(mix[key] * 100)}%`,
        (t) => {
          const currentMix = getBusVolumes();
          const next = nextVol(currentMix[key]);
          this.opts.store.update((s) => { s.audioMix[key] = next; });
          setBusVolumes({ [key]: next });
          t.setText(`${label}: ${Math.round(next * 100)}%`);
        },
        { level: () => getBusVolumes()[key] },
      );
    }

    // Right column — Difficulty & Accessibility
    root.add(
      this.scene.add
        .text(210, -196, "Comfort & Access", {
          fontFamily: SERIF,
          fontSize: "23px",
          fontStyle: "italic",
          color: UI_CSS.inkSoft,
        })
        .setOrigin(0.5),
    );
    addBtn(210, -145, 326, `Difficulty: ${difficultyLabel(st.difficulty)}`, (t) => {
      const cur = this.opts.store.get().difficulty;
      const idx = DIFF_CYCLE.indexOf(cur);
      const next = DIFF_CYCLE[(idx + 1) % DIFF_CYCLE.length]!;
      this.opts.store.update((s) => { s.difficulty = next; });
      t.setText(`Difficulty: ${difficultyLabel(next)}`);
    });
    const acc = st.accessibility;
    addBtn(
      210,
      -95,
      326,
      `Slow Mode (0.72×): ${acc.slowMode ? "On" : "Off"}`,
      (t) => {
        this.opts.store.update((s) => { s.accessibility.slowMode = !s.accessibility.slowMode; });
        const next = this.opts.store.get().accessibility;
        setActiveAccessibility(next);
        t.setText(`Slow Mode (0.72×): ${next.slowMode ? "On" : "Off"}`);
      },
      { active: () => this.opts.store.get().accessibility.slowMode },
    );
    addBtn(
      210,
      -45,
      326,
      `Typing Font: ${acc.typingFont === "sans" ? "Atkinson Sans" : "Storybook Serif"}`,
      (t) => {
        this.opts.store.update((s) => {
          s.accessibility.typingFont = s.accessibility.typingFont === "sans" ? "serif" : "sans";
        });
        const next = this.opts.store.get().accessibility;
        setActiveAccessibility(next);
        t.setText(`Typing Font: ${next.typingFont === "sans" ? "Atkinson Sans" : "Storybook Serif"}`);
      },
      { active: () => this.opts.store.get().accessibility.typingFont === "sans" },
    );
    addBtn(
      210,
      5,
      326,
      `Word Size: ${acc.wordSize === "large" ? "Large" : "Standard"}`,
      (t) => {
        this.opts.store.update((s) => {
          s.accessibility.wordSize = s.accessibility.wordSize === "large" ? "standard" : "large";
        });
        const next = this.opts.store.get().accessibility;
        setActiveAccessibility(next);
        t.setText(`Word Size: ${next.wordSize === "large" ? "Large" : "Standard"}`);
      },
      { active: () => this.opts.store.get().accessibility.wordSize === "large" },
    );
    addBtn(
      210,
      55,
      326,
      `Plates: ${acc.highContrastPlates ? "High Contrast" : "Standard"}`,
      (t) => {
        this.opts.store.update((s) => {
          s.accessibility.highContrastPlates = !s.accessibility.highContrastPlates;
        });
        const next = this.opts.store.get().accessibility;
        setActiveAccessibility(next);
        t.setText(`Plates: ${next.highContrastPlates ? "High Contrast" : "Standard"}`);
      },
      { active: () => this.opts.store.get().accessibility.highContrastPlates },
    );
    addBtn(
      210,
      105,
      326,
      `Reduced Motion: ${acc.reducedMotion ? "On" : "Off"}`,
      (t) => {
        this.opts.store.update((s) => {
          s.accessibility.reducedMotion = !s.accessibility.reducedMotion;
        });
        const next = this.opts.store.get().accessibility;
        setActiveAccessibility(next);
        t.setText(`Reduced Motion: ${next.reducedMotion ? "On" : "Off"}`);
      },
      { active: () => this.opts.store.get().accessibility.reducedMotion },
    );

    // Controls glossary line
    root.add(
      this.scene.add
        .text(
          0,
          172,
          "Shift+Letter: Spell  ·  Alt/Option+Letter: Wild Cast  ·  Enter/Space: Exact  ·  Esc: Pause  ·  Ctrl+Shift+P: Difficulty",
          {
            fontFamily: SERIF,
            fontSize: "14px",
            fontStyle: "italic",
            color: UI_CSS.inkSoft,
            align: "center",
            wordWrap: { width: panelW - 72 },
          },
        )
        .setOrigin(0.5),
    );

    // Primary footer actions
    addBtn(-160, 240, 240, "Resume", () => this.resume(), { accent: true });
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
