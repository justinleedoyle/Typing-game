// Shared realm-clear transition helper returning Wren smoothly to the Hub
// with consistent fade-out and arrival context.

import Phaser from "phaser";
import { playChime } from "../audio/chime";
import type { SaveStore } from "./saveState";

export function returnToPortalChamber(opts: {
  scene: Phaser.Scene;
  store: SaveStore;
  realmId: string;
  fadeMs?: number;
}): void {
  playChime();
  const fadeMs = opts.fadeMs ?? 600;
  opts.scene.cameras.main.fadeOut(fadeMs, 11, 10, 15);
  opts.scene.cameras.main.once(
    Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
    () => {
      opts.scene.scene.start("PortalChamberScene", {
        store: opts.store,
        arrivalFrom: opts.realmId,
      });
    },
  );
}
