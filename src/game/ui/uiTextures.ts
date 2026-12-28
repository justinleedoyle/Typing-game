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

export function preloadStorybookUi(scene: Phaser.Scene): void {
  loadTextureOnce(scene, UI_TEXTURES.parchmentPanel, parchmentPanelUrl);
  loadTextureOnce(scene, UI_TEXTURES.wordRibbon, wordRibbonUrl);
  loadTextureOnce(scene, UI_TEXTURES.consoleWood, consoleWoodUrl);
  loadTextureOnce(scene, UI_TEXTURES.waxSeal, waxSealUrl);
}
