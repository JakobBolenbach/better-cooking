// Why an item of the shopping list is "not in this plan" (#342, ADR 0012): the item names, the cheapest store elsewhere, or the reason no
// price fits. Split out of src/shopPlanView.ts. Pure, no Obsidian. Tested in tests/shopPlanView.test.ts.

import { amountKind } from "./shopBundle";
import { parseAmount } from "./shopAmount";
import { amountText } from "./shopping";
import { language } from "./i18n";
import type { PlanInput } from "./shopPlanItems";
import { dueItems, wantedOf } from "./fetchPlan";
import type { PlanSources } from "./shopPlanSources";
import { FETCHED_REFERENCE_ID, REFERENCE_CHAINS } from "./shopReference";
import type { ShopItem, ShopPlan } from "./shopPlan";
import { priceUsable, rowFits, type PriceRow, type ShopSettings } from "./shopPrices";

/** Why an item has no price in any store: no price row, only offers that are not valid, or prices that do not fit the amount. */
export type MissingWhy =
  | { kind: "none" }
  | { kind: "expired" }
  | { kind: "appOnly" }
  | { kind: "unit"; have: string[]; need: string; needText: string };
export interface MissingView {
  name: string;
  /** The item's place in `PlanInput.items`. */
  index: number;
  /** Cheapest store and price elsewhere, when one sells it. */
  elsewhere?: { store: string; price: number };
  /** Only without `elsewhere`. */
  why?: MissingWhy;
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
    needText: it.amount === undefined ? "" : amountText(it.amount, it.unit, language()),
  };
}

/** The missing items with the list's name; the planner says which item each one is. */
export function missingViews(
  plan: ShopPlan,
  input: PlanInput,
  today: string,
  s: ShopSettings,
  priced: ReadonlyMap<number, unknown>,
): MissingView[] {
  return plan.missing
    .filter((m) => !priced.has(m.index))
    .map((m) => {
      const it = input.items[m.index] ?? { key: m.key, name: m.key };
      const elsewhere = m.store !== undefined && m.price !== undefined ? { store: m.store, price: m.price } : undefined;
      return {
        name: it.name,
        index: m.index,
        ...(elsewhere ? { elsewhere } : { why: whyMissing(it, input, today, s) }),
      };
    });
}

/**
 * Where reference prices stand, for the hint: the setting "Fetch reference prices" is off, this device was asked and said no (the way back is in the
 * fetch bar's menu), they are on but the reference chain's note pauses the fetch, or they are on and not fetched yet. No hint where they are in or the setting changes nothing (Aldi Nord is a chain of the plan).
 */
export type ReferenceHint = "off" | "declined" | "paused" | "notFetched";
/** The setting and the device's answer, as the fetch API reports them (`PricesApi.referenceDeclined`). */
export interface ReferenceFlags {
  on: boolean;
  declined: boolean;
}

/** What the page says once above "Not in this plan": the per-chain summary of what was searched, and the hint for reference prices. */
export interface SourcesView extends PlanSources {
  hint?: ReferenceHint;
  /** How many items have no price anywhere (not even elsewhere). */
  unpriced: number;
}

/**
 * Is a reference fetch due for the items without a price anywhere: the reference chain's note holds neither a fresh price nor a remembered miss for one of them
 * (the same due check the fetch makes, src/fetchPlan.ts `dueItems`). An item added to the list after the last fetch is due; one that was asked and not found is not.
 */
function referenceDue(input: PlanInput, sources: PlanSources, items: readonly ShopItem[], today: string): boolean {
  const store = REFERENCE_CHAINS.find((r) => r.id === FETCHED_REFERENCE_ID)?.name;
  const options = { choices: input.choices, ...(store ? { store } : {}) };
  return dueItems(wantedOf(items), sources.referenceNote, today, options).length > 0;
}

/** Which hint says why items stay without a price, from the setting, the device and what the reference chain's note holds. */
function hintOf(
  input: PlanInput,
  sources: PlanSources,
  items: readonly ShopItem[],
  flags: ReferenceFlags,
  today: string,
): ReferenceHint | undefined {
  if (sources.referenceInUse) return undefined;
  if (!flags.on) return sources.referenceAsked ? undefined : "off";
  if (flags.declined) return sources.referenceAsked ? undefined : "declined";
  if (sources.referenceBlocked || !referenceDue(input, sources, items, today)) return undefined;
  return sources.referencePaused ? "paused" : "notFetched";
}

/** The summary above the list: only when an item has no price anywhere; without the page's flags there is no hint. */
export function sourcesView(
  input: PlanInput,
  missing: readonly MissingView[],
  today: string,
  flags?: ReferenceFlags,
): SourcesView | undefined {
  const open = missing.filter((m) => !m.elsewhere);
  const sources = input.sources;
  if (!sources || open.length === 0) return undefined;
  const hint = flags
    ? hintOf(
        input,
        sources,
        open.flatMap((m) => input.items[m.index] ?? []),
        flags,
        today,
      )
    : undefined;
  if (!hint && sources.chains.length === 0 && sources.reference.length === 0) return undefined;
  return { ...sources, ...(hint ? { hint } : {}), unpriced: open.length };
}

/** What "Fetch prices" does next for reference prices that are not fetched yet: it asks first (the second notice) or it fetches. Unset where it cannot (no button, no chain). */
export type RefStep = "ask" | "fetch";

/** The step for the hint: unset where the button cannot fetch (`fetchable` false: no fetch API, no chain to fetch for), so the hint promises nothing. */
export const refStep = (fetchable: boolean, ask: boolean): RefStep | undefined =>
  !fetchable ? undefined : ask ? "ask" : "fetch";

/**
 * The summary the page draws: the plan's own (`inPlan`), or, where the plan is empty because no item has a price (`empty` "noPrices"), the one over all the
 * items. Under "no match" the plan's view exists and holds it.
 */
export function pageSources(
  inPlan: SourcesView | undefined,
  empty: string | null,
  input: PlanInput,
  flags: ReferenceFlags,
  today: string,
): SourcesView | undefined {
  if (inPlan || empty !== "noPrices") return inPlan;
  return sourcesView(
    input,
    input.items.map((it, index) => ({ name: it.name, index })),
    today,
    flags,
  );
}
