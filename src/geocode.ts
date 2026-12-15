// Geocoding with Photon (issue #325, ADR 0012 D3): at most two requests to `photon.komoot.io/api/` when the user saves the place (the postcode alone first, then the typed text if that gave no usable answer; the
// user picks among a few candidates later) and one per Globus store inside the radius (its address, for an exact pin). Bounding box Germany,
// `lang=de`, `limit=5`. The answer is untrusted: the parser reads a GeoJSON FeatureCollection with a strict walk, keeps at most 20 features,
// only points with finite coordinates inside the Germany box (src/stopGeo.ts) and, where the feature names a country, only Germany; names
// are cut to plain lines (tags, control and bidirectional characters gone; `defuse` happens when a note is written). A place gets its
// coordinates rounded to 2 decimals (about 1 km, ADR D2), a store pin keeps 5. Without a connection the centroid of the postcode from store lists
// already read in this session is the offline fallback. Pure; the fetch is the injected `get` of src/geoGet.ts. Tests: tests/geocode.test.ts.

import { asRecord, cleanText } from "./chains/common";
import type { Get, Market } from "./chains/types";
import { postcodeOf } from "./chainCandidates";
import { haversineKm } from "./geo";
import { cutText, plainLine } from "./lineEscape";
import { GERMANY, inGermany, roundTo, type LatLng } from "./stopGeo";
import { parseJson } from "./socialText";

export const PHOTON_HOST = "photon.komoot.io";
/** The host of the Overpass query (Aldi Süd); here so that the UI can name it without pulling in the request code. */
export const OVERPASS = "overpass-api.de";
/** The request text is cut here; a longer one is no place name. */
const QUERY_MAX = 100;
/** Most features read from one answer, whatever the server sends (the request asks for `LIMIT`). */
export const MAX_FEATURES = 20;
export const LIMIT = 5;

export type CandidateKind = "postcode" | "place" | "address" | "other";

export interface GeoCandidate {
  /** One plain line for the picker: "Hamm, Nordrhein-Westfalen" or "59063 Hamm". At most 120 characters. */
  label: string;
  lat: number;
  lng: number;
  kind: CandidateKind;
  /** The postcode where the hit has one (a postcode hit: its own name). */
  postcode?: string;
  city?: string;
}

const BOX = `${GERMANY.west},${GERMANY.south},${GERMANY.east},${GERMANY.north}`;

/** The text typed by the user as one safe line for the request, or "" when nothing usable is left. */
export const queryText = (text: string): string => cutText(plainLine(text), QUERY_MAX).trim();

/** The request address for a typed place or address; null for an empty text. Exactly the host, the path and the parameters of ADR D3. */
export function photonUrl(text: string): string | null {
  const q = queryText(text);
  if (!q) return null;
  return `https://${PHOTON_HOST}/api/?q=${encodeURIComponent(q)}&lang=de&limit=${LIMIT}&bbox=${BOX}`;
}

const line = (v: unknown, max: number): string => cleanText(v, max).replace(/[<>]/g, "").trim();
const ZIP = /^\d{5}$/;

function kindOf(p: Record<string, unknown>): CandidateKind {
  if (p.osm_value === "postcode") return "postcode";
  if (p.osm_key === "place") return "place";
  if (typeof p.housenumber === "string" || typeof p.street === "string") return "address";
  return "other";
}

/** The pieces of a feature's properties as one label: the name or street, then postcode and town, then the state. */
function labelOf(p: Record<string, unknown>, kind: CandidateKind): string {
  const name = line(p.name, 60);
  const street = [line(p.street, 60), line(p.housenumber, 12)].filter(Boolean).join(" ");
  const zip = line(p.postcode, 5);
  const city = line(p.city, 60) || line(p.district, 60);
  const state = line(p.state, 40);
  const head =
    kind === "postcode"
      ? [[name, city].filter(Boolean).join(" ")]
      : kind === "address"
        ? [name, street, [zip, city].join(" ")]
        : [name, city];
  const parts = [...head, state].map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (const part of parts) if (!out.includes(part)) out.push(part);
  return cutText(out.join(", "), 120).trim();
}

/**
 * The candidates of an answer's text, in the server's order; `decimals` is how the coordinates are rounded (2 for a place, 5 for a store).
 * null when the text is not a feature collection (the service changed); an empty list for a valid answer without a usable hit.
 */
export function parsePhoton(text: string, decimals = 2): GeoCandidate[] | null {
  const root = asRecord(parseJson(text));
  if (!root || !Array.isArray(root.features)) return null;
  const out: GeoCandidate[] = [];
  const seen = new Set<string>();
  for (const f of root.features.slice(0, MAX_FEATURES)) {
    const feature = asRecord(f);
    const geometry = asRecord(feature?.geometry);
    const props = asRecord(feature?.properties) ?? {};
    const c = geometry?.type === "Point" ? geometry.coordinates : undefined;
    if (!Array.isArray(c) || c.length < 2) continue;
    const lng: unknown = c[0];
    const lat: unknown = c[1];
    if (typeof lng !== "number" || typeof lat !== "number" || !inGermany(lat, lng)) continue;
    if (typeof props.countrycode === "string" && props.countrycode.toUpperCase() !== "DE") continue;
    const kind = kindOf(props);
    const label = labelOf(props, kind);
    const point = { lat: roundTo(lat, decimals), lng: roundTo(lng, decimals) };
    // Rounding can move a point across the border box: it is checked again.
    if (!label || !inGermany(point.lat, point.lng)) continue;
    const key = `${label}|${point.lat}|${point.lng}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const zip = kind === "postcode" ? line(props.name, 5) : line(props.postcode, 5);
    const city = line(props.city, 60) || line(props.district, 60);
    out.push({
      label,
      ...point,
      kind,
      ...(ZIP.test(zip) ? { postcode: zip } : {}),
      ...(city ? { city } : {}),
    });
  }
  return out;
}

/**
 * A typed place ("Köln", "50667 Köln") gets the places and postcodes only when there are any: Photon also sends stations, museums and streets
 * that carry the name, which are no place to pick. A typed address keeps what it got (no place among the hits). The server's order stays.
 */
export function preferPlaces(list: GeoCandidate[]): GeoCandidate[] {
  const places = list.filter((c) => c.kind === "postcode" || c.kind === "place");
  return places.length ? places : list;
}

/** What a geocode gave: the candidates (maybe none), or null when the answer was not what Photon sends (any status but 200 too: a moved endpoint is no "no place"). Failures of `get` are thrown. */
export async function geocode(text: string, get: Get, decimals = 2): Promise<GeoCandidate[] | null> {
  const url = photonUrl(text);
  if (!url) return [];
  const res = await get(url);
  return res.status === 200 ? parsePhoton(res.text, decimals) : null;
}

/**
 * The text of the first request for a typed place: a whole postcode alone ("50667 Köln" gives "50667"), because Photon answers a postcode with
 * the postcode's own point and a postcode with a town with the stations and museums of that postcode; otherwise the typed text itself.
 */
export function placeQuery(typed: string): string {
  return postcodeOf(typed) ?? queryText(typed);
}

/**
 * The candidates for a place the user typed, rounded to 2 decimals (ADR D2, D3). One request; when a postcode alone found nothing (a
 * postcode OSM does not have), one more with the typed text. null when the answer was not what Photon sends. Failures of `get` are thrown.
 */
export async function geocodePlace(typed: string, get: Get): Promise<GeoCandidate[] | null> {
  const first = await geocode(placeQuery(typed), get);
  const hits = first?.length || placeQuery(typed) === queryText(typed) ? first : await geocode(typed, get);
  return hits && preferPlaces(hits);
}

/** What a store's own data says about where its pin must be: its postcode and the centroid of that postcode, where the lists know one. */
export interface PinCheck {
  zip: string;
  centroid?: LatLng;
  /** How far from the centroid a hit without a postcode may be, km. */
  marginKm: number;
}

/**
 * The pin of a store's address (5 decimals), or undefined when Photon knows no fitting point. Only a hit of the kind `address` counts (a place
 * centre, a street or a stop is no store position), and only when its postcode is the store's, or, where the hit names none, when it lies near
 * the postcode's centroid: a street of the same name in another town must not become the store's position for good. Failures of `get` are thrown.
 */
export async function pinOf(address: string, get: Get, check: PinCheck): Promise<LatLng | undefined> {
  if (!ZIP.test(check.zip)) return undefined;
  const hits = await geocode(address, get, 5);
  const fits = (h: GeoCandidate): boolean =>
    h.kind === "address" &&
    (h.postcode ? h.postcode === check.zip : !!check.centroid && haversineKm(check.centroid, h) <= check.marginKm);
  const first = hits?.find(fits);
  return first ? { lat: first.lat, lng: first.lng } : undefined;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * The town of a picked hit, saved with the place for EDEKA (#645): the hit's city, else, for a hit of the kind `place` (a town or village), the first part of its label. Never for an
 * address, a postcode or any other hit without a city (a street or a place of interest would be no town). undefined when there is none or it holds a digit.
 */
export function townOfCandidate(c: Pick<GeoCandidate, "city" | "kind" | "label">): string | undefined {
  const t = c.city ?? (c.kind === "place" ? c.label.split(",")[0] : undefined);
  const town = t?.replace(/\s+/g, " ").trim();
  return town && town.length <= 60 && !/[\d,]/.test(town) ? town : undefined;
}

/** The centroids of the postcodes (and of their first three digits) of the stores of the lists that have coordinates: the median of the points. */
export interface Centroids {
  zip: Map<string, LatLng>;
  prefix: Map<string, LatLng>;
}

export function centroids(lists: readonly (readonly Pick<Market, "zip" | "lat" | "lon">[])[]): Centroids {
  type Group = { lat: number[]; lng: number[] };
  const zip = new Map<string, Group>();
  const prefix = new Map<string, Group>();
  const add = (map: Map<string, Group>, key: string, lat: number, lng: number) => {
    const g = map.get(key) ?? { lat: [], lng: [] };
    g.lat.push(lat);
    g.lng.push(lng);
    map.set(key, g);
  };
  for (const list of lists)
    for (const m of list) {
      if (m.lat === undefined || m.lon === undefined || !m.zip || !ZIP.test(m.zip)) continue;
      add(zip, m.zip, m.lat, m.lon);
      add(prefix, m.zip.slice(0, 3), m.lat, m.lon);
    }
  const medians = (groups: Map<string, Group>): Map<string, LatLng> =>
    new Map([...groups].map(([k, g]) => [k, { lat: median(g.lat), lng: median(g.lng) }]));
  return { zip: medians(zip), prefix: medians(prefix) };
}

/**
 * The offline fallback of ADR D3: the centroid of a postcode from the stores of the lists read in this session (the median of the points of
 * the stores with that postcode, rounded to 2 decimals, so no store's address is a home). Only the whole postcode counts: the three-digit
 * prefix is too coarse (median 10 km), and a town name cannot be resolved without a postcode. undefined without a store of that postcode.
 */
export function postcodeCentroid(
  zip: string,
  markets: readonly Pick<Market, "zip" | "lat" | "lon">[],
): GeoCandidate | undefined {
  if (!ZIP.test(zip)) return undefined;
  const point = centroids([markets]).zip.get(zip);
  if (!point) return undefined;
  const lat = roundTo(point.lat, 2);
  const lng = roundTo(point.lng, 2);
  if (!inGermany(lat, lng)) return undefined;
  return { label: zip, lat, lng, kind: "postcode", postcode: zip };
}
