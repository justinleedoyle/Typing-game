// What the Almanac says about each realm. Authored separately from the
// scene code so the prose can be revised without touching gameplay.
//
// Each realm has a title, an intro paragraph (always shown), and per-ending
// text that swaps based on the choices made in that realm. The Almanac page
// therefore looks different on every run.

import type { RealmProgress, SaveState } from "./saveState";
import { chapterKeepsakes, companionOffered, resolveCompanionDecision, resolveRealmFork, type LaterRealm } from "./realmChoices";
import { selectFinalPhrase } from "./relicAlignment";
import { foxCanReturn } from "./winterMechanics";
import { winterRouteMemory } from "./winterReturnRoute";

export interface RealmLore {
  title: string;
  intro: string;
  endings: Record<string, string>;
}

export const REALM_LORE: Record<string, RealmLore> = {
  "winter-mountain": {
    title: "The Winter Mountain",
    intro:
      "Wren stepped through the first portal into a cold dawn. The pines were dark, the snow waist-deep, and the old one was already stirring.",
    endings: {
      huntress:
        "At the fork, Wren freed Sigrid from the drifts. The huntress gave Wren her spiral horn.",
      firefly:
        "Wren followed the fireflies to a lantern in a hollow tree and carried it back down.",
      bury:
        "Wren built a cairn over the old wolf. Stone by stone, the mountain grew quiet.",
      pelt:
        "Wren took the old wolf's pelt. It was heavy with winter on the way down.",
      fox:
        "When Wren whispered, the snow-fox came close and followed through the portal.",
    },
  },

  "sunken-bell": {
    title: "The Sunken Bell",
    intro:
      "Beyond the second portal, the glass spires of Tide-Glass glowed green beneath the sea. For a hundred years the bell had kept the same drowned rhythm.",
    endings: {
      chant:
        "Wren opened the cathedral doors slowly, with a quiet chant. The rhythm stayed with Wren.",
      force:
        "Wren forced the cathedral doors open with OPEN. A lock-bar came away from the doors and went into the satchel.",
      "free-king":
        "Wren unspoke the binding word by word. King Aurland swam free, leaving a sealed letter and a trident token.",
      "claim-tongue":
        "Wren reached beneath the bell and took its iron tongue. The bell went silent for good.",
      glass:
        "The glass-fish led Wren up through the dark water. At the portal, she came too.",
    },
  },

  "clockwork-forge": {
    title: "The Clockwork Forge",
    intro:
      "The third portal opened in a wall of heat. The Forge had been running for three hundred years with no one at the bellows, and the golems had started giving themselves orders.",
    endings: {
      forn:
        "Wren helped Forn repair the iron bellows. The smith’s hammer was still warm when it changed hands.",
      cabal:
        "Wren joined the apprentices and shut a furnace valve. The foundry slowed, and the cabal pressed a sabotage-wrench into Wren's palm.",
      peaceful:
        "Wren typed STAND DOWN. The last golems lowered their arms, the Forge grew quiet, and Wren carried away the Master-Key.",
      fought:
        "Wren fought the last two command-golems. When the final golem fell, Wren claimed the Golem-Heart.",
      songbird:
        "Wren whistled. The brass songbird landed on Wren’s shoulder and answered with three notes.",
    },
  },

  "sky-island": {
    title: "The Sky-Island of Lanterns",
    intro:
      "The fourth portal opened in golden air. Above the hanging lanterns, a beacon lit the shelves of an island library. One book still needed a home.",
    endings: {
      "help-etta":
        "Wren helped Scholar Etta return a book to the shelves and stayed for her ledger. The beacon brightened.",
      beacon:
        "Wren took a spark. The lanterns dipped as the beacon dimmed.",
      "answer-kindly":
        "Wren told the Scholar-Spirit, “you kept the light.” The summit lanterns brightened, and Wren carried away the Wind-Phrase.",
      "cut-tether":
        "Wren pulled the thread binding the spirit to the beacon. The wind broke free. Wren kept the cord.",
      moth:
        "The lantern-moth settled on Wren’s wrist and came home.",
    },
  },

  "haunted-wood": {
    title: "The Haunted Wood",
    intro:
      "The fifth portal opened into fog. A little ghost waited between the paths. Wren promised to find the name she had forgotten.",
    endings: {
      offering:
        "At the shrine, Wren said, “i remember you.” The keeper whispered a name. Wren gave it back to the little ghost. “Inga.”",
      "bone-flute":
        "Wren took the bone flute from the shrine. The ghosts grew restless, and their whispers followed Wren along the path. The lost ghost's name remained unfound.",
      bargain:
        "Wren told the Ghost-King, “you are not gone.” The king promised to stand by Wren when the old grief returned.",
      "light-grove":
        "Wren lit the grove and faced the Ghost-King. The Ash-Vial carried that choice home after the last ward held.",
      "wisp-cat":
        "Wren called to the wisp-cat. She came to stand at Wren’s feet, glowing softly.",
    },
  },
};

export const REALM_ORDER = [
  "winter-mountain",
  "sunken-bell",
  "clockwork-forge",
  "sky-island",
  "haunted-wood",
];

/** Each seal restores one letter. Only a won battle adds the final mark. */
export function quietLordFragment(realms: Readonly<Record<string, RealmProgress>>): string {
  const count = REALM_ORDER.filter(id => realms[id]?.cleared === true).length;
  return count === REALM_ORDER.length && realms["great-battle"]?.cleared === true
    ? "Again." : "Again".slice(0, count);
}

/** The battle and the study select from the same sealed satchel. An older
 * victory with no homecoming marker has no evidenced closing line. */
export function almanacAnswer(state: Pick<SaveState, "realms" | "satchel">): string | null {
  const battle = state.realms["great-battle"];
  return battle?.cleared && battle.choices.homecomingStarted === "yes"
    ? selectFinalPhrase(state.satchel) : null;
}

export interface RealmPathSummary {
  primary: string;
  secondary?: string;
  companion?: string;
}

const FAREWELLS: Record<LaterRealm, readonly [string, string]> = {
  "sunken-bell": ["glass", "Wren let the glass-fish go. Her light drifted back into the deep."],
  "clockwork-forge": ["songbird", "Wren left the brass songbird in the warmth of the Forge."],
  "sky-island": ["moth", "Wren let the lantern-moth go. She rose into the golden air."],
  "haunted-wood": ["wisp-cat", "The wisp-cat watched Wren go. Her light stayed in the clearing."],
};

/** Share the same branch and legacy reward evidence as the scenes. Missing
 * or conflicting rewards cannot silently turn into a decision. */
export function realmPathSummary(
  realmId: string,
  choices: Readonly<Record<string, string>> = {},
  satchel: readonly string[] = [],
  lore: readonly string[] = [],
): RealmPathSummary {
  const endings = REALM_LORE[realmId]?.endings;
  if (!endings) return { primary: "This realm's path is not recorded." };
  const noFirst = "The first path choice is not recorded.";
  const noLast = "The final path choice is not recorded.";
  if (realmId === "winter-mountain") {
    return {
      primary: choices.fork1 === "huntress" || choices.fork1 === "firefly" ? endings[choices.fork1] : noFirst,
      secondary: choices.fork2 === "bury" || choices.fork2 === "pelt" ? endings[choices.fork2] : noLast,
    };
  }
  const realm = realmId as LaterRealm;
  const progress = { choices, cleared: true };
  const first = resolveRealmFork(realm, "fork1", progress, satchel);
  const second = resolveRealmFork(realm, "fork2", progress, satchel);
  let primary = first ? endings[first === "steal-flame" ? "beacon" : first] : noFirst;
  if (first === "steal-flame" && (choices.ettaHelped === "yes" || lore.includes("scholar-ettas-last-volume"))) {
    primary = "Etta’s book was safely on its shelf. " + primary;
  }
  const lastKey = second === "free-aurland" ? "free-king" : second === "force" ? "light-grove" : second;
  const decision = companionOffered(realm, first, second) ? resolveCompanionDecision(realm, progress, satchel) : null;
  const [welcome, goodbye] = FAREWELLS[realm];
  return {
    primary, secondary: lastKey ? endings[lastKey] : noLast,
    companion: decision === "accepted" ? endings[welcome] : decision === "declined" ? goodbye : undefined,
  };
}

/** Use the same layout for all five chapters. Only the memories and the
 * number of items Wren actually carried away determine the space needed. */
export function chapterRecord(realmId: string, progress: RealmProgress, state: Pick<SaveState, "satchel" | "almanacLore">) {
  if (realmId === "winter-mountain") return winterRealmSummary(progress, state.satchel);
  const { primary, secondary, companion } = realmPathSummary(realmId, progress.choices, state.satchel, state.almanacLore);
  return {
    pathHeading: "Wren's path:", carriedHeading: "Carried away:",
    passages: [primary, secondary, companion].filter(Boolean),
    carriedIds: chapterKeepsakes(realmId as LaterRealm, progress, state.satchel),
  };
}

export interface WinterRealmSummary {
  pathHeading: string;
  carriedHeading: string;
  /** First meeting, trail fork, wolf aftermath, then companion outcome. */
  passages: readonly string[];
  companion: "joined" | "declined" | "not-earned" | "unrecorded";
  carriedIds: readonly string[];
}

/** Winter's record follows saved decisions, never whichever relic happens to
 * be first in the satchel. Neutral wording also works for either Wren identity. */
export function winterRealmSummary(
  progress: RealmProgress | undefined,
  satchel: readonly string[] = [],
): WinterRealmSummary {
  const choices = progress?.choices ?? {};
  const endings = REALM_LORE["winter-mountain"].endings;
  const approach = choices.foxApproach === "light" ? "Wren held out a light for the wounded fox."
    : choices.foxApproach === "space" ? "Wren knelt a little way from the wounded fox." : "";
  const fox = choices.fox === "spared"
    ? approach ? approach + ' “I mean no harm.” She watched from the pines.'
      : 'Wren paused for the wounded fox and said, “I mean no harm.” She watched from the pines.'
    : choices.fox === "ignored"
      ? approach ? approach + " Then Wren moved on. She slipped into the trees."
        : "Wren passed the wounded fox without stopping. She vanished into the trees."
      : "The first meeting with the snow-fox is not recorded.";
  const originalTrail = choices.fork1 === "huntress" || choices.fork1 === "firefly"
    ? endings[choices.fork1]
    : "The trail fork is not recorded on this page.";
  const routeMemory = winterRouteMemory(choices);
  const trail = routeMemory ? `${originalTrail} ${routeMemory}` : originalTrail;
  const aftermath = choices.fork2 === "bury" || choices.fork2 === "pelt"
    ? endings[choices.fork2]
    : "The old wolf's resting place is not recorded.";
  const eligible = foxCanReturn(choices.fox === "spared", choices.fork1) && choices.fork2 === "bury";
  const completeChoices = (choices.fox === "spared" || choices.fox === "ignored") &&
    (choices.fork1 === "huntress" || choices.fork1 === "firefly") &&
    (choices.fork2 === "bury" || choices.fork2 === "pelt");
  // Original saves did not record accepted/declined. A matching carried fox is
  // evidence of acceptance only when all three canonical kindness gates hold.
  const joined = eligible && (choices.companion === "accepted" ||
    (choices.companion === undefined && satchel.includes("snow-fox-cub")));
  let companion: WinterRealmSummary["companion"] = "unrecorded";
  let farewell = "The fox's farewell is not recorded.";
  if (joined) { companion = "joined"; farewell = endings.fox; }
  else if (eligible && choices.companion === "declined") {
    companion = "declined";
    farewell = "The fox returned to the cairn. Wren let her go, and she stayed on the mountain.";
  } else if (completeChoices && !eligible) {
    companion = "not-earned";
    if (choices.fox === "ignored") farewell = "No snow-fox followed Wren through the portal.";
    else if (choices.fork1 === "firefly" && choices.fork2 === "bury") farewell = "The fox returned and looked past Wren, searching. After a long moment, she turned back into the pines.";
    else if (choices.fork1 === "huntress" && choices.fork2 === "pelt") farewell = "The fox saw the old wolf's pelt and stepped back into the snow.";
    else farewell = "The fox stayed in the mountain's pines.";
  }
  const allowed = new Set<string>();
  if (choices.fork1 !== "firefly") allowed.add("hunters-horn");
  if (choices.fork1 !== "huntress") allowed.add("firefly-lantern");
  if (choices.fork2 !== "pelt") allowed.add("cairn-token");
  if (choices.fork2 !== "bury") allowed.add("pelt-of-the-old-one");
  if (joined) allowed.add("snow-fox-cub");
  return {
    pathHeading: "Wren's path:", carriedHeading: "Carried away:",
    passages: [fox, trail, aftermath, farewell], companion,
    carriedIds: [...new Set(satchel.filter((id) => allowed.has(id)))],
  };
}

/** Check the history on every route to a discovery (contents, page turn,
 * typed title and count). Stamps without contrary evidence remain readable. */
export function discoveryMatchesJourney(
  realm: string, id: string, state: Pick<SaveState, "realms" | "satchel">,
): boolean {
  const progress = state.realms[realm];
  if (realm === "winter-mountain") return winterLorePageMatchesChoices(id, progress?.choices);
  if (realm === "sunken-bell") {
    const ending = resolveRealmFork(realm, "fork2", progress, state.satchel);
    if (id === "king-auriands-promise") return ending !== "claim-tongue";
    if (id === "the-bells-tongue-song") return ending !== "free-aurland";
  }
  if (realm === "clockwork-forge") {
    const worker = resolveRealmFork(realm, "fork1", progress, state.satchel);
    if (id === "forn-bellows-song") return worker !== "cabal";
    if (id === "apprentices-manifesto") return worker !== "forn";
  }
  // Etta can be helped even if the player later takes a spark.
  if (realm === "haunted-wood" && id === "ingas-name") {
    return resolveRealmFork(realm, "fork1", progress, state.satchel) !== "bone-flute";
  }
  return true;
}

/** Old saves could stamp both branches after restarting an unfinished realm.
 * Keep those saved IDs intact, but the current chapter shows the chosen path. */
export function winterLorePageMatchesChoices(loreId: string, choices: Readonly<Record<string, string>> = {}): boolean {
  if (loreId === "the-wounded-foxs-name" && choices.fox === "ignored") return false;
  if (loreId === "the-huntress-song" && choices.fork1 === "firefly") return false;
  if (loreId === "the-firefly-trail" && choices.fork1 === "huntress") return false;
  return true;
}

const WINTER_LORE_BODIES: Readonly<Record<string, string>> = {
  "the-hundred-quiet-years": "Heldur thawed long enough to give a name and a fragment of the past: a hundred years at the pass, and the word Holdfast. Then the knight's voice fell quiet again. The wayshrine stayed warm a little longer than the wind would explain.",
  "the-wounded-foxs-name": "The fox sat in the snow, hurt and breathing shallowly. When Wren said “I mean no harm” she did not run. She watched Wren from the pines for the rest of the climb. Her name, Runa later guessed, was something close to kindness in a small shape.",
  "the-huntress-song": "Sigrid spoke a few words in the wolf-tongue as Wren freed her hands. The howls behind them fell quiet. She pressed a spiral horn into Wren's hand and gestured uphill. An old song lingered in the snow after she had gone.",
  "the-firefly-trail": "Three fireflies hovered, patient, between the pines. They drifted up only when Wren followed, never when Wren stopped. They led the way to a hollow tree where a small paper lantern had been waiting longer than anyone living. Wren carried it down the mountain.",
  "the-pack-leader-true-name": "The old wolf fell, and a scratched A flashed across the Almanac. When the climb was over, Wren spoke the mountain's true-name passage: the winter mountain settles. its old breath warms. the snow rests. The snow grew still.",
};

/** Other realms and unknown entries remain byte-for-byte authored as before. */
export function winterLorePageBody(loreId: string, authoredBody: string): string {
  return WINTER_LORE_BODIES[loreId] ?? authoredBody;
}
