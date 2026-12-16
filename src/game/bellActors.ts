import type Phaser from "phaser";
import { reducedFlashes } from "./presentation";
import { honey, part, pearl, trace, wash } from "./bellWater";

type Sprite = Phaser.GameObjects.Image;
type Ink = Phaser.GameObjects.Graphics;

/** Keep the drawing in texture pixels even when a painted character turns,
 * breathes, settles onto the floor or leaves. One layer per living actor. */
function onPainting(scene: Phaser.Scene, actor: Sprite, name: string): Ink {
  const ink = scene.add.graphics().setName(name);
  const follow = () => {
    const sx = actor.scaleX * (actor.flipX ? -1 : 1);
    const sy = actor.scaleY;
    const x = -actor.displayOriginX * sx, y = -actor.displayOriginY * sy;
    const c = Math.cos(actor.rotation), s = Math.sin(actor.rotation);
    ink.setPosition(actor.x + c * x - s * y, actor.y + s * x + c * y)
      .setScale(sx, sy).setRotation(actor.rotation)
      .setAlpha(actor.alpha * (reducedFlashes(scene) ? .56 : 1)).setVisible(actor.visible);
    if (ink.depth !== actor.depth + .01) ink.setDepth(actor.depth + .01);
  };
  follow();
  scene.events.on("postupdate", follow);
  actor.once("destroy", () => {
    scene.events.off("postupdate", follow);
    ink.destroy();
  });
  return ink;
}

export function lightOlin(scene: Phaser.Scene, actor: Sprite) {
  const g = onPainting(scene, actor, "olin-medallion");
  return (introduction: number, lesson: number, practice: number) => {
    if (!g.active) return;
    g.clear();
    // Wren's name catches in the bronze on his chest. His lesson passes
    // down the cord to the smaller weight hanging from the staff.
    wash(g, 225, 317, 175, 185, honey, .46 * introduction);
    wash(g, 225, 317, 51, 58, honey, introduction);
    trace(g, [[69,163],[58,201],[52,251],[50,309]], lesson, honey, 4);
    wash(g, 51, 327, 142, 158, honey, .43 * lesson);
    wash(g, 51, 327, 38, 46, pearl, lesson);
    trace(g, [[89,604],[88,507],[84,411],[77,305],[69,222],[63,167]], practice, pearl, 5);
    wash(g, 59, 143, 175, 183, pearl, practice * .67);
  };
}

export function lightLectern(scene: Phaser.Scene, cue: Phaser.GameObjects.Container) {
  const g = scene.add.graphics().setName("olin-manuscript");
  cue.add(g);
  // A few flecks of old ink, in the same perspective as the open pages.
  return (progress: number) => {
    if (!g.active) return;
    g.clear();
    wash(g, 0, -96, 217, 124, honey, .32 * progress);
    for (let line = 0; line < 8; line++) {
      const row = line % 4, left = line < 4, x = (left ? -39 : 12) - row * 2.8;
      const y = -109 + row * 6.3;
      const f = part(progress * 8 - line);
      for (let i = 0; i < 5 && i < f * 5; i++) {
        const dx = i * 7.7, dy = i * (left ? -.6 : .69);
        const w = (4.2 + ((i * 2 + row) % 3)) * part(f * 5 - i);
        g.lineStyle(2, 0x492c19, .88).lineBetween(x + dx, y + dy, x + dx + w, y + dy - .5);
      }
    }
  };
}

export function quietGhost(scene: Phaser.Scene, body: Phaser.GameObjects.Container, ghost: Sprite) {
  const g = scene.add.graphics().setName("choir-current");
  body.add(g);
  return (cursor: number, length: number) => {
    if (!body.active) return;
    const f = cursor / length;
    const light = reducedFlashes(scene) ? .54 : 1;
    // The shroud thins from its trailing edge upward. The face and the
    // existing movement, danger, entrance and split timers remain intact.
    ghost.setAlpha(1 - f * .42);
    g.clear().setAlpha(light);
    if (!cursor) return;
    const y = 63 - f * 103;
    wash(g, 0, y, 132, 102, 0x59eacc, .57);
    for (let i = 0; i < 10 * f; i++) {
      const x = (i % 2 ? 1 : -1) * (12 + (i * 7) % 27);
      const tip = y + i * 10;
      g.lineStyle(1.7, pearl, .72).strokeCircle(x, tip, 1.6 + i % 3);
    }
    if (f > .5) {
      for (const x of [-6, 6]) {
        g.lineStyle(2.4, 0x14455c, (f - .5) * 2).lineBetween(x - 3, -33, x + 3, -32);
      }
    }
  };
}

/** The two groups of three can be answered in any order. The two sentences
 * have their own rollback boundary, controlled by the scene's beat clock. */
export class WardenLight {
  private readonly ink: Ink;
  private readonly seals = [0, 0, 0];
  private readonly links = [0, 0, 0];
  private eyes = 0;
  private verse = 0;

  constructor(scene: Phaser.Scene, actor: Sprite) {
    this.ink = onPainting(scene, actor, "warden-bronze");
  }

  seal(index: number, f: number): void {
    this.seals[index] = f;
    this.paint();
  }

  wake(bright: boolean): void {
    this.seals.fill(1);
    this.eyes = bright ? 1 : .6;
    if (bright) this.links.fill(1);
    this.paint();
  }

  chain(index: number, f: number): void {
    this.links[index] = f;
    this.paint();
  }

  speak(words: number): void {
    this.verse = words;
    this.paint();
  }

  private paint(): void {
    if (!this.ink.active) return;
    const g = this.ink.clear();
    for (const [x, f] of [[77, this.seals[0]], [452, this.seals[2]]]) {
      wash(g, x, 377, 204, 243, honey, .63 * f);
      wash(g, x, 376, 46, 55 + 41 * f, 0xffedaa, f);
      trace(g, [[x,393],[x,379],[x + 3,361]], f, pearl, 5);
    }
    const latch = this.seals[1];
    wash(g, 265, 249, 175, 156, honey, .6 * latch);
    trace(g, [[265,264],[265,244],[270,237],[265,234],[259,238],[265,244]], latch, honey, 5);
    if (this.eyes) {
      wash(g, 265, 134, 149, 65, pearl, .43 * this.eyes);
      for (const dir of [-1, 1]) {
        g.lineStyle(3 + this.eyes * 4, pearl, this.eyes)
          .lineBetween(265 + dir * 11, 135, 265 + dir * 28, 131);
      }
    }
    for (const [i, f] of this.links.entries()) {
      const y = 270 + i * 62;
      wash(g, 265, y + 32, 96, 108, 0x80e3ff, .56 * f);
      trace(g, [[265,y],[264,y+18],[253,y+20],[253,y+48],[265,y+52],[277,y+48],[277,y+20],[265,y+18]], f, pearl, 3);
      trace(g, [[265,y+40],[265,y+66]], (f - .73) * 4, honey, 4);
    }
    const first = part(this.verse / 4), last = part((this.verse - 4) / 4);
    wash(g, 265, 519, 219, 190, honey, first * .58);
    trace(g, [[265,449],[265,479],[251,504],[225,519],[253,528],[265,557],[277,528],[305,519],[279,504],[265,479]], first, honey, 4);
    for (const direction of [-1, 1]) {
      trace(g, [[265,519],[265 + direction * 45,517],[265 + direction * 108,518],[265 + direction * 175,519],[265 + direction * 221,520]], last, pearl, 4);
    }
    wash(g, 265, 591, 188, 140, pearl, last * .74);
  }
}

export function aurlandBindings(scene: Phaser.Scene, actor: Sprite) {
  const g = onPainting(scene, actor, "aurland-bindings");
  return (words: number) => {
    if (!g.active) return;
    g.clear();
    const crown = part(words - 1), token = part(words - 2);
    wash(g, 203, 67, 187, 125, honey, .5 * crown);
    wash(g, 252, 184, 132, 132, honey, .63 * token);
    trace(g, [[252,201],[252,169]], token, honey, 4);
    for (let row = 0; row < 3; row++) {
      const remains = 1 - part(words - row);
      // Broken bronze links slide apart from the centre of each binding.
      for (let i = 0; i < 17; i++) {
        const alpha = part(remains * 9 - (8 - Math.abs(i - 8)));
        if (!alpha) continue;
        const x = 81 + i * 16;
        const y = 339 - row * 55 - Math.pow(i - 8, 2) * .36;
        const h = i % 2 ? 6 : 15;
        g.lineStyle(6.5, 0x0b2636, .93 * alpha).strokeEllipse(x, y, 22, h);
        g.lineStyle(3.6, 0xc49864, .92 * alpha).strokeEllipse(x, y, 22, h);
      }
    }
    wash(g, 197, 317, 310, 450, 0x91ffee, .12 * part(words));
  };
}
