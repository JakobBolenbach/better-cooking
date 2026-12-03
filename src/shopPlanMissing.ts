// Why an item of the shopping list is "not in this plan" (#342, ADR 0012): the item names, the cheapest store elsewhere, or the reason no
// price fits. Split out of src/shopPlanView.ts. Pure, no Obsidian. Tested in tests/shopPlanView.test.ts.

import { amountKind } from "./shopBundle";
import { parseAmount } from "./shopAmount";
import { amountText } from "./shopping";
import { language } from "./i18n";
import type { PlanInput } from "./shopPlanItems";
import type { ShopItem, ShopPlan } from "./shopPlan";
import { priceUsable, rowFits, type PriceRow, type ShopSettings } from "./shopPrices";

/** Why an item has no price in any store: no price row, only offers that are not valid, or prices that do not fit the amount. */
export type MissingWhy =
  | { kind: "none" }
  | { kind: "expired" }
  | { kind: "appOnly" }
  | { kind: "unit"; have: string[]; need: string; needText: string };
export interface MissingView {
  name: string;
  /** Cheapest store and price elsewhere, when one sells it. */
  elsewhere?: { store: string; price: number };
  /** Only without `elsewhere`. */
  why?: MissingWhy;
}
/** What the prices of an item are priced by, as kinds ("weight", "count", ...), for the rows that are valid today. */
function haveKinds(rows: PriceRow[], packOnly: boolean): string[] {
  const kinds = rows.map((r) => {
    const pack = r.amount?.trim() ? parseAmount(r.amount) : null;
    if (pack?.loose && packOnly) return "loose";
    return pack ? amountKind(pack.size, pack.unit) : "unreadable";
  });
  return [...new Set(kinds)];
}

function whyMissing(it: ShopItem, input: PlanInput, today: string, s: ShopSettings): MissingWhy {
  const rows = input.prices.filter((r) => rowFits(it, r) && !r.fallback);
  if (rows.length === 0) return { kind: "none" };
  const dated = rows.filter((r) => priceUsable(r, today));
  if (dated.length === 0) return { kind: "expired" };
  const valid = dated.filter((r) => s.includeAppOnly || !r.appOnly);
  if (valid.length === 0) return { kind: "appOnly" };
  return {
    kind: "unit",
    have: haveKinds(valid, !!it.packOnly),
    need: amountKind(it.amount, it.unit),
    needText: it.amount === undefined ? "" : amountText(it.amount, it.unit, language()),
  };
}

/** The missing items with the list's name; the planner says which item each one is. */
export function missingViews(
  plan: ShopPlan,
  input: PlanInput,
  today: string,
  s: ShopSettings,
  priced: ReadonlyMap<number, unknown>,
): MissingView[] {
  return plan.missing
    .filter((m) => !priced.has(m.index))
    .map((m) => {
      const it = input.items[m.index] ?? { key: m.key, name: m.key };
      const elsewhere = m.store !== undefined && m.price !== undefined ? { store: m.store, price: m.price } : undefined;
      return { name: it.name, ...(elsewhere ? { elsewhere } : { why: whyMissing(it, input, today, s) }) };
    });
}
