import Phaser from "phaser";
import { playWaxStamp } from "../../audio/sfx";
import { SERIF } from "../palette";
import { playWordCompleteBurst } from "../vfx";
import { cornerTicks, makeParchmentPlate, UI_CSS, UI_HEX, UI_TEXTURES } from "./uiTheme";

interface AlmanacStampOptions {
  fontSize?: number;
  holdMs?: number;
  onReveal?: () => void;
}

export function showAlmanacStampCard(
  scene: Phaser.Scene,
  realmName: string,
  onDone: () => void,
  opts: AlmanacStampOptions = {},
): Phaser.GameObjects.Container {
  const fontSize = opts.fontSize ?? 54;
  const holdMs = opts.holdMs ?? 1500;
  const container = scene.add
    .container(scene.scale.width / 2, scene.scale.height / 2)
    .setAlpha(0)
    .setScale(0.6)
    .setDepth(2300)
    .setScrollFactor(0);

  const eyebrow = scene.add
    .text(0, -34, "almanac stamp", {
      fontFamily: SERIF,
      fontSize: "18px",
      fontStyle: "italic",
      color: UI_CSS.inkSoft,
      align: "center",
    })
    .setOrigin(0.5);

  const title = scene.add
    .text(0, 14, realmName, {
      fontFamily: SERIF,
      fontSize: `${fontSize}px`,
      color: UI_CSS.ink,
      align: "center",
      wordWrap: { width: 900 },
    })
    .setOrigin(0.5);

  const width = Math.min(1040, Math.max(520, title.width + 180));
  const height = Math.max(156, title.height + 104);

  const shadow = scene.add.graphics();
  shadow.fillStyle(0x050408, 0.36);
  shadow.fillRoundedRect(-width / 2 + 6, -height / 2 + 12, width, height, 14);

  const bg = makeParchmentPlate(scene, width, height, { alpha: 0.98 });
  const usesPainted = bg instanceof Phaser.GameObjects.NineSlice;

  const rule = scene.add.graphics();
  rule.lineStyle(1, UI_HEX.brass, 0.55);
  rule.lineBetween(-width / 2 + 72, -8, width / 2 - 72, -8);

  const sealX = width / 2 - 84;
  const sealY = height / 2 - 44;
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
  children.push(rule, eyebrow, title, seal);
  container.add(children);

  const targetScale =
    seal instanceof Phaser.GameObjects.Image ? 86 / Math.max(1, seal.width) : 1;

  scene.tweens.add({
    targets: container,
    alpha: 1,
    scale: 1,
    duration: 350,
    ease: "Back.easeOut",
    onComplete: () => {
      playWaxStamp();
      opts.onReveal?.();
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
      scene.time.delayedCall(holdMs, () => {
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
      });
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
