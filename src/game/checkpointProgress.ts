import type { SaveCheckpoint } from "./saveState";
import { OPENING_STEPS, WINTER_STEPS } from "./chapterFlow";
import { BELL_STEPS } from "./bellCheckpoint";
import { FORGE_STEPS } from "./forgeCheckpoint";
import { SKY_STEPS } from "./skyCheckpoint";
import { WOOD_STEPS } from "./woodCheckpoint";

export const CHECKPOINT_STEPS: Record<SaveCheckpoint["scene"], readonly string[]> = {
  OpeningScene: OPENING_STEPS,
  WinterMountainScene: WINTER_STEPS,
  SunkenBellScene: BELL_STEPS,
  ClockworkForgeScene: FORGE_STEPS,
  SkyIslandScene: SKY_STEPS,
  HauntedWoodScene: WOOD_STEPS,
};

const BOOK_STAGES = ["intro", "lift", "carried", "place", "shelved"];

/** Sort only durable story boundaries. A retry may cost a candle or reset a
 * combo, and the encounter itself restarts without any partially typed word.
 * A pair of alternating prompts shares one position in the chapter list. */
function position({ scene, step, data }: SaveCheckpoint): number[] | null {
  const steps = CHECKPOINT_STEPS[scene];
  const at = (id: string) => steps.indexOf(id);
  if (at(step) < 0) return null;
  const index = data.index ?? 0;
  if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0) return null;
  const intro = data.intro === true ? -1 : 0;
  const reply = data.reading === true || data.response === true ? 1 : 0;
  if (scene === "WinterMountainScene") {
    if (step === "heldur" || step === "heldur-answer")
      return [at("heldur"), index, step === "heldur-answer" ? 1 : intro];
    // The fox separates the first two packs. The third follows route preparation.
    if (step === "wave") {
      const before = ["fox", "fork1", "boss"][index];
      return before ? [at(before) - 0.5] : null;
    }
    if (step === "fox") return [at(step), data.foxApproach ? 1 : 0];
  }
  if (scene === "SunkenBellScene") {
    if (step === "choir" || step === "choir-cleared")
      return [at("choir"), index, step === "choir-cleared" ? 1 : 0];
    // In Bell the cursor has moved on before the previous answer is read.
    if (step === "chant" || step === "free-aurland" || step === "claim-tongue")
      return [at(step), index, intro - reply];
  }
  if (scene === "ClockworkForgeScene" && (step === "catwalk" || step === "catwalk-answer"))
    return [at("catwalk"), index, step === "catwalk-answer" ? 1 : 0];
  if (scene === "SkyIslandScene") {
    if (step === "lighter") return [at(step), Number(data.stage ?? 0)];
    if (step === "boss") return [at(step), Number(data.phase ?? 1), reply];
    if (step === "answer-kindly") return [at(step), reply ? 2 : data.typing ? 1 : 0];
    // Etta appears between the third and fourth temples.
    if (step === "temple" || step === "temple-cleared")
      return [at("temple"), index, step === "temple-cleared" ? 2 : reply];
    if (step === "etta") return [at("temple"), 2, data.skipped ? 4 : 3];
    if (step === "etta-book") {
      const stage = BOOK_STAGES.indexOf(String(data.stage));
      return stage < 0 ? null : [at("temple"), 2, 4 + stage];
    }
  }
  return [at(step), index, intro, data.begun === true ? 1 : 0, reply];
}

/** Unknown stages or incompatible unresolved paths require a player choice.
 * A positive result means the first copy is further along. */
export function compareCheckpoints(a: SaveCheckpoint, b: SaveCheckpoint): number | null {
  if (a.scene !== b.scene) return null;
  if (a.scene === "WinterMountainScene" && a.data.foxApproach && b.data.foxApproach &&
    a.data.foxApproach !== b.data.foxApproach) return null;
  if (a.scene === "SkyIslandScene" && ((a.step === "etta-book" && b.data.skipped) ||
    (b.step === "etta-book" && a.data.skipped))) return null;
  const left = position(a), right = position(b);
  if (!left || !right) return null;
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (!Number.isFinite(diff)) return null;
    if (diff) return Math.sign(diff);
  }
  return 0;
}
