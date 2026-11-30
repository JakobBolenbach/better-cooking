// From a pack price to the price for the amount a shopping list needs (issue #238, ADR 0012: not wired yet).
// Stores sell packs ("1 kg Mehl for 1.29 EUR", "500 g Butter for 2.19 EUR"); the planner in src/shopPlan.ts wants the price for the
// needed amount, which is whole packs. Unit conversion is shared with the shopping list (baseUnit in src/units.ts).
// Tested in tests/shopAmount.test.ts.

import { baseUnit } from "./units";

export interface PackPrice {
  /** EUR for one pack. */
  price: number;
  /** Content of one pack in `unit` (500 for a 500 g pack; 1 for "1 piece"). */
  size: number;
  /** Unit of the content; none = pieces. */
  unit?: string;
}
export interface Need {
  amount: number;
  unit?: string;
}

/** Number of whole packs that cover the needed amount (at least 1); null when the units do not fit (g against ml, spoons against g) or a number is invalid. */
export function packsNeeded(pack: Pick<PackPrice, "size" | "unit">, need: Need): number | null {
  const [packBase, packFactor] = baseUnit(pack.unit);
  const [needBase, needFactor] = baseUnit(need.unit);
  const content = pack.size * packFactor;
  const wanted = need.amount * needFactor;
  if (packBase !== needBase || !(content > 0) || !(wanted > 0) || !Number.isFinite(content + wanted)) return null;
  return Math.max(1, Math.ceil(wanted / content - 1e-9));
}

/** Price for the needed amount: packs times the pack price, rounded to cents; null when the units do not fit or the price is invalid. */
export function priceForAmount(pack: PackPrice, need: Need): number | null {
  const packs = packsNeeded(pack, need);
  if (packs === null || !Number.isFinite(pack.price) || pack.price < 0) return null;
  return Math.round(packs * pack.price * 100) / 100;
}
