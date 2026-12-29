// Vite-bundled storybook UI textures loaded once into the Phaser TextureManager.
// Kept separate from uiTheme.ts so Node unit tests that transitively import
// uiTheme.ts (via wordTarget.ts) never touch .webp module imports.

import type Phaser from "phaser";
import { loadTextureOnce } from "../assets";
import { UI_TEXTURES } from "./uiTheme";
import parchmentPanelUrl from "../../../art/ui/parchment-panel.webp";
import wordRibbonUrl from "../../../art/ui/word-ribbon.webp";
import consoleWoodUrl from "../../../art/ui/console-wood.webp";
import waxSealUrl from "../../../art/ui/wax-seal.webp";
import almanacSpreadUrl from "../../../art/ui/almanac-spread.webp";
import hudCandleUrl from "../../../art/ui/hud-candle.webp";
import hudPortraitMedallionUrl from "../../../art/ui/hud-portrait-medallion.webp";
import hudMeterGemUrl from "../../../art/ui/hud-meter-gem.webp";
import hudThunderRuneUrl from "../../../art/ui/hud-thunder-rune.webp";

export function preloadStorybookUi(scene: Phaser.Scene): void {
  loadTextureOnce(scene, UI_TEXTURES.parchmentPanel, parchmentPanelUrl);
  loadTextureOnce(scene, UI_TEXTURES.wordRibbon, wordRibbonUrl);
  loadTextureOnce(scene, UI_TEXTURES.consoleWood, consoleWoodUrl);
  loadTextureOnce(scene, UI_TEXTURES.waxSeal, waxSealUrl);
  loadTextureOnce(scene, UI_TEXTURES.almanacSpread, almanacSpreadUrl);
  loadTextureOnce(scene, UI_TEXTURES.hudCandle, hudCandleUrl);
  loadTextureOnce(scene, UI_TEXTURES.hudPortraitMedallion, hudPortraitMedallionUrl);
  loadTextureOnce(scene, UI_TEXTURES.hudMeterGem, hudMeterGemUrl);
  loadTextureOnce(scene, UI_TEXTURES.hudThunderRune, hudThunderRuneUrl);
}
