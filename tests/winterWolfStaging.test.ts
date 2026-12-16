import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertClose, assertEqual, suite } from "./_assert";
import { advanceDurationMs, dangerRamp, splitChildPositions } from "../src/game/movingWordMath";
import { winterWolfResponse } from "../src/game/winterWolfResponse";
import { circlerY } from "../src/game/winterMechanics";

function source(path: string) {
  const url = new URL(path, import.meta.url);
  return ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
}
function constants(file: ts.SourceFile, names: readonly string[]): string {
  return file.statements.filter(ts.isVariableStatement).flatMap(statement =>
    statement.declarationList.declarations.filter(declaration => names.includes(declaration.name.getText(file)))
      .map(declaration => `const ${declaration.getText(file)};`)).join("\n");
}
const winterSource = source("../src/scenes/WinterMountainScene.ts");
const winterClass = winterSource.statements.find(ts.isClassDeclaration)!;
const winterMethods = ["spawnWolf", "spawnBoss", "drawBossInto", "makeWolfSnowFooting", "quietLordIntrusionAnchor"].map(name =>
  winterClass.members.find(member => member.name?.getText(winterSource) === name)!.getText(winterSource));
const wolfSource = source("../src/game/wolf.ts");
const wolfFunction = wolfSource.statements.find(statement => ts.isFunctionDeclaration(statement) &&
  statement.name?.text === "makeWolfSprite")!;
const wolfCode = ts.transpileModule(`${constants(wolfSource, ["PACK_DISPLAY_HEIGHT", "LEADER_DISPLAY_HEIGHT"])}
  ${wolfFunction.getText(wolfSource).replace(/^export\s+/, "")}`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const makeWolfSprite = new Function("applySceneActorLighting", `${wolfCode}; return makeWolfSprite;`)(() => {});
const winterCode = ts.transpileModule(`${constants(winterSource, [
  "BOSS_PHRASE", "BOSS_ADVANCE_MS", "BOSS_SPAWN_X", "BOSS_SPAWN_Y",
  "PACK_REACH", "PACK_SCALE", "LEADER_REACH", "CLOAK_EDGE", "WOLF_KNOCKBACK_PAUSE_MS", "DANGER_RAMP_START", "SPAWN_SLOTS",
])}
  class Winter { static spawnSlots = SPAWN_SLOTS; ${winterMethods.join("\n")} }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
class Enemy {
  constructor(readonly config: Record<string, any>) {}
}
const Winter = new Function("winterWolfResponse", "MovingWordEnemy", "circlerY", "makeWolfSprite", "addLocalGroundShadow", "addContainerWake", "PALETTE_HEX", "Phaser",
  `${winterCode}; return Winter;`)(() => () => {}, Enemy, circlerY, makeWolfSprite, () => ({}), () => {}, { frost: 0xabcdef },
    { Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) } });

class MarkGraphics {
  ellipses = 0;
  strokes: Array<readonly number[]> = [];
  grains: Array<readonly number[]> = [];
  lineStyle() { return this; }
  fillStyle() { return this; }
  fillEllipse() { this.ellipses += 1; return this; }
  lineBetween(...points: number[]) { this.strokes.push(points); return this; }
  fillCircle(...points: number[]) { this.grains.push(points); return this; }
}

await suite("Winter Old One: a right-side threat enters and faces toward Wren without changing its deadlines", () => {
  const winter = new Winter();
  const pngHeight = readFileSync(new URL("../art/wolf/wolf-leader.png", import.meta.url)).readUInt32BE(20);
  const sprite = {
    height: pngHeight, scaleX: 1, scaleY: 1, originX: 0, originY: 0,
    setOrigin(x: number, y: number) { this.originX = x; this.originY = y; return this; },
    setScale(scale: number) { this.scaleX = this.scaleY = scale; return this; },
  };
  Object.assign(winter, {
    scale: { width: 1920 }, wolves: [], activeTargets: [], typingInput: {}, waveActive: true,
    wrenContainer: { x: 960, y: 842 },
    director: { advanceMs: (base: number) => base },
    makeWolfFrostRim: () => ({}),
    add: {
      container(x: number, y: number) {
        return { x, y, alpha: 1, depth: 0, children: [] as unknown[], scale: 1,
          setScale(scale: number) { this.scale = scale; return this; },
          setDepth(depth: number) { this.depth = depth; return this; },
          setAlpha(alpha: number) { this.alpha = alpha; return this; },
          add(child: unknown) { this.children.push(child); return this; },
        };
      },
      image(_x: number, _y: number, key: string) {
        assertEqual(key, "wolf-leader", "the accepted leader artwork is preserved");
        return sprite;
      },
      graphics: () => new MarkGraphics(),
    },
  });
  winter.spawnBoss(725);
  const enemy = winter.boss as Enemy;
  assert(enemy.config.container.x > 1920, "the right-side threat enters from the right edge");
  const watcher = enemy.config.container.children[0];
  assertEqual([watcher.x, watcher.y, watcher.scale], [16, -18, 0.50],
    "the waiting leader sits farther up the bank than the live pack");
  assertEqual([enemy.config.restX, enemy.config.restY, enemy.config.wrenX], [1450, 800, 1306],
    "the leader reaches the cloak with its muzzle while keeping its old rest slot");
  assert(sprite.scaleX < 0, "the real feet-anchored sprite helper mirrors its face left toward Wren");
  assertClose(sprite.scaleY * pngHeight, 330, 0.00001, "the Old One keeps its authored display height");
  assertEqual([sprite.originX, sprite.originY], [0.5, 1], "the painted paws stay feet-anchored");
  assertEqual([enemy.config.advanceMs, enemy.config.entranceMs, enemy.config.entranceDelayMs], [17000, 1100, 725],
    "the director base, entrance time and caller's delay are exact");
  assertEqual([enemy.config.word, enemy.config.manualAttach, enemy.config.caseSensitive, enemy.config.anchorOffsetY],
    ["the Old One, STIRRING.", true, true, -382], "the ward and exact title remain intact above the leader");
  assert(-enemy.config.anchorOffsetY - 26 > sprite.scaleY * pngHeight * 1.03 + 6,
    "the whole phrase clears the leader's moving mane and the lit metal");
  const mane = enemy.config.restY + watcher.y - sprite.scaleY * pngHeight * watcher.scale * 1.03 - 6;
  const pack = new Winter();
  Object.assign(pack, { ...winter, wolves: [], drawWolfInto: () => {} });
  pack.spawnWolf(2040, 1320, 850, "frost", 0, 9500, true, true);
  const flank = pack.wolves[0].config;
  assert(mane > flank.restY + flank.anchorOffsetY + 24, "the waiting leader's mane stays below all four pack words");
  assertEqual(winter.wolves, [enemy], "the same single boss enters the live pack");
});

await suite("Winter wolf contact: broken snow grains replace the hard floating shelf", () => {
  const winter = new Winter();
  Object.assign(winter, { add: { graphics: () => new MarkGraphics() } });
  for (const isBoss of [false, true]) {
    const marks = winter.makeWolfSnowFooting(isBoss) as MarkGraphics;
    assertEqual(marks.ellipses, 0, "the contact drawing contains no continuous snow platform");
    assert(marks.strokes.length >= 3 && marks.grains.length >= 2, "small broken snow marks retain visible contact");
    assert(marks.strokes.every(([x1, y1, x2, y2]) => Math.abs(x2 - x1) <= 13.00001 && Math.abs(y1) <= 3 && Math.abs(y2) <= 4),
      "separate short strokes stay at the paw line rather than forming a raised shelf");
    assert(marks.grains.every(([, y, radius]) => Math.abs(y) <= 3 && radius <= 1.8),
      "snow grains remain small and close to the same foot line");
  }
});

await suite("Winter intrusion: the transient scar clears narration, wolves and live ward words", () => {
  const winter = new Winter();
  const slots = Winter.spawnSlots as Array<{ x: number; y: number }>;
  const scarHalfHeight = (32 + 58) / 2; // actual shared intrusion defaults
  const earliestWardTop = Math.min(...slots.map((slot) => slot.y - 278 - 24));
  for (const captionBottom of [200, 275, 320]) {
    Object.assign(winter, {
      scale: { width: 1920, height: 1080 },
      narration: { bottom: () => captionBottom },
      wolves: slots.map((slot, index) => ({
        container: { ...slot, scene: true },
        isDefeated: () => false, advanceProgress: () => index / slots.length,
      })),
    });
    const anchor = winter.quietLordIntrusionAnchor();
    assertEqual(anchor.x, slots.at(-1)!.x, "the most advanced live threat still owns the horizontal cue");
    assert(anchor.y - scarHalfHeight >= captionBottom + 24, "the entire scar leaves a readable gap below the held wave caption");
    assert(anchor.y + scarHalfHeight + 40 < earliestWardTop, "the scar cannot cross the earliest authored wolf label or its head");
    winter.wolves = [];
    const fallback = winter.quietLordIntrusionAnchor();
    assertEqual(fallback, { x: 960, y: anchor.y }, "without a live threat the same clear lane remains centered");
  }
});


await suite("Winter pack labels: all four words stay clear as the wolves approach Wren", () => {
  const winter = new Winter(), configs: any[] = [], tweens: any[] = [], timers: any[] = [], registered: any[] = [], anchors: any[] = [];
  const noop = () => {};
  const body = (x: number, y: number) => ({ x, y, scaleX: 1, scaleY: 1, scene: true,
    setDepth() { return this; }, setAlpha() { return this; }, setScale(x: number, y = x) { this.scaleX = x; this.scaleY = y; return this; }, addAt: noop, destroy() { this.scene = false; } });
  Object.assign(winter, { scale: { width: 1920 }, wrenContainer: { x: 960, y: 842 }, wolves: [], activeTargets: [], waveActive: true,
    typingInput: { register: (target: any) => registered.push(target), unregister: (target: any) => registered.splice(registered.indexOf(target), 1) },
    add: { container: body, graphics: () => ({ fillStyle: noop, fillEllipse: noop, lineStyle: noop, strokeEllipse: noop, destroy: noop }) }, drawWolfInto: noop, returnWrenToRest: noop,
    afterWolfDefeated: noop, onWolfHit: noop,
    tweens: { add(options: any) { const tween = { ...options, stop() { this.stopped = true; } }; tweens.push(tween); return tween; }, killTweensOf: noop },
    time: { delayedCall(ms: number, next: () => void) { const timer = { ms, next, remove: noop }; timers.push(timer); return timer; } },
  });
  const slots = Winter.spawnSlots as Array<{ x: number; y: number }>;
  const words = ["glacier", "ledge", "frostbite", "blizzard"];
  slots.forEach((slot, i) => {
    winter.spawnWolf(slot.x < 960 ? -120 : 2040, slot.x, slot.y, words[i], i * 200, 12500, i === 3);
    const config = (winter.wolves.at(-1) as Enemy).config; configs.push(config);
    assertEqual([config.wordAnchorX, config.anchorOffsetY, config.fontSize], [slot.x, -278, 34], "each answer keeps a stable horizontal lane");
    assert(-config.anchorOffsetY - 24 > 245 * config.container.scaleY * 1.03 + 6, "the word clears the ruff and its frost during the idle breath");
    assertEqual([config.restX, config.restY, config.wrenX, config.advanceMs, config.entranceMs, config.entranceDelayMs],
      [slot.x, slot.y, 960 + Math.sign(slot.x - 960) * (46 + 290 * 0.68), 12500, 700, i * 200],
      "the muzzle stops by the cloak without changing the deadline or stagger");
    assert(Math.abs(config.wrenX - slot.x) >= 90, "even the closest flank visibly advances");
    assertEqual(config.word, words[i], "the existing target strings remain exact");
  });
  winter.spawnWolf(-120, 320, 820, "frost", 0, 16000, false, false);
  const lesson = winter.wolves.pop().config;
  assertEqual([lesson.wordAnchorX, lesson.anchorOffsetY], [undefined, -212],
    "a lesson word follows its moving wolf without the pack's extra clearance");
  const movingSource = source("../src/game/movingWordEnemy.ts"), owner = movingSource.statements.find(ts.isClassDeclaration)!;
  const code = ts.transpileModule(owner.getText(movingSource).replace(/^export /, ""), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  class Target {
    x: number; y: number; destroyed = false; danger = 0;
    constructor(readonly opts: any) { this.x = opts.x; this.y = opts.y; }
    setDepth() {} playEntryWake() {} setAnchorX(x: number) { this.x = x; } setAnchorY(y: number) { this.y = y; }
    getAnchorX() { return this.x; } getAnchorY() { return this.y; } setDanger(danger: number) { this.danger = danger; }
    isComplete() { return false; } destroy() { this.destroyed = true; }
  }
  const RuntimeEnemy = new Function("TextWordTarget", "advanceDurationMs", "dangerRamp", "splitChildPositions", "attachWordBodyAnchor",
    "playBodyImpact", "playBodyTypePulse", "playClaimLine", "PALETTE_HEX", `${code}; return MovingWordEnemy;`)(
    Target, advanceDurationMs, dangerRamp, splitChildPositions,
    (_scene: unknown, ownBody: any, point: () => { x: number; y: number }, options: any) => {
      const anchor = { ownBody, point, options, destroyed: false, destroy() { this.destroyed = true; } }; anchors.push(anchor); return anchor;
    }, noop, noop, noop, { frost: 1, brass: 2 });
  // A slow player can still be working through the pack after 17s.
  // The leader must not spend that time advancing without a typeable name.
  const guardBody = body(1450, 800);
  const guard = new RuntimeEnemy({ ...configs[0], container: guardBody, wordAnchorX: undefined,
    restX: 1450, restY: 800, wrenX: 1306, manualAttach: true, advanceMs: 17000 });
  const before = tweens.length;
  guard.beginLiveAdvance();
  assert(!guard.target && !tweens.slice(before).some(t => t.x === 1306),
    "the hidden name cannot attack before the pack falls");
  const timerCount = timers.length;
  guard.attachWord(660); guard.attachWord(660);
  assertEqual([registered.length, timers.length - timerCount, timers.at(-1).ms], [1, 1, 660],
    "one answer starts one clock, only after the snow clears");
  timers.at(-1).next();
  assertEqual([tweens.at(-1).x, tweens.at(-1).duration], [1306, 17000],
    "once exposed the leader gives the full deadline");
  guard.dismiss(); anchors.length = 0;
  const enemies = configs.map(config => {
    config.container.x = config.restX;
    const enemy = new RuntimeEnemy(config); enemy.attachWord(); enemy.startAdvance();
    const advance = tweens.at(-1);
    assertEqual([advance.x, advance.duration], [config.wrenX, 12500], "the original full advance deadline remains exact with separated labels");
    return { enemy, config, advance };
  });
  for (const progress of [.1, .5, .9, .99]) {
    for (const { enemy, config, advance } of enemies) {
      config.container.x = config.restX + (config.wrenX - config.restX) * progress;
      assert(Math.abs(config.container.x - 960) > 290 * config.container.scaleX + 46,
        "the painted muzzle stays outside the cloak while there is still time");
      assertClose(enemy.advanceProgress(), progress, 1e-6, "relative threat tracks the same clock");
      advance.onUpdate({ progress });
      assertEqual(enemy.target.getAnchorX(), config.restX, "late convergence cannot merge either side's target labels");
      assert(config.container.y <= 850, "no wolf crosses into the console");
      assertEqual(enemy.target.getAnchorY(), config.container.y - 278,
        "the word keeps its clearance as the circler changes height");
    }
    const xs = enemies.map(({ enemy }) => enemy.target.getAnchorX()).sort((a, b) => a - b);
    assert(xs.slice(1).every((x, i) => x - xs[i] >= 300), "all concurrent answer centers retain at least 300px separation even at body overlap");
  }
  assertEqual(configs.filter(config => config.verticalOffset === circlerY).length, 1,
    "one pack member follows the upper snowbank");
  const labelHalfHeight = 30;
  assert(enemies.every(({ enemy }) => enemy.target.getAnchorY() - labelHalfHeight > 430 && enemy.target.getAnchorY() + labelHalfHeight < 860),
    "regular labels stay below the large reading-card zone and above the fixed HUD");
  assert(enemies.every(({ enemy }) => Math.abs(enemy.target.getAnchorX() - 960) >= 300), "the stable lanes stay outside Wren's hood and typing-lean area");
  assertEqual(anchors.map(anchor => anchor.ownBody), configs.map(config => config.container), "each original tether remains attached to its own actual moving wolf");
  assertEqual(anchors.map(anchor => anchor.point().x), slots.map(slot => slot.x), "tether endpoints continue to the visible stable answers");
  for (const { enemy, config } of enemies) {
    enemy.knockBack(260, 2600); const retreat = tweens.at(-1);
    config.container.x = (config.wrenX + config.restX) / 2; retreat.onUpdate();
    assertEqual(enemy.target.getAnchorX(), config.restX, "thunder knockback cannot drag a label across another lane");
    assertEqual([retreat.duration, retreat.x, retreat.y], [260, config.restX, config.restY], "thunder's original retreat geometry and time remain untouched");
    config.container.x = config.restX; config.container.y = config.restY; retreat.onComplete();
    assertEqual(timers.at(-1).ms, 2600, "the caller's original re-advance pause stays exact");
  }
  const frozen = enemies[0].enemy, frozenTarget = frozen.target;
  frozen.freeze(900);
  assert(frozen.isFrozen() && frozen.target === frozenTarget, "an existing freeze keeps the same readable target and its lane");
  assertEqual(timers.at(-1).ms, 900, "freeze retains the caller's original duration");
  timers.at(-1).next();
  assert(!frozen.isFrozen() && frozen.target === frozenTarget, "thaw resumes the same word without duplicating a target or tether");
  assertEqual([frozen.target.getAnchorX(), anchors.length, registered.length], [slots[0].x, slots.length, slots.length],
    "thaw does not move a stable answer or create an extra connected lane");
  for (const { enemy } of enemies) enemy.dismiss();
  assertEqual([registered.length, winter.activeTargets.length], [0, 0], "a wipe or scene cleanup removes every lane's gameplay target");
  assert(anchors.every(anchor => anchor.destroyed) && enemies.every(({ enemy }) => enemy.target === null),
    "dismissal releases the original connected labels and tethers without orphan update owners");
});

await suite("Winter wolves: frost belongs to the running wolf and brass follows only the Old One", () => {
  for (const leader of [false, true]) for (const left of [false, true]) {
    const paths: number[][] = [];
    const dots: number[][] = [];
    const marks = {
      active: true, scaleX: 0,
      setPosition() { return this; }, setScale(x: number) { this.scaleX = x; return this; },
      clear() { paths.length = dots.length = 0; return this; },
      lineStyle() { return this; }, fillStyle() { return this; }, fillTriangle() { return this; },
      lineBetween(...p: number[]) { paths.push(p); return this; },
      fillEllipse(...p: number[]) { dots.push(p); return this; },
      fillCircle(...p: number[]) { dots.push(p); return this; },
    };
    const body: any = {
      scene: { add: { graphics: () => marks }, data: { get: () => undefined } },
      add(child: any) { this.layer = child; },
    };
    const progress = winterWolfResponse(body, left, leader);
    assert(body.layer === marks && (marks.scaleX < 0) === left, "the response moves and mirrors with its own body");
    progress(2, 8);
    const prefix = paths.slice();
    assertEqual(prefix[0].slice(0, 2), leader ? [345, 42] : [413, 25], "the marking starts on the correct painting");
    progress(7, 8); assert(paths.length > prefix.length, "the same stroke grows with the answer");
    progress(2, 8); assertEqual(paths, prefix, "Backspace restores the earlier edge exactly");
    progress(0, 8); assertEqual([paths, dots], [[], []], "a release removes both the glow and the disturbed powder");
    marks.active = false; progress(3, 8);
    assertEqual(paths.length, 0, "a dismissed body cannot be repainted");
  }
});
