// The region of a market that "Find stores" added to the stops table (issue #327, ADR 0012 D1): the table has no column for it, so it goes into the
// chain's prices note (`regions:`). This says whether there is one to remember after an edit of the Stores note, pure: the edit and what the note
// said. Tested in tests/foundRegion.test.ts.

import type { RegionEntry } from "./chainRegions";
import { chainOf } from "./chains";
import type { ChainSource } from "./chains/types";
import type { StoresEdit } from "./storesEdit";

export interface FoundRegion {
  chain: ChainSource;
  entry: RegionEntry;
}

/** The chain and region entry to remember for an edit, or undefined: another edit, a market without region, an unknown chain, or a note that was not written. */
export function foundRegionOf(edit: StoresEdit, reason: string | undefined): FoundRegion | undefined {
  if (reason !== "written" || edit.kind !== "addFoundStore") return undefined;
  const chain = chainOf(edit.chain);
  const m = edit.market;
  if (!chain || !m?.region) return undefined;
  return { chain, entry: { id: m.id, region: m.region, ...(m.nextRegion ? { nextRegion: m.nextRegion } : {}) } };
}
