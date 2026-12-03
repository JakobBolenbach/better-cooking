// What the page "Shopping plan" shows (#238, ADR 0012): the planner's result as plain data, in the order the page draws it. Names of items
// come from the list, never from the planner's keys. Money and dates stay numbers and ISO days; the page formats them. Pure, no Obsidian.
// Tested in tests/shopPlanView.test.ts.

import { language } from "./i18n";
import { amountKind, type PlanInput } from "./shopPlanItems";
import { choiceId } from "./productChoices";
import { parseAmount } from "./shopAmount";
import type { PlanLine, PlanPart, PlanStore, ShopHint, ShopItem, ShopPlan, ShopResult } from "./shopPlan";
import {
  priceUsable,
  resolveSettings,
  realScope,
  rowFits,
  usablePrices,
  type PriceRow,
  type ShopSettings,
} from "./shopPrices";
import { amountText } from "./shopping";
import { referencePrices, referenceSum, type ReferenceView } from "./shopPlanReference";
export { lacking, nothingPriced, onlyReference, planEmpty, type PlanEmpty } from "./shopPlanEmpty";
import { routeView, type Leg, type RouteView } from "./shopPlanRoute";

export interface LineView {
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
/** Why an item has no price in any store: no price row, only offers that are not valid, or prices that do not fit the amount. */
export type MissingWhy =
  | { kind: "none" }
  | { kind: "expired" }
  | { kind: "appOnly" }
  | { kind: "unit"; have: string[]; need: string; needText: string };
export interface MissingView {
  name: string;
  /** Cheapest store and price elsewhere, when one sells it. */
  elsewhere?: { store: string; price: number };
  /** Only without `elsewhere`. */
  why?: MissingWhy;
}
export interface HintView {
  store: string;
  items: string[];
  saves?: number;
  costs: number;
  /** Another store that sells all these items (only for a hint without `saves`). */
  alsoAt?: string;
}
export interface PlanView {
  stores: StoreView[];
  priceSum: number;
  total: number;
  travelCost: number;
  storeCost: number;
  travelCounted: boolean;
  /** Stores without distance, when travel is not counted. */
  noDistance: string[];
  withDistance: number;
  missing: MissingView[];
  hints: HintView[];
  /** What one more store saves (atMost), or null. */
  extraStoreSaving: number | null;
  coversMissing: number;
  leftOut: string[];
  noPrices: string[];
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
  /** The mode and the chosen stores of the plan: which stores' real prices beat a substitute (see usablePrices). */
  mode?: "chosen" | "atMost";
  chosen?: string[];
}

/** The amount as text; an estimate below one gram is "1 g", not "500 mg" (a pinch is no exact weight). */
function amountOf(it: { amount?: number; unit?: string }, estimate = false): string {
  if (it.amount === undefined) return "";
  return estimate && it.unit === "g" && it.amount < 1
    ? amountText(1, "g", language())
    : amountText(it.amount, it.unit, language());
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

/** What the line says about an estimated need: pieces, a converted unit, or g against ml (see LineView). */
function estimateOf(l: PlanLine, amount: string): Partial<LineView> {
  if (l.estimatedAll && l.amount !== undefined) return { estimatedAll: l.amount };
  if (l.estimated === undefined) return {};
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
    title: packText ? `${packText} ${l.name}` : `${amount ? `${amount} ` : ""}${l.name}`,
    price: l.price,
    ...(l.brand ? { brand: l.brand } : {}),
    ...(packs ? { packs } : {}),
    ...(parts ? { parts } : {}),
    ...((packs || parts) && amount && amount !== packs?.pack && !estimate.estimatedNeed ? { need: amount } : {}),
    ...estimate,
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

/** What the prices of an item are priced by, as kinds ("weight", "count", ...), for the rows that are valid today. */
function haveKinds(rows: PriceRow[], packOnly: boolean): string[] {
  const kinds = rows.map((r) => {
    const pack = r.amount?.trim() ? parseAmount(r.amount) : null;
    if (pack?.loose && packOnly) return "loose";
    return pack ? amountKind(pack.size, pack.unit) : "unreadable";
  });
  return [...new Set(kinds)];
}

function whyMissing(it: ShopItem, input: PlanInput, today: string, s: ShopSettings): MissingWhy {
  const rows = input.prices.filter((r) => rowFits(it, r) && !r.fallback);
  if (rows.length === 0) return { kind: "none" };
  const dated = rows.filter((r) => priceUsable(r, today));
  if (dated.length === 0) return { kind: "expired" };
  const valid = dated.filter((r) => s.includeAppOnly || !r.appOnly);
  if (valid.length === 0) return { kind: "appOnly" };
  return {
    kind: "unit",
    have: haveKinds(valid, !!it.packOnly),
    need: amountKind(it.amount, it.unit),
    needText: amountOf(it),
  };
}

/** The missing items with the list's name; the planner says which item each one is. */
function missingViews(
  plan: ShopPlan,
  input: PlanInput,
  req: ViewRequest,
  s: ShopSettings,
  priced: ReadonlyMap<number, unknown>,
): MissingView[] {
  return plan.missing
    .filter((m) => !priced.has(m.index))
    .map((m) => {
      const it = input.items[m.index] ?? { key: m.key, name: m.key };
      const elsewhere = m.store !== undefined && m.price !== undefined ? { store: m.store, price: m.price } : undefined;
      return { name: it.name, ...(elsewhere ? { elsewhere } : { why: whyMissing(it, input, req.today, s) }) };
    });
}

/** The usable prices of an item per store, computed once per item for the whole view (the cover search is not free). */
type Prices = (it: ShopItem) => ReturnType<typeof usablePrices>;
function priceLookup(input: PlanInput, s: ShopSettings, req: ViewRequest): Prices {
  const scope = realScope(input.stores, req);
  const cache = new Map<ShopItem, ReturnType<typeof usablePrices>>();
  return (it) => {
    const known = cache.get(it) ?? usablePrices(it, input.prices, s, req.today, scope);
    cache.set(it, known);
    return known;
  };
}

/** Another store that sells every item of a detour, the cheapest of them. */
function alsoAt(h: ShopHint, input: PlanInput, prices: Prices): string | undefined {
  const items = h.items.flatMap((k) => input.items.filter((i) => i.key === k));
  let best: { name: string; sum: number } | undefined;
  for (const st of input.stores) {
    if (st.name === h.store) continue;
    const sums = items.map((it) => prices(it).get(st.id)?.price);
    if (sums.some((p) => p === undefined)) continue;
    const sum = sums.reduce<number>((t, p) => t + (p ?? 0), 0);
    if (!best || sum < best.sum) best = { name: st.name, sum };
  }
  return best?.name;
}

function hintView(h: ShopHint, input: PlanInput, prices: Prices): HintView {
  const names = h.items.map((k) => input.items.find((i) => i.key === k)?.name ?? k);
  const also = h.saves === undefined ? alsoAt(h, input, prices) : undefined;
  return {
    store: h.store,
    items: names,
    ...(h.saves !== undefined ? { saves: h.saves } : {}),
    costs: h.costs,
    ...(also ? { alsoAt: also } : {}),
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
  input.stores.filter((st) => input.fetched[st.id] && test(input.fetched[st.id])).map((st) => st.name);

/** For how many items a store has a usable price today (only when some store has a fetched-prices note). */
function known(id: string, input: PlanInput, prices: Prices): { known?: StoreView["known"] } {
  if (Object.keys(input.fetched).length === 0) return {};
  const n = input.items.filter((it) => prices(it).has(id)).length;
  return { known: { known: n, of: input.items.length } };
}

/** The market the chain's prices are from, when the route goes to a different stop of it. */
const marketOf = (id: string, input: PlanInput): { priceMarket?: string } => {
  const m = input.stores.find((s) => s.id === id)?.priceMarket;
  return m ? { priceMarket: m } : {};
};

/** The number, stop and leg of a store on the route, or the mark of a store that is not on it (tour mode only). */
function storeStop(st: PlanStore, route: RouteView | null): Partial<StoreView> {
  if (!route) return {};
  const on = route.stops.find((x) => x.id === st.id);
  if (on) return { n: on.n, stop: { name: on.name, ...(on.address ? { address: on.address } : {}) }, leg: on.leg };
  return st.nothingToBuy ? {} : { offRoute: true };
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
  return {
    stores: plan.stores.map((st) => ({
      name: st.name,
      ...storeStop(st, route),
      ...known(st.id, input, prices),
      ...marketOf(st.id, input),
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
          sum: referenceSum(refLines.map((r) => r.line)),
        }
      : null,
    missing: missingViews(plan, input, req, s, refs),
    priceSum: plan.priceSum,
    total: plan.total,
    travelCost: plan.travelCost,
    storeCost: plan.storeCost,
    travelCounted: result.travelCounted,
    noDistance: result.noDistance,
    withDistance: result.withDistance,
    hints: result.hints.map((h) => hintView(h, input, prices)),
    extraStoreSaving: result.extraStoreSaving,
    coversMissing: result.coversMissing,
    leftOut: result.leftOut,
    noPrices: result.noPrices,
    invalidToday: result.warnings.some((w) => w.kind === "invalidToday"),
    damaged: storesWith(input, (f) => f.state === "damaged"),
    searchFailed: input.searchFailed ?? [],
  };
}
