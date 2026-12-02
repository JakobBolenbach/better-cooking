// The price of one price-book row for what a shopping item needs (issue #238, ADR 0012): whole packs of a pack row, the proportional
// price of loose goods, and the estimates through typical piece weights. Split from src/shopPrices.ts. Pure, no Obsidian.
// Tested in tests/shopPrices.test.ts and tests/pieceWeights.test.ts.

import { cents } from "./money";
import { estimatedGrams } from "./pieceWeights";
import { packsNeeded, parseAmount, priceForAmount, type Need, type PackPrice } from "./shopAmount";
import type { PriceRow, PriceWish } from "./shopPrices";

/** Whole packs the item's need takes from a row with a pack amount; undefined otherwise. `need`: the amount the price was made for. */
export function packsForNeed(row: PriceRow, item: PriceWish, need?: Need): number | undefined {
  const text = row.amount?.trim();
  const pack = text ? parseAmount(text) : null;
  if (!pack || pack.loose || item.amount === undefined) return undefined;
  return packsNeeded(pack, need ?? { amount: item.amount, unit: item.unit }) ?? undefined;
}

/** A price for what the item needs, the grams it was estimated at and the amount it was made for (only with `estimate`, see priceNeed). */
export interface PricedNeed {
  price: number;
  estimated?: number;
  need?: Need;
  /** The pieces priced when a merged need of weight and pieces was priced per piece. */
  pieces?: number;
}

/**
 * A need of weight and listed pieces ("300 g Zwiebeln" + "2 Zwiebeln") against a price per piece: the weight becomes pieces through the
 * piece weight the merge used (rounded up), so a price per piece still counts.
 */
function inPieces(item: PriceWish, priced: PackPrice): PricedNeed | null {
  const { amount, estimatedPart: part, estimatedPieces: pieces } = item;
  if (item.unit !== "g" || amount === undefined || !part || !pieces) return null;
  const count = pieces + Math.ceil((amount - part) / (part / pieces) - 1e-9);
  const price = priceForAmount(priced, { amount: count });
  return price === null ? null : { price, estimated: amount, need: { amount: count }, pieces: count };
}

/**
 * EUR for what the item needs from a row, rounded to cents; null: no usable price (unreadable amount, spoon, pinch, unit mismatch).
 * With `estimate`, a need in pieces against a price by weight ("2 Zwiebeln" against "per kg" or a "2-kg-Netz") is priced through the
 * typical piece weight (src/pieceWeights.ts); without a weight for the item, or for a need from a container, there is no price.
 */
export function priceNeed(row: PriceRow, item: PriceWish, estimate = false): PricedNeed | null {
  if (!Number.isFinite(row.price) || row.price < 0) return null;
  const text = row.amount?.trim();
  if (!text) return { price: cents(row.price) };
  const pack = parseAmount(text);
  if (!pack || (pack.loose && item.packOnly)) return null;
  if (item.amount === undefined) return pack.loose ? null : { price: cents(row.price) };
  const priced: PackPrice = { ...pack, price: row.price };
  const direct = priceForAmount(priced, { amount: item.amount, unit: item.unit });
  if (direct !== null) {
    const total = item.estimatedPart && item.unit === "g" ? item.amount : undefined;
    return { price: direct, ...(total !== undefined ? { estimated: total } : {}) };
  }
  if (!estimate) return null;
  const grams = estimatedGrams(item);
  const price = grams === undefined ? null : priceForAmount(priced, { amount: grams, unit: "g" });
  return price === null || grams === undefined
    ? inPieces(item, priced)
    : { price, estimated: grams, need: { amount: grams, unit: "g" } };
}

/** EUR for what the item needs from a row, rounded to cents (no piece weights); null: no usable price. */
export const priceForNeed = (row: PriceRow, item: PriceWish): number | null => priceNeed(row, item)?.price ?? null;
