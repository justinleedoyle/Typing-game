import type Phaser from "phaser";
import { applySceneActorLighting } from "./actorLighting";
import { part, wash } from "./paintingLight";
import { reducedMotion, reducedFlashes } from "./presentation";

const source = "sky-companion-lantern-moth";
const bodyKey = "sky-moth-thorax";
const leftKey = "sky-moth-left-wing";
const rightKey = "sky-moth-right-wing";
type Body = Phaser.GameObjects.Container;

// Cut along the feathered shoulder and the outside of the little lantern.
// Each wing hinges behind the thorax. The eyes, antennae and lantern stay
// still, including when she folds her wings to rest on Wren's sleeve.
function wings(scene: Phaser.Scene, moth: Body) {
  const art = scene.textures.get(source).getSourceImage() as HTMLImageElement;
  const shoulder = [
    [226, 0],
    [226, 67],
    [278, 115],
    [279, 126],
    [269, 128],
    [278, 138],
    [261, 153],
    [272, 168],
    [236, 217],
    [252, 210],
    [247, 233],
    [258, 260],
    [286, 279],
    [286, 320],
  ];
  const draw = (key: string, side: number) => {
    if (scene.textures.exists(key)) return true;
    const texture = scene.textures.createCanvas(key, 640, 320);
    if (!texture) return false;
    const ctx = texture.context;
    ctx.drawImage(art, 0, 0);
    ctx.globalCompositeOperation = side === 0 ? "destination-out" : "destination-in";
    ctx.beginPath();
    for (const dir of side === 0 ? [-1, 1] : [side]) {
      const outer = dir < 0 ? 0 : 640;
      ctx.moveTo(outer, 0);
      for (const [x, y] of shoulder) ctx.lineTo(320 + dir * (320 - x), y);
      ctx.lineTo(outer, 320);
      ctx.closePath();
    }
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    texture.refresh();
    return true;
  };
  if (!draw(bodyKey, 0) || !draw(leftKey, -1) || !draw(rightKey, 1)) return [];
  const sprite = moth.getAt<Phaser.GameObjects.Image>(1);
  sprite.setTexture(bodyKey).setOrigin(0.5, 1);
  const scale = 104 / 320;
  return [leftKey, rightKey].map((key, i) => {
    const hinge = i === 0 ? 273 : 367;
    const wing = scene.add
      .image((hinge - 320) * scale, (153 - 320) * scale, key)
      .setOrigin(hinge / 640, 153 / 320)
      .setScale(scale);
    applySceneActorLighting(scene, wing);
    moth.addAt(wing, 1);
    return wing;
  });
}

export function mothFlight(scene: Phaser.Scene, moth: Body) {
  const pair = wings(scene, moth);
  const lamp = scene.add.graphics().setName("moth-lantern");
  wash(lamp, 0, -26, 124, 98, 0xffaf4a, 0.87);
  wash(lamp, 0, -27, 42, 46, 0xfff0b2, 0.84);
  moth.add(lamp);
  let progress = 0,
    approaching = false;
  let perched: Phaser.GameObjects.Image | undefined;
  let beat = 0;
  let following: Phaser.Tweens.Tween | undefined;
  const animate = (_time: number, dt: number) => {
    if (!moth.scene) return;
    const still = reducedMotion(scene);
    beat += Math.min(55, dt) * (perched ? 0.0017 : 0.009 + progress * 0.005);
    const fold = (perched ? 0.31 : 0.06) + (still ? 0 : (perched ? 0.025 : 0.25) * (0.5 - 0.5 * Math.cos(beat)));
    for (const [i, wing] of pair.entries()) {
      wing.setScale((104 / 320) * (1 - fold), 104 / 320);
      wing.rotation = (i ? 1 : -1) * (-0.43 * fold);
    }
    lamp.alpha = (reducedFlashes(scene) ? 0.45 : 0.69) * (0.6 + progress * 0.4);
    if (!perched?.scene) return;
    const unit = 240 / perched.height;
    const m = perched.getWorldTransformMatrix();
    const wrist = m.transformPoint(49 / unit, -58 / unit);
    moth.setPosition(wrist.x, wrist.y).setAlpha(perched.alpha);
  };
  scene.events.on("postupdate", animate);
  moth.once("destroy", () => {
    scene.events.off("postupdate", animate);
    following?.stop();
  });

  return {
    approach(take: boolean, fraction: number) {
      if (!moth.scene || perched) return;
      if (!approaching) {
        scene.tweens.killTweensOf(moth);
        moth.getAt<Phaser.GameObjects.Graphics>(0).setVisible(false);
        approaching = true;
      }
      const f = (progress = part(fraction));
      const still = reducedMotion(scene);
      const x = 1160 + (take ? -108 : 184) * f;
      const y = 650 + (take ? 76 : -43) * f - (still ? 0 : 24 * Math.sin(Math.PI * f));
      const scale = 1 - (take ? 0.47 : 0.31) * f;
      const angle = (take ? -1 : 1) * Math.sin(Math.PI * f) * (still ? 0 : 9);
      following?.stop();
      if (still) {
        moth.setPosition(x, y).setScale(scale).setAngle(0).setAlpha(1);
        return;
      }
      following = scene.tweens.add({
        targets: moth,
        x,
        y,
        angle,
        scaleX: scale,
        scaleY: scale,
        alpha: 1,
        duration: 148,
        ease: "Sine.easeOut",
      });
    },
    perch(sprite: Phaser.GameObjects.Image) {
      perched = sprite;
      progress = 1;
      animate(0, 0);
    },
  };
}
