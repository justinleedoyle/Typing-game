// Canonical texture-loading registry & helpers so shared sprites (e.g. snow-fox,
// Wren poses, satchel icons, NPC busts) are loaded into the Phaser TextureManager
// once without duplicating GPU textures across scenes.

import type Phaser from "phaser";
import { preloadStorybookUi } from "./ui/uiTextures";

/** Queue a single image load only if its key is not already registered in the TextureManager. */
export function loadTextureOnce(
  scene: Phaser.Scene,
  key: string,
  url: string,
): boolean {
  if (scene.textures.exists(key)) return false;
  scene.load.image(key, url);
  return true;
}

/** Queue a spritesheet load only if its key is not already registered. */
export function loadSpritesheetOnce(
  scene: Phaser.Scene,
  key: string,
  url: string,
  frameConfig: Phaser.Types.Loader.FileTypes.ImageFrameConfig,
): boolean {
  if (scene.textures.exists(key)) return false;
  scene.load.spritesheet(key, url, frameConfig);
  return true;
}

/** Bulk-register NPC bust portraits from art/portraits/*.webp. */
const PORTRAIT_URLS = import.meta.glob("../../art/portraits/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export const SPEAKER_PORTRAIT_KEYS: Record<string, string> = {
  runa: "portrait-runa",
  heldur: "portrait-heldur",
  sigrid: "portrait-huntress",
  huntress: "portrait-huntress",
  "old olin": "portrait-olin",
  olin: "portrait-olin",
  "king aurland": "portrait-aurland",
  aurland: "portrait-aurland",
  forn: "portrait-forn",
  "smith forn": "portrait-forn",
  "old gregor": "portrait-gregor",
  gregor: "portrait-gregor",
  etta: "portrait-etta",
  "scholar etta": "portrait-etta",
  "ghost-king": "portrait-ghost-king",
  "ghost king": "portrait-ghost-king",
  inga: "portrait-inga",
  "lost ghost": "portrait-inga",
  "the lost ghost": "portrait-inga",
  "lantern-lighter": "sky-lantern-lighter",
  warden: "portrait-aurland",
  "quiet lord": "portrait-quiet-lord",
  again: "portrait-quiet-lord",
  sibling: "portrait-sibling",
  saga: "portrait-sibling",
  magnus: "portrait-magnus",
};

export function portraitUrlFor(name: string): string | undefined {
  for (const [path, url] of Object.entries(PORTRAIT_URLS)) {
    if (path.endsWith(`/${name}.webp`)) return url;
  }
  return undefined;
}

/** Preload all available NPC bust portraits once into the TextureManager. */
export function preloadPortraitBusts(scene: Phaser.Scene): void {
  preloadStorybookUi(scene);
  for (const [path, url] of Object.entries(PORTRAIT_URLS)) {
    const match = path.match(/\/([^/]+)\.webp$/);
    if (!match) continue;
    const key = `portrait-${match[1]}`;
    loadTextureOnce(scene, key, url);
  }
}

/** Resolve a speaker display name to its loaded bust texture key, or null. */
export function portraitKeyForSpeaker(
  scene: Phaser.Scene,
  speakerName: string | null | undefined,
): string | null {
  if (!speakerName) return null;
  const key = SPEAKER_PORTRAIT_KEYS[speakerName.trim().toLowerCase()];
  return key && scene.textures.exists(key) ? key : null;
}
