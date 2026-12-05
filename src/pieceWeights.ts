// Typical weights of produce sold by weight but listed in pieces ("2 Zwiebeln") (issue #238, ADR 0012): the shopping plan uses them to
// choose a pack or a loose price when a store only has prices by weight ("2-kg-Netz", "per kg"). The weights are for a medium piece,
// rounded up, so the estimate is rather a pack too much than one too little. Eggs, avocados and the like are not here: they stay
// pieces. Pure, no Obsidian. Tested in tests/pieceWeights.test.ts.

import { ingredientKey } from "./ingredientKey";
import { isProcessed } from "./processedWords";
import { countUnit, isStalk } from "./shopAmount";

/** Grams of one medium piece, rounded up; every name in German and English (ingredientKey folds plural and spelling). */
const WEIGHTS: [string[], number][] = [
  [["Zwiebel", "onion"], 100],
  [["rote Zwiebel", "red onion"], 80],
  [["Schalotte", "shallot"], 30],
  [["Frühlingszwiebel", "spring onion"], 25],
  [["Knoblauch", "garlic"], 50],
  [["Knoblauchzehe", "garlic clove"], 5],
  [["Kartoffel", "potato"], 100],
  [["Süßkartoffel", "sweet potato"], 250],
  [["Möhre", "Karotte", "carrot"], 80],
  [["Tomate", "tomato"], 80],
  [["Paprika", "bell pepper"], 160],
  // Estimates like the others: a pointed pepper is a little lighter than a bell pepper; a walnut kernel (half of a nut) is about 5 g.
  [["Spitzpaprika", "pointed pepper"], 160],
  [["Walnusskern", "Walnuss", "walnut kernel"], 5],
  [["Chilischote", "chili"], 15],
  [["Zucchini", "courgette"], 250],
  [["Gurke", "cucumber"], 400],
  [["Aubergine", "eggplant"], 300],
  [["Lauch", "Porree", "leek"], 200],
  [["Brokkoli", "broccoli"], 450],
  [["Blumenkohl", "cauliflower"], 800],
  [["Kohlrabi"], 300],
  [["Fenchel", "fennel"], 300],
  [["Rote Bete", "beetroot"], 120],
  [["Zitrone", "lemon"], 100],
  [["Limette", "lime"], 60],
  [["Apfel", "apple"], 150],
  [["Birne", "pear"], 180],
  [["Banane", "banana"], 120],
  [["Orange"], 180],
  [["Mandarine", "Clementine", "mandarin"], 80],
  [["Kiwi"], 80],
  [["Pfirsich", "peach"], 150],
  [["Mango"], 350],
];
/** Units that are a part of one thing, not a count of pieces: a clove of garlic. */
const CLOVES = new Set(["zehe", "zehen", "clove", "cloves"]);
const GARLIC = ingredientKey("Knoblauch");

/** Spice and powder forms ("Paprika edelsüß", "Knoblauch granuliert"): a mass of spice, not a piece of the fresh food. */
const SPICE_FORMS = [
  "gemahlen",
  "granuliert",
  "edelsüß",
  "gerebelt",
  "pulver",
  "flocken",
  "ground",
  "powder",
  "granulated",
].map((w) => ingredientKey(w));
const isSpiceForm = (word: string): boolean => SPICE_FORMS.some((f) => word.includes(f));

const words = (key: string): string[] => key.split(" ").filter(Boolean);
const TABLE = WEIGHTS.flatMap(([names, grams]) => names.map((n) => ({ words: words(ingredientKey(n)), grams })));

/**
 * Grams of one piece of the item (its ingredientKey); undefined when the table has none. An exact match wins; otherwise the entry with
 * the most words that all appear in the key ("festkochende Kartoffeln" is a potato), so "gelbe Zwiebel" is an onion, never the other
 * way round. A processed good (dried, pickled, roasted ...) or a spice form (ground, granulated) has no weight.
 */
export function pieceWeight(key: string): number | undefined {
  if (words(key).some((w) => isProcessed(w) || isSpiceForm(w))) return undefined;
  const have = new Set(words(key));
  let best: { words: string[]; grams: number } | undefined;
  for (const e of TABLE)
    if (e.words.length > 0 && e.words.every((w) => have.has(w)) && (!best || e.words.length > best.words.length))
      best = e;
  return best?.grams;
}

/**
 * The unit of a need: a stalk ("3 Stangen Lauch") is a count of pieces, so no unit, only when the item has a piece weight (leek).
 * Any other item keeps "Stange" as its unit ("2 Stangen Staudensellerie", "12 Stangen grüner Spargel", Zitronengras): a stalk of
 * it is part of a larger unit sold in the shop, so a price per piece is no price per stalk.
 */
export function pieceUnit(key: string, unit: string | undefined): string | undefined {
  return unit !== undefined && isStalk(unit) && pieceWeight(key) !== undefined ? undefined : unit;
}

/**
 * What a need in pieces weighs, in grams: undefined when the need is not in pieces (weight, volume, spoons), has no amount, comes from a
 * container ("2 Dosen": the can is no piece of the fresh item) or the item is not in the table. A clove of garlic counts as a clove.
 */
export function estimatedGrams(item: {
  key: string;
  amount?: number;
  unit?: string;
  packOnly?: boolean;
}): number | undefined {
  if (item.amount === undefined || !(item.amount > 0) || item.packOnly) return undefined;
  const unit = countUnit(item.unit);
  if (unit !== undefined) {
    // A stalk of leek is one piece of it (the plan has already dropped the unit then); a cinnamon stick has no weight in the table.
    if (isStalk(unit)) {
      const each = pieceWeight(item.key);
      return each === undefined ? undefined : item.amount * each;
    }
    return CLOVES.has(unit.toLowerCase()) && item.key === GARLIC ? item.amount * 5 : undefined;
  }
  const each = pieceWeight(item.key);
  return each === undefined ? undefined : item.amount * each;
}
