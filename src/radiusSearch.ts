// The radius search "Läden in der Nähe" without Obsidian and without network (issue #325, ADR 0012 D5): what lies within the radius of the place,
// nearest first and at most ten per chain (the number of "Find stores", `MAX_MARKETS_PER_CHAIN`); the town index that finds the Kaufland store
// files (the towns with coordinates of the Penny, Aldi Nord and Fristo lists inside radius + 5 km, nearest town first, at most 40 files); the
// pre-filter of the Globus stores, which have no coordinates in any plain page (the centroid of the store's postcode from the lists, then an
// exact pin by Photon for the few that are inside); the Aldi Nord rule with coordinates (the store list decides); and the report per chain
// (found, none in the radius, failed with its reason, not searchable with its one-line reason). Texts are for the UI of the next PR: this file
// gives codes. `buildOutcome` turns what the readers (src/radiusRead.ts) got into the stores to write and the input of `mergeSearch`
// (src/stopsMerge.ts). Pure. Tests: tests/radiusSearch.test.ts, tests/radiusCoverage.test.ts.

import { CHAINS, RADIUS_CHAINS } from "./chains";
import { candidatesFor, MAX_CANDIDATES, type StoreSlug } from "./chains/kauflandMarkets";
import { MAX_TOWN_PAGES } from "./chains/lidlMarkets";
import { FetchFailure, PageChanged, type ChainId, type Market } from "./chains/types";
import { haversineKm } from "./geo";
import { centroids, type Centroids } from "./geocode";

export { centroids, type Centroids };
import { MAX_MARKETS_PER_CHAIN, townKey } from "./marketSearch";
import { foldName } from "./shopPrices";
import { roundTo, type LatLng } from "./stopGeo";
import type { FoundStop } from "./stopsMerge";

/** Stores kept per chain, nearest first: the same ten as "Find stores"; the planner chooses among them for the shortest tour, the map offers them all. */
export const MAX_PER_CHAIN = MAX_MARKETS_PER_CHAIN;
/** Kaufland: towns of the index count up to this far beyond the radius (a store just outside a town of the index). */
export const KAUFLAND_REACH_KM = 5;
/** Store files of one Kaufland search (ADR D5, the cap of `MAX_CANDIDATES`). */
export const MAX_KAUFLAND_FILES = MAX_CANDIDATES;
/** Globus: a store whose postcode has a centroid counts as inside up to this far beyond the radius (median error of a centroid 1.9 km, maximum 4.1). */
export const GLOBUS_MARGIN_KM = 10;
/** Globus: a store known only by the three-digit prefix of its postcode (median 8.9 km, maximum 47.8): a wider margin, so the pin decides. */
export const GLOBUS_PREFIX_MARGIN_KM = 25;
/** Photon requests for Globus pins in one search. */
export const MAX_GLOBUS_PINS = 5;
/** Bytes of one search in all, whatever each chain's own budget says (ADR D5: about 8 MB for the lists, with room). */
export const TOTAL_BYTES = 12 * 1024 * 1024;

export interface Hit {
  market: Market;
  km: number;
}

const placed = (m: Market): m is Market & { lat: number; lon: number } => m.lat !== undefined && m.lon !== undefined;

/** The markets within `radiusKm` of `home`, nearest first; markets without coordinates are not in it. */
export function inRadius(markets: readonly Market[], home: LatLng, radiusKm: number): Hit[] {
  const out: Hit[] = [];
  for (const m of markets) {
    if (!placed(m)) continue;
    const km = haversineKm(home, { lat: m.lat, lng: m.lon });
    if (km <= radiusKm) out.push({ market: m, km });
  }
  return out.sort((a, b) => a.km - b.km);
}

export interface IndexTown {
  town: string;
  km: number;
}

/**
 * The towns of the lists that lie within `reachKm` of `home`, nearest first, each town once (by `townKey`: "Köln" and "Köln-Ostheim" are one).
 * A store without coordinates or town adds nothing. This is the index that tells where Kaufland and Lidl store files are worth reading.
 */
export function townIndex(lists: readonly (readonly Market[])[], home: LatLng, reachKm: number): IndexTown[] {
  const best = new Map<string, IndexTown>();
  for (const list of lists)
    for (const m of list) {
      if (!placed(m) || !m.town) continue;
      const key = townKey(m.town);
      if (!key) continue;
      const km = haversineKm(home, { lat: m.lat, lng: m.lon });
      const old = best.get(key);
      if (km <= reachKm && (!old || km < old.km)) best.set(key, { town: m.town, km });
    }
  return [...best.values()].sort((a, b) => a.km - b.km);
}

/** The Kaufland store files to read: the candidates of each town of the index, the nearest town first, each store once, at most `cap`. */
export function kauflandCandidates(
  stores: StoreSlug[],
  towns: readonly IndexTown[],
  cap = MAX_KAUFLAND_FILES,
): StoreSlug[] {
  const out: StoreSlug[] = [];
  const seen = new Set<string>();
  for (const t of towns) {
    for (const c of candidatesFor(stores, t.town)) {
      if (out.length >= cap) return out;
      if (!seen.has(c.id)) {
        seen.add(c.id);
        out.push(c);
      }
    }
  }
  return out;
}

/** Lidl's payload names the stores of a town and the nearby ones; only the town's own stores have coordinates, and it covers about this many km around the town. */
export const LIDL_REACH_KM = 22;

/**
 * The Lidl towns to read: for each town of the index (nearest first) the sitemap slug that is exactly its name ("Köln" is `koeln`), each slug once.
 * The budget `cap` counts pages (three, ADR D5, two requests each): `pagesOf(slug)` is what a town costs (a town page one, a town with only street pages one per
 * street). A town is taken while pages are left, so the last one may be read only in part (`pages` says how many of it). A town without a page of its
 * own of that name is skipped, never guessed by a prefix. `more` says that pages of the index's towns were left out.
 */
export function lidlTownSlugs(
  slugs: readonly string[],
  towns: readonly IndexTown[],
  cap = MAX_TOWN_PAGES,
  pagesOf: (slug: string) => number = () => 1,
): { picked: { slug: string; pages: number }[]; more: boolean } {
  // Compared folded on both sides ("Köln" and `koeln`, "Mülheim" and `muelheim` are the same town: `foldName` writes umlauts one way).
  const folded = (text: string): string =>
    foldName(text.replace(/-/g, " "))
      .split(" ")
      .map((w) => w.replace(/[^a-z0-9]/g, ""))
      .filter(Boolean)
      .join("-");
  const bySlug = new Map<string, string>();
  for (const slug of slugs) if (!bySlug.has(folded(slug))) bySlug.set(folded(slug), slug);
  const picked: { slug: string; pages: number }[] = [];
  let left = cap;
  let more = false;
  for (const t of towns) {
    // The town as the list wrote it ("Köln-Ostheim" is `koeln-ostheim`, rarely a page), then its head without district ("Köln" is `koeln`): exact both, never a prefix.
    const slug = bySlug.get(folded(t.town)) ?? bySlug.get(folded(townKey(t.town)));
    if (!slug || picked.some((p) => p.slug === slug)) continue;
    if (left <= 0) {
      more = true;
      break;
    }
    const pages = Math.max(1, pagesOf(slug));
    picked.push({ slug, pages: Math.min(pages, left) });
    if (pages > left) more = true;
    left -= Math.min(pages, left);
  }
  return { picked, more };
}

export interface Coverage {
  /** Kaufland stores in the sitemap. */
  stores: number;
  /** Of those, how many are a candidate of at least one town of the index (so a search near them would read their file). */
  covered: number;
}

/** How many Kaufland stores a set of index towns reaches by name (the measure of the ADR's open point): a store is covered when some town's candidates include it. */
export function kauflandCoverage(stores: StoreSlug[], towns: readonly string[]): Coverage {
  const hit = new Set<string>();
  for (const t of new Set(towns.map((x) => townKey(x)).filter(Boolean)))
    for (const c of candidatesFor(stores, t)) hit.add(c.id);
  return { stores: stores.length, covered: hit.size };
}

export interface GlobusPrefilter {
  /** The stores that may be inside the radius, nearest estimate first. */
  near: Market[];
  /** Stores of the whole list with neither a postcode nor a prefix centroid: they cannot be placed, so nothing says whether they are near. */
  unplaced: number;
}

/** The Globus stores that may lie inside the radius, by the centroid of their postcode (margin 10 km) or its prefix (25 km). */
export function globusPrefilter(
  markets: readonly Market[],
  home: LatLng,
  radiusKm: number,
  c: Centroids,
): GlobusPrefilter {
  const scored: { m: Market; km: number }[] = [];
  let unplaced = 0;
  for (const m of markets) {
    const zip = m.zip && /^\d{5}$/.test(m.zip) ? m.zip : "";
    const exact = zip ? c.zip.get(zip) : undefined;
    const point = exact ?? (zip ? c.prefix.get(zip.slice(0, 3)) : undefined);
    if (!point) {
      unplaced++;
      continue;
    }
    const km = haversineKm(home, point);
    if (km <= radiusKm + (exact ? GLOBUS_MARGIN_KM : GLOBUS_PREFIX_MARGIN_KM)) scored.push({ m, km });
  }
  return { near: scored.sort((a, b) => a.km - b.km).map((x) => x.m), unplaced };
}

/** The address text a store is pinned by (Photon) and written with: "Street 1, 44809 Bochum". */
export const addressOf = (m: Pick<Market, "street" | "zip" | "town">): string =>
  [m.street ?? "", [m.zip ?? "", m.town ?? ""].filter(Boolean).join(" ")].filter(Boolean).join(", ");

/** The store as the stops merge takes it (src/stopsMerge.ts); the name carries the town where the chain's own name does not. */
export function foundStop(m: Market & { lat: number; lon: number }, chainName: string): FoundStop {
  const base = m.name || chainName;
  const name = m.town && !base.toLowerCase().includes(m.town.toLowerCase()) ? `${base} ${m.town}` : base;
  return {
    chain: chainName,
    name,
    address: addressOf(m),
    lat: m.lat,
    lng: m.lon,
    id: m.id,
    ...(m.region ? { region: m.region } : {}),
    ...(m.region && m.nextRegion ? { nextRegion: m.nextRegion } : {}),
  };
}

/** Why a chain's search failed. */
export type FailReason = "blocked" | "changed" | "offline" | "server" | "timeout" | "limit" | "cancelled" | "error";

export function failReason(e: unknown): FailReason {
  if (e instanceof PageChanged) return "changed";
  if (e instanceof FetchFailure) {
    if (e.kind === "tooLarge") return "changed";
    if (e.kind === "refused") return "error";
    // The big-file rules of the price fetch (`busy`, `another`, `spent`) are budgets too; a radius search reads no big file.
    if (e.kind === "busy" || e.kind === "another" || e.kind === "spent") return "limit";
    return e.kind;
  }
  return "error";
}

/** Chains the search never reads, with the one-line reason (ADR 0012 D5, owner input 8). EDEKA and REWE are not here: their market is picked on its own (ADR 0012 "Amended 05.12.2026", ADR 0018). */
export type NotSearchableWhy = "terms" | "bot" | "noPrices";
export const NOT_SEARCHABLE: readonly { id: string; name: string; why: NotSearchableWhy }[] = [
  { id: "netto", name: "Netto", why: "bot" },
  { id: "dm", name: "dm", why: "noPrices" },
  { id: "rossmann", name: "Rossmann", why: "bot" },
];

/** Notes on a result that is complete as far as it goes. */
export type Hint =
  /** Kaufland: only towns with known coordinates were searched (ADR D5). */
  | "townsOnly"
  /** Kaufland: more candidate files than the cap; the nearest towns were read. Lidl: more towns than the three read. */
  | "capped"
  /** Lidl: the radius is larger than the area its town data covers (about 22 km around a town). */
  | "reach"
  /** The reading was cut by a limit or a cancel; what was read is in the result, rows of earlier searches stay. */
  | "cut"
  /** Aldi Nord: no store in the radius and Aldi Süd stops were found: "no Aldi Nord store here, Aldi Süd is the one here". */
  | "suedHere"
  /** Globus: some stores could not be pinned (no postcode centroid, a Photon failure or no hit): their position is missing. */
  | "pinsMissing"
  /** Kaufland, Lidl, Globus: a list of the town index could not be read (the reason is on the report), so towns may be missing from it. */
  | "indexGaps"
  /** Aldi Süd: the stores come from OpenStreetMap through one Overpass query, best effort ("best effort, OpenStreetMap"). Its result is always `incomplete`. */
  | "bestEffort";

export type ReportStatus = "found" | "none" | "failed" | "notSearchable";

export interface ChainReport {
  /** The chain id ("penny") or, for a chain that is not searched, its short name ("rewe"). */
  id: string;
  name: string;
  status: ReportStatus;
  /** Stores inside the radius (before the cut to ten). */
  inRadius: number;
  /** Stores kept (at most ten) and written to the stops table. */
  kept: number;
  /** `failed`: why. Also on a result that is cut by a failure of a part (Globus: the pins), so the page can say what went wrong. */
  reason?: FailReason;
  /** `notSearchable`: why. */
  why?: NotSearchableWhy;
  hints: Hint[];
  /** Stores of the list without coordinates (Penny: one of 2134). */
  noCoordinates: number;
  /** Globus: stores inside the radius (by the pre-filter) whose pin is missing. */
  pinsMissing?: number;
  /** Globus: stores of the whole list that no postcode centroid can place; they cut nothing and are not "missing in the radius". */
  unplaced?: number;
  /**
   * The result may lack stores that are there: the reading was cut (a limit, a failed part), a list of the town index is missing, Globus pins are
   * missing, the chain is found through towns only (Kaufland, Lidl: `townsOnly`), or its stores come from OpenStreetMap, best effort (Aldi Süd:
   * always, hint `bestEffort`). A `none` with `incomplete` is "none found", not "none there":
   * the planner treats it like a failed search (ADR 0012 D8 rule 3), the chain stays a candidate, and the stored rows of earlier searches stay
   * (the same holds for a reading that was cut or capped, found or not: see `removesRows`).
   * `incomplete` on a `found` report means only "more stores may exist" (Kaufland, Lidl through towns, Aldi Süd always); it acts on
   * `removesRows` and rule (3) only for `none`.
   */
  incomplete: boolean;
}

/** What a reader got for one chain. */
export interface ChainRead {
  /** The stores read, with the coordinates the list (or a pin, or Overpass) gave. */
  markets: Market[];
  /** The reading failed: the chain is `failed` and its rows stay as they were. */
  error?: FailReason;
  /** A limit, a cancel or a failure of a part (Globus pins) ended the reading early; what was read is in `markets`. */
  cut?: boolean;
  /** Why the reading was cut, where a failure caused it (the report says it). */
  cutReason?: FailReason;
  hints?: Hint[];
  pinsMissing?: number;
  unplaced?: number;
}

export interface Outcome {
  reports: ChainReport[];
  found: FoundStop[];
  /** Chains whose search failed (input of the merge: rows stay). */
  failed: string[];
  /** Chains whose search was complete enough to remove rows the search wrote (input of the merge). */
  searched: string[];
}

const NAME = new Map<string, string>(CHAINS.map((c) => [c.id, c.name]));

/**
 * Whether a chain's result may remove the rows an earlier search wrote (`searched` of the merge). Only a reading that looked at everything it
 * meant to: not cut, not capped (more towns or files than were read), and not a `none` that is incomplete ("none found", not "none there").
 * A `found` result through towns only may remove stale rows: what it found is there, and the rest of the chain's rows were looked for.
 */
function removesRows(read: ChainRead, hints: readonly Hint[], status: ReportStatus, incomplete: boolean): boolean {
  return !read.cut && !hints.includes("capped") && !(status === "none" && incomplete);
}

const INCOMPLETE_HINTS: readonly Hint[] = ["townsOnly", "pinsMissing", "indexGaps", "bestEffort"];

function failedReport(id: string, name: string, noCoordinates: number, reason: FailReason): ChainReport {
  return { id, name, status: "failed", inRadius: 0, kept: 0, reason, hints: [], noCoordinates, incomplete: false };
}

/** The report of one chain's reading, and the stores it contributes. */
function chainReport(
  id: string,
  name: string,
  read: ChainRead,
  home: LatLng,
  radiusKm: number,
): { report: ChainReport; stops: FoundStop[]; removes: boolean } {
  const noCoordinates = read.markets.filter((m) => !placed(m)).length;
  if (read.error) return { report: failedReport(id, name, noCoordinates, read.error), stops: [], removes: false };
  const hits = inRadius(read.markets, home, radiusKm);
  const kept = hits.slice(0, MAX_PER_CHAIN);
  const hints = [...(read.hints ?? [])];
  // Aldi Süd is OpenStreetMap data and may lack a store that is there: whatever the query answered, the result is best effort.
  if (id === "aldi-sued" && !hints.includes("bestEffort")) hints.push("bestEffort");
  if (read.cut) hints.push("cut");
  const status: ReportStatus = kept.length ? "found" : "none";
  const incomplete = !!read.cut || INCOMPLETE_HINTS.some((h) => hints.includes(h));
  return {
    report: {
      id,
      name,
      status,
      inRadius: hits.length,
      kept: kept.length,
      hints,
      noCoordinates,
      incomplete,
      ...(read.cutReason ? { reason: read.cutReason } : {}),
      ...(read.pinsMissing ? { pinsMissing: read.pinsMissing } : {}),
      ...(read.unplaced ? { unplaced: read.unplaced } : {}),
    },
    stops: kept.map((h) => foundStop(h.market as Market & { lat: number; lon: number }, name)),
    removes: removesRows(read, hints, status, incomplete),
  };
}

/** The reports and the stores to write, from what was read. `ticked` are the chains the user chose (in the order of the chain list). */
export function buildOutcome(
  home: LatLng,
  radiusKm: number,
  ticked: readonly ChainId[],
  reads: ReadonlyMap<string, ChainRead>,
): Outcome {
  const reports: ChainReport[] = [];
  const found: FoundStop[] = [];
  const failed: string[] = [];
  const searched: string[] = [];
  for (const id of RADIUS_CHAINS.map((c) => c.id).filter((c) => ticked.includes(c))) {
    const read = reads.get(id);
    if (!read) continue;
    const { report, stops, removes } = chainReport(id, NAME.get(id) ?? id, read, home, radiusKm);
    reports.push(report);
    found.push(...stops);
    if (report.status === "failed") failed.push(id);
    else if (removes) searched.push(id);
  }
  const nord = reports.find((r) => r.id === "aldi-nord");
  const sued = reports.find((r) => r.id === "aldi-sued");
  if (nord?.status === "none" && sued && sued.kept > 0) nord.hints.push("suedHere");
  for (const n of NOT_SEARCHABLE)
    reports.push({
      id: n.id,
      name: n.name,
      status: "notSearchable",
      inRadius: 0,
      kept: 0,
      why: n.why,
      hints: [],
      noCoordinates: 0,
      incomplete: false,
    });
  return { reports, found, failed, searched };
}

/** The rounded place, as the search reads and sends it (2 decimals, ADR D2). */
export const roundedPlace = (p: LatLng): LatLng => ({ lat: roundTo(p.lat, 2), lng: roundTo(p.lng, 2) });
