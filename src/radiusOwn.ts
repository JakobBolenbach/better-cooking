// Rows of the stops table that the radius search should place through the chain's own source (issue #625, ADR 0012 D4 and D5): a row of a ticked chain
// with a valid market id of the chain but no coordinates (a migrated store) is not found by the towns of the index when its town has no store of the
// index chains. Pure: which rows these are, the Kaufland store files by their ids (first, inside the cap) and the Lidl towns of their addresses (first,
// inside the page budget). Tests: tests/radiusOwn.test.ts.

import { parseQuery } from "./findStores";
import type { ChainId } from "./chains/types";
import type { StoreSlug } from "./chains/kauflandMarkets";
import type { IndexTown } from "./radiusSearch";
import { ownId, type Stop } from "./stops";

/** The rows of the chain without coordinates that have the chain's own id and are not switched off; each id once, in table order. */
export function unplacedRows(known: readonly Stop[], chain: ChainId): Stop[] {
  const seen = new Set<string>();
  const out: Stop[] = [];
  for (const s of known) {
    if (s.chainId !== chain || s.lat !== undefined || s.use === "no" || !ownId(s.id, chain) || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

/**
 * The Kaufland store files to read: the ids of the unplaced rows first, then the candidates of the index towns (each once), at most `cap` in all.
 * `capped` says that candidates were left out by the cap.
 */
export function kauflandFiles(
  own: readonly string[],
  candidates: readonly StoreSlug[],
  cap: number,
): { ids: string[]; capped: boolean } {
  const ids = own.slice(0, cap);
  const have = new Set(ids);
  let capped = own.length > cap;
  for (const c of candidates) {
    if (have.has(c.id)) continue;
    if (ids.length >= cap) {
      capped = true;
      break;
    }
    have.add(c.id);
    ids.push(c.id);
  }
  return { ids, capped };
}

/** The towns the unplaced rows' addresses name ("Street 1, 12345 Town"), as index towns at distance 0, so they come first. */
export function ownTowns(rows: readonly Stop[]): IndexTown[] {
  const out: IndexTown[] = [];
  for (const s of rows) {
    const tail = s.address.split(",").pop() ?? "";
    const { zip, town } = parseQuery(tail);
    if (zip && town) out.push({ town, km: 0 });
  }
  return out;
}
