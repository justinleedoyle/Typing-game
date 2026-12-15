import { CHECKPOINT_REALMS, type SaveConflict, type SaveSource, type SaveState } from "./saveState";
import { compareCheckpoints } from "./checkpointProgress";
import { titleCheckpoint, titleHomecoming } from "./titleResume";

/** A second window and another device need different, truthful recovery copy. */
export function saveChoicePresentation(conflict: SaveConflict) {
  const device = conflict.kind === "device";
  return {
    explanation: device
      ? "Another window changed this device's save. Both journeys are kept."
      : "This device and the cloud have different progress. Both versions will be kept.",
    labels: {
      local: device ? "This window's journey  ·  L" : "This device  ·  L",
      cloud: device ? "Saved on this device  ·  C" : "Cloud save  ·  C",
    },
    actions: {
      local: device ? "Continue this window's journey" : "Use this device's save",
      cloud: device ? "Continue the saved journey" : "Use the cloud save",
    },
    retry: device
      ? "The saved journey changed again, or saving could not finish. Review these versions and choose again."
      : "The choice could not finish saving. Review these versions, then choose again when connected.",
  };
}

/** Keyboard focus never commits a save choice; Enter is a separate action. */
export function saveChoiceFocus(key: string, current: SaveSource | null): SaveSource | null {
  if (key === "ArrowLeft" || key.toLowerCase() === "l") return "local";
  if (key === "ArrowRight" || key.toLowerCase() === "c") return "cloud";
  if (key === "ArrowUp" || key === "ArrowDown") return current === "local" ? "cloud" : "local";
  return current;
}

const CHAPTERS = {
  OpeningScene: "Opening", WinterMountainScene: "Winter Mountain", SunkenBellScene: "Sunken Bell",
  ClockworkForgeScene: "Clockwork Forge", SkyIslandScene: "Sky Island", HauntedWoodScene: "Haunted Wood",
};

// Compare recorded decisions, never infer them from a reward that may have
// been spent or introduce a choice the player hasn't seen.
const PATHS: ReadonlyArray<[string, string, Record<string, string>]> = [
  ["haunted-wood", "fork2", { bargain: "Bargained with the Ghost-King", force: "Lit the grove" }],
  ["haunted-wood", "fork1", { offering: "Made the offering", "bone-flute": "Took the bone flute" }],
  ["sky-island", "fork2", { "answer-kindly": "Answered kindly", "cut-tether": "Cut the tether" }],
  ["sky-island", "fork1", { "help-etta": "Helped Etta", "steal-flame": "Took the flame" }],
  ["clockwork-forge", "fork2", { peaceful: "Ordered the golems to stand down", fought: "Fought the golems" }],
  ["clockwork-forge", "fork1", { forn: "Helped Forn", cabal: "Joined the apprentices" }],
  ["sunken-bell", "fork2", { "free-aurland": "Freed Aurland", "claim-tongue": "Took the clapper" }],
  ["sunken-bell", "fork1", { chant: "Chanted at the door", force: "Forced the door" }],
  ["winter-mountain", "fork2", { bury: "Built the cairn", pelt: "Took the pelt" }],
  ["winter-mountain", "returnRoute", { crossing: "Chose the crossing", bank: "Chose the bank" }],
  ["winter-mountain", "fork1", { huntress: "Saved the huntress", firefly: "Followed the fireflies" }],
];

function differentPath(state: Readonly<SaveState>, other?: Readonly<SaveState> | null) {
  if (!other) return;
  for (const [realm, key, labels] of PATHS) {
    const choice = state.realms[realm]?.choices[key];
    const alternate = other.realms[realm]?.choices[key];
    if (choice && alternate && choice !== alternate &&
        Object.hasOwn(labels, choice) && Object.hasOwn(labels, alternate)) return labels[choice];
  }
}

/** Show a recognisable detail even when two saves have the same timestamp,
 * chapter and profile name. Match exactly what Continue will reopen. */
export function saveJourneySummary(state: Readonly<SaveState>, other?: Readonly<SaveState> | null): string {
  const cleared = Object.values(CHECKPOINT_REALMS).filter(id => state.realms[id]?.cleared).length;
  const checkpoint = titleCheckpoint(state);
  const stage = titleHomecoming(state) ? "Homecoming" :
    state.realms["great-battle"]?.cleared ? "Final battle complete" :
    checkpoint ? CHAPTERS[checkpoint.scene] + " in progress" :
    !state.typewriterAwakened ? "Opening in progress" : "At the Portal Chamber";
  const name = state.profileName.length > 36 ? state.profileName.slice(0, 35) + "…" : state.profileName;
  const sibling = state.wrenGender === "boy" ? "Saga" : state.wrenGender === "girl" ? "Magnus" : "";
  const identity = sibling ? name + " · " + sibling : name;
  const count = state.satchel.length;
  const progress = cleared + " of 5 realms restored" + (count ? " · " + count + (count === 1 ? " keepsake" : " keepsakes") : "");
  const alternate = other && titleCheckpoint(other);
  let detail = differentPath(state, other);
  if (!detail && checkpoint && alternate?.scene === checkpoint.scene && !titleHomecoming(state)) {
    const order = compareCheckpoints(checkpoint, alternate);
    if (order) detail = order > 0 ? "Further along in this chapter" : "Earlier in this chapter";
    if (order === null && checkpoint.scene === "WinterMountainScene" && checkpoint.step === "fox") {
      if (checkpoint.data.foxApproach === "light") detail = "Offered the fox light";
      if (checkpoint.data.foxApproach === "space") detail = "Gave the fox space";
    }
    if (order === null && checkpoint.scene === "SkyIslandScene") {
      if (checkpoint.step === "etta-book") detail = "Helping Etta with her book";
      if (checkpoint.step === "etta" && checkpoint.data.skipped) detail = "Passed by Etta";
    }
  }
  return [identity, progress, stage, detail].filter(Boolean).join("\n");
}
