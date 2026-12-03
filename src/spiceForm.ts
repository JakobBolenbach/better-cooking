// The form suffix of a spice compound (issue #349): recipes write "Paprikapulver", "Chiliflocken", "Pimentkörner"; the shelf says
// "Paprika Edelsüß", "Chili". For a hand-picked list of spice heads the form is cut off and becomes a bonus word (a product that has it
// scores a little higher); the item then needs a product of the aisle "spices", and "other" does not count: without that guard
// "Korianderpulver" would meet fresh coriander, "Chiliflocken" a "Chili con Carne" and "Zimtpulver" a stollen.
// Not split: names of their own (Backpulver, Haferflocken, Kokosflocken, Kakaopulver), other forms (-mark, -paste) and heads that are
// no spice on the shelf (Salz, Senf, Ingwer, Zwiebel, Knoblauch). Pure, tested in tests/spiceForm.test.ts.
import { ingredientKeyUncached } from "./ingredientKey";
import { tail } from "./ingredientWords";

/** The forms that are cut off, as `prepareItem` writes the word (the ending of "flocken" is cut, "körner" stays). */
const FORMS = ["pulver", "flock", "korner"];

const stemOf = (w: string): string => tail(ingredientKeyUncached(w).replace(/\s+/g, ""));

const HEADS = new Set(
  [
    ...["Paprika", "Chili", "Cayenne", "Cayennepfeffer", "Pfeffer", "Zimt", "Koriander", "Kurkuma", "Curcuma", "Curry"],
    ...["Piment", "Kardamom", "Muskat", "Kümmel", "Kreuzkümmel", "Fenchel", "Anis", "Nelken", "Wacholder", "Vanille"],
  ].map(stemOf),
);

/** A word split into its spice head and its form ("paprikapulver" → paprika + pulver); undefined when it is none of them. */
export function splitSpiceForm(word: string): { head: string; form: string } | undefined {
  for (const form of FORMS) {
    if (!word.endsWith(form)) continue;
    const head = word.slice(0, word.length - form.length);
    if (HEADS.has(head) || HEADS.has(stemOf(head))) return { head, form };
  }
  return undefined;
}
