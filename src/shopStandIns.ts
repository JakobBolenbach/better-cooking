// What the plan counts for each item it does not buy (#732, ADR 0012 D9 addendum): the amount inside the shown total, and where it comes from, so that
// the sum beside a store can hold it and the row can say it. The amounts are the planner's own (`MissingItem.counted`, the stand-ins of the ranking);
// nothing is priced again. Pure, no Obsidian. Tested in tests/shopExpectedCost.test.ts.
import type { MissingItem } from "./shopPlanTypes";

export interface StandIn {
  price: number;
  /** A reference price (D9), a substitute product, a store's price outside the plan, or the usual price of the stores. */
  source: "reference" | "substitute" | "elsewhere" | "usual";
  /** The reference chain or the store the price is from; unset for the usual price. */
  from?: string;
}

function sourceOf(m: MissingItem, chain: string | undefined): Omit<StandIn, "price"> {
  if (chain !== undefined) return { source: "reference", from: chain };
  if (m.counted?.middle) return { source: "usual", from: undefined };
  if (m.store !== undefined) return { source: "elsewhere", from: m.store };
  return m.substitute ? { source: "substitute", from: m.substitute.store } : { source: "usual", from: undefined };
}

/** By the item's place in the planner's list; an item without any price has no entry. `references`: the chain of each reference price. */
export function standInPrices(
  missing: readonly MissingItem[],
  references: ReadonlyMap<number, { chain: string }>,
): Record<number, StandIn> {
  return Object.fromEntries(
    missing.flatMap((m) =>
      m.counted ? [[m.index, { price: m.counted.price, ...sourceOf(m, references.get(m.index)?.chain) }]] : [],
    ),
  );
}
