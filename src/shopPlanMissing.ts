// Why an item of the shopping list is "not in this plan" (#342, ADR 0012): the item names, the cheapest store elsewhere, or the reason no
// price fits (a substitute row is no existing price there). Also the page's summary of what was searched (`sourcesView`), the usable prices per store
// (`priceLookup`, with the scope of a substitute), the detour hint (`hintView`, `alsoAt`: a substitute price never names the other store) and
// the amount as text (`amountOf`). Split out of src/shopPlanView.ts. Pure, no Obsidian. Tested in tests/shopPlanView.test.ts.

import { amountKind } from "./shopBundle";
import { parseAmount } from "./shopAmount";
import { amountText } from "./shopping";
import { language } from "./i18n";
import type { PlanInput } from "./shopPlanItems";
import { dueItems, wantedOf } from "./fetchPlan";
import type { PlanSources } from "./shopPlanSources";
import { FETCHED_REFERENCE_ID, REFERENCE_CHAINS } from "./shopReference";
import type { ShopHint, ShopItem, ShopPlan } from "./shopPlan";
import { pinMatches } from "./shopPlanPins";
import {
  isSubstitutePrice,
  priceUsable,
  realScope,
  rowFits,
  usablePrices,
  type PriceRow,
  type ShopSettings,
} from "./shopPrices";

/** Why an item has no price in any store: no price row, only offers that are not valid, or prices that do not fit the amount. */
export type MissingWhy =
  | { kind: "none" }
  | { kind: "expired" }
  | { kind: "appOnly" }
  /** The user chose this store for the item (#659) and it has no price there: no other store of the plan is named as a place to buy it. */
  | { kind: "pinned"; store: string }
  | { kind: "unit"; have: string[]; need: string; needText: string };
export interface MissingView {
  name: string;
  /** The item's place in `PlanInput.items`. */
  index: number;
  /** Cheapest store and price elsewhere, when one sells it. */
  elsewhere?: { store: string; price: number };
  /** Only without `elsewhere`: the cheapest substitute of a store outside the plan, the estimate the totals count for it. */
  substitute?: { store: string; price: number };
  /** Only without `elsewhere` and `substitute`. */
  why?: MissingWhy;
  /**
   * The usual price the item is counted at (its normal value, the median of the regular prices, P4 of 07.12.2026), only where the total counts it: in a plan with a
   * store of a full-range chain (bought there at a price not known) or beside variant buttons (src/shopPlanView.ts drops it otherwise).
   */
  usual?: number;
}
export interface HintView {
  store: string;
  items: string[];
  saves?: number;
  costs: number;
  /** Another store that sells all these items (only for a hint without `saves`). */
  alsoAt?: string;
}
/** What the price lookup reads of a view request: the day, and the mode and chosen stores of the plan (the scope of a substitute). */
export interface PriceRequest {
  today: string;
  mode?: "chosen" | "atMost";
  chosen?: string[];
}

/** The amount as text; an estimate below one gram is "1 g", not "500 mg" (a pinch is no exact weight). */
export function amountOf(it: { amount?: number; unit?: string }, estimate = false): string {
  if (it.amount === undefined) return "";
  return estimate && it.unit === "g" && it.amount < 1
    ? amountText(1, "g", language())
    : amountText(it.amount, it.unit, language());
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
  const rows = input.prices.filter((r) => rowFits(it, r) && !r.fallback && !r.substitute);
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
      // An item the user pinned to a store of the plan is bought there: another store of the plan is no place "elsewhere" for it (#659).
      const home = it.pin ? plan.stores.find((st) => pinMatches(it.pin as string, st)) : undefined;
      const inPlan = (store: string | undefined) => !!home && plan.stores.some((st) => st.name === store);
      const found = m.store !== undefined && m.price !== undefined ? { store: m.store, price: m.price } : undefined;
      const elsewhere = found && !inPlan(found.store) ? found : undefined;
      const substitute = m.substitute && !inPlan(m.substitute.store) ? m.substitute : undefined;
      return {
        name: it.name,
        index: m.index,
        ...(m.counted?.middle ? { usual: m.counted.price } : {}),
        ...(elsewhere
          ? { elsewhere }
          : substitute
            ? { substitute }
            : { why: home ? { kind: "pinned" as const, store: home.name } : whyMissing(it, input, today, s) }),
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
  const open = missing.filter((m) => !m.elsewhere && !m.substitute);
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

/** The usable prices of an item per store, computed once per item for the whole view (the cover search is not free). */
export type Prices = (it: ShopItem) => ReturnType<typeof usablePrices>;
export function priceLookup(input: PlanInput, s: ShopSettings, req: PriceRequest): Prices {
  const scope = realScope(input.stores, req);
  const cache = new Map<ShopItem, ReturnType<typeof usablePrices>>();
  return (it) => {
    const known = cache.get(it) ?? usablePrices(it, input.prices, s, req.today, scope);
    cache.set(it, known);
    return known;
  };
}

/** Another store that sells every item of a detour, the cheapest of them; a substitute price is no real price there. */
function alsoAt(h: ShopHint, input: PlanInput, prices: Prices): string | undefined {
  const items = h.items.flatMap((k) => input.items.filter((i) => i.key === k));
  let best: { name: string; sum: number } | undefined;
  for (const st of input.stores) {
    if (st.name === h.store) continue;
    const sums = items.map((it) => {
      const p = prices(it).get(st.id);
      return p && !isSubstitutePrice(p) ? p.price : undefined;
    });
    if (sums.some((p) => p === undefined)) continue;
    const sum = sums.reduce<number>((t, p) => t + (p ?? 0), 0);
    if (!best || sum < best.sum) best = { name: st.name, sum };
  }
  return best?.name;
}

export function hintView(h: ShopHint, input: PlanInput, prices: Prices): HintView {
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
