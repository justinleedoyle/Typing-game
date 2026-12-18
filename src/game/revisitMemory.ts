import type { ConsoleBand } from "./ui/consoleBand";

/** Once the last word has left, give the whole sentence and the changed
 * painting a quiet moment together before the return fade begins. */
export const MEMORY_HOLD_MS = 2400;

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
