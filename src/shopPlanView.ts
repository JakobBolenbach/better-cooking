// What the page "Shopping plan" shows (#238, ADR 0012): the planner's result as plain data, in the order the page draws it. Names of items
// come from the list, never from the planner's keys. Money and dates stay numbers and ISO days; the page formats them. Pure, no Obsidian.
// Tested in tests/shopPlanView.test.ts.

import { otherStoresOf, pinsOf } from "./shopPlanPins";
import { choiceView, withoutChoices, type ChoiceView } from "./shopPlanChoice";
import { lineView, ownExpired, type LineView } from "./shopPlanLineView";
export { lineView, type LineView, type PartView } from "./shopPlanLineView";
import type { PlanInput } from "./shopPlanItems";
import type { PlanStore, ShopPlan, ShopResult } from "./shopPlan";
import { cents } from "./money";
import { boughtEstimates, estimatedIn, standIns, variantChoices, type VariantView } from "./shopVariants";
import { isSubstitutePrice, resolveSettings, type ShopSettings } from "./shopPrices";
import { referencePrices, type ReferenceView } from "./shopPlanReference";
import { ownYesFor, storePricesOf, type StorePrice } from "./shopPlanStorePrices";
export { lacking, nothingPriced, onlyReference, planEmpty, type PlanEmpty } from "./shopPlanEmpty";
import { routeView, type Leg, type RouteView } from "./shopPlanRoute";
import {
  hintView,
  missingViews,
  priceLookup,
  sourcesView,
  type MissingView,
  type HintView,
  type Prices,
  type ReferenceFlags,
  type SourcesView,
} from "./shopPlanMissing";
import { ownValue } from "./ownKeys";
export type { HintView, MissingView, MissingWhy, ReferenceHint, SourcesView } from "./shopPlanMissing";

export interface StoreView {
  name: string;
  /** Mode "Only these stores": the user did not tick this store, it is visited only for the items he chose to buy here by hand (#659). */
  pinOnly?: true;
  /** Tour mode: the number on the route and the stop to drive to; a store not on the route has neither (`offRoute`). */
  n?: number;
  stop?: { name: string; address?: string };
  /** The leg from the previous stop (from home for the first). */
  leg?: Leg;
  offRoute?: boolean;
  /** The chain of a store that is off the route (`chain.id`; unset for a hand-only store): where "Fix it" leads on the Stores page (#660). */
  chain?: string;
  /** The prices of the chain are those of this other market, the route goes to the stop above. */
  priceMarket?: string;
  /** For how many of the list's items the store has a usable price; only when fetched prices are in use ("prices known for 12 of 30 items"). */
  known?: { known: number; of: number };
  lines: LineView[];
  sum: number;
  nothingToBuy: boolean;
  /** The store is of a full-range chain (it sells the usual items, ADR 0016 P4): where an item without a price is most likely to be found. */
  fullRange?: true;
}
export interface PlanView {
  stores: StoreView[];
  /** The name of each planner item (its place in `PlanInput.items`): what a store chosen by hand is written for (#659). */
  itemNames: string[];
  /** The stores the user chose by hand for items (#659), by the item's place: the name of the store as the plan shows it. Only stores among those the planner may use; a pin to another store is not here. */
  pins: Record<number, string>;
  /** Why stores are in the plan because of a choice by hand, what that costs in way, and the choices that do not take effect (#690); unset when there is nothing to say. */
  choice?: ChoiceView;
  /** The usable price of each item at each used store, by the item's place (src/shopPlanStorePrices.ts): what "Buy at" shows beside the stores. */
  storePrices: Record<number, Record<string, StorePrice>>;
  /** The used stores the plan does not visit, in the order of the Stores note: what "Buy at" offers after the stops of the plan. */
  otherStores: string[];
  priceSum: number;
  /** What the plan buys plus travel and store costs. */
  total: number;
  /** The number the page shows as the total: with variant buttons the number of the pressed button (the one that orders the variants and "spart" is made of), else `total` plus the estimate. */
  shown: number;
  /** The part of `shown` that is an estimate ("davon geschätzt"): a reference price, or a substitute product's price whether the plan buys the item or only counts it; never a real price. The total names it, and the button of each variant names its own. */
  estimated: number;
  /** The part of `estimated` that the plan buys at an estimated price (inside `priceSum`); the rest of `estimated` is inside what `shown` holds for the items the plan does not buy (#647: "of which estimated" is no longer one number over two lines). */
  boughtEstimated: number;
  /** The part of `shown` that is a real price of a store outside this plan ("davon nicht in diesem Plan"): only beside variant buttons (without them such an item stays out of `shown`), else 0. */
  elsewhere: number;
  /** How many items the plan does not buy that `shown` leaves out, listed or not (a real price of another store without buttons, or no price at all). */
  missingLeftOut: number;
  /** A store of the plan is of a full-range chain: the items not priced there are bought there at a price not known (P4 of 07.12.2026), the page says so. */
  fullRange?: true;
  travelCost: number;
  storeCost: number;
  travelCounted: boolean;
  /** Stores without distance, when travel is not counted. */
  noDistance: string[];
  withDistance: number;
  missing: MissingView[];
  /** What was searched per chain and the hint for reference prices, once above "Not in this plan"; only when an item has no price anywhere. */
  sources?: SourcesView;
  hints: HintView[];
  /** What the search tried (#647): the number of store counts it made a plan for (fewer than `maxStores` means there are no more stores to add), the user's limit and the minimum saving per extra store, so the page can say why there is nothing to compare. */
  search: {
    counts: number;
    maxStores: number;
    minSaving: number;
    cut: boolean;
    candidates: number;
    priced: string[];
    offerOnly: string[];
  };
  /** The plans for 1, 2, ... stores side by side (mode atMost, at least two that are worth showing, else empty); the shown one is marked. */
  variants: VariantView[];
  invalidToday: boolean;
  /** Stores whose fetched-prices note is damaged (ignored until the next fetch). That the offers are from a past week is the fetch bar's line. */
  damaged: string[];
  /** Chains whose store search failed and that the region rule excludes: not planned, only reference prices ("search failed"). */
  searchFailed: string[];
  /** Stores of the plan that are not on the route (tour mode; named even when no store has a position and so there is no route). */
  offRoute: string[];
  /** Those of `offRoute` that have a hand `- Distance:` line: their way there and back is counted (src/shopTour.ts), the note says so. */
  offRouteHand: string[];
  /** The tour of the plan with its legs, the map's stops and the link's stops; null without a place or without a store with a position (src/shopPlanRoute.ts). */
  route: RouteView | null;
  /** Reference prices for the items no chain of the plan prices (D9); null when there are none. */
  reference: ReferenceView<LineView> | null;
}

/** What the view needs besides the result: today and the settings the plan was made with. */
export interface ViewRequest {
  today: string;
  settings?: Partial<ShopSettings>;
  /** The setting "Fetch reference prices" and this device's answer; unset: the plan gives no hint for reference prices. */
  reference?: ReferenceFlags;
  /** The mode and the chosen stores of the plan: which stores' real prices beat a substitute (see usablePrices). */
  mode?: "chosen" | "atMost";
  chosen?: string[];
  /** The plan the planner makes without the choices by hand (src/shopPlanChoice.ts), for the same request: what "because of the choice" is measured against. */
  without?: ShopResult;
  /** The comparison run was cut by the budget of evaluations: its tour is not trustworthy, so the page names neither km nor euro (src/shopPlanChoice.ts). */
  cut?: true;
}

/** Names of the stores whose fetched-prices note is in the given state. */
const storesWith = (input: PlanInput, test: (f: PlanInput["fetched"][string]) => boolean): string[] =>
  input.stores
    .filter((st) => {
      const f = ownValue(input.fetched, st.id);
      return f !== undefined && test(f);
    })
    .map((st) => st.name);

/** For how many items a store has a usable price today (only when some store has a fetched-prices note). */
function known(id: string, input: PlanInput, prices: Prices): { known?: StoreView["known"] } {
  if (Object.keys(input.fetched).length === 0) return {};
  // A substitute product is an estimate (ADR 0016, A2): it never counts as a price that is known.
  const n = input.items.filter((it) => {
    const p = prices(it).get(id);
    return p !== undefined && !isSubstitutePrice(p);
  }).length;
  return { known: { known: n, of: input.items.length } };
}

/** The market the chain's prices are from, when the route goes to a different stop of it: the one chosen for this plan (a plan without a tour takes the chain's own). */
const marketOf = (st: PlanStore, input: PlanInput, tour: boolean): { priceMarket?: string } => {
  const m = tour ? st.priceMarket : input.stores.find((s) => s.id === st.id)?.priceMarket;
  return m ? { priceMarket: m } : {};
};

/** The number, stop and leg of a store on the route, or the mark of a store that is not on it (tour mode only). */
function storeStop(st: PlanStore, route: RouteView | null, input: PlanInput): Partial<StoreView> {
  if (!route) return {};
  const on = route.stops.find((x) => x.id === st.id);
  if (on) return { n: on.n, stop: { name: on.name, ...(on.address ? { address: on.address } : {}) }, leg: on.leg };
  if (st.nothingToBuy) return {};
  const chain = input.stores.find((s) => s.id === st.id)?.chain;
  return { offRoute: true, ...(chain ? { chain } : {}) };
}

/**
 * The total and its parts. Beside variant buttons the number of the pressed button (the ranking, which counts every item that has a price somewhere); without them there is
 * nothing to compare, and a price of a store the plan does not use stays out, a converted one too (it is not in "davon geschätzt" either), but an item a full-range store of
 * the plan sells at a price not known counts at its usual price (P4 of 07.12.2026). `missingLeftOut` is what the shown number leaves out.
 */
function totalsOf(
  plan: ShopPlan,
  missing: MissingView[],
  refCount: number,
  buttons: boolean,
): Pick<PlanView, "total" | "shown" | "estimated" | "boughtEstimated" | "elsewhere" | "missingLeftOut" | "fullRange"> {
  const standIn = standIns(plan);
  const counted =
    refCount + missing.filter((m) => m.usual !== undefined || (buttons && m.elsewhere) || m.substitute).length;
  return {
    total: plan.total,
    shown: buttons ? plan.ranking : cents(plan.total + standIn.estimated - standIn.convertedElsewhere),
    estimated: cents(estimatedIn(plan) - (buttons ? 0 : standIn.convertedElsewhere)),
    boughtEstimated: boughtEstimates(plan),
    elsewhere: buttons ? standIn.elsewhere : 0,
    missingLeftOut: missing.length + refCount - counted,
    ...(plan.fullRange ? { fullRange: true as const } : {}),
  };
}

/** What `storeView` needs besides the store: the input, the price lookup, the route of the plan and whether it is a tour, and today. */
interface StoreCtx {
  input: PlanInput;
  prices: Prices;
  route: RouteView | null;
  tour: boolean;
  today: string;
}

/** One store of the plan for the page: its stop, the lines with their marks (expired own price, the user's own `yes`), the sum and the flags. */
function storeView(st: PlanStore, c: StoreCtx): StoreView {
  const { input } = c;
  return {
    name: st.name,
    ...storeStop(st, c.route, input),
    ...known(st.id, input, c.prices),
    ...marketOf(st, input, c.tour),
    lines: st.items.map((l) => ({
      ...lineView(l),
      ...ownExpired(l, st.id, input, c.today),
      ...(ownYesFor(input, l, st.name) ? { ownChoice: true as const } : {}),
    })),
    sum: st.sum,
    nothingToBuy: st.nothingToBuy,
    ...(input.stores.find((s) => s.id === st.id)?.fullRange ? { fullRange: true as const } : {}),
    ...(st.pinOnly ? { pinOnly: true as const } : {}),
  };
}

/** What the total of a result is made of: its reference prices, variants and the items it does not buy. The one reading for the plan shown and for the plan without the choices by hand (#690). */
function totalParts(result: ShopResult, plan: ShopPlan, input: PlanInput, req: ViewRequest, s: ShopSettings) {
  const refs = referencePrices(plan.missing, input.items, input.reference ?? [], s, req.today);
  const refLines = [...refs.values()];
  const variants = variantChoices(result.byStoreCount, plan);
  const buttons = variants.length > 0;
  // The usual price is named only where the total counts it: in a plan with a full-range store, or beside the buttons (P4 of 07.12.2026).
  const missing = missingViews(plan, input, req.today, s, refs).map(({ usual, ...m }) =>
    usual !== undefined && (plan.fullRange || buttons) ? { ...m, usual } : m,
  );
  return { refLines, variants, buttons, missing, totals: totalsOf(plan, missing, refLines.length, buttons) };
}

/** The result for the page; null without a plan (no items). */
export function planView(result: ShopResult, input: PlanInput, req: ViewRequest): PlanView | null {
  const plan = result.best;
  if (!plan) return null;
  const s = resolveSettings(req.settings);
  const prices = priceLookup(input, s, req);
  const route = result.tour ? routeView(plan, input.home, input.homeText, result.offRoute) : null;
  const { refLines, variants, missing, totals } = totalParts(result, plan, input, req, s);
  const sources = sourcesView(input, missing, req.today, req.reference);
  const pins = pinsOf(input.items, input.stores);
  // The number on top without the choices by hand: the same function builds it for both plans.
  const free = req.without?.best && withoutChoices(input);
  const without =
    req.without?.best && free ? totalParts(req.without, req.without.best, free, req, s).totals.shown : undefined;
  const choice = choiceView({
    plan,
    input,
    pins,
    route,
    shown: totals.shown,
    ...(req.without ? { without: req.without } : {}),
    ...(without !== undefined ? { shownWithout: without } : {}),
    ...(req.cut ? { cut: true } : {}),
  });
  return {
    itemNames: input.items.map((it) => it.name),
    pins,
    ...(choice ? { choice } : {}),
    storePrices: storePricesOf(input, prices),
    otherStores: otherStoresOf(input.stores, plan.stores),
    stores: plan.stores.map((st) => storeView(st, { input, prices, route, tour: result.tour, today: req.today })),
    route,
    offRoute: result.offRoute,
    offRouteHand: result.offRoute.filter((name) =>
      input.stores.some((x) => x.name === name && typeof x.km === "number" && Number.isFinite(x.km) && x.km >= 0),
    ),
    reference: refLines.length
      ? {
          items: refLines.map((r) => ({ chain: r.chain, line: lineView(r.line) })),
        }
      : null,
    missing,
    ...(sources ? { sources } : {}),
    priceSum: plan.priceSum,
    ...totals,
    travelCost: plan.travelCost,
    storeCost: plan.storeCost,
    travelCounted: result.travelCounted,
    noDistance: result.noDistance,
    withDistance: result.withDistance,
    hints: result.hints.map((h) => hintView(h, input, prices)),
    variants,
    search: {
      counts: result.byStoreCount.length,
      maxStores: s.maxStores,
      minSaving: s.minSaving,
      candidates: result.candidates,
      priced: result.priced,
      offerOnly: result.offerOnly,
      cut: result.cut,
    },
    invalidToday: result.warnings.some((w) => w.kind === "invalidToday"),
    damaged: storesWith(input, (f) => f.state === "damaged"),
    searchFailed: input.searchFailed ?? [],
  };
}
