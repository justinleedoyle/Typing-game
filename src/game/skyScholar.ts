import type Phaser from "phaser";
import { part, trace, wash } from "./paintingLight";
import { reducedFlashes, reducedMotion } from "./presentation";

type Point = readonly [number, number];
type Ink = Phaser.GameObjects.Graphics;

// The open ring inside the illustrated aureole starts at the left palm
// and ends at the right. Coordinates belong to scholar-spirit.png (640x623).
const arch: Point[] = Array.from({ length: 41 }, (_, i) => {
  const theta = -2.06 + (4.12 * i) / 40;
  return [328 + 124 * Math.sin(theta), 192 - 124 * Math.cos(theta)];
});
const pages: Point[][] = [
  [
    [88, 84],
    [117, 77],
    [141, 85],
    [167, 88],
  ],
  [
    [499, 62],
    [519, 74],
    [535, 85],
    [557, 98],
  ],
  [
    [36, 236],
    [50, 246],
    [64, 253],
    [77, 256],
  ],
  [
    [542, 293],
    [555, 298],
    [573, 301],
    [598, 300],
  ],
  [
    [84, 484],
    [111, 487],
    [137, 511],
    [164, 529],
  ],
  [
    [497, 543],
    [515, 531],
    [530, 513],
    [545, 497],
  ],
];

// The six loose pages in the illustration share a single canvas with the
// remaining figure. Keep each paper curl but leave the dotted halo in place.
const cutouts: Point[][] = [
  [
    [48, 34],
    [179, 35],
    [211, 111],
    [201, 127],
    [122, 130],
    [113, 154],
    [73, 155],
  ],
  [
    [458, 89],
    [494, 17],
    [519, 21],
    [569, 63],
    [604, 55],
    [604, 96],
    [563, 148],
    [539, 147],
    [502, 109],
  ],
  [
    [1, 189],
    [40, 186],
    [79, 220],
    [97, 219],
    [91, 251],
    [100, 292],
    [134, 282],
    [132, 316],
    [87, 323],
    [32, 298],
    [4, 296],
  ],
  [
    [530, 247],
    [598, 258],
    [603, 244],
    [638, 244],
    [638, 298],
    [612, 360],
    [586, 360],
    [548, 351],
    [516, 339],
    [511, 331],
    [532, 304],
  ],
  [
    [32, 438],
    [76, 439],
    [84, 465],
    [163, 473],
    [182, 528],
    [222, 527],
    [221, 560],
    [180, 569],
    [76, 554],
    [32, 483],
  ],
  [
    [457, 529],
    [480, 512],
    [505, 514],
    [537, 471],
    [598, 486],
    [594, 525],
    [563, 522],
    [533, 579],
    [482, 581],
    [457, 549],
  ],
];
const sheetKey = "sky-scholar-pages";
const frames = cutouts.map((outline) => {
  const xs = outline.map(([x]) => x),
    ys = outline.map(([, y]) => y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
});

function separateScrolls(scene: Phaser.Scene, sprite: Phaser.GameObjects.Image) {
  if (!scene.textures.exists(sheetKey)) {
    const sheet = scene.textures.createCanvas(sheetKey, 640, 920);
    if (!sheet) return false;
    const ctx = sheet.context;
    const image = sprite.texture.getSourceImage() as HTMLImageElement;
    ctx.drawImage(image, 0, 0);
    sheet.add("spirit", 0, 0, 0, 640, 623);
    for (const [i, outline] of cutouts.entries()) {
      const { x, y, w, h } = frames[i];
      const u = 2 + (i % 3) * 212,
        v = 626 + Math.floor(i / 3) * 146;
      ctx.save();
      ctx.beginPath();
      for (const [px, py] of outline) ctx.lineTo(px, py);
      ctx.closePath();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(u - x, v - y);
      ctx.beginPath();
      for (const [px, py] of outline) ctx.lineTo(px, py);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(image, 0, 0);
      ctx.restore();
      sheet.add("page-" + i, 0, u, v, w, h);
    }
    sheet.refresh();
  }
  sprite.setTexture(sheetKey, "spirit");
  return true;
}

// An elliptical path keeps the pages above the answer and away from the
// scholar's face. Each freshly inked page leans toward the reader in turn.
export function pageFlight(i: number, angle: number, writing: number, quiet: boolean) {
  const { cx, cy } = frames[i];
  if (quiet) return { x: cx - 320, y: cy - 311.5, rotation: 0, scale: 1 };
  const focus = Math.max(0, 1 - Math.abs(writing * 6 - i - 0.5) * 2);
  const start = Math.atan2((cy - 296) / 246, (cx - 323) / 267);
  const t = start + angle;
  return {
    x: 3 + Math.cos(t) * (267 + focus * 23),
    y: -15.5 + Math.sin(t) * (246 + focus * 8),
    rotation: Math.sin(t * 2 + i) * 0.12 + focus * (i % 2 ? -0.12 : 0.12),
    scale: 1 + focus * 0.14,
  };
}

export function inscribeRiddle(g: Ink, phase: 1 | 2 | 3, fraction: number, sheets?: Ink[]) {
  const f = part(fraction);
  const light = phase === 1 ? f : 1;
  g.clear();
  sheets?.forEach((page) => page.clear());
  if (!light) return;
  wash(g, 190, 256, 146, 124, 0xffefa1, light * 0.94);
  wash(g, 463, 256, 146, 124, 0xffefa1, light * 0.94);
  trace(g, arch, light, 0xffde82, 9, 0.66);
  trace(g, arch, light, 0xfff9ba, 3.5);
  for (let i = 0; i <= 20; i++) {
    const power = part(light * 21 - i);
    if (!power) break;
    const [x, y] = arch[i * 2];
    g.fillStyle(0xffffdd, power).fillCircle(x, y, 6);
  }
  if (phase === 1) return;
  const reading = phase === 2 ? f : 1;
  pages.forEach((path, i) => {
    const ink = part(reading * pages.length - i);
    if (!ink) return;
    const paper = sheets?.[i] ?? g;
    const [x, y] = path[1];
    wash(paper, x, y, 164, 144, 0xffe687, ink * 0.9);
    for (const dy of [-12, 0, 12]) {
      const marks = path.map(([a, b]): Point => [a, b + dy]);
      trace(paper, marks, ink, 0x802f17, 4, 0.95);
    }
    if (ink < 1) trace(paper, path, ink, 0xffffc8, 4, 0.94);
  });
  const blue = part((reading - 0.8) * 5);
  if (!blue) return;
  wash(g, 327, 145, 158, 95, 0x2f76cb, 0.92 * blue);
  for (const [x, d] of [
    [314, 1],
    [339, -1],
  ]) {
    wash(g, x, 147, 54, 46, 0x42aaff, blue);
    g.fillStyle(0x1c64bd, blue).fillEllipse(x, 147, 18, 14);
    trace(
      g,
      [
        [x - 5, 147 - d * 2],
        [x + 5, 147 + d * 2],
      ],
      1,
      0xbbfaff,
      5,
      blue,
    );
  }
}

// Keep the arrival tween on the outer container, so it cannot undo an
// answer or restore the wrong opacity after an edit in the last riddle.
export function scholarReading(scene: Phaser.Scene, actor: Phaser.GameObjects.Container) {
  const sprite = scene.add.image(0, 0, "scholar-spirit");
  const scale = 248 / sprite.height;
  const painted = scene.add.container(0, 0).setName("sky-scholar").setScale(scale);
  const ink = scene.add
    .graphics()
    .setName("scholar-ink")
    .setPosition(-sprite.width / 2, -sprite.height / 2);
  painted.add([sprite, ink]);
  actor.add(painted);
  const leaves = separateScrolls(scene, sprite)
    ? frames.map(({ cx, cy }, i) => {
        const page = scene.add.container(0, 0).setName("sky-leaf-" + i);
        const marks = scene.add.graphics().setName("sky-script").setPosition(-cx, -cy);
        page.add([scene.add.image(0, 0, sheetKey, "page-" + i), marks]);
        painted.add(page);
        return { page, marks };
      })
    : [];
  const layers = leaves.length ? leaves.map((leaf) => leaf.marks) : undefined;
  let firstReading = true;
  let writing = 0,
    target = 0,
    turn = 0,
    orbit = 0;
  const fly = (_time: number, dt: number) => {
    const quiet = reducedMotion(scene),
      step = Math.min(60, dt) * 0.001;
    if (!quiet) orbit += step * 0.18;
    turn += (target - turn) * (1 - Math.exp(-step * 9));
    const strength = reducedFlashes(scene) ? 0.72 : 1;
    ink.setAlpha(strength);
    for (const [i, { page, marks }] of leaves.entries()) {
      const pos = pageFlight(i, orbit + turn, writing, quiet);
      page.setPosition(pos.x, pos.y).setRotation(pos.rotation).setScale(pos.scale);
      marks.setAlpha(strength);
    }
  };
  if (leaves.length) {
    scene.events.on("postupdate", fly);
    painted.once("destroy", () => scene.events.off("postupdate", fly));
    fly(0, 0);
  }
  return (phase: 1 | 2 | 3, fraction: number) => {
    writing = phase === 1 ? 0 : phase === 2 ? part(fraction) : 1;
    target = ((phase - 1 + part(fraction)) * Math.PI) / 3;
    // An already answered riddle starts at rest on a resumed visit.
    if (firstReading && (phase > 1 || fraction === 1)) turn = target;
    firstReading = false;
    inscribeRiddle(ink, phase, fraction, layers);
    fly(0, 0);
    painted.setAlpha(phase === 3 ? 1 - 0.88 * part(fraction) : 1);
  };
}
