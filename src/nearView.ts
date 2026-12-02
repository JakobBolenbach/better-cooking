// What the "Where do you shop?" block of the Stores page shows about the stops (issue #330, ADR 0012 D4, D6, D7): the stops of the Stores
// note grouped by chain with their distance from the place, the marks ("not on the route", "outside the radius"), the stops for the map and
// the route, the counts of a merge and the line of a chain's search result. Pure: it takes the note's text and the place and gives plain
// data; the page draws it. Tested in tests/nearView.test.ts.

import { CHAINS, chainOf } from "./chains";
import { haversineKm, isLatLng, type LatLng } from "./geo";
import { routeOrder } from "./geoRoute";
import { linesOf } from "./noteSections";
import type { ChainReport, FailReason, Hint, NotSearchableWhy } from "./radiusSearch";
import type { Key } from "./i18n";
import { idKey, onRoute, readStopsLines, type Stop, type StopUse } from "./stops";
import type { MergeResult } from "./stopsMerge";
import { planStops } from "./stopsPlan";
import type { MapStop } from "./ui/storeMapLayers";
import type { EditReason } from "./storesEdit";

/** A stop as the list shows it. `row` is set for a row of the stops table (its Use can be changed); a legacy store section has none. */
export interface StopItem {
  /** Unique within the list: the id key, or the position for a row without an id. */
  key: string;
  /** The id the map knows the stop by (`idKey`); only for a stop on the route. */
  mapId?: string;
  chain: string;
  chainId?: string;
  name: string;
  address: string;
  use: StopUse;
  lat?: number;
  lng?: number;
  /** Straight-line km from the place; undefined without a place or without coordinates. */
  km?: number;
  /** Kinds (a) and (b) of ADR D4: no coordinates, shown in the list, never routed. */
  notOnRoute: boolean;
  /** The stop has coordinates, the place is known and the stop lies farther than the radius. */
  outside: boolean;
  /** No coordinates and no id: what "Add chain anyway" writes, and what `addStop` calls a clash when it is there already. */
  bare: boolean;
  row?: { raw: string; nth: number };
}

export interface StopGroup {
  /** The chain's display name ("Aldi Nord"), or the text as written; "" for a store without a chain. */
  chain: string;
  chainId: string;
  items: StopItem[];
}

const CHAIN_ORDER = new Map<string, number>(CHAINS.map((c, n) => [c.id as string, n]));

const itemOf = (s: Stop, home: LatLng | undefined, radius: number, key: string, row?: StopItem["row"]): StopItem => {
  const on = onRoute(s);
  const point = on && s.lat !== undefined && s.lng !== undefined ? { lat: s.lat, lng: s.lng } : undefined;
  const km = home && point ? haversineKm(home, point) : undefined;
  return {
    key,
    ...(point && s.id ? { mapId: idKey(s.chainId, s.id) } : {}),
    chain: s.chain,
    ...(s.chainId ? { chainId: s.chainId } : {}),
    name: s.name,
    address: s.address,
    use: s.use,
    ...(point ?? {}),
    ...(km !== undefined ? { km } : {}),
    notOnRoute: !on,
    outside: km !== undefined && km > radius,
    bare: s.lat === undefined && s.lng === undefined && !s.id,
    ...(row ? { row } : {}),
  };
};

/** The display name of a stop's chain: a built chain by its name, else the text of the note. */
const chainName = (s: Pick<Stop, "chain">): string => chainOf(s.chain)?.name ?? s.chain;

/**
 * The stops of a Stores note grouped by chain: the rows of the stops table (each one, so a row the user sees in the note is in the list) and the
 * store sections with a chain that the table does not hold (`planStops` drops those, a store is listed once). Chains in the order of the chain
 * list, others after them by name; within a chain nearest first, stops without a position last.
 */
export function stopGroups(text: string, home: LatLng | undefined, radius: number): StopGroup[] {
  const lines = linesOf(text);
  const items: StopItem[] = [];
  readStopsLines(lines).rows.forEach((r, n) => {
    items.push(itemOf(r.stop, home, radius, `t${n}`, { raw: r.raw, nth: r.nth }));
  });
  const legacy = planStops(text).stops.filter((s) => s.source === "legacy");
  legacy.forEach((s, n) => items.push(itemOf(s.stop, home, radius, `l${n}`)));
  const groups = new Map<string, StopGroup>();
  for (const it of items) {
    const id = it.chainId ?? "";
    const g = groups.get(id) ?? { chain: chainName(it), chainId: id, items: [] };
    g.items.push(it);
    groups.set(id, g);
  }
  const far = Number.POSITIVE_INFINITY;
  for (const g of groups.values()) g.items.sort((a, b) => (a.km ?? far) - (b.km ?? far));
  const rank = (g: StopGroup): number => CHAIN_ORDER.get(g.chainId) ?? CHAIN_ORDER.size;
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || a.chain.localeCompare(b.chain));
}

/** The stops the map draws: those with a position. Used means `Use` is not `no`. */
export function mapStops(groups: readonly StopGroup[]): MapStop[] {
  const out: MapStop[] = [];
  for (const g of groups)
    for (const it of g.items)
      if (it.mapId && isLatLng(it) && it.lat !== undefined && it.lng !== undefined)
        out.push({
          id: it.mapId,
          chain: g.chain || it.chain,
          name: it.name,
          ...(it.address ? { address: it.address } : {}),
          lat: it.lat,
          lng: it.lng,
          used: it.use !== "no",
        });
  return out;
}

/**
 * The stops one trip visits (ADR 0012 D8): per chain exactly one, chosen among the chain's used stops (`yes`; without a `yes` the `auto` stops inside
 * the radius) with a position, so that the round trip from the place is shortest. Each chain starts at its nearest candidate, then each chain in
 * turn takes the candidate that shortens the tour, until nothing changes. Empty without a place.
 */
export function tripStops(groups: readonly StopGroup[], home: LatLng | undefined): MapStop[] {
  if (!home) return [];
  const byId = new Map(mapStops(groups).map((s) => [s.id, s]));
  const options: MapStop[][] = [];
  for (const g of groups) {
    const placed = g.items.filter((i) => i.mapId && byId.has(i.mapId));
    const yes = placed.filter((i) => i.use === "yes");
    const pool = yes.length > 0 ? yes : placed.filter((i) => i.use === "auto" && !i.outside);
    const stops = pool.flatMap((i) => {
      const s = i.mapId ? byId.get(i.mapId) : undefined;
      return s ? [s] : [];
    });
    if (stops.length > 0) options.push(stops.sort((x, y) => haversineKm(home, x) - haversineKm(home, y)));
  }
  const pick = options.map((o) => o[0]);
  const km = (): number => routeOrder(home, pick, true).km;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    options.forEach((o, n) => {
      let best = pick[n];
      let bestKm = km();
      for (const c of o) {
        pick[n] = c;
        const k = km();
        if (k < bestKm - 1e-9) {
          best = c;
          bestKm = k;
        }
      }
      if (best !== pick[n]) changed = true;
      pick[n] = best;
    });
    if (!changed) break;
  }
  return pick;
}

/** The ids of the trip's stops in visiting order (round trip from the place); empty without a place. */
export function routeIds(groups: readonly StopGroup[], home: LatLng | undefined): string[] {
  if (!home) return [];
  return routeOrder(home, tripStops(groups, home), true).order.map((s) => s.id);
}

/** What a tap on a pin writes: a used stop is switched off, an unused one on (`auto` goes to `no`, `no` to `yes`). */
export const toggledUse = (use: StopUse): StopUse => (use === "no" ? "yes" : "no");

/** The item of a map id, if the list has it. */
export const itemByMapId = (groups: readonly StopGroup[], id: string): StopItem | undefined =>
  groups.flatMap((g) => g.items).find((i) => i.mapId === id);

/**
 * The row "Add chain anyway" works on: a row of the table of this chain without position and id (the one `addStop` would clash with). When it
 * is not `yes` the tap sets it to `yes`; without it the tap adds the row.
 */
export const chainStopRow = (groups: readonly StopGroup[], chainId: string): StopItem | undefined =>
  groups.find((g) => g.chainId === chainId)?.items.find((i) => i.row && i.bare);

/** Does the table hold the row that "Add chain anyway" writes, switched on? The notice "added" and the tap use the same row (`chainStopRow`). */
export const hasChainRow = (groups: readonly StopGroup[], chainId: string): boolean =>
  chainStopRow(groups, chainId)?.use === "yes";

/** Do stops with a position from OpenStreetMap data show (Aldi Süd from Overpass, Globus pins from Photon)? Then the credit is due (ADR D3). */
export const hasOsmStops = (groups: readonly StopGroup[]): boolean =>
  groups.some((g) => OSM_CHAINS.has(g.chainId) && g.items.some((i) => i.mapId));
const OSM_CHAINS = new Set(["aldi-sued", "globus"]);

/** What to tell when an edit of the Stores note did not write: undefined for written or nothing to change. */
export function editSays(result: EditReason | "failed"): Key | undefined {
  if (result === "notFound") return "nearEditChanged";
  if (result === "clash") return "nearAddClash";
  if (result === "failed") return "nearEditFailed";
  return undefined;
}

/** The counts of a merge for the line under the search: rows added, removed and kept (the rows that were there and stay). */
export interface MergeLine {
  added: number;
  removed: number;
  kept: number;
  filled: number;
  outside: number;
  /** Chains whose rows stayed as they were because their search failed (names). */
  failed: string[];
}

export function mergeLine(r: MergeResult): MergeLine {
  const name = (id: string): string => CHAINS.find((c) => c.id === id)?.name ?? id;
  return {
    added: r.counts.added,
    removed: r.counts.removed,
    kept: r.rows.filter((x) => x.from).length,
    filled: r.counts.filled,
    outside: r.counts.outside,
    failed: r.counts.failed.map(name),
  };
}

export interface Say {
  key: Key;
  vars?: Record<string, string | number>;
}

const FAIL: Record<FailReason, Key> = {
  blocked: "nearFailBlocked",
  changed: "nearFailChanged",
  offline: "nearFailOffline",
  timeout: "nearFailTimeout",
  limit: "nearFailLimit",
  cancelled: "nearFailCancelled",
  error: "nearFailError",
};
export const failKey = (r: FailReason): Key => FAIL[r];

const WHY: Record<NotSearchableWhy, Key> = { terms: "nearWhyTerms", bot: "nearWhyBot", noPrices: "nearWhyNoPrices" };
export const whyKey = (w: NotSearchableWhy): Key => WHY[w];

const HINT: Partial<Record<Hint, Key>> = {
  townsOnly: "nearHintTownsOnly",
  capped: "nearHintCapped",
  reach: "nearHintReach",
  cut: "nearHintCut",
  indexGaps: "nearHintIndexGaps",
  bestEffort: "nearHintBestEffort",
};

/** The result of one chain in words: one headline and the notes that go with it. `suedHere` is the headline of an Aldi Nord without a store. */
export function reportSays(r: ChainReport): { headline: Say; notes: Say[] } {
  const notes: Say[] = [];
  for (const h of r.hints) {
    const key = HINT[h];
    if (key) notes.push({ key });
  }
  if (r.pinsMissing) notes.push({ key: "nearHintPinsMissing", vars: { n: r.pinsMissing } });
  if (r.status === "notSearchable") return { headline: { key: whyKey(r.why ?? "terms") }, notes: [] };
  if (r.status === "failed")
    return { headline: { key: "nearFailed" }, notes: [{ key: failKey(r.reason ?? "error") }, ...notes] };
  if (r.reason) notes.unshift({ key: failKey(r.reason) });
  if (r.status === "found") {
    const more = r.inRadius > r.kept;
    return {
      headline: more
        ? { key: "nearFoundCut", vars: { n: r.inRadius, kept: r.kept } }
        : { key: "nearFound", vars: { n: r.kept } },
      notes,
    };
  }
  if (r.id === "aldi-nord")
    return { headline: { key: r.hints.includes("suedHere") ? "nearNordSued" : "nearNordNone" }, notes };
  return { headline: { key: r.incomplete ? "nearNoneIncomplete" : "nearNone" }, notes };
}

/** Can the user add this chain anyway (ADR D5)? Every searched chain that found nothing or failed. */
export const canAddAnyway = (r: ChainReport): boolean => r.status === "none" || r.status === "failed";

/** The number of rows of the stops table that cannot be used (invalid; reported, never repaired). */
export const invalidStopCount = (text: string): number => readStopsLines(linesOf(text)).invalid.length;
