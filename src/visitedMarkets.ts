// The market of each chain that the plan's route visits (ADR 0012 D1 as amended 14.12.2026, #628): the fetch asks that market, so the prices of a chain
// are those of the store the route goes to. The plan is the one the page opens with (mode "at most", every store, the user's settings); a chain that is not
// in it, or whose stop has no market id of the chain's own (a `hand:` or `osm:` id), is absent and keeps the nearest-market rule (src/chainUse.ts).
// The stop of a chain in a set of stores is chosen by the tour alone, never by a price (src/shopStopChoice.ts); only which set wins depends on the prices
// that are loaded, so a fetch can at most change the set, and the next tap asks the stop of that one (one try per store and day, never by itself).
// Pure, no Obsidian, no network. Tested in tests/visitedMarkets.test.ts.

import { CHAINS } from "./chains";
import { planInput, runPlan, type FetchedNotes } from "./shopPlanItems";
import type { ShopSettings } from "./shopPrices";
import { storeId } from "./storesNote";

/** The stop ids the best plan visits, by chain id. */
export function visitedMarkets(
  shopping: string,
  storesText: string,
  notes: Pick<FetchedNotes, "catalogs" | "today" | "searchRecord"> & { settings?: ShopSettings },
): Record<string, string> {
  const { settings, ...rest } = notes;
  const input = planInput(shopping, storesText, {
    ...rest,
    withoutReference: true,
    ...(settings ? { includeAppOnly: settings.includeAppOnly } : {}),
  });
  if (input.items.length === 0 || !input.home) return {};
  const best = runPlan(input, { today: notes.today, mode: "atMost", ...(settings ? { settings } : {}) }).best;
  const out: Record<string, string> = {};
  for (const st of best?.stores ?? []) {
    const chain = CHAINS.find((c) => storeId(c.name) === st.id);
    if (chain && st.stopId) out[chain.id] = st.stopId;
  }
  return out;
}
