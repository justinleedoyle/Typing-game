// Compact brass-framed companion naming prompt. Appears briefly after a
// companion joins Wren's satchel so players can personalize their traveling
// friend — or simply press Enter / click "Keep" to move on immediately.

import Phaser from "phaser";
import { playChime } from "../../audio/chime";
import { playClack } from "../../audio/clack";
import { SERIF } from "../palette";
import type { SaveStore } from "../saveState";
import { cornerTicks, isNineSlicePlate, makeParchmentPlate, UI_CSS, UI_HEX, UI_TEXTURES } from "./uiTheme";

export interface CompanionNamePromptOptions {
  companionId: string;
  defaultName: string;
  promptText: string;
  onDone: (chosenName: string) => void;
}

const MAX_LEN = 16;

export function promptCompanionName(
  scene: Phaser.Scene,
  store: SaveStore,
  opts: CompanionNamePromptOptions,
): void {
  const cx = scene.scale.width / 2;
  const cy = scene.scale.height * 0.44;
  const w = 740;
  const h = 328;

  const existing = store.get().companionNames?.[opts.companionId] ?? "";
  let buffer = existing;
  let closed = false;

  const root = scene.add.container(cx, cy).setDepth(2400).setScrollFactor(0).setAlpha(0);
  const blocker = scene.add
    .rectangle(0, 0, scene.scale.width * 2, scene.scale.height * 2, 0x05050a, 0.52)
    .setInteractive();
  const shadow = scene.add.graphics();
  shadow.fillStyle(0x050408, 0.42);
  shadow.fillRoundedRect(-w / 2 + 8, -h / 2 + 12, w, h, 14);
  const bg = makeParchmentPlate(scene, w, h, { alpha: 0.99 });
  const usesPainted = isNineSlicePlate(bg);

  const heading = scene.add
    .text(0, -88, opts.promptText, {
      fontFamily: SERIF,
      fontSize: "25px",
      fontStyle: "italic",
      color: UI_CSS.ink,
      align: "center",
      wordWrap: { width: w - 120 },
    })
    .setOrigin(0.5);

  const fieldBg = scene.add.graphics();
  fieldBg.fillStyle(0x1f1712, 0.94);
  fieldBg.fillRoundedRect(-230, -34, 460, 60, 8);
  fieldBg.lineStyle(2, UI_HEX.brass, 0.88);
  fieldBg.strokeRoundedRect(-230, -34, 460, 60, 8);

  const valueText = scene.add
    .text(0, -4, buffer || opts.defaultName, {
      fontFamily: SERIF,
      fontSize: "30px",
      color: buffer ? UI_CSS.parchment : "#b5a68f",
      align: "center",
    })
    .setOrigin(0.5);

  const hint = scene.add
    .text(0, 48, `Enter to confirm · Escape to keep “${opts.defaultName}”`, {
      fontFamily: SERIF,
      fontSize: "17px",
      fontStyle: "italic",
      color: UI_CSS.inkSoft,
      align: "center",
    })
    .setOrigin(0.5);

  const makeActionBtn = (bx: number, bw: number, label: string, accent: boolean): Phaser.GameObjects.Container => {
    const c = scene.add.container(bx, 102);
    const btnBg = scene.add.graphics();
    const paint = (hover: boolean): void => {
      btnBg.clear();
      btnBg.fillStyle(hover ? 0x3b2d21 : accent ? 0x261c15 : 0x34291f, 0.98);
      btnBg.fillRoundedRect(-bw / 2, -21, bw, 42, 7);
      btnBg.lineStyle(1.8, hover ? 0xf2cf76 : UI_HEX.brass, hover ? 1 : 0.82);
      btnBg.strokeRoundedRect(-bw / 2, -21, bw, 42, 7);
    };
    paint(false);
    const txt = scene.add
      .text(0, 0, label, {
        fontFamily: SERIF,
        fontSize: "19px",
        color: accent ? "#f5d88e" : UI_CSS.parchment,
      })
      .setOrigin(0.5);
    const zone = scene.add.rectangle(0, 0, bw, 42, 0, 0).setInteractive({ useHandCursor: true });
    zone.on("pointerover", () => { paint(true); txt.setColor("#ffeab2"); });
    zone.on("pointerout", () => { paint(false); txt.setColor(accent ? "#f5d88e" : UI_CSS.parchment); });
    c.add([btnBg, txt, zone]);
    c.setData("hit", zone);
    return c;
  };

  const confirmContainer = makeActionBtn(-172, 220, "Confirm Name", true);
  const keepContainer = makeActionBtn(142, 310, `Keep “${opts.defaultName}”`, false);
  const confirmBtn = confirmContainer.getData("hit") as Phaser.GameObjects.Rectangle;
  const keepBtn = keepContainer.getData("hit") as Phaser.GameObjects.Rectangle;

  const children: Phaser.GameObjects.GameObject[] = [blocker, shadow, bg];
  if (!usesPainted) {
    children.push(cornerTicks(scene, w, h, { inset: 10, size: 14, width: 2 }));
  }
  if (scene.textures.exists(UI_TEXTURES.waxSeal)) {
    const seal = scene.add
      .image(w / 2 - 58, -h / 2 + 54, UI_TEXTURES.waxSeal)
      .setDisplaySize(54, 54)
      .setAlpha(0.92);
    children.push(seal);
  }
  children.push(heading, fieldBg, valueText, hint, confirmContainer, keepContainer);
  root.add(children);
  scene.tweens.add({ targets: root, alpha: 1, duration: 220, ease: "Sine.easeOut" });

  const render = (): void => {
    valueText.setText(buffer.length > 0 ? `${buffer}_` : opts.defaultName);
    valueText.setColor(buffer.length > 0 ? UI_CSS.parchment : "#b5a68f");
  };

  const finish = (keepDefault: boolean): void => {
    if (closed) return;
    closed = true;
    window.removeEventListener("keydown", onKey, true);
    const chosen = keepDefault ? "" : buffer.trim();
    store.update((s) => {
      if (!s.companionNames) s.companionNames = {};
      if (chosen) s.companionNames[opts.companionId] = chosen;
      else delete s.companionNames[opts.companionId];
    });
    playChime();
    scene.tweens.add({
      targets: root,
      alpha: 0,
      duration: 180,
      onComplete: () => {
        root.destroy();
        opts.onDone(chosen || opts.defaultName);
      },
    });
  };

  const onKey = (ev: KeyboardEvent): void => {
    if (closed) return;
    ev.stopPropagation();
    if (ev.key === "Enter") {
      ev.preventDefault();
      finish(false);
      return;
    }
    if (ev.key === "Escape") {
      ev.preventDefault();
      finish(true);
      return;
    }
    if (ev.key === "Backspace") {
      ev.preventDefault();
      buffer = buffer.slice(0, -1);
      playClack();
      render();
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.key.length === 1 && /^[a-zA-Z0-9 '\-]$/.test(ev.key) && buffer.length < MAX_LEN) {
      ev.preventDefault();
      buffer += ev.key;
      playClack();
      render();
    }
  };

  confirmBtn.on("pointerdown", () => finish(false));
  keepBtn.on("pointerdown", () => finish(true));
  window.addEventListener("keydown", onKey, true);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    if (!closed) {
      closed = true;
      window.removeEventListener("keydown", onKey, true);
      if (root.active) root.destroy();
    }
  });
}
