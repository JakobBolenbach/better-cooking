// Penny prices by selling region, and the region in the Stores note is a text the plugin wrote after a search, or one a person typed or
// pasted (issue #238, #289, ADR 0012 "Markets"). A region that fits the pattern but is unknown gives the prices of another region. The
// region is therefore accepted only from the market list: before a run that has offers to read, a Penny store is looked up in the market
// list again (one request, about 4 MB, once per chain and run), by the postcode in its label, unless this week's region is known: a fetch
// of this very market and region worked in the current offer week, or a search read the list in this week. The week matters because a
// market moves to its next region at the week change. The list's region (and next region) are used for the run, and written back to the note
// when they differ (a next region that is gone from the list is removed). A store that is not in the list, or has no postcode in its label,
// is not fetched: one that is not in the list is recorded as the attempt with the result `unlisted` ("search for it again"), one whose label has
// no postcode is "no market" (nothing is asked, nothing is recorded). Pure apart from the injected `get`. Tested in tests/fetchRegion.test.ts.

import type { ChainSource, Get, Market } from "./chains/types";
import { defaultWeek, fetchedDay } from "./fetchPlan";
import type { PriceCatalog } from "./priceCatalog";

/** The chains whose prices depend on a region that the market list gives. */
export const needsRegionCheck = (chain: ChainSource): boolean => chain.id === "penny";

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

/** The postcode at the end of a market label ("Penny, Hauptstr. 1, 50667 Köln"), or undefined. */
export const zipOfLabel = (label: string): string | undefined => /(?:^|[\s,])(\d{5})\s+[^,\d][^,]*$/.exec(label)?.[1];

export type RegionCheck =
  /** The list gives the same region (and next region). */
  | { kind: "same"; market: Market }
  /** The list gives another region: the market to use, and what to write to the note. */
  | { kind: "changed"; market: Market }
  /** The market is not in the list. */
  | { kind: "unknown" }
  /** The label has no postcode to look the market up by: nothing was asked, the market cannot be checked (not "not found"). */
  | { kind: "noPostcode" };

/** Looks the store's market up in the chain's market list by its postcode; failures of `get` are thrown. */
export async function checkRegion(chain: ChainSource, market: Market, get: Get): Promise<RegionCheck> {
  const zip = zipOfLabel(market.label);
  if (!zip || !chain.findMarkets) return { kind: "noPostcode" };
  const { markets } = await chain.findMarkets({ zip }, get);
  const listed = markets.find((m) => m.id === market.id && m.region);
  if (!listed?.region) return { kind: "unknown" };
  const fresh: Market = { ...market, region: listed.region };
  delete fresh.nextRegion;
  if (listed.nextRegion) fresh.nextRegion = listed.nextRegion;
  const same = listed.region === market.region && (listed.nextRegion ?? "") === (market.nextRegion ?? "");
  return { kind: same ? "same" : "changed", market: fresh };
}
