// Why an item of the shopping list is "not in this plan" (#342, ADR 0012): the item names, the cheapest store elsewhere, or the reason no
// price fits. Split out of src/shopPlanView.ts. Pure, no Obsidian. Tested in tests/shopPlanView.test.ts.

import { amountKind } from "./shopBundle";
import { parseAmount } from "./shopAmount";
import { amountText } from "./shopping";
import { language } from "./i18n";
import { buyNames } from "./buyName";
import { wantedOf } from "./fetchPlan";
import { prepareItem, prepareProduct, wordMeets } from "./productMatch";
import { effectiveChoices } from "./productChoices";
import { foldName } from "./shopPrices";
import { FETCHED_REFERENCE_ID } from "./shopReference";
import type { SourceNote } from "./shopPlanSources";
import type { PlanInput } from "./shopPlanItems";
import type { ProductChoice } from "./productChoices";
import type { ShopItem, ShopPlan } from "./shopPlan";
import { priceUsable, rowFits, type PriceRow, type ShopSettings } from "./shopPrices";

/**
 * Why an item has no price in any store: no chain note was read (`none`), no fetch looked for it yet (`notAsked`), a fetch looked for it and no product
 * of the note names it (`noSource`, with the chains whose note says so), a
 * product has its word but the matching refuses it (`noMatch`, with the nearest one), only offers that are not valid, or prices that do not fit the amount.
 */
export type MissingWhy =
  | { kind: "none" }
  | { kind: "notAsked" }
  | { kind: "noSource"; searched: string[] }
  | { kind: "noMatch"; near: { store: string; title: string } }
  | { kind: "expired" }
  | { kind: "appOnly" }
  | { kind: "unit"; have: string[]; need: string; needText: string };
export interface MissingView {
  name: string;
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

/** The words of the item (its buy names, endings cut) that can find a product by a part of its title: at least four letters. */
const stemsOf = (it: ShopItem): string[] => {
  const words = buyNames(it.name, false).flatMap((n) => prepareItem(n).words);
  return [...new Set(words.filter((w) => w.length >= 4))];
};

/** A title names the stem the way the matching reads words: a word that is it, starts with it or is a compound that ends with it; never a hit inside a word. */
function holds(title: string, stem: string): boolean {
  return prepareProduct({ title }).words.some((w) => w.raw.startsWith(stem) || wordMeets(stem, w.key));
}

/**
 * The product of the notes whose title holds most words of the item, the shortest title on a tie; undefined when no title holds one. A product the user
 * or the AI rejected for the item ("Not this product") is not offered again.
 */
function nearest(
  it: ShopItem,
  notes: readonly SourceNote[],
  choices: readonly ProductChoice[],
): { store: string; title: string } | undefined {
  const stems = stemsOf(it);
  let best: { store: string; title: string; n: number } | undefined;
  for (const note of notes) {
    const verdict = effectiveChoices(choices, it.name, note.name);
    for (const title of note.titles) {
      if (verdict.get(foldName(title)) === "no") continue;
      const n = stems.filter((w) => holds(title, w)).length;
      if (n > 0 && (!best || n > best.n || (n === best.n && title.length < best.title.length)))
        best = { store: note.name, title, n };
    }
  }
  return best && { store: best.store, title: best.title };
}

/**
 * An item without a price row: what the notes the plan read say about it (`none` only when it read no note at all). Only a miss of a note proves that a
 * fetch looked for the item (the fetch writes it when it finds nothing); without one the item was not asked yet (a new line, or cut by the budget).
 */
function absent(it: ShopItem, input: PlanInput): MissingWhy {
  const notes = input.notes ?? [];
  if (notes.length === 0) return { kind: "none" };
  const key = wantedOf([it])[0]?.key;
  const looked = notes.filter((n) => key !== undefined && n.misses.includes(key));
  if (looked.length) return { kind: "noSource", searched: looked.map((n) => n.name) };
  const near = nearest(it, notes, input.choices);
  return near ? { kind: "noMatch", near } : { kind: "notAsked" };
}

function whyMissing(it: ShopItem, input: PlanInput, today: string, s: ShopSettings): MissingWhy {
  const rows = input.prices.filter((r) => rowFits(it, r) && !r.fallback);
  if (rows.length === 0) return absent(it, input);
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
      return { name: it.name, ...(elsewhere ? { elsewhere } : { why: whyMissing(it, input, today, s) }) };
    });
}

/** Where reference prices stand: the setting is off, this device did not tick its box, nothing was fetched yet, or they are in (the plan then has them or the chains have nothing). */
export type ReferenceState = "off" | "unticked" | "notFetched" | "ready";
export type ReferenceHint = Exclude<ReferenceState, "ready">;

/** The setting "Fetch reference prices", this device's box and whether the reference chain's note exists: the first that is missing, in this order. */
export function referenceState(settingOn: boolean, deviceOk: boolean, hasNote: boolean): ReferenceState {
  return !settingOn ? "off" : !deviceOk ? "unticked" : !hasNote ? "notFetched" : "ready";
}

/**
 * What the page says once above "Not in this plan": only when an item has no price anywhere, the reference chain is not a chain of the plan anyway (its run
 * asks for every item, so the setting adds nothing) and the reference fetch has not run yet.
 */
export function referenceHint(
  flags: { on: boolean; ticked: boolean } | undefined,
  input: PlanInput,
  missing: readonly MissingView[],
): ReferenceHint | undefined {
  if (!flags || !missing.some((m) => !m.elsewhere) || input.chainIds?.includes(FETCHED_REFERENCE_ID)) return undefined;
  const state = referenceState(flags.on, flags.ticked, !!input.notes?.some((n) => n.id === FETCHED_REFERENCE_ID));
  return state === "ready" ? undefined : state;
}
