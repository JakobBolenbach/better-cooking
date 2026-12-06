// The region of a market that "Find stores" added to the stops table (issue #327, ADR 0012 D1): the table has no column for it, so it goes into the
// chain's prices note (`regions:`). This says whether there is one to remember after an edit of the Stores note, pure: the edit and what the note
// said. Tested in tests/foundRegion.test.ts.

import type { RegionEntry } from "./chainRegions";
import { chainOf } from "./chains";
import type { ChainSource } from "./chains/types";
import type { FoundStop } from "./stopsMerge";
import type { StoresEdit } from "./storesEdit";

export interface FoundRegion {
  chain: ChainSource;
  entry: RegionEntry;
}

/** The entries to remember for one chain after a radius search. */
export interface FoundRegions {
  chain: ChainSource;
  entries: RegionEntry[];
}

/** The chain and region entry to remember for an edit, or undefined: another edit, a market without region, an unknown chain, or a note that was not written. */
export function foundRegionOf(edit: StoresEdit, reason: string | undefined): FoundRegion | undefined {
  if (reason !== "written" || edit.kind !== "addFoundStore") return undefined;
  const chain = chainOf(edit.chain);
  const m = edit.market;
  if (!chain || !m?.region) return undefined;
  return { chain, entry: { id: m.id, region: m.region, ...(m.nextRegion ? { nextRegion: m.nextRegion } : {}) } };
}

/**
 * The regions to remember after a radius search (#402): per chain, the entries of the found stores, only those in the table now when `ids` (the ids of its
 * rows) is given. Without them every Lidl stop of the search would have no region and read the national flyer. A chain the plugin does not know is left out.
 */
export function foundRegionsOf(found: readonly FoundStop[], ids?: ReadonlySet<string>): FoundRegions[] {
  const out = new Map<string, FoundRegions>();
  for (const f of found) {
    const chain = chainOf(f.chain);
    if (!chain || !f.region || (ids && !ids.has(f.id))) continue;
    const entry: RegionEntry = { id: f.id, region: f.region, ...(f.nextRegion ? { nextRegion: f.nextRegion } : {}) };
    const held = out.get(chain.id);
    if (held) held.entries.push(entry);
    else out.set(chain.id, { chain, entries: [entry] });
  }
  return [...out.values()];
}
