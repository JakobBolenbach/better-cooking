// Shopping plan (issue #238, ADR 0012). Pure functions, no Obsidian, no network, no clock.
// Two modes. "chosen": the stores are fixed, each item goes to its cheapest chosen store. "atMost": every set of up to N stores is
// tried (N = maxStores, default 3) and ranked; the best plan per store count goes to the variants (src/shopVariants.ts, ADR 0016).
// Total = prices + travel + cost per extra store. The first visited store is free of the per-store cost.
// Travel, tour mode (the request has the place, ADR 0012 D7 and D8): the shortest round trip from home over the visited stores that have a position
// (src/shopTour.ts), straight km times 1.3, times the cost per km; a store without a position is "not on the route" (named, per-store cost only). Without
// the place the old rule holds: travel counts only when EVERY candidate store has a one-way distance (km, doubled, times the cost per km), else it
// is ignored for all and the result names the stores without distance.
// The winner of a store count is picked by the number of missing items first (fewer always wins; a plan with a store of a full-range chain misses none, P4 of 07.12.2026), then by `choice`, then fewer stores; on a tie the earlier set stays.
// `choice` is the ranking without the offers that have no comparison price (ADR 0016, choice 4). The ranking is total plus a stand-in for every missing item: its normal value, the same in every plan
// (owner decision P4 of 07.12.2026: the middle of the regular prices of the stores, the median, offers left out; else its cheapest real price; else its cheapest substitute price; else its reference price, D9; else nothing).
// An offer without a comparison price (no regular price anywhere, no estimate) takes no part in choosing the stores: it is not in the coverage and not in the number, and is added after the stores are chosen (ADR 0016, choice 4, A9).
// Missing items are listed, with the cheapest store and price elsewhere; they add nothing to the plan's own `total` (the page's shown total adds their stand-ins). With at least two stores visited, a store used for one or two items that cost
// less than its per-store and trip cost comes with a "detour" hint, the plan is not changed. A store that sells
// nothing of the list is dropped first (atMost), then at most MAX_CANDIDATES (8) candidates are tried as sets: the stores the user said "yes" to first,
// then those with most prices for the list, then the lower sum of their own prices.
// Pack prices become prices for the need with src/shopAmount.ts, offers and brands are filtered in src/shopPrices.ts.
// Tested in tests/shopPlan.test.ts.

import { EPS, cents } from "./money";
import { pickVariant, planBetter, variantList } from "./shopVariants";
import {
  DEFAULT_SHOP_SETTINGS,
  MAX_CANDIDATES,
  MAX_STORES,
  isOffer,
  isoDay,
  isSubstitutePrice,
  realScope,
  resolveSettings,
  usablePrices,
} from "./shopPrices";
import type { NeedPrice, PriceRow, PriceSource, ShopSettings } from "./shopPrices";
import { buildPlan, marginalTravel, needConverted, validKm } from "./shopPlanBuild";
import { pinIndexes, pinnedStores } from "./shopPlanPins";
import type { Built, Context } from "./shopPlanBuild";
import { isLatLng } from "./geo";
import { PLAN_EVALUATIONS } from "./shopStopChoice";
import type { Tour } from "./shopTour";
import type { NormalValue, PlanRequest, ShopHint, ShopItem, ShopResult, ShopStore } from "./shopPlanTypes";

export type * from "./shopPlanTypes";
export { DEFAULT_SHOP_SETTINGS, MAX_CANDIDATES, MAX_STORES };
export type { PriceRow, PriceSource, ShopSettings };

/** All index lists of size k in lexical order (so ties resolve by store order). */
function* combinations(n: number, k: number, from = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = from; i <= n - (k - acc.length); i++) yield* combinations(n, k, i + 1, [...acc, i]);
}

/** The sets of k stores out of n that hold every store of `required`, in the order `combinations` gives (without `required`: all of them). */
function* subsetsWith(n: number, k: number, required: readonly number[]): Generator<number[]> {
  const free = Array.from({ length: n }, (_, i) => i).filter((i) => !required.includes(i));
  for (const rest of combinations(free.length, k - required.length))
    yield [...required, ...rest.map((i) => free[i])].sort((a, b) => a - b);
}

/** Fewer missing items first, then a lower choice number (the ranking without the offers that have no comparison price); on a tie the earlier plan stays (fewer stores, then store order). */
const better = (a: Built, b: Built | null): boolean => planBetter(a.plan, b?.plan ?? null);

/** The candidates of mode "atMost": stores that sell something, at most MAX_CANDIDATES ("yes" stores first, then most priced items, ties: the earlier). */
function atMostCandidates(all: ShopStore[], counts: number[], sums: number[], hasPrice: boolean[]) {
  const priced = all.map((_, i) => i).filter((i) => counts[i] > 0);
  const yes = (i: number) => (all[i].ja ? 1 : 0);
  // The strongest by coverage, then the cheaper by the sum of its own prices (a lower sum for the same items), then the earlier.
  const ranked = [...priced].sort(
    (a, b) => yes(b) - yes(a) || counts[b] - counts[a] || Math.round((sums[a] - sums[b]) * 100) || a - b,
  );
  const keep = new Set(ranked.slice(0, MAX_CANDIDATES));
  return {
    picked: priced.filter((i) => keep.has(i)),
    // "Without prices" is about the note: a store with only offers that have no comparison price has prices, it only takes no candidate place.
    noPrices: all.filter((_, i) => !hasPrice[i]).map((st) => st.name),
    leftOut: priced.filter((i) => !keep.has(i)).map((i) => all[i].name),
  };
}

/** The detours of a plan (see ShopHint): visited stores used for one or two items that cost less there than the store and its trip. */
function hintsFor(ctx: Context, { subset, at }: Built): ShopHint[] {
  // The same stores as the plan visits: those that buy something and those the user pinned an item to (their way is part of the tour).
  const visited = subset.map((_, pos) => pos).filter((pos) => at.includes(pos) || ctx.required.has(subset[pos]));
  if (visited.length < 2) return [];
  const hints: ShopHint[] = [];
  for (const pos of visited) {
    // An offer without a comparison price took no part in choosing the stores, so it neither argues for a store nor against a hint.
    const mine = at.flatMap((p, ii) => (p === pos && !ctx.noCompare[ii] ? [ii] : []));
    // A store the user pinned an item to is the user's choice, not a detour to drop.
    if (ctx.required.has(subset[pos])) continue;
    // Only such offers here: the hint would name no item and count no saving, so there is none (a store chosen for an offer alone is the user's choice).
    if (mine.length === 0 || mine.length > 2) continue;
    const price = (ii: number, si: number) => ctx.offers[ii][si]?.price ?? Infinity;
    const here = mine.reduce((t, ii) => t + price(ii, subset[pos]), 0);
    const costs = cents(
      ctx.s.perStoreCost +
        marginalTravel(
          ctx,
          visited.map((p) => subset[p]),
          subset[pos],
        ),
    );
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

/** Per item, the cheapest store (name) and price among all stores that sell it; a substitute price is an estimate and never counts. */
function cheapestElsewhere(
  all: ShopStore[],
  perItem: Map<string, NeedPrice>[],
  items: readonly ShopItem[],
): Context["elsewhere"] {
  return perItem.map((m, i) => {
    let best: { store: string; price: number; converted?: true } | undefined;
    for (const st of all) {
      const p = m.get(st.id);
      if (p && !isSubstitutePrice(p) && (!best || p.price < best.price - EPS))
        best = { store: st.name, price: p.price, ...(needConverted(p, items[i]) ? { converted: true as const } : {}) };
    }
    return best;
  });
}

/** Per item, the cheapest substitute price (an estimate) in any store; the stand-in of an item no store prices for real, so a variant without that store counts it the same. */
function cheapestSubstitute(all: ShopStore[], perItem: Map<string, NeedPrice>[]): Context["substitute"] {
  return perItem.map((m) => {
    let best: { store: string; price: number } | undefined;
    for (const st of all) {
      const p = m.get(st.id);
      if (p && isSubstitutePrice(p) && (!best || p.price < best.price - EPS)) best = { store: st.name, price: p.price };
    }
    return best;
  });
}

/**
 * Per item: is it an offer without a comparison price (ADR 0016, choice 4, A9)? Its usable prices include an offer and no store has a real regular price for it (a "statt"
 * price counts as one; a substitute product's price, a fallback row and an ai-no row do not: they are estimates or guesses, choice 5), and the request has no estimate. The comparison looks at every store of the note, not only the chosen ones (ADR 0016, choice 5: any chain).
 * Such an item takes no part in choosing the stores. When that holds for every item nothing is left to choose by, so all of them take part as before (also when the
 * rest of the list has no price at all).
 */
function offersWithoutComparison(
  items: ShopItem[],
  perItem: Map<string, NeedPrice>[],
  prices: PriceRow[],
  s: ShopSettings,
  req: PlanRequest,
): boolean[] {
  const regular = prices.filter((r) => !isOffer(r) && !r.substitute && !r.fallback && !r.aiNo);
  const flags = items.map((it, ii) => {
    if (![...perItem[ii].values()].some((p) => p.offer && !isSubstitutePrice(p))) return false;
    return req.estimate?.(ii) === undefined && usablePrices(it, regular, s, req.today).size === 0;
  });
  // Nothing left to choose by: no item that takes part has a store price at all (everything is such an offer, or the rest has no price), so all take part as before.
  return items.some((_, ii) => !flags[ii] && perItem[ii].size > 0) ? flags : flags.map(() => false);
}

/**
 * Per item, the middle of the regular prices the stores have for the need (owner decision P4 of 07.12.2026: the median of each given store's cheapest regular price; of
 * two in the middle their mean): a "statt" price counts, an offer, a substitute product, a fallback row and an ai-no row do not. "converted" when a price in the middle
 * rests on a conversion. Undefined: no store has a regular price.
 */
function middleRegular(
  items: ShopItem[],
  prices: PriceRow[],
  stores: readonly ShopStore[],
  s: ShopSettings,
  today: string,
): (NormalValue | undefined)[] {
  // Only the stores given (like the cheapest price elsewhere): a switched-off chain's rows or a store not in the list do not set the usual price.
  const ids = new Set(stores.map((st) => st.id));
  const regular = prices.filter((r) => ids.has(r.store) && !isOffer(r) && !r.substitute && !r.fallback && !r.aiNo);
  return items.map((it) => {
    const usable = [...usablePrices(it, regular, s, today).values()];
    // One pack of unknown size (a pot "je Stück") is no usual price while a store has a checked one.
    const checked = usable.filter((p) => !p.unchecked);
    const found = (checked.length ? checked : usable).sort((a, b) => a.price - b.price);
    if (!found.length) return undefined;
    const hi = Math.floor(found.length / 2);
    const mid = found.length % 2 ? [found[hi]] : [found[hi - 1], found[hi]];
    const price = cents(mid.reduce((t, p) => t + p.price, 0) / mid.length);
    return { price, kind: mid.some((p) => needConverted(p, it)) ? "converted" : "real", middle: true };
  });
}

/** Per item, its normal value (P4 of 07.12.2026): the middle regular price, else (as before, ADR 0016, choice 6) the cheapest real price (an offer), else the cheapest substitute, else the reference price (D9). */
const normalValues = (
  regular: (NormalValue | undefined)[],
  ctx: Pick<Context, "substitute" | "elsewhere">,
  req: PlanRequest,
): (NormalValue | undefined)[] =>
  regular.map((r, ii): NormalValue | undefined => {
    if (r) return r;
    const real = ctx.elsewhere[ii];
    if (real) return { price: real.price, kind: real.converted ? "converted" : "real" };
    const price = ctx.substitute[ii]?.price ?? req.estimate?.(ii);
    return price === undefined ? undefined : { price, kind: "estimate" };
  });

/** Per store, the items it prices that take part in choosing the stores (`counts`, their `sums`), and whether it has any price in the note at all (`hasPrice`). */
function storeCounts(all: ShopStore[], perItem: Map<string, NeedPrice>[], noCompare: boolean[]) {
  const taking = perItem.filter((_, ii) => !noCompare[ii]);
  return {
    counts: all.map((st) => taking.filter((m) => m.has(st.id)).length),
    sums: all.map((st) => taking.reduce((t, m) => t + (m.get(st.id)?.price ?? 0), 0)),
    hasPrice: all.map((st) => perItem.some((m) => m.has(st.id))),
  };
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
  const scope = realScope(all, req);
  const perItem = items.map((it) => usablePrices(it, prices, s, req.today, scope));
  // Decided before the candidates: an offer without a comparison price takes no part in picking them either (ADR 0016, choice 4).
  const noCompare = offersWithoutComparison(items, perItem, prices, s, req);
  const regular = middleRegular(items, prices, all, s, req.today);
  const pinnedAll = pinIndexes(items, all);
  const { counts, sums, hasPrice } = storeCounts(all, perItem, noCompare);
  const warnings: ShopResult["warnings"] = isoDay(req.today) === null ? [{ kind: "invalidToday" }] : [];
  let picked: number[],
    noPrices: string[] = [],
    leftOut: string[] = [];
  // A store the user pinned an item to is a candidate whatever its prices, and in "Only these stores" it is visited though it is not ticked: the pin wins (#659).
  const forced = pinnedStores(pinnedAll);
  if (req.mode === "chosen") {
    const ids = req.chosen ?? [];
    picked = all.map((_, i) => i).filter((i) => ids.includes(all[i].id) || forced.includes(i));
    const unknown = ids.filter((id) => !seen.has(id));
    if (unknown.length) warnings.push({ kind: "unknownStore", ids: unknown });
  } else {
    ({ picked, noPrices, leftOut } = atMostCandidates(all, counts, sums, hasPrice));
    // The bound of candidates does not push a pinned store out.
    picked = [...new Set([...picked, ...forced])].sort((a, b) => a - b);
    leftOut = leftOut.filter((n) => !forced.some((i) => all[i].name === n));
  }
  const stores = picked.map((i) => all[i]);
  const pin = pinnedAll.map((i) => (i === undefined ? undefined : picked.indexOf(i)));
  const required = new Set(pinnedStores(pin));
  const tour =
    req.home && isLatLng(req.home)
      ? { home: req.home, cache: new Map<string, Tour>(), budget: { left: PLAN_EVALUATIONS } }
      : undefined;
  // Tour mode: every store is placed by its stop or "not on the route"; the old rule names the stores without a distance.
  const noDistance = tour ? [] : stores.filter((st) => !validKm(st)).map((st) => st.name);
  const travelCounted = tour ? stores.length > 0 : stores.length > 0 && noDistance.length === 0;
  const base: ShopResult = {
    mode: req.mode,
    best: null,
    byStoreCount: [],
    travelCounted,
    tour: !!tour,
    offRoute: [],
    noDistance,
    withDistance: tour ? stores.filter((st) => st.at).length : stores.length - noDistance.length,
    noPrices,
    leftOut,
    warnings,
    hints: [],
  };
  if (items.length === 0) return base;
  const around = { elsewhere: cheapestElsewhere(all, perItem, items), substitute: cheapestSubstitute(all, perItem) };
  const ctx: Context = {
    items,
    stores,
    // An item the user pinned is bought where it was pinned: no longer an offer that takes no part.
    noCompare: noCompare.map((no, ii) => no && pin[ii] === undefined),
    pin,
    required,
    travelCounted,
    s,
    ...(tour ? { tour } : {}),
    offers: perItem.map((m) => stores.map((st) => m.get(st.id))),
    ...around,
    normal: normalValues(regular, around, req),
    ...(req.estimate ? { estimate: req.estimate } : {}),
  };
  if (req.mode === "chosen" || stores.length === 0) {
    const built = buildPlan(
      ctx,
      stores.map((_, i) => i),
      true,
    );
    return finish({ ...base, best: built?.plan ?? null, hints: built ? hintsFor(ctx, built) : [] }, stores);
  }
  const { best, ...found } = searchSets(ctx, req.storeCount);
  return finish({ ...base, ...found, best: best?.plan ?? null, hints: best ? hintsFor(ctx, best) : [] }, stores);
}

/** In tour mode the visited stores of the best plan that are not on the route are named. */
function finish(r: ShopResult, stores: ShopStore[]): ShopResult {
  if (!r.tour || !r.best) return r;
  const placed = new Set(stores.filter((st) => st.at).map((st) => st.id));
  return { ...r, offRoute: r.best.stores.filter((p) => !p.nothingToBuy && !placed.has(p.id)).map((p) => p.name) };
}

/**
 * Mode "atMost": the winner per store count (most items covered (a substitute product covers an item), then the lowest choice number) up to N (ADR 0016: the search stops at N, the variants replace the line "one more store would
 * save"), and the plan to show: the variant of the requested store count when it is offered (src/shopVariants.ts), else the first selection (`pickVariant`: the cheapest, but a further store only for at least `minSaving` per extra store; a tie to fewer stores).
 */
function searchSets(ctx: Context, storeCount?: number): Pick<ShopResult, "byStoreCount"> & { best: Built | null } {
  // The stores the user pinned items to are in every set, so a set may hold more stores than the limit (#659): pins win over the maximum.
  const required = [...ctx.required].sort((a, b) => a - b);
  const n = Math.min(Math.max(ctx.s.maxStores, required.length), ctx.stores.length);
  const byCount: (Built | null)[] = Array.from({ length: n }, () => null);
  for (let k = Math.max(1, required.length); k <= n; k++)
    for (const subset of subsetsWith(ctx.stores.length, k, required)) {
      const built = buildPlan(ctx, subset, false);
      if (built && better(built, byCount[k - 1])) byCount[k - 1] = built;
    }
  const byStoreCount = byCount.map((b) => b?.plan ?? null);
  const picked = pickVariant(variantList(byStoreCount), storeCount, ctx.s.minSaving);
  return { best: picked ? byCount[picked.stores - 1] : null, byStoreCount };
}
