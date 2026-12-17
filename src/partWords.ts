// A part of a plant in a list name ("Knoblauchzehe", "Selleriestange", "Zimtstange", "Thymianzweig", "Lorbeerblatt", "Petersilienbund"): the
// shelf sells the thing itself ("Knoblauch", "Sellerie"), so the item is read as its head and the compound stays a second way to meet it
// (the same `whole` as the spice forms, src/spiceForm.ts). The rule is one for every part word: the compound must stay in the aisle of its
// head and the head must be fresh produce or a spice, so "Salzstange" (sweets), "Käsestange", "Brotstange", "Zuckerstange" are never cut.
// Pure, tested in tests/nameMatching.test.ts.

import { aisleOf } from "./aisles";
import { canon } from "./productGuards";
import { foldName } from "./shopPrices";

/**
 * What a part word is called in a compound, folded like a title ("stängel" as "stangel"), with its plural endings. A "stange" is not one: it
 * is also a snack or a pastry ("Kartoffelstange", "Käsestange"); a spice in sticks is read as a form of the spice (src/spiceForm.ts).
 */
const PART_ENDING = /(zehe|blatt|blatter|bund|stangel|stiel|zweig)(?:n|e|en)?$/u;
/** The shortest head left in front of a part word ("Salz" and "Kopf" are no head of a part). */
const MIN_HEAD = 5;

/** The head of a word with a part ("Knoblauchzehen" gives "Knoblauch", folded); undefined when it has none or is not one of a plant. */
export function headOfPart(word: string): string | undefined {
  const folded = foldName(word);
  const cut = PART_ENDING.exec(folded);
  const head = cut ? folded.slice(0, cut.index) : "";
  if (head.length < MIN_HEAD) return undefined;
  const whole = aisleOf(word);
  const own = aisleOf(head);
  // The aisle list knows few compounds of a part ("Knoblauchzehe" is produce, "Thymianzweig" is not): for fresh produce "other" is enough, for a
  // spice the compound must be one too ("Lorbeerblatt"), so a head that is a spice and the name of something else never loses its part.
  return (own === "produce" && (whole === "produce" || whole === "other")) || (own === "spices" && whole === "spices")
    ? head
    : undefined;
}

/** The text with every compound of a part word cut to its head, and the keys of the head with the compound as written ("knoblauch" → "knoblauchzeh"). */
export function withoutParts(text: string): { text: string; whole: Record<string, string> } {
  const whole: Record<string, string> = {};
  const out = text.replace(/\p{L}+/gu, (word) => {
    const head = headOfPart(word);
    if (!head) return word;
    whole[canon(head)] = canon(foldName(word));
    return head;
  });
  return { text: out, whole };
}
