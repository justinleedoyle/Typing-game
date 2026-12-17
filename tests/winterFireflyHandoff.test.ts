import { attachWrenHeldPropFixture } from "./_wrenHeldProp";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { checkpointIndex, committedWinterChoices } from "../src/game/chapterFlow";
import { WinterPassages } from "../src/game/winterPassages";
import { winterReturnPending } from "../src/game/winterReturnRoute";
import { emptySave, SaveStore, type SaveState } from "../src/game/saveState";
import { SessionStats } from "../src/game/sessionStats";
import { assert, assertEqual, suite } from "./_assert";

// Run the production branch, phrase reactions and prop movement. Rendering
// objects are inert; the earned checkpoints roundtrip through real SaveStore.
const url = new URL("../src/scenes/WinterMountainScene.ts", import.meta.url);
const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
const owner = source.statements.find(ts.isClassDeclaration)!;
const names = ["checkpoint", "savedStageData", "hasSavedPassage", "startFireflyBranch", "showFireflyCue",
  "showFireflyHollow", "receiveFireflyLanternVisual", "holdWinterProp", "clearFireflyLantern", "dismissFireflyCue", "clearWinterForkCues",
  "presentWinterPassageReaction", "runPassageChain", "winterPassageOwnerBinding", "winterPassageWordPosition", "winterForkChoiceWordPosition", "makeWinterForkWord", "clearForkChoiceWordAnchors"];
const constants = source.statements.filter(ts.isVariableStatement).map(statement => statement.getText(source)).join("\n");
const code = ts.transpileModule(`${constants}\nclass Winter {
  ${names.map(name => owner.members.find(member => member.name?.getText(source) === name)!.getText(source)).join("\n")}
}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const noop = () => {};
const globals = {
  attachWrenHeldProp: attachWrenHeldPropFixture,
  setWrenPose: (actor: any, pose: string) => { actor.pose = pose; },
  checkpointIndex, committedWinterChoices, winterReturnPending,
  PALETTE_HEX: { frost: 1, brass: 2 },
  Phaser: { Math: { Clamp: (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value)) }, GameObjects: { Events: { DESTROY: "destroy" } } },
  reducedMotion: (scene: any) => scene.store.get().reducedMotion, satchelIconFor: (id: string) => ({ key: `almanac-icon-${id}` }),
  addLocalGroundShadow: () => display(), addSoftLocalLight: () => display(), addContainerWake: noop, addIdleBreath: noop,
  decorativeTween: noop, applySceneActorLighting: (_scene: unknown, item: any) => { item.lit = true; },
  playWrenAction: noop, playWrenFocus: noop, playBodyImpact: noop,
  playClaimLine: (scene: any, ...points: any[]) => scene.claimLines.push(points),
  playBodyTypePulse: (scene: any, body: any, options: any) => scene.pulses.push({ body, ...options }),
  attachWordBodyAnchor: (scene: any, body: any, _position: unknown, options: any) => {
    const anchor = { body, ...options, destroyed: false, destroy() { this.destroyed = true; } };
    scene.anchors.push(anchor); return anchor;
  },
};
const Winter = new Function(...Object.keys(globals), `${code}; return Winter;`)(...Object.values(globals));
const dimensions = Object.fromEntries([
  ["winter-fallen-pine", "../art/winter/fallen-pine.png"],
  ["almanac-icon-firefly-lantern", "../art/relics/firefly-lantern.png"],
].map(([key, path]) => {
  const png = readFileSync(new URL(path, import.meta.url));
  return [key, { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }];
}));
function display(x = 0, y = 0, key = ""): any {
  const destroyHooks: Array<() => void> = [];
  const item: any = { x, y, key, active: true, scene: true, name: "", parentContainer: null, children: [], ...dimensions?.[key],
    setName(value: string) { this.name = value; return this; }, setDepth(value: number) { this.depth = value; return this; },
    setOrigin(...value: number[]) { this.origin = value; return this; }, setScale(value: number) { this.scale = value; return this; },
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }, setAlpha(value: number) { this.alpha = value; return this; },
    add(child: any) { this.children.push(child); child.parentContainer = this; return this; },
    getIndex(child: any) { return this.children.indexOf(child); },
    addAt(child: any, index: number) { if (child.parentContainer === this) this.remove(child); this.children.splice(index, 0, child); child.parentContainer = this; return this; },
    remove(child: any) { this.children.splice(this.children.indexOf(child), 1); child.parentContainer = null; },
    getByName(name: string) { return this.children.find((child: any) => child.name === name); },
    once(_event: string, next: () => void) { destroyHooks.push(next); return this; },
    fillStyle() { return this; }, fillEllipse() { return this; }, fillCircle() { return this; },
    lineStyle() { return this; }, strokeEllipse() { return this; },
    destroy() { this.active = false; this.scene = false; for (const next of destroyHooks.splice(0)) next(); for (const child of this.children) child.destroy(); this.children = []; },
  };
  return item;
}
const stores: SaveStore[] = [];
function fixture(initial: SaveState = emptySave()) {
  initial.typewriterAwakened = true;
  let persisted: SaveState | null = null;
  const store = new SaveStore({ load: async () => initial, save: async state => { persisted = structuredClone(state); } }, initial, { saveDelayMs: 60_000 });
  stores.push(store);
  const scene = new Winter(), images: any[] = [], tweens: any[] = [], timers: any[] = [], captions: string[] = [], objectives: string[] = [], waves: number[] = [], plans: number[] = [];
  const stats = new SessionStats();
  let gate: (() => void) | null = null, target: any = null;
  Object.assign(scene, {
    store, data: { get: () => store }, passageEffects: new WinterPassages(scene), typingInput: { getStats: () => stats }, resumeCheckpoint: initial.checkpoint,
    candles: 3, foxDecided: true, foxSpared: true, fork1Choice: null, fork2Choice: null,
    fireflyCue: null, fireflyLanternSprite: null, scale: { width: 1920, height: 1080 },
    forkChoiceWordAnchors: [], anchors: [], pulses: [], claimLines: [],
    moveWrenTo(x: number, y: number, options: any) {
      scene.wrenContainer.setPosition(x, y); options.onComplete();
    },
    resetWrenToWinterStage() { scene.wrenContainer.setPosition(960, 842); },
    wrenContainer: display(960, 842), wrenSprite: display(), textures: { exists: () => true },
    add: { container: display, graphics: () => display(),
      image(x: number, y: number, key: string) { const image = display(x, y, key); images.push(image); return image; },
      existing(image: any) { assertEqual(image.parentContainer, null, "the lantern leaves the tree before entering the scene"); },
    },
    tweens: { add(options: any) { tweens.push(options); return options; },
      killTweensOf(body: any) { for (const tween of tweens) if (tween.targets === body) tween.cancelled = true; } },
    time: { delayedCall(ms: number, next: () => void) { timers.push({ ms, next }); } },
    band: { setObjective: (text: string) => objectives.push(text) }, narration: { say: (text: string) => captions.push(text), bottom: () => store.get().textScale === "large" ? 430 : 300 }, setNarrator: (text: string) => captions.push(text),
    readThen(next: () => void) { assert(!gate, "the original response retains one held Continue"); gate = next; },
    clearActiveTargets() { target = null; }, registerActiveTarget(value: any) { target = value; },
    makeWord: (options: any) => ({ ...options, getAnchorX: () => options.x, getAnchorY: () => options.y }),
    fadeOutHuntress: noop, clearHuntressHorn: noop, clearHeldPelt: noop,
    startWave: (index: number) => waves.push(index),
    startReturnPlan: () => plans.push(1),
  });
  scene.wrenContainer.add(scene.wrenSprite);
  return { scene, store, captions, objectives, images, tweens, timers, waves, plans, target: () => target, gate: () => gate,
    continue() { assert(gate, "the native Continue is held"); const next = gate!; gate = null; next(); },
    async reload() { await store.flush(); return fixture(persisted!); },
  };
}

await suite("Winter fireflies: the first earned response reveals a grounded hollow and its real lantern", async () => {
  const f = fixture(); f.scene.startFireflyBranch(2);
  assertEqual(f.images.length, 0, "the first story card keeps only its trail of lights");
  f.continue();
  assertEqual(f.target().word, "follow the lights", "the original first phrase stays exact");
  assertEqual([f.target().x, f.target().y], [1330, 650], "the original follow phrase stays over the actual loose fireflies, clear of Wren");
  const looseLights = f.scene.fireflyCue;
  const motes = looseLights.children.at(-1);
  f.target().onProgress(5, 17);
  assert(motes.x < 0 && motes.y > 0, "the lights descend toward the tree with the typed phrase");
  f.target().onProgress(0, 17);
  assert(motes.x === 0 && motes.y === 0 && motes.alpha === 1, "erasing the prefix restores the loose lights");
  f.target().onComplete();
  assert(!looseLights.scene, "loose floating fireflies retire when they enter the paper lantern");
  const tree = f.scene.fireflyCue.getByName("winter-firefly-tree"), lantern = f.scene.fireflyLanternSprite;
  assertEqual([f.scene.wrenContainer.x + 82, f.scene.wrenContainer.y - 54, f.scene.wrenSprite.pose],
    [f.scene.fireflyCue.x + lantern.x - 20, f.scene.fireflyCue.y + lantern.y, "duck"], "Wren reaches the actual lamp with a cupped hand");
  assert(tree.lit && lantern.lit, "both existing paintings share the chapter lighting");
  assertEqual([tree.key, lantern.key], ["winter-fallen-pine", "almanac-icon-firefly-lantern"], "the hollow reuses accepted winter wood and paper-lantern art");
  assertEqual([f.scene.fireflyCue.x, f.scene.fireflyCue.y, lantern.parentContainer], [1330, 790, f.scene.fireflyCue], "the lantern waits inside a stationary tree at the original choice anchor");
  assert(!f.tweens.some(tween => tween.targets === f.scene.fireflyCue), "the hollow cannot inherit the fireflies' floating entrance or idle bob");
  assert(f.gate() && f.captions.at(-1)!.includes("hollow tree"), "the unchanged hollow-tree response is held with its physical subject visible");
  assertEqual(f.store.get().satchel, [], "the new visual cannot award the relic early");
  const restored = await f.reload(); restored.scene.startFireflyBranch(2);
  assert(restored.gate() && restored.scene.fireflyLanternSprite.parentContainer === restored.scene.fireflyCue, "the actual earned first response restores the waiting lantern");
  restored.continue();
  assertEqual(restored.target().word, "take the lantern", "one original Continue reaches the second phrase");
  assertEqual([restored.target().x, restored.target().y], [1250, 544], "the restored take phrase follows the hollow and clears the approach");
  const anchor = restored.scene.anchors.at(-1);
  assertEqual([anchor.body, anchor.sourceOffsetX, anchor.sourceOffsetY], [restored.scene.fireflyCue, -80, -4], "the actual word tether meets the lantern in its hollow");
  const lamp = restored.scene.fireflyLanternSprite;
  const spill = restored.scene.fireflyCue.getByName("winter-firefly-spill");
  restored.target().onClaim({ spell: false, alt: false }); restored.target().onAdvance(1, 16);
  restored.target().onProgress(8, 16);
  assertEqual([lamp.x, lamp.y, spill.x, spill.y], [-86, -7, -86, -7], "the light follows the lantern to the hand");
  assertEqual([restored.scene.pulses.length, restored.scene.claimLines.length], [0, 0],
    "no extra rings or beams distract from the physical response");
  restored.target().onProgress(0, 16);
  assertEqual([lamp.x, lamp.y, spill.scale], [-80, -4, 1], "release returns the lamp to the hollow");
  assertEqual(restored.store.get().satchel, [], "no preview grants a relic");
});

await suite("Winter firefly passages: large dialogue preserves subject alignment and its narration clearance", () => {
  const save = emptySave(); save.textScale = "large";
  const f = fixture(save); f.scene.startFireflyBranch(2); f.continue();
  assertEqual([f.target().x, f.target().y], [f.scene.fireflyCue.x, 650], "large-dialogue follow input uses its actual firefly owner");
  f.target().onComplete(); f.continue();
  assertEqual([f.target().x, f.target().y], [f.scene.fireflyCue.x - 80, 544], "large-dialogue taking input stays above the real hollow");
  for (const target of [f.target()]) {
    assert(target.y - 36 > f.scene.narration.bottom() + 24, "the complete phrase clears the larger narration card");
    const halfWidth = target.word.length * target.fontSize * 0.6 / 2 + 24;
    assert(target.x - halfWidth > f.scene.wrenContainer.x + 90 || target.y + 36 < f.scene.wrenContainer.y - 240, "the take phrase clears Wren throughout the approach");
  }
});

await suite("Winter fireflies: taking and reloading carry the same lantern and leave the hollow empty", async () => {
  const f = fixture(); f.scene.startFireflyBranch(2); f.continue(); f.target().onComplete(); f.continue();
  const lantern = f.scene.fireflyLanternSprite, hollow = f.scene.fireflyCue;
  const spill = hollow.getByName("winter-firefly-spill");
  assertEqual([spill.x, spill.y, spill.children.length], [lantern.x, lantern.y, 2], "wood and snow are lit from the lantern's actual position");
  f.target().onComplete();
  assertEqual([f.scene.wrenContainer.x, f.scene.wrenContainer.y], [960, 842], "Wren brings the lantern back to the path");
  assert(!spill.scene, "the light inside the tree leaves as soon as Wren takes the lantern");
  assertEqual([f.scene.fireflyLanternSprite, lantern.parentContainer, lantern.x, lantern.y, lantern.depth], [lantern, f.scene.wrenContainer, 46, -65, 61], "the same lantern leaves the hollow and its loop meets Wren's fingers in the breathing body container");
  assertEqual([lantern.scale * lantern.height, ...lantern.origin], [58, 0.5, 0.04], "the resized lantern hangs from its actual top loop, not a centered chest anchor");
  assert(f.scene.wrenContainer.children.indexOf(lantern) > f.scene.wrenContainer.children.indexOf(f.scene.wrenSprite), "the lantern remains visible above the opaque cloak");
  assert(!hollow.children.includes(lantern), "the taken lantern cannot remain duplicated in the hollow");
  assertEqual(f.images.filter(image => image.key === "almanac-icon-firefly-lantern").length, 1, "taking reuses one physical painting");
  assert(f.gate() && f.captions.at(-1)!.includes("in your hands"), "the original carried-lantern acknowledgment has no added wait");
  const restored = await f.reload(); restored.scene.startFireflyBranch(2);
  assertEqual([restored.scene.fireflyLanternSprite.parentContainer, restored.scene.fireflyLanternSprite.x, restored.scene.fireflyLanternSprite.y], [restored.scene.wrenContainer, 46, -65], "the actual held second response restores empty tree and carried lantern");
  restored.continue();
  assertEqual(restored.objectives.at(-1), "", "the lantern cannot be requested again after Wren receives it");
  assertEqual(restored.timers.map(timer => timer.ms), [900], "Continue retains the original post-passage delay");
  restored.timers.shift().next();
  assertEqual([restored.plans, restored.waves], [[1], []], "the original callback enters the new route decision before the final pack");
  assertEqual(restored.scene.fireflyLanternSprite, null, "the held lantern stows when the branch ends");
  assertEqual(restored.store.get().satchel, [], "the original realm ending still owns the reward");
  f.scene.clearWinterForkCues();
  assert(!lantern.scene && !hollow.scene, "scene cleanup releases both held art and the planted tree");
});

await suite("Winter fireflies: the empty tree on a revisit retains its bark without a second light", () => {
  const f = fixture();
  f.scene.revisit = true;
  const tree = f.scene.showFireflyHollow();
  assertEqual(f.scene.wrenContainer.x, 960, "revisiting the empty hollow never replays the search");
  f.scene.clearFireflyLantern();
  assert(!tree.getByName("winter-firefly-spill") && !f.scene.fireflyLanternSprite, "a collected lamp cannot light the old hollow");
  assert(tree.getByName("winter-firefly-tree").scene, "the pine remains in the valley");
});

await suite("Winter firefly task: each live phrase names the current action after normal or saved Continue", async () => {
  for (const reducedMotion of [false, true]) {
    const initial = emptySave(); initial.reducedMotion = reducedMotion;
    const f = fixture(initial); f.scene.startFireflyBranch(2); f.continue();
    assertEqual([f.target().word, f.objectives.at(-1)], ["follow the lights", "Find the hollow tree."], "the task explains why to follow the lights");
    f.target().onComplete();
    const restored = await f.reload(); restored.scene.startFireflyBranch(2);
    assert(restored.gate() && !restored.target(), "restoring the earned response preserves its original reading gate");
    for (const active of [f, restored]) {
      active.continue();
      assertEqual(active.target().word, "take the lantern", "the native next phrase is unchanged");
      assertEqual(active.objectives.at(-1), "Bring its light with you.", "taking the lantern never retains the earlier following task");
      assertEqual(active.store.get().satchel, [], "task updates cannot award the branch's keepsake");
    }
    const live = await restored.reload(); live.scene.startFireflyBranch(2);
    assertEqual([live.target().word, live.objectives.at(-1)], ["take the lantern", "Bring its light with you."], "restoring the live second phrase restores its matching task without an extra Continue");
  }
});

await Promise.all(stores.map(store => store.flush()));
