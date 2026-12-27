// Shared revisit-mode narration and hub return controller so cleared realms
// present a consistent, graceful memory walk back to the Portal Chamber.

import Phaser from "phaser";
import { playChime } from "../audio/chime";
import type { SaveStore } from "./saveState";
import type { ConsoleBand } from "./ui/consoleBand";

export function finishRevisitMemory(opts: {
  scene: Phaser.Scene;
  store: SaveStore;
  realmId: string;
  band: ConsoleBand;
  closingLine: string;
  delayMs?: number;
}): void {
  playChime();
  opts.band.showNotice(opts.closingLine, { label: "memory" });
  opts.scene.time.delayedCall(opts.delayMs ?? 1200, () => {
    opts.scene.cameras.main.fadeOut(500, 11, 10, 15);
    opts.scene.cameras.main.once(
      Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE,
      () => {
        opts.scene.scene.start("PortalChamberScene", {
          store: opts.store,
          arrivalFrom: opts.realmId,
        });
      },
    );
  });
}
