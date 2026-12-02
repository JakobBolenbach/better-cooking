// When the page "Shopping plan" has nothing to plan, and what a plan of reference prices alone still lacks (#238, #337, ADR 0012 D8, D9). Pure, no Obsidian.
// Tested in tests/shopPlanView.test.ts.

import type { PlanInput } from "./shopPlanItems";
import type { PlanView } from "./shopPlanView";

/** Why there is no plan to show: no store, no price, nothing to buy, or no usable price for anything on the list. */
export type PlanEmpty = "noStores" | "noPrices" | "noItems" | "noMatch";

/** The empty state, or null when there is something to plan. */
export function planEmpty(input: PlanInput): PlanEmpty | null {
  if (input.items.length > 0 && onlyReference(input)) return null;
  if (input.stores.length === 0) return "noStores";
  if (input.prices.length === 0) return "noPrices";
  return input.items.length === 0 ? "noItems" : null;
}

/** No candidate store or no price of a plan, but fetched regular prices that can serve as reference prices: the page shows those (D9), with the missing minimum input as a hint. */
export const onlyReference = (input: PlanInput): boolean =>
  (input.stores.length === 0 || input.prices.length === 0) && !!input.reference?.some((r) => r.rows.length > 0);

/** What a plan page that shows reference prices alone still lacks: stores (and a place) or prices; null when the plan has both. */
export const lacking = (input: PlanInput): "noStores" | "noPrices" | null =>
  input.stores.length === 0 ? "noStores" : input.prices.length === 0 ? "noPrices" : null;

/** No store sells anything on the list for today (and none of its prices fits): there is nothing to compare. */
export const nothingPriced = (v: PlanView): boolean =>
  v.stores.every((s) => s.nothingToBuy) && v.missing.every((m) => !m.elsewhere) && !v.reference;
