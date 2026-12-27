// Storybook parchment-and-brass progress veil shown while a scene's preload()
// downloads images. Auto-destroys cleanly once the Loader finishes.

import Phaser from "phaser";
import { SERIF } from "../palette";
import { UI_CSS, UI_HEX } from "./uiTheme";

export function attachLoadingOverlay(
  scene: Phaser.Scene,
  label = "Turning the page…",
): void {
  const { width, height } = scene.scale;
  const root = scene.add.container(width / 2, height / 2).setDepth(3000).setScrollFactor(0);
  const bg = scene.add.rectangle(0, 0, width * 2, height * 2, 0x0b0a0f, 0.94);
  const title = scene.add
    .text(0, -34, label, {
      fontFamily: SERIF,
      fontSize: "28px",
      fontStyle: "italic",
      color: UI_CSS.parchment,
    })
    .setOrigin(0.5);
  const barW = 360;
  const barH = 12;
  const track = scene.add.graphics();
  track.fillStyle(0x211b15, 0.95);
  track.fillRoundedRect(-barW / 2, 8, barW, barH, 6);
  track.lineStyle(1.5, UI_HEX.brass, 0.85);
  track.strokeRoundedRect(-barW / 2, 8, barW, barH, 6);

  const fill = scene.add.graphics();
  root.add([bg, title, track, fill]);

  const onProgress = (value: number): void => {
    const pct = Phaser.Math.Clamp(value, 0, 1);
    fill.clear();
    fill.fillStyle(UI_HEX.brass, 0.92);
    fill.fillRoundedRect(-barW / 2 + 2, 10, Math.max(4, (barW - 4) * pct), barH - 4, 4);
  };
  const cleanup = (): void => {
    scene.load.off(Phaser.Loader.Events.PROGRESS, onProgress);
    scene.load.off(Phaser.Loader.Events.COMPLETE, cleanup);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, cleanup);
    if (root.active) {
      scene.tweens.add({
        targets: root,
        alpha: 0,
        duration: 180,
        onComplete: () => root.destroy(),
      });
    }
  };
  scene.load.on(Phaser.Loader.Events.PROGRESS, onProgress);
  scene.load.once(Phaser.Loader.Events.COMPLETE, cleanup);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, cleanup);
}
