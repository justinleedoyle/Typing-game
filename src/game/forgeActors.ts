import type Phaser from "phaser";
import { hinge, onIron, pump } from "./forgeMechanisms";
import { onPainting, part, trace, wash } from "./paintingLight";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";
import { applySceneActorLighting } from "./actorLighting";

type Body = Phaser.GameObjects.Container;
type Sprite = Phaser.GameObjects.Image;
const gold = 0xffcd76;
const ember = 0xff963b;

/** Small, local gestures in the existing paintings. Keep the tools with
 * their owners until the line accepting them is actually finished. */
export function lightMaker(scene: Phaser.Scene, actor: Sprite, role: "gregor" | "forn" | "apprentice") {
  const g = onPainting(scene, actor, role + "-hands");
  return (amount: number) => {
    if (!g.active) return;
    g.clear();
    if (!amount) return;
    if (role === "gregor") {
      wash(g, 223, 604, 524, 394, gold, 0.46 * amount);
      trace(
        g,
        [
          [457, 465],
          [556, 466],
          [661, 461],
        ],
        amount,
        gold,
        8,
        0.6,
      );
      wash(g, 551, 448, 409, 376, ember, 0.55 * amount);
      return;
    }
    if (role === "forn") {
      const gift = part(amount - 2);
      if (actor.texture.key !== "forn") return;
      const heat = part(amount) * 0.4 + 0.6 * gift;
      // Brass clasps and the matching maker's mark on apron and hammer.
      for (const x of [220, 370]) wash(g, x, 193, 109, 110, gold, 0.57 * heat);
      trace(
        g,
        [
          [297, 277],
          [297, 241],
        ],
        part(amount / 2),
        gold,
        4,
      );
      trace(
        g,
        [
          [109, 383],
          [95, 309],
          [80, 224],
          [75, 171],
        ],
        gift,
        gold,
        4,
      );
      wash(g, 60, 177, 209, 188, ember, 0.64 * heat);
      wash(g, 28, 190, 76, 84, gold, 0.71 * gift);
      return;
    }
    const cheer = part(amount - 1),
      gift = part(amount - 2);
    // The apprentice faces left in the first workshop and right on return.
    const air = pump(cheer);
    wash(g, 456, 256, 657, 566, ember, 0.12 * part(amount) + 0.54 * air);
    wash(g, 663, 501, 437, 362, gold, 0.44 * air);
    trace(
      g,
      [
        [676, 569],
        [727, 576],
        [778, 545],
        [870, 512],
      ],
      gift,
      gold,
      9,
    );
    wash(g, 851, 497, 427, 343, gold, 0.71 * gift);
    wash(g, 861, 499, 117, 125, 0xfff2b9, 0.9 * gift);
  };
}

/** The top edge of the large, slanting cooling pipe in the actual room.
 * Account for the space between the two painted claws and the image edge. */
export const coolingPipe = { x: 1450, y: 517 };

export class BrassBird {
  readonly body: Body;
  private readonly bird: Body;
  private readonly key: Sprite;
  private readonly shine: Phaser.GameObjects.Graphics;
  private fraction = 0;
  private calling = true;
  private landed = false;

  constructor(private scene: Phaser.Scene) {
    const body = (this.body = scene.add.container(coolingPipe.x, coolingPipe.y).setDepth(43));
    const shadow = scene.add.graphics();
    wash(shadow, -11, -6, 76, 14, 0x130b0b, 1.25);
    const bird = (this.bird = scene.add.container(0, 0));
    body.add([shadow, bird]);
    const image = scene.add.image(0, 0, "forge-companion-songbird").setOrigin(0.5, 1);
    image.setScale(98 / image.height);
    applySceneActorLighting(scene, image);
    bird.add(image);
    const plate = onIron(scene, bird, image, "brass-bird", 640, 573);
    this.key = hinge(
      scene,
      plate,
      image,
      "bird-winder",
      640,
      573,
      [
        [249, 27],
        [409, 27],
        [408, 157],
        [326, 152],
        [315, 192],
        [275, 176],
        [282, 126],
        [246, 123],
      ],
      293,
      180,
    );
    this.shine = scene.add.graphics().setName("bird-song");
    plate.add(this.shine);
    const refresh = () => this.pivot(this.fraction, this.calling);
    scene.events.on(PRESENTATION_CHANGED, refresh);
    body.once("destroy", () => scene.events.off(PRESENTATION_CHANGED, refresh));
  }

  pivot(f: number, call: boolean): void {
    if (!this.body.active || this.landed) return;
    this.fraction = f;
    this.calling = call;
    const move = !reducedMotion(this.scene);
    const away = !call && f >= 0.5;
    // Keep the foot on the curved rim as the little head inclines.
    this.bird.scaleX = away ? -1 : 1;
    this.bird.x = away ? -22 : 0;
    const turns = move ? f * Math.PI * 2 : 0;
    this.key.setRotation((call ? 1 : -1) * turns);
    this.bird.setRotation(move ? -0.105 * pump(f) : 0);
    const g = this.shine.clear().setAlpha(reducedFlashes(this.scene) ? 0.5 : 1);
    this.bird.y = 0;
    if (!f) return;
    const light = call ? gold : 0x92becc;
    const line = call ? f : pump(f);
    trace(
      g,
      [
        [286, 315],
        [308, 315],
        [315, 301],
        [298, 283],
        [280, 270],
        [277, 251],
        [297, 222],
        [307, 245],
        [292, 262],
        [287, 301],
        [296, 342],
      ],
      line,
      light,
      7,
    );
    wash(g, 303, 291, 287, 269, light, 0.55 * line);
    wash(g, 136, 156, 141, 142, light, 0.65 * line);
    wash(g, 162, 301, 210, 206, light, 0.39 * line);
    wash(g, 274, 131, 245, 230, light, 0.43 * line);
    if (call && move) {
      this.bird.y = -5 * pump(part(f * 2)) - 10 * pump(part(2 * f - 1));
    }
  }

  land(wren: Phaser.GameObjects.Container, offset: { x: number; y: number }): void {
    if (this.body.parentContainer === wren) return;
    this.body.setPosition(offset.x, offset.y);
    // The edge of the hood overlaps the bird’s near wing.
    wren.addAt(this.body, 1);
  }

  perch(): void {
    this.landed = true;
    // Keep the near claw on the shoulder, with the beak clear of the hood.
    this.bird.setScale(-0.75, 0.75).setPosition(-8, 3).setRotation(0);
    this.key.setRotation(0);
    this.shine.clear();
  }
}
