// Merging the result of a radius search into the stops table (issue #322, ADR 0012 D4 "A new search merges, it does not replace"), as a pure
// function over the rows already read and the stores the search found. The rules: a row of the table keeps its Use and its hand edits; rows
// without coordinates (kinds (a) and (b)) are never removed, and a search never matches one by name; a found store whose id is the id of a
// row fills in that row's coordinates and address, when they are empty, and nothing else; only rows the search wrote itself are removed when
// the search no longer finds them, and not for a chain whose search failed. "Wrote itself" is recorded, not guessed from the form of the row:
// the ids of the rows a search added are kept in the front matter list `stops-search` (ADR 0012 amended 02.12.2026), so a row the user made
// by hand stays the user's even after a search filled in its coordinates; rows with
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
  /** The offer or selling region the chain's list gave (Lidl, Penny); the table has no column for it, the chain's prices note keeps it (src/foundRegion.ts). */
  region?: string;
  nextRegion?: string;
}

export interface MergeInput {
  found: readonly FoundStop[];
  /** The place and radius (km) of the search; without a place nothing is checked against the radius. */
  home?: LatLng;
  radius: number;
  /**
   * Stores read for rows of the note that have an id but no coordinates (#625), whatever their distance: they only fill the coordinates and address
   * of a row of the same id (a row `yes` or `no` outside the radius is then marked), never add a row. A row with `auto` is still filled only by a store inside the radius.
   */
  fill?: readonly FoundStop[];
  /** Chains whose search failed (a refusal, a 502): their rows stay as they were. */
  failed?: readonly string[];
  /**
   * The chains this search covered; only their rows can be removed. Required, so that a caller never forgets it: a chain that is not
   * searched (EDEKA, REWE, Netto, dm, Rossmann, ADR 0012 D5) keeps all its rows, also the ones that carry an id and coordinates.
   */
  searched: readonly string[];
  /** The id keys (`idKey`) of the rows an earlier search added, from the front matter list `stops-search`; only these rows can be removed. */
  written: readonly string[];
}

export interface MergedStop {
  stop: Stop;
  /** The row of the table it comes from; undefined for a new row. */
  from?: StopRow;
  /** Coordinates or address were filled in (an existing row). */
  changed: boolean;
  /** Use is `yes` or `no` and the stop lies outside the radius: it stays in the note because the user set it so (the list shows it with the mark "outside the radius · set by you"). */
  outside: boolean;
}

export interface MergeCounts {
  added: number;
  /** Rows that got coordinates or an address from a found store of the same id. */
  filled: number;
  removed: number;
  /** Rows of earlier places taken out after the merge, whatever the chain's search did (src/storesPrune.ts); counted apart from `removed`. */
  pruned: number;
  /** Chains whose search failed and that lost rows of earlier places anyway (ids). */
  prunedFailed: string[];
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
  /** The id keys of the rows the search added, now: the earlier ones that stay in the table plus the new ones (to write to `stops-search`). */
  written: string[];
}

/** The shape a row the search wrote has: Use `auto`, a chain or `osm:` id (not `hand:`) and coordinates. It is necessary, not sufficient: the id must also be in the `stops-search` list. */
export const searchShaped = (s: Stop): boolean =>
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
  const counts: MergeCounts = {
    added: 0,
    filled: 0,
    removed: 0,
    pruned: 0,
    prunedFailed: [],
    outside: 0,
    dropped: 0,
    ignored: 0,
    failed: [],
  };
  const chains = (list: readonly string[]) => new Set(list.map((c) => chainIdOf(c)).filter((c): c is string => !!c));
  const failed = chains(input.failed ?? []);
  counts.failed = [...failed];
  const searched = chains(input.searched);
  const wrote = new Set(input.written);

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

  // `fillable`: the fill-only stores that lie inside the radius, which may fill a row with `auto` (the top ten cut is about adding rows, not about filling them); a row the search wrote itself stays under the rule of D4 above.
  const fillable = new Set<string>();
  for (const f of input.fill ?? []) {
    const stop = stopFrom(f);
    if (stop && !(stop.chainId && failed.has(stop.chainId))) {
      const key = idKey(stop.chainId, stop.id);
      if (!found.has(key)) found.set(key, stop);
      if (!wrote.has(key) && (!input.home || distanceKm(input.home, stop) <= input.radius)) fillable.add(key);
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
    if (key && wrote.has(key) && searchShaped(r.stop) && covered && !inside.has(key)) {
      removed.push(r);
      counts.removed++;
      continue;
    }
    // A row with `no` is not searched for (src/radiusOwn.ts `unplacedRows`), but a store that was read anyway fills its coordinates (D4).
    // A hand-made row with `auto` is filled only by a store inside the radius (a store outside it is no match for this search); the fill never adds its id to `wrote`.
    const hit =
      first && key && (r.stop.use !== "auto" || inside.has(key) || fillable.has(key)) ? found.get(key) : undefined;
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
  const written = new Set<string>();
  for (const m of rows) {
    const k = m.stop.id ? idKey(m.stop.chainId, m.stop.id) : "";
    if (wrote.has(k)) written.add(k);
  }
  for (const key of inside)
    if (!known.has(key)) {
      rows.push({ stop: found.get(key)!, changed: false, outside: false });
      written.add(key);
      counts.added++;
    }
  return { rows, removed, counts, written: [...written] };
}
