import type Phaser from "phaser";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";

type Ink = Phaser.GameObjects.Graphics;
type Point = readonly [number, number];

export const pearl = 0xc7faff;
export const honey = 0xffcf77;
export const part = (n: number) => Math.max(0, Math.min(1, n));

/** Feather the light within the water, without a hard-edged disc. */
export function wash(g: Ink, x: number, y: number, w: number, h: number, color: number, strength: number): void {
  if (strength <= 0 || w <= 0 || h <= 0) return;
  const layers = Math.max(w, h) > 85 ? 15 : 9;
  // A smooth falloff keeps the painted stone visible under a pool of light.
  for (let layer = layers; layer > 0; layer--) {
    const k = (layer - .5) / layers;
    const weight = (1 - k) * (1 - k) * (1 + 2 * k);
    g.fillStyle(color, 2 * strength * weight / layers).fillEllipse(x, y, w * k, h * k, 20);
  }
}

/** Follow a ridge in the painting. The tip stops exactly at the typed
 * fraction, so backing up a letter also retracts the light. */
export function trace(g: Ink, pts: readonly Point[], progress: number, color: number, width = 2, alpha = .8): void {
  if (progress <= 0) return;
  const length = part(progress) * (pts.length - 1);
  for (let i = 0; i < length; i++) {
    const [x, y] = pts[i];
    const [u, v] = pts[i + 1];
    const f = part(length - i);
    const tx = x + (u - x) * f, ty = y + (v - y) * f;
    g.lineStyle(width * 3, color, alpha * .14).lineBetween(x, y, tx, ty);
    g.lineStyle(width, color, alpha).lineBetween(x, y, tx, ty);
    if (progress < 1 && i + 1 >= length) g.fillStyle(color, alpha).fillCircle(tx, ty, width * .95);
  }
}

const rim = [[60,546],[90,535],[144,530],[200,532],[263,542],[312,555],[369,575],[404,597]] as const;
const rib = [[94,506],[125,491],[174,485],[222,488],[279,499],[339,517]] as const;
const crown = [[274,268],[306,255],[353,251],[390,255],[434,263],[484,276],[541,304]] as const;

/** Let the existing fish catch the light one by one, in painting order. */
export function shoal(g: Ink, fish: readonly Point[], f: number): void {
  for (const [i, [x, y]] of fish.entries()) {
    const glint = Math.max(0, 1 - Math.abs(f * (fish.length + 3) - i - 2) / 1.7);
    if (!glint) continue;
    wash(g, x, y, 63, 29, 0x73ffde, .48 * glint);
    g.lineStyle(1.5, pearl, .9 * glint).lineBetween(x - 6, y + 1, x + 3, y - 4);
  }
}

/** Three salvaged brackets. The bolts land on the pier beside the left
 * banner, the narrow column behind the bell and the bell's upper band.
 * Use the same path for the ironwork and the light that climbs it. */
export function hangLantern(scene: Phaser.Scene, body: Phaser.GameObjects.Container, index: number) {
  const [dx, dy] = [[111,-148],[109,-176],[-65,-148]][index];
  const side = Math.sign(dx);
  const atBolt = dx - side * 6;
  const arm: Point[] = [[0,dy],[0,dy-6],[6*side,dy-10],[atBolt,dy-10]];
  const brace: Point[] = [[16*side,dy-10],[dx*.52,dy-4],[dx*.74,dy+9],[atBolt,dy+27]];
  const iron = scene.add.graphics();
  const wick = scene.add.graphics().setName("lit-lantern-chain");
  body.add([iron, wick]);
  wash(iron, dx, dy+12, 57, 112, 0x031015, .83);
  iron.fillStyle(0x101a1a, .97).fillRoundedRect(dx-8, dy-22, 16, 65, 6);
  iron.lineStyle(1.6, 0x947951, .7).strokeRoundedRect(dx-8, dy-22, 16, 65, 6);
  for (const y of [dy-13, dy+32]) {
    iron.fillStyle(0x081112, 1).fillCircle(dx+1, y+2, 5);
    iron.fillStyle(0xb59d6f, .85).fillCircle(dx, y, 3.5);
  }
  for (const path of [arm, brace]) {
    trace(iron, path, 1, 0x051010, 6, .84);
    trace(iron, path, 1, 0x9f855a, 2.4, .68);
  }
  const links = Math.round((-dy - 38) / 14);
  const pitch = (-dy - 38) / links;
  const chain = (g: Ink, count: number, color: number, width: number, opacity: number) => {
    for (let i = 0; i < count; i++) {
      const alpha = opacity * part(count - i);
      g.lineStyle(width, color, alpha).strokeEllipse(0, -38 - (i + .5) * pitch, i % 2 ? 4 : 9, pitch + 3);
    }
  };
  chain(iron, links, 0x061415, 4, .96);
  chain(iron, links, 0x939678, 1.5, .67);
  return (f: number) => {
    wick.clear().setAlpha(reducedFlashes(scene) ? .55 : 1);
    const up = part(f * 1.36);
    chain(wick, links * up, honey, 1.8, .92);
    trace(wick, arm, (f - .73) / .27, honey, 1.9);
    wash(wick, 0, -38 + (dy + 38) * up, 73, 86, honey, part(f * 6) * .39);
    wash(wick, dx, dy, 132, 148, honey, .39 * part((f - .8) * 5));
    if (index === 1) wash(wick, 0, 0, 316, 294, honey, f * .29);
  };
}

/** Keep all three clauses in one target. A space between them does not
 * prematurely trigger the next movement. */
export function nameMovements(text: string, cursor: number): number[] {
  return Array.from(text.matchAll(/\S[^.]*\./g), match => {
    const start = match.index!;
    return part((cursor - start) / match[0].length);
  });
}

// The tree on the bronze and its twin carved in the far wall. Coordinates
// follow the original plates, including their slightly different branching.
function bronze(g: Ink, f: number): void {
  wash(g, 330, 355, 258, 290, honey, .44 * f);
  trace(g, rim, f * 2.8, honey, 3, .62);
  trace(g, rib, (f - .12) * 3, honey, 2.2, .55);
  // The relief leans to the right with the fallen bell.
  trace(g, [[273,419],[297,414],[311,405],[319,389],[329,373],[335,360],[342,345],[349,332],[356,312],[368,297],[368,283]], (f - .25) * 1.57, honey, 2.7, .72);
  trace(g, [[311,405],[333,418],[351,425]], (f - .33) * 4, honey, 2.1, .63);
  trace(g, [[329,373],[321,361],[306,356],[293,346],[289,334]], (f - .49) * 4.4, honey);
  trace(g, [[329,373],[342,367],[359,362],[377,354],[392,343],[403,340]], (f - .49) * 3.6, honey);
  trace(g, [[325,367],[313,374],[298,373]], (f - .62) * 3.6, honey, 1.7, .64);
  trace(g, [[342,345],[332,327],[323,321],[308,324]], (f - .62) * 3.4, honey);
  trace(g, [[342,345],[360,335],[381,328],[391,318]], (f - .62) * 3.4, honey);
  trace(g, [[357,312],[348,300],[342,296]], (f - .77) * 4.6, honey);
  trace(g, crown, (f - .76) * 4.2, honey, 1.8, .56);
}

function stone(g: Ink, f: number, color: number): void {
  wash(g, 612, 399, 285, 405, color, .33 * f);
  trace(g, [[566,498],[589,489],[601,482],[609,467],[613,434],[612,408],[614,389],[613,350],[613,309]], f * 1.18, color, 3, .65);
  for (const side of [-1, 1]) {
    const x = (d: number) => 613 + d * side;
    trace(g, [[613,467],[x(9),480],[x(19),487],[x(32),491]], (f - .27) * 4.5, color, 2, .58);
    trace(g, [[613,434],[x(10),425],[x(23),418],[x(36),414],[x(48),419],[x(56),416]], (f - .4) * 4, color, 2.5, .7);
    trace(g, [[x(23),418],[x(34),405],[x(36),392]], (f - .51) * 3.5, color);
    trace(g, [[x(36),414],[x(45),399],[x(55),398],[x(61),391]], (f - .58) * 3.7, color, 1.6, .73);
    trace(g, [[614,389],[x(10),378],[x(21),369],[x(32),368],[x(46),365],[x(52),357]], (f - .59) * 3.5, color, 2.4, .68);
    trace(g, [[x(21),369],[x(29),360],[x(31),346]], (f - .68) * 3.8, color);
    trace(g, [[613,350],[x(9),339],[x(16),334],[x(21),321]], (f - .74) * 3.85, color);
    for (const [dx, y] of [[56,416],[36,392],[61,391],[52,357],[31,346],[21,321]]) {
      const bud = part((f - .72 - (420 - y) / 840) * 6.2);
      if (bud) g.fillStyle(color, .64 * bud).fillEllipse(x(dx), y, 4 * bud, 7 * bud);
    }
  }
  wash(g, 612, 592, 335, 48, color, .34 * f);
  wash(g, 600, 663, 425, 68, color, .28 * f);
}

/** The bell in the backdrop, the creatures in the vault and the reflected
 * path on the floor. None of these objects owns a beat, target or timer. */
export class CathedralWater {
  private readonly hall: Ink;
  private readonly bell: Ink;
  private readonly echo: Ink;
  private readonly pulse: Ink;
  private readonly air: Ink[] = [];
  private next = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const sx = scene.scale.width / 1672, sy = scene.scale.height / 941;
    const atBell = (depth: number) => scene.add.graphics()
      .setPosition(839 * sx, 235 * sy).setScale(sx * 581 / 724, sy * 581 / 724).setDepth(depth);
    this.hall = scene.add.graphics().setDepth(-4).setScale(sx, sy).setName("cathedral-water");
    this.bell = atBell(-4).setName("bell-memory");
    this.pulse = atBell(-3);
    // A faint edge of bronze survives the existing echo dim, below the words.
    this.echo = atBell(1300.1).setName("toll-rim");
    const adjust = () => {
      const scale = reducedFlashes(scene) ? .48 : 1;
      this.hall.setAlpha(scale);
      this.bell.setAlpha(scale);
      this.quiet();
      if (reducedMotion(scene) || reducedFlashes(scene)) {
        for (const bubble of this.air) {
          scene.tweens.killTweensOf(bubble);
          bubble.setAlpha(0);
        }
      }
    };
    adjust();
    scene.events.on(PRESENTATION_CHANGED, adjust);
    scene.events.once("shutdown", () => scene.events.off(PRESENTATION_CHANGED, adjust));
  }

  quiet(): void {
    this.scene.tweens.killTweensOf([this.pulse, this.echo]);
    this.pulse.setAlpha(0);
    this.echo.setAlpha(0);
  }

  toll(answer: boolean, windowMs: number): void {
    this.quiet();
    if (reducedFlashes(this.scene)) return;
    const color = answer ? honey : pearl;
    const g = this.pulse.clear();
    wash(g, 228, 539, 454, 160, color, .57);
    wash(g, 234, 640, 450, 61, color, .33);
    trace(g, rib, 1, color, 2, .54);
    trace(g, crown, 1, color, 2, .38);
    trace(this.echo.clear(), rim, 1, color, 3.5, .8);
    this.scene.tweens.add({
      targets: [g.setAlpha(1), this.echo.setAlpha(1)], alpha: 0, duration: windowMs, ease: "Sine.easeIn",
    });
  }

  /** Bounded even with very fast input. No ambient emitter is left behind. */
  bubbles(x: number, y: number, n = 1, color = pearl): void {
    if (reducedMotion(this.scene) || reducedFlashes(this.scene)) return;
    for (let k = 0; k < n; k++) {
      const i = this.next++ % 16;
      const b = this.air[i] ??= this.scene.add.graphics().setDepth(45);
      this.scene.tweens.killTweensOf(b);
      const r = 2 + ((i * 3) % 5);
      const dx = (i % 2 ? 1 : -1) * (6 + i * 1.3);
      b.clear().setPosition(x + dx, y).setAlpha(.8);
      b.lineStyle(1.3, color, .62).strokeCircle(0, 0, r);
      b.fillStyle(0xf0ffff, .9).fillCircle(-r * .34, -r * .39, r * .28);
      this.scene.tweens.add({
        targets: b, x: b.x + dx, y: y - 48 - r * 12, alpha: 0,
        duration: 620 + r * 92, ease: "Sine.easeOut",
      });
    }
  }

  /** The old bell can no longer ring on the tongue route. In that case
   * the memory travels over the receding water below its unlit mouth. */
  name(text: string, cursor: number, silent: boolean): void {
    const [first, deep, kingdom] = nameMovements(text, cursor);
    const g = this.hall.clear(), metal = this.bell.clear();
    if (silent) {
      wash(g, 1005, 735, 374, 49, pearl, .42 * first);
      trace(g, [[1165,733],[1077,745],[994,741],[905,749],[856,741],[745,751]], first, pearl, 2, .55);
      trace(g, [[1088,750],[1017,756],[950,752],[875,763],[807,759]], first * 1.2 - .2, pearl, 1.6, .45);
    } else bronze(metal, first);
    const jellies = [[1399,552],[1391,241],[868,197],[347,509],[313,479],[162,385]];
    for (const [i, [x, y]] of jellies.entries()) {
      const light = part(deep * 7 - i) * (silent ? .52 : 1);
      wash(g, x, y, 168, 178, 0x6dffeb, .34 * light);
      wash(g, x, y, i === 2 ? 44 : 34, i === 2 ? 26 : 20, pearl, .86 * light);
    }
    shoal(g, [[944,365],[909,380],[886,365],[884,399],[851,398],[822,400]], deep);
    stone(g, kingdom, silent ? pearl : honey);
    wash(g, 803, 736, 674, 105, silent ? 0x8aaec5 : 0x7bffdf, kingdom * .34);
  }
}
