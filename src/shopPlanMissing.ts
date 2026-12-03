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
 * Why an item has no price in any store: no chain note was read (`none`), no fetch looked for it yet (`notAsked`, only when a chain would look), the
 * chains have offers only and none fits (`offersOnly`, with the chains), a fetch looked for it and no product of the note names it (`noSource`, with the
 * chains whose note says so), a product has its word but the matching refuses it (`noMatch`, with the nearest one: in a note that looked for the item, or
 * in an offers-only chain), only offers that are not valid, or prices that do not fit the amount.
 */
export type MissingWhy =
  | { kind: "none" }
  | { kind: "notAsked" }
  | { kind: "offersOnly"; stores: string[] }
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

/** Whether a fetch would look for list items at this note: the chain fetches regular prices, or it is the reference chain and the setting and this device's box are on. */
const asks = (n: SourceNote, ref: ReferenceFlags | undefined): boolean =>
  n.viaReference ? !!ref?.on && !!ref.ticked : n.asks;
export type ReferenceFlags = { on: boolean; ticked: boolean };

/**
 * An item without a price row: what the notes the plan read say about it (`none` only when it read no note at all). Only a miss of a note proves that a
 * fetch looked for the item (it writes one when it finds nothing). A miss with a near title in the same note is a product that was looked at and refused
 * (`noMatch`), a miss alone is `noSource`. Without a miss, a chain that would look for it makes it `notAsked`; a title near the word of an item is no
 * reason there (it can come from another item's search). Chains with offers only never write a miss: for them a near title is `noMatch`, otherwise `offersOnly`.
 */
function absent(it: ShopItem, input: PlanInput, ref: ReferenceFlags | undefined): MissingWhy {
  const notes = input.notes ?? [];
  if (notes.length === 0) return { kind: "none" };
  const key = wantedOf([it])[0]?.key;
  const looked = notes.filter((n) => key !== undefined && n.misses.includes(key));
  const nearLooked = nearest(it, looked, input.choices);
  if (nearLooked) return { kind: "noMatch", near: nearLooked };
  if (looked.length) return { kind: "noSource", searched: looked.map((n) => n.name) };
  const rest = notes.filter((n) => !looked.includes(n));
  const nearOffers = nearest(
    it,
    rest.filter((n) => !asks(n, ref)),
    input.choices,
  );
  if (nearOffers) return { kind: "noMatch", near: nearOffers };
  if (rest.some((n) => asks(n, ref))) return { kind: "notAsked" };
  const offers = rest.filter((n) => n.offersOnly);
  return offers.length ? { kind: "offersOnly", stores: offers.map((n) => n.name) } : { kind: "none" };
}

function whyMissing(it: ShopItem, input: PlanInput, today: string, s: ShopSettings, ref?: ReferenceFlags): MissingWhy {
  const rows = input.prices.filter((r) => rowFits(it, r) && !r.fallback);
  if (rows.length === 0) return absent(it, input, ref);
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
  ref?: ReferenceFlags,
): MissingView[] {
  return plan.missing
    .filter((m) => !priced.has(m.index))
    .map((m) => {
      const it = input.items[m.index] ?? { key: m.key, name: m.key };
      const elsewhere = m.store !== undefined && m.price !== undefined ? { store: m.store, price: m.price } : undefined;
      return { name: it.name, ...(elsewhere ? { elsewhere } : { why: whyMissing(it, input, today, s, ref) }) };
    });
}

/**
 * Where reference prices stand: the setting is off, this device did not tick its box, the note exists but cannot be read (a fetch does not simply give it),
 * nothing was fetched yet, or they are in (the plan then has them or the chains have nothing).
 */
export type ReferenceState = "off" | "unticked" | "unreadable" | "notFetched" | "ready";
export type ReferenceHint = Exclude<ReferenceState, "ready">;

/** The setting "Fetch reference prices", this device's box and the state of the reference chain's note: the first that is missing, in this order. */
export function referenceState(
  settingOn: boolean,
  deviceOk: boolean,
  hasNote: boolean,
  unreadable = false,
): ReferenceState {
  return !settingOn ? "off" : !deviceOk ? "unticked" : hasNote ? "ready" : unreadable ? "unreadable" : "notFetched";
}

/**
 * What the page says once above "Not in this plan": only when an item has no price anywhere, the reference chain is not a chain of the plan anyway (its run
 * asks for every item, so the setting adds nothing) and the reference fetch has not run yet.
 */
export function referenceHint(
  flags: ReferenceFlags | undefined,
  input: PlanInput,
  missing: readonly MissingView[],
): ReferenceHint | undefined {
  if (!flags || !missing.some((m) => !m.elsewhere) || input.chainIds?.includes(FETCHED_REFERENCE_ID)) return undefined;
  const state = referenceState(
    flags.on,
    flags.ticked,
    !!input.notes?.some((n) => n.id === FETCHED_REFERENCE_ID),
    input.referenceUnreadable,
  );
  return state === "ready" ? undefined : state;
}
