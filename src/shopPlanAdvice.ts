// The short answer of the page "Shopping plan" (#647, owner decision of 15.12.2026): the one sentence on top ("1 Laden reicht: 2 Läden sparen nur 0,10 €."), the
// one total with how many items have a price, and the parts of the total, each a clear subset of its line. Pure functions of the plan view, no Obsidian, no network,
// no clock. The numbers are the ones the page already has (`PlanView`, the ranking of the variants of src/shopVariants.ts); nothing is worked out again.
// Tested in tests/shopPlanAdvice.test.ts.
import { EPS, cents } from "./money";
import { formatEuro } from "./storesView";
import { locale, tr } from "./i18n";
import type { PlanView } from "./shopPlanView";
import type { VariantView } from "./shopVariants";

/** A saving below this (in euros) is "only": the sentence says one more store is not worth it. */
export const SMALL_SAVING = 1;

export type PlanAdvice =
  /** Mode "Only these stores": the user decided the stores, nothing is compared. */
  | { kind: "chosen"; stores: string[] }
  /** Fewer than two variants are worth showing: nothing to compare. */
  | { kind: "alone"; stores: string[] }
  /** The variant with the fewest stores is the one shown; `more` is the cheapest further variant (0 stores: none saves anything), `saving` what it saves. */
  | { kind: "enough"; n: number; more: number; saving: number }
  /** The fewest stores is shown, but a variant with more stores is clearly cheaper. */
  | { kind: "dearer"; n: number; more: number; saving: number }
  /** A variant with more stores is shown: what it saves against the one with the fewest stores. */
  | { kind: "saves"; stores: string[]; base: number; saving: number; small: boolean }
  /** The variant shown (or on offer) buys items the variant with the fewest stores cannot. */
  | { kind: "covers"; stores: string[]; base: number; covers: number };

/** The stores the plan shown buys at, in the plan's order. */
const storeNames = (view: PlanView): string[] => view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name);

/** What the variant at `index` covers more than the first one: the sum of the steps in between (each is against the variant before it). */
const coversUpTo = (variants: readonly VariantView[], index: number): number =>
  variants.slice(1, index + 1).reduce((t, v) => t + (v.covers ?? 0), 0);

/** The advice for the plan shown: which sentence is true for it. Null without anything to say (no plan). */
export function planAdvice(view: PlanView, mode: "atMost" | "chosen"): PlanAdvice | null {
  const stores = storeNames(view);
  if (stores.length === 0) return null;
  if (mode === "chosen") return { kind: "chosen", stores };
  const { variants } = view;
  if (variants.length < 2) return { kind: "alone", stores };
  const base = variants[0];
  const shown = Math.max(
    0,
    variants.findIndex((v) => v.selected),
  );
  if (shown > 0) {
    const covers = coversUpTo(variants, shown);
    if (covers > 0) return { kind: "covers", stores, base: base.stores, covers };
    const saving = cents(base.total - variants[shown].total);
    return { kind: "saves", stores, base: base.stores, saving: Math.max(0, saving), small: saving < SMALL_SAVING };
  }
  // The fewest stores is shown: the best other variant decides (more items covered first, then the lower number, as the variants are ordered).
  const rest = variants.map((v, i) => ({ v, covers: coversUpTo(variants, i) })).slice(1);
  const best = rest.reduce((a, b) => (b.covers > a.covers || (b.covers === a.covers && b.v.total < a.v.total) ? b : a));
  if (best.covers > 0) return { kind: "covers", stores: [], base: base.stores, covers: best.covers };
  const saving = cents(base.total - best.v.total);
  if (saving <= EPS) return { kind: "enough", n: base.stores, more: 0, saving: 0 };
  return saving < SMALL_SAVING
    ? { kind: "enough", n: base.stores, more: best.v.stores, saving }
    : { kind: "dearer", n: base.stores, more: best.v.stores, saving };
}

const money = (n: number): string => formatEuro(n, locale());

/** "Aldi Süd und Kaufland", "A, B und C" in the language of the interface. */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} ${tr("shopAdviceAnd")} ${names[names.length - 1]}`;
}

const baseText = (n: number): string => (n === 1 ? tr("shopAdviceBaseOne") : tr("shopAdviceBaseMany", { n }));
const storesText = (n: number): string => (n === 1 ? tr("shopAdviceStoresOne") : tr("shopAdviceStoresMany", { n }));

/** The sentence for an advice, in the language of the interface. */
export function adviceText(a: PlanAdvice): string {
  switch (a.kind) {
    case "chosen":
      return tr("shopAdviceChosen", { stores: joinNames(a.stores) });
    case "alone":
      return tr(a.stores.length === 1 ? "shopAdviceAloneOne" : "shopAdviceAloneMany", { stores: joinNames(a.stores) });
    case "enough": {
      const head = a.n === 1 ? tr("shopAdviceEnoughOne") : tr("shopAdviceEnoughMany", { n: a.n });
      return a.more === 0
        ? tr("shopAdviceEnoughNone", { head })
        : tr("shopAdviceEnoughLittle", { head, more: storesText(a.more), sum: money(a.saving) });
    }
    case "dearer":
      return tr("shopAdviceDearer", { base: storesText(a.n), more: storesText(a.more), sum: money(a.saving) });
    case "saves":
      return tr(a.small ? "shopAdviceSavesLittle" : "shopAdviceSaves", {
        stores: joinNames(a.stores),
        sum: money(a.saving),
        base: baseText(a.base),
      });
    case "covers":
      return a.stores.length
        ? tr("shopAdviceCovers", { stores: joinNames(a.stores), n: a.covers, base: baseText(a.base) })
        : tr("shopAdviceCoversMore", { n: a.covers });
  }
}

/** The one total on top: the number the page stands for, whether an estimate is in it ("ca."), and how many of the items have a price in the plan. */
export interface Headline {
  sum: number;
  approx: boolean;
  priced: number;
  of: number;
}

export function headline(view: PlanView, items: number): Headline {
  // An item is bought once, however many rows of the list it is part of; a line without its place counts for itself.
  const bought = new Set<number | string>();
  view.stores.forEach((s, si) => {
    if (s.nothingToBuy) return;
    s.lines.forEach((l, li) => bought.add(l.item ?? `${si}:${li}`));
  });
  return { sum: view.shown, approx: view.estimated > EPS, priced: bought.size, of: Math.max(items, bought.size) };
}

/** "ca. 38,72 €, 4 von 12 mit Preis" */
export const headlineText = (h: Headline): string =>
  tr(h.approx ? "shopHeadlineApprox" : "shopHeadline", { sum: money(h.sum), priced: h.priced, of: h.of });

/**
 * The parts of the total, each a subset of its line (#647). The total is: the bought items + the rest the plan does not buy (counted at a price not known, or elsewhere) +
 * the extra stores + the travel. Of the bought items some can be an estimate (`boughtEstimated`); of the rest some is an estimate (`restEstimated`) and some a real price
 * of a store outside this plan (`restElsewhere`). Before, "of which estimated" held both kinds and could be larger than the rest it sat beside.
 */
export interface Breakdown {
  total: number;
  bought: number;
  boughtEstimated: number;
  /** What the total holds for the items the plan does not buy; "unknown" in a plan with a full-range store (their price is not known), else "not bought". */
  rest: number;
  restKind: "unknown" | "notBought";
  restEstimated: number;
  restElsewhere: number;
  stores: number;
  travel: number;
}

export function breakdown(view: PlanView): Breakdown {
  const bought = cents(view.priceSum);
  const rest = Math.max(0, cents(view.shown - view.total));
  const boughtEstimated = Math.min(bought, Math.max(0, cents(view.boughtEstimated)));
  const restEstimated = Math.min(rest, Math.max(0, cents(view.estimated - view.boughtEstimated)));
  const restElsewhere = Math.min(cents(rest - restEstimated), Math.max(0, cents(view.elsewhere)));
  return {
    total: view.shown,
    bought,
    boughtEstimated,
    rest,
    restKind: view.fullRange ? "unknown" : "notBought",
    restEstimated,
    restElsewhere,
    stores: view.storeCost > 0 ? cents(view.storeCost) : 0,
    travel: view.travelCounted && view.travelCost > 0 ? cents(view.travelCost) : 0,
  };
}
