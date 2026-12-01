// Shopping plan (issue #238, ADR 0012: not wired into the UI yet). Pure functions, no Obsidian, no network, no clock.
// Two modes. "chosen": the stores are fixed, each item goes to its cheapest chosen store. "atMost": every set of up to N stores is
// tried (N = maxStores, default 3) and the plans are ranked by total; the result also says what one more store would save.
// Total = prices + travel + cost per extra store + missing items. The first visited store is free of the per-store cost.
// Travel counts only when EVERY candidate store has a one-way distance (km, doubled for there and back, times the cost per km);
// otherwise it is ignored for all and the result names the stores without distance. No coordinates, no home, no routes.
// Missing items are listed and count at their cheapest known price elsewhere plus the cost of that store (src/shopPlanBuild.ts),
// so plans rank by total only; on an equal total the plan with fewer stores stays. A store that sells nothing of the list is
// dropped first (atMost), then at most MAX_STORES (8) candidates are tried as sets: those with most prices for the list stay.
// Pack prices become prices for the need with src/shopAmount.ts, offers and brands are filtered in src/shopPrices.ts.
// Tested in tests/shopPlan.test.ts.

import { DEFAULT_SHOP_SETTINGS, EPS, MAX_STORES, cents, isoDay, resolveSettings, usablePrices } from "./shopPrices";
import type { PriceRow, PriceSource, ShopSettings } from "./shopPrices";
import { DEFAULT_MISSING_COST, buildPlan, missingUnits, tripCost } from "./shopPlanBuild";
import type { Context } from "./shopPlanBuild";
import type { PlanRequest, ShopHint, ShopItem, ShopPlan, ShopResult, ShopStore } from "./shopPlanTypes";

export type * from "./shopPlanTypes";
export { DEFAULT_MISSING_COST, DEFAULT_SHOP_SETTINGS, MAX_STORES };
export type { PriceRow, PriceSource, ShopSettings };

/** All index lists of size k in lexical order (so ties resolve by store order). */
function* combinations(n: number, k: number, from = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = from; i <= n - (k - acc.length); i++) yield* combinations(n, k, i + 1, [...acc, i]);
}

const better = (a: ShopPlan, b: ShopPlan | null): boolean => !b || a.total < b.total - EPS;
const pickBest = (list: (ShopPlan | null)[]) =>
  list.reduce<ShopPlan | null>((b, p) => (p && better(p, b) ? p : b), null);
const validKm = (st: ShopStore): boolean => typeof st.km === "number" && Number.isFinite(st.km) && st.km >= 0;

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

/** Mode "chosen": a visited store whose items are cheaper there by less than the store and its trip cost (all its items sold by another visited store). */
function hintsFor(ctx: Context, plan: ShopPlan): ShopHint[] {
  const visited = plan.stores.filter((p) => !p.nothingToBuy);
  if (visited.length < 2) return [];
  const idx = (id: string) => ctx.stores.findIndex((st) => st.id === id);
  const hints: ShopHint[] = [];
  for (const ps of visited) {
    const others = visited.filter((o) => o !== ps).map((o) => idx(o.id));
    let saves = 0;
    const covered = ps.items.every((l) => {
      const ii = ctx.items.findIndex((it) => it.key === l.key);
      const alt = Math.min(...others.map((si) => ctx.offers[ii][si]?.price ?? Infinity));
      saves += alt - l.price;
      return Number.isFinite(alt);
    });
    const costs = cents(ctx.s.perStoreCost + tripCost(ctx, ctx.stores[idx(ps.id)]));
    if (covered && cents(saves) < costs - EPS)
      hints.push({ kind: "notWorth", store: ps.name, saves: cents(saves), costs });
  }
  return hints;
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
  const tc = { travelCounted, s };
  const ctx: Context = {
    items,
    stores,
    ...tc,
    offers: perItem.map((m) => stores.map((st) => m.get(st.id))),
    missingUnit: missingUnits(tc, all, perItem),
  };
  if (req.mode === "chosen" || stores.length === 0) {
    const best = buildPlan(
      ctx,
      stores.map((_, i) => i),
      true,
    );
    return { ...base, best, hints: best && req.mode === "chosen" ? hintsFor(ctx, best) : [] };
  }
  return { ...base, ...searchSets(ctx) };
}

/** Mode "atMost": the best plan per store count up to N, the best overall and what one more store brings. */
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
  const withPlus = pickBest(byCount);
  return {
    best,
    byStoreCount: byCount.slice(0, n),
    extraStoreSaving: kMax > n && best && withPlus ? Math.max(0, cents(best.total - withPlus.total)) : null,
    coversMissing: best && plus ? Math.max(0, best.missing.length - plus.missing.length) : 0,
  };
}
