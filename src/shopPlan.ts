// Shopping plan (issue #238, ADR 0012: not wired into the UI yet). Pure functions, no Obsidian, no network, no clock.
// Two modes. "chosen": the stores are fixed, each item goes to its cheapest chosen store. "atMost": every set of up to N stores is
// tried (N = maxStores, default 3) and the plans are ranked by total; the result also says what one more store would save.
// Total = prices + travel + cost per extra store + missing items. The first visited store is free of the per-store cost.
// Travel counts only when EVERY candidate store has a one-way distance (km, doubled for there and back, times the cost per km);
// otherwise it is ignored for all and the result names the stores without distance. No coordinates, no home, no routes.
// Plans rank by the number of missing items first (fewer always wins), then by total, then fewer stores (the earlier set stays).
// Missing items are only listed, with the cheapest store and price elsewhere; they add nothing to the total. A store used for one or
// two items that cost less than its per-store and trip cost comes with a "detour" hint, the plan is not changed. A store that sells
// nothing of the list is dropped first (atMost), then at most MAX_STORES (8) candidates are tried as sets: those with most prices
// for the list stay.
// Pack prices become prices for the need with src/shopAmount.ts, offers and brands are filtered in src/shopPrices.ts.
// Tested in tests/shopPlan.test.ts.

import { EPS, cents } from "./money";
import { DEFAULT_SHOP_SETTINGS, MAX_STORES, isoDay, resolveSettings, usablePrices } from "./shopPrices";
import type { NeedPrice, PriceRow, PriceSource, ShopSettings } from "./shopPrices";
import { assign, buildPlan, tripCost, validKm } from "./shopPlanBuild";
import type { Context } from "./shopPlanBuild";
import type { PlanRequest, ShopHint, ShopItem, ShopPlan, ShopResult, ShopStore } from "./shopPlanTypes";

export type * from "./shopPlanTypes";
export { DEFAULT_SHOP_SETTINGS, MAX_STORES };
export type { PriceRow, PriceSource, ShopSettings };

/** All index lists of size k in lexical order (so ties resolve by store order). */
function* combinations(n: number, k: number, from = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = from; i <= n - (k - acc.length); i++) yield* combinations(n, k, i + 1, [...acc, i]);
}

/** Fewer missing items first, then a lower total; on a tie the earlier plan stays (fewer stores, then store order). */
const better = (a: ShopPlan, b: ShopPlan | null): boolean =>
  !b || a.missing.length < b.missing.length || (a.missing.length === b.missing.length && a.total < b.total - EPS);
const pickBest = (list: (ShopPlan | null)[]) =>
  list.reduce<ShopPlan | null>((b, p) => (p && better(p, b) ? p : b), null);

/** The candidates of mode "atMost": stores that sell something, at most MAX_STORES (most priced items first, ties: the earlier). */
function atMostCandidates(all: ShopStore[], counts: number[]) {
  const priced = all.map((_, i) => i).filter((i) => counts[i] > 0);
  const ranked = [...priced].sort((a, b) => counts[b] - counts[a] || a - b);
  const keep = new Set(ranked.slice(0, MAX_STORES));
  return {
    picked: priced.filter((i) => keep.has(i)),
    noPrices: all.filter((_, i) => counts[i] === 0).map((st) => st.name),
    leftOut: priced.filter((i) => !keep.has(i)).map((i) => all[i].name),
  };
}

/** The detours of a plan (see ShopHint): visited stores used for one or two items that cost less there than the store and its trip. */
function hintsFor(ctx: Context, plan: ShopPlan): ShopHint[] {
  const subset = plan.stores.map((ps) => ctx.stores.findIndex((st) => st.id === ps.id));
  const at = assign(ctx, subset);
  const visited = [...new Set(at.filter((pos) => pos >= 0))];
  const hints: ShopHint[] = [];
  for (const pos of visited) {
    const mine = at.flatMap((p, ii) => (p === pos ? [ii] : []));
    if (mine.length > 2) continue;
    const price = (ii: number, si: number) => ctx.offers[ii][si]?.price ?? Infinity;
    const here = mine.reduce((t, ii) => t + price(ii, subset[pos]), 0);
    const costs = cents((visited.length > 1 ? ctx.s.perStoreCost : 0) + tripCost(ctx, ctx.stores[subset[pos]]));
    if (costs <= here + EPS) continue;
    const others = visited.filter((o) => o !== pos).map((o) => subset[o]);
    const alt = mine.map((ii) => Math.min(...others.map((si) => price(ii, si))));
    const saves =
      others.length && alt.every(Number.isFinite) ? cents(alt.reduce((t, a) => t + a, 0) - here) : undefined;
    if (saves !== undefined && saves >= costs - EPS) continue;
    hints.push({
      kind: "detour",
      store: ctx.stores[subset[pos]].name,
      items: mine.map((ii) => ctx.items[ii].key),
      saves,
      costs,
    });
  }
  return hints;
}

/** Per item, the cheapest store (name) and price among all stores that sell it. */
function cheapestElsewhere(all: ShopStore[], perItem: Map<string, NeedPrice>[]): Context["elsewhere"] {
  return perItem.map((m) => {
    let best: { store: string; price: number } | undefined;
    for (const st of all) {
      const p = m.get(st.id);
      if (p && (!best || p.price < best.price - EPS)) best = { store: st.name, price: p.price };
    }
    return best;
  });
}

/** Plans for the request: see the header of this file. Stores with the same id as an earlier one are ignored. */
export function planShopping(
  items: ShopItem[],
  storesIn: ShopStore[],
  prices: PriceRow[],
  req: PlanRequest,
): ShopResult {
  const s = resolveSettings(req.settings);
  const seen = new Set<string>();
  const all = storesIn.filter((st) => !seen.has(st.id) && !!seen.add(st.id));
  const perItem = items.map((it) => usablePrices(it, prices, s, req.today));
  const counts = all.map((st) => perItem.filter((m) => m.has(st.id)).length);
  const warnings: ShopResult["warnings"] = isoDay(req.today) === null ? [{ kind: "invalidToday" }] : [];
  let picked: number[],
    noPrices: string[] = [],
    leftOut: string[] = [];
  if (req.mode === "chosen") {
    const ids = req.chosen ?? [];
    picked = all.map((_, i) => i).filter((i) => ids.includes(all[i].id));
    const unknown = ids.filter((id) => !seen.has(id));
    if (unknown.length) warnings.push({ kind: "unknownStore", ids: unknown });
  } else ({ picked, noPrices, leftOut } = atMostCandidates(all, counts));
  const stores = picked.map((i) => all[i]);
  const noDistance = stores.filter((st) => !validKm(st)).map((st) => st.name);
  const travelCounted = stores.length > 0 && noDistance.length === 0;
  const base: ShopResult = {
    mode: req.mode,
    best: null,
    byStoreCount: [],
    extraStoreSaving: null,
    coversMissing: 0,
    travelCounted,
    noDistance,
    noPrices,
    leftOut,
    warnings,
    hints: [],
  };
  if (items.length === 0) return base;
  const ctx: Context = {
    items,
    stores,
    travelCounted,
    s,
    offers: perItem.map((m) => stores.map((st) => m.get(st.id))),
    elsewhere: cheapestElsewhere(all, perItem),
  };
  if (req.mode === "chosen" || stores.length === 0) {
    const best = buildPlan(
      ctx,
      stores.map((_, i) => i),
      true,
    );
    return { ...base, best, hints: best ? hintsFor(ctx, best) : [] };
  }
  const found = searchSets(ctx);
  return { ...base, ...found, hints: found.best ? hintsFor(ctx, found.best) : [] };
}

/**
 * Mode "atMost": the best plan per store count up to N, the best overall, and the best plan with exactly N + 1 stores by the same
 * ranking. The saving is only given when that plan misses as many items as the best one; otherwise it covers more (coversMissing).
 */
function searchSets(ctx: Context): Pick<ShopResult, "best" | "byStoreCount" | "extraStoreSaving" | "coversMissing"> {
  const n = Math.min(ctx.s.maxStores, ctx.stores.length);
  const kMax = Math.min(n + 1, ctx.stores.length);
  const byCount: (ShopPlan | null)[] = Array.from({ length: kMax }, () => null);
  for (let k = 1; k <= kMax; k++)
    for (const subset of combinations(ctx.stores.length, k)) {
      const plan = buildPlan(ctx, subset, false);
      if (plan && better(plan, byCount[k - 1])) byCount[k - 1] = plan;
    }
  const best = pickBest(byCount.slice(0, n));
  const plus = kMax > n ? byCount[n] : null;
  const result = { best, byStoreCount: byCount.slice(0, n), extraStoreSaving: null, coversMissing: 0 };
  if (!best || !plus) return result;
  const fewer = best.missing.length - plus.missing.length;
  if (fewer === 0) return { ...result, extraStoreSaving: Math.max(0, cents(best.total - plus.total)) };
  return { ...result, coversMissing: Math.max(0, fewer) };
}
