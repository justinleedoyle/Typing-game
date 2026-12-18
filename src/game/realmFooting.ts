import Phaser from "phaser";
import { addLocalGroundShadow, addSoftLocalLight } from "./livingScene";
import { reducedFlashes, reducedMotion } from "./presentation";
import { beginWrenStride } from "./wren";

type Ground = "snow" | "water" | "iron" | "stone" | "leaves";
type Actor = Phaser.GameObjects.Container;

/** Distance between contacts, in the same coordinates as the painted feet.
 * A restore/teleport is never a long string of steps. Small idle movement
 * accumulates no distance, irrespective of the frame rate. */
export class StepTrack {
  private travel = 0;
  private sign = 0;
  private side = 1;

  constructor(private x: number, private y: number) {}

  advance(x: number, y: number, enabled: boolean) {
    const dx = x - this.x, dy = y - this.y;
    this.x = x;
    this.y = y;
    const distance = Math.hypot(dx, dy);
    if (!enabled || distance > 128 || Math.abs(dx) < .25) {
      if (!enabled || distance > 128) this.travel = this.sign = 0;
      return null;
    }
    const facing = Math.sign(dx);
    if (facing !== this.sign) { this.sign = facing; this.travel = 0; }
    this.travel += distance;
    if (this.travel < 61) return { facing, foot: 0 };
    this.travel %= 61;
    this.side *= -1;
    return { facing, foot: this.side };
  }
}

/** One short-lived piece of disturbed scenery, owned by the world rather
 * than Wren's moving container. No ambient emitter when standing still. */
function contact(scene: Phaser.Scene, ground: Ground, body: Actor, facing: number, foot: number): void {
  const x = body.x - facing * 24, y = body.y + foot * 3;
  const wake = scene.add.graphics().setPosition(x, y).setDepth(body.depth - .03);
  const drift = (dx: number, dy: number, ms: number, spin = 0) => {
    scene.tweens.add({ targets: wake, x: x + dx, y: y + dy, angle: spin, alpha: 0, duration: ms,
      ease: "Sine.easeOut", onComplete: () => wake.destroy() });
  };
  switch (ground) {
    case "snow":
      wake.fillStyle(0x43556b, .32).fillEllipse(0, 0, 27, 7);
      wake.fillStyle(0xd7edf5, .36).fillEllipse(-4, 3, 21, 2);
      wake.fillStyle(0xd9eef9, .6).fillCircle(-12 * facing, -4, 2).fillCircle(-16 * facing, -1, 1.6);
      drift(0, 0, 1570);
      break;
    case "water":
      // Break the symmetry of successive strokes. Keep cosmetic variation
      // out of the game's random word and encounter selection.
      const offset = Math.sin(x / 27);
      for (let i = 0; i < (offset > 0 ? 3 : 2); i++) {
        const bx = -facing * (i * (9 + offset * 6) + 10);
        const by = -116 + offset * 31 + i * 13 * foot, r = 4 + 1.9 * Math.sin(x * .12 + i * 3);

        wake.lineStyle(1.2, 0x9fe8ea, .49).strokeCircle(bx, by, r);
        wake.fillStyle(0xe6ffff, .65).fillCircle(bx - r * .4, by - r * .45, r * .22);
      }
      drift((-21 + 11 * offset) * facing, -82 - 15 * foot, 730 + offset * 250, foot * 11);
      break;
    case "iron":
      wake.lineStyle(1.4, 0xffbf79, .55).lineBetween(-8, 0, 14, 0);
      wake.lineStyle(1, 0xe88c43, .55).lineBetween(-5, -3, -14 * facing, -7);
      drift(-12 * facing, -5, 320);
      break;
    case "stone":
      wake.fillStyle(0xffdeb1, .39);
      for (let i = 0; i < 6; i++) wake.fillEllipse(i * 6 - 15, -(i % 3) * 3, 3 + i % 4, 2);
      drift(36, -21, 620);
      break;
    case "leaves":
      wake.fillStyle(foot > 0 ? 0x916950 : 0x907044, .77).fillTriangle(-12, 1, 2, -6, 10, 1);
      wake.fillStyle(0x553d31, .86).fillTriangle(-12, 1, 2, 5, 10, 1);
      wake.lineStyle(1, 0xd79969, .41).lineBetween(-15, 2, 9, 0);
      drift(-52 * facing, -21, 760, -150 * facing);
      break;
  }
}

export function stageRealmFooting(
  scene: Phaser.Scene, body: Actor, sprite: Phaser.GameObjects.Image, ground: Ground,
): void {
  body.setData("planted", true);
  if (ground === "stone") {
    // The sun is on the left. A soft contact and longer, oblique penumbra
    // stay under the boots even when Wren steps to the front lip of a slab.
    body.addAt(addLocalGroundShadow(scene, 208, 32, {
      x: 62, y: 2, alpha: .37, color: 0x342238,
    }).setAngle(5), 0);
  } else if (ground === "iron") {
    body.addAt(addSoftLocalLight(scene, 138, 32, 0xf68c41, .12).setPosition(6, -4), 0);
  } else if (ground === "water") {
    body.addAt(addSoftLocalLight(scene, 158, 72, 0x72bfc2, .08).setPosition(0, -24), 0);
  }
  if (ground !== "water") {
    body.addAt(addLocalGroundShadow(scene, 75, 12, {
      y: 0, alpha: .49, color: 0x15111a,
    }), 1);
  }
  const steps = new StepTrack(body.x, body.y);
  let settle: (() => void) | undefined;
  let direction = 0, stopped = 0;
  let entered = false;
  const update = (_time: number, dt: number) => {
    const active = body.visible && body.alpha > .5 && !reducedMotion(scene);
    const step = steps.advance(body.x, body.y, active && entered);
    entered = active;
    if (!step) {
      stopped += dt;
      if (stopped > 48 || !active) {
        settle?.();
        settle = undefined;
        direction = 0;
      }
      return;
    }
    stopped = 0;
    if (direction !== step.facing) {
      settle?.();
      direction = step.facing;
      settle = beginWrenStride(sprite, direction < 0, ground === "water");
    }
    if (step.foot && !(ground === "iron" && reducedFlashes(scene))) {
      contact(scene, ground, body, direction, step.foot);
    }
  };
  const release = () => {
    scene.events.off(Phaser.Scenes.Events.POST_UPDATE, update);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, release);
    body.off(Phaser.GameObjects.Events.DESTROY, release);
  };
  scene.events.on(Phaser.Scenes.Events.POST_UPDATE, update);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, release);
  body.once(Phaser.GameObjects.Events.DESTROY, release);
}
