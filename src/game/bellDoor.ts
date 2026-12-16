import type Phaser from "phaser";
import { reducedFlashes } from "./presentation";
import { part, trace, wash } from "./paintingLight";
import { honey, pearl, shoal } from "./bellWater";

type Ink = Phaser.GameObjects.Graphics;

/** The nave plate has a separate pair of doors. Paint in the cropped
 * 376 × 667 reference, under the crossbar and inside the actual hinges. */
export class NaveLight {
  private readonly leaves: Ink[] = [];
  private readonly bar: Ink;
  private readonly path: Ink;

  constructor(private scene: Phaser.Scene, door: Phaser.GameObjects.Container, width: number, height: number) {
    for (const side of [-1, 1]) {
      const hinge = door.getByName(side < 0 ? "door-left" : "door-right") as Phaser.GameObjects.Container;
      const g = scene.add.graphics().setName("nave-branches").setPosition(0, -height)
        .setScale(-side * width / 376, height / 667);
      hinge.add(g);
      this.leaves.push(g);
    }
    this.bar = scene.add.graphics().setName("nave-strain");
    this.path = scene.add.graphics().setName("nave-reflection");
    door.add([this.bar, this.path]);
  }

  /** A choice can be explored and erased. Its last letter becomes the
   * first hint of light for the passage that follows. */
  preview(quiet: boolean, f: number): void {
    if (quiet) this.chant(f * .12);
    else this.force(f * .1);
  }

  chant(f: number): void {
    if (!this.path.active) return;
    this.bar.clear();
    const alpha = reducedFlashes(this.scene) ? .54 : 1;
    for (const leaf of this.leaves) {
      const g = leaf.clear().setAlpha(alpha);
      if (f <= 0) continue;
      wash(g, 98, 465 - f * 262, 167, 267, 0x5fffe7, .33 * part(4 * f));
      trace(g, [[69,611],[91,595],[93,543],[95,480]], f * 4, pearl, 3);
      trace(g, [[118,606],[97,589],[93,546]], f * 4 - .25, pearl, 2);
      trace(g, [[94,451],[103,396],[104,351],[96,302],[93,258],[102,210],[119,173],[122,118]], (f - .21) * 1.27, honey, 3.7);
      trace(g, [[102,394],[79,357],[55,341]], (f - .33) * 5, honey);
      trace(g, [[104,351],[119,326],[134,316]], (f - .44) * 4, honey);
      trace(g, [[96,302],[112,282],[142,271],[159,248]], (f - .53) * 3, honey);
      trace(g, [[92,287],[71,272],[53,243]], (f - .56) * 4, honey);
      trace(g, [[102,210],[81,209],[66,183]], (f - .77) * 5, honey);
      trace(g, [[115,189],[137,184],[152,169]], (f - .81) * 6, honey);
      wash(g, 154, 426, 86, 101, honey, .35 * part(3 * f));
    }
    const p = this.path.clear().setAlpha(alpha);
    wash(p, 0, 18, 508, 56, 0x73ffef, .44 * f);
    if (f > .58) trace(p, [[0,-3],[0,-117],[0,-223]], (f - .58) * 2.4, pearl, 2, .55);
  }

  force(f: number): void {
    if (!this.path.active) return;
    this.path.clear();
    this.leaves.forEach(g => g.clear());
    const g = this.bar.clear().setAlpha(reducedFlashes(this.scene) ? .55 : 1);
    if (f <= 0) return;
    for (const side of [-1, 1]) {
      const x = side * 135;
      wash(g, x, -236, 108, 98, 0xff994d, .54 * part(4 * f));
      trace(g, [[x,-251],[x,-222]], f * 4, honey, 3);
      trace(g, [[x,-245],[side * 84,-244],[side * 54,-245],[0,-246]], (f - .17) * 2, honey, 2);
      const crack = (f - (side < 0 ? .28 : .47)) * 4;
      trace(g, [[x,-246],[x - side * 13,-240],[x - side * 8,-235],[x - side * 19,-225]], crack, 0x281814, 4);
      trace(g, [[x,-246],[x - side * 13,-240],[x - side * 8,-235],[x - side * 19,-225]], crack, honey, 1.6);
    }
    wash(g, 0, -235, 216, 110, 0xffb262, .68 * part((f - .48) * 2));
    trace(g, [[-7,-248],[8,-242],[-4,-234],[6,-226]], (f - .65) / .35, honey, 3.6);
  }

  /** Light travels out of the open doorway if the king is free. Where
   * the tide went out it recedes up the stone stairs, leaving the nave dim.
   * All coordinates are relative to the threshold, as for the two leaves. */
  memory(silent: boolean, f: number): void {
    if (!this.path.active) return;
    const g = this.path.clear().setAlpha(reducedFlashes(this.scene) ? .52 : 1);
    const color = silent ? 0xb6cae5 : 0x7affdf;
    const tide = silent ? 1 - f : f;
    wash(g, 54, -126, 187, 296, color, .18 + tide * .39);
    const steps = [[49,-64,70],[36,-44,112],[15,-24,157],[5,3,186],[2,24,224],[0,54,276]];
    for (const [i, [x, y, length]] of steps.entries()) {
      const wave = Math.max(0, 1 - Math.abs(tide * (steps.length - 1) - i) / 1.8);
      wash(g, x, y, length * 2, 32, color, .38 * wave);
      for (const side of [-1, 1]) {
        trace(g, [[x,y],[x+side*length*.42,y-1],[x+side*length,y+1]], wave, pearl, 1.6, .42 * wave);
      }
    }
    if (silent) return;
    for (const [i, [x, y]] of [[-941,-314],[-714,-492],[563,-492]].entries()) {
      const glow = .3 + .7 * part(f * 4 - i);
      wash(g, x, y, 182, 202, color, glow * .32);
      wash(g, x, y, 38, 23, pearl, glow * .84);
    }
    shoal(g, [[-761,-363],[-704,-385],[-659,-403],[-632,-388],[-611,-325],[-587,-340]], f * 2);
    shoal(g, [[519,-309],[541,-327],[563,-338],[595,-339],[618,-356]], f * 2 - 1);
  }

  open(quiet: boolean): void {
    if (!this.path.active) return;
    this.bar.clear();
    this.leaves.forEach(g => g.clear());
    const g = this.path.clear().setAlpha(reducedFlashes(this.scene) ? .52 : 1);
    wash(g, 42, -113, 156, 239, 0x64dbff, quiet ? .3 : .14);
    wash(g, 4, 17, 414, 54, quiet ? 0x93f9f6 : honey, .31);
  }
}
