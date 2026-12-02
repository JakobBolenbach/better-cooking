// Aldi Nord, the store list (issue #325, ADR 0012 D5): `GET /filialen-und-oeffnungszeiten.html` (about 1.8 MB, the host the plugin already reads)
// is a Next.js page; `<script id="__NEXT_DATA__">` -> `props.pageProps.apiData` (a JSON string) -> the entry "STORE_UBERALL_LOCATIONS_GET" ->
// `res.response.locations`: every store with `identifier` ("DE016183"), `lat`, `lng` (numbers), `zip`, `city`, `streetAndNumber`. Kept: id,
// name, street, postcode, town and the coordinates when they lie in Germany; opening hours, place ids, the province and everything else are
// dropped. The radius search reads this list only on the user's tap, as the town index of Kaufland and for Aldi Nord's own stops, and nothing
// personal is sent. Pure; the fetch is the injected `get`. Tests: tests/chains/aldiNordStores.test.ts.

import { HOST, ORIGIN, apiEntry } from "./aldiNordData";
import { asRecord, cleanText } from "./common";
import { marketCoords } from "./marketCoords";
import { PageChanged, type Get, type Market } from "./types";

export const STORES_PATH = "/filialen-und-oeffnungszeiten.html";
export { HOST };
/** More stores than this in the list are not read (the real list has 2240). */
const MAX_STORES = 6000;
/** An id builds nothing (it is only written to the stops table), but it must pass the stops table's own pattern for a chain without a parser. */
export const STORE_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
const ZIP = /^\d{5}$/;

/** The stores of a store page's text; null when the page has not the list (it changed) or no valid store in it. */
export function parseAldiNordStores(html: string): Market[] | null {
  const list = asRecord(asRecord(apiEntry(html, "STORE_UBERALL_LOCATIONS_GET")?.response))?.locations;
  if (!Array.isArray(list)) return null;
  const out: Market[] = [];
  const ids = new Set<string>();
  for (const entry of list.slice(0, MAX_STORES)) {
    const s = asRecord(entry);
    if (!s || (s.country !== undefined && s.country !== "DE")) continue;
    const id = typeof s.identifier === "string" ? s.identifier.trim() : "";
    if (!STORE_ID.test(id) || ids.has(id)) continue;
    ids.add(id);
    const zip = typeof s.zip === "string" ? s.zip.trim() : "";
    const town = cleanText(s.city, 60);
    const street = cleanText(s.streetAndNumber, 60);
    const name = cleanText(s.name, 60) || "ALDI Nord";
    const place = [ZIP.test(zip) ? zip : "", town].filter(Boolean).join(" ");
    out.push({
      chain: "aldi-nord",
      id,
      label: [name, street, place].filter(Boolean).join(", "),
      name,
      ...(street ? { street } : {}),
      ...(ZIP.test(zip) ? { zip } : {}),
      ...(town ? { town } : {}),
      ...(marketCoords(s.lat, s.lng) ?? {}),
    });
  }
  return out.length ? out : null;
}

/** The whole store list (one request); a page that cannot be read is a `PageChanged`, failures of `get` are thrown. */
export async function listAldiNordStores(get: Get): Promise<Market[]> {
  const res = await get(`${ORIGIN}${STORES_PATH}`);
  const list = res.status === 200 ? parseAldiNordStores(res.text) : null;
  if (!list) throw new PageChanged("Aldi Nord: the store list could not be read.");
  return list;
}
