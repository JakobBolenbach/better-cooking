// What the page "Shopping plan" shows (#238, ADR 0012): the planner's result as plain data, in the order the page draws it. Names of items
// come from the list, never from the planner's keys. Money and dates stay numbers and ISO days; the page formats them. Pure, no Obsidian.
// Tested in tests/shopPlanView.test.ts.

import { otherStoresOf, pinsOf } from "./shopPlanPins";
import type { PlanInput } from "./shopPlanItems";
import { choiceId } from "./productChoices";
import { parseAmount } from "./shopAmount";
import type { PlanLine, PlanPart, PlanStore, ShopPlan, ShopResult } from "./shopPlan";
import { cents } from "./money";
import { boughtEstimates, estimatedIn, standIns, variantChoices, type VariantView } from "./shopVariants";
import { isSubstitutePrice, priceUsable, resolveSettings, type ShopSettings } from "./shopPrices";
import { referencePrices, type ReferenceView } from "./shopPlanReference";
export { lacking, nothingPriced, onlyReference, planEmpty, type PlanEmpty } from "./shopPlanEmpty";
import { routeView, type Leg, type RouteView } from "./shopPlanRoute";
import {
  amountOf,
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

export interface LineView {
  /** The planner's item this line prices (`PlanLine.item`): how the shopping list finds the line of a row. Unset for a reference line. */
  item?: number;
  /** The list's amount and name, e.g. "250 g red lentils". */
  title: string;
  price: number;
  brand?: string;
  /** For a priced pack: how many and which ("2 x 1 l"). */
  packs?: { count: number; pack: string };
  /** The list's amount, when the title shows the packs instead and the amount differs. */
  need?: string;
  /** The need in pieces was estimated at this weight ("200 g") from typical piece weights, because the store prices by weight (or g as ml through the density). */
  estimated?: string;
  /** The whole need is an estimate from spoons, cups or the like ("83 g"): shown as "you need ≈ 83 g (estimated)", `need` is left out. */
  estimatedNeed?: string;
  /** A mix of packs ("1 x 500 g + 1 x 250 g"), the largest first; each with its own product and choice. The title names them. */
  parts?: PartView[];
  /** A number of sheets ("12 Blatt") against a pack that does not say its sheets: the line is "at least one pack". */
  unchecked?: boolean;
  /** The need is the sum of weight and this many listed pieces (estimated); the need is shown with "≈" and `estimated` is left out. */
  estimatedPieces?: number;
  /** The need was priced per piece after turning weight into pieces: this many pieces, all estimated; the title shows them with "≈". */
  estimatedAll?: number;
  /** Grams of one piece behind `estimatedAll`. */
  pieceGrams?: number;
  /** Grams of one bunch behind a weight priced in bunches. */
  bunchGrams?: number;
  /** The bunches the weight on the list makes (`need` is the weight, never this count). */
  bunches?: number;
  /** The weight on the list that `estimatedAll` pieces were made from ("150 g"): `need` is this weight, never the piece count. */
  needWeight?: string;
  /** The price is the one of a general item in the price book ("Mehl" for "Weizenmehl"). */
  label?: string;
  /** The retailer's product the line priced (a fetched price). */
  product?: string;
  /** The price is a struck-through "statt" price: shown as "earlier price". */
  earlier?: boolean;
  /** The AI rated the product as a poor match: marked "AI". */
  aiNo?: boolean;
  /** A substitute product, shown as an estimate. */
  substitute?: boolean;
  /** Deposit on top of the price (EUR). */
  deposit?: number;
  /** The user's choice costs more than the cheapest usable candidate of the store: `extra` EUR more than this `product`. */
  cheaper?: { product: string; extra: number };
  /** What a click on "Not this product" and "Always this one" writes (src/productChoices.ts); `always`: the user chose it already. */
  choice?: { item: string; store: string; product: string; always: boolean };
  from?: string;
  until?: string;
  offer: boolean;
  appOnly: boolean;
  /** Day the price was seen. */
  seen?: string;
  old: boolean;
  /** A fallback price: the store has a price of its own for the item, but it is not valid today. */
  ownExpired?: boolean;
}
/** One kind of pack of a mixed buy. */
export interface PartView {
  count: number;
  pack: string;
  price: number;
  brand?: string;
  product?: string;
  choice?: LineView["choice"];
  offer: boolean;
  from?: string;
  until?: string;
  earlier?: boolean;
  aiNo?: boolean;
  substitute?: boolean;
  deposit?: number;
  appOnly?: boolean;
  seen?: string;
  old?: boolean;
}
export interface StoreView {
  name: string;
  /** Tour mode: the number on the route and the stop to drive to; a store not on the route has neither (`offRoute`). */
  n?: number;
  stop?: { name: string; address?: string };
  /** The leg from the previous stop (from home for the first). */
  leg?: Leg;
  offRoute?: boolean;
  /** The prices of the chain are those of this other market, the route goes to the stop above. */
  priceMarket?: string;
  /** For how many of the list's items the store has a usable price; only when fetched prices are in use ("prices known for 12 of 30 items"). */
  known?: { known: number; of: number };
  lines: LineView[];
  sum: number;
  nothingToBuy: boolean;
}
export interface PlanView {
  stores: StoreView[];
  /** The name of each planner item (its place in `PlanInput.items`): what a store chosen by hand is written for (#659). */
  itemNames: string[];
  /** The stores the user chose by hand for items (#659), by the item's place: the name of the store as the plan shows it. Only stores among those the planner may use; a pin to another store is not here. */
  pins: Record<number, string>;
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
  search: { counts: number; maxStores: number; minSaving: number };
  /** The plans for 1, 2, ... stores side by side (mode atMost, at least two that are worth showing, else empty); the shown one is marked. */
  variants: VariantView[];
  leftOut: string[];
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
}

/** The click targets of a line that names a fetched product. */
function choiceFor(l: PlanLine, product: string, store: string, input: PlanInput): NonNullable<LineView["choice"]> {
  const id = choiceId({ item: l.name, store, product });
  const always = input.choices.some((c) => c.choice === "yes" && choiceId(c) === id);
  return { item: l.name, store, product, always };
}

function partView(p: PlanPart, l: PlanLine, store: string, input: PlanInput): PartView {
  return {
    count: p.packs,
    pack: p.pack,
    price: p.price,
    ...(p.brand ? { brand: p.brand } : {}),
    ...(p.product ? { product: p.product, choice: choiceFor(l, p.product, store, input) } : {}),
    offer: p.offer,
    ...(p.from ? { from: p.from } : {}),
    ...(p.until ? { until: p.until } : {}),
    ...(p.earlier ? { earlier: true } : {}),
    ...(p.aiNo ? { aiNo: true } : {}),
    ...(p.substitute ? { substitute: true } : {}),
    ...(p.deposit !== undefined ? { deposit: p.deposit } : {}),
    ...(p.appOnly ? { appOnly: true } : {}),
    ...(p.seen ? { seen: p.seen } : {}),
    ...(p.old ? { old: true } : {}),
  };
}

/** The list's amount of a line whose title shows packs: never the piece count of an estimate from a weight (it names the weight instead). */
function needOf(estimate: Partial<LineView>, packed: boolean, amount: string, pack?: string): { need?: string } {
  if (estimate.estimatedAll !== undefined) return estimate.needWeight ? { need: estimate.needWeight } : {};
  // A weight priced in bunches always names its weight, also for a row per piece (no pack to show): the line says how many bunches to buy.
  if (estimate.bunches !== undefined) return amount ? { need: amount } : {};
  return packed && amount && amount !== pack && !estimate.estimatedNeed ? { need: amount } : {};
}

/** What the line says about an estimated need: pieces, a converted unit, or g against ml (see LineView). */
function estimateOf(l: PlanLine, amount: string): Partial<LineView> {
  if (l.estimatedAll && l.amount !== undefined) {
    const weight = l.pieceGrams !== undefined && l.estimated !== undefined;
    return {
      estimatedAll: l.amount,
      ...(weight ? { pieceGrams: l.pieceGrams, needWeight: amountOf({ amount: l.estimated, unit: "g" }, false) } : {}),
    };
  }
  if (l.estimated === undefined) return {};
  // A weight priced in bunches: the weight on the list is exact, only the bunches are an estimate.
  if (l.bunchGrams !== undefined && l.bunches !== undefined) return { bunches: l.bunches };
  if (l.estimatedPieces) return { estimatedPieces: l.estimatedPieces };
  const text = amountOf({ amount: l.estimated, unit: l.estimatedUnit ?? "g" }, true);
  return text === amount ? { estimatedNeed: text } : { estimated: text };
}

export function lineView(l: PlanLine, store: string, input: PlanInput): LineView {
  // A pack of one piece ("per piece", "1 Stück") is no pack to show: the amount says it.
  const pack = l.pack ? parseAmount(l.pack) : null;
  const packs =
    l.packs !== undefined && l.pack && pack && !(pack.size === 1 && !pack.unit)
      ? { count: l.packs, pack: l.pack }
      : undefined;
  const parts = l.parts?.map((p) => partView(p, l, store, input));
  const merged = l.estimated !== undefined && !!l.estimatedPieces;
  const plain = amountOf(l, !!l.converted);
  const estimate = estimateOf(l, plain);
  // Spoons, cups and the like are estimates themselves: "≈ 30 ml".
  const amount = merged || l.estimatedAll || l.converted || estimate.estimatedNeed ? `≈ ${plain}` : plain;
  const packText = parts
    ? parts.map((p) => `${p.count} × ${p.pack}`).join(" + ")
    : packs
      ? `${packs.count} × ${packs.pack}`
      : "";
  return {
    ...(l.item !== undefined ? { item: l.item } : {}),
    title: packText ? `${packText} ${l.name}` : `${amount ? `${amount} ` : ""}${l.name}`,
    price: l.price,
    ...(l.brand ? { brand: l.brand } : {}),
    ...(packs ? { packs } : {}),
    ...(parts ? { parts } : {}),
    ...needOf(estimate, !!(packs || parts), amount, packs?.pack),
    ...estimate,
    ...(l.bunchGrams !== undefined ? { bunchGrams: l.bunchGrams } : {}),
    ...(l.unchecked ? { unchecked: true } : {}),
    ...(l.label ? { label: l.label } : {}),
    ...(l.product ? { product: l.product, choice: choiceFor(l, l.product, store, input) } : {}),
    ...(l.cheaper && l.cheaper.price < l.price - 0.004
      ? { cheaper: { product: l.cheaper.product, extra: Math.round((l.price - l.cheaper.price) * 100) / 100 } }
      : {}),
    ...(l.earlier ? { earlier: true } : {}),
    ...(l.aiNo ? { aiNo: true } : {}),
    ...(l.substitute ? { substitute: true } : {}),
    ...(l.deposit !== undefined ? { deposit: l.deposit } : {}),
    ...(l.from ? { from: l.from } : {}),
    ...(l.until ? { until: l.until } : {}),
    offer: l.offer,
    appOnly: !!l.appOnly,
    ...(l.seen ? { seen: l.seen } : {}),
    old: l.old,
  };
}

/** A fallback line (a general item's price) in a store whose own price for the item is not valid today. */
function ownExpired(l: PlanLine, storeId: string, input: PlanInput, today: string): { ownExpired?: true } {
  if (!l.label) return {};
  const own = input.prices.filter((r) => r.item === l.key && r.store === storeId && !r.fallback);
  return own.length > 0 && own.every((r) => !priceUsable(r, today)) ? { ownExpired: true } : {};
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
function storeStop(st: PlanStore, route: RouteView | null): Partial<StoreView> {
  if (!route) return {};
  const on = route.stops.find((x) => x.id === st.id);
  if (on) return { n: on.n, stop: { name: on.name, ...(on.address ? { address: on.address } : {}) }, leg: on.leg };
  return st.nothingToBuy ? {} : { offRoute: true };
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

/** The result for the page; null without a plan (no items). */
export function planView(result: ShopResult, input: PlanInput, req: ViewRequest): PlanView | null {
  const plan = result.best;
  if (!plan) return null;
  const s = resolveSettings(req.settings);
  const prices = priceLookup(input, s, req);
  const route = result.tour ? routeView(plan, input.home, input.homeText, result.offRoute) : null;
  const refs = referencePrices(plan.missing, input.items, input.reference ?? [], s, req.today);
  const refLines = [...refs.values()];
  const variants = variantChoices(result.byStoreCount, plan);
  const buttons = variants.length > 0;
  // The usual price is named only where the total counts it: in a plan with a full-range store, or beside the buttons (P4 of 07.12.2026).
  const missing = missingViews(plan, input, req.today, s, refs).map(({ usual, ...m }) =>
    usual !== undefined && (plan.fullRange || buttons) ? { ...m, usual } : m,
  );
  const sources = sourcesView(input, missing, req.today, req.reference);
  return {
    itemNames: input.items.map((it) => it.name),
    pins: pinsOf(input.items, input.stores),
    otherStores: otherStoresOf(input.stores, plan.stores),
    stores: plan.stores.map((st) => ({
      name: st.name,
      ...storeStop(st, route),
      ...known(st.id, input, prices),
      ...marketOf(st, input, result.tour),
      lines: st.items.map((l) => ({ ...lineView(l, st.name, input), ...ownExpired(l, st.id, input, req.today) })),
      sum: st.sum,
      nothingToBuy: st.nothingToBuy,
    })),
    route,
    offRoute: result.offRoute,
    offRouteHand: result.offRoute.filter((name) =>
      input.stores.some((x) => x.name === name && typeof x.km === "number" && Number.isFinite(x.km) && x.km >= 0),
    ),
    reference: refLines.length
      ? {
          items: refLines.map((r) => ({ chain: r.chain, line: lineView(r.line, r.chain, input) })),
        }
      : null,
    missing,
    ...(sources ? { sources } : {}),
    priceSum: plan.priceSum,
    ...totalsOf(plan, missing, refLines.length, buttons),
    travelCost: plan.travelCost,
    storeCost: plan.storeCost,
    travelCounted: result.travelCounted,
    noDistance: result.noDistance,
    withDistance: result.withDistance,
    hints: result.hints.map((h) => hintView(h, input, prices)),
    variants,
    search: { counts: result.byStoreCount.length, maxStores: s.maxStores, minSaving: s.minSaving },
    leftOut: result.leftOut,
    invalidToday: result.warnings.some((w) => w.kind === "invalidToday"),
    damaged: storesWith(input, (f) => f.state === "damaged"),
    searchFailed: input.searchFailed ?? [],
  };
}
