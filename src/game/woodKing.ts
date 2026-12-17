import type Phaser from "phaser";
import { onPainting, part, trace, wash } from "./paintingLight";
import type { WoodClearing } from "./woodClearing";

type Image = Phaser.GameObjects.Image;
type Ink = Phaser.GameObjects.Graphics;
type Point = readonly [number, number];

// Finger to brooch to the centre stone of the crown in ghost-king.png.
const left: Point[] = [
  [56, 313],
  [78, 296],
  [99, 282],
  [121, 253],
  [159, 221],
  [187, 197],
];
const right: Point[] = [
  [340, 313],
  [306, 303],
  [287, 266],
  [258, 243],
  [224, 219],
  [187, 197],
];
const crown: Point[] = [
  [187, 197],
  [160, 161],
  [151, 129],
  [154, 84],
  [172, 59],
  [195, 46],
];
const stole: Point[] = [
  [186, 491],
  [169, 478],
  [204, 477],
  [168, 449],
  [204, 448],
  [186, 414],
];
// Follow the knots, twists and very ends of the two sides of root-throne.png.
const roots: Point[][] = [
  [
    [725, 676],
    [651, 686],
    [573, 675],
    [534, 626],
    [488, 555],
    [433, 574],
    [426, 662],
    [495, 724],
    [519, 813],
    [491, 886],
    [396, 934],
    [290, 918],
    [176, 957],
    [74, 960],
  ],
  [
    [725, 676],
    [793, 680],
    [877, 668],
    [934, 644],
    [982, 593],
    [1064, 569],
    [1111, 622],
    [1111, 685],
    [1066, 733],
    [1055, 830],
    [1149, 866],
    [1242, 873],
    [1333, 939],
    [1423, 940],
  ],
  [
    [505, 706],
    [454, 617],
    [423, 560],
    [366, 517],
    [298, 446],
    [297, 389],
    [356, 319],
    [412, 283],
    [425, 235],
    [466, 199],
    [523, 213],
    [555, 238],
  ],
  [
    [1096, 714],
    [1155, 638],
    [1183, 572],
    [1191, 480],
    [1157, 422],
    [1082, 362],
    [1088, 297],
    [1171, 241],
    [1161, 167],
    [1123, 141],
    [1094, 152],
  ],
];
const leaf = 0xd0ecab,
  honey = 0xffcf7d,
  silver = 0xb3e8eb;

export function rememberedMarks(words: string[], index: number, f: number) {
  return words.slice(0, index + (f >= 1 ? 1 : 0)).filter((word) => /[!?:;,.]$/.test(word)).length;
}

/** Two wholly independent surfaces. The embroidery rises with the King
 * and disappears with him. The roots keep their light when he is gone. */
export class WoodKing {
  private robes?: Ink;
  private wood?: Ink;
  constructor(
    private scene: Phaser.Scene,
    private clearing: WoodClearing,
  ) {}

  seat(throne: Image, king?: Image) {
    this.wood = onPainting(this.scene, throne, "remembered-roots");
    if (king) this.robes = onPainting(this.scene, king, "royal-embroidery");
  }

  private relief(f: number, color: number, brightness = 1) {
    const g = this.wood;
    if (!g?.scene) return;
    g.clear();
    wash(g, 727, 698, 1270, 588, color, 0.48 * f * brightness);
    for (const [i, ridge] of roots.entries()) {
      const portion = i < 2 ? part(f * 1.4) : part((f - 0.34) / 0.66);
      trace(g, ridge, portion, color, i < 2 ? 9 : 6, 0.8 * brightness);
      for (let j = 0; j < ridge.length; j += 2) {
        const [x, y] = ridge[j];
        wash(g, x, y, 178, 171, color, 0.68 * brightness * part(portion * ridge.length - j));
      }
      // Tender leaves opening at the actual outermost twigs.
      if (i >= 2 && portion > 0.8) {
        const [x, y] = ridge[ridge.length - 1];
        const size = (portion - 0.8) * 5;
        g.fillStyle(color, 0.94 * brightness).fillEllipse(x, y, 32 * size, 15 * size);
        g.fillStyle(color, 0.75 * brightness).fillEllipse(x + 14, y + 7, 12 * size, 31 * size);
      }
    }
  }

  private embroidery(f: number, lights: number, color: number, power = 1) {
    const g = this.robes;
    if (!g?.scene) return;
    g.clear();
    for (const side of [left, right]) {
      const [x, y] = side[0];
      wash(g, x, y, 150, 135, color, 0.88 * part(f * 4) * power);
      trace(g, side, part(f * 1.6), color, 5, 0.86 * power);
    }
    const jewel = part(f * 3 - 0.7);
    wash(g, 187, 197, 157, 178, color, jewel * 0.77 * power);
    wash(g, 187, 197, 46, 44, 0xfff7cd, jewel * power);
    trace(g, crown, part((f - 0.55) / 0.45), color, 3, 0.6 * power);
    wash(g, 195, 46, 155, 119, honey, part((f - 0.76) / 0.24) * power);
    // Six painted leaves become a record of the six marks, one by one.
    for (const [i, [x, y]] of stole.entries()) {
      const a = part(lights - i) * power;
      if (!a) continue;
      wash(g, x, y, 59, 73, honey, a);
      g.fillStyle(0xfff3b2, a).fillEllipse(x, y, 11, 16);
    }
  }

  choice(f: number, bargain: boolean) {
    if (!f) {
      this.clearing.rest();
      this.wood?.clear();
      this.robes?.clear();
      return;
    }
    if (bargain) this.clearing.promise(f * 0.24);
    else this.clearing.grove(f);
    this.relief(0.21 * f, bargain ? leaf : honey);
    this.embroidery(0.51 * f, 0, bargain ? leaf : honey);
  }

  pledge(index: number, f: number) {
    const t = index + f;
    this.clearing.promise(0.24 + (0.76 * t) / 3);
    this.relief(0.21 + 0.79 * part(t), leaf);
    this.embroidery(0.51 + 0.49 * part((t - 1) * 0.5), 0, leaf);
  }

  challenge(bargain: boolean) {
    const color = bargain ? leaf : honey;
    if (bargain) this.clearing.promise(0.44);
    else this.clearing.grove(0.76);
    this.relief(bargain ? 1 : 0.53, color, 0.55);
    this.embroidery(0.7, 0, color, 0.68);
  }

  speak(words: string[], index: number, f: number, bargain: boolean) {
    const t = (index + f) / words.length;
    const marks = rememberedMarks(words, index, f);
    const color = bargain ? leaf : honey;
    this.relief(bargain ? 1 : 0.53 + 0.47 * t, color, 0.55 + 0.45 * t);
    this.embroidery(0.7 + 0.3 * t, marks, color, 0.69 + 0.31 * t);
    if (bargain) this.clearing.promise(0.44 + 0.56 * t);
    else this.clearing.grove(0.76 + 0.24 * t);
  }

  seal(t: number, bargain: boolean) {
    const answering = part((t * 11 - 6) / 5);
    this.clearing.seal(t, bargain);
    this.relief(1, answering > 0.5 ? silver : bargain ? leaf : honey, 1 - 0.34 * answering);
    this.embroidery(1, 6 * (1 - answering), answering > 0 ? silver : bargain ? leaf : honey);
  }
}
