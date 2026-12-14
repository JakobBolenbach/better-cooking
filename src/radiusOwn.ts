// Rows of the stops table that the radius search should place through the chain's own source (issue #625, ADR 0012 D4 and D5): a row of a ticked chain
// with a valid market id of the chain but no coordinates (a migrated store) is not found by the towns of the index when its town has no store of the
// index chains. Pure: which rows these are, the Kaufland store files by their ids (first, inside the cap) and the Lidl towns of their addresses (first,
// inside the page budget). Tests: tests/radiusOwn.test.ts.

import { parseQuery } from "./findStores";
import type { ChainId } from "./chains/types";
import type { StoreSlug } from "./chains/kauflandMarkets";
import type { IndexTown } from "./radiusTowns";
import { STORE_ID } from "./chains/kauflandData";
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

/** Most Lidl pages (of the 3) that the towns of rows of the note may take. */
export const MAX_OWN_LIDL_PAGES = 1;

/** Most store files of the Kaufland search that rows of the note may take (of the 40): the rest stays for the places near the user. */
export const MAX_OWN_KAUFLAND = 10;

/**
 * The Kaufland store files to read: the ids of the unplaced rows first (at most MAX_OWN_KAUFLAND; an id that is not in the sitemap is a closed
 * store and is skipped, no request; an id that does not fit the pattern is never put into an address), then the candidates of the index towns
 * (each once), at most `cap` in all. `capped` says that candidates of the index towns were left out by the cap (not own ids left out by theirs).
 */
export function kauflandFiles(
  own: readonly string[],
  candidates: readonly StoreSlug[],
  cap: number,
  inSitemap: ReadonlySet<string>,
): { ids: string[]; capped: boolean } {
  const usable = own.filter((id) => STORE_ID.test(id) && inSitemap.has(id));
  const ids = usable.slice(0, Math.min(MAX_OWN_KAUFLAND, cap));
  const have = new Set(ids);
  // Own ids left out by their cap of 10 do not make the search incomplete: only candidates of the places near the user that were left out do.
  let capped = false;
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

/**
 * The towns the unplaced rows' addresses name, as index towns at distance 0, so they come first. Only the form the plugin writes is read
 * ("Street 1, 12345 Town": the last part after a comma, with a postcode); any other form (no postcode, no comma) names no town and does nothing.
 */
export function ownTowns(rows: readonly Stop[]): IndexTown[] {
  const out: IndexTown[] = [];
  for (const s of rows) {
    const tail = s.address.split(",").pop() ?? "";
    const { zip, town } = parseQuery(tail);
    if (zip && town) out.push({ town, km: 0 });
  }
  return out;
}
