// The form suffix of a spice compound (issue #349): recipes write "Paprikapulver", "Chiliflocken", "Pimentkörner"; the shelf says
// "Paprika Edelsüß", "Chili". For a hand-picked list of spice heads the form is cut off and becomes a bonus word (a product that has it
// scores a little higher); the item then needs a product of the aisle "spices", and "other" does not count: without that guard
// "Korianderpulver" would meet fresh coriander, "Chiliflocken" a "Chili con Carne" and "Zimtpulver" a stollen.
// Turmeric (Kurkuma, Curcuma) and fennel are not split: they are sold fresh, and a fresh title without a produce word reads as spice.
// Not split: names of their own (Backpulver, Haferflocken, Kokosflocken, Kakaopulver), other forms (-mark, -paste) and heads that are
// no spice on the shelf (Salz, Senf, Ingwer, Zwiebel, Knoblauch). Pure, tested in tests/spiceForm.test.ts.
import { ingredientKeyUncached } from "./ingredientKey";
import { tail } from "./ingredientWords";

/** The forms that are cut off, as `prepareItem` writes the word (the ending of "flocken" and "stange" is cut, "körner" stays). */
const FORMS = ["pulver", "flock", "korner", "stang"];

const stemOf = (w: string): string => tail(ingredientKeyUncached(w).replace(/\s+/g, ""));

const HEADS = new Set(
  [
    ...["Paprika", "Chili", "Cayenne", "Cayennepfeffer", "Pfeffer", "Zimt", "Koriander", "Curry"],
    ...["Piment", "Kardamom", "Muskat", "Kümmel", "Kreuzkümmel", "Anis", "Nelken", "Wacholder", "Vanille"],
  ].map(stemOf),
);

/** A word split into its spice head and its form ("paprikapulver" → paprika + pulver); undefined when it is none of them. */
export function splitSpiceForm(word: string): { head: string; form: string } | undefined {
  for (const form of FORMS) {
    if (!word.endsWith(form)) continue;
    // The head is returned as its stem ("nelkenpulver" → "nelk"), the way the words of a product are keyed.
    const head = stemOf(word.slice(0, word.length - form.length));
    if (HEADS.has(head)) return { head, form };
  }
  return undefined;
}

/** Words (folded, as a title writes them) of the opposite form: ground against whole. */
const OPPOSITE: Record<string, string[]> = {
  korner: ["gemahl", "pulver", "ground", "powder"],
  flock: ["gemahl", "pulver", "ground", "powder"],
  pulver: ["ganz", "korner", "stange", "whole", "beans"],
  stang: ["gemahl", "pulver", "ground", "powder"],
};

/** Does the title say the opposite of the item's form ("Pfefferkörner" against "Pfeffer gemahlen", "Zimtpulver" against "Zimt Stangen")? */
export function formClashes(forms: readonly string[] | undefined, rawWords: readonly string[]): boolean {
  return (forms ?? []).some((f) => rawWords.some((w) => OPPOSITE[f]?.some((x) => w.startsWith(x))));
}

/**
 * Words (folded) that make a title another thing than the plain spice of a split item and that the shared lists do not cover: the
 * PROCESSED words (mark, paste, sauce, chips ...) and the aisle of the title (the rightmost word, "Zimt Plätzchen") already reject the rest, and a foreign
 * beginning ("Kreuzkümmel", "Sternanis", "Cayennepfeffer") is in DIFFERENT_PARTS. Salt is a head of its own: "Chili Salz" is a salt.
 */
const OTHER_THING = ["stollen", "schnecke", "creme", "pudding", "joghurt", "likor", "wurst", "schinken", "salz"];
/** The same for words that are short or common as the end of others ("Reis", "Eis"): the whole word, and the biscuit words wherever they stand ("Plätzchen Zimt"). */
const OTHER_WORD = new Set(["eis", "tee"]);
const OTHER_START = ["platzchen", "geback", "lebkuchen", "spekulatius", "keks"];

/** Does the title name another thing than the plain spice of a split item ("Zimt Stollen", "Chili Salz")? A word may carry it anywhere ("Chili-Salz"). */
export function spiceClashes(rawWords: readonly string[]): boolean {
  return rawWords.some(
    (w) => OTHER_WORD.has(w) || OTHER_START.some((x) => w.startsWith(x)) || OTHER_THING.some((x) => w.includes(x)),
  );
}

/** The whole spice a shelf sells under its own compound ("Muskatnuss", "Zimtstangen"), as the matcher keys it. */
const WHOLE_FORMS = ["nuss", "stang"];

/**
 * Does the product word name the whole spice of the item's head word: the head and a whole form, nothing else ("Muskat" meets "Muskatnuss"
 * and "Zimt" meets "Zimtstangen", never "Muskateller", which only starts like it)? Only for a listed spice head.
 */
export const wholeSpice = (item: string, word: string): boolean =>
  HEADS.has(item) && WHOLE_FORMS.some((f) => word === item + f);
