// Water in an ingredient list is never bought: it does not go onto the shopping list or into the plan. "Mineralwasser" and
// "Kokoswasser" are products and stay. The words are the ones cook-from-home counts as at home (BASIC_NAMES, BASIC_WITH in
// src/ingredientWords.ts). Pure, tested in tests/water.test.ts.
import { ingredientKey } from "./ingredientKey";
import { BASIC_WITH, WATER_NAMES } from "./ingredientWords";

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
