import type Phaser from "phaser";
import { quietGhost } from "./bellActors";
import { Keeper } from "./forgeGolems";
import { winterWolfResponse } from "./winterWolfResponse";
import { paintWoodWard } from "./woodWard";
import { part, wash } from "./paintingLight";
import { reducedFlashes, reducedMotion } from "./presentation";

type Body = Phaser.GameObjects.Container;
type Image = Phaser.GameObjects.Image;

/** The echoes are smaller than their realm paintings. Mount the same
 * reactions on the moving body, in each painting's original coordinates. */
export function echoResponse(body: Body, sprite: Image, realm: string, word: string) {
  const scene = body.scene;
  const local = (height: number, feet = false) => {
    const c = scene.add
      .container(0, sprite.y + (feet ? sprite.displayHeight / 2 : 0))
      .setScale(sprite.displayHeight / height);
    body.add(c);
    return c;
  };
  switch (realm) {
    case "winter-mountain":
      return winterWolfResponse(local(245, true), sprite.flipX, false);
    case "sunken-bell":
      return quietGhost(scene, local(136), sprite);
    case "clockwork-forge": {
      const keeper = new Keeper(scene, body, sprite, body.x < 960 ? 1 : -1);
      return (cursor: number, length: number) => {
        const f = cursor / length;
        keeper.respond(part(f * 2), part((f - 0.3) / 0.65), part((f - 0.85) / 0.15));
      };
    }
    case "haunted-wood":
      return paintWoodWard(scene, local(144), sprite, word, "echo");
    default: {
      const glow = scene.add.graphics().setName("returning-ember").setPosition(0, sprite.y);
      body.add(glow);
      const scale = sprite.scaleX;
      return (cursor: number, length: number) => {
        if (!glow.active) return;
        const f = cursor / length;
        sprite.setScale(scale * (reducedMotion(scene) ? 1 : 1 - 0.21 * f)).setAlpha(1 - 0.36 * f);
        glow.clear().setAlpha(reducedFlashes(scene) ? 0.55 : 1);
        if (!cursor) return;
        const y = -52 * f;
        wash(glow, 0, 0, 86, 113, 0xffc151, 0.68 * f);
        wash(glow, 0, y, 44, 50, 0xffd34b, 0.9);
        glow.fillStyle(0xffefac, 0.95).fillEllipse(0, y, 7, 10);
        for (let i = 0; i < f * 6; i++) {
          const x = (i % 2 === 0 ? 1 : -1) * (22 + 2 * i);
          glow.fillStyle(0xffdb7e, part(f * 6 - i)).fillCircle(x, 25 - i * 11, 2.2);
        }
      };
    }
  }
}
