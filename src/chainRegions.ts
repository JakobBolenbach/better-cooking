// The offer region of the markets of a chain (issue #327, ADR 0012 D4 and D13): the stops table has no column for it, so the chain's note keeps it in
// its header (`regions:`, one entry per market id). "Find stores" writes the region the chain's list gave, the migration takes it from the sections
// and the old notes of the beta, and a run keeps the one of the market it asked. The representative market (src/chainUse.ts) reads its region here, so
// Lidl's flyer region and Penny's selling region are known for every stop of the chain, not only for the market the note was fetched for. Pure, no
// Obsidian. Tested in tests/chainRegions.test.ts.

import type { CatalogHeader } from "./priceCatalog";
import { MAX_REGIONS } from "./priceCatalogHeader";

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
