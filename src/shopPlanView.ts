// What the page "Shopping plan" shows (#238, ADR 0012): the planner's result as plain data, in the order the page draws it. Names of items
// come from the list, never from the planner's keys. Money and dates stay numbers and ISO days; the page formats them. Pure, no Obsidian.
// Tested in tests/shopPlanView.test.ts.

import type { PlanInput } from "./shopPlanItems";
import type { PlanLine, ShopHint, ShopPlan, ShopResult } from "./shopPlan";

/** Why there is no plan to show: no store, no price, or nothing to buy. */
export type PlanEmpty = "noStores" | "noPrices" | "noItems";

export interface LineView {
  name: string;
  price: number;
  brand?: string;
  /** Last day of an offer. */
  until?: string;
  /** The offer has no end ("offer from ..."): marked as an offer without a date. */
  offer: boolean;
  appOnly: boolean;
  /** Seen on this day: only given for an old price. */
  oldSeen?: string;
  old: boolean;
}
export interface StoreView {
  name: string;
  lines: LineView[];
  sum: number;
  nothingToBuy: boolean;
}
export interface MissingView {
  name: string;
  /** Cheapest store and price elsewhere, when one sells it. */
  elsewhere?: { store: string; price: number };
}
export interface HintView {
  store: string;
  items: string[];
  saves?: number;
  costs: number;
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
  missing: MissingView[];
  hints: HintView[];
  /** What one more store saves (atMost), or null. */
  extraStoreSaving: number | null;
  coversMissing: number;
  leftOut: string[];
  noPrices: string[];
  invalidToday: boolean;
}

const lineView = (l: PlanLine): LineView => ({
  name: l.name,
  price: l.price,
  ...(l.brand ? { brand: l.brand } : {}),
  ...(l.until ? { until: l.until } : {}),
  offer: l.offer,
  appOnly: !!l.appOnly,
  ...(l.old && l.seen ? { oldSeen: l.seen } : {}),
  old: l.old,
});

function planParts(plan: ShopPlan, names: Map<string, string>): Pick<PlanView, "stores" | "missing"> {
  return {
    stores: plan.stores.map((s) => ({
      name: s.name,
      lines: s.items.map(lineView),
      sum: s.sum,
      nothingToBuy: s.nothingToBuy,
    })),
    missing: plan.missing.map((m) => ({
      name: names.get(m.key) ?? m.key,
      ...(m.store !== undefined && m.price !== undefined ? { elsewhere: { store: m.store, price: m.price } } : {}),
    })),
  };
}

const hintView = (h: ShopHint, names: Map<string, string>): HintView => ({
  store: h.store,
  items: h.items.map((k) => names.get(k) ?? k),
  ...(h.saves !== undefined ? { saves: h.saves } : {}),
  costs: h.costs,
});

/** The empty state, or null when there is something to plan. */
export function planEmpty(input: PlanInput): PlanEmpty | null {
  if (input.stores.length === 0) return "noStores";
  if (input.prices.length === 0) return "noPrices";
  return input.items.length === 0 ? "noItems" : null;
}

/** The result for the page; null without a plan (no items). */
export function planView(result: ShopResult, input: PlanInput): PlanView | null {
  const plan = result.best;
  if (!plan) return null;
  const names = new Map<string, string>();
  for (const it of input.items) if (!names.has(it.key)) names.set(it.key, it.name);
  return {
    ...planParts(plan, names),
    priceSum: plan.priceSum,
    total: plan.total,
    travelCost: plan.travelCost,
    storeCost: plan.storeCost,
    travelCounted: result.travelCounted,
    noDistance: result.noDistance,
    hints: result.hints.map((h) => hintView(h, names)),
    extraStoreSaving: result.extraStoreSaving,
    coversMissing: result.coversMissing,
    leftOut: result.leftOut,
    noPrices: result.noPrices,
    invalidToday: result.warnings.some((w) => w.kind === "invalidToday"),
  };
}
