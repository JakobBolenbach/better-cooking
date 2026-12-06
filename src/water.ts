// Water in an ingredient list is never bought: it does not go onto the shopping list or into the plan. "Mineralwasser" and
// "Kokoswasser" are products and stay. The words are the ones cook-from-home counts as at home (BASIC_NAMES, BASIC_WITH in
// src/ingredientWords.ts). Pure, tested in tests/water.test.ts.
import { ingredientKey } from "./ingredientKey";
import { BASIC_WITH, WATER_ADJECTIVES_DE, WATER_ADJECTIVES_EN, WATER_NAMES, normalize } from "./ingredientWords";

const keys = (list: string[]) => new Set(list.map((w) => ingredientKey(w)).filter(Boolean));
const WATER = keys(WATER_NAMES);
const WITH = keys(BASIC_WITH);

/** Is the name water ("Wasser", "Leitungswasser", "heißes Wasser", "cold water", "Wasser, Wasser pro Nudeln")? */
export function isWater(name: string): boolean {
  const words = ingredientKey(name)
    .split(" ")
    .filter((w) => w && !WITH.has(w));
  return words.length > 0 && words.every((w) => WATER.has(w));
}

const DE_FORMS = new Set(
  WATER_ADJECTIVES_DE.flatMap((stem) => ["", "e", "es", "er", "en", "em"].map((end) => normalize(stem) + end)),
);
const EN_WORDS = new Set(WATER_ADJECTIVES_EN.map(normalize));

/**
 * Is this one word only an adjective of a water ("heißes", "Heißes", "Heisses", "kalt", "hot", "ice")? Recognised from the lists the water words come
 * from, so it agrees with `isWater` (both compare the folded word, so the Swiss "heisses" counts like "heißes"): a German one is a form of a stem in WATER_ADJECTIVES_DE, an English one is exactly
 * a word of WATER_ADJECTIVES_EN. Anything else ("Rum", "coffee", "juices") is a name. Sparkling and still are no adjective: a
 * "sparkling water" is a product.
 */
export function isWaterAdjective(word: string): boolean {
  const folded = normalize(word);
  return EN_WORDS.has(folded) || DE_FORMS.has(folded);
}
