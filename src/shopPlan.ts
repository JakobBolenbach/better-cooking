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
// nothing of the list is dropped first (atMost); every other store is a candidate, there is no bound of their number or of the maximum of stores: the search (src/shopSetSearch.ts) is exact while
// the sets fit its budget and a heuristic beyond (ADR 0012 D7 as amended 21.12.2026).
// Pack prices become prices for the need with src/shopAmount.ts, offers and brands are filtered in src/shopPrices.ts.
// Tested in tests/shopPlan.test.ts.

import { EPS, cents } from "./money";
import { pickVariant, variantList } from "./shopVariants";
import { searchSets } from "./shopSetSearch";
import {
  DEFAULT_SHOP_SETTINGS,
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
export { DEFAULT_SHOP_SETTINGS };
export type { PriceRow, PriceSource, ShopSettings };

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

/** The stores that price at least one item that takes part in choosing the stores: the candidates of mode "atMost" (no bound of their number, ADR 0012 D7 as amended 21.12.2026). */
function pricedStores(all: ShopStore[], perItem: Map<string, NeedPrice>[], noCompare: boolean[]): number[] {
  const taking = perItem.filter((_, ii) => !noCompare[ii]);
  return all.map((_, i) => i).filter((i) => taking.some((m) => m.has(all[i].id)));
}

/** Which stores have a price for the list (#719): those that take part (`priced`) and those whose only prices are offers that cannot be compared. */
function pricing(all: ShopStore[], priced: number[], perItem: Map<string, NeedPrice>[]) {
  const rest = all.filter((st, i) => !priced.includes(i) && perItem.some((m) => m.has(st.id)));
  return { priced: priced.map((i) => all[i].id), offerOnly: rest.map((st) => st.id) };
}

/** The stores a plan is about, as indices into `all`: the chosen ones in "Only these stores", else every candidate. A store an item is pinned to is always in (#659, no bound of candidates, ADR 0012 D7 as amended 21.12.2026). */
function pickStores(all: ShopStore[], priced: number[], forced: number[], req: PlanRequest) {
  const warnings: ShopResult["warnings"] = [];
  if (req.mode !== "chosen") return { picked: [...new Set([...priced, ...forced])].sort((a, b) => a - b), warnings };
  const ids = req.chosen ?? [];
  const unknown = ids.filter((id) => !all.some((st) => st.id === id));
  if (unknown.length) warnings.push({ kind: "unknownStore", ids: unknown });
  return { picked: all.map((_, i) => i).filter((i) => ids.includes(all[i].id) || forced.includes(i)), warnings };
}

/** What the planner works on: the candidate stores with their prices per item, the pins, the tour and the stand-ins of missing items. */
interface Inputs {
  items: ShopItem[];
  all: ShopStore[];
  stores: ShopStore[];
  perItem: Map<string, NeedPrice>[];
  noCompare: boolean[];
  pin: (number | undefined)[];
  tour: Context["tour"];
  travelCounted: boolean;
}

function contextOf(i: Inputs, s: ShopSettings, prices: PriceRow[], req: PlanRequest): Context {
  const { items, all, stores, perItem, pin } = i;
  const required = new Set(pinnedStores(pin));
  // In "Only these stores" a pinned store that is not ticked is visited only for its pinned items: no other item is bought there.
  const ticked = new Set(req.mode === "chosen" ? (req.chosen ?? []) : []);
  const pinOnly = new Set([...required].filter((si) => req.mode === "chosen" && !ticked.has(stores[si].id)));
  const around = { elsewhere: cheapestElsewhere(all, perItem, items), substitute: cheapestSubstitute(all, perItem) };
  return {
    items,
    stores,
    // An item the user pinned is bought where it was pinned: no longer an offer that takes no part.
    noCompare: i.noCompare.map((no, ii) => no && pin[ii] === undefined),
    pin,
    required,
    travelCounted: i.travelCounted,
    s,
    ...(i.tour ? { tour: i.tour } : {}),
    offers: perItem.map((m, ii) =>
      stores.map((st, si) => (pinOnly.has(si) && pin[ii] !== si ? undefined : m.get(st.id))),
    ),
    pinOnly,
    ...around,
    normal: normalValues(middleRegular(items, prices, all, s, req.today), around, req),
    ...(req.estimate ? { estimate: req.estimate } : {}),
  };
}

/** The plan of a request once the search is done: only the choice of the variant to show is left (`storeCount`), so a tap on a variant does not search again. */
export type PlanPicker = (storeCount?: number) => ShopResult;

/** The search of `planShopping` apart from the variant it shows: see `PlanPicker`. */
export function planSearch(items: ShopItem[], storesIn: ShopStore[], prices: PriceRow[], req: PlanRequest): PlanPicker {
  const s = resolveSettings(req.settings);
  const seen = new Set<string>();
  const all = storesIn.filter((st) => !seen.has(st.id) && !!seen.add(st.id));
  const perItem = items.map((it) => usablePrices(it, prices, s, req.today, realScope(all, req)));
  // Decided before the candidates: an offer without a comparison price takes no part in picking them either (ADR 0016, choice 4).
  const noCompare = offersWithoutComparison(items, perItem, prices, s, req);
  const pinnedAll = pinIndexes(items, all);
  const forced = pinnedStores(pinnedAll);
  const priced = pricedStores(all, perItem, noCompare);
  const { picked, warnings } = pickStores(all, priced, forced, req);
  if (isoDay(req.today) === null) warnings.unshift({ kind: "invalidToday" });
  const stores = picked.map((i) => all[i]);
  const tour =
    req.home && isLatLng(req.home)
      ? {
          home: req.home,
          cache: new Map<string, Tour>(),
          budget: req.budget ?? { left: PLAN_EVALUATIONS },
        }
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
    candidates: new Set([...priced, ...forced]).size,
    ...pricing(all, priced, perItem),
    cut: false,
    capped: false,
    warnings,
    hints: [],
  };
  if (items.length === 0) return () => base;
  const pin = pinnedAll.map((i) => (i === undefined ? undefined : picked.indexOf(i)));
  const ctx = contextOf({ items, all, stores, perItem, noCompare, pin, tour, travelCounted }, s, prices, req);
  const done = (c: Context, best: Built | null, rest: Partial<ShopResult>): ShopResult => {
    const hints = best ? hintsFor(c, best) : [];
    return finish({ ...base, ...rest, capped: !!c.tour?.budget?.capped, best: best?.plan ?? null, hints }, stores);
  };
  if (req.mode === "chosen" || stores.length === 0) {
    const every = stores.map((_, i) => i);
    const only = done(ctx, buildPlan(ctx, every, true), {});
    return () => only;
  }
  const { byCount, inexact, ended } = searchSets(ctx);
  const byStoreCount = byCount.map((b) => b?.plan ?? null);
  const variants = variantList(byStoreCount);
  // Said on the page: not every combination of stores was checked, as soon as the heuristic made a plan for any number of stores or the budget ended the search.
  const cut = ended || inexact.size > 0;
  const after = ctx.tour && {
    left: ctx.tour.budget?.left ?? 0,
    capped: !!ctx.tour.budget?.capped,
    cache: new Map(ctx.tour.cache),
  };
  return (storeCount) => {
    const chosen = pickVariant(variants, storeCount, s.minSaving);
    // Every pick starts from the state the search left (its own copy of the tour budget and cache), so the hints of a variant do not depend on which was looked at first.
    const own: Context = after
      ? {
          ...ctx,
          tour: { ...ctx.tour!, cache: new Map(after.cache), budget: { left: after.left, capped: after.capped } },
        }
      : ctx;
    return done(own, chosen ? byCount[chosen.stores - 1] : null, { byStoreCount, cut });
  };
}

/** Plans for the request: see the header of this file. Stores with the same id as an earlier one are ignored. */
export function planShopping(
  items: ShopItem[],
  storesIn: ShopStore[],
  prices: PriceRow[],
  req: PlanRequest,
): ShopResult {
  return planSearch(items, storesIn, prices, req)(req.storeCount);
}

/** In tour mode the visited stores of the best plan that are not on the route are named. */
function finish(r: ShopResult, stores: ShopStore[]): ShopResult {
  if (!r.tour || !r.best) return r;
  const placed = new Set(stores.filter((st) => st.at).map((st) => st.id));
  return { ...r, offRoute: r.best.stores.filter((p) => !p.nothingToBuy && !placed.has(p.id)).map((p) => p.name) };
}
