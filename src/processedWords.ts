// Words of processed goods; used by the piece weights and the "gr." reading. Pure, no Obsidian.
import { ingredientKey } from "./ingredientKey";

/** Processed goods weigh nothing like the fresh piece ("getrocknete Tomaten", "geröstete Paprika"): a word with one of these stems blocks the match. */
const PROCESSED = [
  "getrocknet",
  "eingelegt",
  "geröstet",
  "gegrillt",
  "kandiert",
  "gekocht",
  "geräuchert",
  "püriert",
  "passiert",
  "tiefgekühlt",
  "gefroren",
  "mariniert",
  "gefüllt",
  "konserviert",
  "dried",
  "pickled",
  "roasted",
  "grilled",
  "candied",
  "smoked",
  "frozen",
  "cooked",
  "canned",
  "stuffed",
  "marinated",
].map((w) => ingredientKey(w));
export const isProcessed = (word: string): boolean => PROCESSED.some((p) => word.includes(p));

/** Product forms that make a mass of the food, as opposed to cooking states: "5 gr getrocknete Tomaten" is grams, "2 gr gekochte Kartoffeln" are pieces. */
const PRODUCT_FORMS = [
  "getrocknet",
  "eingelegt",
  "kandiert",
  "geräuchert",
  "dried",
  "pickled",
  "candied",
  "smoked",
].map((w) => ingredientKey(w));
export const isProductForm = (word: string): boolean => PRODUCT_FORMS.some((p) => word.includes(p));

/** Stems of a seasoning or powder form: the name is then a mass of spice, never a fresh piece ("Paprika edelsüß", "Knoblauch granuliert"). */
const MASS_FORMS = [
  ...["gemahlen", "granuliert", "granulat", "edelsüß", "rosenscharf", "gerebelt", "pulver", "flocken", "flakes"],
  ...["ground", "powder", "granulated"],
].map((w) => ingredientKey(w));
/** Is this word (an ingredientKey word) a spice or powder form? A word that starts with the stem; a compound ("Knoblauchpulver") is a word of its own. */
export const isMassForm = (word: string): boolean => MASS_FORMS.some((f) => word.startsWith(f));

/**
 * Words that make "Paprika" the ground spice: "Paprika scharf", "Paprika mild", "Paprika ungarisch", "Paprika süß", "Paprika Delikatess"
 * and in English "sweet paprika", "hot paprika" (without "bell" the English word is the spice), "Paprika geräuchert" and "smoked paprika". A fresh pepper
 * is never sold so: it is "rote Paprika", "Spitzpaprika" or "bell pepper". The words are ingredientKey words: ß folds to "ss".
 */
const PAPRIKA_SEASONING = new Set(
  ["scharf", "mild", "ungarisch", "süß", "delikatess", "delikat", "sweet", "hot", "spicy", "geräuchert", "smoked"].map(
    (w) => ingredientKey(w),
  ),
);
/** Is this key (the words of an ingredientKey) the ground spice Paprika by a seasoning word ("paprika scharf")? */
export const isSpicePaprikaKey = (words: string[]): boolean =>
  words.includes("paprika") && words.some((w) => PAPRIKA_SEASONING.has(w));
