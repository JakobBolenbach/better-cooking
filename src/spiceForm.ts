// The form suffix of a spice compound (issue #349): recipes write "Paprikapulver", "Chiliflocken", "Pimentkörner"; the shelf says
// "Paprika Edelsüß", "Chili". For a hand-picked list of spice heads the form is cut off and becomes a bonus word (a product that has it
// scores a little higher); the item then needs a product of the aisle "spices", and "other" does not count: without that guard
// "Korianderpulver" would meet fresh coriander, "Chiliflocken" a "Chili con Carne" and "Zimtpulver" a stollen.
// Turmeric (Kurkuma, Curcuma) and fennel are not split: they are sold fresh, and a fresh title without a produce word reads as spice.
// Not split: names of their own (Backpulver, Haferflocken, Kokosflocken, Kakaopulver), other forms (-mark, -paste) and heads that are
// no spice on the shelf (Salz, Senf, Ingwer, Zwiebel, Knoblauch). Pure, tested in tests/spiceForm.test.ts.
import { ingredientKeyUncached } from "./ingredientKey";
import { tail } from "./ingredientWords";

/** The forms that are cut off, as `prepareItem` writes the word (the ending of "flocken" is cut, "körner" stays). */
const FORMS = ["pulver", "flock", "korner"];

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
};

/** Does the title say the opposite of the item's form ("Pfefferkörner" against "Pfeffer gemahlen", "Zimtpulver" against "Zimt Stangen")? */
export function formClashes(forms: readonly string[] | undefined, rawWords: readonly string[]): boolean {
  return (forms ?? []).some((f) => rawWords.some((w) => OPPOSITE[f]?.some((x) => w.startsWith(x))));
}

/** Words (folded) of a baked or prepared product that carries a spice only as a flavour: such a title is no spice, whatever its aisle says. */
const FLAVOURED = [
  ...[
    "stollen",
    "schnecke",
    "kuchen",
    "geback",
    "keks",
    "platzchen",
    "lebkuchen",
    "spekulatius",
    "brot",
    "brotchen",
    "riegel",
    "waffel",
  ],
  ...[
    "mark",
    "paste",
    "sauce",
    "sosse",
    "creme",
    "pudding",
    "joghurt",
    "eis",
    "tee",
    "bonbon",
    "likor",
    "chips",
    "wurst",
    "schinken",
  ],
];

/**
 * Does the title name another thing than the plain spice of a split item? Either a word that only ends with the head ("Kreuzkümmel" for
 * "Kümmelpulver", "Sternanis", "Cayennepfeffer", "Gewürznelken") or a flavoured product ("Zimt Stollen", "Paprika Mark"). `stems` are
 * the item's words; a word that starts with a stem ("Pfefferkörner") or is a split spice itself ("Paprikapulver") is no foreign one.
 */
export function spiceClashes(stems: readonly string[], rawWords: readonly string[]): boolean {
  return rawWords.some(
    (w) =>
      FLAVOURED.some((x) => w.startsWith(x)) ||
      (!splitSpiceForm(w) && stems.some((s) => HEADS.has(s) && w.includes(s) && !w.startsWith(s))),
  );
}
