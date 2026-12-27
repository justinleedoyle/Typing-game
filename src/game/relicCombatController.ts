// Shared helper for refreshing a realm's active CombatLoadout after mid-realm
// relic awards and announcing active satchel effects concisely in ConsoleBand.

import Phaser from "phaser";
import { type CombatLoadout, resolveCombatLoadout } from "./relicEffects";
import type { SaveStore } from "./saveState";
import type { ConsoleBand } from "./ui/consoleBand";

export function refreshRealmCombatLoadout(
  store: SaveStore,
  realmId: string,
  revisit: boolean,
): CombatLoadout {
  return resolveCombatLoadout(revisit ? [] : store.get().satchel, realmId);
}

export function announceCombatLoadoutSummary(
  scene: Phaser.Scene,
  band: ConsoleBand,
  loadout: CombatLoadout,
  onDone: () => void,
): void {
  const lines = loadout.announcements;
  if (lines.length === 0) {
    onDone();
    return;
  }
  band.showNotice(lines.join(" · "), { label: "satchel" });
  scene.time.delayedCall(1900, onDone);
}
