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
    ? { speaker: "Saga", text: "“Wren?” Saga calls from the door. Wren lays her drawing beside the Almanac. “I’m here, Saga.” “You kept it!” she says, and wraps both arms around Wren." }
    : gender === "girl"
      ? { speaker: "Magnus", text: "Magnus is still by the door, just as he promised. “Wren?” The joke he had ready disappears. “I’m here, Magnus.” He pulls Wren into a hug." }
      : { speaker: null, text: "Someone has kept the study lamp burning. “Are you there?” Runa calls. “I’m here,” Wren answers. The journey has brought Wren home." };
  return [arrival, sibling, {
    speaker: "Runa",
    text: "The brass star at Runa’s belt glows. “Enough words for tonight.” The Almanac closes gently. Outside, Holdfast begins to wake.",
  }];
}
