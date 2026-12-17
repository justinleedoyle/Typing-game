import { selectFinalPhrase } from "./relicAlignment";

export interface HomecomingLine {
  speaker: string | null;
  text: string;
}

/** Resolve only the promise actually made in the opening. Old saves without
 * an identity get a family-neutral return, rather than an invented sibling. */
export function homecomingLines(gender: "boy" | "girl" | null, satchel: readonly string[] = []): readonly HomecomingLine[] {
  const arrival: HomecomingLine = {
    speaker: null,
    text: `On the desk, Wren’s last words to the Quiet Lord are still wet on the page. “${selectFinalPhrase(satchel)}” Holdfast is quiet. This time, the quiet feels like home.`,
  };
  const sibling: HomecomingLine = gender === "boy"
    ? { speaker: "Saga", text: "Saga is waiting by the door. Wren unfolds her drawing and lays it beside the Almanac. “You kept it,” she says. Then she is across the room, both arms around Wren." }
    : gender === "girl"
      ? { speaker: "Magnus", text: "Magnus is still by the door, just as he promised. The joke he was ready to make disappears. “You're here.” Wren nods, and he pulls Wren into a hug." }
      : { speaker: null, text: "Someone has kept the study lamp burning. Wren looks down at the open Almanac and takes a long, steady breath. The journey has brought Wren home." };
  return [arrival, sibling, {
    speaker: "Runa",
    text: "The brass star at Runa’s belt glows. “Enough words for tonight.” The Almanac closes gently. Outside, Holdfast begins to wake.",
  }];
}
