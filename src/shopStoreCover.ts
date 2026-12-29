// The line under the maximum of stores on the page "Shopping plan" and the upper end of its arrows (#719): how many of the stores the user uses have
// prices for the list right now, and why the others do not. The stores are the planner's (one per chain, and each hand store), the priced ones are what
// the plan's search says, and a reason comes from what the plan's input already holds (`sources`, the price rows); no note is read again. Pure, no
// Obsidian. Tested in tests/shopStoreCover.test.ts.

import { chainOf } from "./chains";
import { parseDateInput } from "./dates";
import { shortDay } from "./fetchBar";
import { language, tr, type Key } from "./i18n";
import type { ChainSources, PlanSources } from "./shopPlanSources";
import type { ShopStore } from "./shopPlanTypes";
import { joinNames } from "./shopPlanAdvice";
import type { PlanView } from "./shopPlanView";
import { isoDay, priceUsable, type PriceRow } from "./shopPrices";

/** Why a store has no price for the list. */
export type CoverWhy =
  "offersOnly" | "noMatch" | "coming" | "damaged" | "blocked" | "ended" | "paused" | "notFetched" | "noPrices";

interface Reason {
  why: CoverWhy;
  /** `coming` only: the first day of the offers that start later. */
  from?: string;
}

export interface StoreCover {
  total: number;
  priced: number;
  /** The stores without a price, grouped by reason, in the order of the first store of each. */
  without: (Reason & { names: string[] })[];
}

export interface CoverInput {
  stores: readonly ShopStore[];
  /** The planner's price rows: the price book's and the fetched ones that match the list. */
  prices: readonly PriceRow[];
  /** What the plan read about each chain's note. */
  sources?: Pick<PlanSources, "chains">;
  /** Ids of the stores that are candidates although the user does not use them (ADR 0012 D8, rule 3). */
  outOfUse?: readonly string[];
  view: Pick<PlanView, "stores" | "pins"> & { search: Pick<PlanView["search"], "priced" | "offerOnly"> };
  today: string;
}

/** The first day after today on which a price of the store or its chain's offers start. */
function startsLater(rows: readonly PriceRow[], source: ChainSources | undefined, today: string): string | undefined {
  const now = isoDay(today) ?? Number.NaN;
  return [...rows.map((r) => r.from), source?.stock?.state === "coming" ? source.stock.from : undefined]
    .flatMap((day) => ((isoDay(day) ?? Number.NaN) > now ? [parseDateInput(day!)!] : []))
    .sort()[0];
}

function whyNot(st: ShopStore, c: CoverInput): Reason {
  if (c.view.search.offerOnly.includes(st.id)) return { why: "offersOnly" };
  const rows = c.prices.filter((r) => r.store === st.id);
  const source = st.chain ? c.sources?.chains.find((x) => x.id === st.chain) : undefined;
  const state = source?.stock?.state;
  if (state === "current" || rows.some((r) => priceUsable(r, c.today))) return { why: "noMatch" };
  const from = startsLater(rows, source, c.today);
  if (from) return { why: "coming", from };
  if (source?.damaged || source?.foreign) return { why: "damaged" };
  const built = !!st.chain && !!chainOf(st.chain);
  if (built && source?.fetch === "blocked" && !state) return { why: "blocked" };
  const now = isoDay(c.today) ?? Number.NaN;
  if (state === "ended" || rows.some((r) => (isoDay(r.until) ?? Number.NaN) < now)) return { why: "ended" };
  if (source?.paused) return { why: "paused" };
  if (state === "empty") return { why: "noMatch" };
  return { why: built ? "notFetched" : "noPrices" };
}

/**
 * The stores the plan visits because of a choice by hand, split by whether it buys something with a price there. One with a price counts as priced; one
 * without is left out of the line altogether: the plan goes there, so the line must not say it has no prices.
 */
function byHand(view: CoverInput["view"]): { priced: Set<string>; bare: Set<string> } {
  const pinned = new Set(Object.values(view.pins));
  const visited = view.stores.filter((s) => !s.nothingToBuy && pinned.has(s.name));
  return {
    priced: new Set(visited.filter((s) => s.lines.length > 0).map((s) => s.name)),
    bare: new Set(visited.filter((s) => s.lines.length === 0).map((s) => s.name)),
  };
}

export function storeCover(c: CoverInput): StoreCover {
  const hand = byHand(c.view);
  const without = new Map<string, Reason & { names: string[] }>();
  let priced = 0;
  for (const st of c.stores) {
    if (c.view.search.priced.includes(st.id) || hand.priced.has(st.name)) priced++;
    else if (!hand.bare.has(st.name) && !c.outOfUse?.includes(st.id)) {
      const reason = whyNot(st, c);
      const key = `${reason.why} ${reason.from ?? ""}`;
      const group = without.get(key) ?? { ...reason, names: [] };
      group.names.push(st.name);
      without.set(key, group);
    }
  }
  const missing = [...without.values()].reduce((n, g) => n + g.names.length, 0);
  return { total: priced + missing, priced, without: [...without.values()] };
}

/**
 * The upper end of the maximum of stores: the number of stores the user uses, or the number the plan could visit (`candidates`, unset until it is
 * worked out) where that is more, as candidates can include chains that are not in use.
 */
export const stepperTop = (
  stores: readonly ShopStore[],
  outOfUse: readonly string[] | undefined,
  candidates: number | undefined,
): number => Math.max(stores.filter((s) => !outOfUse?.includes(s.id)).length, candidates ?? 0);

const WHY: Record<CoverWhy, Key> = {
  ended: "shopCoverEnded",
  coming: "shopCoverComing",
  notFetched: "shopCoverNotFetched",
  noPrices: "shopCoverNoPrices",
  offersOnly: "shopCoverOffersOnly",
  damaged: "shopCoverDamaged",
  blocked: "shopCoverBlocked",
  paused: "shopCoverPaused",
  noMatch: "shopCoverNoMatch",
};

function headText({ total, priced }: StoreCover): string {
  if (total === 0) return tr("shopCoverNone");
  if (total === 1) return tr(priced ? "shopCoverOnlyOne" : "shopCoverOnlyNone");
  if (priced === total) return tr("shopCoverAll", { n: total });
  const key = priced === 0 ? "shopCoverZero" : priced === 1 ? "shopCoverFirst" : "shopCoverSome";
  return tr(key, { n: total, k: priced });
}

/** One plain sentence for the stores of one reason ("Bei Penny und Lidl gibt es nichts von deiner Liste."). */
function reasonText({ why, from, names }: StoreCover["without"][number]): string {
  const key = why === "damaged" && names.length > 1 ? "shopCoverDamagedMany" : WHY[why];
  const date = from ? shortDay(from, language()) : "";
  // A German date ends with its own dot, so the sentence does not add a second one.
  return tr(key, { stores: joinNames(names), date }).replace(/\.\.$/, ".");
}

/** "2 of 4 stores have prices for your list. The offers at Penny and Lidl have ended." One short paragraph: two lines on a phone in the usual case. */
export function coverText(cover: StoreCover): string {
  return [headText(cover), ...cover.without.map(reasonText)].join(" ");
}
