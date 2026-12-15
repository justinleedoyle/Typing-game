import { saveChoiceFocus, saveChoicePresentation, saveJourneySummary } from "../src/game/saveChoice";
import { emptySave, type SaveCheckpoint } from "../src/game/saveState";
import { assert, assertEqual, suite } from "./_assert";

await suite("save choice: choosing focus is explicit and unrelated keys cannot select a save", () => {
  assertEqual(saveChoiceFocus("Enter", null), null, "Enter alone never defaults to overwriting either journey");
  assertEqual(saveChoiceFocus("a", null), null, "start-game keystroke cannot select a copy");
  assertEqual(saveChoiceFocus("l", null), "local", "L selects the device copy");
  assertEqual(saveChoiceFocus("C", null), "cloud", "C selects the cloud copy");
  assertEqual(saveChoiceFocus("ArrowRight", "local"), "cloud", "right arrow selects cloud");
  assertEqual(saveChoiceFocus("ArrowLeft", "cloud"), "local", "left arrow selects local");
  assertEqual(saveChoiceFocus("ArrowDown", "local"), "cloud", "vertical navigation also works");
  assertEqual(saveChoiceFocus("Enter", "cloud"), "cloud", "confirmation preserves the explicit focus");
});

await suite("save choice: two windows are described separately from device versus cloud", () => {
  const local = emptySave(), cloud = emptySave();
  const device = saveChoicePresentation({ kind: "device", local, cloud });
  assert(device.explanation.includes("Another window"), "the cause names this device's other window");
  assert(device.labels.local.includes("window") && device.labels.cloud.includes("Saved on this device"), "the two actual snapshots have truthful labels");
  assert(![device.explanation, ...Object.values(device.labels), ...Object.values(device.actions), device.retry].join(" ").toLowerCase().includes("cloud"), "device-only recovery promises no network or cloud copy");
  assert(device.actions.local.includes("window") && device.actions.cloud.includes("saved journey"), "actions describe the selected branch");
  const remote = saveChoicePresentation({ local, cloud });
  assert(remote.labels.local.includes("This device") && remote.labels.cloud.includes("Cloud"), "legacy cloud conflict keeps its actual origins");
  assert(remote.retry.includes("connected"), "only cloud recovery asks for a connection");
});

await suite("save choice: journey summaries distinguish chapter checkpoints and completion", () => {
  const state = emptySave("Example player");
  assert(saveJourneySummary(state).includes("Opening in progress"), "fresh/unfinished opening is recognizable");
  state.typewriterAwakened = true;
  assert(saveJourneySummary(state).includes("At the portal library"), "save transfers use the same place name as the title");
  state.checkpoint = { scene: "WinterMountainScene", step: "heldur-answer", data: { index: 1 } };
  assert(saveJourneySummary(state).includes("Winter Mountain in progress"), "checkpoint has a player-facing location");
  assert(!saveJourneySummary(state).includes("heldur-answer"), "internal checkpoint key is not displayed");
  for (const [scene, label] of [["SunkenBellScene", "Sunken Bell"], ["ClockworkForgeScene", "Clockwork Forge"],
    ["SkyIslandScene", "Sky Island"], ["HauntedWoodScene", "Haunted Wood"]] as const) {
    state.checkpoint = { scene, step: "fork1", data: {} } satisfies SaveCheckpoint;
    const chapter = saveJourneySummary(state);
    assert(chapter.includes(`${label} in progress`) && !chapter.includes("At the portal library"), "later chapter recovery identifies the real location");
    assert(!chapter.includes("fork1"), "internal stage names remain outside the recovery screen");
  }
  state.checkpoint = null;
  state.realms["winter-mountain"] = { cleared: true, choices: {} };
  state.realms["great-battle"] = { cleared: true, choices: {} };
  const summary = saveJourneySummary(state);
  assert(summary.includes("1 of 5 realms restored"), "finale is not miscounted as a sixth realm");
  assert(summary.includes("Final battle complete"), "completed ending is distinguished");
  assert(summary.includes("Example player"), "profile identity is visible before the decision");
});

await suite("save choice: similar journeys show their real differences without predicting a later choice", () => {
  const a = emptySave(), b = emptySave();
  a.updatedAt = b.updatedAt = 123;
  a.wrenGender = "girl"; b.wrenGender = "boy";
  a.satchel.push("ice"); b.satchel.push("bell", "flute");
  a.typewriterAwakened = b.typewriterAwakened = true;
  a.realms["winter-mountain"] = { cleared: false, choices: { returnRoute: "crossing" } };
  b.realms["winter-mountain"] = { cleared: false, choices: { returnRoute: "bank" } };
  const first = saveJourneySummary(a, b), second = saveJourneySummary(b, a);
  assert(first.includes("Magnus") && first.includes("1 keepsake") && !first.includes("1 keepsakes"), "Magnus and singular keep");
  assert(second.includes("Saga") && second.includes("2 keepsakes"), "Saga and plural keepsakes");
  assert(first.includes("Chose the crossing") && second.includes("Chose the bank"), "the chosen path may not be finished");
  a.realms["haunted-wood"] = { cleared: true, choices: { fork2: "force" } };
  b.realms["haunted-wood"] = { cleared: true, choices: { fork2: "bargain" } };
  assert(saveJourneySummary(a, b).includes("Lit the grove") && saveJourneySummary(b, a).includes("Bargained"), "most recent differing decision first");
  for (const unplayed of ["none", "constructor", "__proto__"]) {
    b.realms["haunted-wood"].choices.fork2 = unplayed;
    assert(!saveJourneySummary(a, b).includes("grove"), "no future outcome for an unrecognized or unplayed choice");
  }
  a.realms["great-battle"] = { cleared: true, choices: { homecomingStarted: "yes" } };
  assert(saveJourneySummary(a).includes("Homecoming"), "a family reunion is still waiting");
  a.realms["great-battle"].choices.homecomingCompleted = "yes";
  assert(saveJourneySummary(a).includes("Final battle complete"), "a finished reunion won't replay");
});

await suite("save choice: a later clock and a later part of the story are different", () => {
  const a = emptySave(), b = emptySave();
  a.typewriterAwakened = b.typewriterAwakened = true;
  a.updatedAt = 80; b.updatedAt = 10;
  a.checkpoint = { scene: "WinterMountainScene", step: "trail", data: { index: 0 } };
  b.checkpoint = { scene: "WinterMountainScene", step: "trail", data: { index: 2 } };
  assert(saveJourneySummary(a, b).includes("Earlier in this chapter"), "volume change does not mean later");
  assert(saveJourneySummary(b, a).includes("Further along in this chapter"), "the older clock can have more progress");
  assert(!saveJourneySummary(a, a).includes("Earlier"), "same position has no ranking");
  a.checkpoint = { scene: "WinterMountainScene", step: "fox", data: { foxApproach: "space" } };
  b.checkpoint = { scene: "WinterMountainScene", step: "fox", data: { foxApproach: "light" } };
  assert(saveJourneySummary(a, b).includes("space") && saveJourneySummary(b, a).includes("light"), "unresolved fox approaches stay separate");
  a.checkpoint = { scene: "SkyIslandScene", step: "etta", data: { skipped: true } };
  b.checkpoint = { scene: "SkyIslandScene", step: "etta-book", data: { stage: "intro" } };
  assert(saveJourneySummary(a, b).includes("Passed by Etta") && saveJourneySummary(b, a).includes("Helping Etta"), "the optional handoff is identified");
});
