import { REALM_GLYPHS } from "../src/game/ui/realmGlyph";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { assert, assertEqual, suite } from "./_assert";
import { winterRealmSummary } from "../src/game/realmLore";
import { rememberRealmFork, resolveRealmFork, resolveCompanionDecision } from "../src/game/realmChoices";
import { winterReturnRoute } from "../src/game/winterReturnRoute";
import type { SaveState } from "../src/game/saveState";
import { getRunaLine } from "../src/audio/runaLines";

/** Execute the scene methods themselves without constructing Phaser's renderer. */
function sceneMethods(file: string, className: string, names: string[], bindings: Record<string, unknown>): any {
  const url = new URL(`../src/scenes/${file}.ts`, import.meta.url);
  const source = ts.createSourceFile(url.pathname, readFileSync(url, "utf8"), ts.ScriptTarget.Latest, true);
  const owner = source.statements.find(ts.isClassDeclaration)!;
  const methods = names.map(name => owner.members.find(value => value.name?.getText(source) === name)!.getText(source));
  const code = ts.transpileModule(`class ${className} { ${methods.join("\n")} }`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function(...Object.keys(bindings), `${code}; return ${className};`)(...Object.values(bindings));
}

const noArrivalWake = () => {};
const Winter = sceneMethods("WinterMountainScene", "Winter", ["startRevisit", "restoreJoinedFox"], {
  winterRealmSummary, playPortalArrivalWake: noArrivalWake, PALETTE_HEX: { frost: 0 },
});
const Bell = sceneMethods("SunkenBellScene", "Bell", ["startRevisit", "startEnding"], {
  resolveCompanionDecision, playPortalArrivalWake: noArrivalWake, BELL_BURST_COLOR: 0, resolveRealmFork, rememberRealmFork,
});
const hubUrl = new URL("../src/scenes/PortalChamberScene.ts", import.meta.url);
const hubSource = ts.createSourceFile(hubUrl.pathname, readFileSync(hubUrl, "utf8"), ts.ScriptTarget.Latest, true);
const hubConstants = hubSource.statements.filter(ts.isVariableStatement)
  .flatMap(statement => statement.declarationList.declarations)
  .filter(declaration => ["ARCHES", "REALM_SEQUENCE", "DESK_LINE_IDS"].includes(declaration.name.getText(hubSource)))
  .map(declaration => `const ${declaration.getText(hubSource)};`).join("\n");
const hubValues = new Function("REALM_GLYPHS", ts.transpileModule(`${hubConstants}\nreturn { ARCHES, REALM_SEQUENCE, DESK_LINE_IDS };`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText)(REALM_GLYPHS);
const Hub = sceneMethods("PortalChamberScene", "Hub", ["deskReflectionLineId", "registerDeskZoneTargets"], {
  resolveRealmFork, winterReturnRoute, ...hubValues,
});

function frozenStory(realm: string, choices: Record<string, string>, satchel: string[] = []) {
  return Object.freeze({
    realms: Object.freeze({ [realm]: Object.freeze({ cleared: true, choices: Object.freeze(choices) }) }),
    satchel: Object.freeze(satchel), almanacLore: [],
  });
}

function startMemory(Scene: any, state: unknown) {
  const before = JSON.stringify(state);
  const scene = new Scene();
  let caption = "";
  let objective = "";
  const gates: Array<() => void> = [];
  const memories: string[][] = [];
  const aftermath: unknown[] = [];
  Object.assign(scene, {
    wrenContainer: {}, store: { get: () => state },
    showCairnCue() { aftermath.push("cairn"); },
    showFireflyHollow() { aftermath.push("hollow"); },
    clearFireflyLantern() { aftermath.push("empty-hollow"); },
    showDoorCues() { aftermath.push("doorway"); },
    openCathedralDoor(mode: string, immediate: boolean) { aftermath.push({ mode, immediate }); },
    setNarrator: (line: string) => { caption = line; },
    band: { setObjective: (line: string) => { objective = line; } },
    readThen: (next: () => void) => gates.push(next),
    deliverRevisitPassage: (words: string[]) => memories.push(words),
    time: { delayedCall: () => { throw new Error("A revisit cannot advance its reading on a timer"); } },
  });
  scene.startRevisit();
  assertEqual(gates.length, 1, "revisit holds one deliberate Continue gate");
  assertEqual(memories, [], "memory typing waits for Continue");
  gates[0]!();
  assertEqual(memories.length, 1, "Continue starts the memory once");
  assertEqual(JSON.stringify(state), before, "revisit does not rewrite saved choices, rewards or completion");
  return { caption, objective, words: memories[0]!, aftermath };
}

await suite("Winter branches: both aftermath memories wait for deliberate reading and preserve saved outcomes", () => {
  for (const fork2 of ["bury", "pelt", "unknown"]) {
    const story = startMemory(Winter, frozenStory("winter-mountain", { fork2 }));
    assert(story.objective.includes("mountain memory"), "return task still identifies the mountain memory");
    if (fork2 === "bury") {
      assert(story.caption.includes("cairn"), "burial recalls the cairn");
      assertEqual(story.words, ["the", "snow", "keeps", "the", "quiet"], "burial memory stays unchanged");
    } else if (fork2 === "pelt") {
      assert(story.caption.includes("weight you carried"), "pelt recalls the carried weight");
      assert(!story.caption.includes("cairn"), "pelt cannot invent a burial");
      assertEqual(story.words, ["the", "old", "one", "rests", "now"], "pelt memory stays unchanged");
    } else {
      assert(!story.caption.includes("cairn"), "unknown outcome cannot invent a burial");
      assertEqual(story.words, ["cold,", "and", "still,", "and", "clean"], "unknown outcome keeps its neutral memory");
    }
  }
});

await suite("Bell branches: revisits honor canonical and legacy choices before contradictory carried relics", () => {
  for (const sample of [
    { fork2: "free-aurland", satchel: ["bells-tongue"], king: true },
    { fork2: "free-king", satchel: ["bells-tongue"], king: true },
    { fork2: "claim-tongue", satchel: ["king-aurland", "trident-token"], king: false },
  ]) {
    const story = startMemory(Bell, frozenStory("sunken-bell", { fork2: sample.fork2 }, sample.satchel));
    assert(story.objective.includes("bell memory"), "revisit still identifies the bell return task");
    assertEqual(story.caption.includes("King Aurland"), sample.king, "saved branch controls King Aurland's return memory");
    assertEqual(story.caption.includes("bell is silent"), !sample.king, "tongue branch alone recalls permanent silence");
    assertEqual(story.words, sample.king ? ["the", "deep", "is", "listening"] : ["silence", "holds", "its", "shape"], "memory follows the chosen branch");
  }
});

await suite("Bell branches: unambiguous old rewards recover a memory while conflicting or absent history stays neutral", () => {
  for (const sample of [
    { satchel: ["trident-token"], king: true },
    { satchel: ["king-aurland", "trident-token"], king: true },
    { satchel: ["bells-tongue"], king: false },
    { satchel: ["trident-token", "bells-tongue"], king: null },
    { satchel: [], king: null },
  ]) {
    const story = startMemory(Bell, frozenStory("sunken-bell", {}, sample.satchel));
    assertEqual(story.caption.includes("King Aurland"), sample.king === true, "only unambiguous king history names Aurland");
    assertEqual(story.caption.includes("bell is silent"), sample.king === false, "only unambiguous tongue history names permanent silence");
    if (sample.king === null) assertEqual(story.words, ["the", "bell", "remembers", "still"], "unknown history has a neutral memory");
  }
});

await suite("Bell branches: completion records either fate without promising to restore the removed bell tongue", () => {
  for (const fork2 of ["free-aurland", "free-king", "claim-tongue"]) {
    const state = {
      realms: { "sunken-bell": { cleared: false, choices: { fork1: "force", fork2, unrelated: "preserved" } } },
      satchel: fork2 === "claim-tongue" ? ["lock-bar", "bells-tongue"] : ["lock-bar", "king-aurland", "trident-token"],
      checkpoint: { scene: "SunkenBellScene", step: "ending" },
    } as unknown as SaveState;
    const beforeSatchel = JSON.stringify(state.satchel);
    const beforeChoices = JSON.stringify(state.realms["sunken-bell"]!.choices);
    const objectives: string[] = [];
    const gates: Array<() => void> = [];
    let stamp: (() => void) | undefined;
    const scene = new Bell();
    Object.assign(scene, {
      revisit: false, fork1Choice: "force", fork2Choice: fork2 === "free-king" ? "free-aurland" : fork2,
      store: { get: () => state, update: (update: (draft: SaveState) => void) => update(state) },
      setStoryObjective: (line: string) => objectives.push(line), setNarrator: () => {},
      showAlmanacStamp: (next: () => void) => { stamp = next; }, readThen: (next: () => void) => gates.push(next),
    });
    scene.startEnding();
    assertEqual(state.realms["sunken-bell"]!.cleared, true, "either ending still completes the realm");
    assertEqual(state.checkpoint, null, "completion clears only the unfinished chapter checkpoint");
    assertEqual(JSON.stringify(state.realms["sunken-bell"]!.choices), beforeChoices, "completion preserves recorded choices and aliases");
    assertEqual(JSON.stringify(state.satchel), beforeSatchel, "wording does not alter earned inventory");
    assert(stamp !== undefined, "completion still shows its earned Almanac stamp");
    stamp!();
    assertEqual(objectives.length, 2, "recording and return instructions remain present");
    assert(objectives.every(line => !/restor/i.test(line)), "neither completion card claims the bell was physically restored");
    assert(objectives[0]!.includes("records") && objectives[1]!.includes("remembered"), "completion describes the recorded journey");
    assertEqual(gates.length, 1, "return still waits for deliberate Continue");
  }
});

await suite("Hub branches: desk reflections follow explicit and legacy decisions before stale opposite rewards", () => {
  for (const sample of [
    { realm: "sunken-bell", choices: { fork2: "free-aurland" }, satchel: ["bells-tongue"], id: "hub_desk_sunken_freed", phrase: "Aurland is free" },
    { realm: "sunken-bell", choices: { fork2: "free-king" }, satchel: ["bells-tongue"], id: "hub_desk_sunken_freed", phrase: "Aurland is free" },
    { realm: "sunken-bell", choices: { fork2: "claim-tongue" }, satchel: ["trident-token"], id: "hub_desk_sunken", phrase: "absence" },
    { realm: "clockwork-forge", choices: { fork1: "forn" }, satchel: ["sabotage-wrench"], id: "hub_desk_forge", phrase: "Forn" },
    { realm: "clockwork-forge", choices: { fork1: "cabal" }, satchel: ["bellows-hammer"], id: "hub_desk_forge_cabal", phrase: "apprentices" },
    { realm: "clockwork-forge", choices: { ending: "cabal-fought" }, satchel: ["bellows-hammer"], id: "hub_desk_forge_cabal", phrase: "apprentices" },
    { realm: "clockwork-forge", choices: { ending: "forn-peaceful" }, satchel: ["sabotage-wrench"], id: "hub_desk_forge", phrase: "Forn" },
    { realm: "sky-island", choices: { fork1: "steal-flame", fork2: "answer-kindly" }, satchel: ["tether-cord"], id: "hub_desk_sky_kind", phrase: "Scholar-Spirit" },
    { realm: "sky-island", choices: { fork1: "help-etta", fork2: "cut-tether" }, satchel: ["wind-phrase"], id: "hub_desk_sky_untethered", phrase: "loosened the tether" },
  ]) {
    const state = frozenStory(sample.realm, sample.choices as Record<string, string>, sample.satchel);
    const before = JSON.stringify(state);
    const scene = new Hub();
    Object.assign(scene, { store: { get: () => state } });
    const id = scene.deskReflectionLineId(sample.realm);
    assertEqual(id, sample.id, "reflection identifies the branch actually chosen");
    const line = getRunaLine(id);
    assert(line?.text.includes(sample.phrase), "selected catalog text recalls the branch's consequence");
    assert(!line!.text.includes("She was right"), "reflection has no unnamed, unintroduced referent");
    if (sample.id === "hub_desk_forge_cabal") assert(!line!.text.includes("Forn"), "apprentice route does not credit unhelped Forn");
    assertEqual(JSON.stringify(state), before, "reflection does not canonicalize or mutate historical saves");
  }
});

await suite("Hub branches: unknown and conflicting histories get neutral reflections and safe default realms", () => {
  for (const sample of [
    { realm: "sunken-bell", satchel: [], id: "hub_desk_sunken_unrecorded" },
    { realm: "sunken-bell", satchel: ["trident-token", "bells-tongue"], id: "hub_desk_sunken_unrecorded" },
    { realm: "clockwork-forge", satchel: [], id: "hub_desk_forge_unrecorded" },
    { realm: "clockwork-forge", satchel: ["bellows-hammer", "sabotage-wrench"], id: "hub_desk_forge_unrecorded" },
    { realm: "sky-island", satchel: [], id: "hub_desk_sky" },
    { realm: "sky-island", satchel: ["wind-phrase", "tether-cord"], id: "hub_desk_sky" },
    { realm: "winter-mountain", satchel: [], id: "hub_desk_winter" },
    { realm: "haunted-wood", satchel: [], id: "hub_desk_wood" },
    { realm: "none", satchel: [], id: "hub_desk_none" },
    { realm: "future-realm", satchel: [], id: "hub_desk_none" },
  ]) {
    const state = frozenStory(sample.realm, {}, sample.satchel);
    const scene = new Hub();
    Object.assign(scene, { store: { get: () => state } });
    const id = scene.deskReflectionLineId(sample.realm);
    assertEqual(id, sample.id, "absent or ambiguous branch history does not invent a path");
    assert(getRunaLine(id) !== undefined, "every selected reflection is an authored catalog entry");
    if (sample.id.endsWith("unrecorded")) {
      assert(!/Aurland|apprentices|Forn/.test(getRunaLine(id)!.text), "neutral reflection makes no unrecorded ally claim");
    }
  }
});

await suite("Hub branches: entering the actual desk zone uses its latest completed realm's saved consequence", () => {
  const state = Object.freeze({
    realms: Object.freeze({
      "winter-mountain": Object.freeze({ cleared: true, choices: Object.freeze({ fork2: "pelt" }) }),
      "sunken-bell": Object.freeze({ cleared: true, choices: Object.freeze({ fork2: "free-king" }) }),
      "clockwork-forge": Object.freeze({ cleared: true, choices: Object.freeze({ fork1: "cabal" }) }),
      "sky-island": Object.freeze({ cleared: false, choices: Object.freeze({ fork2: "answer-kindly" }) }),
    }),
    satchel: Object.freeze(["bellows-hammer"]),
  });
  const before = JSON.stringify(state);
  const scene = new Hub();
  const spoken: string[] = [];
  const cards: string[] = [];
  const actions: string[] = [];
  Object.assign(scene, {
    store: { get: () => state }, narration: { say: (id: string) => spoken.push(id) },
    drawDeskBookmark: (realm: string) => cards.push(realm),
    registerRealmPortalTarget: (arch: { id: string }) => actions.push(arch.id),
    registerDeskAlmanacTarget: () => actions.push("book"), registerPortalReturnTarget: () => actions.push("return"),
  });
  scene.registerDeskZoneTargets();
  assertEqual(spoken, ["hub_desk_forge_cabal"], "actual desk registration selects the saved apprentice consequence");
  assertEqual(cards, ["clockwork-forge"], "bookmark and narration describe the same completed realm");
  assertEqual(actions, ["sky-island", "book", "return"], "the next arch and the existing desk controls follow the reflection");
  scene.hubArrival = "sunken-bell";
  scene.registerDeskZoneTargets();
  assertEqual(spoken.at(-1), "hub_desk_sunken_freed", "Runa responds to the arch Wren has just used, even after finishing a later realm");
  assertEqual(cards.at(-1), "sunken-bell", "the stamped bookmark follows the memory");
  assertEqual(actions.slice(-3), ["sky-island", "book", "return"], "remembering the Bell does not redirect Wren away from the next chapter");
  scene.hubArrival = "great-battle";
  scene.registerDeskZoneTargets();
  assertEqual(spoken.at(-1), "hub_desk_again", "an interrupted defense offers a fresh start");
  for (const [wrenGender, speaker] of [["boy", "saga"], ["girl", "magnus"], [null, "home"]]) {
    scene.store.get = () => ({ ...state, wrenGender, realms: { ...state.realms, "great-battle": { cleared: true, choices: {} } } });
    scene.registerDeskZoneTargets();
    assertEqual(spoken.at(-1), "hub_desk_" + speaker, "after homecoming the desk remembers the family from this opening");
  }
  assertEqual(JSON.stringify(state), before, "visiting the desk preserves progress and inventory");
});

await suite("Runa's Winter reflection: both completed return routes recall the action actually taken", () => {
  for (const route of ["crossing", "bank"] as const) for (const fork1 of ["huntress", "firefly"]) {
    const choices = { fork1, returnRouteVersion: "1", returnRoute: route, returnRouteDone: "1",
      ...(route === "crossing" ? { returnPrepared: "1" } : {}) };
    const state = frozenStory("winter-mountain", choices, ["hunters-horn", "firefly-lantern"]);
    const before = JSON.stringify(state), scene = new Hub();
    Object.assign(scene, { store: { get: () => state } });
    const id = scene.deskReflectionLineId("winter-mountain");
    assertEqual(id, `hub_desk_winter_${route}`, "Runa remembers the explicit completed route independently of the earlier fork or contradictory carried relics");
    const text = getRunaLine(id)?.text ?? "";
    assert(text.includes("Wren"), "the authored reflection speaks directly to the returning character");
    if (route === "crossing") {
      assert(/stones/i.test(text) && /holding/i.test(text), "the crossing response recalls the braces that physically supported the way home");
      assert(!/old footprints|along the bank/i.test(text), "the prepared crossing cannot borrow the other route's walked-bank consequence");
    } else {
      assert(/footprints/i.test(text) && /bank/i.test(text) && /footing/i.test(text), "the bank response recalls finding footing after the old tracks disappeared");
      assert(!/stones you set|still holding/i.test(text), "the bank cannot credit preparation that Wren never performed");
    }
    assertEqual(JSON.stringify(state), before, "a character response does not canonicalize choices, grant rewards or mutate an old save");
  }
});

await suite("Runa's Winter reflection: partial, unsupported and uncleared histories keep the original bounded response", () => {
  const complete = { returnRouteVersion: "1", returnRoute: "crossing", returnPrepared: "1", returnRouteDone: "1" };
  const cases: Array<{ choices: Record<string, string>; cleared?: boolean }> = [
    { choices: {} },
    { choices: { returnRoute: "bank", returnRouteDone: "1" } },
    { choices: { ...complete, returnRouteVersion: "0" } },
    { choices: { ...complete, returnRouteVersion: "2" } },
    { choices: { ...complete, returnRoute: "unknown" } },
    { choices: { returnRouteVersion: "1", returnRoute: "bank" } },
    { choices: { ...complete, returnRouteDone: "0" } },
    { choices: { returnRouteVersion: "1", returnRoute: "crossing", returnRouteDone: "1" } },
    { choices: { ...complete, returnPrepared: "0" } },
    { choices: { ...complete }, cleared: false },
    { choices: { returnRouteVersion: "1", returnRoute: "bank", returnRouteDone: "1" }, cleared: false },
  ];
  for (const sample of cases) {
    const state = Object.freeze({ realms: Object.freeze({ "winter-mountain": Object.freeze({
      cleared: sample.cleared !== false, choices: Object.freeze(sample.choices),
    }) }), satchel: Object.freeze(["hunters-horn", "firefly-lantern", "cairn-token"]) });
    const before = JSON.stringify(state), scene = new Hub();
    Object.assign(scene, { store: { get: () => state } });
    assertEqual(scene.deskReflectionLineId("winter-mountain"), "hub_desk_winter", "missing evidence never invents a successfully prepared or walked return route");
    assertEqual(JSON.stringify(state), before, "fallback reflection leaves historical, partial and malformed records untouched");
  }
  const scene = new Hub(); Object.assign(scene, { store: { get: () => ({ realms: {}, satchel: [] }) } });
  assertEqual(scene.deskReflectionLineId("winter-mountain"), "hub_desk_winter", "an absent Winter record also keeps the original generic reflection");
});

await suite("Runa's Winter reflection: repeated desk visits preserve interactions and later completed realms retain priority", () => {
  for (const route of ["crossing", "bank"] as const) for (const bellCleared of [false, true]) {
    const state = Object.freeze({ realms: Object.freeze({
      "winter-mountain": Object.freeze({ cleared: true, choices: Object.freeze({
        returnRouteVersion: "1", returnRoute: route, returnRouteDone: "1", ...(route === "crossing" ? { returnPrepared: "1" } : {}),
      }) }),
      "sunken-bell": Object.freeze({ cleared: bellCleared, choices: Object.freeze({ fork2: "free-aurland" }) }),
      "sky-island": Object.freeze({ cleared: false, choices: Object.freeze({ fork2: "answer-kindly" }) }),
    }), satchel: Object.freeze(["cairn-token"]), checkpoint: null });
    const before = JSON.stringify(state), scene = new Hub(), spoken: string[] = [], cards: string[] = [], actions: string[] = [];
    Object.assign(scene, {
      store: { get: () => state }, narration: { say: (id: string) => spoken.push(id) },
      drawDeskBookmark: (realm: string) => cards.push(realm),
      registerRealmPortalTarget: (arch: { id: string }) => actions.push(arch.id),
      registerDeskAlmanacTarget: () => actions.push("book"), registerPortalReturnTarget: () => actions.push("return"),
    });
    for (let visit = 0; visit < 3; visit++) scene.registerDeskZoneTargets();
    const id = bellCleared ? "hub_desk_sunken_freed" : `hub_desk_winter_${route}`;
    assertEqual(spoken, [id, id, id], "each real desk visit selects the same earned current reflection without a one-shot flag or stale Winter override");
    const realm = bellCleared ? "sunken-bell" : "winter-mountain";
    assertEqual(cards, [realm, realm, realm], "Runa's response and the desk bookmark continue to describe the same latest completed realm");
    assertEqual(actions, Array.from({ length: 3 }, () => [bellCleared ? "clockwork-forge" : "sunken-bell", "book", "return"]).flat(), "repeated character responses retain the existing Almanac and portal-return interactions without an added reading gate");
    assertEqual(JSON.stringify(state), before, "visiting Runa cannot add read flags, change completion, grant items or rewrite route history");
  }
});

await suite("Winter revisit aftermath: only an actual recorded burial restores the existing cairn", () => {
  for (const fork2 of ["bury", "pelt", "unknown"]) {
    const story = startMemory(Winter, frozenStory("winter-mountain", { fork2 }));
    assertEqual(story.aftermath, fork2 === "bury" ? ["cairn"] : [], "a return retains the buried cairn without respawning taken fur or inventing an unknown burial");
  }
  const firefly = startMemory(Winter, frozenStory("winter-mountain", { fork1: "firefly", fork2: "bury" }, ["firefly-lantern", "cairn-token"]));
  assertEqual(firefly.aftermath, ["hollow", "empty-hollow", "cairn"], "the chosen firefly trail retains its tree with no duplicate carried lantern beside the independent burial cairn");
});

await suite("Bell revisit aftermath: the saved or unambiguous legacy passage stays open without replaying a branch", () => {
  for (const sample of [
    { choices: { fork1: "chant" }, items: ["lock-bar"], door: "chant" },
    { choices: { fork1: "force" }, items: ["quiet-chant"], door: "force" },
    { choices: {}, items: ["quiet-chant"], door: "chant" },
    { choices: {}, items: ["lock-bar"], door: "force" },
    { choices: {}, items: ["quiet-chant", "lock-bar"], door: null },
    { choices: {}, items: [], door: null },
  ]) {
    const story = startMemory(Bell, frozenStory("sunken-bell", sample.choices, sample.items));
    assertEqual(story.aftermath, sample.door === null ? [] : ["doorway", { mode: sample.door, immediate: true }],
      "only a resolved first fork restores the accepted doorway directly in its open state; ambiguous history keeps the neutral Bell view");
  }
});
