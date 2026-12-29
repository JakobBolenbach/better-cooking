// The short answer of the page "Shopping plan" (#647, owner decision of 15.12.2026): the one sentence on top ("1 Laden reicht: 2 Läden sparen nur 0,10 €."), the
// one total (the plan total, the same number and count as the list's plan line, `lineTotals` in src/shoppingByStore.ts) and the parts of the full plan cost, each a clear subset of its line. Pure functions of the
// plan view, no Obsidian, no network, no clock. The numbers are the ones the page already has (`PlanView`, the ranking of the variants of src/shopVariants.ts);
// nothing is worked out again. Tested in tests/shopPlanAdvice.test.ts.
import { EPS } from "./money";
import { maxNotice, pinnedCount } from "./shopMaxNotice";
import { formatEuro } from "./storesView";
import { locale, tr } from "./i18n";
import type { LineTotals, SumCount } from "./shoppingByStore";
import type { PlanView } from "./shopPlanView";
import type { ElsewhereAt } from "./shopStandIns";
import { pickVariant, type VariantView } from "./shopVariants";

/** A plan in which no item has a real price: the plan's stores, and `at` when other stores have prices (then it names its own stores as the ones without). */
export interface NoPrices {
  stores: string[];
  at?: true;
}

export type PlanAdvice =
  /** Mode "Only these stores": the user decided the stores, nothing is compared. */
  | {
      kind: "chosen";
      stores: string[];
      /** Stores visited only for items the user chose by hand (#659), not ticked. */ also?: string[];
    }
  /** The user chose the store of items by hand (#659) at two or more stores: those stores are in every plan, so no sentence about how many stores suffice is true. */
  | {
      kind: "pinned";
      /** The stores the sentence names: those without a reason line of their own (#690); none: the sentence is neutral. */
      stores: string[];
      /** How many stores are chosen. */
      n: number;
      /** More stores are chosen than the maximum (#675): the sentence says so. */ over?: number;
      /** The plan has no real price at all: what the sentence adds so that this is not lost behind it. */
      noPrices?: NoPrices;
    }
  /** No item of the plan has a real price (0 of N): no sentence about how many stores suffice or save is true, the plan only estimates (#690). */
  | ({ kind: "noprices" } & NoPrices)
  /** Fewer than two variants are worth showing. `why`: only one store has prices ("one"), the user's limit is one store ("limit"), a second store saves nothing ("nosaving"), or the plan needs several stores and there is no other plan ("plain"). */
  | { kind: "alone"; stores: string[]; why: "one" | "limit" | "nosaving" | "plain" }
  /** The variant with the fewest stores is shown and the user's minimum saving makes it the pick: `more` stores (0: none) save only `saving`. */
  | { kind: "enough"; n: number; more: number; saving: number }
  /** A variant with more stores is shown, and it is the pick of the user's minimum saving. */
  | { kind: "saves"; stores: string[]; base: number; saving: number }
  /** A variant with more stores is shown than the minimum saving would pick (a remembered tap): the pick would do, the shown one saves only `saving` more. */
  | { kind: "would"; n: number; more: number; saving: number }
  /** A variant with fewer stores is shown than the minimum saving would pick: `more` stores would save `saving`. */
  | { kind: "dearer"; n: number; more: number; saving: number }
  /** The variant shown (or on offer) buys items the variant with the fewest stores cannot. */
  | { kind: "covers"; stores: string[]; base: number; covers: number };

/** The stores the plan shown buys at, in the plan's order. */
const storeNames = (view: PlanView): string[] => view.stores.filter((s) => !s.nothingToBuy).map((s) => s.name);

/** What the variant at `index` covers more than the first one: the sum of the steps in between (each is against the variant before it). */
const coversUpTo = (variants: readonly VariantView[], index: number): number =>
  variants.slice(1, index + 1).reduce((t, v) => t + (v.covers ?? 0), 0);

const enough = (n: number, more: number, saving: number): PlanAdvice => ({ kind: "enough", n, more, saving });

/** Why a page with fewer than two variants has nothing to compare. */
function aloneWhy(view: PlanView, stores: string[]): "one" | "limit" | "nosaving" | "plain" {
  if (view.search.maxStores <= 1) return "limit";
  if (view.search.counts <= 1) return "one";
  return stores.length === 1 ? "nosaving" : "plain";
}

/** The stores that have a reason line under the sentence (#690): the sentence does not name them again. */
const reasoned = (view: PlanView): Set<string> => new Set((view.choice?.reasons ?? []).map((r) => r.store));

/** Does any store have a real price for an item of the list? Then a plan without a real price lacks them only at its own stores. */
const anyPrice = (view: PlanView): boolean =>
  Object.values(view.storePrices).some((m) => Object.values(m).some((p) => !p.estimate));

/** Mode "Only these stores": the stores the user ticked; the stores visited only for chosen items have their reason line, and are named here only when they have none. */
function chosenAdvice(view: PlanView, stores: string[]): PlanAdvice {
  const lines = reasoned(view);
  const also = view.stores.filter((s) => !s.nothingToBuy && s.pinOnly).map((s) => s.name);
  const ticked = stores.filter((n) => !also.includes(n));
  const unexplained = also.filter((n) => !lines.has(n));
  if (!also.length) return { kind: "chosen", stores };
  if (!ticked.length) return { kind: "pinned", stores: unexplained, n: also.length };
  return unexplained.length
    ? { kind: "chosen", stores: ticked, also: unexplained }
    : { kind: "chosen", stores: ticked };
}

/** The advice for the plan shown: which sentence is true for it. Null without anything to say (no plan). */
export function planAdvice(
  view: PlanView,
  mode: "atMost" | "chosen",
  /** The count under the total: with it, a plan without any real price says so instead of how many stores suffice. */
  totals?: Pick<LineTotals, "known" | "open">,
): PlanAdvice | null {
  const stores = storeNames(view);
  if (stores.length === 0) return null;
  if (mode === "chosen") return chosenAdvice(view, stores);
  const pinned = stores.filter((n) => Object.values(view.pins).includes(n));
  const lines = reasoned(view);
  const named = pinned.filter((n) => !lines.has(n));
  const none: NoPrices | undefined =
    totals && totals.open > 0 && totals.known === 0
      ? { stores, ...(anyPrice(view) ? { at: true as const } : {}) }
      : undefined;
  const np = none ? { noPrices: none } : {};
  if (maxNotice(pinnedCount(view.pins), view.search.maxStores, mode))
    return { kind: "pinned", stores: named, n: pinned.length, over: view.search.maxStores, ...np };
  // Fewer than two variants: no sentence about how many stores suffice can be true with the pinned stores in every plan. With variants the normal sentences stand: the variants hold the pinned stores.
  if (pinned.length >= 2 && view.variants.length < 2) return { kind: "pinned", stores: named, n: pinned.length, ...np };
  if (none) return { kind: "noprices", ...none };
  return variantAdvice(view, stores);
}

/** The sentence about how many stores suffice, from the variants of the page. */
function variantAdvice(view: PlanView, stores: string[]): PlanAdvice {
  const { variants } = view;
  if (variants.length < 2) return { kind: "alone", stores, why: aloneWhy(view, stores) };
  const base = variants[0];
  const shown = Math.max(
    0,
    variants.findIndex((v) => v.selected),
  );
  const mine = variants[shown];
  if (shown > 0 && coversUpTo(variants, shown) > 0)
    return { kind: "covers", stores, base: base.stores, covers: coversUpTo(variants, shown) };
  // What the user's minimum saving per extra store would pick (the rule of the first selection, `pickVariant`).
  const rule = pickVariant(variants, undefined, view.search.minSaving) ?? base;
  if (shown === 0) {
    const rest = variants.map((v, i) => ({ v, covers: coversUpTo(variants, i) })).slice(1);
    const best = rest.reduce((a, b) =>
      b.covers > a.covers || (b.covers === a.covers && b.v.total < a.v.total) ? b : a,
    );
    if (best.covers > 0) return { kind: "covers", stores: [], base: base.stores, covers: best.covers };
    const saving = Math.round((base.total - best.v.total) * 100) / 100;
    if (rule.stores === base.stores)
      return saving <= EPS ? enough(base.stores, 0, 0) : enough(base.stores, best.v.stores, saving);
    return {
      kind: "dearer",
      n: base.stores,
      more: rule.stores,
      saving: Math.round((base.total - rule.total) * 100) / 100,
    };
  }
  if (mine.stores === rule.stores)
    return {
      kind: "saves",
      stores,
      base: base.stores,
      saving: Math.max(0, Math.round((base.total - mine.total) * 100) / 100),
    };
  if (mine.stores > rule.stores)
    return {
      kind: "would",
      n: rule.stores,
      more: mine.stores,
      saving: Math.max(0, Math.round((rule.total - mine.total) * 100) / 100),
    };
  return {
    kind: "dearer",
    n: mine.stores,
    more: rule.stores,
    saving: Math.max(0, Math.round((mine.total - rule.total) * 100) / 100),
  };
}

const money = (n: number): string => formatEuro(n, locale());

/** "Aldi Süd und Kaufland", "A, B und C" in the language of the interface. */
export function joinNames(names: readonly string[]): string {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} ${tr("shopAdviceAnd")} ${names[names.length - 1]}`;
}

const baseText = (n: number): string => (n === 1 ? tr("shopAdviceBaseOne") : tr("shopAdviceBaseMany", { n }));
const storesText = (n: number): string => (n === 1 ? tr("shopAdviceStoresOne") : tr("shopAdviceStoresMany", { n }));
const ALONE = {
  one: "shopAdviceOnlyOne",
  limit: "shopAdviceLimit",
  nosaving: "shopAdviceNoSaving",
  plain: "shopAdvicePlain",
} as const;

/** "{n} Läden würden reichen / reichen" and the rest of a sentence about the stores that save little. */
function littleText(head: string, more: number, saving: number): string {
  return saving <= EPS
    ? tr("shopAdviceEnoughNone", { head })
    : tr("shopAdviceEnoughLittle", { head, more: storesText(more), sum: money(saving) });
}

const noPricesText = (a: NoPrices): string =>
  a.at ? tr("shopAdviceNoPricesAt", { stores: joinNames(a.stores) }) : tr("shopAdviceNoPrices");

/** The sentence about stores chosen by hand: it counts them (more than the maximum) or names those without a reason line of their own, else it is neutral. */
function pinnedText(a: Extract<PlanAdvice, { kind: "pinned" }>): string {
  if (a.over !== undefined) return tr("shopAdvicePinnedOver", { n: a.n, max: a.over });
  return a.stores.length ? tr("shopAdvicePinned", { stores: joinNames(a.stores) }) : tr("shopAdvicePinnedNeutral");
}

/** The sentence for an advice, in the language of the interface. */
export function adviceText(a: PlanAdvice): string {
  switch (a.kind) {
    case "chosen":
      return a.also
        ? tr("shopAdviceChosenAlso", { stores: joinNames(a.stores), also: joinNames(a.also) })
        : tr("shopAdviceChosen", { stores: joinNames(a.stores) });
    case "pinned":
      return [pinnedText(a), a.noPrices && noPricesText(a.noPrices)].filter(Boolean).join(" ");
    case "noprices":
      return noPricesText(a);
    case "alone":
      return tr(ALONE[a.why], { stores: joinNames(a.stores) });
    case "enough":
      return littleText(
        a.n === 1 ? tr("shopAdviceEnoughOne") : tr("shopAdviceEnoughMany", { n: a.n }),
        a.more,
        a.saving,
      );
    case "would":
      return `${littleText(a.n === 1 ? tr("shopAdviceWouldOne") : tr("shopAdviceWouldMany", { n: a.n }), a.more, a.saving)} ${tr("shopAdviceSwitch")}`;
    case "dearer":
      return `${tr("shopAdviceDearer", { base: storesText(a.n), more: storesText(a.more), sum: money(a.saving) })} ${tr("shopAdviceSwitch")}`;
    case "saves":
      return tr("shopAdviceSaves", { stores: joinNames(a.stores), sum: money(a.saving), base: baseText(a.base) });
    case "covers":
      if (a.stores.length)
        return tr(a.covers === 1 ? "shopAdviceCoversOne" : "shopAdviceCovers", {
          stores: joinNames(a.stores),
          n: a.covers,
          base: baseText(a.base),
        });
      return tr(a.covers === 1 ? "shopAdviceCoversMoreOne" : "shopAdviceCoversMore", { n: a.covers });
  }
}

/**
 * A sum of prices, the one wording of the top number, the buttons of the variants, the list's plan line and the sum beside a store. "ca." means the sum
 * is a guess in one of two ways: a price in it is an estimate (`estimated`), or it is a part sum, so not every item of `count` has a known price
 * (`count.priced < count.of`); a part sum says how many it counts (#718).
 */
export const sumText = (sum: number, estimated: boolean, count?: SumCount): string => {
  const part = count && count.priced < count.of ? count : undefined;
  const text = tr(estimated || part ? "shopHeadlineApprox" : "shopHeadline", { sum: money(sum) });
  return part ? tr("shopSumPart", { sum: text, priced: part.priced, of: part.of }) : text;
};

/** "ca. 11,36 €": the plan total (the number that ranks the variants), "ca." only when an estimate is in it; the same as the list's plan line. */
export const headlineText = (t: LineTotals): string => sumText(t.total, t.estimated);

/** "5 von 6 Artikeln mit Preis": the count under the total, items with a price, real or estimated (#732). */
export const headlineCount = (t: LineTotals): string => tr("shopHeadlineCount", { priced: t.priced, of: t.open });

/**
 * The full cost of the plan in parts, each a subset of its line, in integer cents (rounded once per number, then only added and subtracted). The top total is `total`: the items
 * the plan buys (`items`) plus what it does not buy at a price of its own (counted at an estimate, or at the price of another store), the extra stores and the travel. Of the items some can be an estimate (`itemsEstimated`); of the rest some is an estimate (`restEstimated`) and some a real price of a store outside this plan
 * (`restElsewhere`). Before, "of which estimated" held both kinds and could be larger than the rest it sat beside.
 */
export interface Breakdown {
  total: number;
  items: number;
  itemsEstimated: number;
  /** What the total holds for the items the plan does not buy; "unknown" in a plan with a full-range store (their price is not known), else "not bought". */
  rest: number;
  restKind: "unknown" | "notBought";
  restEstimated: number;
  restElsewhere: number;
  /** Whose prices `restElsewhere` holds. */
  restElsewhereAt?: ElsewhereAt;
  stores: number;
  travel: number;
}

const cents = (n: number): number => Math.round(n * 100);

export function breakdown(view: PlanView): Breakdown {
  const rest = cents(view.shown) - cents(view.total);
  const itemsEstimated = cents(view.boughtEstimated);
  const restEstimated = cents(view.estimated) - itemsEstimated;
  const out = {
    total: cents(view.shown),
    items: cents(view.priceSum),
    itemsEstimated,
    rest,
    restKind: view.fullRange ? ("unknown" as const) : ("notBought" as const),
    restEstimated,
    restElsewhere: cents(view.elsewhere),
    stores: view.storeCost > 0 ? cents(view.storeCost) : 0,
    travel: view.travelCounted && view.travelCost > 0 ? cents(view.travelCost) : 0,
  };
  const n = (c: number) => c / 100;
  return {
    total: n(out.total),
    items: n(out.items),
    itemsEstimated: n(out.itemsEstimated),
    rest: n(out.rest),
    restKind: out.restKind,
    restEstimated: n(out.restEstimated),
    restElsewhere: n(out.restElsewhere),
    ...(view.elsewhereAt ? { restElsewhereAt: view.elsewhereAt } : {}),
    stores: n(out.stores),
    travel: n(out.travel),
  };
}
