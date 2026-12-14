// The market of each chain that the plan's route visits (ADR 0012 D1 as amended 14.12.2026, #628): the fetch asks that market (when the chain's offers are due
// anyway, src/chainUse.ts), so the prices of a chain are those of the store the route goes to. `visitedFrom` reads it from a plan that exists (the plan page's own,
// the one the user sees); `defaultVisited` works the plan out where no page plan exists (the automatic fetch, the Stores page): the plan the page opens with (at
// most N stores, every store, the user's settings, reference estimate included). A chain that is not in the plan, or whose stop has no market id of the chain's own
// (a `hand:` or `osm:` id), is absent and keeps the nearest-market rule. The stop of a chain in a set of stores is chosen by the tour alone, never by a price
// (src/shopStopChoice.ts); only which set wins depends on the prices that are loaded. Pure, no Obsidian, no network. Tested in tests/visitedMarkets.test.ts.

import { planInput, runPlan, type FetchedNotes } from "./shopPlanItems";
import type { ShopPlan } from "./shopPlanTypes";
import type { ShopSettings } from "./shopPrices";

/** The stop ids a plan visits, by chain id. */
export function visitedFrom(plan: Pick<ShopPlan, "stores"> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const st of plan?.stores ?? []) if (st.chain && st.stopId) out[st.chain] = st.stopId;
  return out;
}

/** The stop ids the default plan visits (see the head); an error anywhere gives none, so the old rule holds. */
export function defaultVisited(
  shopping: string,
  storesText: string,
  notes: Pick<FetchedNotes, "catalogs" | "today" | "searchRecord"> & { settings?: ShopSettings },
): Record<string, string> {
  try {
    const { settings, ...rest } = notes;
    const input = planInput(shopping, storesText, {
      ...rest,
      withoutSources: true,
      ...(settings ? { includeAppOnly: settings.includeAppOnly } : {}),
    });
    if (input.items.length === 0 || !input.home) return {};
    return visitedFrom(runPlan(input, { today: notes.today, mode: "atMost", ...(settings ? { settings } : {}) }).best);
  } catch {
    return {};
  }
}
