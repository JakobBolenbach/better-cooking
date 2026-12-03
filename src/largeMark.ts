// "1 gr. Zwiebel": the abbreviation "gr." in front of a countable item means "groß", not "Gramm". Pure, no Obsidian.
// Tested in tests/unitGr.test.ts.
import { ingredientKey } from "./ingredientKey";
import { isProcessed } from "./processedWords";

/** Countable foods that a recipe counts in pieces and calls "groß" (stems; plural endings are allowed). */
const COUNTABLE =
  /^(?:zwiebel|gemüsezwiebel|schalotte|kartoffel|süßkartoffel|tomate|spitzpaprika|möhre|karotte|gurke|zucchini|aubergine|lauch|porree|fenchel|kohlrabi|apfel|birne|zitrone|limette|orange|banane|mango|pfirsich|kiwi|avocado|brokkoli|blumenkohl|chilischote|ei|eier)(?:n|en|e|s)?$/iu;

/** Words that turn the line into a mass of a spice or a powder. */
const MASS_WORD = /^(?:gemahlen\p{L}*|pulver|flocken|edelsüß|rosenscharf|granulat|püree|saft|schale|abrieb)$/iu;

/** Largest count that is read as pieces: "5 gr. Tomaten" are five large ones, "250 gr Tomaten" are grams. */
const MAX_PIECES = 10;

/** Is "gr" after this amount and in front of this text a "groß" of a countable item? The item is one of the first two words ("1 gr. rote Zwiebel"). */
export function largeMark(amount: number, text: string): boolean {
  // Whole numbers only: "2,5 gr" is a mass.
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_PIECES) return false;
  const all = text
    .replace(/^\s*,?\s*/, "")
    .split(/[\s,;(]+/)
    .filter(Boolean);
  // Dried, ground, smoked, powder ...: a mass, not a fresh piece ("10 gr getrocknete Tomaten", "5 gr Zwiebel getrocknet").
  if (all.some((w) => isProcessed(ingredientKey(w)) || MASS_WORD.test(w))) return false;
  const words = all.slice(0, 2);
  return words.some((w) => COUNTABLE.test(w.replace(/[^\p{L}]+$/u, "")));
}
