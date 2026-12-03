// What the plan knows of the chains' prices notes, to say why an item has no price (#342, ADR 0012): per readable note the chain, the titles of its
// products and the items it looked for in vain (the misses of its header). Only what the plan has read already (src/fetchedRows.ts,
// src/shopReference.ts), no request and no second parse. Pure, no Obsidian. Tested in tests/shopPlanMissing.test.ts.

import type { ChainRef } from "./chainKeys";
import { daysBetween, MISS_DAYS, pausedUntil } from "./fetchPlan";
import type { FetchedResult } from "./fetchedRows";
import type { CatalogHeader } from "./priceCatalog";
import type { ReferenceScan } from "./shopReference";

/** A readable prices note of a chain the plan used (a candidate chain or a reference chain). */
export interface SourceNote {
  /** The chain's id ("aldi-nord"). */
  id: string;
  /** The chain's name as the page shows it. */
  name: string;
  /** The titles of the products that can be priced today. */
  titles: string[];
  /** The keys the last fetches looked for without finding them, still valid today (src/fetchPlan.ts). */
  misses: string[];
  /**
   * Whether a fetch of this chain looks for list items (the chain has regular prices to fetch and is not paused), so that an item without a miss was not asked
   * yet. A chain with offers only never writes a miss. False for a reference note: `viaReference` says it asks only when the setting and this device's box are on.
   */
  asks: boolean;
  /** The chain fetches offers only (no regular prices): it never writes a miss and never looks for an item. */
  offersOnly: boolean;
  /** The note is a reference chain's that is no candidate of the plan. */
  viaReference?: true;
}

export interface SourcesInput {
  /** The plan's chain candidates (candidate id to chain) and what `fetchedRows` read for them; unset without any note. */
  chains: ReadonlyMap<string, ChainRef>;
  found?: FetchedResult;
  /** The reference chains' notes that were read; unset when no reference is asked for. */
  reference?: ReferenceScan["notes"];
  headers: Readonly<Record<string, CatalogHeader | undefined>>;
  today?: string;
}

/** The notes of the chains the plan read, a chain once (a candidate chain that is also a reference chain gives its titles once). */
export function sourceNotes(input: SourcesInput): SourceNote[] {
  const missesOf = (id: string): string[] =>
    (input.headers[id]?.misses ?? [])
      .filter((m) => input.today === undefined || daysBetween(m.day, input.today) <= MISS_DAYS)
      .map((m) => m.key);
  const out = new Map<string, SourceNote>();
  for (const [candidate, ref] of input.chains)
    if (input.found?.stores[candidate]?.state === "ok")
      out.set(ref.id, {
        id: ref.id,
        name: ref.name,
        titles: input.found.titles[candidate] ?? [],
        misses: missesOf(ref.id),
        offersOnly: !ref.chain?.fetchRegular,
        asks:
          !!ref.chain?.fetchRegular && (input.today === undefined || !pausedUntil(input.headers[ref.id], input.today)),
      });
  for (const r of input.reference ?? [])
    if (!out.has(r.id))
      out.set(r.id, {
        id: r.id,
        name: r.name,
        titles: r.titles,
        misses: missesOf(r.id),
        offersOnly: false,
        asks: false,
        viaReference: true,
      });
  return [...out.values()];
}
