// How many of the stores the user uses have prices for the list right now, and why the others do not (#719): the line under the maximum of stores on the
// page "Shopping plan". The stores are the planner's (one per chain, and each hand store), the priced ones are what the plan's search says. A reason is only
// named where the notes tell it, else the general one. Pure, no Obsidian. Tested in tests/shopStoreCover.test.ts.

import { chainOf } from "./chains";
import { readCatalog } from "./fetchedRows";
import { ownValue } from "./ownKeys";
import type { PlanInput } from "./shopPlanItems";
import type { ShopStore } from "./shopPlanTypes";
import { priceUsable, type PriceRow } from "./shopPrices";

/** Why a store has no price for the list; in the order the page groups them by is the order of their first store. */
export type CoverWhy = "offersOnly" | "damaged" | "drinks" | "noMatch" | "ended" | "notFetched" | "noPrices";

export interface StoreCover {
  total: number;
  priced: number;
  without: { why: CoverWhy; names: string[] }[];
}

export interface CoverInput {
  stores: readonly ShopStore[];
  /** The planner's price rows: the price book's and the fetched ones that match the list. */
  prices: readonly PriceRow[];
  /** The text of the prices note per chain id. */
  catalogs: Readonly<Record<string, string | undefined>>;
  fetched: PlanInput["fetched"];
  /** Store ids the plan's search has a price for, and those with only offers that cannot be compared. */
  priced: readonly string[];
  offerOnly: readonly string[];
  today: string;
}

/** What the notes hold for a store, whatever is on the list: a price for today, only offers that are over, and whether there is a fetched note. */
function heldFor(st: ShopStore, c: CoverInput): { current: boolean; ended: boolean; note: boolean } {
  const rows = c.prices.filter((r) => r.store === st.id);
  const { catalog } = readCatalog(st.chain ? ownValue(c.catalogs, st.chain) : undefined);
  const offers = catalog?.offers ?? [];
  return {
    current:
      rows.some((r) => priceUsable(r, c.today)) ||
      offers.some((o) => o.from <= c.today && c.today <= o.until) ||
      !!catalog?.regular.length,
    ended: rows.some((r) => !!r.until && r.until < c.today) || offers.some((o) => o.until < c.today),
    note: !!catalog,
  };
}

function whyNot(st: ShopStore, c: CoverInput): CoverWhy {
  if (c.offerOnly.includes(st.id)) return "offersOnly";
  const held = heldFor(st, c);
  if (!held.current && ownValue(c.fetched, st.id)?.state === "damaged") return "damaged";
  const chain = st.chain ? chainOf(st.chain) : undefined;
  // Every built chain but a drinks market is a full-range grocer (`ChainSource.fullRange`).
  if (held.current) return chain && !st.fullRange ? "drinks" : "noMatch";
  if (held.ended) return "ended";
  if (held.note) return "noMatch";
  return chain ? "notFetched" : "noPrices";
}

export function storeCover(c: CoverInput): StoreCover {
  const without = new Map<CoverWhy, string[]>();
  for (const st of c.stores) {
    if (c.priced.includes(st.id)) continue;
    const why = whyNot(st, c);
    without.set(why, [...(without.get(why) ?? []), st.name]);
  }
  const missing = [...without.values()].reduce((n, names) => n + names.length, 0);
  return {
    total: c.stores.length,
    priced: c.stores.length - missing,
    without: [...without].map(([why, names]) => ({ why, names })),
  };
}
