// The reference fetch (issue #337, ADR 0012 D9): when the setting "Fetch reference prices" is on, a run also reads the regular prices of Aldi Nord for the list items that no
// chain of the plan prices, even when no Aldi Nord store is near (the chain is national: only the addresses of product pages go out, never the place). This file decides
// the target (a chain target without stops or market, `reference: true`: regular prices only, no offers) and which items it asks for (those no candidate prices); the run itself is the
// ordinary one (src/fetchChainStep.ts) with its own smaller budget (src/priceFetch.ts). Pure, no Obsidian, no network, no clock. Tested in tests/fetchReference.test.ts.

import { aldiNord } from "./chains/aldiNord";
import type { WantedItem } from "./chains/types";
import type { ChainTarget } from "./chainUse";
import { wantedOf } from "./fetchPlan";
import { candidateId } from "./chainPlanInput";
import { planInput } from "./shopPlanItems";
import { resolveSettings, usablePrices, type ShopSettings } from "./shopPrices";

/** The reference chain of the fetch: Aldi Nord, whose regular catalog is national. */
const REFERENCE = aldiNord;

/**
 * The target that asks Aldi Nord for reference prices, or undefined: the setting is off, or Aldi Nord is a chain in use anyway (its run already asks for
 * regular prices, for every list item). A `wide` Aldi Nord (a plan candidate by rule 3 only, no store in use) is not "in use": its run asks for offers and no
 * regular prices (src/fetchChainStep.ts), so the reference target still comes, after it, and reads the fresh note that run wrote (the note stays one of the chain proper).
 */
export function referenceTarget(on: boolean, targets: readonly ChainTarget[]): ChainTarget | undefined {
  if (!on || targets.some((t) => t.id === REFERENCE.id && !t.wide)) return undefined;
  return {
    id: REFERENCE.id,
    name: REFERENCE.name,
    chain: REFERENCE,
    stops: [],
    status: "ready",
    candidates: [],
    market: null,
    reference: true,
  };
}

/**
 * The items no candidate of the plan prices (the rows, with the user's settings, of the chains and stores the plan page draws): what a reference price is for.
 * An item that a candidate chain outside the best plan prices is not one (the plan never shows a reference price for it). The caller asks after the chains of the
 * run have written their notes, so a first run (no notes yet) asks only for what the chains left unpriced. Rows of Aldi Nord itself never count as a price here: the
 * reference run exists only while Aldi Nord is no chain in use, and a `wide` Aldi Nord (a candidate by rule 3) holds the very rows this run wrote earlier; counting them
 * would never ask for those items again (they would stay as plan prices of a chain whose store search failed), so planStore's own due check (30 days) decides. `searchRecord` is the record the device keeps of the
 * store searches (src/searchState.ts): the candidates are the ones of the page. No set search: one price lookup per item.
 */
export function referenceItems(
  shopping: string,
  storesText: string,
  texts: Record<string, string>,
  today: string,
  settings?: ShopSettings,
  searchRecord?: unknown,
): WantedItem[] {
  const input = planInput(shopping, storesText, {
    catalogs: texts,
    today,
    withoutReference: true,
    ...(searchRecord !== undefined ? { searchRecord } : {}),
    ...(settings ? { includeAppOnly: settings.includeAppOnly } : {}),
  });
  if (input.items.length === 0) return [];
  const s = resolveSettings(settings);
  const own = candidateId(REFERENCE);
  const stores = new Set(input.stores.map((x) => x.id).filter((id) => id !== own));
  return wantedOf(
    input.items.filter((it) => ![...usablePrices(it, input.prices, s, today).keys()].some((id) => stores.has(id))),
  );
}
