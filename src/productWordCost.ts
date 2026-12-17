// The word rule of the product matcher (src/productMatch.ts): which words of a title meet the words of an item, and at what cost. Equal
// words cost nothing, a compound that ends with the item word a little, a kind word of the item must be met exactly. Also the amount fit
// bonus. Pure, tested through tests/productMatch.test.ts.

import { ingredientKey } from "./ingredientKey";
import { normalize, tail } from "./ingredientWords";
import { prefixAllowed } from "./compoundSorts";
import { baseUnit } from "./units";
import { KIND_WORDS } from "./productMatchWords";
import { countUnit, parseAmount } from "./shopAmount";
import { wholeSpice } from "./spiceForm";
import type { PreparedItem, PreparedProduct } from "./productMatch";

const COMPOUND_COST = 8;
const FIT_BONUS = 10;
const PIECE_BONUS = 3;

export const KINDS = new Set(KIND_WORDS.map((w) => tail(ingredientKey(w) || normalize(w))));
/** A kind word as a product writes it ("rote", "Roter", "Weißes": the key form or with the ending of a declined adjective). */
export const isKind = (key: string): boolean =>
  KINDS.has(key) || (/(er|es|em)$/.test(key) && KINDS.has(key.slice(0, -2)));

/** The word of the item meets the word of the product: equal, or the product word ends with it behind a stem of 4 letters or more. */
const equal = (item: string, word: string): boolean => word === item;

/** "Ungesalzen" is no "Salz" (a spread, not the spice); "Gemüsebrühe", "Geflügelwürstchen" and "Genießerschinken" keep their "ge". */
const UNGE = "unge";
function compound(item: string, word: string): boolean {
  if (word.length - item.length < 4 || !word.endsWith(item) || word.startsWith(UNGE)) return false;
  return prefixAllowed(item, word.slice(0, word.length - item.length));
}

/**
 * A free word right before a word that equals the item ("Dinkel Mehl", "Kräuter Butter") is a prefix like in a compound. A kind word
 * ("Braune Eier", "Roter") and a word of the item itself are no prefix. Only the head words are asked, not the kind words of the item.
 */
function freeBefore(item: PreparedItem, p: PreparedProduct, w: string, at: number): boolean {
  const before = p.words[at - 1];
  if (!before || item.words.includes(before.key) || isKind(before.key)) return true;
  return prefixAllowed(w, before.raw);
}

/** The cost of meeting each item word, or null when one is not met: 0 for an equal word, a bit for a compound; `used` are the product words taken. */
export function wordCost(item: PreparedItem, p: PreparedProduct, used: Set<number>): number | null {
  let cost = 0;
  for (const w of item.words) {
    let exact = p.words.findIndex((x) => equal(w, x.key));
    if (exact < 0 && item.whole?.[w]) exact = p.words.findIndex((x) => equal(item.whole?.[w] ?? "", x.key));
    const asJoined = p.joined.find((j) => equal(w, j.key));
    if (exact >= 0 || asJoined) {
      if (exact >= 0) {
        if (!item.kinds.has(w) && !freeBefore(item, p, w, exact)) return null;
        used.add(exact);
      } else if (asJoined) [asJoined.at, asJoined.at + 1].forEach((n) => used.add(n));
      continue;
    }
    const part = item.kinds.has(w) ? -1 : p.words.findIndex((x) => compound(w, x.key) || wholeSpice(w, x.key));
    if (part < 0) return null;
    used.add(part);
    cost += COMPOUND_COST;
  }
  return cost;
}

/** The bonus for an amount that fits the need: weight against weight, volume against volume; pieces against weight a little. */
export function fitBonus(item: PreparedItem, p: PreparedProduct): number {
  const pack = p.amount && item.unit ? parseAmount(p.amount) : null;
  if (!pack) return 0;
  const need = baseUnit(countUnit(item.unit))[0];
  const have = baseUnit(countUnit(pack.unit))[0];
  if (need && need === have) return FIT_BONUS;
  return !need && have === "g" ? PIECE_BONUS : 0;
}
