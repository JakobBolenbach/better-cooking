// The reference fetch (issue #337, ADR 0012 D9): when the setting "Fetch reference prices" is on, a run also reads the regular prices of Aldi Nord for the list items that no
// chain of the plan prices, even when no Aldi Nord store is near (the chain is national: only the addresses of product pages go out, never the place). This file decides
// the target (a chain target without stops or market, `reference: true`: regular prices only, no offers) and which items it asks for; the run itself is the
// ordinary one (src/fetchChainStep.ts) with its own smaller budget (src/priceFetch.ts). Pure, no Obsidian, no network, no clock. Tested in tests/fetchReference.test.ts.

import { aldiNord } from "./chains/aldiNord";
import type { WantedItem } from "./chains/types";
import type { ChainTarget } from "./chainUse";
import { wantedOf } from "./fetchPlan";
import { planInput, runPlan } from "./shopPlanItems";
import type { ShopSettings } from "./shopPrices";

/** The reference chain of the fetch: Aldi Nord, whose regular catalog is national. */
const REFERENCE = aldiNord;

/**
 * The target that asks Aldi Nord for reference prices, or undefined: the setting is off, or Aldi Nord is a chain in use anyway (its run already asks for
 * regular prices, for every list item).
 */
export function referenceTarget(on: boolean, targets: readonly ChainTarget[]): ChainTarget | undefined {
  if (!on || targets.some((t) => t.id === REFERENCE.id)) return undefined;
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
 * The items the plan cannot price with any chain of it (they are "missing" in the plan for today, with the user's settings): what a reference price is for. The
 * caller asks after the chains of the run have written their notes, so a first run (no notes yet) asks only for what the chains left unpriced.
 */
export function referenceItems(
  shopping: string,
  storesText: string,
  texts: Record<string, string>,
  today: string,
  settings?: ShopSettings,
): WantedItem[] {
  const input = planInput(shopping, storesText, {
    catalogs: texts,
    today,
    ...(settings ? { includeAppOnly: settings.includeAppOnly } : {}),
  });
  if (input.items.length === 0) return [];
  const req = { today, mode: "atMost" as const, ...(settings ? { settings } : {}) };
  const missing = runPlan(input, req).best?.missing ?? [];
  return wantedOf(missing.flatMap((m) => (input.items[m.index] ? [input.items[m.index]] : [])));
}
