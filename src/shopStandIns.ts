// What the plan counts for each item it does not buy (#732, ADR 0012 D9 addendum): the amount inside the shown total, and where it comes from. This is the
// one rule whether such an amount is an estimate or the price of another store: the breakdown, the variant chips, the lines under a store, the count of real
// prices and the sheet all go by it. The amounts are the planner's own (`MissingItem.counted`, the stand-ins of the ranking); nothing is priced again.
// Pure, no Obsidian. Tested in tests/shopExpectedCost.test.ts and tests/shopAmountKinds.test.ts.
import { EPS } from "./money";
import type { MissingItem } from "./shopPlanTypes";

export interface StandIn {
  price: number;
  /** A reference price (D9), a substitute product or the usual price of the stores (estimates), or the price of a store outside the plan. */
  source: "reference" | "substitute" | "elsewhere" | "usual";
  /** The reference chain or the store the price is from; unset for the usual price. */
  from?: string;
  /** The price of the other store rests on a conversion (a piece weight, a density, spoons): an estimate (ADR 0016, P2), though the row names the store. */
  converted?: true;
}

/** Is the amount the real price of another store? The one question of every place; everything else counted is an estimate. */
export const isOtherStorePrice = (s: Pick<StandIn, "source" | "converted">): boolean =>
  s.source === "elsewhere" && !s.converted;

/**
 * Is the amount named as the usual price? The one rule of the line under "Not in this plan", the row and the sheet: in a plan with a full-range store and where
 * no other store has a price always, else only where it differs from the cheapest price elsewhere (which is then named with its store).
 */
export const namesUsual = (usual: number, elsewhere: number | undefined, fullRange: boolean | undefined): boolean =>
  !!fullRange || elsewhere === undefined || Math.abs(usual - elsewhere) > EPS;

/**
 * Where the counted amount of a missing item comes from; which of these is an estimate says `isOtherStorePrice`.
 * A counted amount that is neither a store's price nor a substitute is the reference price: the planner's `estimate` and `referencePrices` ask the same
 * function (`referenceFor`) with the same input. `chain` names it for the row and does not change the kind.
 */
export function standInSource(m: MissingItem, fullRange: boolean | undefined, chain?: string): Omit<StandIn, "price"> {
  const elsewhere = m.store === undefined ? undefined : m.price;
  if (m.counted?.middle && namesUsual(m.counted.price, elsewhere, fullRange))
    return { source: "usual", from: undefined };
  if (m.store !== undefined)
    return { source: "elsewhere", from: m.store, ...(m.counted?.kind === "converted" ? { converted: true } : {}) };
  if (m.substitute) return { source: "substitute", from: m.substitute.store };
  return { source: "reference", from: chain };
}

/** The stores behind the prices of other stores in a sum, and how many items they are for. */
export interface ElsewhereAt {
  items: number;
  stores: string[];
}

export const elsewhereAt = (list: readonly { from?: string }[]): ElsewhereAt => ({
  items: list.length,
  stores: [...new Set(list.flatMap((a) => a.from ?? []))],
});

/** By the item's place in the planner's list; an item without any price has no entry. `references`: the chain of each reference price. */
export function standInPrices(
  missing: readonly MissingItem[],
  references: ReadonlyMap<number, { chain: string }>,
  fullRange?: boolean,
): Record<number, StandIn> {
  return Object.fromEntries(
    missing.flatMap((m) =>
      m.counted
        ? [[m.index, { price: m.counted.price, ...standInSource(m, fullRange, references.get(m.index)?.chain) }]]
        : [],
    ),
  );
}
