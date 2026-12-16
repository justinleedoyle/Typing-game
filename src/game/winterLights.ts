import type Phaser from "phaser";
import { catchActorLight } from "./actorLighting";
import { addLocalGroundShadow, addSoftLocalLight } from "./livingScene";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";

type Ink = Phaser.GameObjects.Graphics;
type Sprite = Phaser.GameObjects.Image;

/** Light travels from the blade to the clasp as the knight remembers.
 * The final break in the visor belongs to "His eyes open", not Holdfast. */
export class HeldurResponse {
  private readonly layer: Phaser.GameObjects.Container;
  private readonly marks: Ink;
  private readonly blade: Ink;
  private readonly clasp: Ink;
  private readonly visor: Ink;

  constructor(private readonly scene: Phaser.Scene, knight: Sprite) {
    this.layer = scene.add.container(0, 0).setDepth(knight.depth + 0.01);
    this.marks = scene.add.graphics();
    this.blade = addSoftLocalLight(scene, 68, 184, 0x89cbff, 0.35).setPosition(8, -72);
    this.clasp = addSoftLocalLight(scene, 98, 98, 0xffc064, 0.33).setPosition(8, -205);
    this.visor = addSoftLocalLight(scene, 105, 50, 0xffb751, 0.38).setPosition(-3, -255);
    this.layer.add([this.blade, this.clasp, this.visor, this.marks]);
    // Match the original 320px-tall, feet-anchored portrait even during a
    // speaking gesture, the arrival and the fade into the snow.
    const follow = () => {
      this.layer.setPosition(knight.x, knight.y).setScale(knight.displayHeight / 320)
        .setRotation(knight.rotation).setAlpha(knight.alpha);
    };
    follow();
    scene.events.on("postupdate", follow);
    knight.once("destroy", () => {
      scene.events.off("postupdate", follow);
      this.layer.destroy();
    });
    this.show(0);
  }

  show(questions: number, awake = false): void {
    if (!this.layer.active) return;
    const strength = reducedFlashes(this.scene) ? 0.55 : 1;
    const first = Math.min(1, questions);
    const second = Math.max(0, Math.min(1, questions - 1));
    const third = Math.max(0, questions - 2);
    const g = this.marks.clear();
    this.blade.setAlpha(first * strength);
    this.clasp.setAlpha((0.38 * second + 0.62 * third) * strength);
    this.visor.setAlpha(awake ? strength : 0);
    // Cover the warm slit in the painting until the story opens his eyes.
    g.lineStyle(5, 0x161b24, 0.92).lineBetween(-23, -257, 20, -254);
    if (first) {
      const y = -10 - first * 126;
      g.lineStyle(4, 0x88c9ec, 0.5).lineBetween(8, -10, 8, y);
      g.lineStyle(1.4, 0xe1fbff, 0.86).lineBetween(8, -10, 8, y);
      g.fillStyle(0xdbfbff, 0.8).fillEllipse(8, y, 6, 9);
    }
    if (second) {
      const w = second * 26;
      g.lineStyle(2.2, 0xffdf8c, 0.82).lineBetween(8 - w, -148, 8 + w, -148);
      g.lineStyle(1.4, 0xffe7bb, 0.75).lineBetween(8, -205, 8, -205 + second * 7);
    }
    if (third) {
      g.fillStyle(0xffc46b, 0.92).fillCircle(8, -205, 1 + 5.3 * third);
      g.fillStyle(0xfff1c6, 0.94).fillCircle(7, -206, 3.2 * third);
      g.lineStyle(1.7, 0xffdfac, 0.7).lineBetween(-28, -263, -28 + 49 * third, -260);
    }
    if (awake) {
      g.lineStyle(3.4, 0xee9649).lineBetween(-20, -257, 16, -254);
      g.lineStyle(1.5, 0xfffacc).lineBetween(-18, -257, 14, -254);
    }
  }
}

/** A small brass candle dish in the snow, under Wren's outstretched hand.
 * The lit wicks always correspond to the actual number of surviving candles.
 * Heat can grow or recede without granting a candle or touching the timer. */
export class WinterCandles {
  readonly dish: Phaser.GameObjects.Container;
  private readonly flames: Ink;
  private readonly pool: Ink;
  private readonly glow: Ink;
  private readonly flicker: Phaser.Tweens.Tween;
  private releaseLight?: (amount?: number) => void;
  private heat = 0;
  private readonly wicks = [[-28, -45], [1, -63], [27, -37]];

  constructor(private readonly scene: Phaser.Scene, private readonly wren: Sprite, x: number, y: number) {
    this.dish = scene.add.container(x, y).setDepth(5);
    this.pool = addSoftLocalLight(scene, 324, 52, 0xffb24e, 0.4).setPosition(-16, 2);
    this.glow = addSoftLocalLight(scene, 211, 177, 0xff982f, 0.48).setPosition(0, -53);
    const brass = scene.add.graphics();
    brass.fillStyle(0x392b24).fillEllipse(0, -4, 104, 20);
    brass.fillStyle(0xa56b3e).fillEllipse(0, -8, 105, 19);
    brass.fillStyle(0x483021).fillEllipse(0, -9, 96, 16);
    for (const [wx, wy] of this.wicks) {
      brass.fillStyle(0xb68c61).fillRoundedRect(wx - 10, wy + 4, 20, -wy - 10, 4);
      brass.fillStyle(0xf1ca8b).fillRoundedRect(wx - 7, wy + 4, 13, -wy - 13, 3);
      brass.fillStyle(0xffe5af).fillRoundedRect(wx + 2, wy + 4, 4, 15, 2).fillEllipse(wx, wy + 4, 20, 6);
      brass.lineStyle(2, 0x392419).lineBetween(wx, wy + 5, wx - 1, wy - 2);
    }
    brass.lineStyle(2, 0xf4b761).lineBetween(-36, -2, 30, -2);
    this.flames = scene.add.graphics();
    this.dish.add([addLocalGroundShadow(scene, 141, 23, { y: 0, alpha: 0.55 }),
      this.pool, brass, this.glow, this.flames]);
    this.flicker = scene.tweens.add({ targets: this.flames, scaleX: 0.97, scaleY: 1.035,
      duration: 370, repeat: -1, yoyo: true, ease: "Sine.easeInOut" });
    const sway = () => {
      if (reducedMotion(scene) || reducedFlashes(scene)) this.flicker.pause();
      else this.flicker.resume();
    };
    sway();
    scene.events.on(PRESENTATION_CHANGED, sway);
    this.dish.once("destroy", () => {
      scene.events.off(PRESENTATION_CHANGED, sway);
      this.flicker.stop();
      if (this.wren.scene) this.releaseLight?.();
    });
  }

  show(lit: number, heat = this.heat): void {
    if (!this.dish.active) return;
    this.heat = heat;
    const intensity = lit / this.wicks.length * (0.1 + 0.9 * heat);
    const light = intensity * (reducedFlashes(this.scene) ? 0.6 : 1);
    this.pool.setAlpha(light);
    this.glow.setAlpha(light);
    this.releaseLight?.();
    this.releaseLight = light ? catchActorLight(this.wren, 0xffbd74, "right", light * 0.8) : undefined;
    this.flames.clear();
    for (const [x, y] of this.wicks.slice(0, lit)) {
      const h = 8 + heat * (y === -63 ? 34 : 26);
      const w = 2.4 + 5.4 * heat;
      const bend = (1 - heat) * 7 + x * 0.08;
      this.flames.fillStyle(0xff8b28, 0.95)
        .fillTriangle(x - w, y - h * 0.27, x + bend, y - h, x + w, y - h * 0.27)
        .fillEllipse(x, y - h * 0.27, 2 * w, h * 0.55);
      this.flames.fillStyle(0xffe59d).fillEllipse(x + bend * 0.3, y - h * 0.3, w * 1.4, h * 0.52);
      this.flames.fillStyle(0xffffdb).fillEllipse(x, y - h * 0.2, w * 0.85, h * 0.32);
    }
  }

  dismiss(): void {
    if (!this.dish.active) return;
    if (reducedMotion(this.scene)) { this.dish.destroy(); return; }
    this.scene.tweens.add({ targets: this.dish, alpha: 0, duration: 340, ease: "Sine.easeIn",
      onUpdate: () => this.releaseLight?.(this.dish.alpha), onComplete: () => this.dish.destroy() });
  }
}
