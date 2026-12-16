import type Phaser from "phaser";
import { applySceneActorLighting } from "./actorLighting";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";
import { part, trace, wash } from "./paintingLight";

type Body = Phaser.GameObjects.Container;
type Sprite = Phaser.GameObjects.Image;
type Ink = Phaser.GameObjects.Graphics;

const flame = 0xff8c36;
const brass = 0xffcd76;
const steel = 0x94c4c6;

/** Local coordinates on the painting, always below the player and the words.
 * A trimmed workstation and a golem have different origins. */
export function onIron(scene: Phaser.Scene, parent: Body, sprite: Sprite, name: string, w: number, h: number) {
  const surface = scene.add
    .container(sprite.x - sprite.displayOriginX * sprite.scaleX, sprite.y - sprite.displayOriginY * sprite.scaleY)
    .setScale(sprite.displayWidth / w, sprite.displayHeight / h)
    .setName(name);
  parent.add(surface);
  return surface;
}

/** Separate a hinged piece once from its original illustration. The stationary
 * layer keeps its exact frame, feet, and lighting, even at full travel. */
export function hinge(
  scene: Phaser.Scene,
  surface: Body,
  base: Sprite,
  key: string,
  width: number,
  height: number,
  outline: number[][],
  x: number,
  y: number,
) {
  const still = key + "-fixed";
  if (!scene.textures.exists(still)) {
    const raw = base.texture.getSourceImage() as HTMLImageElement | HTMLCanvasElement;
    const rest = scene.textures.createCanvas(still, raw.width, raw.height);
    const part = scene.textures.createCanvas(key, raw.width, raw.height);
    if (!rest || !part) throw new Error("Could not prepare " + key);
    for (const texture of [rest, part]) {
      const ctx = texture.context;
      ctx.save();
      ctx.drawImage(raw, 0, 0);
      ctx.scale(raw.width / width, raw.height / height);
      ctx.beginPath();
      outline.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.globalCompositeOperation = texture === rest ? "destination-out" : "destination-in";
      ctx.fill();
      ctx.restore();
      texture.refresh();
    }
  }
  base.setTexture(still);
  const piece = scene.add
    .image(x, y, key)
    .setName(key)
    .setOrigin(x / width, y / height)
    .setDisplaySize(width, height);
  applySceneActorLighting(scene, piece);
  surface.add(piece);
  return piece;
}

/** The pressure gauge face is stationary. The old pointer is removed from
 * a small patch of the dial, leaving the ticks, bezel and fittings intact. */
export function gauge(
  g: Ink,
  x: number,
  y: number,
  r: number,
  angle: number,
  color: number,
  face: number,
  sx = 1,
  light = 1,
): void {
  g.fillStyle(face, 0.98).fillEllipse(x, y, r * 1.79 * sx, r * 1.79, 30);
  wash(g, x, y, r * 2.1, r * 2.15, color, 0.31 * light);
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.52;
    const dx = Math.sin(a) * r * sx,
      dy = -Math.cos(a) * r;
    g.lineStyle(1.6, 0x291409, 0.86).lineBetween(x + dx * 0.74, y + dy * 0.74, x + dx * 0.9, y + dy * 0.9);
  }
  const dx = Math.sin(angle) * r * sx,
    dy = -Math.cos(angle) * r;
  g.lineStyle(3.6, 0x180e09, 1).lineBetween(x - dx * 0.16, y - dy * 0.16, x + dx * 0.88, y + dy * 0.88);
  g.lineStyle(1.4, color, 0.85).lineBetween(x, y + 2, x + dx * 0.81, y + dy * 0.81 + 2);
  g.fillStyle(0x341708, 1).fillCircle(x, y, r * 0.155);
  g.fillStyle(color, 0.78).fillCircle(x, y, r * 0.069);
}

/** Angle of the working stroke. The chamber takes air, pushes it through
 * the nozzle and returns to rest ready for the next phrase. */
export function pump(f: number): number {
  return f <= 0 || f >= 1 ? 0 : Math.pow(Math.sin(f * Math.PI), 1.4);
}

export class Bellows {
  private readonly glow: Ink;
  private readonly lever: Sprite;

  constructor(
    private scene: Phaser.Scene,
    body: Body,
    art: Sprite,
  ) {
    const surface = onIron(scene, body, art, "smiths-bellows", 717, 458);
    this.lever = hinge(
      scene,
      surface,
      art,
      "forge-pump-handle",
      717,
      458,
      [
        [0, 0],
        [148, 0],
        [163, 67],
        [163, 90],
        [186, 147],
        [176, 153],
        [157, 151],
        [139, 147],
        [104, 70],
        [66, 74],
        [0, 47],
      ],
      165,
      170,
    );
    this.glow = scene.add.graphics().setName("leather-stitches");
    surface.add(this.glow);
  }

  /** One unit per finished phrase. No tween queue or repeating emitters. */
  work(amount: number, preview = false): void {
    if (!this.glow.active) return;
    const stroke = part(amount),
      seal = part(amount - 1),
      breath = part(amount - 3);
    const g = this.glow.clear().setAlpha(reducedFlashes(this.scene) ? 0.5 : 1);
    const drive = reducedMotion(this.scene) || preview ? 0 : pump(stroke) + pump(breath) * 0.45;
    this.lever.setRotation(-0.235 * drive);
    if (!amount) return;
    wash(g, 70 - 31 * drive, 39 + 28 * drive, 246, 151, brass, 0.5 * part(stroke * 5));
    const draft = 0.28 * stroke + 0.49 * pump(stroke) + 0.38 * breath;
    // The folds catch light from the nozzle side as the pressure builds.
    for (const [x, y] of [
      [225, 154],
      [219, 207],
      [213, 263],
      [222, 304],
    ]) {
      trace(
        g,
        [
          [x, y],
          [347, y + 31],
          [458, y + 42],
          [510, y + 41],
        ],
        stroke,
        flame,
        3,
        draft * 0.57,
      );
    }
    wash(g, 695, 272, 265, 178, flame, draft);
    wash(g, 711, 275, 44, 72, brass, draft);
    const seam = [
      [380, 332],
      [383, 315],
      [359, 289],
      [354, 249],
      [378, 217],
      [379, 198],
      [403, 176],
    ] as const;
    trace(g, seam, seal, flame, 4.7, 0.78);
    const stitches = [
      [378, 330],
      [381, 316],
      [363, 296],
      [357, 280],
      [352, 263],
      [353, 246],
      [368, 230],
      [376, 216],
      [379, 197],
      [393, 185],
    ];
    for (const [i, [x, y]] of stitches.entries()) {
      const done = part(seal * stitches.length - i);
      trace(
        g,
        [
          [x - 7, y + 3],
          [x + 8, y - 3],
        ],
        done,
        brass,
        4.4,
        0.95,
      );
      if (done && i === Math.ceil(seal * stitches.length) - 1) wash(g, x, y, 141, 141, brass, 0.73);
    }
    wash(g, 365, 257, 249, 235, flame, 0.32 * seal);
    wash(g, 450, 383, 736, 132, flame, 0.41 * breath);
  }
}

/** The valve is painted obliquely. Turn a circular crop of its spokes inside
 * an elliptical housing, so the shaft and the big iron foot never wobble. */
export class Valve {
  private readonly wheel: Sprite;
  private readonly ink: Ink;
  private readonly dial: Ink;
  constructor(
    private scene: Phaser.Scene,
    body: Body,
    art: Sprite,
  ) {
    const surface = onIron(scene, body, art, "apprentice-valve", 599, 582);
    const key = "forge-valve-spokes";
    if (!scene.textures.exists(key)) {
      const texture = scene.textures.createCanvas(key, 432, 432);
      if (!texture) throw new Error("Could not prepare the valve");
      const ctx = texture.context;
      const raw = art.texture.getSourceImage() as HTMLCanvasElement;
      ctx.save();
      ctx.beginPath();
      ctx.arc(216, 216, 216, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#170f0a";
      ctx.fillRect(0, 0, 432, 432);
      const sx = raw.width / 599,
        sy = raw.height / 582;
      ctx.drawImage(raw, 61 * sx, 126 * sy, 172 * sx, 220 * sy, 0, 0, 432, 432);
      ctx.restore();
      texture.refresh();
    }
    const hub = scene.add.container(147, 236).setScale(86 / 110, 1);
    this.wheel = scene.add.image(0, 0, key).setName(key).setDisplaySize(220, 220);
    applySceneActorLighting(scene, this.wheel);
    hub.add(this.wheel);
    this.ink = scene.add.graphics().setName("pressure-dial");
    this.dial = scene.add.graphics().setName("valve-needle");
    surface.add([hub, this.ink, this.dial]);
    this.work(0);
  }

  work(amount: number, preview = false): void {
    if (!this.ink.active) return;
    const dim = reducedFlashes(this.scene);
    const g = this.ink.clear().setAlpha(dim ? 0.54 : 1);
    this.dial.clear();
    const f = part(amount);
    const drop = part(amount - 3);
    const spin = !preview && !reducedMotion(this.scene);
    this.wheel.setVisible(f > 0 && spin).setRotation(spin ? f * 2.54 : 0);
    if (!f) return;
    wash(g, 143, 235, 308, 339, brass, 0.21 * f + 0.52 * pump(f));
    // A bright rim stud gives even a small touch-screen turn a clear direction.
    const angle = f * 2.54 - 2.54;
    const sx = 147 + Math.cos(angle) * 78,
      sy = 236 + Math.sin(angle) * 102;
    wash(g, sx, sy, 95, 96, brass, 0.73);
    g.fillStyle(brass, 0.88).fillCircle(sx, sy, 6);
    trace(
      g,
      [
        [145, 233],
        [232, 215],
        [304, 215],
        [344, 235],
      ],
      f * 1.8,
      brass,
      3,
      0.57,
    );
    gauge(this.dial, 385, 236, 42, -0.7 + f * 2.24 - drop * 0.51, steel, 0xbf9f77, 0.78, dim ? f * .5 : f);
    trace(
      g,
      [
        [305, 180],
        [308, 102],
        [323, 86],
        [401, 83],
        [483, 105],
        [524, 136],
        [589, 146],
      ],
      f,
      steel,
      4,
      0.72,
    );
    wash(g, 559, 149, 168, 159, steel, 0.57 * f);
    wash(g, 269, 388, 441, 123, steel, 0.36 * drop);
  }
}

/** The left lever answers STAND. DOWN catches the other side of the lock. */
export class ConsoleLock {
  private readonly face: Ink;
  private fraction = 0;
  private preview = false;
  constructor(
    private scene: Phaser.Scene,
    body: Body,
    art: Sprite,
  ) {
    const surface = onIron(scene, body, art, "command-lock", 639, 470);
    this.face = scene.add.graphics().setName("command-tumblers");
    surface.add(this.face);
    const refresh = () => this.turn(this.fraction, this.preview);
    scene.events.on(PRESENTATION_CHANGED, refresh);
    surface.once("destroy", () => scene.events.off(PRESENTATION_CHANGED, refresh));
  }
  turn(f: number, preview = false): void {
    if (!this.face.active) return;
    this.fraction = f;
    this.preview = preview;
    const g = this.face.clear().setAlpha(reducedFlashes(this.scene) ? 0.54 : 1);
    if (!f) return;
    const travel = preview ? f * 0.19 : 0.19 + 0.81 * f;
    wash(g, 309, 121, 294, 282, brass, 0.58 * travel);
    for (const [i, [x, y, hx, hy]] of [
      [150, 61, 170, 121],
      [457, 105, 438, 158],
    ].entries()) {
      const lock = preview ? 0 : part(i ? (f - 0.6) * 2.5 : f * 2);
      wash(g, x, y, 155, 175, brass, 0.32 * travel + 0.48 * lock);
      trace(
        g,
        [
          [x, y],
          [hx, hy],
          [hx - 8, hy + 44],
        ],
        lock,
        brass,
        7,
      );
      trace(
        g,
        [
          [i ? 417 : 211, i ? 215 : 185],
          [i ? 380 : 267, i ? 209 : 192],
          [312, 195],
        ],
        lock,
        brass,
        4,
      );
      if (lock === 1) wash(g, hx, hy + 45, 78, 86, brass, 0.87);
    }
    for (let i = 0; i < 16 * travel; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 8;
      const x = 309 + Math.cos(a) * 67,
        y = 122 + Math.sin(a) * 64;
      g.fillStyle(brass, 0.87 * part(16 * travel - i)).fillCircle(x, y, 5.5);
    }
    const open = part((f - 0.65) / 0.35);
    if (open && !preview) {
      g.fillStyle(brass, open * 0.84).fillEllipse(308, 110, 32, 29);
      trace(
        g,
        [
          [308, 112],
          [298, 150],
        ],
        open,
        brass,
        17,
      );
      wash(g, 306, 128, 148, 142, brass, 0.8 * open);
    }
  }
}
