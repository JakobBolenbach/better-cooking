// The name to buy by (issue #238, round "buy names"): what a list item looks like to a store's search and to the product matcher. The
// list name is the item's identity (src/ingredientKey.ts); a store sells things under plainer names. So:
// - Preparation that does not tell products apart ("gemahlen", "gerieben", "gehackt", "ground", `KITCHEN_WORDS` and `GROUND_WORDS` in
//   src/ingredientWords.ts) is optional: a product with the word scores a little higher, a product without it still meets the item.
//   Words that make another product (getrocknet, geschält, TK, crushed, sliced, ...) stay required.
// - An alternative ("..., ersatzweise normale Walnusskerne", "Butter oder Margarine") is another name to try, after the main one.
// Pure, tested in tests/buyName.test.ts. Used by prepareItem (src/productMatch.ts), wantedOf (src/fetchPlan.ts) and the chains' searches.
import { ingredientKeyUncached, plainName } from "./ingredientKey";
import { alternativesOf, withoutMarker } from "./ingredientTail";
import { ADVERB_WORDS, GROUND_WORDS, KITCHEN_WORDS, tail } from "./ingredientWords";

/** One word as the matcher writes it: key form, endings cut. */
const stemOf = (w: string): string => tail(ingredientKeyUncached(w).replace(/\s+/g, ""));

const OPTIONAL = new Set([...KITCHEN_WORDS, ...GROUND_WORDS].map(stemOf).filter(Boolean));

/** Is this stem (as `prepareItem` writes its words) a preparation word that only counts as a bonus? */
export const isOptionalStem = (stem: string): boolean => OPTIONAL.has(stem);

/**
 * Things whose preparation does not change the product: a spice ground or grated (ginger and coriander are not: they are sold fresh and dried). For every other thing the
 * word stays required: "gehackte Tomaten" are cans, "geriebener Käse" and "gemahlene Mandeln" are other products than "Käse" and
 * "Mandeln", "Gehacktes" is mince (the exception of docs/shopping-identity.md, "Preparation").
 */
const PLAIN_NOUNS = [
  ...["Pfeffer", "Muskat", "Zimt", "Kümmel", "Kardamom", "Nelken", "Piment", "Kurkuma"],
  ...["pepper", "nutmeg", "cinnamon", "cumin", "cardamom", "cloves", "allspice", "turmeric"],
].map(stemOf);

/** May the preparation words of a name be optional, given its other words (stems)? Only when one of them is a plain noun. */
export const optionalAllowed = (required: readonly string[]): boolean =>
  required.some((w) => PLAIN_NOUNS.some((n) => w.startsWith(n) || w.endsWith(n)));

/** Words in front of a preparation word that only describe it ("frisch gemahlen", "fein gehackt"); they go with it. */
const ADVERBS = new Set([...ADVERB_WORDS, "frisch", "freshly"].map(stemOf));

/** The text without its optional preparation words and their adverbs ("frisch gemahlener Pfeffer" → "Pfeffer"); unchanged when nothing else would be left. */
export function withoutOptional(text: string): string {
  const stems = text
    .split(/\s+/)
    .map((w) => stemOf(w.replace(/[^\p{L}-]+/gu, "")))
    .filter((w) => w && !isOptionalStem(w) && !ADVERBS.has(w));
  if (!optionalAllowed(stems)) return text;
  const kept: string[] = [];
  for (const w of text.split(/\s+/)) {
    const bare = w.replace(/[^\p{L}-]+/gu, "");
    if (!bare || !isOptionalStem(stemOf(bare))) kept.push(w);
    else if (kept.length && ADVERBS.has(stemOf(kept[kept.length - 1].replace(/[^\p{L}-]+/gu, "")))) kept.pop();
  }
  return kept.some((w) => /\p{L}/u.test(w)) ? kept.join(" ") : text;
}

const SEPARATOR = /\s(?:oder|or)\s/iu;

/**
 * The names to try for a list name, the main one first: the name itself, then what it offers as an alternative ("ersatzweise ...",
 * "oder ..."), each without optional preparation words and written without comma ("Walnusskerne, schwarz" → "Walnusskerne schwarz").
 * Never empty for a name with letters; a name appears once.
 */
export function buyNames(name: string): string[] {
  const written = [plainName(name), ...alternativesOf(name).map(withoutMarker)].flatMap((n) => n.split(SEPARATOR));
  const out: string[] = [];
  for (const raw of written) {
    const text = withoutOptional(raw.replace(/,/g, " ").replace(/\s+/g, " ").trim());
    if (/\p{L}/u.test(text) && !out.includes(text)) out.push(text);
  }
  return out.length ? out : [name];
}

/**
 * The bonus for the preparation words of an item that a product has too ("Pfeffer gemahlen"): `each` per word; the word counts as met
 * (it is added to `used`, so it is no extra word of the title). `words` are the product's words as the matcher keeps them.
 */
export function optionalBonus(
  optional: readonly string[],
  words: readonly { key: string }[],
  used: Set<number>,
  each: number,
): number {
  let bonus = 0;
  for (const w of optional) {
    const at = words.findIndex((x) => x.key === w);
    if (at >= 0 && !used.has(at)) {
      used.add(at);
      bonus += each;
    }
  }
  return bonus;
}
