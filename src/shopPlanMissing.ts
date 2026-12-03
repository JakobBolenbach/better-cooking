// The missing items and the detour hints of the plan view (#238, ADR 0012): why an item has no price, the usable prices per store, the
// other store that sells a detour. Split from src/shopPlanView.ts. Pure, no Obsidian. Tested in tests/shopPlanView.test.ts.

import { language } from "./i18n";
import { amountKind, type PlanInput } from "./shopPlanItems";
import { parseAmount } from "./shopAmount";
import type { ShopHint, ShopItem, ShopPlan } from "./shopPlan";
import {
  isSubstitutePrice,
  priceUsable,
  realScope,
  rowFits,
  usablePrices,
  type PriceRow,
  type ShopSettings,
} from "./shopPrices";
import { amountText } from "./shopping";
import type { HintView, MissingView, MissingWhy, ViewRequest } from "./shopPlanView";

/** The amount as text; an estimate below one gram is "1 g", not "500 mg" (a pinch is no exact weight). */
export function amountOf(it: { amount?: number; unit?: string }, estimate = false): string {
  if (it.amount === undefined) return "";
  return estimate && it.unit === "g" && it.amount < 1
    ? amountText(1, "g", language())
    : amountText(it.amount, it.unit, language());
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
    needText: amountOf(it),
  };
}

/** The missing items with the list's name; the planner says which item each one is. */
export function missingViews(
  plan: ShopPlan,
  input: PlanInput,
  req: ViewRequest,
  s: ShopSettings,
  priced: ReadonlyMap<number, unknown>,
): MissingView[] {
  return plan.missing
    .filter((m) => !priced.has(m.index))
    .map((m) => {
      const it = input.items[m.index] ?? { key: m.key, name: m.key };
      const elsewhere = m.store !== undefined && m.price !== undefined ? { store: m.store, price: m.price } : undefined;
      return { name: it.name, ...(elsewhere ? { elsewhere } : { why: whyMissing(it, input, req.today, s) }) };
    });
}

/** The usable prices of an item per store, computed once per item for the whole view (the cover search is not free). */
export type Prices = (it: ShopItem) => ReturnType<typeof usablePrices>;
export function priceLookup(input: PlanInput, s: ShopSettings, req: ViewRequest): Prices {
  const scope = realScope(input.stores, req);
  const cache = new Map<ShopItem, ReturnType<typeof usablePrices>>();
  return (it) => {
    const known = cache.get(it) ?? usablePrices(it, input.prices, s, req.today, scope);
    cache.set(it, known);
    return known;
  };
}

/** Another store that sells every item of a detour, the cheapest of them. */
function alsoAt(h: ShopHint, input: PlanInput, prices: Prices): string | undefined {
  const items = h.items.flatMap((k) => input.items.filter((i) => i.key === k));
  let best: { name: string; sum: number } | undefined;
  for (const st of input.stores) {
    if (st.name === h.store) continue;
    const sums = items.map((it) => {
      const p = prices(it).get(st.id);
      return p && !isSubstitutePrice(p) ? p.price : undefined;
    });
    if (sums.some((p) => p === undefined)) continue;
    const sum = sums.reduce<number>((t, p) => t + (p ?? 0), 0);
    if (!best || sum < best.sum) best = { name: st.name, sum };
  }
  return best?.name;
}

export function hintView(h: ShopHint, input: PlanInput, prices: Prices): HintView {
  const names = h.items.map((k) => input.items.find((i) => i.key === k)?.name ?? k);
  const also = h.saves === undefined ? alsoAt(h, input, prices) : undefined;
  return {
    store: h.store,
    items: names,
    ...(h.saves !== undefined ? { saves: h.saves } : {}),
    costs: h.costs,
    ...(also ? { alsoAt: also } : {}),
  };
}
