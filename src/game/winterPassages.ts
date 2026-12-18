import type Phaser from "phaser";
import { reducedFlashes, reducedMotion } from "./presentation";

type Body = Phaser.GameObjects.Container | Phaser.GameObjects.Image;
type Response = (step: number, fraction: number) => void;

// Trace the snowy rims of the bottom stones, then the left and right ones,
// then the ledge under the capstone. Half-resolution painting coordinates.
const LEDGES = [
  "0,512 0,306 112,305 134,290 200,288 216,299 233,295 256,308 271,284 285,276 318,273 355,270 396,255 434,263 462,267 479,263 511,276 540,312 568,313 578,323 612,315 634,308 666,316 768,332 768,512",
  "0,512 0,282 176,260 200,274 212,224 246,202 276,190 307,198 336,204 393,231 399,257 440,269 478,256 508,244 538,246 556,233 568,241 589,256 634,264 658,310 768,318 768,512",
  "0,512 0,181 279,190 307,197 339,195 352,177 389,168 424,155 443,151 539,148 768,152 768,512",
];

/** Only three small, reusable images. Keep the full original for the last
 * stone, return visits and the two wedges under the bridge. */
function stoneLayers(scene: Phaser.Scene, image: Phaser.GameObjects.Image): string[] {
  const source = image.texture.getSourceImage() as HTMLImageElement;
  return LEDGES.map((edge, i) => {
    const key = image.texture.key + "-ledge-" + i;
    if (!scene.textures.exists(key)) {
      const layer = scene.textures.createCanvas(key, 384, 256);
      if (!layer) return image.texture.key;
      const ctx = layer.context;
      ctx.save();
      ctx.scale(0.5, 0.5);
      ctx.clip(new Path2D("M" + edge + "Z"));
      ctx.drawImage(source, 0, 0, 768, 512);
      ctx.restore();
      layer.refresh();
    }
    return key;
  });
}

/** One physical response per subject. The passage still owns all story,
 * movement and inventory changes. Redraw from the prefix for edits/resume. */
export class WinterPassages {
  private readonly effects = new WeakMap<Body, Response>();

  constructor(private readonly scene: Phaser.Scene) {}

  get(body?: Body | null): Response | undefined {
    return body ? this.effects.get(body) : undefined;
  }

  huntress(sprite: Phaser.GameObjects.Image): void {
    // Borrow a drift from under the same fallen pine. Trace the snowline
    // where it meets the bark so no wood travels with the powder.
    const key = "winter-pine-drift";
    if (!this.scene.textures.exists(key)) {
      const drift = this.scene.textures.createCanvas(key, 300, 112);
      if (!drift) return;
      const source = this.scene.textures.get("winter-fallen-pine").getSourceImage() as HTMLImageElement;
      const ctx = drift.context;
      ctx.save();
      ctx.clip(new Path2D("M0,96 27,90 47,82 72,63 88,56 101,57 117,65 125,58 122,49 136,40 146,38"
        + " 153,32 161,26 165,15 176,10 179,0 186,9 205,12 209,16 221,11 223,29 238,43"
        + " 248,42 246,52 257,66 264,75 273,81 291,84 299,89 248,99 219,109 118,111 78,101Z"));
      ctx.drawImage(source, 280, 629, 300, 112, 0, 0, 300, 112);
      ctx.restore();
      drift.refresh();
    }
    const layer = this.scene.add.container(0, 0).setDepth(sprite.depth + 0.02);
    const near = this.scene.add.image(-74, 2, key).setOrigin(0.5, 1).setAngle(3);
    const far = this.scene.add.image(19, -28, key).setOrigin(0.5, 1).setFlipX(true).setAngle(-13);
    const shine = this.scene.add.graphics();
    const bank = this.scene.add.image(-31, 3, key).setOrigin(0.5, 1).setFlipX(true).setScale(0.32, 0.15);
    layer.add([bank, near, far, shine]);
    const follow = () => layer.setPosition(sprite.x, sprite.y).setRotation(sprite.rotation)
      .setScale(sprite.displayHeight / 220).setAlpha(sprite.alpha);
    follow();
    this.scene.events.on("postupdate", follow);
    sprite.once("destroy", () => {
      this.scene.events.off("postupdate", follow);
      layer.destroy();
    });
    const draw: Response = (step, fraction) => {
      if (!layer.active) return;
      shine.clear();
      // Uncover the near hand first. Leave the glove in the original
      // painting untouched so the horn can leave from that exact spot.
      near.setScale(0.32 * Math.max(0, 1 - (step + fraction) / 0.6));
      far.setScale(0.28 * Math.min(1, Math.max(0, (1 - step - fraction) / 0.6)));
      if (step === 1 && fraction < 1) {
        const x = -6 + 28 * fraction, y = -74 + 32 * fraction;
        const glint = fraction * (reducedFlashes(this.scene) ? 0.48 : 1);
        for (let r = 18; r > 0; r -= 2) {
          shine.fillStyle(0xffba55, 0.072 * glint).fillCircle(x, y, r);
        }
        shine.fillStyle(0xffe4a6, glint).fillEllipse(x, y, 6, 4);
      }
    };
    this.effects.set(sprite, draw);
    draw(0, 0);
  }

  fireflies(body: Phaser.GameObjects.Container, motes: Phaser.GameObjects.Graphics): void {
    this.effects.set(body, (_, f) => {
      if (!motes.active) return;
      const travel = reducedMotion(this.scene) ? 0 : f;
      motes.setPosition(-80 * travel, 46 * travel).setAlpha(1 - f * 0.46);
    });
  }

  lantern(body: Phaser.GameObjects.Container, lamp: Phaser.GameObjects.Image, spill: Phaser.GameObjects.Container): void {
    this.effects.set(body, (_, f) => {
      if (lamp.parentContainer !== body) return;
      const reach = reducedMotion(this.scene) ? 0 : f;
      lamp.setPosition(-80 - 12 * reach, -4 - 6 * reach);
      spill.setPosition(lamp.x, lamp.y).setAlpha(0.65 + 0.35 * f).setScale(1 + f * 0.25);
    });
  }

  cairn(body: Phaser.GameObjects.Container, image: Phaser.GameObjects.Image): void {
    const full = image.texture.key;
    const layers = stoneLayers(this.scene, image);
    const width = image.displayWidth;
    const snow = this.scene.add.graphics();
    body.add(snow);
    const draw: Response = (step, f) => {
      if (!image.active) return;
      const texture = step > 0 || f === 1 ? full : layers[Math.floor(f * 3)];
      if (image.texture.key !== texture) {
        image.setTexture(texture);
        image.setScale(width / image.width);
      }
      snow.clear();
      // Powder settles on the ledges as the last words are spoken.
      const points = step > 0 ? [[-45, -39], [15, -60], [0, -74]] : [[-45, -19], [8, -29], [52, -16]];
      const amount = step > 0 ? f : Math.sin(f * 3 * Math.PI);
      for (const [x, y] of points) {
        snow.fillStyle(0xd9eaff, 0.42 * Math.abs(amount)).fillEllipse(x, y, 27, 4);
      }
    };
    this.effects.set(body, draw);
    draw(0, 0);
  }

  pelt(body: Phaser.GameObjects.Container, image: Phaser.GameObjects.Image): void {
    const snow = this.scene.add.graphics();
    body.add(snow);
    const draw: Response = (step, f) => {
      if (image.parentContainer !== body) return;
      const reach = reducedMotion(this.scene) ? 0 : (step + f) / 2;
      image.setPosition(-17 * reach, 18 - 11 * reach);
      snow.clear();
      for (let i = 0; i < 14; i++) {
        const x = -56 + 8 * i;
        const remaining = Math.max(0, Math.min(1, 1 - (step + f) * 2 + i / 14));
        if (!remaining) continue;
        const y = -36 + Math.abs(x) * 0.4 + 4 * Math.sin(i * 3.6);
        snow.fillStyle(0xe1eeff, 0.82 * remaining)
          .fillEllipse(image.x + x, y + 36 * (1 - remaining), 7, 4);
      }
    };
    this.effects.set(body, draw);
    draw(0, 0);
  }
}
