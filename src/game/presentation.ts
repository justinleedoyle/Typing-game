import type Phaser from "phaser";
import type { SaveStore } from "./saveState";

export const PRESENTATION_CHANGED = "chapter-presentation-changed";
/** Caption measurement finished; reading controls can follow the actual card. */
export const NARRATION_LAYOUT_CHANGED = "chapter-narration-layout-changed";
const STORE_KEY = "chapter-presentation-store";

/** These instruments normally stay on the painting. The touch reader can
 * temporarily set them aside without altering their values or animation.
 * Only register objects whose visibility is fixed when they are created. */
export function tuckAwayForStory(scene: Phaser.Scene, ...objects: Phaser.GameObjects.Components.Visible[]): void {
  const instruments = objects.filter(object => object.visible);
  showInstruments(scene, undefined, ...instruments);
}

/** A meter introduced later must also stay hidden when switching between
 * the touch page and a hardware keyboard. Its value can still accumulate. */
export function showInstruments(scene: Phaser.Scene, when: (() => boolean) | undefined,
  ...instruments: Phaser.GameObjects.Components.Visible[]): void {
  let inReadout = false;
  const update = () => {
    const visible = !inReadout && (!when || when());
    for (const instrument of instruments) if (instrument.visible !== visible) instrument.setVisible(visible);
  };
  const apply = (reading: boolean) => { inReadout = reading; update(); };
  if (when) {
    update();
    scene.events.on("preupdate", update);
  }
  scene.events.on("almanac-story-view", apply);
  scene.events.once("shutdown", () => {
    if (when) scene.events.off("preupdate", update);
    scene.events.off("almanac-story-view", apply);
  });
}

/** Bind the shared player preferences before a scene creates its artwork. */
export function installPresentation(scene: Phaser.Scene, store: SaveStore): void {
  scene.data.set(STORE_KEY, store);
}
export function chapterPreferences(scene: Phaser.Scene) {
  return (scene.data.get(STORE_KEY) as SaveStore | undefined)?.get();
}
export function reducedMotion(scene: Phaser.Scene): boolean {
  return chapterPreferences(scene)?.reducedMotion === true;
}
export function reducedFlashes(scene: Phaser.Scene): boolean {
  return chapterPreferences(scene)?.reducedFlashes === true;
}

/** Only decorative tweens belong here; enemy travel and timers stay playable. */
export function decorativeTween(scene: Phaser.Scene, tween: Phaser.Tweens.Tween): void {
  const apply = () => reducedMotion(scene) ? tween.pause() : tween.resume();
  apply();
  scene.events.on(PRESENTATION_CHANGED, apply);
  scene.events.once("shutdown", () => scene.events.off(PRESENTATION_CHANGED, apply));
}


const LOCAL_SAVE_NOTICE_KEY = "local-save-notice-until";
/** A non-blocking notice survives a scene change when only cloud sync failed. */
export function rememberLocalSaveNotice(scene: Phaser.Scene): void {
  scene.registry.set(LOCAL_SAVE_NOTICE_KEY, Date.now() + 8000);
}
export function localSaveNotice(scene: Phaser.Scene): string | null {
  const until = scene.registry.get(LOCAL_SAVE_NOTICE_KEY) as number | undefined;
  return until !== undefined && until > Date.now()
    ? "Saved on this device; cloud sync will retry" : null;
}
