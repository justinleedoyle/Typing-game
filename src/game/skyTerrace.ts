import type Phaser from "phaser";
import { part, trace, wash } from "./paintingLight";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";

// Brass cages and paper votives in the original 1672 × 941 illustration.
// In order from the sunset to the flag. The two larger lamps have their own hooks.
export const terraceLights = [
  { x: 460, y: 267, width: 26, height: 44 },
  { x: 528, y: 336, width: 20, height: 30 },
  { x: 593, y: 341, width: 14, height: 25 },
  { x: 717, y: 344, width: 14, height: 25 },
  { x: 766, y: 337, width: 18, height: 30 },
  { x: 817, y: 316, width: 14, height: 25 },
  { x: 904, y: 329, width: 20, height: 34 },
  { x: 947, y: 328, width: 14, height: 26 },
  { x: 992, y: 335, width: 18, height: 32 },
  { x: 1023, y: 330, width: 14, height: 25 },
  { x: 1130, y: 321, width: 18, height: 32 },
  { x: 1190, y: 316, width: 28, height: 44 },
  { x: 1314, y: 309, width: 24, height: 40 },
  { x: 1424, y: 233, width: 48, height: 78 },
  { x: 1438, y: 331, width: 28, height: 42 },
] as const;

/** Each word on a return visit belongs to a real lamp, clear of the flame. */
export function memoryWick(index: number, count: number) {
  return Math.round(11 * part(index / Math.max(1, count - 1)));
}

type Ink = Phaser.GameObjects.Graphics;
type Body = Phaser.GameObjects.Container;
type Sprite = Phaser.GameObjects.Image;
const amber = 0xffbc54;
const gold = 0xffe59a;
const pearl = 0xffffd6;

// Light already in the painting stays put. These are the additional reflections
// cast by Wren's reply. The leading wick is hotter than the lamps left behind.
export function wick(fraction: number, index: number) {
  const t = part(fraction) * terraceLights.length - index;
  return { heat: part(t), tip: part(1 - Math.abs(t - 1) / 1.45) * part(t) };
}

// The foreground is fixed. A second copy of the original cloudbank moves
// behind its openings. Every post, cord, boot and label stays in register.
// Gradients soften the joins in open sky. No image pixels are read per key.
function distantSky(scene: Phaser.Scene) {
  const key = "sky-island-foreground";
  if (!scene.textures.exists(key)) {
    const layer = scene.textures.createCanvas(key, 1672, 941);
    if (!layer) return;
    const ctx = layer.context;
    const art = scene.textures.get("sky-island-backdrop").getSourceImage() as HTMLImageElement;
    ctx.drawImage(art, 0, 0, 1672, 941);
    ctx.globalCompositeOperation = "destination-out";
    // Points stay inside the negative space around the windward parapet,
    // distant valley, horizon and the far right side of the pennant.
    // The sun and horizon are distant. Only the nearer mist, lower valley
    // and outlying islands move. Leave room for 68px of parallax above each
    // opening so the fixed cliffs can never reappear in the moving layer.
    const openings = [
      [
        [-80, 452],
        [274, 452],
        [219, 478],
        [165, 488],
        [152, 581],
        [113, 608],
        [147, 709],
        [237, 817],
        [304, 868],
        [308, 1000],
        [-80, 1000],
      ],
      [
        [1740, 400],
        [1662, 425],
        [1633, 554],
        [1619, 669],
        [1566, 747],
        [1450, 823],
        [1415, 1000],
        [1740, 1000],
      ],
    ];
    for (const points of openings) {
      ctx.beginPath();
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      const fade = ctx.createLinearGradient(0, 451, 0, 610);
      fade.addColorStop(0, "rgba(0,0,0,0)");
      fade.addColorStop(1, "#000");
      ctx.fillStyle = fade;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.globalCompositeOperation = "source-over";
      ctx.lineJoin = "round";
      const artPattern = ctx.createPattern(art, "no-repeat");
      if (artPattern) {
        ctx.strokeStyle = artPattern;
        for (let width = 78; width >= 2; width -= 4) {
          ctx.globalAlpha = 1 / (width / 4 + 0.5);
          ctx.lineWidth = width;
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    ctx.globalCompositeOperation = "source-over";
    layer.refresh();
  }
  return scene.add.image(0, 0, key).setOrigin(0).setDepth(-99).setDisplaySize(scene.scale.width, scene.scale.height);
}

/** The rail, red sunset and edge of the island are all in the same painting.
 * Keep separate layers for a passing reflection and a persistent change of air. */
export class SkyTerrace {
  private readonly reflections: Ink[];
  private readonly sun: Ink;
  private readonly flank: Ink;
  private readonly warmth: Ink;
  private readonly scene: Phaser.Scene;
  private readonly backdrop: Sprite;
  private front?: Sprite;
  private height = 0;
  private lampLevels = terraceLights.map(() => 0);
  private lift?: Phaser.Tweens.Tween;

  constructor(scene: Phaser.Scene, backdrop: Sprite) {
    this.scene = scene;
    this.backdrop = backdrop;
    const bed = scene.add
      .container(0, 0)
      .setDepth(-98)
      .setScale(scene.scale.width / 1672, scene.scale.height / 941);
    const ink = (x: number, y: number, name: string) => {
      const g = scene.add.graphics().setName(name).setPosition(x, y).setAlpha(0);
      bed.add(g);
      return g;
    };
    this.sun = ink(0, 0, "sky-sunrise");
    wash(this.sun, 284, 368, 790, 520, gold, 0.44);
    wash(this.sun, 793, 267, 1220, 447, amber, 0.21);
    wash(this.sun, 736, 534, 850, 240, gold, 0.3);
    this.flank = ink(0, 0, "sky-windward");
    for (const [x, y, w] of [
      [342, 805, 925],
      [971, 896, 1320],
      [1578, 800, 700],
    ]) {
      wash(this.flank, x, y, w, 302, 0xffdcab, 0.41);
    }
    this.warmth = ink(0, 0, "beacon-reflection");
    wash(this.warmth, 1306, 467, 398, 302, amber, 0.56);
    wash(this.warmth, 1258, 609, 473, 100, gold, 0.48);
    wash(this.warmth, 1429, 427, 217, 210, amber, 0.43);
    this.reflections = terraceLights.map(({ x, y, width, height }, i) => {
      const g = ink(x, y, "terrace-wick-" + i);
      const r = Math.max(width, 22);
      wash(g, 0, 0, 6.6 * r, 5.6 * r, amber, 0.77);
      wash(g, 0, 0, r * 2, height * 1.45, gold, 0.78);
      wash(g, 0, 1, width * 0.91, height * 0.81, pearl, 0.97);
      // Small, elongated patches on the paving underneath the string.
      const floorY = 449 + Math.abs(x - 835) * 0.041;
      wash(g, -13, floorY - y, 6 * r, r * 0.99, gold, 0.42);
      return g;
    });
    const refresh = () => {
      this.updateLamps();
      this.rise(this.height, false);
    };
    scene.events.on(PRESENTATION_CHANGED, refresh);
    bed.once("destroy", () => {
      scene.events.off(PRESENTATION_CHANGED, refresh);
      this.lift?.stop();
    });
  }

  lamps(fraction: number, base = 0) {
    this.lampLevels = terraceLights.map((_, i) => {
      const { heat, tip } = wick(fraction, i);
      return base + (1 - base) * (0.7 * heat + 0.3 * tip);
    });
    this.updateLamps();
  }

  private baseline = 0;
  rest(kind: boolean) {
    this.baseline = kind ? 0.6 : 0.16;
    this.lampLevels.fill(this.baseline);
    this.updateLamps();
  }

  memory(index: number, count: number, f: number) {
    const active = memoryWick(index, count);
    this.lampLevels = terraceLights.map((_, i) => {
      if (i === active) return 0.72 + 0.28 * f;
      if (i < active) return Math.max(this.baseline, 0.53);
      return this.baseline * 0.48;
    });
    this.updateLamps();
    this.sun.setAlpha((reducedFlashes(this.scene) ? 0.6 : 1) * (0.68 + (0.32 * (index + f)) / count));
  }

  private updateLamps() {
    const max = reducedFlashes(this.scene) ? 0.62 : 1;
    this.reflections.forEach((g, i) => g.setAlpha(max * this.lampLevels[i]));
  }

  /** Each spirit returns light to the lantern where it was first seen. */
  returnLight(right: boolean, fraction: number) {
    this.lampLevels[right ? 9 : 2] = part(fraction);
    this.updateLamps();
  }

  beacon(fraction: number) {
    this.warmth.setAlpha(part(fraction) * (reducedFlashes(this.scene) ? 0.62 : 1));
  }

  /** The first sentence remembers the lamps, then the valley drops away. */
  name(cursor: number, split: number, length: number, bright: boolean) {
    const f = part((cursor - split) / (length - split));
    this.lamps(cursor / split, this.baseline);
    this.beacon((bright ? 0.37 : 0) + 0.4 * part(cursor / split));
    this.rise(0.76 * f);
  }

  /** The flare only belongs to a newly signed passage. An empty, stolen
   * brazier catches reflected light without growing a second flame. */
  summit(bright: boolean, kind: boolean, live: boolean) {
    const rest = () => {
      this.beacon(bright ? 0.43 : 0);
      this.rest(kind);
    };
    this.rise(1, live, 900);
    if (!live || reducedFlashes(this.scene) || reducedMotion(this.scene)) {
      rest();
      return;
    }
    const flash = { strength: 0 };
    this.scene.tweens.add({
      targets: flash,
      strength: 1,
      duration: 800,
      ease: "Sine.easeInOut",
      onUpdate: () => this.beacon((bright ? 0.42 : 0) + 0.96 * Math.sin(flash.strength * Math.PI)),
      onComplete: rest,
    });
  }

  private rise(height: number, animated = true, duration = 190) {
    this.height = height;
    this.lift?.stop();
    const quiet = reducedMotion(this.scene);
    const value = quiet ? 0 : height;
    // Allocate the matte only on the first ascent. The sky plate starts
    // behind solid paint at the top, even at the highest point.
    if (value > 0 && !this.front) this.front = distantSky(this.scene);
    const y = this.front ? (value * 68 * this.scene.scale.height) / 941 : 0;
    this.sun.setAlpha(height * (reducedFlashes(this.scene) ? 0.6 : 1));
    this.flank.setAlpha(height * 0.85);
    if (!animated || quiet || this.backdrop.y === y) {
      this.backdrop.y = y;
      return;
    }
    this.lift = this.scene.tweens.add({ targets: this.backdrop, y, duration, ease: "Sine.easeOut" });
  }
}

// Top planes in traversal-stones.png, in source pixels, following the pale
// mineral seams. The paving never floats or moves with Wren.
const stones = [
  [
    [57, 378],
    [133, 345],
    [192, 326],
    [250, 329],
  ],
  [
    [327, 461],
    [394, 433],
    [479, 407],
    [555, 411],
  ],
  [
    [706, 478],
    [772, 453],
    [866, 420],
    [934, 421],
  ],
  [
    [1139, 513],
    [1235, 478],
    [1290, 475],
    [1367, 478],
  ],
  [
    [1501, 466],
    [1570, 450],
    [1661, 418],
    [1712, 423],
  ],
] as const;

export function stoneLight(scene: Phaser.Scene, body: Body, painting: Sprite, fromRight: boolean) {
  const ink = scene.add.graphics().setName("sunlit-stone");
  body.add(ink);
  ink
    .setPosition(
      painting.x - painting.displayOriginX * painting.scaleX,
      painting.y - painting.displayOriginY * painting.scaleY,
    )
    .setScale(painting.scaleX);
  return (f: number) => {
    ink.clear().setAlpha(reducedFlashes(scene) ? 0.59 : 1);
    stones.forEach((ridge, i) => {
      const light = part(f * 5 - (fromRight ? 4 - i : i));
      if (!light) return;
      const [x, y] = ridge[2];
      wash(ink, x, y + 34, 311, 96, amber, 0.67 * light);
      trace(ink, ridge, light, pearl, 8, 0.87);
    });
  };
}

export type PathBeat = "balance" | "lantern" | "stepping";
export function pathContact(beat: PathBeat, f: number, finishX: number, finishY: number) {
  if (beat === "lantern") {
    const approach = part((f * 7) / 3);
    return { x: finishX - 156 * (1 - approach), y: finishY + 70 * (1 - approach), angle: 0, reach: approach === 1 };
  }
  // The entrance comes in from the right. Lean into the wind, then recover.
  if (beat === "balance") {
    return {
      x: finishX + 76 * (1 - f),
      y: finishY + 4 * (1 - f) - 9 * Math.sin(Math.PI * f),
      angle: Math.sin(f * 3 * Math.PI) * (1 - f) * 5.4,
      reach: false,
    };
  }
  // Three shallow rises between the visible treads.
  return {
    x: finishX - 230 * (1 - f),
    y: finishY - 64 * (1 - f) - 9 * Math.abs(Math.sin(f * 3 * Math.PI)),
    angle: Math.sin(f * Math.PI * 4) * 1.3,
    reach: false,
  };
}
