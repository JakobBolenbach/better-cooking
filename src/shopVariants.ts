// The variants of a plan (ADR 0016): the best plan for each number of stores, side by side ("1 Laden: 34,20 €" | "2 Läden: 32,10 €, spart 2,10 €,
// 3,1 km mehr"). Pure functions, no Obsidian, no network, no clock. The planner (src/shopPlan.ts) makes one plan per store count; this file says which
// of them are worth showing, what each saves against the variant before it and how many km it adds, and which one is shown first or after the user's tap.
// A variant is shown only when it exists and is better than every variant shown before it, judged by the number on its button (more items covered, or a lower ranking): a plan
// with more stores that costs the same or more, with the user's own cost per store and km counted, is no choice (ADR 0016, choice 7).
// The winner of a store count is picked by `choice` (the ranking without the offers that have no comparison price, choice 4), so those offers do not decide the stores; what is shown
// and compared is always the ranking. One number on the page (Engineer choice 6): the ranking orders the variants, the button shows it and "spart" is the difference of two of them. It is the plan's total plus
// a stand-in for every item the plan cannot buy (the same for the item in every plan, a real price before an estimate; `standIns` names the two kinds apart), so no variant looks cheaper by lacking
// a real price and a variant shown as preselected is never dearer than a smaller one that misses as many items. An item bought by a substitute product counts as covered, like one bought by any estimate (ADR 0012 addendum 03.12.2026, point 3); the owner's order of 06.12.2026 is: items covered first, then the number, then fewer stores. Tested in tests/shopVariants.test.ts.

import { EPS, cents } from "./money";
import { roadKmShown } from "./geoRoute";
import { MAX_STORES } from "./shopPrices";
import type { ShopPlan } from "./shopPlanTypes";
import { isEstimate } from "./shoppingByStore";

export interface PlanVariant {
  /** The number of stores of the plan. */
  stores: number;
  plan: ShopPlan;
  /** The number of the variant: what the plan buys plus the stand-ins of the items it cannot buy (the ranking of the plan), travel and store costs the user set included. */
  total: number;
  /** The part of `total` that is a real price of a store outside this plan (the cheapest any store has for an item the plan cannot buy), "davon nicht in diesem Plan"; absent when nothing. */
  elsewhere?: number;
  /** The part of `total` that is an estimate (a reference price, a substitute product's price or a price from a piece weight, a density or a conversion, whether the plan buys the item or only counts it), "davon geschätzt"; absent when nothing. Never a real price. */
  estimated?: number;
  /** An estimate is part of the number, by the one rule of `isEstimate` (the amount `estimated` alone misses a line such as a pack count that could not be checked): the number reads "ca.". */
  approx?: true;
  /** What it saves against the variant shown before it (positive only; only when both miss the same number of items; the difference of the two numbers). */
  saving?: number;
  /** How many more of the missing items of the variant shown before it it covers. */
  covers?: number;
  /** Km of the road (straight times 1.3, one decimal) it adds to the route of the variant shown before it; negative: fewer. Only when every visited store of both plans is on the route. */
  extraKm?: number;
}

/**
 * The items a plan cannot buy: the ones it leaves out. A plan with a store of a full-range chain leaves none out (owner decision P4 of 07.12.2026, ADR 0016):
 * such a store sells the usual items even where their price is not known, so they count at their stand-ins in the number and the plan is judged by the number
 * alone; a chain that publishes more prices (REWE) does not win by that. Only a plan of drinks markets (Fristo) and hand stores counts its missing items. An item bought by a substitute product counts as covered (ADR 0012 addendum 03.12.2026, point 3,
 * confirmed by the owner 05.12.2026: the store counts as having the item for coverage, ranking and tie-break), like an item bought by another estimate.
 * An offer without a comparison price (ADR 0016, choice 4) is never counted: it took no part in choosing the stores, so it neither lifts a variant nor weighs against it.
 * The order holds for one, two and three stores alike, because the winner of every store count is picked with it (src/shopPlan.ts).
 */
export const unbought = (p: ShopPlan): number => (p.fullRange ? 0 : p.missing.filter((m) => !m.noComparison).length);

/** Which of two plans of the same store count wins: fewer items left out first (a substitute covers an item), then a lower choice number (the ranking without the offers that have no comparison price, ADR 0016, choice 4); on a tie the other plan stays. */
export const planBetter = (a: ShopPlan, b: ShopPlan | null): boolean =>
  !b || unbought(a) < unbought(b) || (unbought(a) === unbought(b) && a.choice < b.choice - EPS);

/** Whether a variant is worth showing after the one before it: fewer items left out, or a lower number on its button (the ranking, ADR 0016, choice 7); the same or dearer is no choice. */
const worthShowing = (a: ShopPlan, b: ShopPlan | null): boolean =>
  !b || unbought(a) < unbought(b) || (unbought(a) === unbought(b) && a.ranking < b.ranking - EPS);

/**
 * The two parts of `ranking - total`, in cents, by the kind of each missing item's normal value (`MissingItem.counted`, P4 of 07.12.2026): those counted at real prices of
 * stores ("davon nicht in diesem Plan"), and those counted at an estimate (a reference or substitute price, store prices that rest on a conversion, or, in a plan with
 * a store of a full-range chain, the usual price). `convertedElsewhere` is the part of `estimated` that is store prices resting on a conversion outside the plan; a page
 * without variant buttons leaves it out like any real price of another store.
 */
export function standIns(p: ShopPlan): { elsewhere: number; estimated: number; convertedElsewhere: number } {
  // In a plan with a store of a full-range chain an item counted at its usual price (the median) is bought there at a price not known: an estimate.
  // A real price of another store that is no usual price (an offer, ADR 0016 choice 4) stays "davon nicht in diesem Plan" there too.
  const usualHere = (m: ShopPlan["missing"][number]) => !!p.fullRange && !!m.counted?.middle;
  const sum = (kind: string) =>
    cents(p.missing.reduce((t, m) => t + (m.counted?.kind === kind && !usualHere(m) ? m.counted.price : 0), 0));
  const elsewhere = sum("real");
  return {
    elsewhere,
    estimated: Math.max(0, cents(p.ranking - p.total - elsewhere)),
    convertedElsewhere: sum("converted"),
  };
}

/**
 * What the plan buys at an estimated price (an estimate in the total): a line whose need was turned into pieces, grams or millilitres, or converted from spoons or cups, counts whole;
 * any other line counts the parts bought at a substitute product's price. A substitute is the same estimate a variant without that store counts as stand-in, so the two read alike.
 */
export function boughtEstimates(p: ShopPlan): number {
  const own = p.stores
    .flatMap((s) => s.items)
    .reduce((t, l) => {
      if (l.estimated !== undefined || l.estimatedAll || l.converted) return t + l.price;
      return (
        t +
        (l.parts ? l.parts.filter((x) => x.substitute).reduce((u, x) => u + x.price, 0) : l.substitute ? l.price : 0)
      );
    }, 0);
  return cents(own);
}

/** "davon geschätzt" of a plan: the stand-ins at an estimate plus what it buys at an estimated price (substitute, piece weight, density, conversion), so an item counts the same whether the plan buys it or leaves it. */
export const estimatedIn = (p: ShopPlan): number => cents(standIns(p).estimated + boughtEstimates(p));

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
    if (!p || !worthShowing(p, top)) return;
    top = p;
    const { elsewhere } = standIns(p);
    const estimated = estimatedIn(p);
    kept.push({
      stores: i + 1,
      plan: p,
      total: p.ranking,
      ...(elsewhere > EPS ? { elsewhere } : {}),
      ...(estimated > EPS ? { estimated } : {}),
      ...(estimated > EPS || p.stores.some((st) => st.items.some(isEstimate)) ? { approx: true as const } : {}),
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
 * The variant to show: the remembered number of stores when that variant exists, else the first selection of ADR 0016, choice 1 (confirmed by the owner 06.12.2026),
 * with the minimum saving of 07.12.2026 (P1): starting with the fewest stores, a variant with more stores is taken only when its number is lower than that of the
 * one taken so far by at least `minSaving` per extra store. With 0 that is the cheapest variant; a tie stays with fewer stores. The variants are listed with more
 * items bought first, so the cheapest is not always the last one. Null without variants.
 */
export function pickVariant<V extends Pick<PlanVariant, "stores" | "total">>(
  variants: readonly V[],
  remembered?: number,
  minSaving = 0,
): V | null {
  const own = remembered === undefined ? undefined : variants.find((v) => v.stores === remembered);
  if (own) return own;
  return variants.reduce<V | null>((best, v) => {
    if (!best) return v;
    const saving = best.total - v.total;
    return saving > EPS && saving >= minSaving * (v.stores - best.stores) - EPS ? v : best;
  }, null);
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
