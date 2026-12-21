// One shopping plan for a set of stores (issue #238, ADR 0012), the part of src/shopPlan.ts that prices a given set.
// Each item goes to its cheapest store of the set. Items no store of the set sells are missing: they are listed (with the cheapest
// store and price elsewhere) and add nothing to the plan's own `total`, because the ranking puts fewer missing items first (src/shopPlan.ts); the page's shown total adds their stand-ins (src/shopVariants.ts).
// Ranking = total + a stand-in for every missing item (ADR 0016, choice 6, as changed by the owner decision P4 of 07.12.2026): its normal value, the middle of the regular
// prices the stores have for it (the median; offers do not count), else the cheapest real price (an offer), else the cheapest substitute price, else its reference price (D9), else
// nothing (an item without any price is in no number). The stand-in depends on the item only, so every plan is judged on the same items; a known price counts as it is,
// an unknown one as the usual price, so a chain that publishes many regular prices (REWE) neither wins nor loses by that, and one that publishes few (Lidl) is not counted at the cheapest price of all. The ranking is the number the variant buttons show and "spart" is made of.
// Total = prices + travel (one-way km doubled, only when travel counts) + cost of every visited store after the first.
// Tested in tests/shopPlan.test.ts.

import { EPS, cents } from "./money";
import { smooth } from "./quantities";
import type { LatLng } from "./geo";
import { isOffer } from "./shopPrices";
import type { NeedPrice, PricePart, ShopSettings } from "./shopPrices";
import { tourCost, tourOf, type Tour, type TourBudget } from "./shopTour";
import type {
  MissingItem,
  NormalValue,
  PlanLine,
  PlanPart,
  PlanStore,
  ShopItem,
  ShopPlan,
  ShopStore,
} from "./shopPlanTypes";

export interface Context {
  items: ShopItem[];
  /** The candidate stores. */
  stores: ShopStore[];
  /** Per item, per candidate store: the cheapest usable price for the need. */
  offers: (NeedPrice | undefined)[][];
  /** Per item: the cheapest store (name) and price among all given stores, if any sells it. */
  elsewhere: ({ store: string; price: number; converted?: true } | undefined)[];
  /** Per item: the cheapest substitute price (an estimate) and its store among all given stores; counts for a missing item only when no store has a real price. */
  substitute: ({ store: string; price: number } | undefined)[];
  /** Per item: an offer without a comparison price (no regular price anywhere, no estimate; ADR 0016, choice 4). Such an item takes no part in choosing the stores, it is added after. */
  noCompare: boolean[];
  /** Per item: the place in `stores` of the store the user pinned it to (#659), undefined without a pin. Such an item is bought there and nowhere else, at that store's price, or counts as without a price when the store has none. */
  pin: (number | undefined)[];
  /** The stores some item is pinned to: every plan holds them, so they are visited even where the plan buys nothing priced there. */
  required: ReadonlySet<number>;
  /** Mode "Only these stores": the pinned stores that are not ticked. They are visited for their pinned items alone (`offers` holds no price there for any other item). */
  pinOnly: ReadonlySet<number>;
  travelCounted: boolean;
  s: ShopSettings;
  /** Tour mode (the place is known): the way of a set is its tour. The cache holds the tour of every set once. */
  tour?: { home: LatLng; cache: Map<string, Tour>; budget?: TourBudget };
  /** Per item: its normal value, the stand-in of the item in every plan that does not buy it (P4 of 07.12.2026, src/shopPlan.ts `normalValues`); undefined: no price anywhere. */
  normal: (NormalValue | undefined)[];
  /** A reference price (D9) for the item at this index, or undefined: the stand-in of a missing item that no store sells at a real price (coverage stays as it is). */
  estimate?: (index: number) => number | undefined;
}

/** A distance that counts: a finite number, not negative. */
export const validKm = (st: ShopStore): boolean => typeof st.km === "number" && Number.isFinite(st.km) && st.km >= 0;

/** Round trip of a store in EUR; 0 when travel does not count or the store has no valid distance. */
export const tripCost = (ctx: Pick<Context, "travelCounted" | "s">, st: ShopStore): number =>
  ctx.travelCounted && validKm(st) ? cents(2 * (st.km as number) * ctx.s.perKm) : 0;

/** The way of the visited stores in EUR: the tour in tour mode, else the sum of the round trips of the stores' distances. */
export function travelOf(ctx: Context, visited: number[]): number {
  if (ctx.tour) return tourCost({ ...ctx.tour, stores: ctx.stores }, visited, ctx.s);
  return cents(smooth(visited.reduce((t, si) => t + tripCost(ctx, ctx.stores[si]), 0)));
}

/** What a visited store adds to the way: the tour with it minus the tour without it (the detour hint). */
export const marginalTravel = (ctx: Context, visited: number[], si: number): number =>
  cents(
    travelOf(ctx, visited) -
      travelOf(
        ctx,
        visited.filter((x) => x !== si),
      ),
  );

/** The position in `subset` of the store an item is bought at (cheapest, the earlier on a tie); -1: no store of the subset has it. */
function cheapestAt(ctx: Context, subset: number[], ii: number): number {
  let pick = -1;
  subset.forEach((si, pos) => {
    const p = ctx.offers[ii][si];
    if (p && (pick < 0 || p.price < (ctx.offers[ii][subset[pick]] as NeedPrice).price - EPS)) pick = pos;
  });
  return pick;
}

/**
 * Per item that takes part in choosing the stores, the position in `subset` of the store it is bought at (-1: missing); an offer without a comparison price (choice 4) is -1 here, whatever
 * the subset has. A pinned item (#659) is bought at its store, whatever the others cost, and is -1 (missing, counted at its usual price) where that store has no price for it.
 */
export function assign(ctx: Context, subset: number[]): number[] {
  return ctx.items.map((_, ii) => {
    const pin = ctx.pin[ii];
    const pos = pin === undefined ? -1 : subset.indexOf(pin);
    if (pos >= 0) return ctx.offers[ii][pin as number] ? pos : -1;
    return ctx.noCompare[ii] ? -1 : cheapestAt(ctx, subset, ii);
  });
}

/** A part of a mixed buy for the plan. */
const partOf = (part: PricePart): PlanPart => ({
  pack: part.row.amount ?? "",
  packs: part.packs,
  price: part.price,
  ...(part.row.brand ? { brand: part.row.brand } : {}),
  ...(part.row.product ? { product: part.row.product } : {}),
  offer: isOffer(part.row),
  ...(part.row.from ? { from: part.row.from } : {}),
  ...(part.row.until ? { until: part.row.until } : {}),
  ...(part.row.earlier ? { earlier: true } : {}),
  ...(part.row.aiNo ? { aiNo: true } : {}),
  ...(part.row.substitute ? { substitute: true } : {}),
  // The deposit is the pack's own, like the price: two crates carry two deposits.
  ...(part.row.deposit !== undefined ? { deposit: cents(part.row.deposit * part.packs) } : {}),
  ...(part.row.appOnly ? { appOnly: true } : {}),
  ...(part.row.seen ? { seen: part.row.seen } : {}),
  ...(part.old ? { old: true } : {}),
});

/** The oldest day a part of a mix was seen: the line is as old as its oldest price. */
const oldestSeen = (parts: PricePart[]): string | undefined =>
  parts
    .map((x) => x.row.seen)
    .filter((d): d is string => !!d)
    .sort()[0];

/** The line of an item at a store. A mixed buy names its brands, products and flags per part, not for the line. */
export function lineOf(it: ShopItem, p: NeedPrice, index?: number): PlanLine {
  const one = p.parts ? undefined : p.row;
  const estimating = p.estimated !== undefined && p.pieces === undefined;
  // A weight turned into pieces keeps its weight: the line names the need in its own unit next to the pieces.
  const weighed = p.estimated !== undefined && p.pieces !== undefined && p.pieceGrams !== undefined;
  return {
    key: it.key,
    ...(index !== undefined ? { item: index } : {}),
    name: it.name,
    price: p.price,
    brand: one?.brand,
    label: p.row.label,
    ...(one?.product ? { product: one.product } : {}),
    ...(one?.cheaper && one.cheaper.price < p.price ? { cheaper: one.cheaper } : {}),
    ...(one?.earlier ? { earlier: true } : {}),
    ...(one?.aiNo ? { aiNo: true } : {}),
    ...(one?.substitute ? { substitute: true } : {}),
    ...(one?.deposit !== undefined ? { deposit: cents(one.deposit * (p.packs ?? 1)) } : {}),
    appOnly: p.parts ? p.parts.some((x) => x.row.appOnly) : p.row.appOnly,
    source: one?.source,
    seen: p.parts ? oldestSeen(p.parts) : p.row.seen,
    offer: p.offer,
    from: one?.from,
    until: one?.until,
    amount: p.pieces ?? it.amount,
    unit: p.pieces === undefined ? it.unit : undefined,
    ...(p.pieces !== undefined ? { estimatedAll: true } : {}),
    ...(p.pieces !== undefined && p.pieceGrams !== undefined ? { pieceGrams: p.pieceGrams } : {}),
    ...(p.bunchGrams !== undefined ? { bunchGrams: p.bunchGrams, bunches: p.bunches } : {}),
    ...(p.packs !== undefined ? { pack: p.row.amount, packs: p.packs } : {}),
    ...(it.convertedPart ? { converted: true } : {}),
    ...(p.unchecked ? { unchecked: true } : {}),
    ...(estimating || weighed ? { estimated: p.estimated } : {}),
    ...(estimating && p.estimatedUnit ? { estimatedUnit: p.estimatedUnit } : {}),
    ...(estimating && it.estimatedPieces ? { estimatedPieces: it.estimatedPieces } : {}),
    ...(p.parts ? { parts: p.parts.map(partOf) } : {}),
    old: p.old,
  };
}

/** The price of a need rests on a conversion: pieces from a weight or a weight from pieces or a density (the price carries `estimated` or `pieces`), or spoons, cups and the like in the need (`convertedPart`). */
export const needConverted = (p: NeedPrice, it: ShopItem): boolean =>
  p.estimated !== undefined || p.pieces !== undefined || !!it.convertedPart;

/** A plan with the store subset it is for (indices into the candidates) and the position in it per item (-1: missing). */
export interface Built {
  plan: ShopPlan;
  subset: number[];
  at: number[];
}

/** What a missing item counts in the ranking: its normal value, the same in every plan (P4 of 07.12.2026), undefined without any price. */
const standIn = (ctx: Context, m: MissingItem): number | undefined => ctx.normal[m.index]?.price;

/** An item no store of the plan sells, with the cheapest real price elsewhere, else the cheapest substitute. */
const missingOf = (ctx: Context, ii: number): MissingItem => {
  const real = ctx.elsewhere[ii];
  const substitute = ctx.substitute[ii];
  const counted = ctx.normal[ii];
  return {
    key: ctx.items[ii].key,
    index: ii,
    ...real,
    ...(!real && substitute ? { substitute } : {}),
    ...(counted ? { counted } : {}),
  };
};

/**
 * ADR 0016, choice 4: after the stores are chosen, an offer without a comparison price is bought at its offer price where a store of the plan has it (marked, no saving
 * claimed); else it is missing with that price as stand-in, and `noComparison` keeps it out of the coverage. Changes `at`, `lines` and `missing` in place.
 */
function addOffersWithoutComparison(
  ctx: Context,
  subset: number[],
  at: number[],
  lines: PlanLine[][],
  missing: MissingItem[],
): void {
  ctx.noCompare.forEach((no, ii) => {
    if (!no) return;
    const pos = cheapestAt(ctx, subset, ii);
    if (pos < 0) missing.push({ ...missingOf(ctx, ii), noComparison: true });
    else {
      at[ii] = pos;
      lines[pos].push({ ...lineOf(ctx.items[ii], ctx.offers[ii][subset[pos]] as NeedPrice, ii), noComparison: true });
    }
  });
  missing.sort((a, b) => a.index - b.index);
}

/** The stores of a plan with their lines; the stop is the one chosen for the set of the plan (src/shopTour.ts), so the route, the map and the link follow it. */
function storesOf(ctx: Context, subset: number[], lines: PlanLine[][], tour: Tour | undefined): PlanStore[] {
  return subset.map((si, pos) => {
    const st = ctx.stores[si];
    const pick = tour?.picks?.get(si);
    const at = pick?.at ?? st.at;
    const stop = pick?.stop ?? st.stop;
    const market = pick ? pick.priceMarket : st.priceMarket;
    const stopId = pick ? pick.id : st.stopId;
    return {
      id: st.id,
      name: st.name,
      ...(ctx.tour && at && stop ? { stop: { ...stop, at } } : {}),
      ...(ctx.tour && at && market ? { priceMarket: market } : {}),
      ...(ctx.tour && at && stopId ? { stopId } : {}),
      ...(st.chain ? { chain: st.chain } : {}),
      items: lines[pos],
      sum: cents(smooth(lines[pos].reduce((t, l) => t + l.price, 0))),
      nothingToBuy: lines[pos].length === 0 && !ctx.required.has(si),
      ...(ctx.pinOnly.has(si) ? { pinOnly: true as const } : {}),
    };
  });
}

/** One plan for a store subset (indices into the candidates); null when a store gets no item and empty stores are not allowed. */
export function buildPlan(ctx: Context, subset: number[], allowEmpty: boolean): Built | null {
  const { items, stores, offers, s } = ctx;
  const lines = subset.map((): PlanLine[] => []);
  const missing: MissingItem[] = [];
  const at = assign(ctx, subset);
  at.forEach((pos, ii) => {
    if (pos >= 0) {
      const line = lineOf(items[ii], offers[ii][subset[pos]] as NeedPrice, ii);
      lines[pos].push(line);
    } else if (!ctx.noCompare[ii]) missing.push(missingOf(ctx, ii));
  });
  // A store the user pinned an item to is visited even where that item has no price (#659).
  const held = (pos: number) => lines[pos].length > 0 || ctx.required.has(subset[pos]);
  if (!allowEmpty && subset.some((_, pos) => !held(pos))) return null;
  addOffersWithoutComparison(ctx, subset, at, lines, missing);
  const visited = subset.filter((_, pos) => held(pos));
  const tour = ctx.tour ? tourOf({ ...ctx.tour, stores }, visited) : undefined;
  const built = storesOf(ctx, subset, lines, tour);
  const planStores = tour ? inRouteOrder(built, subset, tour) : built;
  const priceSum = cents(smooth(planStores.reduce((t, p) => t + p.sum, 0)));
  const travelCost = travelOf(ctx, visited);
  const storeCost = cents(Math.max(0, visited.length - 1) * s.perStoreCost);
  const total = cents(smooth(priceSum + travelCost + storeCost));
  const ranking = cents(smooth(total + missing.reduce((t, m) => t + (standIn(ctx, m) ?? 0), 0)));
  // What the offers without a comparison price add to the number (their own lines, or their stand-ins): the choice of the stores is made without it (ADR 0016, choice 4).
  const offerPart =
    planStores.reduce((t, p) => t + p.items.filter((l) => l.noComparison).reduce((u, l) => u + l.price, 0), 0) +
    missing.filter((m) => m.noComparison).reduce((t, m) => t + (standIn(ctx, m) ?? 0), 0);
  const choice = cents(smooth(ranking - offerPart));
  const route = tour?.order.length
    ? { route: { order: tour.order.map((i) => stores[i].id), legs: tour.legs, km: tour.km } }
    : {};
  return {
    plan: {
      stores: planStores,
      ...route,
      priceSum,
      travelCost,
      storeCost,
      total,
      ranking,
      choice,
      missing,
      // Only a store the plan visits: a chosen store with nothing to buy is not on the route, so nothing is bought there (P4 of 07.12.2026).
      ...(visited.some((i) => stores[i].fullRange) ? { fullRange: true as const } : {}),
    },
    subset,
    at,
  };
}

/** The stores of a plan in route order: the ones on the tour first, then the others in the order of the set (nothing to buy last of all). */
function inRouteOrder(list: PlanStore[], subset: number[], tour: Tour): PlanStore[] {
  const rank = new Map(tour.order.map((si, i) => [si, i]));
  const keyed = list.map((p, pos) => ({
    p,
    at: rank.get(subset[pos]) ?? tour.order.length + (p.nothingToBuy ? list.length : 0) + pos,
  }));
  return keyed.sort((a, b) => a.at - b.at).map((x) => x.p);
}
