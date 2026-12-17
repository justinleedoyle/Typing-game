import type { ConsoleBand } from "./ui/consoleBand";

/** Only committed words go into the memory. Publish on the last key, before
 * the word's exit animation, using the same line on canvas and on touch. */
export function rememberWords(
  words: readonly string[], index: number,
  narrate: (line: string) => void, band: Pick<ConsoleBand, "interlude">,
): () => void {
  return () => {
    const line = words.slice(0, index + 1).join(" ");
    narrate(line);
    if (index === words.length - 1) band.interlude = line;
  };
}
