// Merging the result of a radius search into the stops table (issue #322, ADR 0012 D4 "A new search merges, it does not replace"), as a pure
// function over the rows already read and the stores the search found. The rules: a row of the table keeps its Use and its hand edits; rows
// without coordinates (kinds (a) and (b)) are never removed, and a search never matches one by name; a found store whose id is the id of a
// row fills in that row's coordinates and address, when they are empty, and nothing else; only rows the search wrote itself (Use `auto`, a
// chain or `osm:` id and coordinates) are removed when the search no longer finds them, and not for a chain whose search failed; rows with
// Use `yes` or `no` that lie outside the radius stay and are marked; new stores are added with `auto`. Found text is untrusted: it is cleaned
// here (tags, control characters, length) and made harmless only when it is written (src/stopsWrite.ts), so the order is clean first,
// defuse last. Pure, no Obsidian. Tested in tests/stopsMerge.test.ts.

import { cleanText } from "./chains/common";
import { distanceKm, inGermany, roundTo, type LatLng } from "./stopGeo";
import { chainIdOf, idKey, idValid, type InvalidStopRow, type Stop, type StopRow } from "./stops";

/** A store from a chain's own list or from OpenStreetMap, as a source parser gives it. */
export interface FoundStop {
  chain: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
  /** The chain's market id or `osm:node/<n>`, `osm:way/<n>`. A `hand:` id is no result of a search. */
  id: string;
}

export interface MergeInput {
  found: readonly FoundStop[];
  /** The place and radius (km) of the search; without a place nothing is checked against the radius. */
  home?: LatLng;
  radius: number;
  /** Chains whose search failed (a refusal, a 502): their rows stay as they were. */
  failed?: readonly string[];
  /**
   * The chains this search covered; only their rows can be removed. Required, so that a caller never forgets it: a chain that is not
   * searched (REWE, EDEKA, Netto, dm, Rossmann, ADR 0012 D5) keeps all its rows, also the ones that carry an id and coordinates.
   */
  searched: readonly string[];
}

export interface MergedStop {
  stop: Stop;
  /** The row of the table it comes from; undefined for a new row. */
  from?: StopRow;
  /** Coordinates or address were filled in (an existing row). */
  changed: boolean;
  /** Use is `yes` or `no` and the stop lies outside the radius: shown as "outside the radius", the user removes it. */
  outside: boolean;
}

export interface MergeCounts {
  added: number;
  /** Rows that got coordinates or an address from a found store of the same id. */
  filled: number;
  removed: number;
  outside: number;
  /** Found stores that failed their check (coordinates, id) and were not used. */
  dropped: number;
  /** Found stores outside the radius, not added. */
  ignored: number;
  /** Chains whose rows stayed as they were because their search failed. */
  failed: string[];
}

export interface MergeResult {
  /** Existing rows in note order (as they stay), then the new ones. */
  rows: MergedStop[];
  /** Existing rows that are removed. */
  removed: StopRow[];
  counts: MergeCounts;
}

/** A row the search wrote itself: Use `auto`, a chain or `osm:` id (not `hand:`) and coordinates. */
export const searchWritten = (s: Stop): boolean =>
  s.use === "auto" && s.lat !== undefined && !!s.id && !s.id.startsWith("hand:");

/** A found store after the checks (coordinates and id are there). */
type Located = Stop & { lat: number; lng: number; id: string };

function stopFrom(f: FoundStop): Located | undefined {
  const chain = cleanText(f.chain, 40);
  const chainId = chainIdOf(chain);
  const name = cleanText(f.name, 80);
  const id = typeof f.id === "string" ? f.id.trim() : "";
  if (!inGermany(f.lat, f.lng) || !id || id.startsWith("hand:") || !idValid(id, chainId) || (!name && !chain))
    return undefined;
  return {
    chain,
    ...(chainId ? { chainId } : {}),
    name,
    address: cleanText(f.address, 160),
    lat: roundTo(f.lat, 5),
    lng: roundTo(f.lng, 5),
    id,
    use: "auto",
  };
}

const outsideOf = (s: Stop, home: LatLng | undefined, radius: number): boolean =>
  !!home &&
  s.lat !== undefined &&
  s.lng !== undefined &&
  (s.use === "yes" || s.use === "no") &&
  distanceKm(home, { lat: s.lat, lng: s.lng }) > radius;

/**
 * The rows after the search; see the rules above. `existing` are the valid rows of the table, in note order; `invalid` are its invalid rows,
 * whose ids (when they pass their own check) count as known, so a search does not add a second row for a store that is in the table.
 */
export function mergeStops(
  existing: readonly StopRow[],
  input: MergeInput,
  invalid: readonly InvalidStopRow[] = [],
): MergeResult {
  const counts: MergeCounts = { added: 0, filled: 0, removed: 0, outside: 0, dropped: 0, ignored: 0, failed: [] };
  const chains = (list: readonly string[]) => new Set(list.map((c) => chainIdOf(c)).filter((c): c is string => !!c));
  const failed = chains(input.failed ?? []);
  counts.failed = [...failed];
  const searched = chains(input.searched);

  // `found`: every store that passed the checks (fills a row of the same id); `inside`: those inside the radius (added, and the proof that a row is still found).
  const found = new Map<string, Located>();
  const inside = new Set<string>();
  for (const f of input.found) {
    const stop = stopFrom(f);
    if (!stop) counts.dropped++;
    else if (stop.chainId && failed.has(stop.chainId)) continue;
    else {
      const key = idKey(stop.chainId, stop.id);
      if (found.has(key)) continue;
      found.set(key, stop);
      if (!input.home || distanceKm(input.home, stop) <= input.radius) inside.add(key);
      else counts.ignored++;
    }
  }

  const known = new Set<string>();
  for (const r of existing) if (r.stop.id) known.add(idKey(r.stop.chainId, r.stop.id));
  for (const r of invalid) if (r.key) known.add(r.key);
  const seen = new Set<string>();
  const rows: MergedStop[] = [];
  const removed: StopRow[] = [];
  for (const r of existing) {
    const key = r.stop.id ? idKey(r.stop.chainId, r.stop.id) : undefined;
    const first = !!key && !seen.has(key);
    if (key) seen.add(key);
    const chain = r.stop.chainId ?? "";
    const covered = !failed.has(chain) && searched.has(chain);
    if (searchWritten(r.stop) && covered && !(key && inside.has(key))) {
      removed.push(r);
      counts.removed++;
      continue;
    }
    // A hand-made row with `auto` is filled only by a store inside the radius; otherwise two equal searches would remove it as a search row.
    const hit = first && key && (r.stop.use !== "auto" || inside.has(key)) ? found.get(key) : undefined;
    const stop: Stop = hit
      ? {
          ...r.stop,
          ...(r.stop.lat === undefined ? { lat: hit.lat, lng: hit.lng } : {}),
          address: r.stop.address || hit.address,
        }
      : r.stop;
    const changed = stop.lat !== r.stop.lat || stop.address !== r.stop.address;
    if (changed) counts.filled++;
    const outside = outsideOf(stop, input.home, input.radius);
    if (outside) counts.outside++;
    rows.push({ stop, from: r, changed, outside });
  }
  for (const key of inside)
    if (!known.has(key)) {
      rows.push({ stop: found.get(key)!, changed: false, outside: false });
      counts.added++;
    }
  return { rows, removed, counts };
}
