// One shopping plan for a set of stores (issue #238, ADR 0012), the part of src/shopPlan.ts that prices a given set.
// Each item goes to its cheapest store of the set; items no store of the set sells are missing. A missing item counts in the total
// at its cheapest known price elsewhere (else DEFAULT_MISSING_COST) plus the cost of the store it would need: the per-store cost
// and, when travel counts, that store's round trip. So skipping an item is never cheaper than buying it where it is cheapest.
// Tested in tests/shopPlan.test.ts.

import { EPS, cents, isOffer } from "./shopPrices";
import type { NeedPrice, ShopSettings } from "./shopPrices";
import { smooth } from "./quantities";
import type { PlanLine, PlanStore, ShopItem, ShopPlan, ShopStore } from "./shopPlanTypes";

/** Counted for a missing item that nobody sells (before the cost of a store). */
export const DEFAULT_MISSING_COST = 2;

export interface Context {
  items: ShopItem[];
  /** The candidate stores. */
  stores: ShopStore[];
  /** Per item, per candidate store: the cheapest usable price for the need. */
  offers: (NeedPrice | undefined)[][];
  /** Per item: what it counts at when missing. */
  missingUnit: number[];
  travelCounted: boolean;
  s: ShopSettings;
}

/** Round trip of a store in EUR; 0 when travel does not count. */
export const tripCost = (ctx: Pick<Context, "travelCounted" | "s">, st: ShopStore): number =>
  ctx.travelCounted ? cents(2 * (st.km as number) * ctx.s.perKm) : 0;

/** What an item counts at when missing: its cheapest price in `all` (store, price) plus per-store cost and that store's trip. */
export function missingUnits(
  ctxLike: Pick<Context, "travelCounted" | "s">,
  all: ShopStore[],
  perItem: Map<string, NeedPrice>[],
): number[] {
  return perItem.map((m) => {
    let cheapest: [string, number] | null = null;
    for (const [id, p] of m) if (!cheapest || p.price < cheapest[1] - EPS) cheapest = [id, p.price];
    const store = cheapest && all.find((st) => st.id === cheapest[0]);
    const trip = store && ctxLike.travelCounted && Number.isFinite(store.km) ? tripCost(ctxLike, store) : 0;
    return cents((cheapest ? cheapest[1] : DEFAULT_MISSING_COST) + ctxLike.s.perStoreCost + trip);
  });
}

const lineOf = (it: ShopItem, p: NeedPrice): PlanLine => ({
  key: it.key,
  name: it.name,
  price: p.price,
  brand: p.row.brand,
  label: p.row.label,
  appOnly: p.row.appOnly,
  source: p.row.source,
  seen: p.row.seen,
  offer: isOffer(p.row),
  until: p.row.until,
  old: p.old,
});

/** One plan for a store subset (indices into the candidates); null when a store gets no item and empty stores are not allowed. */
export function buildPlan(ctx: Context, subset: number[], allowEmpty: boolean): ShopPlan | null {
  const { items, stores, offers, s } = ctx;
  const lines = subset.map((): PlanLine[] => []);
  const missingIdx: number[] = [];
  items.forEach((it, ii) => {
    let pick = -1;
    subset.forEach((si, pos) => {
      const p = offers[ii][si];
      if (p && (pick < 0 || p.price < (offers[ii][subset[pick]] as NeedPrice).price - EPS)) pick = pos;
    });
    if (pick < 0) missingIdx.push(ii);
    else lines[pick].push(lineOf(it, offers[ii][subset[pick]] as NeedPrice));
  });
  if (!allowEmpty && lines.some((l) => l.length === 0)) return null;
  const planStores: PlanStore[] = subset.map((si, pos) => ({
    id: stores[si].id,
    name: stores[si].name,
    items: lines[pos],
    sum: cents(smooth(lines[pos].reduce((t, l) => t + l.price, 0))),
    nothingToBuy: lines[pos].length === 0,
  }));
  const visited = subset.filter((_, pos) => lines[pos].length > 0);
  const priceSum = cents(smooth(planStores.reduce((t, p) => t + p.sum, 0)));
  const travelCost = cents(smooth(visited.reduce((t, si) => t + tripCost(ctx, stores[si]), 0)));
  const storeCost = cents(Math.max(0, visited.length - 1) * s.perStoreCost);
  const missingCost = cents(smooth(missingIdx.reduce((t, ii) => t + ctx.missingUnit[ii], 0)));
  return {
    stores: planStores,
    priceSum,
    travelCost,
    storeCost,
    missingCost,
    total: cents(smooth(priceSum + travelCost + storeCost + missingCost)),
    missing: missingIdx.map((ii) => items[ii].key),
  };
}
