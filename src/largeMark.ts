// "1 gr. Zwiebel": the abbreviation "gr." in front of a countable item means "groß", not "Gramm". Pure, no Obsidian.
// Tested in tests/unitGr.test.ts.
import { ingredientKey } from "./ingredientKey";
import { isProductForm } from "./processedWords";

/** Countable foods that a recipe counts in pieces and calls "groß" (stems; plural endings are allowed). */
const COUNTABLE =
  /^(?:zwiebel|gemüsezwiebel|schalotte|kartoffel|süßkartoffel|tomate|spitzpaprika|paprikaschote|möhre|karotte|gurke|zucchini|aubergine|lauch|porree|fenchel|kohlrabi|apfel|äpfel|birne|zitrone|limette|orange|banane|mango|pfirsich|kiwi|avocado|brokkoli|blumenkohl|chilischote|ei|eier)(?:n|en|e|s)?$/iu;

/** A colour in front of "Paprika" rules out the spice ("rote Paprika" is a pepper, "Paprika edelsüß" is not). */
const COLOUR = /^(?:rot|gelb|grün|orange)(?:e|en|er|es|em)?$/iu;

/** Words of a product form of a spice or a food that turn the name into a mass: ground, powder ... */
const MASS_WORD = /^(?:gemahlen\p{L}*|pulver|flocken|edelsüß|rosenscharf|granulat|püree|saft|schale|abrieb)$/iu;

/** Words that start a purpose or an addition: the name ends in front of them ("Kartoffeln für Püree"). */
const HEAD_END = /^(?:für|zum|zur|for|to|mit|with)$/iu;

/** Largest count that is read as pieces: "5 gr. Tomaten" are five large ones, "250 gr Tomaten" are grams. */
const MAX_PIECES = 10;

/** The words of the name: up to the first comma, bracket or purpose word, without punctuation at the ends of a word. */
function headWords(text: string): string[] {
  const head = text.replace(/^\s*,\s*/, "").split(/[,;(]/)[0];
  const words = head
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""))
    .filter(Boolean);
  const end = words.findIndex((w) => HEAD_END.test(w));
  return end < 0 ? words : words.slice(0, end);
}

/** "Bio-Zitrone" counts as its last part. */
const lastPart = (w: string): string => w.split("-").pop() ?? w;

/** Is "gr" after this amount and in front of this text a "groß" of a countable item? The item is one of the first two words ("1 gr. rote Zwiebel"). */
export function largeMark(amount: number, text: string): boolean {
  // Whole numbers only: "2,5 gr" is a mass.
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_PIECES) return false;
  const all = headWords(text);
  // Dried, ground, smoked, powder ...: a mass, not a fresh piece. Cooking states, fruit parts and purposes after the name do not count.
  if (all.some((w) => isProductForm(ingredientKey(w)) || MASS_WORD.test(w))) return false;
  const words = all.slice(0, 2);
  return words.some((w, i) => {
    const part = lastPart(w);
    return COUNTABLE.test(part) || (/^paprika$/iu.test(part) && i > 0 && COLOUR.test(lastPart(words[i - 1])));
  });
}
