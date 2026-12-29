import Phaser from "phaser";
import { playWaxStamp } from "../../audio/sfx";
import { SERIF } from "../palette";
import { RELICS } from "../relics";
import type { SaveStore } from "../saveState";
import type { SessionStats } from "../sessionStats";
import { playWordCompleteBurst } from "../vfx";
import { cornerTicks, makeParchmentPlate, UI_CSS, UI_HEX, UI_TEXTURES } from "./uiTheme";

export interface AlmanacStampSummary {
  accuracyPct?: number;
  bestCombo?: number;
  wordsCompleted?: number;
  keepsakes?: string[];
}

interface AlmanacStampOptions {
  fontSize?: number;
  holdMs?: number;
  summary?: AlmanacStampSummary;
  onReveal?: () => void;
}

/** Build a warm kid-friendly chapter summary from the realm session stats and
 *  the keepsakes collected from that realm. */
export function buildRealmStampSummary(
  stats: SessionStats,
  store: SaveStore,
  realmId: string,
): AlmanacStampSummary {
  const wordsCompleted = stats.getWordsCompleted();
  const bestCombo = stats.getBestCombo();
  const keepsakes = store
    .get()
    .satchel.filter((id) => RELICS[id]?.realmId === realmId)
    .map((id) => RELICS[id]!.name);

  return {
    accuracyPct: wordsCompleted > 0 || bestCombo > 0 ? stats.getSessionAccuracy() : undefined,
    bestCombo: bestCombo > 0 ? bestCombo : undefined,
    wordsCompleted: wordsCompleted > 0 ? wordsCompleted : undefined,
    keepsakes: keepsakes.length > 0 ? keepsakes : undefined,
  };
}

export function showAlmanacStampCard(
  scene: Phaser.Scene,
  realmName: string,
  onDone: () => void,
  opts: AlmanacStampOptions = {},
): Phaser.GameObjects.Container {
  const fontSize = opts.fontSize ?? 54;
  const summary = opts.summary;

  const statParts: string[] = [];
  if (typeof summary?.accuracyPct === "number") {
    statParts.push(`${summary.accuracyPct}% steady`);
  }
  if (typeof summary?.bestCombo === "number" && summary.bestCombo > 0) {
    statParts.push(`${summary.bestCombo} best streak`);
  }
  if (typeof summary?.wordsCompleted === "number" && summary.wordsCompleted > 0) {
    statParts.push(
      `${summary.wordsCompleted} ${summary.wordsCompleted === 1 ? "word" : "words"}`,
    );
  }
  const statsLine = statParts.join("  ·  ");

  const keepsakes = summary?.keepsakes ?? [];
  const keepsakeDisplay =
    keepsakes.length > 3
      ? `${keepsakes.slice(0, 3).join(" · ")} +${keepsakes.length - 3} more`
      : keepsakes.join(" · ");
  const keepsakeLine = keepsakes.length > 0 ? `Carried: ${keepsakeDisplay}` : "";

  const hasSummary = statsLine.length > 0 || keepsakeLine.length > 0;
  const holdMs = opts.holdMs ?? (hasSummary ? 3000 : 1500);

  const container = scene.add
    .container(scene.scale.width / 2, scene.scale.height / 2)
    .setAlpha(0)
    .setScale(0.6)
    .setDepth(2300)
    .setScrollFactor(0);

  const eyebrow = scene.add
    .text(0, 0, "almanac stamp", {
      fontFamily: SERIF,
      fontSize: "18px",
      fontStyle: "italic",
      color: UI_CSS.inkSoft,
      align: "center",
    })
    .setOrigin(0.5);

  const title = scene.add
    .text(0, 0, realmName, {
      fontFamily: SERIF,
      fontSize: `${fontSize}px`,
      color: UI_CSS.ink,
      align: "center",
      wordWrap: { width: 880 },
    })
    .setOrigin(0.5);

  const statsText = statsLine
    ? scene.add
        .text(0, 0, statsLine, {
          fontFamily: SERIF,
          fontSize: "21px",
          fontStyle: "italic",
          color: UI_CSS.inkSoft,
          align: "center",
          wordWrap: { width: 820 },
        })
        .setOrigin(0.5)
    : null;

  const keepsakeText = keepsakeLine
    ? scene.add
        .text(0, 0, keepsakeLine, {
          fontFamily: SERIF,
          fontSize: "17px",
          fontStyle: "italic",
          color: "#6b4720",
          align: "center",
          wordWrap: { width: 760 },
        })
        .setOrigin(0.5)
    : null;

  const contentW = Math.max(
    title.width,
    statsText?.width ?? 0,
    keepsakeText ? keepsakeText.width + 80 : 0,
  );
  const width = Math.min(1060, Math.max(540, contentW + 190));

  const extraH =
    (statsText ? statsText.height + 24 : 0) +
    (keepsakeText ? keepsakeText.height + 12 : 0) +
    (hasSummary ? 18 : 0);
  const height = Math.max(hasSummary ? 216 : 156, title.height + 104 + extraH);

  // Position text vertically from the top down inside the card height.
  const eyebrowY = -height / 2 + 34;
  const topRuleY = eyebrowY + 24;
  const titleY = topRuleY + 12 + title.height / 2;
  eyebrow.setY(eyebrowY);
  title.setY(titleY);

  let bottomRuleY: number | null = null;
  if (hasSummary) {
    bottomRuleY = titleY + title.height / 2 + 12;
    let cursorY = bottomRuleY + 16;
    if (statsText) {
      statsText.setY(cursorY + statsText.height / 2);
      cursorY += statsText.height + 10;
    }
    if (keepsakeText) {
      keepsakeText.setY(cursorY + keepsakeText.height / 2);
    }
  }

  const shadow = scene.add.graphics();
  shadow.fillStyle(0x050408, 0.36);
  shadow.fillRoundedRect(-width / 2 + 6, -height / 2 + 12, width, height, 14);

  const bg = makeParchmentPlate(scene, width, height, { alpha: 0.98 });
  const usesPainted = bg instanceof Phaser.GameObjects.NineSlice;

  const rule = scene.add.graphics();
  rule.lineStyle(1, UI_HEX.brass, 0.55);
  rule.lineBetween(-width / 2 + 72, topRuleY, width / 2 - 72, topRuleY);
  if (bottomRuleY !== null) {
    rule.lineStyle(1, UI_HEX.frame, 0.35);
    rule.lineBetween(-width / 2 + 108, bottomRuleY, width / 2 - 108, bottomRuleY);
  }

  const sealX = width / 2 - 80;
  const sealY = height / 2 - 42;
  let seal: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;
  if (scene.textures.exists(UI_TEXTURES.waxSeal)) {
    seal = scene.add
      .image(sealX, sealY, UI_TEXTURES.waxSeal)
      .setDisplaySize(86, 86)
      .setAlpha(0)
      .setScale(1.45 * (86 / Math.max(1, scene.textures.get(UI_TEXTURES.waxSeal).getSourceImage().width)));
  } else {
    const g = scene.add
      .graphics()
      .setPosition(sealX, sealY)
      .setAlpha(0)
      .setScale(1.45);
    drawSeal(g);
    seal = g;
  }

  const children: Phaser.GameObjects.GameObject[] = [shadow, bg];
  if (!usesPainted) {
    children.push(cornerTicks(scene, width, height, { inset: 9, size: 13, width: 2 }));
  }
  children.push(rule, eyebrow, title);
  if (statsText) children.push(statsText);
  if (keepsakeText) children.push(keepsakeText);
  children.push(seal);
  container.add(children);

  const targetScale =
    seal instanceof Phaser.GameObjects.Image ? 86 / Math.max(1, seal.width) : 1;

  let dismissed = false;
  let revealedAt = Infinity;
  let autoTimer: Phaser.Time.TimerEvent | null = null;
  let listenersAttached = false;

  const cleanupListeners = (): void => {
    if (!listenersAttached) return;
    listenersAttached = false;
    window.removeEventListener("keydown", onKeyDown, true);
    scene.input.off("pointerdown", onPointerDown);
    autoTimer?.remove();
    autoTimer = null;
  };

  const dismiss = (): void => {
    if (dismissed) return;
    dismissed = true;
    cleanupListeners();
    if (!container.scene) {
      onDone();
      return;
    }
    scene.tweens.add({
      targets: container,
      alpha: 0,
      scale: 1.04,
      duration: 300,
      ease: "Sine.easeIn",
      onComplete: () => {
        container.destroy();
        onDone();
      },
    });
  };

  const tryEarlyDismiss = (): void => {
    if (dismissed || Date.now() - revealedAt < 900) return;
    dismiss();
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === " " || ev.key === "Enter") {
      if (Date.now() - revealedAt < 900) return;
      ev.preventDefault();
      ev.stopPropagation();
      tryEarlyDismiss();
    }
  };

  const onPointerDown = (): void => {
    tryEarlyDismiss();
  };

  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanupListeners);

  scene.tweens.add({
    targets: container,
    alpha: 1,
    scale: 1,
    duration: 350,
    ease: "Back.easeOut",
    onComplete: () => {
      playWaxStamp();
      opts.onReveal?.();
      revealedAt = Date.now();
      listenersAttached = true;
      window.addEventListener("keydown", onKeyDown, true);
      scene.input.on("pointerdown", onPointerDown);

      scene.tweens.add({
        targets: seal,
        alpha: 0.96,
        scale: targetScale,
        duration: 180,
        ease: "Back.easeOut",
        onComplete: () => {
          playWordCompleteBurst(
            scene,
            container.x + sealX,
            container.y + sealY,
            { color: UI_HEX.brass, count: 10, radius: 38, duration: 420 },
          );
        },
      });
      autoTimer = scene.time.delayedCall(holdMs, dismiss);
    },
  });

  return container;
}

function drawSeal(g: Phaser.GameObjects.Graphics): void {
  g.clear();
  g.lineStyle(5, UI_HEX.ember, 0.72);
  g.strokeCircle(0, 0, 34);
  g.lineStyle(2, UI_HEX.ember, 0.58);
  g.strokeCircle(0, 0, 24);
  g.lineStyle(4, UI_HEX.ember, 0.68);
  g.lineBetween(-18, -2, -4, 14);
  g.lineBetween(-4, 14, 22, -17);
}
