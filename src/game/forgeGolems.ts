import type Phaser from "phaser";
import { hinge, onIron } from "./forgeMechanisms";
import { part, trace, wash } from "./paintingLight";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";

type Body = Phaser.GameObjects.Container;
type Sprite = Phaser.GameObjects.Image;
type Ink = Phaser.GameObjects.Graphics;

const amber = 0xffa44b;
const brass = 0xffda78;
const hot = 0xfff3b4;
const iron = 0x281c17;

function repaintWithSettings(scene: Phaser.Scene, surface: Body, draw: () => void): void {
  scene.events.on(PRESENTATION_CHANGED, draw);
  surface.once("destroy", () => scene.events.off(PRESENTATION_CHANGED, draw));
}

/** A lowercase prefix gets the golem's attention. Only the uppercase
 * part of a mixed command can light the keeper's mark on its breast. */
export function golemSteps(word: string, cursor: number) {
  const caps = word.search(/[A-Z]/);
  const nudge = caps === -1 ? word.length : caps;
  return {
    turn: nudge ? part(cursor / nudge) : 1,
    order: caps === -1 ? 0 : part((cursor - caps) / (word.length - caps)),
  };
}

export class Keeper {
  private readonly head: Sprite;
  private readonly eye: Ink;
  private readonly mark: Ink;
  private turn = 0;
  private order = 0;
  private rest = 0;

  constructor(
    private scene: Phaser.Scene,
    body: Body,
    sprite: Sprite,
    private facing = -1,
  ) {
    const plate = onIron(scene, body, sprite, "keeper", 554, 640);
    // Only the head pivots. Leave the shoulder springs and grounded body still.
    this.head = hinge(
      scene,
      plate,
      sprite,
      "keeper-head",
      554,
      640,
      [
        [144, 0],
        [391, 0],
        [391, 127],
        [361, 132],
        [334, 165],
        [309, 191],
        [176, 191],
        [162, 134],
      ],
      240,
      191,
    );
    this.eye = scene.add.graphics().setPosition(240, 191).setName("listening-eye");
    this.mark = scene.add.graphics().setName("keepers-sprig");
    plate.add([this.eye, this.mark]);
    repaintWithSettings(scene, plate, () => this.paint());
  }

  read(word: string, cursor: number): void {
    const { turn, order } = golemSteps(word, cursor);
    this.respond(turn, order);
  }

  respond(turn: number, order = 0, rest = 0): void {
    this.turn = turn;
    this.order = order;
    this.rest = rest;
    this.paint();
  }

  private paint(): void {
    if (!this.eye.active) return;
    const { turn, order, rest, facing } = this;
    const dim = reducedFlashes(this.scene);
    const angle = reducedMotion(this.scene) ? 0 : facing * (0.16 * turn * (1 - order) + 0.09 * rest);
    this.head.setRotation(angle);
    const eye = this.eye
      .clear()
      .setRotation(angle)
      .setAlpha(dim ? 0.57 + 0.43 * rest : 1);
    const g = this.mark.clear().setAlpha(dim ? 0.58 : 1);
    if (rest) {
      this.eye.fillStyle(iron, rest).fillCircle(26, -89, 27);
      this.eye.lineStyle(4, amber, 0.45 * rest).lineBetween(11, -89, 41, -89);
    }
    const look = turn * (1 - rest);
    if (look) {
      wash(eye, 26, -89, 196, 176, order ? brass : amber, 0.9 * look);
      eye.fillStyle(hot, look).fillCircle(26 + facing * 8 * look, -89, 13);
      trace(
        eye,
        [
          [-6, -4],
          [-10, -44],
          [-32, -63],
          [-35, -97],
          [-21, -114],
          [-22, -151],
        ],
        look,
        brass,
        6,
      );
    }
    const sprig = order * (1 - rest);
    if (!sprig) return;
    trace(
      g,
      [
        [229, 366],
        [229, 319],
        [229, 281],
        [229, 252],
      ],
      sprig,
      hot,
      6,
    );
    for (const x of [200, 260]) {
      trace(
        g,
        [
          [229, 317],
          [(229 + x) / 2, 297],
          [x, 284],
        ],
        (sprig - 0.25) / 0.75,
        brass,
        8,
      );
    }
    wash(g, 229, 304, 244, 256, brass, 0.74 * sprig);
    trace(
      g,
      [
        [230, 417],
        [282, 416],
        [316, 377],
        [323, 332],
        [348, 313],
        [348, 232],
        [322, 232],
        [308, 204],
        [254, 206],
      ],
      sprig,
      brass,
      5,
      0.66,
    );
    trace(
      g,
      [
        [230, 417],
        [191, 416],
        [162, 379],
        [153, 338],
        [133, 319],
        [131, 245],
        [154, 230],
        [160, 204],
        [213, 207],
      ],
      sprig,
      brass,
      5,
      0.66,
    );
  }
}

/** The three crown points, three working cogs and two lamps correspond to
 * the eight existing commands. Progress is absolute so a restored boss can
 * be drawn in a single frame without replaying any previous command. */
export function commandState(value: number) {
  const crown = [0, 1, 2].map(i => part(value - i));
  const cogs = [3, 4, 5].map(i => part(value - i));
  const lamps = [6, 7].map(i => part(value - i));
  return { crown, cogs, lamps, eye: part(value - 2) * (1 - lamps[1]) };
}

export class CommandGolem {
  private readonly face: Ink;
  private readonly shutters: Ink;
  private readonly wheels: Sprite[];
  private readonly bearings = [
    [126, 199, 35],
    [318, 289, 34],
    [507, 199, 35],
    [318, 384, 24],
  ] as const;
  private value = 0;

  constructor(
    private scene: Phaser.Scene,
    body: Body,
    sprite: Sprite,
  ) {
    const plate = onIron(scene, body, sprite, "command-golem", 640, 553);
    this.wheels = this.bearings.map(([x, y, r], i) => {
      // Turn only the circular face inside its painted socket.
      const key = "command-wheel-" + i;
      if (!scene.textures.exists(key)) {
        const texture = scene.textures.createCanvas(key, 2 * r, 2 * r);
        if (!texture) throw new Error("Could not prepare " + key);
        const ctx = texture.context;
        ctx.beginPath();
        ctx.arc(r, r, r, 0, 2 * Math.PI);
        ctx.clip();
        ctx.drawImage(
          sprite.texture.getSourceImage() as HTMLImageElement,
          x - r,
          y - r,
          2 * r,
          2 * r,
          0,
          0,
          2 * r,
          2 * r,
        );
        texture.refresh();
      }
      const wheel = scene.add.image(x, y, key).setName(key).setVisible(false);
      wheel.setTint(sprite.tintTopLeft, sprite.tintTopRight, sprite.tintBottomLeft, sprite.tintBottomRight);
      plate.add(wheel);
      return wheel;
    });
    this.face = scene.add.graphics().setName("brass-command");
    // Shutters cover light already present in the painting. They must
    // still go fully dark when the player dims added highlights.
    this.shutters = scene.add.graphics().setName("command-shutters");
    plate.add([this.face, this.shutters]);
    repaintWithSettings(scene, plate, () => this.show(this.value));
  }

  show(value: number): void {
    if (!this.face.active) return;
    this.value = value;
    const { crown, cogs, lamps, eye } = commandState(value);
    const g = this.face.clear().setAlpha(reducedFlashes(this.scene) ? 0.57 : 1);
    const shutters = this.shutters.clear();
    const moves = !reducedMotion(this.scene);
    for (const [i, x] of [248, 318, 388].entries()) {
      const f = crown[i],
        y = i === 1 ? 8 : 24;
      const start = x + (i - 1) * 4;
      trace(
        g,
        [
          [start, 109],
          [x, y + 29],
          [x, y],
        ],
        f,
        brass,
        6,
      );
      trace(
        g,
        [
          [x - 10, y + 29],
          [x, y + 8],
          [x + 10, y + 29],
        ],
        f * 2 - 1,
        hot,
        3,
      );
      wash(g, x, y + 30, 119, 144, brass, 0.85 * f);
    }
    trace(
      g,
      [
        [244, 114],
        [280, 110],
        [318, 110],
        [354, 110],
        [392, 114],
      ],
      value / 3,
      brass,
      4,
    );
    wash(g, 318, 148, 201, 138, brass, 0.72 * eye);
    g.fillStyle(hot, eye).fillEllipse(318, 148, 11, 32);
    g.lineStyle(5, hot, eye).strokeCircle(318, 148, 32);
    for (const [i, [x, y, r]] of this.bearings.entries()) {
      const f = cogs[i] ?? (lamps[0] + lamps[1]) / 2;
      const angle = f * (i % 2 ? -1.84 : 1.84);
      this.wheels[i].setVisible(moves && f > 0).setRotation(moves ? angle : 0);
      if (!f) continue;
      wash(g, x, y, r * 4.2, r * 4.2, brass, 0.68 * f);
      const line = Array.from({ length: 25 }, (_, j) => {
        const a = Math.PI * (j / 12 - 0.5) + (moves ? angle : 0);
        return [x + r * 0.67 * Math.cos(a), y + r * 0.67 * Math.sin(a)] as const;
      });
      trace(g, line, f, hot, 3);
      g.fillStyle(brass, 0.75 * f).fillCircle(x, y, r * 0.2);
    }
    for (const [i, x] of [25, 614].entries()) {
      const f = lamps[i];
      if (!f) continue;
      const side = i ? 1 : -1;
      trace(
        g,
        [
          [318, 384],
          [318 + side * 80, 343],
          [318 + side * 144, 261],
          [318 + side * 192, 201],
          [318 + side * 275, 234],
          [x, 243],
          [x, 310],
        ],
        part(f / 0.6),
        brass,
        4,
        0.78 * (1 - f),
      );
      // The lower-case half loads the mechanism, DOWN snuffs this lamp.
      const out = part((f - 0.6) / 0.4);
      wash(g, x, 337, 117, 126, amber, 0.92 * (f - out));
      shutters.fillStyle(iron, out).fillRoundedRect(x - 10, 315, 21, 36, 2);
      shutters.fillStyle(amber, 0.52 * out).fillEllipse(x, 347, 11, 3);
    }
    if (lamps[1]) {
      shutters.fillStyle(iron, lamps[1]).fillCircle(318, 148, 36);
      shutters.lineStyle(3, amber, 0.7 * lamps[1]).lineBetween(296, 148, 340, 148);
    }
  }
}
