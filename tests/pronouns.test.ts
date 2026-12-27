// Unit tests for gender-aware Wren pronoun templating and ensuring Almanac /
// realm lore prose contains no stray hardcoded masculine pronouns for Wren.
import "./_setup";
import { assert, assertEqual, suite } from "./_assert";
import { formatWrenText } from "../src/game/pronouns";
import { REALM_LORE } from "../src/game/realmLore";
import { ALMANAC_LORE_PAGES } from "../src/game/almanacLorePages";

await suite("pronouns: boy, girl, and neutral substitutions", async () => {
  const tpl = "{Subj} kept {poss} lamp by {refl}, and the smith smiled at the {kid}. {Subj} {was} ready.";
  assertEqual(
    formatWrenText(tpl, "boy"),
    "He kept his lamp by himself, and the smith smiled at the lad. He was ready.",
    "boy pronouns",
  );
  assertEqual(
    formatWrenText(tpl, "girl"),
    "She kept her lamp by herself, and the smith smiled at the lass. She was ready.",
    "girl pronouns",
  );
  assertEqual(
    formatWrenText(tpl, null),
    "They kept their lamp by themselves, and the smith smiled at the kid. They were ready.",
    "neutral pronouns",
  );
});

await suite("pronouns: all REALM_LORE & ALMANAC_LORE_PAGES templates resolve cleanly", async () => {
  const allStrings: Array<[string, string]> = [];
  for (const [realmId, lore] of Object.entries(REALM_LORE)) {
    allStrings.push([`realm:${realmId}:intro`, lore.intro]);
    for (const [k, v] of Object.entries(lore.endings)) {
      allStrings.push([`realm:${realmId}:${k}`, v]);
    }
  }
  for (const [id, page] of Object.entries(ALMANAC_LORE_PAGES)) {
    allStrings.push([`page:${id}`, page.body]);
  }
  for (const [label, text] of allStrings) {
    assert(!/\blad\b/i.test(text), `${label} should use {kid}, not hardcoded "lad"`);
    for (const g of ["boy", "girl", null] as const) {
      const rendered = formatWrenText(text, g);
      assert(!/\{[A-Za-z]+\}/.test(rendered), `${label} left unresolved token for ${String(g)}: ${rendered}`);
    }
  }
});
