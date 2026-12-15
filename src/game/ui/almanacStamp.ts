import Phaser from "phaser";
import { reducedMotion } from "../presentation";
import { REALM_GLYPHS, drawRealmGlyph } from "./realmGlyph";
import { SERIF } from "../palette";
import { cornerTicks, UI_CSS, UI_HEX } from "./uiTheme";

interface AlmanacStampOptions {
  realm: keyof typeof REALM_GLYPHS;
  fontSize?: number;
  holdMs?: number;
  onReveal?: () => void;
}

export function showAlmanacStampCard(
  scene: Phaser.Scene,
  realmName: string,
  onDone: () => void,
  opts: AlmanacStampOptions,
): Phaser.GameObjects.Container {
  const still = reducedMotion(scene);
  const fontSize = opts.fontSize ?? 54;
  const holdMs = opts.holdMs ?? 1500;
  const container = scene.add
    .container(scene.scale.width / 2, scene.scale.height / 2)
    .setAlpha(0)
    .setScale(still ? 1 : 0.86)
    .setDepth(1200);

  const eyebrow = scene.add
    .text(-50, -36, "In the Almanac", {
      fontFamily: SERIF,
      fontSize: "18px",
      fontStyle: "italic",
      color: UI_CSS.inkSoft,
      align: "center",
    })
    .setOrigin(0.5);

  const title = scene.add
    .text(-50, 14, realmName, {
      fontFamily: SERIF,
      fontSize: `${fontSize}px`,
      color: UI_CSS.ink,
      align: "center",
      wordWrap: { width: 824 },
    })
    .setOrigin(0.5);

  const width = Math.min(1040, Math.max(500, title.width + 208));
  const height = Math.max(148, title.height + 82);
  const bg = scene.add.graphics();
  bg.fillStyle(UI_HEX.parchment, 0.97);
  bg.fillRoundedRect(-width / 2, -height / 2, width, height, 10);
  bg.lineStyle(3, UI_HEX.frame, 0.9);
  bg.strokeRoundedRect(-width / 2, -height / 2, width, height, 10);

  const rule = scene.add.graphics();
  rule.lineStyle(1, UI_HEX.brass, 0.55);
  rule.lineBetween(-width / 2 + 48, -8, width / 2 - 148, -8);

  const corners = cornerTicks(scene, width, height, { inset: 9, size: 13, width: 2 });
  // Keep a full column for the wax seal so it can never cover the name.
  const seal = scene.add.container(width / 2 - 75, 0).setAlpha(0).setScale(still ? 1 : 1.2);
  const wax = scene.add.graphics();
  wax.fillStyle(0x702e20, 0.94);
  wax.fillCircle(0, 2, 42);
  wax.fillStyle(UI_HEX.ember, 0.85);
  wax.fillCircle(0, 0, 41);
  wax.lineStyle(2, UI_HEX.parchment, 0.63);
  wax.strokeCircle(0, 0, 34);
  wax.lineStyle(1, UI_HEX.parchment, 0.4);
  wax.strokeCircle(0, 0, 38);
  const imprint = scene.add.graphics().setScale(2.05);
  drawRealmGlyph(imprint, REALM_GLYPHS[opts.realm], 0, 0, UI_HEX.parchment, 0.95);
  seal.add([wax, imprint]);
  container.add([bg, corners, rule, eyebrow, title, seal]);

  scene.tweens.add({
    targets: container,
    alpha: 1,
    scale: 1,
    duration: 350,
    ease: "Back.easeOut",
    onComplete: () => {
      opts.onReveal?.();
      scene.tweens.add({
        targets: seal,
        alpha: 1,
        scale: 1,
        duration: 180,
        ease: "Back.easeOut",
      });
      scene.time.delayedCall(holdMs, () => {
        scene.tweens.add({
          targets: container,
          alpha: 0,
          scale: still ? 1 : 1.04,
          duration: 300,
          ease: "Sine.easeIn",
          onComplete: () => {
            container.destroy();
            onDone();
          },
        });
      });
    },
  });

  return container;
}
