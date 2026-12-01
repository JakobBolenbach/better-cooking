// Glue between the notes and the shopping planner (#238, ADR 0012): the open items of the shopping list as planner items, the settings of
// the plan, and one call that plans from the two notes' texts. Pure, no Obsidian. Tested in tests/shopPlanItems.test.ts.

import { ingredientKey } from "./ingredientKey";
import type { Settings } from "./settings";
import { planShopping, type PlanRequest, type ShopItem, type ShopResult, type ShopStore } from "./shopPlan";
import { resolveSettings, type PriceRow, type ShopSettings } from "./shopPrices";
import { readShoppingRows } from "./shoppingEdit";
import { readItemLine } from "./shopping";
import { parseStoresNote, plannerData } from "./storesNote";

/** The open items of the list with their amounts; the key is the one the price book uses (ingredientKey). */
export function shopItemsFromList(text: string): ShopItem[] {
  const items: ShopItem[] = [];
  for (const row of readShoppingRows(text)) {
    if (row.checked) continue;
    const item = readItemLine(row.raw);
    const name = (item?.name ?? row.name).trim();
    if (!name) continue;
    const out: ShopItem = { key: ingredientKey(name) || name.toLowerCase(), name };
    if (item?.amount !== undefined) {
      out.amount = item.amount;
      if (item.unit) out.unit = item.unit;
    }
    items.push(out);
  }
  return items;
}

/** The plan's settings as the plugin stores them. */
export const shopSettingsOf = (s: Settings): ShopSettings =>
  resolveSettings({
    maxStores: s.shopMaxStores,
    perStoreCost: s.shopStoreCost,
    perKm: s.shopKmCost,
    brand: s.shopBrand,
    includeAppOnly: s.shopAppPrices,
    oldAfterDays: s.shopOldDays,
  });

export interface PlanInput {
  items: ShopItem[];
  stores: ShopStore[];
  prices: PriceRow[];
}

/** What the planner takes from the two notes ("" for a missing note). */
export function planInput(listText: string, storesText: string): PlanInput {
  return { items: shopItemsFromList(listText), ...plannerData(parseStoresNote(storesText)) };
}

/** The plan for a request; `chosen` are the store ids of the mode "chosen". */
export function runPlan(input: PlanInput, req: PlanRequest): ShopResult {
  return planShopping(input.items, input.stores, input.prices, req);
}
