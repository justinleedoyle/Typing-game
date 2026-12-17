import { returnThought } from "../src/game/journeyMemory";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import EventEmitter from "eventemitter3";
import { chapterReadout } from "../src/game/ui/playReadout";
import { keepsakeNotes } from "../src/game/keepsakeNotes";
import { REALM_GLYPHS, drawRealmGlyph } from "../src/game/ui/realmGlyph";
import { RELICS } from "../src/game/relics";
import { TypingInputController, type WordTarget } from "../src/game/typingInput";
import { navigationAction } from "../src/game/ui/navigationPolicy";
import { decorativeTween, installPresentation, PRESENTATION_CHANGED, reducedMotion } from "../src/game/presentation";
import { assert, assertClose, assertEqual, suite } from "./_assert";

const earcut = createRequire(import.meta.url)("phaser/src/geom/polygon/Earcut.js");

const url = new URL("../src/scenes/PortalChamberScene.ts", import.meta.url);
const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
const owner = source.statements.find(ts.isClassDeclaration)!;
const names = ["playReadout", "returnForOwner", "drawRoom", "drawChairForeground", "drawRuna", "drawWren", "drawArch", "renderArch", "setPortalSpin", "setCompletedPortalFocus", "updateAllArchAppearances", "focusPortalForScene", "pulsePortalTyping", "playHubArrival", "drawPortalGlow", "drawArchLabels", "drawArchKeystone", "drawKeystoneGlyph", "drawArchStatusPlaque", "registerPortalZoneTargets", "registerHoldfastTarget", "registerDeskZoneTargets", "registerRealmPortalTarget", "registerShelfZoneTargets", "registerPortalReturnTarget", "registerDeskAlmanacTarget", "registerNavTarget", "stageHubTarget", "shelfItems", "showShelfNote", "moveOnShelf", "drawDisplayShelf", "clearShelfDisplay", "stageShelfObject", "openAlmanac", "resumeAfterAlmanac", "enterZone", "commitZoneAction", "clearZoneTargets", "onKeyDown"];
const constants = source.statements.filter(ts.isVariableStatement).map(node => node.getText(source)).join("\n");
const targetY = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "archTargetY")!;
const create = owner.members.find(node => node.name?.getText(source) === "create") as ts.MethodDeclaration;
const placeWren = create.body!.statements.find(node => ts.isExpressionStatement(node) && node.expression.getText(source).startsWith("this.wrenContainer = this.drawWren("))!;
const presentationStatements: Record<string, ts.Node> = {};
function findPresentationStatements(node: ts.Node): void {
  if (ts.isExpressionStatement(node)) for (const operation of ["on", "off"]) {
    if (node.getText(source).startsWith(`this.events.${operation}(PRESENTATION_CHANGED,`)) presentationStatements[operation] = node;
  }
  node.forEachChild(findPresentationStatements);
}
findPresentationStatements(create);
const code = ts.transpileModule(`${constants}\n${targetY.getText(source)}\nclass Hub {
  static geometry = { ARCHES, ZONE_X, WREN_Y, SHELF_GRID, SHELF_STATION, RUNA_DESK_STATION, HUB_STATIONS };
  placeWren() { ${placeWren.getText(source)} }
  bindPresentation() { ${presentationStatements.on.getText(source)} this.events.once("shutdown", () => { ${presentationStatements.off.getText(source)} }); }
  ${names.map(name => owner.members.find(node => node.name?.getText(source) === name)!.getText(source)).join("\n")}
}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const pngSize = (path: string) => { const bytes = readFileSync(new URL(path, import.meta.url)); return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }; };
const backdrop = pngSize("../art/references/hub-portal-chamber-clean.png");
const runa = pngSize("../art/runa/runa-front.png");
const wren = pngSize("../art/wren/wren-front.png");
const wrenSource = ts.createSourceFile("wren.ts", readFileSync(new URL("../src/game/wren.ts", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
const wrenConstants = wrenSource.statements.filter(ts.isVariableStatement).filter(node => node.declarationList.declarations.some(decl => ["WREN_DISPLAY_HEIGHT", "TEXTURE"].includes(decl.name.getText(wrenSource))));
const makeWren = wrenSource.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "makeWrenSprite")!;
const poseHeight = wrenSource.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "poseHeight")!;
const makeWrenSprite = new Function("applySceneActorLighting", ts.transpileModule(`${wrenConstants.map(node => node.getText(wrenSource)).join("\n")}\n${poseHeight.getText(wrenSource)}\n${makeWren.getText(wrenSource).replace(/^export /, "")}\nreturn makeWrenSprite;`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText)(() => {});
const noop = () => {};
// Independent Iowan Old Style regular advances measured from the shipped macOS
// font at 1000px. These constrain neighboring nameplates, not just their centers.
const advances: Record<string, number> = { "Winter Mountain": 7.7884, "Sunken Bell": 5.3025, "Clockwork Forge": 7.6124, "Sky Island": 4.5527, "Haunted Wood": 6.8346 };
const wordSource = ts.createSourceFile("wordTarget.ts", readFileSync(new URL("../src/game/wordTarget.ts", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true);
const bannerConstant = (name: string) => Number(wordSource.statements.filter(ts.isVariableStatement).flatMap(node => node.declarationList.declarations).find(node => node.name.getText(wordSource) === name)!.initializer!.getText(wordSource));
const bannerPad = bannerConstant("BANNER_PAD_X"), bannerPadY = bannerConstant("BANNER_PAD_Y");
type DrawOp = { name: string; args: number[] };
function inkBounds(ops: DrawOp[]) {
  const points: number[][] = [];
  let halfStroke = 0;
  for (const { name, args: a } of ops) {
    if (name === "lineStyle") halfStroke = a[0] / 2;
    const point = (x: number, y: number, outset = halfStroke) => points.push([x-outset, y-outset], [x+outset, y+outset]);
    if (name === "moveTo" || name === "lineTo") point(a[0], a[1]);
    if (name === "lineBetween") { point(a[0], a[1]); point(a[2], a[3]); }
    if (name === "strokeCircle") { point(a[0]-a[2], a[1]-a[2]); point(a[0]+a[2], a[1]+a[2]); }
    if (name === "fillEllipse") { point(a[0]-a[2]/2, a[1]-a[3]/2, 0); point(a[0]+a[2]/2, a[1]+a[3]/2, 0); }
  }
  return { left: Math.min(...points.map(p => p[0])), right: Math.max(...points.map(p => p[0])), top: Math.min(...points.map(p => p[1])), bottom: Math.max(...points.map(p => p[1])) };
}
function glyphSignature(call: { ops: DrawOp[]; x: number; y: number }) {
  return JSON.stringify(call.ops.filter(op => op.name !== "lineStyle").map(({ name, args }) => ({ name, args: args.map((value, i) => {
    const coordinate = ["moveTo", "lineTo", "lineBetween"].includes(name) || (name === "strokeCircle" && i < 2);
    return Math.round((coordinate ? value - (i % 2 ? call.y : call.x) : value) * 10000) / 10000;
  }) })));
}

function fixture(satchel: string[] = [], cleared = 0, motionReduced = false) {
  let now = 0, paused = false;
  const scheduled: Array<{ at: number; next: () => void }> = [];
  const objects: any[] = [], tweens: any[] = [], masks: any[] = [], words: any[] = [], drifts: any[] = [], breaths: any[] = [], launches: any[] = [], stationFocus: any[] = [], lights: any[] = [];
  const events = new EventEmitter();
  const state = { typewriterAwakened: true, satchel, almanacLore: [], realms: {} as Record<string, any>, reducedMotion: motionReduced };
  const data = new Map<string, unknown>();
  function object(x = 0, y = 0, key = "") {
    const b: any = { x, y, key, scene: true, active: true, visible: true, alpha: 1, scaleX: 1, scaleY: 1, children: [], ops: [], destroyed: 0,
      frame: { name: "__BASE" }, commandBuffer: [], blendMode: 0,
      tintTopLeft: 0xffffff, tintTopRight: 0xffffff, tintBottomLeft: 0xffffff, tintBottomRight: 0xffffff,
      setData(key: string, value: unknown) { this[key] = value; return this; },
      setInteractive() { return this; }, on() { return this; },
      setOrigin(x: number, y = x) { this.originX = x; this.originY = y; return this; },
      setDepth(depth: number) { this.depth = depth; return this; }, setAlpha(alpha: number) { this.alpha = alpha; return this; },
      setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }, setVisible(visible: boolean) { this.visible = visible; return this; },
      setDisplaySize(width: number, height: number) { this.displayWidth = width; this.displayHeight = height; return this; },
      setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; },
      setCrop(x: number, y: number, width: number, height: number) { this.crop = { x, y, width, height }; return this; },
      setTint(...colors: number[]) { [this.tintTopLeft, this.tintTopRight, this.tintBottomLeft, this.tintBottomRight] = colors; return this; },
      setBlendMode(mode: number) { this.blendMode = mode; return this; },
      add(children: any) { this.children.push(...(Array.isArray(children) ? children : [children])); return this; },
      setMask(mask: any) { this.mask = mask; return this; }, clearMask() { this.mask = null; return this; },
      destroy() { if (!this.scene) return; this.destroyed++; this.scene = false; this.active = false; for (const child of this.children) child.destroy?.(); },
    };
    objects.push(b); return b;
  }
  function graphics() {
    const b = object();
    const proxy = new Proxy(b, { get(target, key) {
      if (key in target) return target[key];
      if (key === "createGeometryMask") return () => { const mask = { source: b, destroyed: 0, destroy() { this.destroyed++; } }; masks.push(mask); return mask; };
      return (...args: any[]) => { if (key === "clear") b.ops = []; else b.ops.push({ name: key, args }); return proxy; };
    } });
    return proxy;
  }
  function later(ms: number, next: () => void) { scheduled.push({ at: now + ms, next }); }
  class Target implements WordTarget {
    cursor = 0; destroyed = false; priority: number; width: number;
    constructor(readonly opts: any) { this.priority = opts.priority ?? 0; this.width = (advances[opts.word] ?? opts.word.length * 0.55) * opts.fontSize + (opts.frame ? bannerPad : 0); words.push(this); }
    visibleWord() { return { typed: this.opts.word.slice(0, this.cursor), remaining: this.opts.word.slice(this.cursor) }; }
    remaining() { return this.opts.word.toLowerCase().slice(this.cursor); }
    isComplete() { return this.cursor === this.opts.word.length; }
    advance() { this.cursor++; this.opts.onAdvance?.(this.cursor); }
    reverse() { if (this.cursor === 0) return false; this.cursor--; return true; }
    resetCursor() { this.cursor = 0; }
    miss() {} onClaim(mods: any) { this.opts.onClaim?.(mods); }
    onRelease() { if (this.isComplete()) return; this.cursor = 0; this.opts.onRelease?.(); }
    setDimmed() {} setCandidate() {}
    onComplete() { this.opts.onSettled?.(); later(320, () => { if (!this.destroyed) this.opts.onComplete(); }); }
    entryOffsetY?: number;
    destroy() { this.destroyed = true; }
    playEntryWake(opts: { offsetY?: number } = {}) { this.entryOffsetY = opts.offsetY; }
    playIdleFloat() {}
    getAnchorX() { return this.opts.x; } getAnchorY() { return this.opts.y; }
  }
  const globals = {
    returnThought, TextWordTarget: Target, chapterReadout, keepsakeNotes, REALM_GLYPHS, drawRealmGlyph, RELICS, SERIF: "Iowan Old Style", UI_HEX: { panel: 0, brass: 0xc8a85f, frame: 0 }, PALETTE: { cream: "cream", brass: "brass" }, PALETTE_HEX: { brass: 0xc8a85f },
    Phaser: { Scenes: { Events: { SHUTDOWN: "shutdown", POST_UPDATE: "postupdate" } }, Geom: { Polygon: { Earcut: earcut } } }, navigationAction,
    decorativeTween, reducedMotion, PRESENTATION_CHANGED, playSceneEventPulse: noop,
    isPuristToggleKey: () => false, playClack: noop, playInteraction: noop, playChime: noop,
    addBackdropDrift: (_s: any, body: any) => drifts.push(body), addIdleBreath: (_s: any, body: any) => breaths.push(body),
    addAmbientDrift: noop, addLivingLight: (_scene: unknown, opts: any) => {
      const light = graphics().setPosition(opts.x, opts.y).setAlpha(opts.alpha).setBlendMode(1);
      light.commandBuffer = [opts.width, opts.height, opts.color]; lights.push(light); return light;
    }, addGroundShadow: noop, addContainerWake: noop, applySceneActorLighting: noop,
    makeWrenSprite, addLocalGroundShadow: () => object(),
    satchelIconFor: (id: string) => ({ key: `icon-${id}` }),
  };
  const Hub = new Function(...Object.keys(globals), code + "; return Hub;")(...Object.values(globals));
  const hub = new Hub();
  for (const [i, arch] of Hub.geometry.ARCHES.entries()) state.realms[arch.id] = { cleared: i < cleared, choices: {} };
  const keyboard = new Set<unknown>(); keyboard.add(hub.onKeyDown);
  Object.assign(hub, {
    scale: { width: 1920, height: 1080 }, store: { get: () => state }, events, data,
    archGraphics: new Map(), archGlows: new Map(), archSprites: new Map(), portalInstructionObjects: [],
    shelfDisplayObjects: [], shelfCaptions: [], zoneTargets: [], portalWordAnchors: [], stationWordAnchorReleases: [],
    activeZone: "portals", newGameRequest: 0, confirmingNewGame: false, focusedCompletedPortal: null, openingUtilityScene: false, almanacOverlayOpen: false, portalTypingPulseTimes: new Map(),
    typingInput: new TypingInputController(), narration: { currentText: () => "", speaker: () => "", clear: noop, say: noop, sayRaw: noop, clearAfter: noop },
    input: { keyboard: { on(_event: string, fn: unknown) { keyboard.add(fn); }, off(_event: string, fn: unknown) { keyboard.delete(fn); } } },
    scene: { launch(key: string, data: any) { launches.push({ key, data }); }, pause() { paused = true; }, isActive: () => !paused },
    add: {
      image(x: number, y: number, key: string) { return Object.assign(object(x, y, key), key === "hub-backdrop" ? backdrop : key === "runa-sprite" ? runa : key === "wren-front" ? wren : { width: 80, height: 120 }); },
      container: object, graphics,
      text(x: number, y: number, text: string, style: any) { return Object.assign(object(x, y), { text, style }); },
      sprite(x: number, y: number, key: string) { const b = object(x, y, key); b.anims = { isPlaying: false, timeScale: 1 }; b.play = () => { b.anims.isPlaying = true; return b; }; b.stop = () => { b.anims.isPlaying = false; return b; }; b.setFrame = (frame: number) => { b.frame = frame; return b; }; b.clearTint = () => { b.tint = null; return b; }; b.setTint = (tint: number) => { b.tint = tint; return b; }; return b; },
    }, make: { graphics }, textures: { exists: (key: string) => !key.includes("missing-icon") },
    time: { delayedCall: later, get now() { return now; } }, tweens: { add(options: any) {
      const t = { ...options, paused: false, pause() { this.paused = true; }, resume() { this.paused = false; } }; tweens.push(t);
      if (!options.repeat && !options.yoyo) later((options.delay ?? 0) + (options.duration ?? 0), () => {
        if (t.cancelled || t.paused || !t.targets.scene) return;
        for (const key of ["x", "y", "alpha", "scaleX", "scaleY"]) if (typeof t[key] === "number") t.targets[key] = t[key];
        t.onComplete?.();
      });
      return t;
    }, killTweensOf(body: any) { for (const t of tweens) if (t.targets === body) t.cancelled = true; } },
    startHubForegroundLife: noop, drawHubStations: noop, walkWrenTo: noop, settleHubArrival: noop, clearDeskDisplay: noop, clearAccountDisplay: noop,
    clearPortalFloorCallWake: noop, playShelfDisplayWake: noop, playHubActorAction: noop, pulseStation: noop, playUtilityStationExitWake: noop,
    attachStationWordAnchor: () => noop, attachPortalWordAnchor: () => noop, attachPortalFloorCallAnchor: () => noop, playPortalClaimLine: noop,
    playHubActorFocus: noop, playHubArrivalFlecks: noop, playHubArrivalMaterialize: noop,
    focusStation: (station: any) => stationFocus.push(station), pulseStationTyping: noop, showPortalFloorCallGlow: noop, showPortalFloorCallWake: noop,
    onEnterPortal: noop, registerAccountZoneTargets: noop,
    deskReflectionLineId() { return "hub_desk_none"; }, drawDeskBookmark() {}, playRunaAttention() {},
    chapterMenu: { handleKey: () => false, setCovered(value: boolean) { hub.hintsCovered = value; } },
  });
  installPresentation(hub, hub.store);
  return { hub, geometry: Hub.geometry, objects, masks, words, tweens, drifts, breaths, launches, state, keyboard, stationFocus, lights,
    paused: () => paused,
    resumeBook() { paused = false; hub.resumeAfterAlmanac(); },
    tick(ms: number) { const end = now + ms; while (true) { scheduled.sort((a,b) => a.at-b.at); if (!scheduled[0] || scheduled[0].at > end) break; const t = scheduled.shift()!; now = t.at; t.next(); } now = end; },
    key(key: string) { if (!paused) for (const listener of keyboard) (listener as Function).call(hub, { key, ctrlKey: false, metaKey: false, repeat: false, preventDefault: noop }); },
    type(word: string) { if (paused) return; for (const key of word) for (const listener of keyboard) (listener as Function).call(hub, { key, ctrlKey: false, metaKey: false, repeat: false, preventDefault: noop }); },
  };
}

await suite("Hub integration: the painted architecture and every portal mask share one stationary coordinate frame", () => {
  const f = fixture(); f.hub.drawRoom();
  const room = f.objects.find(o => o.key === "hub-backdrop");
  assertEqual([room.x, room.y, room.displayWidth, room.displayHeight], [0, 0, 1920, 1080], "the fixed room preserves its original mapping to the source image");
  assertEqual(f.drifts, [], "the architecture cannot drift independently of its masks and stations");
  assert(!f.tweens.some(t => t.targets === room), "no direct architecture tween replaces the removed backdrop drift");
  // Measured inner apertures in the accepted1672x941 painting, independent of ARCHES.
  const centers = [401, 618, 836, 1053, 1271];
  for (const [i, arch] of f.geometry.ARCHES.entries()) {
    assertClose(arch.x / 1920 * backdrop.width, centers[i], 1.5, "the aperture is centered on its painted opening");
    assertClose(arch.baseY / 1080 * backdrop.height, 606, 1.5, "the threshold meets the same painted floor");
    assert(arch.width / 1920 * backdrop.width <= 126 && arch.height / 1080 * backdrop.height <= 279, "fill geometry cannot cover the stone surround");
    f.hub.drawArch(arch);
    const sprite = f.hub.archSprites.get(arch.id), glow = f.hub.archGlows.get(arch.id);
    assertEqual([sprite.x, sprite.y, sprite.originX, sprite.originY], [arch.x, arch.baseY, 0.5, 1], "the actual sprite is feet-anchored to its own aperture");
    assert(sprite.mask && sprite.mask === glow.mask, "the actual sprite and its living light share one aperture mask");
    f.hub.renderArch(arch, "cleared");
    assertEqual(f.hub.archGraphics.get(arch.id).ops, [], "a cleared portal cannot acquire an unrelated procedural second arch");
  }
  f.hub.events.emit("shutdown");
  assert(f.masks.every(mask => mask.destroyed === 1), "scene shutdown releases every actual aperture mask once");
});

await suite("Hub foreground: the original chair crest occludes portal light while its carved gaps remain open", () => {
  for (const reduced of [false, true]) {
    const f = fixture([], 0, reduced); f.hub.drawRoom();
    const background = f.objects.find(o => o.key === "hub-backdrop" && !o.crop);
    const chair = f.objects.find(o => o.key === "hub-backdrop" && o.crop);
    assert(chair, "the foreground reuses accepted backdrop pixels, rather than new art or a painted cover");
    for (const key of ["x", "y", "originX", "originY", "displayWidth", "displayHeight", "alpha", "tintTopLeft", "tintTopRight", "tintBottomLeft", "tintBottomRight"]) {
      assertEqual(chair[key], background[key], `foreground ${key} stays aligned with the actual stationary painting`);
    }
    assertEqual(chair.frame.name, background.frame.name, "the foreground uses the identical accepted texture frame");
    assert(chair.depth > -5 && chair.depth < -3, "chair wood is above the portal and below ambient motes, actors and UI");
    assert(chair.crop.x >= 335 && chair.crop.x <= 340 && chair.crop.y >= 568 && chair.crop.y <= 571 && chair.crop.width < 90 && chair.crop.height < 50,
      "the copied area is only the independently measured intersecting crest, not a room-sized overlay");
    const shape = chair.mask.source;
    const triangles = shape.ops.filter((op: DrawOp) => op.name === "fillTriangle");
    const covered = (sourceX: number, sourceY: number) => {
      const x = sourceX * 1920 / backdrop.width, y = sourceY * 1080 / backdrop.height;
      const edge = (ax: number, ay: number, bx: number, by: number) => (x - bx) * (ay - by) - (ax - bx) * (y - by);
      return triangles.some(({ args: a }: DrawOp) => {
        const d = [edge(a[0],a[1],a[2],a[3]),edge(a[2],a[3],a[4],a[5]),edge(a[4],a[5],a[0],a[1])];
        return !(d.some(v => v < -0.00001) && d.some(v => v > 0.00001));
      });
    };
    for (const [x,y] of [[380,575], [345,588], [365,590], [410,590]]) assert(covered(x,y), "actual crown and upright wood hide the portal behind them");
    for (const [x,y] of [[350,600], [403,605], [360,575], [419,575]]) assert(!covered(x,y), "left/right carved gaps and exterior aperture keep the portal visible");
    assert(!shape.ops.some((op: DrawOp) => op.name === "fillRect"), "a rectangular patch cannot replace negative space with dark backdrop");
    const sourceLight = f.lights.find(o => o.x === 1148);
    const light = f.objects.find(o => o.mask === chair.mask && o !== chair);
    assert(light.depth > chair.depth && light.depth < -3 && light.blendMode === sourceLight.blendMode,
      "the same room wash is restored only above the copied wood, without changing scene ordering");
    assertEqual(light.commandBuffer, sourceLight.commandBuffer, "the clipped wash uses the original drawing commands");
    assert(light.commandBuffer !== sourceLight.commandBuffer, "the light mirror cannot mutate the original room commands");
    Object.assign(sourceLight, { alpha: .017, scaleX: 1.028, scaleY: 1.031 });
    f.hub.events.emit("postupdate");
    assertEqual([light.alpha,light.scaleX,light.scaleY], [.017,1.028,1.031], "actual light animation/preferences are mirrored at render time with no independent drift");
    assertEqual(f.hub.events.listenerCount("postupdate"), 1, "the foreground installs one live light-copy listener");
    const mask = chair.mask;
    f.hub.events.emit("shutdown"); f.hub.events.emit("shutdown");
    assertEqual([chair.destroyed,light.destroyed,shape.destroyed,mask.destroyed], [1,1,1,1], "shutdown releases foreground, light copy and mask exactly once");
    assertEqual(f.hub.events.listenerCount("postupdate"), 0, "leaving removes the light copy callback");
  }
});

await suite("Hub integration: usable completed passages remain faint amber and respect motion preferences", () => {
  for (const cleared of [0, 1, 5]) for (const motionReduced of [false, true]) {
    const f = fixture([], cleared, motionReduced);
    for (const arch of f.geometry.ARCHES) f.hub.drawArch(arch);
    f.hub.bindPresentation(); f.hub.updateAllArchAppearances();
    for (const [i, arch] of f.geometry.ARCHES.entries()) {
      const sprite = f.hub.archSprites.get(arch.id), glow = f.hub.archGlows.get(arch.id);
      if (i > cleared) {
        assert(!sprite.visible && !glow.visible && !sprite.anims.isPlaying, "locked passages retain dark stone and stopped animation");
        continue;
      }
      assert(sprite.visible && glow.visible && sprite.mask === glow.mask, "every usable passage retains its masked painted swirl, including all five completed realms");
      assertEqual(sprite.anims.isPlaying, !motionReduced, "reduced motion stops decorative portal animation without hiding the passage");
      if (motionReduced) assertEqual(sprite.frame, 0, "the quiet portal uses a stable first frame");
      if (i < cleared) {
        assert(sprite.alpha > 0 && sprite.alpha < 0.35 && sprite.tint === 0xe9b56b, "completed portals are visibly warm and faint rather than blank or full-strength blue");
        if (!motionReduced) assert(sprite.anims.timeScale > 0 && sprite.anims.timeScale < 0.4, "completed passage motion stays slower than the next realm");
      } else assertEqual([sprite.alpha, sprite.tint, sprite.anims.timeScale], [1, null, 1], "the next passage retains the stronger original blue sprite and normal speed");
    }
    const glowTweens = f.tweens.filter(t => [...f.hub.archGlows.values()].includes(t.targets));
    assert(glowTweens.every(t => t.paused === motionReduced), "the actual presentation helper also stops glow breathing under reduced motion");
    f.state.reducedMotion = !motionReduced; f.hub.events.emit(PRESENTATION_CHANGED);
    const usable = [...f.hub.archSprites.values()].filter((sprite: any) => sprite.visible);
    assert(usable.every((sprite: any) => sprite.anims.isPlaying === motionReduced), "a live comfort-setting change updates every usable portal through the actual scene listener");
    assert(glowTweens.every(t => t.paused === !motionReduced), "the same preference change updates living light without moving its painted aperture");
    f.hub.events.emit("shutdown");
    assertEqual(f.hub.events.listenerCount(PRESENTATION_CHANGED), 0, "scene shutdown removes both appearance and decorative-motion listeners");
  }
  for (const battleCleared of [false, true]) {
    const f = fixture([], 5); f.state.realms["great-battle"] = { cleared: battleCleared };
    f.hub.enterZone("portals", false);
    assertEqual(f.hub.zoneTargets.filter((word: any) => f.geometry.ARCHES.some((arch: any) => arch.label === word.opts.word)).map((word: any) => word.opts.word), f.geometry.ARCHES.map((arch: any) => arch.label), "all five revisits are immediately registered before and after the finale, without a discovery flag");
    assert(!f.words.some(word => word.opts.word === "old paths"), "no extra old-paths command hides already usable realm names");
    assert(f.words.some(word => word.opts.word === (battleCleared ? "almanac" : "defend holdfast")), "the completed room keeps its book available while the pre-finale room retains its battle action");
  }
});

await suite("Hub integration: completed portal focus belongs to typing and releases cleanly on cancellation or station exit", () => {
  for (const motionReduced of [false, true]) {
    for (const release of ["Escape", "Backspace", "reset", "station"] as const) {
      const f = fixture([], 1, motionReduced);
      for (const arch of f.geometry.ARCHES) f.hub.drawArch(arch);
      f.hub.updateAllArchAppearances(); f.hub.enterZone("portals", false);
      const arch = f.geometry.ARCHES[0], sprite = f.hub.archSprites.get(arch.id), next = f.hub.archSprites.get(f.geometry.ARCHES[1].id);
      const rest = sprite.alpha, size = [sprite.scaleX, sprite.scaleY], before = f.objects.length;
      const label = f.words.find(word => word.opts.word === arch.label), nextLabel = f.words.find(word => word.opts.word === f.geometry.ARCHES[1].label);
      assert(label.opts.idleAlpha < nextLabel.opts.idleAlpha, "revisit names stay secondary to the next realm");
      f.type("w"); f.tick(160);
      const focused = sprite.alpha;
      assert(f.hub.typingInput.hasClaim() && f.hub.focusedCompletedPortal === arch.id && focused > rest && focused < next.alpha, "the genuinely claimed revisit brightens while remaining secondary to the next blue portal");
      assertEqual([sprite.scaleX, sprite.scaleY, f.objects.length], [...size, before], "completed-portal typing adds no scaling or competing ring effect");
      if (release === "Backspace") {
        f.key("Backspace"); f.tick(160);
        assert(f.hub.typingInput.hasClaim() && sprite.alpha === focused, "reversing the first character keeps the word selected until Backspace releases at its start");
        f.key("Backspace");
      } else if (release === "reset") f.hub.typingInput.reset();
      else if (release === "station") f.hub.enterZone("shelf", false);
      else f.key("Escape");
      f.tick(2000);
      assertEqual([sprite.alpha, f.hub.focusedCompletedPortal, f.hub.typingInput.hasClaim()], [rest, null, false], "cancellation, reset or station replacement restores the faint portal and leaves no stale claim");
    }
    const f = fixture([], 5, motionReduced);
    for (const arch of f.geometry.ARCHES) f.hub.drawArch(arch);
    f.hub.updateAllArchAppearances(); f.hub.enterZone("portals", false); f.hub.placeWren();
    const arch = f.geometry.ARCHES[0], sprite = f.hub.archSprites.get(arch.id), rest = sprite.alpha;
    f.hub.hubArrival = arch.id; f.hub.playHubArrival(); f.tick(1000);
    assertEqual([sprite.alpha, f.hub.focusedCompletedPortal], [rest, null], "actual realm-return attention never leaves an unclaimed completed portal at typing-focus brightness");
    f.type("w"); f.key("Escape"); f.type("w"); f.tick(1000);
    assert(sprite.alpha > rest && f.hub.typingInput.hasClaim(), "a rapid release and reclaim cancels the obsolete fade instead of dimming the new claim");
    f.key("Escape"); f.tick(1000);
    assertEqual(sprite.alpha, rest, "the final release stays dim after every earlier tween deadline");
    f.hub.setCompletedPortalFocus(arch, true); f.tick(160);
    assert(!f.hub.typingInput.hasClaim() && sprite.alpha > rest, "the recovery case begins with an independently focused portal and no typing claim");
    f.hub.enterZone("desk", false); f.tick(1000);
    assertEqual([sprite.alpha, f.hub.focusedCompletedPortal], [rest, null], "zone cleanup also restores an unclaimed focus left by an interrupted handoff");
  }
});

await suite("Hub integration: above-arch names and carved realm glyphs stay on their painted architecture", () => {
  const expectedGlyphs = ["mountain", "bell", "cog", "lantern", "branch"];
  const stoneX = [402, 619, 836, 1053, 1270];
  let originalGlyphs: string[] | undefined;
  for (const cleared of [0, 1, 5]) {
    const f = fixture([], cleared); f.hub.registerPortalZoneTargets();
    f.hub.placeWren();
    const actorTop = f.hub.wrenContainer.y + f.hub.wrenSprite.y - f.hub.wrenSprite.height * f.hub.wrenSprite.scaleY;
    if (cleared === 5) {
      const call = f.words.find(word => word.opts.word === "defend holdfast");
      const { x, y, fontSize, frame } = call.opts;
      const halfHeight = fontSize * 0.75 + 4;
      assertEqual([x, frame, call.entryOffsetY], [f.geometry.HUB_STATIONS.portalFloor.x, "inscription", 0],
        "the call fades into the room center without drifting over the hood");
      assert(f.geometry.ARCHES.every((arch: any) => y - halfHeight > arch.baseY), "the summons clears all five portals");
      assert(y + halfHeight < actorTop - 4, "the floor inscription stays above Wren through the breathing cycle");
    }
    const labels = f.words.filter(word => f.geometry.ARCHES.some((arch: any) => arch.label === word.opts.word)).sort((a,b) => a.opts.x-b.opts.x);
    for (const word of labels) {
      const arch = f.geometry.ARCHES.find((arch: any) => arch.label === word.opts.word);
      assert(word.opts.outline, "realm names retain glyph contrast against the painted bookcase");
      assertEqual(word.opts.x, arch.x, "every nameplate shares its own painted door center");
      // A deliberately generous 1.5em line plus full banner padding also
      // contains the quieter inscription rule and its small shadow.
      const halfHeight = (word.opts.fontSize * 1.5 + bannerPadY) / 2;
      assert(word.opts.y - halfHeight >= 250 && word.opts.y + halfHeight < 296 / backdrop.height * 1080 - 8, "the full plate stays below the caption lane and above the painted keystone");
      assert(actorTop - 4 > word.opts.y + halfHeight, "Wren's full head bounds stay below every nameplate, including the centered Forge revisit");
      assert(word.opts.y + halfHeight < 575 / backdrop.height * 1080, "the plate clears the measured chair crest instead of returning to its threshold overlap");
    }
    for (let i = 1; i < labels.length; i++) assert(labels[i-1].opts.x + labels[i-1].width/2 + 8 < labels[i].opts.x-labels[i].width/2, "measured complete titles leave a readable gap to the next nameplate");
    const carvings: any[] = [], calls: any[] = [];
    const drawStone = f.hub.drawArchKeystone.bind(f.hub), drawGlyph = f.hub.drawKeystoneGlyph.bind(f.hub);
    f.hub.drawArchKeystone = (arch: any, tone: string) => { const before = f.objects.length; drawStone(arch, tone); carvings.push({ arch, tone, g: f.objects[before] }); };
    f.hub.drawKeystoneGlyph = (g: any, glyph: string, x: number, y: number, color: number, alpha: number) => {
      const start = g.ops.length; drawGlyph(g, glyph, x, y, color, alpha); calls.push({ glyph, x, y, color, alpha, ops: g.ops.slice(start) });
    };
    f.hub.drawArchLabels();
    assertEqual(carvings.length, 5, "actual chapter-state rendering creates one keystone for every realm, including the next available one");
    assertEqual(calls.length, 10, "each carving has one recessed edge and one visible realm glyph");
    const faces = calls.filter((_: any, i: number) => i % 2);
    assertEqual(faces.map((call: any) => call.glyph), expectedGlyphs, "the five canonical realms keep their own symbols in every progress state");
    const signatures = faces.map(glyphSignature);
    assertEqual(new Set(signatures).size, 5, "realm identity is five distinct drawn shapes rather than a shared lock");
    if (originalGlyphs) assertEqual(signatures, originalGlyphs, "progress changes state treatment without replacing a realm's carved symbol");
    else originalGlyphs = signatures;
    for (const [i, { arch, tone, g }] of carvings.entries()) {
      const expectedTone = i < cleared ? "cleared" : i === cleared ? "next" : "locked";
      assertEqual(tone, expectedTone, "saved progress gives completed, available, and locked stones the correct treatment");
      assertEqual([faces[i].color, faces[i].alpha], tone === "cleared" ? [0xe0bf70, 0.96] : tone === "next" ? [0x9bdaed, 0.96] : [0x8b877d, 0.64], "finished brass, available blue, and locked muted gray remain distinct");
      assertClose(faces[i].x / 1920 * backdrop.width, stoneX[i], 2.5, "the glyph is horizontally carved into its independently measured stone");
      assertClose(faces[i].y / 1080 * backdrop.height, 309.5, 1.5, "the glyph face is centered on the painted keystone face");
      const bounds = inkBounds(g.ops);
      assert(bounds.left / 1920 * backdrop.width >= stoneX[i] - 15 && bounds.right / 1920 * backdrop.width <= stoneX[i] + 15 && bounds.top / 1080 * backdrop.height >= 295 && bounds.bottom / 1080 * backdrop.height <= 327, "all carved ink, completion chevron, and local light fit the painted keystone");
      assert(!g.ops.some((op: DrawOp) => ["arc", "fillCircle", "fillRoundedRect", "strokeRoundedRect"].includes(op.name)), "the stone never gains a generic lock or a detached badge surround");
      const afterFace = g.ops.slice(g.ops.indexOf(faces[i].ops.at(-1)) + 1);
      const completionPoints = afterFace.filter((op: DrawOp) => op.name === "moveTo" || op.name === "lineTo").map((op: DrawOp) => op.args);
      assertEqual(completionPoints.length, tone === "cleared" ? 3 : 0, "only completed realms add a separate completion mark after their unchanged symbol");
      if (tone === "cleared") assert(completionPoints[0][0] < completionPoints[1][0] && completionPoints[1][0] < completionPoints[2][0] && completionPoints[1][1] > completionPoints[0][1] && completionPoints[2][1] < completionPoints[0][1], "the completion stroke reads as a rising chevron instead of another lock or flat underline");
      assertEqual(g.ops.filter((op: DrawOp) => op.name === "fillEllipse").length, tone === "locked" ? 0 : 1, "the locked carving has no available/completed light wash");
    }
    const profile = f.words.find(word => word.opts.word === "profile");
    assert(profile.opts.x + profile.width/2 < 1920 && profile.opts.x-profile.width/2 > 1700 && profile.opts.y >= 85 && profile.opts.y < 140, "profile is a contained top-right utility below Pause");
    profile.onClaim({});
    assertEqual(f.stationFocus, [], "claiming the utility never lights an unrelated account object in the painting");
  }
  const f = fixture(); f.hub.drawRuna(); const figure = f.hub.runaSprite;
  assert(figure.x + figure.width*figure.scaleX/2 < f.geometry.ARCHES[0].x - (advances["Winter Mountain"]*24+bannerPad)/2, "foreground Runa clears the complete first nameplate");
  assert(f.geometry.RUNA_DESK_STATION.targetY > figure.y && f.geometry.RUNA_DESK_STATION.targetY < 1080, "Runa's command stays at her foreground feet inside the canvas");
  assert(f.geometry.HUB_STATIONS.almanac.x < 330 && f.geometry.HUB_STATIONS.almanac.y > 640 && f.geometry.HUB_STATIONS.almanac.y < 740, "the book action is on the painted desk rather than behind Runa");
});

await suite("Hub integration: empty and full shelves use the painted cabinet and clean every fixed display after leaving", () => {
  const ids = Object.keys(RELICS);
  for (const inventory of [[], ["unknown-item"], ["unknown-item", ...ids, "unknown-item"]]) {
    const f = fixture(inventory); f.hub.drawDisplayShelf();
    const count = inventory.filter(id => !!RELICS[id]).length;
    const tiles = f.hub.shelfDisplayObjects.filter((o: any) => o.children.length);
    assertEqual(tiles.length, Math.min(count, 20), "unknown ids cannot leave gaps or create off-cabinet rows");
    for (const tile of tiles) {
      // Actual cabinet door inset and shelf surfaces measured in the source painting.
      const x = tile.x/1920*backdrop.width, y = tile.y/1080*backdrop.height;
      assert(x >= 1510 && x <= 1605, "keepsakes remain inside the painted cabinet's narrow inset");
      assert([387, 462, 540, 604].some(surface => Math.abs(surface-y)<3), "each row rests on a real shelf surface");
    }
    assert(f.objects.some(o => typeof o.text === "string" && (count ? o.text.includes(`${count} keepsake`) : o.text.includes("empty"))), "a visible count or empty explanation identifies this station");
    assert(!f.objects.some(o => o.ops.some((op: any) => ["fillRoundedRect", "strokeRoundedRect"].includes(op.name))), "shelf contents do not create a floating interface grid over the cabinet");
    assertEqual(f.breaths, [], "shelf solids never idle-bob above their supporting wood");
    const old = [...f.hub.shelfDisplayObjects]; f.hub.clearShelfDisplay(); f.hub.clearShelfDisplay(); f.tick(2000);
    assert(old.every(o => o.destroyed === 1) && f.hub.shelfDisplayObjects.length === 0, "leaving destroys each displayed object exactly once");
    assertEqual(f.tweens.length, 0, "late alpha-entry callbacks cannot resurrect an already cleared shelf");
  }
  const live = fixture(ids); live.hub.drawDisplayShelf(); live.tick(2000);
  assert(live.tweens.length > 0 && live.tweens.every(t => !["x", "y", "scaleX", "scaleY"].some(key => key in t)), "settled shelf entrances change opacity only and leave physical support coordinates fixed");
});

await suite("Hub integration: shelf commands truly type, open the book once and restore input to the initiating station", () => {
  for (const zone of ["shelf", "desk", "portals"]) {
    const f = fixture(["hunters-horn"], zone === "portals" ? 5 : 0);
    if (zone === "portals") f.state.realms["great-battle"] = { cleared: true };
    f.hub.enterZone(zone, false);
    const book = f.words.find(word => word.opts.word === "almanac");
    assert(book && f.hub.typingInput, "the initiating station registers a genuine book word");
    if (zone === "shelf") {
      const back = f.words.find(word => word.opts.word === "portals");
      assert(book.opts.x >= 1690 && back.opts.x >= 1690 && book.opts.y > 780 && back.opts.y < 980, "both real shelf actions are readable beside the cabinet");
    }
    f.type("almanac"); f.tick(320);
    assert(f.hub.openingUtilityScene && f.launches.length === 0, "native success starts the original short book-opening beat");
    f.hub.openAlmanac(); f.hub.resumeAfterAlmanac();
    assertEqual([f.hub.almanacReturnZone, f.hub.openingUtilityScene, f.launches.length], [zone, true, 0], "duplicate opens or an early pause-resume cannot redirect the station");
    f.tick(210);
    assertEqual([f.launches.length, f.launches[0].key, f.paused(), f.keyboard.size], [1, "AlmanacScene", true, 0], "the launched overlay takes exclusive typing ownership once");
    assertEqual([f.hub.zoneTargets.length, f.hub.hintsCovered], [0, true], "room commands and Escape hint cannot show through the margins");
    if (zone === "shelf") {
      assert(f.hub.shelfCaptions.length === 2 && f.hub.shelfCaptions.every((t: any) => !t.visible), "hide both shelf instructions");
      assert(f.hub.shelfTiles[0].visible && !f.hub.shelfNote.visible && !f.hub.shelfMarker.visible, "physical keepsakes remain without the inspection overlay");
    }
    f.type("portals");
    assertEqual([f.hub.activeZone, f.hub.typingInput.getTypingBuffer()], [zone, ""], "book-overlay keystrokes cannot leak into the paused chamber");
    f.resumeBook();
    assert(!f.hub.hintsCovered && f.hub.shelfCaptions.every((t: any) => t.visible), "the initiating station gets its controls back");
    assertEqual([f.hub.activeZone, f.hub.openingUtilityScene, f.hub.almanacOverlayOpen, f.keyboard.size], [zone, false, false, 1], "closing restores the initiating desk or shelf and one input listener");
    f.type(zone === "portals" ? "shelf" : "portals"); f.tick(320);
    assertEqual(f.hub.activeZone, zone === "portals" ? "shelf" : "portals", "the first full native navigation command works after closing the book");
    assertEqual(f.hub.typingInput.getTypingBuffer(), "", "replacing station targets leaves no invisible shared prefix");
  }
});

await suite("Shelf inspection follows earned items through the last cabinet row and wraps without touching the save", () => {
  const ids = Object.keys(RELICS);
  const f = fixture(ids);
  const before = JSON.stringify(f.state);
  f.hub.enterZone("shelf", false);
  const note = () => f.hub.shelfNote?.children.map((child: any) => child.text).filter(Boolean);
  const shelf = () => f.hub.playReadout();
  assertEqual(shelf().presentation, "browse", "shelf inspection offers keys on demand");
  assertEqual([shelf().back, shelf().arrows, shelf().words.map((word: any) => word.remaining)], ["Portals", "shelf", ["almanac"]],
    "the visible Portals key leaves the book as the only typed shelf suggestion");
  f.type("po");
  assertEqual([shelf().back, shelf().words[0].remaining], ["Release", "rtals"], "the original typed return is still tracked");
  assert(shelf().task.includes("Release") && !shelf().task.includes("arrows"), "the shelf teaches release while arrows are unavailable");
  f.key("Escape");
  for (const id of ids) {
    const record = keepsakeNotes(id)!;
    assert(note().includes(record.name) && note().includes(record.flavor) && note().includes(record.use), "each reachable object has a description and a use");
    f.key("ArrowRight");
  }
  assertEqual(f.hub.shelfIndex, 0, "the final item wraps to the first");
  f.key("ArrowLeft");
  assertEqual(f.hub.shelfIndex, ids.length - 1, "the first item wraps to the last");
  f.type("al"); f.key("ArrowRight");
  assertEqual(f.hub.shelfIndex, ids.length - 1, "arrows cannot steal a half-typed book command");
  f.key("Escape"); f.key("Escape");
  assertEqual([f.hub.shelfNote, f.hub.shelfMarker, f.hub.shelfTiles], [null, null, []], "no caption remains after leaving");
  assertEqual(JSON.stringify(f.state), before, "inspection does not equip, remove or award anything");
});

await suite("Library reflections wait for the reader through a mistake and a released word in every realm", () => {
  for (let cleared = 1; cleared <= 5; cleared++) {
    const f = fixture([], cleared, true);
    for (const arch of f.geometry.ARCHES) f.hub.drawArch(arch);
    f.hub.updateAllArchAppearances(); f.hub.enterZone("portals", false); f.hub.placeWren();
    let speaker = "", text = "";
    f.hub.narration = {
      currentText: () => text, speaker: () => speaker,
      sayRaw(line: string, opts: { speakerName: string }) { speaker = opts.speakerName; text = line; },
      clearAfter(ms: number) { f.hub.time.delayedCall(ms, () => { text = speaker = ""; }); },
      clear() { text = speaker = ""; },
      say(line: string) { speaker = "Runa"; text = line; },
    };
    f.hub.hubArrival = f.geometry.ARCHES[cleared - 1].id;
    f.hub.playHubArrival();
    const thought = f.hub.playReadout().caption;
    assert(thought && speaker === "Wren", "a return starts with Wren");
    f.tick(30000); f.type("z"); f.type("w"); f.key("Escape"); f.tick(30000);
    const later = f.hub.playReadout();
    assertEqual([later.speaker, later.caption, later.task], ["Wren", thought, ""], "no expiry or competing instruction");
    f.type("runa"); f.tick(500);
    assertEqual([f.hub.activeZone, speaker], ["desk", "Runa"], "a chosen station takes over without another Continue");
  }
});

await suite("Hub phone readout keeps the next arch separate from earned visits and locks travel during the fade", () => {
  for (let cleared = 0; cleared <= 5; cleared++) {
    const f = fixture([], cleared);
    f.hub.enterZone("portals", false);
    const paths = f.geometry.ARCHES.slice(0, cleared).map((a: any) => a.label);
    const display = f.hub.playReadout();
    const next = f.geometry.ARCHES[cleared]?.label ?? "defend holdfast";
    assertEqual(display.revisits, paths, "only completed arches appear as return paths");
    assertEqual(display.words.map((w: any) => w.remaining), [next, ...paths, "runa", "shelf", "profile"],
      "the next chapter, keepsakes and profile remain directly typeable");
    f.type(next.toLowerCase());
    const travelling = f.hub.playReadout();
    assertEqual([travelling.automatic, travelling.words, travelling.task], [true, undefined,
      cleared === 5 ? "Returning to Holdfast…" : "Entering " + next + "…"], "no other destination during the exit");
  }
  const f = fixture([], 5);
  f.state.realms["great-battle"] = { cleared: true };
  f.hub.enterZone("portals", false);
  f.hub.narration.currentText = () => "Your story is in the Almanac.";
  assertEqual(f.hub.playReadout().task, "", "one homecoming instruction at a time");
  f.type("winter mountain");
  assertEqual(f.hub.playReadout().task, "Entering Winter Mountain…", "the quiet arch still accepts its full name");
});

await suite("Library: only the active arch with a saved place promises to resume", () => {
  for (let cleared = 0; cleared < 5; cleared++) {
    for (const saved of [false, true]) {
      const f = fixture([], cleared);
      const next = f.geometry.ARCHES[cleared];
      const other = f.geometry.ARCHES[(cleared + 4) % 5];
      Object.assign(f.state, { checkpoint: { scene: (saved ? next : other).sceneKey, step: "arrival", data: {} } });
      f.hub.enterZone("portals", false);
      f.hub.drawArchLabels();
      const verb = saved ? "resume" : "enter";
      assertEqual(f.objects.filter(o => o.text?.startsWith("type to ")).map(o => [o.x, o.text]),
        [[next.x, "type to " + verb]], "the plaque stays inside the matching arch");
      const display = f.hub.playReadout();
      assertEqual([display.task, display.travel], ["", verb], "the phone puts that verb beside the destination only once");
      assertEqual(display.words[0].remaining, next.label, "the player types the name, never the verb");
      f.type(next.label.toLowerCase());
      assertEqual(f.hub.playReadout().task, (saved ? "Resuming " : "Entering ") + next.label + "…",
        "the same destination survives the fade");
    }
  }
});

await suite("Hub account changes close any overlay before starting the title, once", () => {
  const { hub } = fixture();
  hub.almanacOverlayOpen = true;
  const transitions: string[] = [];
  Object.assign(hub.scene, { stop: (key: string) => transitions.push("stop " + key), start: (key: string) => transitions.push("start " + key) });
  hub.returnForOwner(); hub.returnForOwner();
  assertEqual(transitions, ["stop AlmanacScene", "stop ChapterPauseMenu", "start TitleScene"], "no book or pause overlay left in front of the next player");
});

await suite("Runa's desk: the next arch works here, with the same checkpoint and no second action during travel", () => {
  for (let cleared = 0; cleared < 5; cleared++) {
    for (const saved of [false, true]) {
      const f = fixture([], cleared);
      const next = f.geometry.ARCHES[cleared];
      if (saved) Object.assign(f.state, { checkpoint: { scene: next.sceneKey, step: "arrival", data: {} } });
      const travel: unknown[] = [];
      f.hub.onEnterPortal = (...args: unknown[]) => travel.push(args);
      let card = 0;
      f.hub.drawDeskBookmark = () => card++;
      f.hub.drawArchLabels();
      f.hub.enterZone("desk", false);
      const page = f.hub.playReadout();
      assertEqual(card, cleared ? 1 : 0, "the first stamp earns the desk bookmark");
      assert(f.hub.portalInstructionObjects.length && f.hub.portalInstructionObjects.every((o: any) => o.visible), "the lit arch stays labelled at the desk");
      assertEqual(page.words.map((w: any) => w.remaining), [next.label, "almanac"], "next arch then the book");
      assertEqual([page.task, page.travel], ["", saved ? "resume" : "enter"], "the arch's action belongs with its inscription");
      f.type("al");
      assert(!f.hub.playReadout().task && !f.hub.playReadout().travel, "no competing travel prompt during a different word");
      f.key("Escape");
      f.type(next.label.toLowerCase());
      f.type("portals");
      assertEqual(f.hub.playReadout().task, (saved ? "Resuming " : "Entering ") + next.label + "…", "one trip through the correct arch");
      f.tick(330);
      assertEqual(travel, [[next.sceneKey, false]], "a new chapter or checkpoint, never a revisit");
    }
  }
  const defense = fixture([], 5);
  let starts = 0;
  defense.hub.enterGreatBattle = () => { starts++; };
  defense.hub.enterZone("desk", false);
  const call = defense.hub.playReadout();
  assertEqual([call.task, call.travel, call.revisits], ["", "defend", []], "the desk promotes the defense without repeating the command");
  assertEqual(call.words.map((w: any) => w.remaining), ["defend holdfast", "almanac"], "the battle and the book are distinct choices");
  defense.type("defend");
  defense.key("Escape");
  assertEqual(starts, 0, "releasing the command keeps Wren at the desk");
  defense.type("defend holdfast");
  defense.type("portals");
  defense.tick(330);
  assertEqual(starts, 1, "the desk starts exactly one trip to the wall");
  const finished = fixture([], 5);
  finished.state.realms["great-battle"] = { cleared: true, choices: {} };
  finished.hub.enterZone("desk", false);
  assertEqual(finished.hub.playReadout().words.map((w: any) => w.remaining), ["almanac"], "no phantom next arch after all five realms");
});
