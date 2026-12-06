// The route of a shopping trip (issue #320, ADR 0012 "Route"): the order of the stops (every permutation up to five stops, nearest-first beyond), the travel estimate and the link that opens
// the route in Google Maps. Pure functions, tested in tests/geoRoute.test.ts. Everything here is an approximation by straight lines: the plugin
// has no road network, so km and minutes are labelled "ca." wherever they are shown.

import { haversineKm, isLatLng, type LatLng } from "./geo";
import { tr } from "./i18n";

/** Most stops whose order is found by trying every permutation (5! = 120 tours, ADR 0012 D7: the plan search checks up to the setting's maximum plus one); more stops use the nearest-first rule. */
export const MAX_ROUTE_STOPS = 5;
/** Detour factor from straight line to road: typical values on German roads are 1.2 to 1.4; 1.3 is an approximation, not a measurement. */
export const ROAD_FACTOR = 1.3;
/** Average speeds for the time range: town traffic and country road, in km/h. */
export const SLOW_KMH = 40;
export const FAST_KMH = 60;

export interface Route<T> {
  /** The stops in visiting order. */
  order: T[];
  /** Straight-line length in km: home, the stops in order and, for a round trip, back home. */
  km: number;
  /** Straight-line length of each leg (one more than stops for a round trip). */
  legs: number[];
}

function lengthOf(home: LatLng, points: readonly LatLng[], roundTrip: boolean): { km: number; legs: number[] } {
  const chain = roundTrip ? [home, ...points, home] : [home, ...points];
  const legs: number[] = [];
  for (let i = 1; i < chain.length; i++) legs.push(haversineKm(chain[i - 1], chain[i]));
  return { km: legs.reduce((a, b) => a + b, 0), legs };
}

/** Index permutations in lexicographic order, so that the first of equally short tours is always the same one. */
function* permutations(n: number): Generator<number[]> {
  const used = new Array<boolean>(n).fill(false);
  const cur: number[] = [];
  function* walk(): Generator<number[]> {
    if (cur.length === n) {
      yield [...cur];
      return;
    }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      cur.push(i);
      yield* walk();
      cur.pop();
      used[i] = false;
    }
  }
  yield* walk();
}

/** Nearest stop first (lowest index on a tie); the fallback above the permutation limit. */
function nearestFirst(home: LatLng, stops: readonly LatLng[]): number[] {
  const left = stops.map((_, i) => i);
  const order: number[] = [];
  let at = home;
  while (left.length > 0) {
    let best = 0;
    for (let k = 1; k < left.length; k++)
      if (haversineKm(at, stops[left[k]]) < haversineKm(at, stops[left[best]]) - 1e-9) best = k;
    const [i] = left.splice(best, 1);
    order.push(i);
    at = stops[i];
  }
  return order;
}

/**
 * The shortest tour from home over the stops (straight lines), as a round trip or one way ending at the last stop. Up to five stops are
 * tried exhaustively; a tour only replaces the best one when it is shorter by more than a micrometre (1e-9 km), so on a tie the permutation that comes
 * first in the input order wins and the result is the same on every run. Stops that are no coordinates are left out.
 */
export function routeOrder<T extends LatLng>(home: LatLng, stops: readonly T[], roundTrip: boolean): Route<T> {
  const list = stops.filter(isLatLng);
  let best: number[] = list.map((_, i) => i);
  if (list.length > MAX_ROUTE_STOPS) best = nearestFirst(home, list);
  else {
    let bestKm = Infinity;
    for (const perm of permutations(list.length)) {
      const { km } = lengthOf(
        home,
        perm.map((i) => list[i]),
        roundTrip,
      );
      if (km < bestKm - 1e-9) {
        bestKm = km;
        best = perm;
      }
    }
  }
  const order = best.map((i) => list[i]);
  return { order, ...lengthOf(home, order, roundTrip) };
}

/** Road km estimated from straight-line km. */
export const roadKm = (straightKm: number): number => straightKm * ROAD_FACTOR;

/** The road km as shown to the user: one decimal. Differences of shown km are made from these, so the numbers on a page agree. */
export const roadKmShown = (straightKm: number): number => Math.round(roadKm(straightKm) * 10) / 10;

/** Drive time in minutes as a range (60 to 40 km/h on the estimated road km), rounded to whole minutes. */
export function driveMinutes(straightKm: number): { min: number; max: number } {
  const road = roadKm(straightKm);
  return { min: Math.round((road / FAST_KMH) * 60), max: Math.round((road / SLOW_KMH) * 60) };
}

/** "ca. 20–29 Min. mit dem Auto" for a straight-line distance (the radius chips and the route). */
export function radiusLabel(km: number): string {
  const { min, max } = driveMinutes(km);
  return tr("mapRadius", { min, max });
}

/** A place for Google Maps: the address text if there is one, else the coordinates. */
export interface PlacePoint {
  address?: string | null;
  lat?: number;
  lng?: number;
}

export const MAPS_DIR_URL = "https://www.google.com/maps/dir/";
/** Google Maps takes at most 3 waypoints in a mobile browser and 9 elsewhere; the whole address must stay within 2048 characters. */
export const MOBILE_WAYPOINTS = 3;
export const DESKTOP_WAYPOINTS = 9;
export const MAX_URL_LENGTH = 2048;
const MAX_PLACE_CHARS = 150;

/**
 * The text of a place for the link, or null if there is none. An address is preferred over `lat,lng` (Maps then shows the shop as a place).
 * The text is untrusted (it comes from a store list): control characters go, `|` goes (it would split a waypoint in two once decoded), the
 * length is cut. It is only ever URL-encoded afterwards, never put into HTML.
 */
export function placeText(p: PlacePoint): string | null {
  // `\p{Cs}` removes a lone surrogate (it would make `encodeURIComponent` throw); the cut is by code point, so it never leaves half a pair.
  const address = Array.from(
    (p.address ?? "")
      .replace(/[\p{Cc}\p{Cs}\u2028\u2029|]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, MAX_PLACE_CHARS)
    .join("")
    .trim();
  if (address) return address;
  if (p.lat !== undefined && p.lng !== undefined && isLatLng({ lat: p.lat, lng: p.lng }))
    return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
  return null;
}

export interface DirectionsLink {
  url: string;
  /** Stops in the link (the destination counts). */
  used: number;
  /** Stops left out: without a usable place, over the waypoint limit or over the length limit. */
  dropped: number;
}

/**
 * The Google Maps directions link (https://developers.google.com/maps/documentation/urls/get-started) for stops in visiting order.
 * The link holds as many stops as it may (3 waypoints and the destination on a phone, 9 and the destination elsewhere, and at most 2048
 * characters): when there are more, it carries the FIRST stops in route order, and the last of those is the destination; `dropped` says how many
 * were left out at the end. `origin` is only used on desktop (the place text); on a phone it is left out so that Maps starts at the phone's
 * position and no home point is sent, and there is no end point at all: the link's last stop is the destination, as ADR 0012 D7 says. null if no
 * stop has a usable place.
 */
export function directionsUrl(o: {
  stops: readonly PlacePoint[];
  origin?: PlacePoint;
  mobile: boolean;
}): DirectionsLink | null {
  const all = o.stops.map(placeText).filter((t): t is string => t !== null);
  const unusable = o.stops.length - all.length;
  let origin = o.origin && !o.mobile ? placeText(o.origin) : null;
  const build = (stops: readonly string[]) => {
    const waypoints = stops.slice(0, -1);
    const q = ["api=1"];
    if (origin) q.push(`origin=${encodeURIComponent(origin)}`);
    q.push(`destination=${encodeURIComponent(stops[stops.length - 1])}`);
    if (waypoints.length > 0) q.push(`waypoints=${waypoints.map(encodeURIComponent).join("%7C")}`);
    q.push("travelmode=driving");
    return `${MAPS_DIR_URL}?${q.join("&")}`;
  };
  // Cut to the stops the link allows (waypoints plus the destination), then, if the address is still too long, drop stops from the end.
  let keep = Math.min(all.length, (o.mobile ? MOBILE_WAYPOINTS : DESKTOP_WAYPOINTS) + 1);
  while (keep > 0 && build(all.slice(0, keep)).length > MAX_URL_LENGTH) keep--;
  if (keep === 0 && origin) {
    // The origin is only a convenience on desktop: a long (hostile) one must not take the whole link away.
    origin = null;
    keep = Math.min(all.length, DESKTOP_WAYPOINTS + 1);
    while (keep > 0 && build(all.slice(0, keep)).length > MAX_URL_LENGTH) keep--;
  }
  if (keep === 0) return null;
  return { url: build(all.slice(0, keep)), used: keep, dropped: unusable + (all.length - keep) };
}
