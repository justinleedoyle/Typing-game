import { CHECKPOINT_REALMS, type SaveCheckpoint, type SaveState } from "./saveState";

/** Newly earned victories keep their short reunion available until the player
 * deliberately leaves it. Historical completed saves still open the library. */
export function titleHomecoming(state: Pick<SaveState, "typewriterAwakened" | "realms">): boolean {
  const battle = state.realms["great-battle"];
  return state.typewriterAwakened && battle?.cleared === true &&
    battle.choices.homecomingStarted === "yes" && battle.choices.homecomingCompleted !== "yes";
}

/** Completed/reset progress always takes precedence over a chapter marker. */
export function titleCheckpoint(
  state: Pick<SaveState, "checkpoint" | "typewriterAwakened" | "realms">,
): SaveCheckpoint | null {
  const checkpoint = state.checkpoint;
  if (!checkpoint) return null;
  if (checkpoint.scene === "OpeningScene" && !state.typewriterAwakened) {
    return checkpoint;
  }
  if (checkpoint.scene !== "OpeningScene" && state.typewriterAwakened &&
    !state.realms[CHECKPOINT_REALMS[checkpoint.scene]]?.cleared) {
    return checkpoint;
  }
  return null;
}

/** Resolve the title copy using the same precedence as scene entry. A profile
 * created by changing a setting alone is still a new adventure. */
export function titleAction(state: Readonly<SaveState>) {
  const realms = Object.values(CHECKPOINT_REALMS);
  const restored = realms.filter(id => state.realms[id]?.cleared).length;
  const seals = restored + " of " + realms.length + " realms restored";
  const chapter = titleCheckpoint(state);
  if (titleHomecoming(state)) return { action: "Continue", detail: "Homecoming · " + seals };
  if (chapter) {
    const where = chapter.scene === "OpeningScene" ? "The study" :
      CHECKPOINT_REALMS[chapter.scene].split("-").map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
    return { action: "Continue", detail: where + (restored ? " · " + seals : "") };
  }
  if (!state.typewriterAwakened) return { action: "Begin", detail: "" };
  const done = state.realms["great-battle"]?.cleared;
  return { action: done ? "Visit the library" : "Continue", detail: done ? "Home again · " + seals : "Portal library · " + seals };
}
