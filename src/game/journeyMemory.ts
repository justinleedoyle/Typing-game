import { resolveRealmFork, type LaterRealm } from "./realmChoices";
import type { SaveState } from "./saveState";

export type JourneyReturn = "winter-mountain" | LaterRealm | "great-battle";

/** A passing thought, never a stop between the player and the next arch.
 * Keep the physical memory of a choice separate from Runa's interpretation. */
export function returnThought(from: JourneyReturn, state: SaveState, revisit = false): string | null {
  const chapter = state.realms[from];
  if (from === "great-battle") {
    return chapter?.cleared ? null : "I can still hear you, Runa. Let’s try again.";
  }
  if (!chapter?.cleared) return null;
  if (revisit) {
    if (from === "winter-mountain") {
      return chapter.choices.fork2 === "bury" ? "Even the smallest stone was still there."
        : "I knew the path, even under fresh snow.";
    }
    const ending = resolveRealmFork(from, "fork2", chapter, state.satchel);
    switch (from) {
      case "sunken-bell": return ending === "free-aurland"
        ? "A letter from the bottom of the sea. Imagine that."
        : "I caught myself listening for the bell.";
      case "clockwork-forge": return ending === "peaceful"
        ? "I’m glad they can rest." : "It’s warm here, too. A different kind of warm.";
      case "sky-island": return ending === "cut-tether"
        ? "I wonder how high it’ll go." : "I could see the lanterns all the way back.";
      case "haunted-wood": {
        const shrine = resolveRealmFork(from, "fork1", chapter, state.satchel);
        if (shrine === "bone-flute") return "I wish I knew what to call her.";
        if (shrine === "offering") return "I was glad to see Inga’s candle.";
        return "I brought a little of that quiet back with me.";
      }
    }
  }
  if (from === "winter-mountain") {
    switch (chapter.choices.fork2) {
      case "bury": return "I can still feel the cold of that last stone.";
      case "pelt": return "I thought the pelt would feel lighter down here.";
      default: return "My hands are still cold. Even here.";
    }
  }
  const ending = resolveRealmFork(from, "fork2", chapter, state.satchel);
  switch (from) {
    case "sunken-bell":
      if (ending === "free-aurland") return "I keep thinking of the moment he could swim away.";
      if (ending === "claim-tongue") return "I keep waiting for one more ring.";
      return "For a moment I could still feel the water.";
    case "clockwork-forge":
      if (ending === "peaceful") return "They lowered their arms. They heard me.";
      if (ending === "fought") return "The gears kept turning after the heart stopped.";
      return "My fingers are still tapping out the rhythm.";
    case "sky-island":
      if (ending === "answer-kindly") return "I think the Scholar-Spirit needed to hear it.";
      if (ending === "cut-tether") return "I let the wind go. I can feel it at my back.";
      return "I miss the wind up there.";
    case "haunted-wood": {
      const shrine = resolveRealmFork(from, "fork1", chapter, state.satchel);
      if (shrine === "bone-flute") return "She asked me for her name. I still think about her.";
      if (shrine === "offering" || state.almanacLore.includes("ingas-name")) {
        return "I said her name. And Inga answered.";
      }
      return "It’s quiet here, too. But I can hear you.";
    }
  }
}
