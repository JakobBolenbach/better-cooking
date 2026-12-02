// One shopping plan for a set of stores (issue #238, ADR 0012), the part of src/shopPlan.ts that prices a given set.
// Each item goes to its cheapest store of the set. Items no store of the set sells are missing: they are listed (with the cheapest
// store and price elsewhere) and add nothing to the total, because the ranking puts fewer missing items first (src/shopPlan.ts).
// Ranking (to break ties in the missing count) = total + the cheapest known prices of the missing items, 2 EUR if unknown.
// Total = prices + travel (one-way km doubled, only when travel counts) + cost of every visited store after the first.
// Tested in tests/shopPlan.test.ts.

import { EPS, cents } from "./money";
import { smooth } from "./quantities";
import { isOffer } from "./shopPrices";
import type { NeedPrice, ShopSettings } from "./shopPrices";
import type { MissingItem, PlanLine, PlanStore, ShopItem, ShopPlan, ShopStore } from "./shopPlanTypes";

export interface Context {
  items: ShopItem[];
  /** The candidate stores. */
  stores: ShopStore[];
  /** Per item, per candidate store: the cheapest usable price for the need. */
  offers: (NeedPrice | undefined)[][];
  /** Per item: the cheapest store (name) and price among all given stores, if any sells it. */
  elsewhere: ({ store: string; price: number } | undefined)[];
  travelCounted: boolean;
  s: ShopSettings;
}

/** A distance that counts: a finite number, not negative. */
export const validKm = (st: ShopStore): boolean => typeof st.km === "number" && Number.isFinite(st.km) && st.km >= 0;

/** Round trip of a store in EUR; 0 when travel does not count or the store has no valid distance. */
export const tripCost = (ctx: Pick<Context, "travelCounted" | "s">, st: ShopStore): number =>
  ctx.travelCounted && validKm(st) ? cents(2 * (st.km as number) * ctx.s.perKm) : 0;

/** Per item, the position in `subset` of the store it is bought at (cheapest, the earlier on a tie); -1: missing. */
export function assign(ctx: Context, subset: number[]): number[] {
  return ctx.items.map((_, ii) => {
    let pick = -1;
    subset.forEach((si, pos) => {
      const p = ctx.offers[ii][si];
      if (p && (pick < 0 || p.price < (ctx.offers[ii][subset[pick]] as NeedPrice).price - EPS)) pick = pos;
    });
    return pick;
  });
}

const lineOf = (it: ShopItem, p: NeedPrice): PlanLine => ({
  key: it.key,
  name: it.name,
  price: p.price,
  brand: p.row.brand,
  label: p.row.label,
  ...(p.row.product ? { product: p.row.product } : {}),
  ...(p.row.cheaper && p.row.cheaper.price < p.price ? { cheaper: p.row.cheaper } : {}),
  ...(p.row.earlier ? { earlier: true } : {}),
  ...(p.row.aiNo ? { aiNo: true } : {}),
  // The deposit is the pack's own, like the price: two crates carry two deposits.
  ...(p.row.deposit !== undefined ? { deposit: cents(p.row.deposit * (p.packs ?? 1)) } : {}),
  appOnly: p.row.appOnly,
  source: p.row.source,
  seen: p.row.seen,
  offer: isOffer(p.row),
  from: p.row.from,
  until: p.row.until,
  amount: p.pieces ?? it.amount,
  unit: p.pieces === undefined ? it.unit : undefined,
  ...(p.pieces !== undefined ? { estimatedAll: true } : {}),
  ...(p.packs !== undefined ? { pack: p.row.amount, packs: p.packs } : {}),
  ...(p.estimated !== undefined && p.pieces === undefined ? { estimated: p.estimated } : {}),
  ...(p.estimated !== undefined && p.pieces === undefined && it.estimatedPieces
    ? { estimatedPieces: it.estimatedPieces }
    : {}),
  old: p.old,
});

/** A plan with the store subset it is for (indices into the candidates) and the position in it per item (-1: missing). */
export interface Built {
  plan: ShopPlan;
  subset: number[];
  at: number[];
}

/** Counted in the ranking for a missing item that nobody sells. */
const UNKNOWN_MISSING_PRICE = 2;

/** One plan for a store subset (indices into the candidates); null when a store gets no item and empty stores are not allowed. */
export function buildPlan(ctx: Context, subset: number[], allowEmpty: boolean): Built | null {
  const { items, stores, offers, s } = ctx;
  const lines = subset.map((): PlanLine[] => []);
  const missing: MissingItem[] = [];
  const at = assign(ctx, subset);
  at.forEach((pos, ii) => {
    if (pos >= 0) lines[pos].push(lineOf(items[ii], offers[ii][subset[pos]] as NeedPrice));
    else missing.push({ key: items[ii].key, index: ii, ...ctx.elsewhere[ii] });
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
  const total = cents(smooth(priceSum + travelCost + storeCost));
  const ranking = cents(smooth(total + missing.reduce((t, m) => t + (m.price ?? UNKNOWN_MISSING_PRICE), 0)));
  return { plan: { stores: planStores, priceSum, travelCost, storeCost, total, ranking, missing }, subset, at };
}
