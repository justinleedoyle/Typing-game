import type Phaser from "phaser";
import { hinge } from "./forgeMechanisms";
import { PRESENTATION_CHANGED, reducedMotion, reducedFlashes } from "./presentation";
import { part, wash } from "./paintingLight";

type Sprite = Phaser.GameObjects.Image;
type Body = Phaser.GameObjects.Container;
type Ink = Phaser.GameObjects.Graphics;

export const throneCat = { x: 1400, y: 753 };

/** The ear, tail and near forepaw are pieces of the one painted cat.
 * Her shadow keeps the same floor contact when she tips her ear. */
export class WoodCat {
  private ear: Sprite;
  private tail: Sprite;
  private paw: Sprite;
  private eyes: Ink;
  private spill: Ink;
  private gait?: Phaser.Tweens.Tween;
  private invitation = false;
  private f = 0;
  private t = 0;
  private elapsed = 0;
  private done = false;

  constructor(
    private scene: Phaser.Scene,
    private body: Body,
    private wren: Body,
  ) {
    const image = body.getAt(1) as Sprite;
    body.setData("planted", true);
    this.spill = scene.add.graphics().setName("wisp-cat-footlight");
    body.addAt(this.spill, 0);
    const h = image.displayHeight;
    // Re-centre the planted paws and leave her long tail behind her.
    const paper = scene.add.container((-222 * h) / 573, -h).setScale(h / 573);
    body.add(paper);
    paper.add(image);
    image.setPosition(0, 0).setScale(1).setOrigin(0);
    this.ear = hinge(
      scene,
      paper,
      image,
      "wisp-ear",
      640,
      573,
      [
        [127, 0],
        [245, 0],
        [235, 125],
        [209, 121],
        [183, 105],
        [155, 99],
        [134, 93],
      ],
      181,
      100,
    );
    this.tail = hinge(
      scene,
      paper,
      image,
      "wisp-tail",
      640,
      573,
      [
        [386, 0],
        [640, 0],
        [640, 524],
        [480, 531],
        [459, 481],
        [467, 434],
        [438, 387],
        [379, 284],
      ],
      478,
      446,
    );
    this.paw = hinge(
      scene,
      paper,
      image,
      "wisp-paw",
      640,
      573,
      [
        [86, 405],
        [141, 408],
        [168, 433],
        [156, 479],
        [171, 511],
        [152, 573],
        [87, 573],
        [90, 492],
      ],
      137,
      426,
    );
    // She looks toward Wren over the same collar, without reversing
    // her stride or swinging her tail into Wren's legs.
    const face = hinge(
      scene,
      paper,
      image,
      "wisp-face",
      640,
      573,
      [
        [0, 0],
        [310, 0],
        [310, 237],
        [194, 247],
        [164, 251],
        [124, 251],
        [92, 247],
        [77, 249],
        [0, 304],
      ],
      121,
      246,
    );
    face.scaleX = -1;
    this.ear.scaleX = -1;
    this.ear.x = 242 - 181;
    this.eyes = scene.add.graphics().setName("wisp-cat-reply");
    paper.add(this.eyes);
    this.paint();
    this.pose(0, 0);
    const refresh = () => {
      this.paint();
      this.pose(0, 0);
    };
    scene.events.on("postupdate", this.pose, this);
    scene.events.on(PRESENTATION_CHANGED, refresh);
    body.once("destroy", () => {
      this.gait?.stop();
      scene.events.off("postupdate", this.pose, this);
      scene.events.off(PRESENTATION_CHANGED, refresh);
    });
  }

  private paint() {
    const f = this.f;
    const a = reducedFlashes(this.scene) ? 0.52 : 1;
    const g = this.eyes.clear().setAlpha(a);
    const glow = this.invitation ? 0xffedb8 : 0x99f7ff;
    wash(g, 120, 192, 90, 65, 0x9fffff, 0.52 + 0.47 * f);
    wash(g, 36, 177, 45, 57, 0xb2ffff, 0.5 + 0.47 * f);
    wash(g, 111, 306, 167, 150, glow, f);
    wash(g, 112, 347, 42, 76, glow, f);
    const spill = this.spill.clear().setAlpha(a);
    wash(spill, 0, -2, 141 + 92 * f, 26 + 12 * f, glow, 0.21 + 0.52 * f);
    wash(spill, -12, -44, 170, 154, 0xccf7f8, 0.14 + 0.29 * f);
  }

  private pose(_now: number, dt: number) {
    if (!this.body.scene || !this.ear.scene) return;
    const still = reducedMotion(this.scene);
    if (!still) this.elapsed += Math.min(dt, 65) * 0.001;
    const t = this.elapsed;
    const flick = Math.sin(part(((t % 4.1) - 0.68) * 2.2) * Math.PI) ** 2;
    this.ear.setAngle(still ? 0 : 16 * flick + this.f * (this.invitation ? 6 : -10));
    this.tail.setAngle(still ? 0 : 3.2 * Math.sin(t * 1.84) + this.f * (this.invitation ? -6 : 8));
    const stride = still || this.done || !this.invitation ? 0 : Math.sin(this.t * Math.PI * 12);
    this.paw.setAngle(stride * 10);
    this.paw.y = 426 - 13 * Math.max(0, stride);
  }

  approach(call: boolean, f: number) {
    if (this.done || !this.body.scene) return;
    this.invitation = call;
    this.f = f;
    this.paint();
    this.gait?.stop();
    this.scene.tweens.killTweensOf(this.body);
    this.body.setAlpha(1).setScale(1);
    const position = () => {
      // The last step onto the path belongs to the commitment.
      const down = part((this.t - 0.17) / 0.58);
      this.body.setPosition(
        throneCat.x + (this.wren.x + 169 - throneCat.x) * this.t,
        throneCat.y + (this.wren.y - 8 - throneCat.y) * down - 11 * Math.sin(down * Math.PI),
      );
    };
    const target = call && !reducedMotion(this.scene) ? f : 0;
    if (target === this.t || reducedMotion(this.scene)) {
      this.t = target;
      position();
      return;
    }
    this.gait = this.scene.tweens.add({
      targets: this,
      t: target,
      duration: 170,
      ease: "Sine.easeOut",
      onUpdate: position,
      onComplete: position,
    });
  }

  settle(call: boolean) {
    this.done = true;
    this.gait?.stop();
    this.f = 1;
    this.invitation = call;
    this.paint();
    if (!call) {
      this.scene.tweens.killTweensOf(this.body);
      this.body.setPosition(throneCat.x, throneCat.y).setAlpha(1).setScale(1);
    }
  }
}
