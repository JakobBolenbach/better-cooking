// Aldi Nord's store list (#325, ADR 0012 D5): the `apiData` of the store page, with coordinates, and what a hostile page can do.
import { describe, expect, it } from "vitest";
import { parseAldiNordStores, listAldiNordStores, STORES_PATH } from "../../src/chains/aldiNordStores";
import { PageChanged } from "../../src/chains/types";
import { nextPage } from "./aldiNordFixtures";
import { fakeGet } from "./fakeGet";
import { aldiNordPage } from "../radiusFixtures";

const page = (locations: unknown[]): string =>
  nextPage([["STORE_UBERALL_LOCATIONS_GET", { status: "SUCCESS", response: { locations } }]]);
const store = (over: Record<string, unknown> = {}) => ({
  id: 1,
  identifier: "DE000201",
  lat: 50.94,
  lng: 6.96,
  name: "ALDI Nord",
  country: "DE",
  city: "Köln",
  streetAndNumber: "Beispielweg 1",
  zip: "50667",
  openingHours: [{ dayOfWeek: 1 }],
  googlePlaceId: "x",
  ...over,
});

describe("parseAldiNordStores", () => {
  it("reads id, name, street, postcode, town and coordinates, and nothing else", () => {
    const stores = parseAldiNordStores(aldiNordPage())!;
    expect(stores).toHaveLength(2);
    expect(stores[0]).toEqual({
      chain: "aldi-nord",
      id: "DE000101",
      label: "ALDI Nord, Hauptstraße 7, 51709 Marienheide",
      name: "ALDI Nord",
      street: "Hauptstraße 7",
      zip: "51709",
      town: "Marienheide",
      lat: 51.05,
      lon: 7.3,
    });
    expect(JSON.stringify(stores)).not.toMatch(/openingHours|googlePlaceId|province|dayOfWeek/);
  });
  it("keeps a store without usable coordinates, without them", () => {
    const [a, b, c] = parseAldiNordStores(
      page([
        store({ lat: 0, lng: 0 }),
        store({ identifier: "DE2", lat: "x" }),
        store({ identifier: "DE3", lat: 1e308 }),
      ]),
    )!;
    for (const m of [a, b, c]) {
      expect(m.lat).toBeUndefined();
      expect(m.lon).toBeUndefined();
    }
  });
  it("drops a store abroad, a duplicate id and an id that is a path or too long", () => {
    const list = parseAldiNordStores(
      page([
        store({ identifier: "DE1" }),
        store({ identifier: "DE1" }),
        store({ identifier: "AT1", country: "AT" }),
        store({ identifier: "../../x" }),
        store({ identifier: "https://evil.example/" }),
        store({ identifier: "A".repeat(41) }),
        store({ identifier: 5 }),
        store({ identifier: "DE9" }),
      ]),
    )!;
    expect(list.map((m) => m.id)).toEqual(["DE1", "DE9"]);
  });
  it("cuts text to plain lines: tags, control characters, pipes stay as text for the writer to escape", () => {
    const [m] = parseAldiNordStores(
      page([
        store({
          city: "<b>Köln</b>\u0000‮",
          streetAndNumber: `x${"y".repeat(500)}`,
          name: "<script>alert(1)</script>",
        }),
      ]),
    )!;
    expect(m.town).toBe("Köln");
    expect(m.street!.length).toBeLessThanOrEqual(60);
    expect(m.name).not.toMatch(/[<>]/);
    expect(JSON.stringify(m)).not.toMatch(/\\u0000|\\u202e/);
  });
  it("ignores a postcode that is not five digits and reads at most 6000 stores", () => {
    expect(parseAldiNordStores(page([store({ zip: "5066" })]))![0].zip).toBeUndefined();
    const many = Array.from({ length: 7000 }, (_, i) => store({ identifier: `DE${i}` }));
    expect(parseAldiNordStores(page(many))!.length).toBe(6000);
  });
  it("is null when the page has no list, the list is not a list, or no store is valid", () => {
    expect(parseAldiNordStores("<html>nothing</html>")).toBeNull();
    expect(parseAldiNordStores(nextPage([["OTHER", { response: {} }]]))).toBeNull();
    expect(parseAldiNordStores(page([]))).toBeNull();
    expect(
      parseAldiNordStores(nextPage([["STORE_UBERALL_LOCATIONS_GET", { response: { locations: "x" } }]])),
    ).toBeNull();
    expect(parseAldiNordStores(page([null, 3, "x", {}]))).toBeNull();
  });
});

describe("listAldiNordStores", () => {
  it("makes one plain request for the store page", async () => {
    const { get, calls } = fakeGet({ [STORES_PATH]: aldiNordPage() });
    expect(await listAldiNordStores(get)).toHaveLength(2);
    expect(calls.map((c) => c.url)).toEqual([`https://www.aldi-nord.de${STORES_PATH}`]);
  });
  it("a page that is gone or has changed is a PageChanged, never an empty list", async () => {
    await expect(listAldiNordStores(fakeGet({}).get)).rejects.toBeInstanceOf(PageChanged);
    await expect(listAldiNordStores(fakeGet({ [STORES_PATH]: "<html></html>" }).get)).rejects.toBeInstanceOf(
      PageChanged,
    );
  });
});
