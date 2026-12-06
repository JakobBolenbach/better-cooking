// "1 gr. Zwiebel": the abbreviation "gr." in front of a countable item means "groß", not "Gramm". Pure, no Obsidian.
// Tested in tests/unitGr.test.ts.
import { ingredientKey } from "./ingredientKey";
import { isMassForm, isProductForm } from "./processedWords";
import { isCountable } from "./units";

/** Countable foods that a recipe counts in pieces and calls "groß" (stems; plural endings are allowed). */
const COUNTABLE =
  /^(?:zwiebel|gemüsezwiebel|schalotte|kartoffel|süßkartoffel|tomate|spitzpaprika|paprikaschote|möhre|karotte|gurke|zucchini|aubergine|lauch|porree|fenchel|kohlrabi|apfel|äpfel|birne|zitrone|limette|orange|banane|mango|pfirsich|kiwi|avocado|brokkoli|blumenkohl|chilischote)(?:n|en|e|s)?$|^(?:ei|eier)$/iu;

/** A colour in front of "Paprika" rules out the spice ("rote Paprika" is a pepper, "Paprika edelsüß" is not). */
const COLOUR = /^(?:rot|gelb|grün|orange)(?:e|en|er|es|em)?$/iu;

/** Words of a product form that turn the name into a mass, besides the spice forms of `isMassForm` (ground, powder ...). */
const MASS_WORD = /^(?:püree|saft|schale|abrieb)$/iu;

/** Words that start a purpose or an addition: the name ends in front of them ("Kartoffeln für Püree"). */
const HEAD_END = /^(?:für|zum|zur|for|to|mit|with)$/iu;

/** Mass forms that count in the tail after a comma or bracket too ("Chilischoten, getrocknet", "Tomaten (passiert)"); cooking states and fruit parts do not. */
const TAIL_FORM = /^(?:passiert\p{L}*|püriert\p{L}*)$/iu;

/** A processing prefix in front of a hyphen: "TK-Zwiebeln" is frozen and "Röst-Zwiebeln" roasted onions, not a fresh piece. */
const PROCESSING_PREFIX = /^(?:tk|röst|trocken|dörr)$/iu;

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

/** "Bio-Zitrone" counts as its last part; a word with a processing prefix ("TK-Zwiebeln") has none. */
const lastPart = (w: string): string => {
  const parts = w.split("-");
  return PROCESSING_PREFIX.test(parts[0]) && parts.length > 1 ? "" : (parts.pop() ?? w);
};

/** The words after the first comma or bracket, each segment up to its purpose word: where a product form may stand ("Tomaten, getrocknet"). */
function tailWords(text: string): string[] {
  return text
    .replace(/^\s*,\s*/, "")
    .split(/[,;()]/)
    .slice(1)
    .flatMap((seg) => {
      const words = seg
        .split(/\s+/)
        .map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""))
        .filter(Boolean);
      const end = words.findIndex((w) => HEAD_END.test(w));
      return end < 0 ? words : words.slice(0, end);
    });
}

/** Is "gr" after this amount and in front of this text a "groß" of a countable item? The item is one of the first two words ("1 gr. rote Zwiebel"). */
export function largeMark(amount: number, text: string): boolean {
  // Whole numbers only: "2,5 gr" is a mass.
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_PIECES) return false;
  const all = headWords(text);
  // Dried, ground, smoked, powder ...: a mass, not a fresh piece. Cooking states, fruit parts and purposes after the name do not count.
  const isMass = (w: string): boolean => isMassForm(ingredientKey(w));
  if (all.some((w) => isProductForm(ingredientKey(w)) || isMass(w) || MASS_WORD.test(w) || TAIL_FORM.test(w)))
    return false;
  if (tailWords(text).some((w) => isProductForm(ingredientKey(w)) || isMass(w) || TAIL_FORM.test(w))) return false;
  // A unit noun or container after "gr." ("1 gr. Stück Ingwer", "1 gr. Dose Kichererbsen") is a clear "groß": the noun is the unit.
  if (all.length > 0 && isCountable(all[0]) && all[0] !== "") return true;
  const words = all.slice(0, 2);
  return words.some((w, i) => {
    const part = lastPart(w);
    return COUNTABLE.test(part) || (/^paprika$/iu.test(part) && i > 0 && COLOUR.test(lastPart(words[i - 1])));
  });
}
