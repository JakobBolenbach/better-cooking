// Photon geocoding (#325, ADR 0012 D3): the request, the parser with hostile answers, the one or two requests of a typed place, the pin of an
// address and the offline fallback from store lists.
import { describe, expect, it } from "vitest";
import { FetchFailure } from "../src/chains/types";
import {
  townOfCandidate,
  MAX_FEATURES,
  type PinCheck,
  geocode,
  geocodePlace,
  parsePhoton,
  photonUrl,
  pinOf,
  placeQuery,
  postcodeCentroid,
  queryText,
} from "../src/geocode";
import { fakeGet } from "./chains/fakeGet";
import { photonAddress, photonPostcode } from "./radiusFixtures";

const ORIGIN = "https://photon.komoot.io";
const feature = (props: Record<string, unknown>, coordinates: unknown = [6.96, 50.94], type: unknown = "Point") => ({
  type: "Feature",
  properties: props,
  geometry: { type, coordinates },
});
const collection = (features: unknown[]): string => JSON.stringify({ type: "FeatureCollection", features });
const city = (name: string, extra: Record<string, unknown> = {}) => ({
  osm_key: "place",
  osm_value: "city",
  name,
  state: "Nordrhein-Westfalen",
  countrycode: "DE",
  ...extra,
});

describe("photonUrl", () => {
  it("is exactly the request of the ADR: the text, German, five hits, the box of Germany", () => {
    const url = new URL(photonUrl("50667 Köln")!);
    expect(url.origin).toBe(ORIGIN);
    expect(url.pathname).toBe("/api/");
    expect(url.searchParams.get("q")).toBe("50667 Köln");
    expect(url.searchParams.get("lang")).toBe("de");
    expect(url.searchParams.get("limit")).toBe("5");
    expect(url.searchParams.get("bbox")).toBe("5.8,47.2,15.1,55.1");
    expect([...url.searchParams.keys()].sort()).toEqual(["bbox", "lang", "limit", "q"]);
  });
  it("cuts and cleans the typed text and sends nothing for an empty one", () => {
    expect(photonUrl("   ")).toBeNull();
    expect(photonUrl("\u0000\n\t")).toBeNull();
    expect(queryText("Köln\n‮&host=evil")).toBe("Köln &host=evil");
    expect(new URL(photonUrl("a&b=c#d")!).searchParams.get("q")).toBe("a&b=c#d");
    expect(new URL(photonUrl("x".repeat(500))!).searchParams.get("q")).toHaveLength(100);
  });
  it("asks for the postcode alone when a whole postcode was typed", () => {
    expect(placeQuery("50667 Köln")).toBe("50667");
    expect(placeQuery("Köln 50667")).toBe("50667");
    expect(placeQuery("50667")).toBe("50667");
    expect(placeQuery("Köln")).toBe("Köln");
    expect(placeQuery("506")).toBe("506");
  });
});

describe("parsePhoton", () => {
  it("reads a postcode hit of the real service as a labelled candidate with the point rounded to 2 decimals", () => {
    expect(parsePhoton(photonPostcode("50667", "Köln", 50.93863985991556, 6.955029637741542))).toEqual([
      {
        label: "50667 Köln, Nordrhein-Westfalen",
        lat: 50.94,
        lng: 6.96,
        kind: "postcode",
        postcode: "50667",
        city: "Köln",
      },
    ]);
  });
  it("reads a town hit, an address hit and keeps 5 decimals when asked", () => {
    const list = parsePhoton(collection([feature(city("Hamm"), [7.8191185, 51.681281])]))!;
    expect(list[0]).toMatchObject({ label: "Hamm, Nordrhein-Westfalen", kind: "place", lat: 51.68, lng: 7.82 });
    const pin = parsePhoton(photonAddress(51.5073881, 7.1921676), 5)!;
    expect(pin[0]).toMatchObject({ kind: "address", lat: 51.50739, lng: 7.19217, postcode: "50859" });
    expect(pin[0].label).toBe("Beispielweg 1, 50859 Köln, Nordrhein-Westfalen");
  });
  it("is null when the text is not a feature collection, an empty list for a valid answer without a usable hit", () => {
    for (const bad of ["", "<html>", "[]", "null", '{"features":"x"}', '{"type":"FeatureCollection"}'])
      expect(parsePhoton(bad)).toBeNull();
    expect(parsePhoton(collection([]))).toEqual([]);
  });
  it("drops points outside Germany, huge, non-finite, non-numeric and malformed geometries", () => {
    const list = parsePhoton(
      collection([
        feature(city("Paris"), [2.35, 48.85]),
        feature(city("Null"), [0, 0]),
        feature(city("Huge"), [1e308, 1e308]),
        feature(city("Text"), ["6.9", "50.9"]),
        feature(city("Short"), [6.9]),
        feature(city("NoArray"), "6.9,50.9"),
        feature(city("Line"), [6.9, 50.9], "LineString"),
        feature(city("Swapped"), [50.9, 6.9]),
        feature(city("Austria", { countrycode: "AT" }), [13.0, 47.8]),
        null,
        "x",
        { type: "Feature" },
        feature(city("Hamm")),
      ]),
    )!;
    expect(list.map((c) => c.label)).toEqual(["Hamm, Nordrhein-Westfalen"]);
  });
  it("drops a point that rounding to 2 decimals would carry across the border box", () => {
    expect(parsePhoton(collection([feature(city("Rand"), [6.0, 47.1999])]))).toEqual([]);
    expect(parsePhoton(collection([feature(city("Rand"), [6.0, 47.2])]))).toHaveLength(1);
  });
  it("strips HTML, control characters, bidirectional marks and cuts long names", () => {
    const [c] = parsePhoton(
      collection([
        feature(city("<img src=x onerror=alert(1)>Köln<script>x</script>\u0000‮", { state: "# Land | x" })),
        feature(city("L".repeat(400))),
      ]),
    )!;
    expect([...c.label].some((ch) => ch === "<" || ch === ">" || ch === "\u202e" || ch.charCodeAt(0) < 0x20)).toBe(
      false,
    );
    expect(c.label).toContain("Köln");
    const [, long] = parsePhoton(collection([feature(city("A")), feature(city("L".repeat(400)))]))!;
    expect(long.label.length).toBeLessThanOrEqual(120);
  });
  it("keeps at most 20 features, whatever the server sends, and drops duplicates", () => {
    const many = Array.from({ length: 300 }, (_, i) => feature(city(`Ort ${i}`), [6 + i / 100, 50.9]));
    expect(parsePhoton(collection(many))).toHaveLength(MAX_FEATURES);
    expect(parsePhoton(collection([feature(city("Hamm")), feature(city("Hamm"))]))).toHaveLength(1);
  });
  it("ignores a postcode that is not five digits", () => {
    const [c] = parsePhoton(
      collection([feature({ osm_key: "building", postcode: "123", street: "S", countrycode: "DE" })]),
    )!;
    expect(c.postcode).toBeUndefined();
  });
});

describe("geocode, geocodePlace and pinOf", () => {
  const url = (q: string) => `/api/?q=${encodeURIComponent(q)}&lang=de&limit=5&bbox=5.8,47.2,15.1,55.1`;
  it("one request for a typed postcode with a town, for the postcode alone; the stations of the town are no place", async () => {
    const { get, calls } = fakeGet({ [url("50667")]: photonPostcode("50667", "Köln", 50.94, 6.96) }, ORIGIN);
    const hits = await geocodePlace("50667 Köln", get);
    expect(hits?.map((h) => h.label)).toEqual(["50667 Köln, Nordrhein-Westfalen"]);
    expect(calls).toHaveLength(1);
  });
  it("a typed town goes as it is and only places stay when the answer has places and other things", async () => {
    const answer = collection([
      feature(city("Köln"), [6.96, 50.94]),
      feature({ osm_key: "railway", osm_value: "station", name: "Köln Hbf", city: "Köln", countrycode: "DE" }),
    ]);
    const { get, calls } = fakeGet({ [url("Köln")]: answer }, ORIGIN);
    expect((await geocodePlace("Köln", get))!.map((h) => h.kind)).toEqual(["place"]);
    expect(calls).toHaveLength(1);
  });
  it("a postcode that Photon does not know gets one more request with the typed text, and no more", async () => {
    const { get, calls } = fakeGet(
      { [url("99999")]: collection([]), [url("99999 Nirgendwo")]: collection([feature(city("Nirgendwo"))]) },
      ORIGIN,
    );
    expect((await geocodePlace("99999 Nirgendwo", get))!.map((h) => h.label)).toEqual([
      "Nirgendwo, Nordrhein-Westfalen",
    ]);
    expect(calls).toHaveLength(2);
    const none = fakeGet({ [url("99999")]: collection([]), [url("99999 Nirgendwo")]: collection([]) }, ORIGIN);
    expect(await geocodePlace("99999 Nirgendwo", none.get)).toEqual([]);
    expect(none.calls).toHaveLength(2);
  });
  it("an answer that is not Photon's is null, an empty text sends nothing, a failure of get is thrown", async () => {
    expect(await geocodePlace("50667", fakeGet({ [url("50667")]: "<html>" }, ORIGIN).get)).toBeNull();
    const idle = fakeGet({}, ORIGIN);
    expect(await geocode("  ", idle.get)).toEqual([]);
    expect(idle.calls).toHaveLength(0);
    await expect(
      geocode("Köln", fakeGet({ [url("Köln")]: new FetchFailure("blocked", "no") }, ORIGIN).get),
    ).rejects.toMatchObject({ kind: "blocked" });
  });
  it("pins an address to 5 decimals when its postcode is the store's, and gives nothing for no hit", async () => {
    const q = "Beispielweg 1, 50859 Köln";
    const check = { zip: "50859", marginKm: 10 };
    expect(await pinOf(q, fakeGet({ [url(q)]: photonAddress(50.9361234, 6.8582345) }, ORIGIN).get, check)).toEqual({
      lat: 50.93612,
      lng: 6.85823,
    });
    expect(await pinOf(q, fakeGet({ [url(q)]: collection([]) }, ORIGIN).get, check)).toBeUndefined();
  });
  it("does not take a street of the same name in another town, a place centre or a hit without an address as the pin", async () => {
    const q = "Beispielweg 1, 50859 Köln";
    const check: PinCheck = { zip: "50859", marginKm: 10 };
    const pin = (body: string, c: PinCheck = check) => pinOf(q, fakeGet({ [url(q)]: body }, ORIGIN).get, c);
    // Same street, other postcode: no pin (the second, right hit is still taken).
    expect(await pin(photonAddress(53.55, 9.99, { postcode: "20095", city: "Hamburg" }))).toBeUndefined();
    const features = (body: string) => (JSON.parse(body) as { features: unknown[] }).features;
    const two = JSON.stringify({
      features: [
        ...features(photonAddress(53.55, 9.99, { postcode: "20095" })),
        ...features(photonAddress(50.93, 6.85)),
      ],
    });
    expect(await pin(two)).toEqual({ lat: 50.93, lng: 6.85 });
    // A place centre or a bare street is no store position, even in the right postcode.
    const centre = { osm_key: "place", osm_value: "suburb", name: "Ehrenfeld", postcode: "50859", countrycode: "DE" };
    expect(await pin(collection([feature(centre, [6.9, 50.95])]))).toBeUndefined();
    const street = { osm_key: "highway", osm_value: "residential", name: "Beispielweg", postcode: "50859" };
    expect(await pin(collection([feature(street, [6.9, 50.95])]))).toBeUndefined();
    // A hit without a postcode counts only near the postcode's centroid.
    const bare = photonAddress(50.93, 6.85, { postcode: undefined });
    expect(await pin(bare)).toBeUndefined();
    expect(await pin(bare, { ...check, centroid: { lat: 50.94, lng: 6.86 } })).toEqual({ lat: 50.93, lng: 6.85 });
    expect(await pin(bare, { ...check, centroid: { lat: 53.5, lng: 10 } })).toBeUndefined();
    // A store without a whole postcode cannot be checked.
    expect(await pin(photonAddress(50.93, 6.85), { zip: "", marginKm: 10 })).toBeUndefined();
  });
  it('an answer with another status than 200 is null (the service changed), not "no place"', async () => {
    const gone = fakeGet({ [url("Köln")]: { status: 404, text: "{}", headers: {}, bytes: 2 } }, ORIGIN);
    expect(await geocode("Köln", gone.get)).toBeNull();
  });
});

describe("postcodeCentroid (the offline fallback)", () => {
  const m = (zip: string, lat?: number, lon?: number) => ({ zip, lat, lon });
  it("is the median point of the stores of that postcode, rounded to 2 decimals", () => {
    const c = postcodeCentroid("50667", [
      m("50667", 50.9381, 6.9551),
      m("50667", 50.9411, 6.9609),
      m("50667", 50.9, 6.9),
      m("50668", 51, 7),
    ]);
    expect(c).toEqual({ label: "50667", lat: 50.94, lng: 6.96, kind: "postcode", postcode: "50667" });
  });
  it("needs the whole postcode and a store with coordinates; the prefix is too coarse", () => {
    expect(postcodeCentroid("506", [m("50667", 50.9, 6.9)])).toBeUndefined();
    expect(postcodeCentroid("50668", [m("50667", 50.9, 6.9)])).toBeUndefined();
    expect(postcodeCentroid("50667", [m("50667")])).toBeUndefined();
    expect(postcodeCentroid("50667", [])).toBeUndefined();
  });
});

describe("townOfCandidate (#645)", () => {
  const c = (over: Partial<Parameters<typeof townOfCandidate>[0]>) => ({ label: "x", kind: "other" as const, ...over });
  it("takes the city of a hit, or the name of a town or village; never a street, a place of interest or an address without a city", () => {
    expect(townOfCandidate(c({ city: "Köln", kind: "postcode", label: "50667 Köln" }))).toBe("Köln");
    expect(townOfCandidate(c({ kind: "place", label: "Hamm, Nordrhein-Westfalen" }))).toBe("Hamm");
    expect(
      townOfCandidate(c({ kind: "other", label: "Hauptbahnhof, Bahnhofsplatz, Nordrhein-Westfalen" })),
    ).toBeUndefined();
    expect(townOfCandidate(c({ kind: "address", label: "Hauptstr. 1, 50667 Köln" }))).toBeUndefined();
    expect(townOfCandidate(c({ kind: "place", label: "50667" }))).toBeUndefined();
    expect(townOfCandidate(c({ city: "Köln, Süd", kind: "other" }))).toBeUndefined();
  });
});
