// Aldi Süd's stores through Overpass (#325, ADR 0012 D5): the query, the answer's parser and what a hostile answer can do.
import { describe, expect, it } from "vitest";
import {
  MAX_ELEMENTS,
  ALDI_SUED_WIKIDATA,
  OVERPASS_CLIENT_TIMEOUT_MS,
  SERVER_TIMEOUT_S,
  findAldiSuedStores,
  overpassFailure,
  overpassQuery,
  overpassUrl,
  parseOverpass,
} from "../../src/chains/aldiSuedStores";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { HOME, OVERPASS } from "../radiusFixtures";

const answer = (elements: unknown[], extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ elements, ...extra });
const node = (id: unknown, lat: unknown, lon: unknown, tags: Record<string, unknown> = { brand: "ALDI SÜD" }) => ({
  type: "node",
  id,
  lat,
  lon,
  tags,
});

describe("the query", () => {
  it("sends the rounded place and the radius in metres, for the brand, nodes and ways", () => {
    const q = overpassQuery({ lat: 50.94123, lng: 6.95876 }, 15);
    expect(q).toContain("(around:15000,50.94,6.96)");
    expect(q).toContain("out center tags 200;");
    expect(q).toContain("[timeout:20]");
    expect(SERVER_TIMEOUT_S).toBeLessThan(OVERPASS_CLIENT_TIMEOUT_MS / 1000);
    expect(q).toContain("nw[");
    expect(q).not.toMatch(/50\.94123|6\.95876/);
  });
  it("looks up exact tags only, as a union: the Wikidata item of Aldi Süd (not Aldi Nord) the exact brand and name spellings, no regex (#660)", () => {
    const q = overpassQuery(HOME, 15);
    expect(q).not.toMatch(/~|,i\]/);
    expect(ALDI_SUED_WIKIDATA).toBe("Q41171672");
    expect(q).not.toContain("Q41171373");
    const clauses = q.match(/nw\[[^;]*;/g)!;
    expect(clauses.map((c) => c.replace(/\(around:[^)]*\)/, ""))).toEqual([
      'nw["shop"="supermarket"]["brand:wikidata"="Q41171672"];',
      'nw["shop"="supermarket"]["brand"="ALDI SÜD"];',
      'nw["shop"="supermarket"]["brand"="Aldi Süd"];',
      'nw["shop"="supermarket"]["brand"="ALDI SUED"];',
      'nw["shop"="supermarket"]["name"="ALDI SÜD"];',
      'nw["shop"="supermarket"]["name"="Aldi Süd"];',
      'nw["shop"="supermarket"]["name"="ALDI SUED"];',
    ]);
    expect(q).toMatch(/^\[out:json\]\[timeout:\d+\]\[maxsize:\d+\];\(.*\);out center tags 200;$/);
  });
  it("clamps the radius and builds an address on the Overpass host only", () => {
    expect(overpassQuery(HOME, 500)).toContain("around:50000,");
    expect(overpassQuery(HOME, -3)).toContain("around:1000,");
    const url = new URL(overpassUrl(HOME, 15));
    expect(url.origin).toBe("https://overpass-api.de");
    expect(url.pathname).toBe("/api/interpreter");
    expect(url.searchParams.get("data")).toBe(overpassQuery(HOME, 15));
  });
});

describe("parseOverpass", () => {
  it("reads nodes and ways (a way by its centre), skips relations and other brands", () => {
    const stores = parseOverpass(OVERPASS)!;
    expect(stores.map((s) => s.id)).toEqual(["osm:node/1001", "osm:way/2002"]);
    expect(stores[0]).toEqual({
      chain: "aldi-sued",
      id: "osm:node/1001",
      label: "ALDI SÜD, Domweg 3, 50667 Köln",
      name: "ALDI SÜD",
      street: "Domweg 3",
      zip: "50667",
      town: "Köln",
      lat: 50.941,
      lon: 6.955,
    });
    expect(stores[1]).toMatchObject({ name: "Aldi Süd", lat: 50.97, lon: 7.01 });
  });
  it("takes a store that the query found by the Wikidata item of Aldi Süd alone, and not one of Aldi Nord (#660)", () => {
    const stores = parseOverpass(
      answer([
        node(1, 50.9, 6.9, { "brand:wikidata": "Q41171672", name: "Markt am Ring" }),
        node(2, 50.9, 6.9, { "brand:wikidata": "Q41171373", brand: "ALDI Nord" }),
        node(3, 50.9, 6.9, { "brand:wikidata": "Q41171672" }),
      ]),
    )!;
    expect(stores.map((s) => s.id)).toEqual(["osm:node/1", "osm:node/3"]);
    expect(stores[0].name).toBe("Markt am Ring");
    expect(stores[1].name).toBe("ALDI SÜD");
  });
  it("takes a store named ALDI SÜD without a brand tag, and the spellings of the name", () => {
    const list = parseOverpass(
      answer([
        node(1, 50.9, 6.9, { name: "ALDI SUED" }),
        node(2, 50.9, 6.9, { brand: "Aldi Sued" }),
        node(3, 50.9, 6.9, { brand: "Aldi Süd" }),
        node(4, 50.9, 6.9, { brand: "Aldi" }),
        node(5, 50.9, 6.9, { name: "Penny" }),
      ]),
    )!;
    expect(list.map((s) => s.id)).toEqual(["osm:node/1", "osm:node/2", "osm:node/3"]);
  });
  it("drops coordinates outside Germany, huge, non-numeric or missing, and ids that are no whole numbers", () => {
    const list = parseOverpass(
      answer([
        node(1, 0, 0),
        node(2, 1e308, 1e308),
        node(3, "50.9", "6.9"),
        node(4, null, undefined),
        node("5", 50.9, 6.9),
        node(1.5, 50.9, 6.9),
        node(-7, 50.9, 6.9),
        node(1234567890123, 50.9, 6.9),
        { type: "way", id: 9, tags: { brand: "ALDI SÜD" } },
        node(10, 50.9, 6.9),
      ]),
    )!;
    expect(list.map((s) => s.id)).toEqual(["osm:node/3", "osm:node/10"]);
  });
  it("drops a duplicate element", () => {
    expect(parseOverpass(answer([node(1, 50.9, 6.9), node(1, 50.8, 6.8)]))!).toHaveLength(1);
  });
  it("cuts HTML, control characters and long text in names and addresses", () => {
    const [s] = parseOverpass(
      answer([
        node(1, 50.9, 6.9, {
          brand: "ALDI SÜD",
          name: "ALDI SÜD <img src=x onerror=alert(1)>\u0007‮",
          "addr:street": `${"S".repeat(300)}`,
          "addr:housenumber": "1<script>",
          "addr:postcode": "<b>50667</b>",
          "addr:city": "# Köln | `x`",
        }),
      ]),
    )!;
    expect(s.name).toBe("ALDI SÜD");
    expect(s.street!.length).toBeLessThanOrEqual(73);
    expect(s.zip).toBe("50667");
    expect(JSON.stringify(s)).not.toMatch(/<|>|\\u0007|\\u202e/);
  });
  it("reads at most 200 elements", () => {
    const many = Array.from({ length: 500 }, (_, i) => node(i + 1, 50.9, 6.9));
    expect(parseOverpass(answer(many))!).toHaveLength(MAX_ELEMENTS);
  });
  it("is null for text that is not an answer with elements, empty for an answer without a hit", () => {
    expect(parseOverpass("<html>busy</html>")).toBeNull();
    expect(parseOverpass('{"elements":"x"}')).toBeNull();
    expect(parseOverpass("[]")).toBeNull();
    expect(parseOverpass(answer([]))).toEqual([]);
  });
});

describe("findAldiSuedStores", () => {
  const url = "https://overpass-api.de";
  const path = (text: string) => ({ [overpassUrl(HOME, 15).replace(url, "")]: text });
  it("makes one request and returns the stores", async () => {
    const { get, calls } = fakeGet(path(OVERPASS), url);
    expect(await findAldiSuedStores(HOME, 15, get)).toHaveLength(2);
    expect(calls).toHaveLength(1);
  });
  it("an answer that says the query did not finish is a failure, not 'no store here'", async () => {
    const busy = answer([], { remark: 'runtime error: Query timed out in "query" at line 1 after 46 seconds.' });
    await expect(findAldiSuedStores(HOME, 15, fakeGet(path(busy), url).get)).rejects.toMatchObject({ kind: "timeout" });
    const mem = answer([], { remark: "runtime error: Query run out of memory using about 2048 MB" });
    await expect(findAldiSuedStores(HOME, 15, fakeGet(path(mem), url).get)).rejects.toBeInstanceOf(FetchFailure);
    expect(overpassFailure(mem)).toBe("server");
    expect(overpassFailure(answer([], { remark: "something harmless" }))).toBeUndefined();
    expect(overpassFailure("not json")).toBeUndefined();
  });
  it('an unreadable answer and a missing page (404) are null, the service changed: never "no store"', async () => {
    expect(await findAldiSuedStores(HOME, 15, fakeGet(path("<html>x</html>"), url).get)).toBeNull();
    expect(await findAldiSuedStores(HOME, 15, fakeGet({}, url).get)).toBeNull();
  });
});
