// The name to buy by (issue #238, round "buy names"): what a list item looks like to a store's search and to the product matcher. The
// list name is the item's identity (src/ingredientKey.ts); a store sells things under plainer names. So:
// - Preparation that does not tell products apart ("gemahlen", "gerieben", "gehackt", "ground", `KITCHEN_WORDS` and `GROUND_WORDS` in
//   src/ingredientWords.ts) is optional: a product with the word scores a little higher, a product without it still meets the item.
//   Words that make another product (getrocknet, geschält, TK, crushed, sliced, ...) stay required.
// - An alternative ("..., ersatzweise normale Walnusskerne", "Butter oder Margarine") is another name to try, after the main one.
// Pure, tested in tests/buyName.test.ts. Used by prepareItem (src/productMatch.ts), wantedOf (src/fetchPlan.ts) and the chains' searches.
import { ingredientKeyUncached, plainName } from "./ingredientKey";
import { neutralOilNames, splitOr } from "./buyOr";
import { alternativesOf, split, withoutAlternatives, withoutMarker } from "./ingredientTail";
import {
  ADVERB_WORDS,
  ARTICLE_WORDS,
  CONTAINER_WORDS,
  GROUND_WORDS,
  KITCHEN_WORDS,
  lettersOf,
  tail,
} from "./ingredientWords";
import { hasRejection, isSourceAlternative } from "./ingredientNotes";
import { isWater } from "./water";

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
    .map((w) => stemOf(lettersOf(w)))
    .filter((w) => w && !isOptionalStem(w) && !ADVERBS.has(w));
  if (!optionalAllowed(stems)) return text;
  const kept: string[] = [];
  for (const w of text.split(/\s+/)) {
    const bare = lettersOf(w);
    if (!bare || !isOptionalStem(stemOf(bare))) kept.push(w);
    else if (kept.length && ADVERBS.has(stemOf(lettersOf(kept[kept.length - 1])))) kept.pop();
  }
  return kept.some((w) => /\p{L}/u.test(w)) ? kept.join(" ") : text;
}

/** The names a buy name offers at most: the main one and one alternative (a store is asked twice per item, see README "Network use"). */
export const MAX_BUY_NAMES = 2;

const CONTAINER = CONTAINER_WORDS.join("|");
const ARTICLE = ARTICLE_WORDS.join("|");
/** "aus der Dose", "im Glas", "from a jar": where a thing is sold, not what it is called. */
const CONTAINER_PHRASE = new RegExp(
  `(?:^|[\\s(])(?:aus|in|im|from)\\s+(?:(?:${ARTICLE})\\s+)?(${CONTAINER})(?![\\p{L}])`,
  "iu",
);
/** The same cut short, as lines written before the container word was kept have it ("Tomaten, aus der"). */
const DANGLING = new RegExp(`\\s(?:aus|in|im|from)(?:\\s+(?:${ARTICLE}))?$`, "iu");

/** The container word a text names ("Kichererbsen aus der Dose" → "Dose"), as the hint for the aisle of the item. */
export const containerIn = (text: string): string | undefined => CONTAINER_PHRASE.exec(text)?.[1];

/**
 * The container of a list name as the line holds it: read from `plainName`, so a line written before the container word was kept
 * ("Tomaten, aus der") has its "Dose" too, and a bracket ("Kichererbsen (aus der Dose)") counts like a comma.
 */
export const containerOf = (name: string): string | undefined => containerIn(plainName(name));

/** The text without its container phrase: the name to search for ("Kichererbsen aus der Dose" → "Kichererbsen"). */
export const withoutContainer = (text: string): string =>
  text.replace(CONTAINER_PHRASE, " ").replace(DANGLING, "").replace(/\s+/g, " ").trim();

/**
 * Words that make water a product (sparkling, still, mineral, spring ...), at the start of a word: "Quellwasser" and "Wasser, still"
 * are bought, "destilliert" and "zum Quellen" are not. Shared by `mainText` and `isWaterProductNote`.
 */
export const WATER_PRODUCT =
  /(?:^|[^\p{L}])(?:sprudel|still|mineral|sparkling|kohlens|medium|classic|prickel|soda|tonic|quell(?!en)|heil)/iu;

/**
 * Whether a line names a water product in the note that `ingredientName` drops (a bracket or the part behind the comma): "Wasser
 * (mit Kohlensäure)", "Wasser, still". Only the first three words of a note count, so a long remark ("plus more if the dough is
 * still dry") is no product.
 */
export function isWaterProductNote(line: string): boolean {
  const notes = [...line.matchAll(/\(([^)]*)\)/g)].map((m) => m[1]);
  const tail = /,(?!\d)(.*)$/.exec(line.replace(/\([^)]*\)/g, " "));
  if (tail) notes.push(tail[1]);
  return notes.some((n) => WATER_PRODUCT.test(n.trim().split(/\s+/).slice(0, 3).join(" ")));
}

/**
 * The main part of a name to cut at "oder". The temperature words stay for the check whether the line offers only water, so "Heißes
 * oder kaltes Wasser" and "Kochendes oder warmes Wasser" are water whatever the case of the first word; otherwise they are noise
 * as everywhere ("lauwarme Milch" is "Milch").
 */
function mainText(name: string): string {
  // Water with a preparation ("Wasser (gekocht)", "Wasser, gefiltert") is water; sparkling, still and mineral water are products.
  const { main, tail } = split(name);
  if (tail && !WATER_PRODUCT.test(tail) && isWater(main)) return main;
  const withWater = plainName(name, true);
  const parts = splitOr(withWater);
  return parts.length > 1 && parts.every(isWater) ? withWater : plainName(name);
}

/**
 * The names to try for a list name, the main one first: the name itself, then what it offers as an alternative ("ersatzweise ...",
 * "oder ..."), each without optional preparation words and container phrase and written without comma ("Walnusskerne, schwarz" →
 * "Walnusskerne schwarz"), at most `MAX_BUY_NAMES`. The container goes along as `containerIn` of the list name. Never empty for a name
 * with letters; a name appears once. Water of a recipe is no buy name (`[]` when nothing else is left); a list line without a recipe
 * (`fromRecipe` false: "6 Flaschen Wasser", "Leitungswasser") is meant to be bought and keeps its own name.
 */
export function buyNames(name: string, fromRecipe = true): string[] {
  // A name with a rejecting clause ("TK sind nicht geeignet") is never cut at "oder" and has no alternative: every part would have to carry the
  // rejection, and a side without it would search for the rejected kind. It is searched as written (its words are required), so no product meets it.
  if (hasRejection(name)) {
    const whole = withoutAlternatives(name).replace(/[,()]/g, " ").replace(/\s+/g, " ").trim();
    return fromRecipe && !/\p{L}/u.test(whole) ? [] : [whole];
  }
  // plainName drops temperature words ("kalte oder warme Milch" → "oder Milch"): a separator left at an edge goes with them. (A water
  // keeps its words through mainText, see above.)
  const edge = (t: string): string => t.replace(/^(?:oder|or)\s+|\s+(?:oder|or)$/iu, "");
  // A product the recipe's source names ("laut Quelle Himbeeressig") is tried before the general name ("Essig").
  const alternatives = alternativesOf(name);
  const fromSource = alternatives.filter((a) => isSourceAlternative(a)).map(withoutMarker);
  const others = alternatives.filter((a) => !isSourceAlternative(a)).map(withoutMarker);
  const base = [...fromSource, mainText(name), ...others].map(edge).flatMap(splitOr);
  // A name the plugin adds ("neutrales Öl" → Sonnenblumenöl, then Rapsöl) comes behind everything the recipe wrote itself.
  const clean = (raw: string): string =>
    withoutOptional(
      withoutContainer(
        raw
          .replace(/(\d),(?=\d)|,/g, (m, d?: string) => (d ? m : " "))
          .replace(/\s+/g, " ")
          .trim(),
      ),
    );
  const expanded = base.map((n) => neutralOilNames(clean(n)));
  const written = [...expanded.map((n) => n[0]), ...expanded.flatMap((n) => n.slice(1))];
  const out: string[] = [];
  let sawText = false;
  for (const raw of written) {
    const text = clean(raw);
    // Water is never bought: "Wasser oder Brühe" buys the stock, whichever side the water is on.
    if (/\p{L}/u.test(text)) sawText = true;
    if (/\p{L}/u.test(text) && !out.includes(text) && !isWater(text)) out.push(text);
  }
  return out.length ? out.slice(0, MAX_BUY_NAMES) : sawText && fromRecipe ? [] : [name];
}

/** Is everything the name offers water ("kaltes oder lauwarmes Wasser"): no buy name, the line is not bought. */
export const onlyWater = (name: string): boolean => /\p{L}/u.test(name) && buyNames(name).length === 0;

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
