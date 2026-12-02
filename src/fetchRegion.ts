// Penny prices by selling region, and the region in the Stores note is a text the plugin wrote after a search, or one a person typed or
// pasted (issue #238, #289, ADR 0012 "Markets"). A region that fits the pattern but is unknown gives the prices of another region. The
// region is therefore accepted only from the market list: before a run that has offers to read, a Penny store is looked up in the market
// list again (one request, about 4 MB, once per chain and run), by its id (the postcode of the label is no filter), unless this week's region is known: a fetch
// of this very market and region worked in the current offer week, or a search read the list in this week. The week matters because a
// market moves to its next region at the week change. The list's region (and next region) are used for the run, and written back to the note
// when they differ (a next region that is gone from the list is removed). A store that is not in the list, or has no postcode in its label,
// is not fetched: one that is not in the list is recorded as the attempt with the result `unlisted` ("remove the store, add a market with Find stores"), one whose label has
// no postcode is not a fetch target at all (`noPostcode` in src/fetchPlan.ts: nothing is asked, nothing is recorded, the bar names it). Pure apart from the injected `get`. Tested in tests/fetchRegion.test.ts.

import type { ChainSource, Get, Market } from "./chains/types";
import { defaultWeek, fetchedDay, zipOfLabel } from "./fetchPlan";
import type { PriceCatalog } from "./priceCatalog";

/** Are the two days in the same Monday-to-Sunday week (the week a selling region is valid for)? */
export const sameWeek = (a: string, b: string): boolean => defaultWeek(a).from === defaultWeek(b).from;

/**
 * Did a fetch work for this market with this region in the current week? The note says so with its market, its region and a fetch time
 * with a result that is not a failure. Only then is the region trusted without asking the list. A fetch of an earlier week proves nothing:
 * the market may have moved to its next region since (a stored next region is never rolled over by itself).
 */
export function regionTrusted(note: PriceCatalog | undefined, market: Market, today: string): boolean {
  const h = note?.header;
  const day = fetchedDay(h);
  if (!h || !day || !market.region || !sameWeek(day, today)) return false;
  const result = h.attempt?.result;
  return h.market === market.id && h.region === market.region && (result === "ok" || result === undefined);
}

export type RegionCheck =
  /** The list gives the same region (and next region). */
  | { kind: "same"; market: Market }
  /** The list gives another region: the market to use, and what to write to the note. */
  | { kind: "changed"; market: Market }
  /** The market is not in the list. */
  | { kind: "unknown" }
  /** The label has no postcode to look the market up by: nothing was asked, the market cannot be checked (not "not found"). */
  | { kind: "noPostcode" };

/** Looks the store's market up in the chain's market list by its id (a chain without that falls back to the postcode search); failures of `get` are thrown. */
export async function checkRegion(chain: ChainSource, market: Market, get: Get): Promise<RegionCheck> {
  // A chain without a list has nothing to check the market against: it is used as it is.
  if (!chain.findMarkets) return { kind: "same", market };
  const zip = zipOfLabel(market.label);
  if (!zip) return { kind: "noPostcode" };
  // By id in the whole list: the postcode of the label is no filter (a typed neighbour postcode or a moved market must not make an
  // existing market "gone", and in a dense area it would fall out of the nearest ten).
  const listed = chain.findMarketById
    ? await chain.findMarketById(market.id, get)
    : (await chain.findMarkets({ zip }, get)).markets.find((m) => m.id === market.id);
  if (!listed?.region) return { kind: "unknown" };
  const fresh: Market = { ...market, region: listed.region };
  delete fresh.nextRegion;
  if (listed.nextRegion) fresh.nextRegion = listed.nextRegion;
  const same = listed.region === market.region && (listed.nextRegion ?? "") === (market.nextRegion ?? "");
  return { kind: same ? "same" : "changed", market: fresh };
}
