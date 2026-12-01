// Types of the shopping plan (issue #238, ADR 0012): items, stores, the request and the result. Used by src/shopPlan.ts and
// src/shopPlanBuild.ts. Money in the result is in cents.

import type { PriceSource, ShopSettings } from "./shopPrices";

export interface ShopItem {
  /** Generic name as ingredientKey reads it, the same key as in the prices. */
  key: string;
  name: string;
  brand?: string;
  /** Needed amount and unit: the planner prices it from the price book rows (src/shopAmount.ts); none: one pack. */
  amount?: number;
  unit?: string;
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
  /** Day the price was seen. */
  seen?: string;
  /** The price is an offer (from/until set); `until` is its last day. */
  offer: boolean;
  until?: string;
  /** Seen more than the age in the settings ago (see priceOld in src/shopPrices.ts). */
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
  /** What the missing items are counted at (see missingUnit in src/shopPlanBuild.ts); part of total. */
  missingCost: number;
  total: number;
  /** Keys of items that no store of the plan sells. */
  missing: string[];
}
export type ShopWarning =
  | { kind: "invalidToday" }
  /** Ids of chosen stores that are not in the store list. */
  | { kind: "unknownStore"; ids: string[] };
/** Mode "chosen": a visited store whose cheaper prices save less than the store and its travel cost. */
export interface ShopHint {
  kind: "notWorth";
  store: string;
  saves: number;
  costs: number;
}
export interface ShopResult {
  mode: "chosen" | "atMost";
  /** Null only without items. Without any store that sells something, a plan with all items missing. */
  best: ShopPlan | null;
  /** Mode "atMost": index 0 = best plan with 1 store, 1 = with 2, ... up to N (null: no plan with that count). */
  byStoreCount: (ShopPlan | null)[];
  /** Mode "atMost": what one more store saves (never negative, 0 when it is not cheaper); null when there is no store left. */
  extraStoreSaving: number | null;
  /** Mode "atMost": how many missing items one more store would cover. */
  coversMissing: number;
  travelCounted: boolean;
  /** Names of the candidate stores without distance; when not empty, travel is ignored for all ("no distances: ranked by prices and per-store cost"). */
  noDistance: string[];
  /** Mode "atMost": names of stores that have no price for any item of the list and were not tried. */
  noPrices: string[];
  /** Names of the stores that did not fit into MAX_STORES and were not tried. */
  leftOut: string[];
  warnings: ShopWarning[];
  hints: ShopHint[];
}
