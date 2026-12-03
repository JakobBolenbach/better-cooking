// The one reader of flour Types ("Type 405", "Typ-550", "T550", "Tipo 00", "Weizenmehl Bio 1050", "1050er", "Mehl (405)"). The
// identity layer (src/ingredientKey.ts), the product matcher (src/productMatch.ts) and the head word of a line (src/cooking.ts,
// src/ingredientTail.ts) all build on the patterns here, so they agree on what names a Type.

/** Flour types: other numbers are amounts. "00" is the Italian grade. */
export const TYPES = "405|550|630|812|815|997|1050|1150|1370|1600|1700|1740|1800|00";
/** Standing alone (no Type word in front), "00" is no Type: it is too often just digits. */
const BARE_TYPES = "405|550|630|812|815|997|1050|1150|1370|1600|1700|1740|1800";

/** Units that make a number an amount ("Mehl 1800 g"). */
const UNIT = "(?:g|gr|kg|gramm|ml|l|stk|st|stück|stueck|pck|pkg|packung|beutel)";

/** A Type written with its word: "Type 45" (2 to 4 digits) or "Typ 0", "Tipo 0" (1 to 4 digits), "T405" (a known Type behind the letter); "-", ":" and blanks may sit between. */
export const PREFIXED = `\\b(?:(?:type|typ)[\\s:-]*(?:\\d{2,4}|0)|tipo[\\s:-]*\\d{1,4}|t[\\s:-]*(?:${TYPES}))(?:er)?(?!\\d)`;
/** A known Type standing alone ("Weizenmehl Bio 1050", "1050er"), not part of a bigger number, a product ("2 x 405 g") or an amount ("1800 g"). */
const BARE = `(?<![\\p{L}\\p{N}.,])(?<!(?:^|[^\\p{L}])[x×]\\s*)(?:${BARE_TYPES})(?:er)?(?![\\d%]|[.,]\\d)(?!\\s*${UNIT}\\b)`;

/** "00" right behind a flour word ("Weizenmehl 00", "Weizenmehl (00)") is the Italian grade; anywhere else it is no Type. */
const AFTER_FLOUR_00 = new RegExp(`(?<=(?:mehl|flour)\\s*\\(?\\s*)00(?![\\d%]|[.,]\\d)(?!\\s*${UNIT}\\b)`, "giu");

const FLOUR = /mehl|flour/iu;
const DIGITS = /(\d+)\D*$/u;

/** The text with every Type notation written as one word "type405" (a bare number only in a text that names flour). */
export function normalizeTypes(text: string): string {
  const read = (m: string) => `type${DIGITS.exec(m)?.[1] ?? m}`;
  const out = text.replace(new RegExp(PREFIXED, "giu"), read);
  return FLOUR.test(out) ? out.replace(new RegExp(BARE, "giu"), read).replace(AFTER_FLOUR_00, read) : out;
}

/** The flour Types a text names, as "t405". Empty: the text names no Type in any of these notations. */
export function flourTypes(text: string): string[] {
  return [...normalizeTypes(text).matchAll(/\btype(\d+)/gu)].map((m) => `t${m[1]}`);
}

/** Does the text write a Type with its word ("Type 405", "T550", "Tipo 00")? */
export const namesPrefixedType = (text: string): boolean => new RegExp(PREFIXED, "iu").test(text);

/** Is the word one of the known Type numbers? */
export const isTypeNumber = (w: string): boolean => new RegExp(`^(?:${TYPES})$`, "u").test(w);
