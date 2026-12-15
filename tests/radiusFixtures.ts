// Self-written lists in the real shapes of the radius search (issue #325), with invented stores around Köln (50.94 N, 6.96 E) and one in Hamburg:
// the Penny list, the Aldi Nord store page, Kaufland's sitemap and store files, the Globus pages, Fristo's market finder, Photon's and Overpass's
// answers, and a transport that answers by address. No store, name or number of a real chain is copied.
import { storeJson, sitemap } from "./chains/kauflandFixtures";
import { marketList, type FxMarket } from "./chains/pennyFixtures";
import { nextPage } from "./chains/aldiNordFixtures";
import { marketsPage, storeList, type FixtureStore } from "./chains/globusFixtures";
import { finderPage, MARKETS as FRISTO } from "./chains/fristoFixtures";
import { townPage, townPayload, type FxStore } from "./chains/lidlPayloadFixtures";
import { searchPage as edekaSearchPage } from "./chains/edekaFixtures";
import { marketsAnswer as reweMarkets } from "./chains/reweFixtures";
import type { FetchResponse } from "../src/chains/types";
import type { Clock, Transport } from "../src/priceFetch";

/** The place the tests search around: the middle of Köln, rounded as the note keeps it. */
export const HOME = { lat: 50.94, lng: 6.96 };

export const PENNY: FxMarket[] = [
  { id: "100001", street: "Beispielstraße 1", zip: "50667", city: "Köln", lat: "50.93800", lng: "6.95600" },
  { id: "100002", street: "Probeweg 2", zip: "50823", city: "Köln", lat: "50.95000", lng: "6.91000" },
  { id: "100003", street: "Testring 3", zip: "51465", city: "Bergisch Gladbach", lat: "50.99000", lng: "7.13000" },
  { id: "100004", street: "Hafenallee 4", zip: "20095", city: "Hamburg", lat: "53.55000", lng: "10.00000" },
  { id: "100005", street: "Weg 5", zip: "50859", city: "Köln", lat: "50.93500", lng: "6.86000" },
  { id: "100006", street: "Ohne Ort 6", zip: "50667", city: "Köln", lat: "", lng: "" },
];

/** The Aldi Nord store page: one store about 24 km east of the place, one in Hamburg. */
export function aldiNordPage(): string {
  const loc = (identifier: string, lat: number, lng: number, zip: string, city: string, street: string) => ({
    id: Number(identifier.slice(2)) + 3_000_000,
    identifier,
    googlePlaceId: "x",
    lat,
    lng,
    name: "ALDI Nord",
    country: "DE",
    city,
    province: "Beispielland",
    streetAndNumber: street,
    zip,
    openingHours: [{ dayOfWeek: 1, from1: "07:00", to1: "20:00" }],
  });
  return nextPage([
    [
      "STORE_UBERALL_LOCATIONS_GET",
      {
        status: "SUCCESS",
        response: {
          locations: [
            loc("DE000101", 51.05, 7.3, "51709", "Marienheide", "Hauptstraße 7"),
            loc("DE000102", 53.56, 10.01, "20097", "Hamburg", "Kai 2"),
          ],
        },
      },
    ],
  ]);
}

export const KAUFLAND_SLUGS = [
  "koeln-ehrenfeld-9101",
  "bergisch-gladbach-9102",
  "hamburg-altona-9103",
  "leverkusen-9104",
];
const KAUFLAND_FILES: Record<string, Record<string, unknown>> = {
  DE9101: { lat: "50.9510000", lng: "6.9120000", pc: "50823", t: "Köln", cn: "Kaufland Köln-Ehrenfeld" },
  DE9102: {
    lat: "50.9930000",
    lng: "7.1300000",
    pc: "51465",
    t: "Bergisch Gladbach",
    cn: "Kaufland Bergisch Gladbach",
  },
  DE9103: { lat: "53.5500000", lng: "9.9500000", pc: "22765", t: "Hamburg", cn: "Kaufland Hamburg-Altona" },
  DE9104: { lat: "51.0300000", lng: "6.9900000", pc: "51371", t: "Leverkusen", cn: "Kaufland Leverkusen" },
};

export const GLOBUS: FixtureStore[] = [
  { slug: "rheinstadt", name: "Rheinstadt", street: "Beispielweg 1", zip: "50859", town: "Köln" },
  { slug: "nordhafen", name: "Nordhafen", street: "Kaistraße 9", zip: "20097", town: "Hamburg" },
];
export const GLOBUS_CODES: [string, string][] = [
  ["rhe", "rheinstadt"],
  ["nor", "nordhafen"],
];

/** Photon's answer for an address: one house hit as the real service shapes it. */
export function photonAddress(lat: number, lng: number, over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          osm_type: "N",
          osm_id: 1,
          osm_key: "building",
          osm_value: "yes",
          type: "house",
          housenumber: "1",
          street: "Beispielweg",
          city: "Köln",
          state: "Nordrhein-Westfalen",
          postcode: "50859",
          countrycode: "DE",
          ...over,
        },
        geometry: { type: "Point", coordinates: [lng, lat] },
      },
    ],
  });
}

/** Photon's answer for a postcode, as the real service shapes it. */
export const photonPostcode = (zip: string, city: string, lat: number, lng: number): string =>
  JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {
          osm_type: "R",
          osm_id: 7,
          osm_key: "place",
          osm_value: "postcode",
          type: "other",
          name: zip,
          district: "Altstadt",
          city,
          state: "Nordrhein-Westfalen",
          country: "Deutschland",
          countrycode: "DE",
        },
        geometry: { type: "Point", coordinates: [lng, lat] },
      },
    ],
  });

const node = (id: number, lat: number, lon: number, tags: Record<string, string>) => ({
  type: "node",
  id,
  lat,
  lon,
  tags,
});
/** Overpass's answer: two Aldi Süd stores as a node and a way, one of another brand, one relation (not read). */
export const OVERPASS = JSON.stringify({
  version: 0.6,
  generator: "Overpass API",
  elements: [
    node(1001, 50.941, 6.955, {
      shop: "supermarket",
      brand: "ALDI SÜD",
      name: "ALDI SÜD",
      "addr:street": "Domweg",
      "addr:housenumber": "3",
      "addr:postcode": "50667",
      "addr:city": "Köln",
    }),
    { type: "way", id: 2002, center: { lat: 50.97, lon: 7.01 }, tags: { shop: "supermarket", brand: "Aldi Süd" } },
    node(1003, 50.94, 6.96, { shop: "supermarket", brand: "ALDI Nord", name: "ALDI Nord" }),
    { type: "relation", id: 3003, center: { lat: 50.95, lon: 6.97 }, tags: { brand: "ALDI SÜD" } },
  ],
});

export const LIDL_KOELN: FxStore[] = [
  { id: "DE90001", zip: "50667", city: "Köln", street: "Beispielstr. 20", lat: 50.937512, lon: 6.960304 },
  { id: "DE90002", zip: "50667", city: "Köln", street: "Probeweg 23", lat: 50.941002, lon: 6.951508 },
];
export const LIDL_BERGISCH: FxStore[] = [
  { id: "DE90011", zip: "51465", city: "Bergisch Gladbach", street: "Testring 4", lat: 50.99, lon: 7.12 },
];
export const LIDL_NEARBY: FxStore[] = [
  { id: "DE90003", zip: "50968", city: "Köln", street: "Hauptstr. 5" },
  { id: "DE90005", zip: "50969", city: "Köln", street: "Wiesenweg 11", status: "permanently_closed" },
];
/** The town slugs of Lidl's sitemap: two near the place, one far, one with no store in any list. */
export const lidlSitemap = (slugs: string[]): string =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset>${slugs.map((s) => `<url><loc>https://www.lidl.de/s/de-DE/filialen/${s}/</loc></url>`).join("")}</urlset>`;

const ok = (text: string, status = 200): FetchResponse => ({ status, text, headers: {}, bytes: text.length });

/** The pages the chains answer, by path (REWE's and EDEKA's market searches for the postcode 50667); a path that is not here answers 404. */
export function pages(): Record<string, string> {
  return {
    "https://www.penny.de/.rest/market": marketList(PENNY),
    "https://www.aldi-nord.de/filialen-und-oeffnungszeiten.html": aldiNordPage(),
    "https://filiale.kaufland.de/.sitemap.xml": sitemap(KAUFLAND_SLUGS),
    ...Object.fromEntries(
      Object.entries(KAUFLAND_FILES).map(([id, over]) => [
        `https://filiale.kaufland.de/.klstorebygeo.storeName=${id}.json`,
        storeJson(id, over),
      ]),
    ),
    "https://www.rewe.de/shop/api/marketselection/zipcodes/50667/services/pickup": reweMarkets(),
    "https://www.edeka.de/maerkte/suche/?suchbegriff=50667": edekaSearchPage(),
    "https://www.globus.de/maerkte.php": marketsPage(GLOBUS_CODES),
    "https://produkte.globus.de/netformic/markets/list": storeList(GLOBUS),
    "https://www.fristo.de/angebote-maerkte/marktfinder/": finderPage(FRISTO),
    "https://www.lidl.de/s/de-DE/filialen/sitemap.xml": lidlSitemap([
      "koeln",
      "bergisch-gladbach",
      "hamburg",
      "leverkusen",
    ]),
    "https://www.lidl.de/s/de-DE/filialen/koeln/": townPage("b1"),
    "https://www.lidl.de/s/de-DE/filialen/koeln/_payload.json?_b=b1": townPayload(LIDL_KOELN, LIDL_NEARBY),
    "https://www.lidl.de/s/de-DE/filialen/bergisch-gladbach/": townPage("b2"),
    "https://www.lidl.de/s/de-DE/filialen/bergisch-gladbach/_payload.json?_b=b2": townPayload(
      LIDL_BERGISCH,
      LIDL_NEARBY,
    ),
  };
}

export interface Recorder {
  transport: Transport;
  calls: string[];
  /** Replaces the answer of an address (a prefix) for the next calls. */
  set(prefix: string, answer: string | FetchResponse | Error): void;
}

/** A transport that answers by address (exact or by prefix) and records the calls. Anything not in the table answers 404. */
export function recorder(table: Record<string, string | FetchResponse | Error>): Recorder {
  const calls: string[] = [];
  const t = { ...table };
  const transport: Transport = async (url) => {
    calls.push(url);
    const key = Object.keys(t).find((k) => url === k || (k.endsWith("*") && url.startsWith(k.slice(0, -1))));
    const hit = key ? t[key] : undefined;
    if (hit instanceof Error) throw hit;
    if (hit === undefined) return ok("", 404);
    return typeof hit === "string" ? ok(hit) : hit;
  };
  return { transport, calls, set: (k, a) => void (t[k] = a) };
}

/** A clock that does not wait: the pause per host moves the time, nothing sleeps. */
export function instantClock(): Clock {
  let t = 1_000_000;
  return {
    now: () => t,
    sleep: async (ms) => void (t += ms),
    after: () => () => undefined,
  };
}
