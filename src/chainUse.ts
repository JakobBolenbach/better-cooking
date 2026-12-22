// The chains in use and the market each is fetched for (issue #327, ADR 0012 D1, D8 and D14). Prices are per chain; a stop of the Stores note only
// says where the user may shop. A chain is in use when it has a used stop: `Use` is `yes` (always, with or without coordinates), or `auto` with
// coordinates inside the radius of the place; `no` never. An `auto` row without coordinates (the national entry a migration made from an old
// section such as "Aldi Nord") or without a place to measure from is a guess and never makes a chain a destination (D4, D8, D15): the radius
// search and the region rule of D5 (the next PR, with the search itself) decide, or the user switches the row to `yes`. This is the fetching side of the candidate rule of D8; the plan decides on its own which chains are on the route.
//
// The representative market of a chain is the nearest used stop to the place coordinates that carries the chain's own market id (`ownId`: a
// `hand:` or `osm:` id never counts, such stops serve only the route), skipping markets the chain's note lists as `unlisted` for 7 days (D14);
// without place coordinates, or for stops without coordinates, the table order decides. A chain without markets (Aldi Nord, Aldi Süd) needs
// none. All the markets that qualify are given in that order, so a market that turns out to be gone is followed by the next one in the same
// run. When the plan's route visits a stop of the chain that has the chain's own market id and the chain's offers are due anyway, that market goes first (`visited`,
// `followRoute`, ADR 0012 D1 as amended 14.12.2026, #628), then the note's market, then nearest first; a visited market that is gone falls back to the old rule. Pure, no Obsidian, no network, no clock (today is passed in). Tested in tests/chainUse.test.ts.

import { chainWide } from "./chainCandidates";
import { needsInput } from "./nearHint";
import { hasOfferRegion } from "./chains/lidlPayload";
import { regionOfStop, type RegionEntry } from "./chainRegions";
import { CHAINS, chainOf } from "./chains";
import { foundRegionsFor, notFoundFor, searchesFor, type RegionsByChain, type SearchState } from "./searchState";
import type { ChainSource, Market } from "./chains/types";
import { offersFresh } from "./fetchPlan";
import { addDays } from "./dates";
import { linesOf } from "./noteSections";
import type { CatalogHeader } from "./priceCatalog";
import { distanceKm, type LatLng } from "./stopGeo";
import { ownId, type Stop } from "./stops";
import { planStops, type PlanStop } from "./stopsPlan";
import { frontMatterOf, readPlace, type Place } from "./storesPlace";
import { ownValue } from "./ownKeys";

/** A market that is not in the chain's list is not tried again for this many days (ADR 0012 D14). */
export const UNLISTED_DAYS = 7;

/** Why a chain in use cannot be fetched, or that it can. */
export type ChainStatus = "ready" | "unknown" | "noMarket" | "marketGone";

export interface ChainTarget {
  /** The chain's id (`penny`), or the slug of a chain that is not built (`rewe`). */
  id: string;
  /** The chain's display name: the name of the note and of the progress line. */
  name: string;
  /** Undefined for a chain that is not built: it stays "not available". */
  chain?: ChainSource;
  /** The used stops of the chain in note order. */
  stops: Stop[];
  status: ChainStatus;
  /** The markets that qualify, the representative one first; empty for a chain without markets. */
  candidates: Market[];
  /** The representative market, null for a chain without markets. */
  market: Market | null;
  /** The regions the device's store search found for the chain's stores (src/searchState.ts): the first run writes them into the note it creates (src/fetchMergeHeader.ts). */
  found?: RegionEntry[];
  /** Only for reference prices (ADR 0012 D9, issue #337): the chain is not in use, its regular prices are read for the items no chain of the plan prices; no offers, no market. */
  reference?: true;
  /** The chain is a target only by rule (3), chain-wide (src/chainCandidates.ts `chainWide`): the user has no used stop of it. Only its offers are read, no list item is sent (the regular part needs a chain the user shops at). */
  wide?: true;
}

/** The id of the chain a stop names as the planner reads it: a built chain by its id, else the text of the note; undefined for a store without a chain. */
export const stopChainId = (stop: Pick<Stop, "chain" | "chainId">): string | undefined =>
  stop.chainId ? ((chainOf(stop.chainId) ?? chainOf(stop.chain))?.id ?? stop.chainId) : undefined;

/** The place of the Stores note (its front matter, read from the text; the same keys the service writes). */
export const placeOfText = (text: string): Place => readPlace(frontMatterOf(linesOf(text)));

/** Does the stop have coordinates that lie within the radius of the place (false without either); the one measure of the plan (`isUsed`), of the marks of the list and of the removal of rows of earlier places (src/storesPrune.ts). */
export function inRadius(stop: Stop, place?: Pick<Place, "coords" | "radius">): boolean {
  if (stop.lat === undefined || stop.lng === undefined || !place?.coords) return false;
  return distanceKm(place.coords, { lat: stop.lat, lng: stop.lng }) <= place.radius;
}

/** Is the stop used for the chain's prices: `yes`, or `auto` with coordinates inside the radius of the place (see the head). */
export function isUsed(stop: Stop, place?: Place): boolean {
  if (stop.use === "no") return false;
  return stop.use === "yes" || inRadius(stop, place);
}

/** The chains of a list of stops that are in use, in the order of their first used stop. */
export function groupUsed(stops: readonly PlanStop[], place?: Place): Map<string, { name: string; stops: Stop[] }> {
  const out = new Map<string, { name: string; stops: Stop[] }>();
  for (const { stop } of stops) {
    const id = stopChainId(stop);
    if (!id || !isUsed(stop, place)) continue;
    const group = out.get(id) ?? { name: chainOf(id)?.name ?? (stop.chain || id), stops: [] };
    group.stops.push(stop);
    out.set(id, group);
  }
  return out;
}

/** The market an own-id stop stands for in a run; its region is the one the chain's note holds for that market id (src/chainRegions.ts), then the one a store search found (src/searchState.ts), else the one of a store section of the beta. */
function marketOf(
  stop: Stop,
  chain: ChainSource,
  header: CatalogHeader | undefined,
  found: readonly RegionEntry[],
): Market {
  const own = regionOfStop(stop, header, found);
  return {
    chain: chain.id,
    id: stop.id ?? "",
    label: stop.address || stop.name,
    ...(own ? { region: own.region, ...(own.nextRegion ? { nextRegion: own.nextRegion } : {}) } : {}),
    ...(stop.lat !== undefined && stop.lng !== undefined ? { lat: stop.lat, lon: stop.lng } : {}),
  };
}

/** The markets the note lists as unlisted and whose 7 days have not passed (the market ids). */
export function unlistedNow(header: CatalogHeader | undefined, today: string): Set<string> {
  return new Set((header?.unlisted ?? []).filter((u) => addDays(u.day, UNLISTED_DAYS) > today).map((u) => u.id));
}

/** The used stops that carry the chain's own market id, nearest to home first (stops without coordinates after them, in note order). */
export function marketStops(stops: readonly Stop[], chainId: string, home: LatLng | undefined): Stop[] {
  const own = stops.filter((s) => ownId(s.id, chainId));
  if (!home) return own;
  const far = (s: Stop): number =>
    s.lat !== undefined && s.lng !== undefined
      ? distanceKm(home, { lat: s.lat, lng: s.lng })
      : Number.POSITIVE_INFINITY;
  // Array.prototype.sort is stable: equal distances (and all the stops without coordinates) keep the note order.
  return [...own].sort((a, b) => far(a) - far(b));
}

/** Is this the header of a note of a fetch of the chain proper (not the reference fetch's). */
export const ownNote = (h: CatalogHeader | undefined): boolean => !!h && !h.reference;

/** The device's answers of the store searches that hold for the place and radius of this Stores note (src/searchState.ts). */
export function searchesOfText(raw: unknown, storesText: string): Record<string, SearchState> {
  const place = placeOfText(storesText);
  return searchesFor(raw, place.coords, place.radius);
}

/** The regions the device's store searches found that hold for the place and radius of this Stores note (src/searchState.ts). */
export function foundRegionsOfText(raw: unknown, storesText: string): RegionsByChain {
  const place = placeOfText(storesText);
  return foundRegionsFor(raw, place.coords, place.radius);
}

/**
 * The markets of a chain in the order the run tries them (#628). While the chain's offers are fresh the note's market (when it qualifies) comes first, whatever the plan visits:
 * nothing is due, nothing is fetched, and a stop that drops out of the plan cannot send the run back to the nearest market within the week. When the offers are due anyway (no note,
 * a new offer week, not fresh, or "fetch again") the visited stop goes first, then the note's market, then nearest first; so the market changes at most once per offer week, at that
 * refresh. A chain of one flyer per offer region (Lidl) ignores a visited stop whose region is unknown. Without a usable visited stop the note's market still goes first (fresh, due or "fetch again"); nearest first applies only when the note holds no market that qualifies (none yet, or its stop is no longer in use).
 */
function followRoute(
  nearest: Stop[],
  chain: ChainSource,
  at: {
    visited: string | undefined;
    header: CatalogHeader | undefined;
    today: string;
    force: boolean;
    found: readonly RegionEntry[];
  },
): Stop[] {
  const kept = at.header?.market ? nearest.find((s) => s.id === at.header?.market) : undefined;
  const due = at.force || !offersFresh(at.header, at.today);
  const seen = at.visited ? nearest.find((s) => s.id === at.visited) : undefined;
  const usable = seen && !(chain.large && !hasOfferRegion(regionOfStop(seen, at.header, at.found)?.region));
  const first = (due && usable ? [seen, kept] : [kept]).filter((s): s is Stop => !!s);
  return first.length ? [...first, ...nearest.filter((s) => !first.includes(s))] : nearest;
}

/** The chain in use as a target for a run: see the head. `header` is the chain note's header (undefined: no note yet). */
export function targetOf(
  id: string,
  group: { name: string; stops: Stop[] },
  home: LatLng | undefined,
  header: CatalogHeader | undefined,
  today: string,
  force: boolean,
  found: readonly RegionEntry[] = [],
  visited?: string,
): ChainTarget {
  const chain = chainOf(id);
  const base = { id, name: chain?.name ?? group.name, ...(chain ? { chain } : {}), stops: group.stops };
  if (!chain) return { ...base, status: "unknown", candidates: [], market: null };
  if (!chain.needsMarket) return { ...base, status: "ready", candidates: [], market: null };
  const own = followRoute(marketStops(group.stops, chain.id, home), chain, { visited, header, today, force, found });
  if (!own.length) return { ...base, status: "noMarket", candidates: [], market: null };
  const skip = force ? new Set<string>() : unlistedNow(header, today);
  const candidates = own.filter((s) => !skip.has(s.id ?? "")).map((s) => marketOf(s, chain, header, found));
  if (!candidates.length) return { ...base, status: "marketGone", candidates: [], market: null };
  return {
    ...base,
    status: "ready",
    candidates,
    market: candidates[0],
    ...(found.length ? { found: [...found] } : {}),
  };
}

/**
 * The chains of a Stores note that are in use, as targets, in the order of their first used stop. `headers` are the headers of the chain notes
 * by chain id (what a note says about its market and its unlisted markets); `force` ("fetch again") ignores the unlisted markets. `searches` are the device's
 * answers of the store searches: a chain that needs no market and is a plan candidate by rule (3) (src/chainCandidates.ts `chainWide`) is a target too, so
 * a device that never fetched it fetches its offers on the next run (they are chain-wide, nothing personal is sent). Such a target is marked `wide`: its regular
 * prices are not asked for (the product paths would show the shopping list to a chain the user may not shop at). A chain whose stops are all `no` never is.
 * `visited` is the market id of the stop the plan's route goes to, by chain id (src/visitedMarkets.ts): that market is the one fetched (#628).
 */
export function chainTargets(
  storesText: string,
  headers: Readonly<Record<string, CatalogHeader | undefined>>,
  today: string,
  force = false,
  searches: Readonly<Record<string, SearchState | undefined>> = {},
  found: RegionsByChain = {},
  visited: Readonly<Record<string, string>> = {},
): ChainTarget[] {
  const place = placeOfText(storesText);
  const stops = planStops(storesText).stops;
  const used = groupUsed(stops, place);
  const input = !needsInput(storesText);
  const targets = [...used].map(([id, group]) =>
    targetOf(id, group, place.coords, ownValue(headers, id), today, force, ownValue(found, id), ownValue(visited, id)),
  );
  for (const chain of CHAINS) {
    if (used.has(chain.id)) continue;
    const mine = stops.filter(({ stop }) => stopChainId(stop) === chain.id);
    const off = mine.length > 0 && mine.every(({ stop }) => stop.use === "no");
    if (off || !chainWide(chain, ownValue(searches, chain.id), place, input, ownNote(ownValue(headers, chain.id))))
      continue;
    targets.push({
      ...targetOf(
        chain.id,
        { name: chain.name, stops: [] },
        place.coords,
        ownValue(headers, chain.id),
        today,
        force,
        ownValue(found, chain.id),
        ownValue(visited, chain.id),
      ),
      wide: true as const,
    });
  }
  return targets;
}

/** The ids per chain that the device's latest store search of this Stores note's place and radius did not find in the chain's list (#633). */
export function notFoundOfText(raw: unknown, storesText: string): Record<string, string[]> {
  const place = placeOfText(storesText);
  return notFoundFor(raw, place.coords, place.radius);
}
