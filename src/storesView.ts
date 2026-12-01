// What the page "Stores & prices" shows (issue #238, ADR 0012): the price book grouped by item, cheapest usable price first, and the
// blank fields of a new row. Pure, no Obsidian. Tested in tests/storesView.test.ts.

import { ingredientKey } from "./ingredientKey";
import type { PriceFields } from "./storesCells";
import type { PriceEntry } from "./storesNote";

export interface ItemGroup {
  key: string;
  /** The item as the first row spells it. */
  name: string;
  entries: PriceEntry[];
}

/** The id of a row on the page: its line and which of the identical lines it is. */
export const entryId = (e: Pick<PriceEntry, "raw" | "nth">): string => `${e.nth}:${e.raw}`;

/** Rows grouped by item (the planner's key), the groups A to Z; in a group the usable prices by price, then the rows the planner cannot use, in note order. */
export function groupPrices(prices: PriceEntry[], locale?: string): ItemGroup[] {
  const groups = new Map<string, ItemGroup>();
  for (const e of prices) {
    const key = e.row?.item ?? (ingredientKey(e.fields.item) || e.fields.item.trim().toLowerCase());
    const g = groups.get(key) ?? { key, name: e.fields.item.trim() || "?", entries: [] };
    g.entries.push(e);
    groups.set(key, g);
  }
  const rank = (e: PriceEntry) => e.row?.price ?? Infinity;
  return [...groups.values()]
    .map((g) => ({ ...g, entries: [...g.entries].sort((a, b) => rank(a) - rank(b)) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/** Empty fields for a new row; the day it was seen is today. */
export const blankPrice = (store = "", today = ""): PriceFields => ({
  store,
  item: "",
  brand: "",
  price: "",
  amount: "",
  from: "",
  until: "",
  seen: today,
  source: "manual",
  appOnly: false,
});
