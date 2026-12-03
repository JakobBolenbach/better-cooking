// The one reader of flour Types ("Type 405", "Typ 1050", "T550", "Tipo 00", "Weizenmehl 1050", "Mehl (405)"). The identity layer
// (src/ingredientKey.ts) and the product matcher (src/productMatch.ts) both use it, so they agree on what names a Type.

/** Flour types: other numbers are amounts. "00" is the Italian grade. */
export const TYPES = "405|550|630|812|997|1050|1150|1370|1600|1700|1800|00";

/** The words that write the Type in front of its number. */
export const TYPE_WORDS = "type|typ|tipo|t";

const UNIT = "(?:g|kg|gramm|ml|l)";
/** "Type 45" (any 2 to 4 digits behind the full word), "T405" (a known Type behind the letter). */
const PREFIXED = `\\b(?:(?:type|typ|tipo)\\s*(\\d{2,4})|t\\s*(${TYPES}))\\b`;
/** "Weizenmehl 1050", "Mehl (405)": a known Type right behind a flour word, unless a unit follows ("Mehl 1800 g"). */
const AFTER_FLOUR = `(?:mehl|flour)\\s*\\(?\\s*(${TYPES})\\b(?!\\s*${UNIT}\\b)`;

/** The flour Types a text names, as "t405". Empty: the text names no Type in any of these notations. */
export function flourTypes(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(new RegExp(PREFIXED, "giu"))) out.push(`t${m[1] ?? m[2]}`);
  for (const m of text.matchAll(new RegExp(AFTER_FLOUR, "giu"))) out.push(`t${m[1]}`);
  return out;
}
