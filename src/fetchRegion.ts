// Penny prices by selling region, and the region in the Stores note is a text the plugin wrote after a search, or one a person typed or
// pasted (issue #238, #289, ADR 0012 "Markets"). A region that fits the pattern but is unknown gives the prices of another region. The
// region is therefore accepted only from the market list: before a run, a Penny store whose prices note does not show a fetch that worked
// for this very market and region is looked up in the market list again (one request, about 4 MB), by the postcode in its label. The list's
// region (and next region) are used for the run, and written back to the note when they differ. A store that is not in the list (or has no
// postcode in its label) is not fetched ("search for it again"). Pure apart from the injected `get`. Tested in tests/fetchRegion.test.ts.

import type { ChainSource, Get, Market } from "./chains/types";
import type { PriceCatalog } from "./priceCatalog";

/** The chains whose prices depend on a region that the market list gives. */
export const needsRegionCheck = (chain: ChainSource): boolean => chain.id === "penny";

/**
 * Did a fetch work for this market with this region? The note says so with its market, its region and a fetch time with a result that is
 * not a failure. Only then is the region trusted without asking the list (the page's own address and week were checked against it).
 */
export function regionTrusted(note: PriceCatalog | undefined, market: Market): boolean {
  const h = note?.header;
  if (!h || !h.fetched || !market.region) return false;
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
  /** The market is not in the list, or the label has no postcode to look it up by. */
  | { kind: "unknown" };

/** Looks the store's market up in the chain's market list by its postcode; failures of `get` are thrown. */
export async function checkRegion(chain: ChainSource, market: Market, get: Get): Promise<RegionCheck> {
  const zip = zipOfLabel(market.label);
  if (!zip || !chain.findMarkets) return { kind: "unknown" };
  const { markets } = await chain.findMarkets({ zip }, get);
  const listed = markets.find((m) => m.id === market.id && m.region);
  if (!listed?.region) return { kind: "unknown" };
  const fresh: Market = { ...market, region: listed.region };
  delete fresh.nextRegion;
  if (listed.nextRegion) fresh.nextRegion = listed.nextRegion;
  const same = listed.region === market.region && (listed.nextRegion ?? "") === (market.nextRegion ?? "");
  return { kind: same ? "same" : "changed", market: fresh };
}
