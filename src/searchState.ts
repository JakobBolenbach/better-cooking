// What the last radius search found for each chain, kept on this device (issue #337, ADR 0012 D8 candidate rule (3), "Engineer choice: where the result is kept"):
// the Stores note keeps the stops, but not the answer "the search ran completely and found nothing" or "it could not run", which the planner needs. A tap of
// "search" writes it here (local storage, not synchronised, not in the vault); the plan reads it only while the place and the radius of the Stores note are the
// ones it was made for. `none`: the search read the chain's list completely and found no store in the radius. `failed`: it could not run, failed, or was
// incomplete and found nothing (Aldi Süd, found through OpenStreetMap, is always incomplete); for the planner both are "could not run". A chain that was found is
// not kept: its stops are in the note. The offer regions of the stores a search found are kept too (`regions`, #402): the table has no column for them and a
// search never creates a prices note, so the plan, the Stores page and the first fetch read them here until the note has them. Pure, no Obsidian. Tested in tests/searchState.test.ts.

import { mergeRegions, type RegionEntry } from "./chainRegions";
import type { LatLng } from "./geo";
import type { ChainReport } from "./radiusSearch";
import { ownValue, setOwn } from "./ownKeys";

export type SearchState = "none" | "failed";

/** What is stored: the place and radius of the search, the day, the state per chain id. */
export interface StoredSearch {
  at: string;
  day: string;
  chains: Record<string, SearchState>;
  /** The regions of the stores the search found, per chain id (the offer region of a Lidl store, the selling region of a Penny store). */
  regions?: Record<string, RegionEntry[]>;
}

/** The regions found, per chain id. */
export type RegionsByChain = Readonly<Record<string, readonly RegionEntry[]>>;

/** The key of a place and radius (the place at 2 decimals, as the note keeps it). */
export const searchKey = (home: LatLng, radius: number): string =>
  `${home.lat.toFixed(2)},${home.lng.toFixed(2)},${radius}`;

/** The state of one chain's report, or undefined when its stops are in the note (found) or the chain is not searched. */
export function stateOf(r: Pick<ChainReport, "status" | "incomplete">): SearchState | undefined {
  if (r.status === "failed") return "failed";
  if (r.status === "none") return r.incomplete ? "failed" : "none";
  return undefined;
}

/** The record after a search: the chains it searched replace their old state (a `failed` keeps an earlier `none`), the others keep it while the place and radius are the same. */
export function recordSearch(
  prev: unknown,
  home: LatLng,
  radius: number,
  reports: readonly Pick<ChainReport, "id" | "status" | "incomplete">[],
  day: string,
): StoredSearch {
  const at = searchKey(home, radius);
  const old = readStored(prev);
  const chains: Record<string, SearchState> = old && old.at === at ? { ...old.chains } : {};
  for (const r of reports) {
    if (r.status === "notSearchable") continue;
    const s = stateOf(r);
    // A search that failed does not undo what an earlier one of the same place and radius read completely: the list showed no store in the radius (D5, D8).
    if (s === "failed" && ownValue(chains, r.id) === "none") continue;
    if (s) setOwn(chains, r.id, s);
    else delete chains[r.id];
  }
  return { at, day, chains, ...(old && old.at === at && old.regions ? { regions: old.regions } : {}) };
}

/** The record after a search found stores with regions: they join the ones of the same place and radius (the later entry of a market wins); another place starts afresh. */
export function recordRegions(
  prev: unknown,
  home: LatLng,
  radius: number,
  found: Readonly<Record<string, readonly RegionEntry[]>>,
  day: string,
): StoredSearch {
  const at = searchKey(home, radius);
  const old = readStored(prev);
  const same = old && old.at === at ? old : undefined;
  const regions: Record<string, RegionEntry[]> = { ...(same?.regions ?? {}) };
  for (const [id, entries] of Object.entries(found))
    if (entries.length) regions[id] = mergeRegions(regions[id] ?? [], entries);
  return { at, day, chains: { ...(same?.chains ?? {}) }, regions };
}

function readStored(raw: unknown): StoredSearch | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  if (typeof o.at !== "string" || typeof o.day !== "string" || !o.chains || typeof o.chains !== "object")
    return undefined;
  const chains: Record<string, SearchState> = {};
  for (const [id, v] of Object.entries(o.chains as Record<string, unknown>))
    if (v === "none" || v === "failed") chains[id] = v;
  return { at: o.at, day: o.day, chains, ...readRegions(o.regions) };
}

function readRegions(raw: unknown): { regions: Record<string, RegionEntry[]> } | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const regions: Record<string, RegionEntry[]> = {};
  for (const [id, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const ok = list.flatMap((e: unknown): RegionEntry[] => {
      const r = e && typeof e === "object" ? (e as Record<string, unknown>) : {};
      if (typeof r.id !== "string" || typeof r.region !== "string") return [];
      return [
        { id: r.id, region: r.region, ...(typeof r.nextRegion === "string" ? { nextRegion: r.nextRegion } : {}) },
      ];
    });
    if (ok.length) regions[id] = ok;
  }
  return Object.keys(regions).length ? { regions } : undefined;
}

/** The states that hold for this place and radius; none for another place, another radius, or a value that cannot be read. */
export function searchesFor(raw: unknown, home: LatLng | undefined, radius: number): Record<string, SearchState> {
  const s = readStored(raw);
  return s && home && s.at === searchKey(home, radius) ? s.chains : {};
}

/** The regions the searches of this place and radius found, per chain id; none for another place, another radius, or a value that cannot be read. */
export function foundRegionsFor(raw: unknown, home: LatLng | undefined, radius: number): RegionsByChain {
  const s = readStored(raw);
  return s && home && s.at === searchKey(home, radius) ? (s.regions ?? {}) : {};
}
