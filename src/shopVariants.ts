// The variants of a plan (ADR 0016): the best plan for each number of stores, side by side ("1 Laden: 34,20 €" | "2 Läden: 32,10 €, spart 2,10 €,
// 3,1 km mehr"). Pure functions, no Obsidian, no network, no clock. The planner (src/shopPlan.ts) makes one plan per store count; this file says which
// of them are worth showing, what each saves against the variant before it and how many km it adds, and which one is shown first or after the user's tap.
// A variant is shown only when it exists and is better than every variant with fewer stores (more items bought at a real price, or a lower ranking): a plan with more
// stores that costs the same or more, with the user's own cost per store and km counted, is no choice.
// One number (Engineer choice 6): the ranking orders the variants, the button shows it and "spart" is the difference of two of them. It is the plan's total plus
// a stand-in for every item the plan cannot buy (the same for the item in every plan, a real price before an estimate; `standIns` names the two kinds apart), so no variant looks cheaper by lacking
// a real price and a variant shown as preselected is never dearer than a smaller one that misses as many items. An item bought by a substitute product is an estimate, not an item bought at a real price: it counts in the ranking like in a plan that leaves it out, but not for the order (the owner's order of 06.12.2026: items bought at a real price first, then the number, then fewer stores), so a store that only adds a substitute is no variant and never wins a store count. Tested in tests/shopVariants.test.ts.

import { EPS, cents } from "./money";
import { roadKmShown } from "./geoRoute";
import { MAX_STORES } from "./shopPrices";
import type { ShopPlan } from "./shopPlanTypes";

export interface PlanVariant {
  /** The number of stores of the plan. */
  stores: number;
  plan: ShopPlan;
  /** The number of the variant: what the plan buys plus the stand-ins of the items it cannot buy (the ranking of the plan), travel and store costs the user set included. */
  total: number;
  /** The part of `total` that is a real price of a store outside this plan (the cheapest any store has for an item the plan cannot buy), "davon nicht in diesem Plan"; absent when nothing. */
  elsewhere?: number;
  /** The part of `total` that is an estimate (a reference price or a substitute product's price, whether the plan buys the item or only counts it), "davon geschätzt"; absent when nothing. Never a real price. */
  estimated?: number;
  /** What it saves against the variant shown before it (positive only; only when both miss the same number of items; the difference of the two numbers). */
  saving?: number;
  /** How many more of the missing items of the variant shown before it it covers. */
  covers?: number;
  /** Km of the road (straight times 1.3, one decimal) it adds to the route of the variant shown before it; negative: fewer. Only when every visited store of both plans is on the route. */
  extraKm?: number;
}

/**
 * The items a plan does not buy at a real price: the ones it leaves out and the ones it buys by a substitute product (an estimate counts for the ranking
 * but never as a real price; the order of ADR 0016, choice 6, rule 3: items bought at a real price first). A line whose parts include a substitute counts once.
 * The order holds for one, two and three stores alike, because the winner of every store count is picked with it (src/shopPlan.ts).
 */
export function unbought(p: ShopPlan): number {
  const bySubstitute = p.stores
    .flatMap((s) => s.items)
    .filter((l) => (l.parts ? l.parts.some((x) => x.substitute) : l.substitute));
  return p.missing.length + bySubstitute.length;
}

/** Fewer items without a real price first, then a lower ranking (total plus the missing items' prices); on a tie the other plan stays. */
export const planBetter = (a: ShopPlan, b: ShopPlan | null): boolean =>
  !b || unbought(a) < unbought(b) || (unbought(a) === unbought(b) && a.ranking < b.ranking - EPS);

/** The two parts of `ranking - total`, in cents: the missing items counted at a real price of another store, and those counted at an estimate. */
export function standIns(p: ShopPlan): { elsewhere: number; estimated: number } {
  const elsewhere = cents(p.missing.reduce((t, m) => t + (m.price ?? 0), 0));
  return { elsewhere, estimated: Math.max(0, cents(p.ranking - p.total - elsewhere)) };
}

/** What the plan buys at a substitute product's price (an estimate in the total): the same estimate a variant without that store counts as stand-in, so the two read alike. */
export function boughtSubstitutes(p: ShopPlan): number {
  const own = p.stores
    .flatMap((s) => s.items)
    .reduce(
      (t, l) =>
        t +
        (l.parts ? l.parts.filter((x) => x.substitute).reduce((u, x) => u + x.price, 0) : l.substitute ? l.price : 0),
      0,
    );
  return cents(own);
}

/** "davon geschätzt" of a plan: the stand-ins at an estimate plus what it buys at a substitute's price, so an item counts the same whether the plan buys it or leaves it. */
export const estimatedIn = (p: ShopPlan): number => cents(standIns(p).estimated + boughtSubstitutes(p));

/** The straight km of a plan's route, when every store that is visited is on it (else the distance is not known). */
function routeKm(p: ShopPlan): number | undefined {
  if (!p.route) return undefined;
  const visited = p.stores.filter((s) => !s.nothingToBuy).length;
  return p.route.order.length === visited ? p.route.km : undefined;
}

/** The variants worth showing, fewest stores first. `byStoreCount`: index 0 = the winner with 1 store, 1 = with 2, ... (null: none). */
export function variantList(byStoreCount: readonly (ShopPlan | null)[]): PlanVariant[] {
  const kept: PlanVariant[] = [];
  let top: ShopPlan | null = null;
  byStoreCount.forEach((p, i) => {
    if (!p || !planBetter(p, top)) return;
    top = p;
    const { elsewhere } = standIns(p);
    const estimated = estimatedIn(p);
    kept.push({
      stores: i + 1,
      plan: p,
      total: p.ranking,
      ...(elsewhere > EPS ? { elsewhere } : {}),
      ...(estimated > EPS ? { estimated } : {}),
    });
  });
  // Every number is against the variant shown before it, so the gain of each further store can be read (ADR 0016, "spart 0,60 €").
  return kept.map((v, i) => {
    if (i === 0) return v;
    const prev = kept[i - 1].plan;
    const prevNumber = kept[i - 1].total;
    const out = { ...v };
    const left = unbought(v.plan);
    const prevLeft = unbought(prev);
    if (left === prevLeft) {
      const saving = cents(prevNumber - v.total);
      if (saving > EPS) out.saving = saving;
    } else if (left < prevLeft) out.covers = prevLeft - left;
    const km = routeKm(v.plan);
    const prevKm = routeKm(prev);
    if (km !== undefined && prevKm !== undefined) {
      const extra = Math.round((roadKmShown(km) - roadKmShown(prevKm)) * 10) / 10;
      if (extra !== 0) out.extraKm = extra;
    }
    return out;
  });
}

/**
 * The variant to show: the remembered number of stores when that variant exists, else the first selection of ADR 0016, choice 1 (confirmed by the owner 06.12.2026):
 * the cheapest variant (the lowest number on its button), a tie to the one with fewer stores. The variants are listed with more items bought first, so the cheapest
 * is not always the last one. Null without variants.
 */
export function pickVariant(variants: readonly PlanVariant[], remembered?: number): PlanVariant | null {
  const own = remembered === undefined ? undefined : variants.find((v) => v.stores === remembered);
  if (own) return own;
  // The list is sorted by store count, so a strict "lower by more than a cent" keeps the earlier (fewer stores) variant on a tie.
  return variants.reduce<PlanVariant | null>((best, v) => (!best || v.total < best.total - EPS ? v : best), null);
}

/** What the page shows per variant: the numbers of a variant and whether its plan is the one below. */
export type VariantView = Omit<PlanVariant, "plan"> & { selected: boolean };

/** The buttons of the page: the variants with the one whose plan is `shown` marked; none when fewer than two are worth showing (there is nothing to choose). */
export function variantChoices(byStoreCount: readonly (ShopPlan | null)[], shown: ShopPlan | null): VariantView[] {
  const list = variantList(byStoreCount);
  if (list.length < 2) return [];
  return list.map(({ plan, ...v }) => ({ ...v, selected: plan === shown }));
}

/** The remembered number of stores read from the device's storage (a number or its text); anything else is nothing remembered. */
export function parseStoreCount(v: unknown): number | undefined {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_STORES ? n : undefined;
}
