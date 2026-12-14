// The offer region of the markets of a chain (issue #327, ADR 0012 D4 and D13): the stops table has no column for it, so the chain's note keeps it in
// its header (`regions:`, one entry per market id). "Find stores" writes the region the chain's list gave (into a note that is there, only for the stores of the table), the first
// run writes the ones a store search found (src/searchState.ts, ChainRun.found) into the note it creates, the migration takes it from the sections
// and the old notes of the beta, and a run keeps the one of the market it asked. The representative market (src/chainUse.ts) reads its region here, so
// Lidl's flyer region and Penny's selling region are known for every stop of the chain, not only for the market the note was fetched for. Pure, no
// Obsidian. Tested in tests/chainRegions.test.ts.

import type { CatalogHeader } from "./priceCatalog";
import { MAX_REGIONS } from "./priceCatalogHeader";
import type { ChainTarget } from "./chainUse";
import { hasOfferRegion } from "./chains/lidlPayload";
import type { Stop } from "./stops";

export type RegionEntry = NonNullable<CatalogHeader["regions"]>[number];

/** The region the header knows for a market id: its list first, then the one of the market the note was fetched for. */
export function regionOfMarket(header: CatalogHeader | undefined, id: string): RegionEntry | undefined {
  const listed = header?.regions?.find((r) => r.id === id);
  if (listed) return listed;
  return header?.market === id && header.region
    ? { id, region: header.region, ...(header.nextRegion ? { nextRegion: header.nextRegion } : {}) }
    : undefined;
}

/** The list with the entry set: the entry of the same market id is replaced, a new one goes last, the oldest go beyond the limit. */
export function withRegion(list: readonly RegionEntry[] | undefined, entry: RegionEntry): RegionEntry[] {
  return [...(list ?? []).filter((r) => r.id !== entry.id), entry].slice(-MAX_REGIONS);
}

/** The entries of `later` set over `earlier` (the later one wins per market id). */
export function mergeRegions(earlier: readonly RegionEntry[], later: readonly RegionEntry[]): RegionEntry[] {
  return later.reduce<RegionEntry[]>((acc, e) => withRegion(acc, e), [...earlier]);
}

/**
 * The region of a stop's market: the chain's note first (`regionOfMarket`), then the one a store search found (`found`, kept on the device while
 * the note does not hold it, src/searchState.ts), else the one of a store section of the beta.
 */
export function regionOfStop(
  stop: Pick<Stop, "id" | "region" | "nextRegion">,
  header: CatalogHeader | undefined,
  found: readonly RegionEntry[] = [],
): RegionEntry | undefined {
  return (
    regionOfMarket(header, stop.id ?? "") ??
    found.find((r) => r.id === stop.id) ??
    (stop.region
      ? { id: stop.id ?? "", region: stop.region, ...(stop.nextRegion ? { nextRegion: stop.nextRegion } : {}) }
      : undefined)
  );
}

/**
 * Does the run of a chain read the national flyer because the region of its market is unknown (ADR 0012 "One chain, one flyer", owner answer E1 of
 * 05.12.2026)? It asks the target the run uses (src/chainUse.ts `chainTargets`: the used stop nearest to the place, or the one the plan visits when the offers are due, #628), so the plan says what the run does; the Stores page's hint asks the nearest-first one. A target without a market (no Lidl stop in use, or none with Lidl's own id) has no question.
 */
export const lidlRegionUnknown = (target: Pick<ChainTarget, "market"> | undefined): boolean =>
  !!target?.market && !hasOfferRegion(target.market.region);
