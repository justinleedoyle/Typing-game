import { RELIC_EFFECTS, type CombatEffectId } from "./relicEffects";
import { RELICS } from "./relics";

// Explain what the object can do, without promising an extra charge when
// another object has already filled a shared allowance.
const USES: Record<CombatEffectId, string> = {
  "quiet-advance": "Slows approaching enemies.",
  "warm-light": "Softens darkness, glare and mist.",
  "soul-banked": "Gives you Soul for a spell at the start of a Forge wave.",
  "soul-thrift": "Lowers the cost of Forge spells.",
  "ward-breach": "Can save you from a breach in the Bell or on Sky Island.",
  "forgive-economy-miss": "Can spare you a slip in the Bell or on Sky Island.",
  "unseal": "Can hold your place on Sky Island’s sealed scroll.",
  "toll-strike": "Can strike the strongest foe once in a realm.",
  "bind-beat": "Can stop a wave for a breath.",
  "jam-foe": "Can jam the strongest foe once in a realm.",
  "auto-ease": "Marks the easiest foe in each wave.",
  "forgive-wave-miss": "Forgives the first slip of a wave.",
  "mist-clear": "Lifts the mist in the Haunted Wood.",
  "companion-trip": "Trips an approaching foe in the Bell, Forge and Wood.",
};

export function keepsakeNotes(id: string) {
  const relic = RELICS[id];
  const effect = RELIC_EFFECTS[id];
  if (!relic || !effect) return null;
  const use = effect.combat ? USES[effect.combat.effect]
    : effect.isCompanion ? "Can guide the haunts away when Holdfast calls."
    : effect.alignment === "kindness" ? "Adds a quiet voice to the last battle."
    : "Adds a forceful voice to the last battle.";
  return { name: relic.name, flavor: relic.flavor, use, companion: effect.isCompanion };
}
