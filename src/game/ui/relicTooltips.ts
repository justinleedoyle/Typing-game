// Shared brass hover-tooltip helper for relics & companions across the
// ConsoleBand, Portal Chamber Shelf, and Almanac pages.

import Phaser from "phaser";
import { SERIF } from "../palette";
import { RELICS } from "../relics";
import { UI_CSS, UI_HEX } from "./uiTheme";

const RELIC_EFFECT_NOTES: Record<string, string> = {
  "hunters-horn": "Sigrid pauses an advancing foe briefly in battle.",
  "firefly-lantern": "Warms dark realms and brightens word plates.",
  "cairn-token": "Grants one grace save against a fatal stumble.",
  "pelt-of-the-old-one": "Softens visual hazards and warms winter dark.",
  "snow-fox-cub": "Companion · Trips the nearest advancing foe.",
  "quiet-chant": "Old Olin's bell stills waves; cancels Whirlwind with Wind Phrase.",
  "lock-bar": "Wards off a fatal stumble (grace pool).",
  "king-aurland": "Banks extra Soul; tidal candle restore in the finale.",
  "trident-token": "Carries King Aurland's tidal aid into the final wall.",
  "bells-tongue": "One-shot toll strike (and 2 Resolve damage in Phase 2).",
  "glass-fish": "Companion · Lights hidden passages in the finale.",
  "bellows-hammer": "Lowers spell cost; Smith Forn wards the first finale hit.",
  "sabotage-wrench": "Shortens words and jams enemy armor.",
  "master-key": "Unseals a mistyped scroll and opens a flank window.",
  "golem-heart": "Grants one grace save against a fatal stumble.",
  "brass-songbird": "Companion · Slows incoming threats with brass song.",
  "ettas-ledger": "Marks and eases the simplest foe in each wave.",
  "beacon-spark": "Brightens misty and lantern-lit combat fields.",
  "wind-phrase": "Clears Haunted Wood mist; cancels Whirlwind with Quiet Chant.",
  "tether-cord": "Binds foes for a breath (2 Resolve damage in Phase 2).",
  "untethered-wind": "Slows every enemy marching on the final wall.",
  "lantern-moth": "Companion · Keeps shadow from hiding duel words.",
  "ash-vial": "Kindles warmth for the final defense of Holdfast.",
  "shrine-token": "Forgives the first mistype of each combat wave.",
  "bone-flute": "Force relic · Tunes the Haunted Wood's edge.",
  "ghost-kings-promise": "Intercepts one foe per wave at the final wall.",
  "wisp-cat": "Companion · Opens a flanking strike worth 2 Resolve.",
};

export function getRelicTooltip(id: string): { name: string; summary: string } {
  const relic = RELICS[id];
  return {
    name: relic?.name ?? id,
    summary: RELIC_EFFECT_NOTES[id] ?? relic?.flavor ?? "",
  };
}

/** Attach a floating brass hover tooltip anchored near (x, y) to any interactive zone. */
export function attachRelicTooltip(
  scene: Phaser.Scene,
  zone: Phaser.GameObjects.GameObject,
  id: string,
  x: number,
  y: number,
  opts: { depth?: number; align?: "top" | "bottom" } = {},
): () => void {
  let card: Phaser.GameObjects.Container | null = null;
  const destroyCard = (): void => {
    card?.destroy();
    card = null;
  };
  const showCard = (): void => {
    destroyCard();
    const { name, summary } = getRelicTooltip(id);
    const w = 286;
    const h = 68;
    const cx = Phaser.Math.Clamp(x, w / 2 + 16, scene.scale.width - w / 2 - 16);
    const offset = opts.align === "bottom" ? h / 2 + 26 : -(h / 2 + 28);
    const cy = Phaser.Math.Clamp(y + offset, h / 2 + 16, scene.scale.height - h / 2 - 16);

    const root = scene.add.container(cx, cy).setDepth(opts.depth ?? 2200).setScrollFactor(0);
    const bg = scene.add.graphics();
    bg.fillStyle(UI_HEX.panel, 0.96);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    bg.lineStyle(1.5, UI_HEX.brass, 0.9);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);
    const title = scene.add
      .text(0, -14, name, {
        fontFamily: SERIF,
        fontSize: "16px",
        color: UI_CSS.parchment,
      })
      .setOrigin(0.5);
    const desc = scene.add
      .text(0, 12, summary, {
        fontFamily: SERIF,
        fontSize: "13px",
        fontStyle: "italic",
        color: "#d4b878",
        align: "center",
        wordWrap: { width: w - 24 },
      })
      .setOrigin(0.5);
    root.add([bg, title, desc]);
    card = root;
  };

  zone.on("pointerover", showCard);
  zone.on("pointerout", destroyCard);
  zone.once(Phaser.GameObjects.Events.DESTROY, destroyCard);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, destroyCard);
  return destroyCard;
}
