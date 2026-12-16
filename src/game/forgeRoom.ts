import type Phaser from "phaser";
import type { ForgeStep } from "./forgeCheckpoint";
import { Bellows, ConsoleLock, Valve, gauge, pump } from "./forgeMechanisms";
import { part, trace, wash } from "./paintingLight";
import { PRESENTATION_CHANGED, reducedFlashes, reducedMotion } from "./presentation";

type Body = Phaser.GameObjects.Container;
type Sprite = Phaser.GameObjects.Image;
const warm = 0xff9844;
const gold = 0xffce76;
const cool = 0x9bcbd4;

// The channel splits at the lower bolt and rejoins at the upper bearing.
// Sample the bend more finely than the straight runs of pipe.
const leftChannel = [
  [864, 624],
  [843, 608],
  [810, 576],
  [770, 534],
  [731, 493],
  [699, 456],
  [674, 421],
  [658, 390],
  [651, 357],
  [651, 324],
  [657, 296],
  [668, 273],
  [684, 254],
  [707, 240],
  [733, 232],
  [757, 231],
  [783, 235],
  [806, 244],
  [826, 258],
  [842, 278],
  [852, 298],
  [860, 318],
  [863, 338],
] as const;
const rightChannel = [
  [864, 624],
  [888, 613],
  [923, 583],
  [961, 546],
  [997, 509],
  [1031, 471],
  [1063, 430],
  [1085, 393],
  [1098, 353],
  [1100, 321],
  [1093, 292],
  [1081, 270],
  [1065, 252],
  [1042, 239],
  [1017, 232],
  [989, 229],
  [961, 232],
  [936, 240],
  [912, 254],
  [892, 272],
  [878, 293],
  [868, 316],
  [863, 338],
] as const;

/** A passage is measured in whole phrases plus the current accepted fraction.
 * The third name belongs to the makers, so it cannot start during the brass. */
export function foundryState(work: number, name: number, quiet: boolean, aided: boolean) {
  const breath = part(name);
  const brass = part(name - 1);
  const makers = part(name - 2);
  const heat = quiet
    ? -(0.66 * part(work) + 0.34 * part(work - 3))
    : aided
      ? 0.26 * part(work) + 0.32 * part(work - 1) + 0.42 * part(work - 3)
      : 0;
  return { breath, brass, makers, heat };
}

/** All points on the original 1672 x 941 heart, not the HUD. Only the
 * interior flywheels turn. The outer teeth, bearings and pipes stay fixed. */
function flywheel(scene: Phaser.Scene, parent: Body, x: number, y: number, r: number): Sprite {
  const key = "heart-wheel-" + x;
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, r * 2, r * 2);
    if (!texture) throw new Error("Unable to prepare a foundry wheel");
    const ctx = texture.context;
    ctx.beginPath();
    ctx.arc(r, r, r - 0.5, 0, 2 * Math.PI);
    ctx.clip();
    ctx.drawImage(
      scene.textures.get("forge-backdrop").getSourceImage() as HTMLImageElement,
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
  parent.add(wheel);
  return wheel;
}

export class ForgeRoom {
  private readonly surface: Body;
  private readonly fire: Phaser.GameObjects.Graphics;
  private readonly iron: Phaser.GameObjects.Graphics;
  private readonly hearth: Phaser.GameObjects.Graphics;
  private readonly dial: Phaser.GameObjects.Graphics;
  private readonly wheel: Sprite;
  private readonly pinion: Sprite;
  private first: string | null = null;
  private second: string | null = null;
  private work = 0;
  private name = 0;
  private naming = false;
  private memory = 0;
  private revisiting = false;
  private preview = false;
  bellows?: Bellows;
  valve?: Valve;
  lock?: ConsoleLock;

  constructor(private scene: Phaser.Scene) {
    const c = (this.surface = scene.add
      .container(0, 0)
      .setDepth(-30)
      .setScale(scene.scale.width / 1672, scene.scale.height / 941));
    this.fire = scene.add.graphics().setName("foundry-fire");
    c.add(this.fire);
    this.wheel = flywheel(scene, c, 758, 343, 52);
    this.pinion = flywheel(scene, c, 861, 226, 40);
    // Dark iron stays opaque under reduced flashes. Dim only the emitted light.
    this.dial = scene.add.graphics().setName("foundry-pressure");
    this.hearth = scene.add.graphics().setName("hearth-slots");
    this.iron = scene.add.graphics().setName("heart-of-the-forge");
    c.add([this.dial, this.hearth, this.iron]);
    const repaint = () => this.paint();
    scene.events.on(PRESENTATION_CHANGED, repaint);
    scene.events.once("shutdown", () => scene.events.off(PRESENTATION_CHANGED, repaint));
  }

  station(key: string, body: Body, art: Sprite): void {
    if (key === "forge-bellows-workstation") this.bellows = new Bellows(this.scene, body, art);
    if (key === "forge-valve-workstation") this.valve = new Valve(this.scene, body, art);
    if (key === "forge-command-console") this.lock = new ConsoleLock(this.scene, body, art);
  }

  restore(step: ForgeStep, first: string | null, second: string | null): void {
    if (
      [
        "arrival",
        "catwalk",
        "catwalk-answer",
        "gregor",
        "gregor-lesson",
        "tutorial-move",
        "tutorial-move-answer",
        "tutorial-command",
        "tutorial-command-answer",
        "tutorial-fight",
        "act2",
        "wave1",
        "forn-encounter",
        "wave2",
        "fork1",
      ].includes(step)
    )
      return;
    this.first = first;
    // A future choice from an older save must not darken the room before
    // the last reward. Waiting for Continue is still part of the encounter.
    this.second = [
      "fork2-reward",
      "companion-gate",
      "companion-answer",
      "true-name-intro",
      "true-name",
      "ending",
    ].includes(step)
      ? second
      : null;
    this.naming = ["true-name-intro", "true-name", "ending"].includes(step);
    this.work = step === "forn" || step === "cabal" ? 0 : 4;
    this.name = step === "ending" ? 3 : 0;
    this.paint();
  }

  operate(owner: string, value: number, preview = false): void {
    this.first = owner;
    this.work = value;
    this.preview = preview;
    this.paint();
  }

  settleGuards(second: string | null): void {
    this.second = second;
    this.paint();
  }

  engrave(value: number, second: string | null): void {
    this.naming = true;
    this.second = second;
    this.name = value;
    this.paint();
  }

  remember(f: number): void {
    this.revisiting = true;
    this.memory = f;
    this.paint();
  }

  private paint(): void {
    if (!this.surface.active) return;
    const dim = reducedFlashes(this.scene);
    const move = !reducedMotion(this.scene);
    const quiet = this.first === "cabal";
    const { heat, breath, brass, makers } = foundryState(this.work, this.name, quiet, this.first === "forn");
    const color = quiet ? cool : gold;
    const work = this.work;
    const returning = this.revisiting;
    // Revisit the working handle or a closed valve, never replay a gift.
    this.bellows?.work(this.first === "forn" ? (returning ? 3 + this.memory : work) : 0, this.preview);
    this.valve?.work(quiet ? work : 0, this.preview);
    const g = this.fire.clear().setAlpha(dim ? 0.54 : 1);
    const iron = this.iron.clear().setAlpha(dim ? 0.56 : 1);
    const hearth = this.hearth.clear();
    const dial = this.dial.clear();
    const turn = brass * 1.13 + makers * 0.54 + this.memory * 2.83;
    this.wheel.setVisible(move && !!turn).setRotation(turn);
    this.pinion.setVisible(move && !!turn).setRotation(-turn * 1.31);
    if (!work && !this.naming && !returning && !this.second) return;
    const air = pump(part(work)) * 0.45 + 0.6 * pump(part(work - 3)) + this.memory * 0.45 + pump(breath) * 0.58;
    const side = quiet ? 1 : -1;
    // Warm grates and the cast light directly beneath each painted opening.
    for (const [x, y] of [
      [276, 643],
      [544, 663],
      [1055, 660],
    ]) {
      wash(g, x, y, 260, 284, quiet ? 0x100e19 : warm, Math.abs(heat) * 0.74);
      wash(g, x, 744, 330, 48, color, Math.abs(heat) * 0.33);
    }
    if (heat || air) {
      wash(g, quiet ? 1173 : 188, quiet ? 522 : 258, quiet ? 292 : 210, 240, color, 0.44 * (Math.abs(heat) + air));
      wash(g, 864, 447, 464, 410, quiet ? 0x16151d : warm, 0.58 * Math.abs(heat));
      if (!this.preview)
        gauge(
          dial,
          979,
          375,
          23,
          heat * 1.32 + side * (brass * 0.65 + air * 0.7),
          color,
          0x987256,
          1,
          (0.31 + brass) * (dim ? 0.5 : 1),
        );
    }
    // Read the first phrase in three breaths. With the Heart gone, steam
    // from the relief pipe answers instead. The remaining cogs still turn.
    const emptied = this.second === "fought";
    if (!this.naming && !returning && !emptied) return;
    const breathIn = part(breath + this.memory);
    const glow = emptied ? 0 : breathIn;
    if (emptied) {
      hearth.fillStyle(0x271a17, 0.94).fillCircle(864, 448, 42);
      wash(hearth, 864, 448, 227, 225, 0x130e13, 0.96);
    }
    for (const [i, x] of [848, 864, 880].entries()) {
      const lit = part(glow * 3 - i);
      const top = i === 1 ? 425 : 428;
      const w = i === 1 ? 11 : 8;
      if (emptied || this.naming) {
        hearth
          .fillStyle(0x160f11, (emptied ? 1 : 0.72) * (1 - lit))
          .fillRoundedRect(x - w / 2, top, w, 469 - top, w / 2);
      }
      trace(
        iron,
        [
          [x, 465],
          [x, top + 4],
        ],
        lit,
        quiet ? 0xffc398 : 0xffefab,
        6,
        quiet ? 0.65 : 0.95,
      );
      wash(iron, x, 450, 69, 135, color, 0.44 * lit);
      const pressure = pump(part(breathIn * 3 - i));
      if (!pressure) continue;
      // Cast steam onto the plume already rising from the painted pipe.
      const lift = move ? pressure : 0.5;
      for (let j = 0; j < 7; j++) {
        const u = j / 6;
        const width = 31 + u * 87;
        wash(
          iron,
          1173 - 13 * u + Math.sin(u * 6) * 12 * u,
          544 - (55 + 53 * lift) * u,
          width,
          width * 0.81,
          emptied ? 0xaccedb : 0xffdfab,
          (emptied ? 0.65 : 0.39) * pressure * (1 - 0.56 * u),
        );
      }
    }
    wash(iron, 864, 448, 270, 288, quiet ? cool : warm, 0.44 * glow);
    const drive = part(brass + this.memory);
    for (const [x, y, r, start] of [
      [758, 343, 51, 0],
      [861, 226, 40, 0.4],
    ]) {
      const spin = part((drive - start) * 1.67);
      const a = x === 758 ? turn : -turn * 1.31;
      for (let i = 0; i < 6; i++) {
        const ray = (move ? a : 0) + (i * Math.PI) / 3;
        const u = Math.cos(ray),
          v = Math.sin(ray);
        trace(
          iron,
          [
            [x + 21 * u, y + 21 * v],
            [x + r * u, y + r * v],
          ],
          spin * 6 - i,
          color,
          2,
          0.66,
        );
      }
      wash(iron, x, y, 163, 155, color, 0.41 * spin);
    }
    trace(
      iron,
      [
        [812, 342],
        [845, 338],
        [863, 338],
      ],
      drive,
      color,
      3,
      0.63,
    );
    const f = part(makers + this.memory);
    for (const channel of [leftChannel, rightChannel]) {
      trace(iron, channel, f, color, 4, 0.47);
      trace(iron, channel, f, 0xffedac, 1.45, 0.72);
    }
    wash(iron, 863, 338, 174, 166, gold, 0.66 * part(4 * f - 3));
    wash(iron, 864, 624, 242, 167, color, 0.49 * f);
  }
}
