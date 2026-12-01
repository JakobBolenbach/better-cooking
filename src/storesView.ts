// What the page "Stores & prices" shows (issue #238, ADR 0012): the price book grouped by item, the prices valid today first and the
// cheapest per unit first, money and dates as the interface language writes them, and the blank fields of a new row. Pure, no Obsidian.
// Tested in tests/storesView.test.ts.

import { ingredientKey } from "./ingredientKey";
import { parseAmount } from "./shopAmount";
import { priceUsable, type PriceRow } from "./shopPrices";
import type { PriceFields } from "./storesCells";
import type { PriceEntry } from "./storesNote";
import { baseUnit } from "./units";

export interface ItemGroup {
  key: string;
  /** The item as the first row spells it. */
  name: string;
  entries: PriceEntry[];
}

/** The id of a row on the page: its line and which of the identical lines it is. */
export const entryId = (e: Pick<PriceEntry, "raw" | "nth">): string => `${e.nth}:${e.raw}`;

/**
 * EUR per gram, millilitre or piece (a pack of 500 g, "per kg" and "per 100 g" compare), so a big pack and a small one can be ranked;
 * a price without an amount, or with one that cannot be read, counts as its own price.
 */
export function unitPrice(row: PriceRow): number {
  const pack = row.amount ? parseAmount(row.amount) : null;
  if (!pack) return row.price;
  const [, factor] = baseUnit(pack.unit);
  return row.price / (pack.size * factor);
}

/** What a row is priced per: weight, volume, pieces (rows with a unit of their own come after), or nothing (no amount): those do not compare. */
function priceKind(row: PriceRow): number {
  const pack = row.amount ? parseAmount(row.amount) : null;
  if (!pack) return 9;
  const kinds = ["g", "ml"];
  const i = kinds.indexOf(baseUnit(pack.unit)[0]);
  return i < 0 ? 2 : i;
}

/** Has the planner a use for the row on this day: an offer only from..until; a row it cannot read never. */
export const validToday = (e: PriceEntry, today: string): boolean => !!e.row && priceUsable(e.row, today);

/**
 * Rows grouped by item (the planner's key), the groups A to Z. In a group the rows valid today come first, by price per unit, then
 * the others (an offer that ended or has not begun, a row the planner cannot read) in note order.
 */
export function groupPrices(prices: PriceEntry[], today: string, locale?: string): ItemGroup[] {
  const groups = new Map<string, ItemGroup>();
  for (const e of prices) {
    const key = e.row?.item ?? (ingredientKey(e.fields.item) || e.fields.item.trim().toLowerCase());
    const g = groups.get(key) ?? { key, name: e.fields.item.trim() || "?", entries: [] };
    g.entries.push(e);
    groups.set(key, g);
  }
  // Valid rows first; among them rows priced the same way (per kg, per l, per piece) together, the cheapest per unit first, rows without
  // an amount last; then the others in note order.
  const rank = (e: PriceEntry): [number, number, number] =>
    validToday(e, today) ? [0, priceKind(e.row!), unitPrice(e.row!)] : [1, 0, 0];
  const order = (a: PriceEntry, b: PriceEntry) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  };
  return [...groups.values()]
    .map((g) => ({ ...g, entries: [...g.entries].sort(order) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
}

/** EUR as the locale writes it: "1,19 €" in German, "€1.19" in English. */
export const formatEuro = (n: number, locale: string): string =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "EUR" }).format(n);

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
