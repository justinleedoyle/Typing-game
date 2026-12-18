import type Phaser from "phaser";
import { part, trace, wash } from "./paintingLight";
import { reducedMotion, reducedFlashes } from "./presentation";
import { setWrenPose } from "./wren";

type Body = Phaser.GameObjects.Container;
type Sprite = Phaser.GameObjects.Image;
type Ink = Phaser.GameObjects.Graphics;
const gold = 0xffbe58,
  pale = 0xfff1bb,
  ice = 0xbdedff;

// The bowl and hollow have irregular transparent margins. All offsets
// here are from the bottom centre of the fitted, painted stone.
export class WoodKeepsakes {
  private layers = new WeakMap<Body, Ink>();
  private step?: Phaser.Tweens.Tween;
  private kneeling = false;
  private startDepth = 0;
  private start?: { x: number; y: number };

  constructor(
    private scene: Phaser.Scene,
    private wren: Body,
    private sprite: Sprite,
  ) {}

  private layer(body: Body) {
    let g = this.layers.get(body);
    if (!g?.scene) {
      g = this.scene.add.graphics().setName("wood-stone-light");
      body.add(g);
      this.layers.set(body, g);
    }
    return g.clear().setAlpha(reducedFlashes(this.scene) ? 0.56 : 1);
  }

  bowl(body: Body | null, f: number, fire = false) {
    if (!body?.scene || body.getData("grove-ignited")) return;
    const g = this.layer(body);
    if (f <= 0) return;
    const color = fire ? 0xff9549 : gold;
    wash(g, 0, -78, 174, 92, color, f * 0.78);
    wash(g, 0, -78, 94, 26, pale, f);
    wash(g, 0, -4, 219, 40, color, f * 0.48);
    // A pair of low threads of light actually follow the lip of the bowl.
    for (const side of [-1, 1]) {
      trace(
        g,
        [
          [0, -70],
          [23 * side, -70],
          [46 * side, -74],
          [58 * side, -81],
          [62 * side, -87],
        ],
        f,
        pale,
        1.7,
        0.93,
      );
      trace(
        g,
        [
          [0, -70],
          [32 * side, -55],
          [46 * side, -37],
          [67 * side, -29],
          [79 * side, -16],
          [97 * side, -8],
        ],
        part(2 * f - 1),
        color,
        1.4,
        0.84,
      );
    }
    for (let i = 0; i < 5; i++) {
      const a = part(f * 5 - i);
      if (!a) continue;
      const x = [-29, 25, -14, 13, 0][i],
        y = -79 - a * (fire ? 39 : 13) * (i === 4 ? 1.4 : 1);
      wash(g, x, y, fire ? 47 : 22, fire ? 97 : 37, color, 0.68 * a);
      g.fillStyle(pale, 0.8 * a).fillEllipse(x, y, fire ? 4 : 2, fire ? 14 : 4);
    }
  }

  hollow(body: Body | null, f: number) {
    if (!body?.scene) return;
    const g = this.layer(body);
    if (f <= 0) return;
    wash(g, 14, -81, 102, 38, ice, 0.64 * f);
    wash(g, 14, -52, 176, 74, ice, 0.36 * f);
    trace(
      g,
      [
        [-30, -115],
        [-6, -115],
        [24, -115],
        [49, -111],
        [55, -90],
        [55, -74],
        [29, -72],
        [-13, -71],
      ],
      f,
      ice,
      1.4,
      0.49,
    );
  }

  // Wren walks to the correct side of the hollow, kneels for the last
  // two letters, and can step back without ever moving the stone.
  reach(body: Body | null, flute: Sprite | null, reach: number, lift: number, instant = false) {
    if (!body?.scene || !flute?.scene) return;
    if (!this.start) {
      this.start = { x: this.wren.x, y: this.wren.y };
      this.startDepth = this.wren.depth;
    }
    this.step?.stop();
    this.scene.tweens.killTweensOf(this.wren);
    const r = part(reach / 0.88);
    const x = this.start.x + (body.x - 104 - this.start.x) * r;
    const y = this.start.y + (body.y - 34 - this.start.y) * r;
    this.wren.setDepth(r > 0.3 ? body.depth + 1 : this.startDepth);
    const pose = () => {
      if (!this.sprite.scene) return;
      const kneel = reach >= 0.82;
      if (kneel !== this.kneeling || !r) setWrenPose(this.sprite, kneel ? "duck" : "listen");
      this.kneeling = kneel;
    };
    if (instant || reducedMotion(this.scene) || Math.abs(this.wren.x - x) < 0.1) {
      this.wren.setPosition(x, y);
      pose();
    } else {
      if (this.kneeling) pose();
      this.step = this.scene.tweens.add({
        targets: this.wren,
        x,
        y,
        duration: 156,
        ease: "Sine.easeOut",
        onComplete: pose,
      });
    }
    this.hollow(body, 0.4 + 0.58 * reach - 0.8 * lift);
    // The flare of the flute is under the hand. The mouthpiece comes
    // out of the recess first, rotating about the grip.
    flute
      .setPosition(-15 - 13 * lift, -77 - 5 * lift)
      .setScale((46 + 18 * lift) / flute.height)
      .setAngle(53 - 49 * lift);
  }

  stand(instant: boolean) {
    this.step?.stop();
    if (!this.start) return;
    // Back away from the lip as the flute comes out. Dropping below
    // the foreground stone too soon would hide the prop in Wren's hand.
    const depth = this.startDepth;
    const back = { x: this.start.x + 54, y: this.start.y };
    const land = () => this.wren.setDepth(depth);
    setWrenPose(this.sprite, "front");
    if (instant || reducedMotion(this.scene)) {
      this.wren.setPosition(back.x, back.y);
      land();
    } else {
      this.step = this.scene.tweens.add({
        targets: this.wren,
        ...back,
        duration: 490,
        ease: "Sine.easeInOut",
        onComplete: land,
      });
    }
    this.kneeling = false;
    this.start = undefined;
    return back;
  }
}
