// Compact brass-framed companion naming prompt. Appears briefly after a
// companion joins Wren's satchel so players can personalize their traveling
// friend — or simply press Enter / click "Keep" to move on immediately.

import Phaser from "phaser";
import { playChime } from "../../audio/chime";
import { playClack } from "../../audio/clack";
import { SERIF } from "../palette";
import type { SaveStore } from "../saveState";
import { cornerTicks, UI_CSS, UI_HEX } from "./uiTheme";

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
  const w = 620;
  const h = 236;

  const existing = store.get().companionNames?.[opts.companionId] ?? "";
  let buffer = existing;
  let closed = false;

  const root = scene.add.container(cx, cy).setDepth(1150).setAlpha(0);
  const blocker = scene.add
    .rectangle(0, 0, scene.scale.width * 2, scene.scale.height * 2, 0x05050a, 0.35)
    .setInteractive();
  const bg = scene.add.graphics();
  bg.fillStyle(UI_HEX.panel, 0.96);
  bg.fillRoundedRect(-w / 2, -h / 2, w, h, 12);
  bg.lineStyle(2, UI_HEX.brass, 0.92);
  bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 12);
  const corners = cornerTicks(scene, w, h, { inset: 8, size: 12, width: 2 });

  const heading = scene.add
    .text(0, -72, opts.promptText, {
      fontFamily: SERIF,
      fontSize: "24px",
      fontStyle: "italic",
      color: UI_CSS.parchment,
      align: "center",
      wordWrap: { width: w - 64 },
    })
    .setOrigin(0.5);

  const fieldBg = scene.add.graphics();
  fieldBg.fillStyle(0x161217, 0.9);
  fieldBg.fillRoundedRect(-210, -26, 420, 52, 8);
  fieldBg.lineStyle(1.5, UI_HEX.brass, 0.72);
  fieldBg.strokeRoundedRect(-210, -26, 420, 52, 8);

  const valueText = scene.add
    .text(0, 0, buffer || opts.defaultName, {
      fontFamily: SERIF,
      fontSize: "30px",
      color: buffer ? UI_CSS.parchment : "#9f9482",
      align: "center",
    })
    .setOrigin(0.5);

  const hint = scene.add
    .text(0, 54, `Enter to confirm · Escape to keep “${opts.defaultName}”`, {
      fontFamily: SERIF,
      fontSize: "18px",
      fontStyle: "italic",
      color: "#c8bca6",
      align: "center",
    })
    .setOrigin(0.5);

  const confirmBtn = scene.add
    .text(-110, 88, "[ Confirm ]", {
      fontFamily: SERIF,
      fontSize: "21px",
      color: UI_CSS.parchment,
    })
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true });

  const keepBtn = scene.add
    .text(110, 88, `[ Keep ${opts.defaultName} ]`, {
      fontFamily: SERIF,
      fontSize: "20px",
      color: UI_CSS.brass,
    })
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: true });

  root.add([blocker, bg, corners, heading, fieldBg, valueText, hint, confirmBtn, keepBtn]);
  scene.tweens.add({ targets: root, alpha: 1, duration: 220, ease: "Sine.easeOut" });

  const render = (): void => {
    valueText.setText(buffer.length > 0 ? `${buffer}_` : opts.defaultName);
    valueText.setColor(buffer.length > 0 ? UI_CSS.parchment : "#9f9482");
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
