// Shopping plan (issue #238, ADR 0012: not wired into the UI yet). Pure functions, no Obsidian, no network, no clock.
// Two modes. "chosen": the stores are fixed, each item goes to its cheapest chosen store. "atMost": every set of up to N stores is
// tried (N = maxStores, default 3) and the plans are ranked by total; the result also says what one more store would save.
// Total = prices + travel + cost per extra store + missing items. The first visited store is free of the per-store cost.
// Travel counts only when EVERY candidate store has a one-way distance (km, doubled for there and back, times the cost per km);
// otherwise it is ignored for all and the result names the stores without distance. No coordinates, no home, no routes.
// Missing items are listed. Plans rank by the number of missing items first (fewer always wins), then by total; the missing items
// count at their cheapest known price elsewhere (else 2 EUR) so totals of plans with equally many missing stay comparable.
// Limit: at most MAX_STORES (8) candidate stores are tried as sets; the ones with most prices for the list stay (see candidates).
// Prices, offers and brands are filtered in src/shopPrices.ts. Tested in tests/shopPlan.test.ts.

import { DEFAULT_SHOP_SETTINGS, MAX_STORES, cheapestPerStore, isOffer, priceOld, resolveSettings } from "./shopPrices";
import type { PriceSource, ShopPrice, ShopSettings } from "./shopPrices";

export interface ShopItem {
  /** Generic name as ingredientKey reads it, the same key as in the prices. */
  key: string;
  name: string;
  brand?: string;
}
export interface ShopStore {
  id: string;
  name: string;
  /** One-way distance in km; unknown: leave out (never 0). */
  km?: number;
}
export interface PlanRequest {
  /** Today as ISO date (YYYY-MM-DD), passed in so the planner never reads the clock. */
  today: string;
  mode: "chosen" | "atMost";
  /** Mode "chosen": the ids of the stores to use. */
  chosen?: string[];
  settings?: Partial<ShopSettings>;
}

export interface PlanLine {
  key: string;
  name: string;
  price: number;
  brand?: string;
  label?: string;
  appOnly?: boolean;
  source?: PriceSource;
  /** The price is an offer (from/until set). */
  offer: boolean;
  /** A regular price older than the age in the settings. */
  old: boolean;
}
export interface PlanStore {
  id: string;
  name: string;
  items: PlanLine[];
  sum: number;
  /** Mode "chosen" only: nothing to buy here; the store costs nothing. */
  nothingToBuy: boolean;
}
export interface ShopPlan {
  stores: PlanStore[];
  priceSum: number;
  /** 0 when travel is not counted (see ShopResult.travelCounted). */
  travelCost: number;
  /** (visited stores - 1) times perStoreCost. */
  storeCost: number;
  /** What the missing items are counted at; part of total. */
  missingCost: number;
  total: number;
  /** Keys of items that no store of the plan sells. */
  missing: string[];
}
export interface ShopResult {
  mode: "chosen" | "atMost";
  best: ShopPlan | null;
  /** Mode "atMost": index 0 = best plan with 1 store, 1 = with 2, ... up to N (null: no plan with that count). */
  byStoreCount: (ShopPlan | null)[];
  /** Mode "atMost": total of the best plan minus the total of the best plan with one store more; null when there is no store left. */
  extraStoreSaving: number | null;
  travelCounted: boolean;
  /** Names of the candidate stores without distance; when not empty, travel is ignored for all ("no distances: ranked by prices and per-store cost"). */
  noDistance: string[];
  /** Names of the stores that did not fit into MAX_STORES and were not tried. */
  leftOut: string[];
}
export interface BestOffer {
  item: string;
  store: string;
  price: number;
  brand?: string;
  label?: string;
  appOnly?: boolean;
  offer: boolean;
}

export { DEFAULT_SHOP_SETTINGS, MAX_STORES };
export type { PriceSource, ShopPrice, ShopSettings };
/** Counted for a missing item that nobody sells. */
export const DEFAULT_MISSING_COST = 2;
const EPS = 1e-9;
const round = (x: number) => Math.round(x * 1e6) / 1e6;

/** The cheapest offer or regular price for every item regardless of stores (null: nobody sells it). */
export function bestOffers(items: ShopItem[], prices: ShopPrice[], req: PlanRequest): (BestOffer | null)[] {
  const s = resolveSettings(req.settings);
  return items.map((item) => {
    let best: ShopPrice | null = null;
    for (const p of cheapestPerStore(item, prices, s, req.today).values())
      if (!best || p.price < best.price - EPS) best = p;
    return (
      best && {
        item: item.key,
        store: best.store,
        price: best.price,
        brand: best.brand,
        label: best.label,
        appOnly: best.appOnly,
        offer: isOffer(best),
      }
    );
  });
}

/** All index lists of size k in lexical order (so ties resolve by store order). */
function* combinations(n: number, k: number, from = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = from; i <= n - (k - acc.length); i++) yield* combinations(n, k, i + 1, [...acc, i]);
}

/** Better = fewer missing items, then a lower total; otherwise the earlier plan stays (fewer stores, then store order). */
const better = (a: ShopPlan, b: ShopPlan | null): boolean =>
  !b || a.missing.length < b.missing.length || (a.missing.length === b.missing.length && a.total < b.total - EPS);

interface Context {
  items: ShopItem[];
  stores: ShopStore[];
  /** Per item, per candidate store: the cheapest usable price. */
  offers: (ShopPrice | undefined)[][];
  /** Cost counted per item when it is missing. */
  missingUnit: number[];
  travelCounted: boolean;
  s: ShopSettings;
  today: string;
}

/**
 * The candidate stores. Mode "chosen": the stores with the given ids. Mode "atMost": all stores, but at most MAX_STORES; when there
 * are more, those with the most items of the list priced stay (ties: the earlier store), in their given order.
 */
function candidates(stores: ShopStore[], req: PlanRequest, counts: number[]) {
  if (req.mode === "chosen") {
    const ids = new Set(req.chosen ?? []);
    return { picked: stores.map((_, i) => i).filter((i) => ids.has(stores[i].id)), leftOut: [] as string[] };
  }
  const all = stores.map((_, i) => i);
  if (all.length <= MAX_STORES) return { picked: all, leftOut: [] as string[] };
  const ranked = [...all].sort((a, b) => counts[b] - counts[a] || a - b);
  const keep = new Set(ranked.slice(0, MAX_STORES));
  return {
    picked: all.filter((i) => keep.has(i)),
    leftOut: all.filter((i) => !keep.has(i)).map((i) => stores[i].name),
  };
}

/** Plans for the request: see the header of this file. Stores with the same id as an earlier one are ignored. */
export function planShopping(
  items: ShopItem[],
  storesIn: ShopStore[],
  prices: ShopPrice[],
  req: PlanRequest,
): ShopResult {
  const s = resolveSettings(req.settings);
  const seen = new Set<string>();
  const all = storesIn.filter((st) => !seen.has(st.id) && !!seen.add(st.id));
  const perItem = items.map((it) => cheapestPerStore(it, prices, s, req.today));
  const counts = all.map((st) => perItem.filter((m) => m.has(st.id)).length);
  const { picked, leftOut } = candidates(all, req, counts);
  const stores = picked.map((i) => all[i]);
  const noDistance = stores
    .filter((st) => !(typeof st.km === "number" && Number.isFinite(st.km) && st.km >= 0))
    .map((st) => st.name);
  const travelCounted = stores.length > 0 && noDistance.length === 0;
  const empty: ShopResult = {
    mode: req.mode,
    best: null,
    byStoreCount: [],
    extraStoreSaving: null,
    travelCounted,
    noDistance,
    leftOut,
  };
  if (items.length === 0 || stores.length === 0) return empty;

  const ctx: Context = {
    items,
    stores,
    offers: perItem.map((m) => stores.map((st) => m.get(st.id))),
    missingUnit: perItem.map((m) => (m.size ? Math.min(...[...m.values()].map((p) => p.price)) : DEFAULT_MISSING_COST)),
    travelCounted,
    s,
    today: req.today,
  };
  if (req.mode === "chosen")
    return {
      ...empty,
      best: buildPlan(
        ctx,
        stores.map((_, i) => i),
        true,
      ),
    };

  const n = Math.min(s.maxStores, stores.length);
  const kMax = Math.min(n + 1, stores.length);
  const byCount: (ShopPlan | null)[] = Array.from({ length: kMax }, () => null);
  for (let k = 1; k <= kMax; k++)
    for (const subset of combinations(stores.length, k)) {
      const plan = buildPlan(ctx, subset, false);
      if (plan && better(plan, byCount[k - 1])) byCount[k - 1] = plan;
    }
  const pickBest = (list: (ShopPlan | null)[]) =>
    list.reduce<ShopPlan | null>((b, p) => (p && better(p, b) ? p : b), null);
  const best = pickBest(byCount.slice(0, n));
  const plus = pickBest(byCount);
  const extra = kMax > n && best && plus ? round(best.total - plus.total) : null;
  return { ...empty, best, byStoreCount: byCount.slice(0, n), extraStoreSaving: extra };
}

/** One plan for a store subset (indices into the candidates); null when a store gets no item and empty stores are not allowed. */
function buildPlan(ctx: Context, subset: number[], allowEmpty: boolean): ShopPlan | null {
  const { items, stores, offers, s, today } = ctx;
  const lines = subset.map((): PlanLine[] => []);
  const missingIdx: number[] = [];
  items.forEach((it, ii) => {
    let pick = -1;
    subset.forEach((si, pos) => {
      const p = offers[ii][si];
      if (p && (pick < 0 || p.price < (offers[ii][subset[pick]] as ShopPrice).price - EPS)) pick = pos;
    });
    if (pick < 0) return void missingIdx.push(ii);
    const p = offers[ii][subset[pick]] as ShopPrice;
    lines[pick].push({
      key: it.key,
      name: it.name,
      price: p.price,
      brand: p.brand,
      label: p.label,
      appOnly: p.appOnly,
      source: p.source,
      offer: isOffer(p),
      old: priceOld(p, today, s.oldAfterDays),
    });
  });
  if (!allowEmpty && lines.some((l) => l.length === 0)) return null;

  const planStores: PlanStore[] = subset.map((si, pos) => ({
    id: stores[si].id,
    name: stores[si].name,
    items: lines[pos],
    sum: round(lines[pos].reduce((t, l) => t + l.price, 0)),
    nothingToBuy: lines[pos].length === 0,
  }));
  const visited = subset.filter((_, pos) => lines[pos].length > 0);
  const priceSum = round(planStores.reduce((t, p) => t + p.sum, 0));
  const km = ctx.travelCounted ? visited.reduce((t, si) => t + 2 * (stores[si].km as number), 0) : 0;
  const travelCost = round(km * s.perKm);
  const storeCost = round(Math.max(0, visited.length - 1) * s.perStoreCost);
  const missingCost = round(missingIdx.reduce((t, ii) => t + ctx.missingUnit[ii], 0));
  return {
    stores: planStores,
    priceSum,
    travelCost,
    storeCost,
    missingCost,
    total: round(priceSum + travelCost + storeCost + missingCost),
    missing: missingIdx.map((ii) => items[ii].key),
  };
}
