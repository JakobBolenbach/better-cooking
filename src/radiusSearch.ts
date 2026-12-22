// The radius search "Läden in der Nähe" without Obsidian and without network (issue #325, ADR 0012 D5): what lies within the radius of the place,
// nearest first and at most ten per chain (the number of "Find stores", `MAX_MARKETS_PER_CHAIN`); the town index that finds the Kaufland store
// files (the towns with coordinates of the Penny, Aldi Nord and Fristo lists inside radius + 5 km, nearest town first, at most 40 files); the
// pre-filter of the Globus stores, which have no coordinates in any plain page (the centroid of the store's postcode from the lists, then an
// exact pin by Photon for the few that are inside); the Aldi Nord rule with coordinates (the store list decides); and the report per chain
// (found, none in the radius, failed with its reason, not searchable with its one-line reason). Texts are for the UI of the next PR: this file
// gives codes. `buildOutcome` turns what the readers (src/radiusRead.ts) got into the stores to write and the input of `mergeSearch`
// (src/stopsMerge.ts). The town index lives in src/radiusTowns.ts. Pure. Tests: tests/radiusSearch.test.ts, tests/radiusCoverage.test.ts.

import { CHAINS, RADIUS_CHAINS } from "./chains";
import { FetchFailure, PageChanged, type ChainId, type Market } from "./chains/types";
import { haversineKm } from "./geo";
import { centroids, type Centroids } from "./geocode";

export { centroids, type Centroids };
import { MAX_MARKETS_PER_CHAIN } from "./marketSearch";
import { placed } from "./radiusTowns";
import { roundTo, type LatLng } from "./stopGeo";
import { unplacedRows } from "./radiusOwn";
import type { Stop } from "./stops";
import type { FoundStop } from "./stopsMerge";

/** Stores kept per chain, nearest first: the same ten as "Find stores"; the planner chooses among them for the shortest tour, the map offers them all. */
export const MAX_PER_CHAIN = MAX_MARKETS_PER_CHAIN;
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
export type FailReason =
  | "blocked"
  | "changed"
  | "offline"
  | "server"
  | "timeout"
  | "limit"
  | "cancelled"
  | "error"
  /** REWE and EDEKA ask their market search with the postcode (EDEKA: or the place text) of the place, and the place has none (#645). */
  | "noPostcode";

export function failReason(e: unknown): FailReason {
  if (e instanceof PageChanged) return "changed";
  if (e instanceof FetchFailure) {
    if (e.kind === "tooLarge") return "changed";
    if (e.kind === "refused") return "error";
    // The big-file rules of the price fetch (`busy`, `another`, `spent`) are budgets too; a radius search reads no big file.
    if (e.kind === "busy" || e.kind === "another" || e.kind === "spent") return "limit";
    return e.kind === "unexpected" ? "offline" : e.kind;
  }
  return "error";
}

/** Chains the search never reads, with the one-line reason (ADR 0012 D5, owner input 8). EDEKA and REWE are not here: the search asks their market search (owner decision 15.12.2026, #645). */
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
  | "bestEffort"
  /** REWE, EDEKA: only the markets the chain's search names for the postcode were read (about 20, about 10), so a market inside the radius may be missing (#645). */
  | "postcodeOnly";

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
  /** Ids of rows of the note without coordinates that this reading looked for and that the chain's complete list or sitemap does not hold (closed, #633). Unset: not known. */
  absent?: string[];
}

export interface Outcome {
  reports: ChainReport[];
  found: FoundStop[];
  /** Stores with coordinates whose id is that of a row of the note without coordinates, inside the radius or not, top ten or not: they only fill that row (#625). */
  fill: FoundStop[];
  /** Per chain read without error: the ids of rows it looked for and the chain's list does not hold (`ChainRead.absent`; an empty list clears an earlier one). */
  absent: Record<string, string[]>;
  /** Chains whose search failed (input of the merge: rows stay). */
  failed: string[];
  /** Chains whose search was complete enough to remove rows the search wrote (input of the merge). */
  searched: string[];
}

const NAME = new Map<string, string>(CHAINS.map((c) => [c.id, c.name]));

/**
 * Whether a chain's result may remove the rows an earlier search wrote (`searched` of the merge). Only a reading that looked at everything it
 * meant to: not cut, not capped (more towns or files than were read), not read from a postcode search (REWE, EDEKA: `postcodeOnly`), and not a `none` that is incomplete ("none found", not "none there").
 * A `found` result through towns only may remove stale rows: what it found is there, and the rest of the chain's rows were looked for.
 */
function removesRows(read: ChainRead, hints: readonly Hint[], status: ReportStatus, incomplete: boolean): boolean {
  // REWE and EDEKA name only the markets around the postcode: a market that is not named is not gone, so such a reading never removes rows (#645, Engineer choice).
  return (
    !read.cut && !hints.includes("capped") && !hints.includes("postcodeOnly") && !(status === "none" && incomplete)
  );
}

const INCOMPLETE_HINTS: readonly Hint[] = ["townsOnly", "pinsMissing", "indexGaps", "bestEffort", "postcodeOnly"];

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
  /** The stops of the note: a store read with the id of a row without coordinates fills that row, whatever its distance (#625). */
  known: readonly Stop[] = [],
): Outcome {
  const reports: ChainReport[] = [];
  const found: FoundStop[] = [];
  const fill: FoundStop[] = [];
  const failed: string[] = [];
  const searched: string[] = [];
  const absent: Record<string, string[]> = {};
  for (const chain of RADIUS_CHAINS.filter((c) => ticked.includes(c.id))) {
    const id = chain.id;
    const read = reads.get(id);
    if (!read) continue;
    const { report, stops, removes } = chainReport(id, NAME.get(id) ?? id, read, home, radiusKm);
    reports.push(report);
    found.push(...stops);
    if (!read.error) {
      const wanted = new Set(unplacedRows(known, id).map((r) => r.id));
      // REWE and EDEKA name only the markets around the postcode: a row is filled by one inside the radius only (`searchFill` says "inside", #645).
      const near = chain?.byPostcode
        ? new Set(inRadius(read.markets, home, radiusKm).map((h) => h.market.id))
        : undefined;
      for (const m of read.markets)
        if (placed(m) && wanted.has(m.id) && (!near || near.has(m.id))) fill.push(foundStop(m, NAME.get(id) ?? id));
    }
    if (!read.error) absent[id] = read.cut ? [] : (read.absent ?? []);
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
  return { reports, found, fill, absent, failed, searched };
}

/** The rounded place, as the search reads and sends it (2 decimals, ADR D2). */
export const roundedPlace = (p: LatLng): LatLng => ({ lat: roundTo(p.lat, 2), lng: roundTo(p.lng, 2) });
