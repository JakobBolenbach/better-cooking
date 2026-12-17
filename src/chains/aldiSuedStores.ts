// Aldi Süd, the stores (issue #325, ADR 0012 D5): every ALDI host refuses plain requests for store pages (403 from Akamai), so the stores come
// from OpenStreetMap through one Overpass query for the brand ALDI SÜD around the place (exact tags only, `brand:wikidata` and the exact brand names, #660), best effort: a failure is tolerated and reported, the user
// then adds the stop by address or by a tap on the map. The query sends the place coordinates rounded to 2 decimals and the radius in metres, and
// the plugin's honest User-Agent (src/geoTransport.ts). The answer is untrusted JSON: at most 200 elements, nodes and ways only (a way's
// `center`), finite coordinates inside the Germany box, an id of the form `osm:node/<n>` or `osm:way/<n>`, text cut to plain lines, and only
// elements whose brand or name says ALDI SÜD or whose `brand:wikidata` is Aldi Süd's item. The hits are OpenStreetMap data (ODbL): the UI shows "© OpenStreetMap contributors" next to them.
// Pure; the fetch is the injected `get` of src/geoGet.ts. Tests: tests/chains/aldiSuedStores.test.ts.

import { OVERPASS } from "../geoGet";
import { inGermany, roundTo, type LatLng } from "../stopGeo";
import { parseJson } from "../socialText";
import { asRecord, cleanText } from "./common";
import { marketCoords } from "./marketCoords";
import { FetchFailure, type Get, type Market } from "./types";

/** The server gives up on a query that runs longer than this many seconds (run time only, the time it waits in the server's queue is not counted); the client's 60 s cover queue and run. */
export const SERVER_TIMEOUT_S = 20;
/** How long the one Overpass request may take at the client, ms: the public server queues requests when it is busy (38 to 44 s seen), other hosts keep 30 s. */
export const OVERPASS_CLIENT_TIMEOUT_MS = 60_000;
/** The memory the server may spend on the query, bytes (200 elements with tags are about 100 kB): the public server's scheduler fits a small request into a free slot sooner than the default of 512 MB (#674). */
export const SERVER_MAXSIZE = 2_097_152;
/** Most elements read from one answer (the query asks for the same number). */
export const MAX_ELEMENTS = 200;
/** The largest radius a query is built for, km (the chips end at 30). */
const MAX_RADIUS_KM = 50;
const ZIP = /^\d{5}$/;
/** The brand in the answer's own check: "ALDI SÜD", "Aldi Süd", "ALDI SUED", "ALDI SUD". */
const BRAND_JS = /^aldi\s*s[üu]e?d/i;
/** Wikidata's item of Aldi Süd (not Aldi Nord, Q41171373): the tag `brand:wikidata` that OpenStreetMap's name suggestions set on the stores. */
export const ALDI_SUED_WIKIDATA = "Q41171672";
/** The exact spellings of the brand in `brand` and `name`; exact matches are looked up by index, a regex over every brand and name is not. */
export const BRAND_VALUES = ["ALDI SÜD", "Aldi Süd", "ALDI SUED"] as const;

/**
 * The Overpass QL of the search: the supermarkets of Aldi Süd within the radius of the (rounded) place, found by exact tags only (the Wikidata item of the brand,
 * and the exact spellings in `brand` and in `name`), as a union; a case-insensitive regex over brand and name of every supermarket in the radius often timed out (#660).
 */
export function overpassQuery(home: LatLng, radiusKm: number): string {
  const m = Math.round(Math.max(1, Math.min(MAX_RADIUS_KM, radiusKm)) * 1000);
  const around = `(around:${m},${roundTo(home.lat, 2).toFixed(2)},${roundTo(home.lng, 2).toFixed(2)})`;
  const exact = [
    ["brand:wikidata", ALDI_SUED_WIKIDATA],
    ...BRAND_VALUES.map((v) => ["brand", v]),
    ...BRAND_VALUES.map((v) => ["name", v]),
  ];
  return (
    `[out:json][timeout:${SERVER_TIMEOUT_S}][maxsize:${SERVER_MAXSIZE}];(` +
    exact.map(([k, v]) => `nw["shop"="supermarket"]["${k}"="${v}"]${around};`).join("") +
    `);out center tags ${MAX_ELEMENTS};`
  );
}

/** The request address: the query as the only parameter, on the Overpass host. */
export const overpassUrl = (home: LatLng, radiusKm: number): string =>
  `https://${OVERPASS}/api/interpreter?data=${encodeURIComponent(overpassQuery(home, radiusKm))}`;

const OSM_NUMBER = /^\d{1,12}$/;

/** The Aldi Süd stores of an Overpass answer; null when the text is not an answer with an `elements` list (the service changed). */
export function parseOverpass(text: string): Market[] | null {
  const root = asRecord(parseJson(text));
  if (!root || !Array.isArray(root.elements)) return null;
  const out: Market[] = [];
  const ids = new Set<string>();
  for (const e of root.elements.slice(0, MAX_ELEMENTS)) {
    const el = asRecord(e);
    const kind = el?.type;
    const n = typeof el?.id === "number" ? String(el.id) : "";
    if (!el || (kind !== "node" && kind !== "way") || !OSM_NUMBER.test(n)) continue;
    const tags = asRecord(el.tags) ?? {};
    const brand = cleanText(tags.brand, 60);
    const named = cleanText(tags.name, 60);
    // A store is Aldi Süd by its brand or name, or by the Wikidata item of the brand (the query finds it by that tag, so the check takes it too).
    const byItem = tags["brand:wikidata"] === ALDI_SUED_WIKIDATA;
    if (!byItem && !BRAND_JS.test(brand) && !BRAND_JS.test(named)) continue;
    const at = kind === "node" ? el : asRecord(el.center);
    const coords = marketCoords(at?.lat, at?.lon);
    if (!coords || !inGermany(coords.lat, coords.lon)) continue;
    const id = `osm:${kind}/${n}`;
    if (ids.has(id)) continue;
    ids.add(id);
    const name = named || brand || "ALDI SÜD";
    const street = [cleanText(tags["addr:street"], 60), cleanText(tags["addr:housenumber"], 12)]
      .filter(Boolean)
      .join(" ");
    const zip = cleanText(tags["addr:postcode"], 5);
    const town = cleanText(tags["addr:city"], 60);
    const place = [ZIP.test(zip) ? zip : "", town].filter(Boolean).join(" ");
    out.push({
      chain: "aldi-sued",
      id,
      label: [name, street, place].filter(Boolean).join(", "),
      name,
      ...(street ? { street } : {}),
      ...(ZIP.test(zip) ? { zip } : {}),
      ...(town ? { town } : {}),
      ...coords,
    });
  }
  return out;
}

/**
 * A query that Overpass could not finish says so in a `remark` ("runtime error: Query timed out ..."), with HTTP 200 and an empty or partial list: that is
 * no "no Aldi Süd store here". Returns the kind of failure it is, or undefined for an answer that finished.
 */
export function overpassFailure(text: string): "timeout" | "server" | undefined {
  const remark = asRecord(parseJson(text))?.remark;
  if (typeof remark !== "string" || !/runtime error|out of memory|too busy/i.test(remark)) return undefined;
  return /timed out/i.test(remark) ? "timeout" : "server";
}

/**
 * The Aldi Süd stores around the place (one request). An answer that is not Overpass's is a `null`; an answer that says the query did not finish
 * and failures of `get` are thrown, so that a busy server is "failed", never "no store".
 */
export async function findAldiSuedStores(home: LatLng, radiusKm: number, get: Get): Promise<Market[] | null> {
  const res = await get(overpassUrl(home, radiusKm), { timeoutMs: OVERPASS_CLIENT_TIMEOUT_MS });
  // Any other status (404, 410: a moved endpoint) is the service that changed, never "no store here".
  if (res.status !== 200) return null;
  const failure = overpassFailure(res.text);
  if (failure) throw new FetchFailure(failure, "Overpass: the query did not finish.");
  return parseOverpass(res.text);
}
