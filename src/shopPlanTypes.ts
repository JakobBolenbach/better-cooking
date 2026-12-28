// Types of the shopping plan (issue #238, ADR 0012): items, stores, the request and the result. Used by src/shopPlan.ts and
// src/shopPlanBuild.ts. Money is EUR, rounded to cents.

import type { LatLng } from "./geo";
import type { PriceSource, ShopSettings } from "./shopPrices";
import type { TourBudget } from "./shopTour";

export interface ShopItem {
  /** Generic name as ingredientKey reads it, the same key as in the prices. */
  key: string;
  name: string;
  brand?: string;
  /** Needed amount and unit: the planner prices it from the price book rows (src/shopAmount.ts); none: one pack. */
  amount?: number;
  unit?: string;
  /** The amount comes from a container ("2 Dosen"): only pack prices fit, never loose goods. */
  packOnly?: boolean;
  /** The packet unit of a line "1 Päckchen Hefe" (the dry bag): the amount is converted to grams, this tells the matching it is no fresh cube. */
  packet?: string;
  /** The container the need was written in ("Dosen", "Glas"): it tells the matching the aisle ("Dose" is tinned). Only with `packOnly`. */
  container?: string;
  /** Grams of `amount` that come from pieces of the same ingredient through typical piece weights (src/pieceWeights.ts). */
  estimatedPart?: number;
  /** The number of those pieces: a store that prices by piece gets the need back in pieces. */
  estimatedPieces?: number;
  /** Part of `amount` (in `unit`) that is converted from spoons, cups, pinches or between g and ml (src/unitConversion.ts): an estimate. */
  convertedPart?: number;
  /** The store the user chose by hand for this item (#659), as the Stores note names it: the item is bought there, that store is part of every plan, and the sum counts the item with its price there (else as an item without a price). Set by src/shopPlanItems.ts, never by the list. */
  pin?: string;
  /** The open lines of the list (their order among the open lines) this item is made of: the shopping list finds the plan's line of a row with it (src/shoppingByStore.ts). Not read by the planner. */
  from?: number[];
}
/** One stop of a chain the route may go to (ADR 0012 D8, #611): the plan picks among them per set of stores, so the tour of the set is the shortest. */
export interface StopChoice {
  at: LatLng;
  stop: { name: string; address?: string };
  /** The stop's own market id (ADR 0012 D1, #628), set only when it has one: the next fetch asks this market when the plan visits the stop. */
  id?: string;
  /** The prices are of this other market (its name), not of this stop. */
  priceMarket?: string;
  /** This stop is the price market of its chain (D1): at a tie of two tours the one with more of them wins. */
  market?: true;
}
export interface ShopStore {
  id: string;
  name: string;
  /** One-way distance in km; 0 is a valid distance; unknown: leave out (never 0). With `at` it is ignored; without home it is the only distance. */
  km?: number;
  /** The stop the chain drives to: its position (a store without it is "not on the route"), its names for the plan and the link. */
  at?: LatLng;
  stop?: { name: string; address?: string };
  /** The market id of `stop` when it has the chain's own one (#628). */
  stopId?: string;
  /** The id of the chain the store stands for (`chain.id`), absent for a hand-only store: what the stop id belongs to. */
  chain?: string;
  /** Every used stop of the chain that has a position, in table order (at least two, else none): the tour of a set of stores chooses among them, pruned exactly (src/shopStopChoice.ts). `at`, `stop` and `priceMarket` are the nearest one, for a set that has no choice. */
  stops?: StopChoice[];
  /** The prices of the chain are those of this other market (its name), not of the stop the route goes to (ADR 0012 D8): the plan says so. */
  priceMarket?: string;
  /** The store is of a full-range chain (`ChainSource.fullRange`): it sells the usual items even where their price is not known (ADR 0016, P4 of 07.12.2026). */
  fullRange?: true;
}
export interface PlanRequest {
  /** Today as ISO date (YYYY-MM-DD), passed in so the planner never reads the clock. */
  today: string;
  mode: "chosen" | "atMost";
  /** Mode "chosen": the ids of the stores to use. */
  chosen?: string[];
  settings?: Partial<ShopSettings>;
  /** A reference price (ADR 0012 D9) per item index: the stand-in in the ranking of a missing item no candidate sells at a real price, counted in the number of the page (the shown total), never in the plan's own `total` or in the coverage. */
  estimate?: (index: number) => number | undefined;
  /** The place (2 decimals): with it the travel of a set is its tour (src/shopTour.ts); without it the stores' one-way `km` count as before. */
  home?: LatLng;
  /** Mode "atMost": the number of stores of the variant to show as the plan (src/shopVariants.ts); one that is not offered is ignored and the best one is shown. */
  storeCount?: number;
  /** The evaluations left for the tours of a run (src/shopStopChoice.ts `PLAN_EVALUATIONS`); unset: the run has its own. Two runs of one page (the plan and the plan without the choices by hand, #690) share one. The tour cache is not shared: it is keyed by the places of the stores in the run's own list. */
  budget?: TourBudget;
}

export interface PlanLine {
  key: string;
  /** The item's place in the list given to the planner (`MissingItem.index` is the same number): the identity of the line for the shopping list, which has several items of one key (a can and loose goods). */
  item?: number;
  name: string;
  price: number;
  brand?: string;
  label?: string;
  /** The retailer's product this line priced (a fetched price). */
  product?: string;
  /** The user's choice costs more than the cheapest usable candidate of the store: that candidate's product and price for the need. */
  cheaper?: { product: string; price: number };
  /** The price is a struck-through "statt" price kept as a regular price. */
  earlier?: boolean;
  /** An offer that has no comparison price (no regular price, no estimate; ADR 0016, choice 4): it took no part in choosing the stores and claims no saving. */
  noComparison?: boolean;
  /** The AI rated the product as a poor match; it is the only one that could be priced. */
  aiNo?: boolean;
  /** The product is a substitute (src/productSubstitute.ts): "Ersatz: <product>, geschätzt". */
  substitute?: boolean;
  /** Deposit on top of the price, for all the packs of the line (the row's deposit times `packs`); shown, never compared. */
  deposit?: number;
  appOnly?: boolean;
  source?: PriceSource;
  /** Day the price was seen. */
  seen?: string;
  /** The price is an offer (from/until set); `from` is its first day, `until` its last. */
  offer: boolean;
  from?: string;
  until?: string;
  /** What the list needs (as given with the item) and, for a priced pack, the pack's amount and how many packs: "2 x 1 l". */
  amount?: number;
  unit?: string;
  pack?: string;
  packs?: number;
  /** The need in grams (in `estimatedUnit` when set), estimated: pieces through typical piece weights, spoons and cups through the conversion table, g against ml through the density. */
  estimated?: number;
  estimatedUnit?: "ml";
  /** The amount is (partly) converted from spoons, cups, pinches or between g and ml: an estimate itself, shown with "≈". */
  converted?: boolean;
  /** The need joins listed pieces (`estimatedPieces`) and weight: the amount is the sum, the pieces are the estimated part. */
  estimatedPieces?: number;
  /** A merged need priced per piece: `amount` is the number of pieces priced (no unit), all of them estimated. */
  estimatedAll?: boolean;
  /** Grams of one piece behind `estimatedAll`: the hint names it ("1 Stück ≈ 100 g"). */
  pieceGrams?: number;
  /** Grams of one bunch when a weight of a herb was priced in bunches: the hint names it ("1 Bund ≈ 50 g"). */
  bunchGrams?: number;
  /** The bunches that weight makes (rounded up); the packs bought for them are `packs`. */
  bunches?: number;
  /** A mix of pack sizes or products ("1 x 500 g + 1 x 250 g"): the parts, the largest pack first. `pack`, `packs`, `product`, `brand`, `source`, `from` and `until` are then left out of the line (each part has its own); `offer`, `appOnly`, `seen` (the oldest) and `old` sum the parts up. */
  parts?: PlanPart[];
  /** A need in sheets ("12 Blatt") against a pack that does not say its sheets: priced as one pack, the count could not be checked. */
  unchecked?: boolean;
  /** Seen more than the age in the settings ago (see priceOld in src/shopPrices.ts). */
  old: boolean;
}
/** One kind of pack of a mixed buy: how many, which pack and product, what they cost. */
export interface PlanPart {
  pack: string;
  packs: number;
  price: number;
  brand?: string;
  product?: string;
  offer: boolean;
  from?: string;
  until?: string;
  earlier?: boolean;
  aiNo?: boolean;
  substitute?: boolean;
  deposit?: number;
  /** The price of this part is only valid with the retailer's app; a mix is app-only as soon as one part is. */
  appOnly?: boolean;
  seen?: string;
  old?: boolean;
}
export interface PlanStore {
  id: string;
  name: string;
  /** The stop to drive to (tour mode); stores of a plan are listed in route order, the ones not on the route last. */
  stop?: { name: string; address?: string; at: LatLng };
  /** The prices of the chain are those of this other market, the route goes to the stop above (chosen with the stops of the whole plan). */
  priceMarket?: string;
  /** The market id of the stop the route goes to, when it has the chain's own one (ADR 0012 D1, #628): what the next fetch asks. */
  stopId?: string;
  /** The id of the chain the store stands for (a hand-only store has none). */
  chain?: string;
  items: PlanLine[];
  sum: number;
  /** Mode "chosen" only: nothing to buy here; the store costs nothing. */
  nothingToBuy: boolean;
  /** Mode "Only these stores": the user did not tick this store, it is visited only for items he pinned to it (#659). */
  pinOnly?: true;
}
/** The tour of a plan (tour mode): the stores that are on the route in visiting order with the straight-line leg that leads to each, and the one back home. */
export interface PlanRoute {
  /** Store ids in visiting order. */
  order: string[];
  /** Straight-line km of each leg: home to the first stop, ..., the last stop back home (one more than stores). */
  legs: number[];
  /** Straight-line km of the whole round trip. */
  km: number;
}
export interface ShopPlan {
  stores: PlanStore[];
  /** Tour mode with at least one store on the route: the tour; otherwise absent. */
  route?: PlanRoute;
  priceSum: number;
  /** 0 when travel is not counted (see ShopResult.travelCounted). */
  travelCost: number;
  /** (visited stores - 1) times perStoreCost. */
  storeCost: number;
  /** Prices + travel + store cost; missing items add nothing (they are only listed). */
  total: number;
  /** total + a stand-in for every missing item (its normal value `MissingItem.counted`, else nothing; ADR 0016, P4 of 07.12.2026): the number that orders the variants and that their buttons show. `ranking - total` is the part that is not bought in this plan. */
  ranking: number;
  /** `ranking` without what the offers without a comparison price add (their lines and stand-ins; ADR 0016, choice 4): the number the stores are chosen by. Equal to `ranking` when there is none. */
  choice: number;
  /** Items that no store of the plan sells. */
  missing: MissingItem[];
  /** A store of the plan is of a full-range chain: its missing items count at their stand-ins, not as missing (src/shopVariants.ts `unbought`, ADR 0016, P4 of 07.12.2026). */
  fullRange?: true;
}
/** An item no store of the plan sells, with the cheapest store and price for the need elsewhere (if any store sells it). */
export interface MissingItem {
  key: string;
  /** Position of the item in the list given to the planner. */
  index: number;
  /** Name of the cheapest store that sells it, among all given stores. */
  store?: string;
  price?: number;
  /** The price is an offer without a comparison price (ADR 0016, choice 4): the item is not counted as left out (coverage) and did not take part in choosing the stores; its offer price is the stand-in, as for every missing item. */
  noComparison?: boolean;
  /** `price` rests on a conversion (a piece weight, a density, spoons or cups): an estimate. The totals go by `counted.kind`, which carries the same mark when `price` is the value counted (ADR 0016, choice 6, rule 2). Only with `price`. */
  converted?: true;
  /** Only without `price`: the cheapest substitute (an estimate) any given store has for it; it counts in the ranking, so the page names it. */
  substitute?: { store: string; price: number };
  /** What the item counts in every plan that does not buy it (its normal value, owner decision P4 of 07.12.2026, ADR 0016) and of what kind: "real" a regular price of the stores (the middle one), "converted" such a price that rests on a conversion, "estimate" a reference price or a substitute. Absent: no price anywhere. */
  counted?: NormalValue;
}
/** The normal value of an item (P4 of 07.12.2026): the same in every plan, see `MissingItem.counted`. */
export interface NormalValue {
  price: number;
  kind: "real" | "converted" | "estimate";
  /** The middle of the regular prices of the stores (the usual price), not a fallback (an offer, a substitute, a reference price). */
  middle?: true;
}
export type ShopWarning =
  | { kind: "invalidToday" }
  /** Ids of chosen stores that are not in the store list. */
  | { kind: "unknownStore"; ids: string[] };
/**
 * A visited store used for only one or two items whose per-store cost and trip cost more than those items cost there
 * ("Store X only for bread: the trip costs 12 EUR"). `saves`: what the items save against another visited store, when one sells
 * them all; a store that saves more than it costs gets no hint. The user can drop it with mode "chosen".
 */
export interface ShopHint {
  kind: "detour";
  store: string;
  /** Keys of the items bought there. */
  items: string[];
  saves?: number;
  costs: number;
}
export interface ShopResult {
  mode: "chosen" | "atMost";
  /** Null only without items. Without any store that sells something, a plan with all items missing. Mode "atMost" ranks fewer missing items first, then ranking (total + the stand-ins of the missing items), then fewer stores. */
  best: ShopPlan | null;
  /** Mode "atMost": index 0 = best plan with 1 store, 1 = with 2, ... up to N (null: no plan with that count). */
  byStoreCount: (ShopPlan | null)[];
  travelCounted: boolean;
  /** Tour mode (the request had a home): travel is the tour. Stores of the plan that are not on the route (no position) are named in `offRoute`; they cost the per-store cost and no km. */
  tour: boolean;
  offRoute: string[];
  /** Names of the candidate stores without distance; when not empty, travel is ignored for all ("no distances: ranked by prices and per-store cost"). */
  noDistance: string[];
  /** How many of the stores of the plan have a valid distance: the note on missing distances only matters when some do. */
  withDistance: number;
  /** Mode "atMost": the number of stores that could be visited (they sell something of the list, or an item was chosen there): the highest useful maximum. */
  candidates: number;
  /** Ids of the stores with a price for the list that takes part in choosing stores, and of those with only offers without a comparison price (#719). */
  priced: string[];
  offerOnly: string[];
  /** Not every combination of stores was checked: the search ended on its budget, or a plan the page shows is the heuristic's (src/shopSetSearch.ts): the best found, not proven the best. The page says so. */
  cut: boolean;
  /** The stop choice of some set ended at its cap (src/shopStopChoice.ts): the tour of that set is the best found, not proven the shortest. Kept, the page does not say it. */
  capped: boolean;
  warnings: ShopWarning[];
  /** Detours of the best plan (both modes). */
  hints: ShopHint[];
}
