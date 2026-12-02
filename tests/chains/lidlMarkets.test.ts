import { describe, expect, it } from "vitest";
import {
  buildOf,
  findLidlMarkets,
  parsePayload,
  parseSitemap,
  payloadPath,
  townCandidates,
  townPath,
} from "../../src/chains/lidlMarkets";
import { decodePayload, marketOfStore, storesOfPayload } from "../../src/chains/lidlPayload";
import { NeedsTown } from "../../src/chains/kauflandMarkets";
import { FetchFailure, PageChanged } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { flatten, NEARBY, MUSTERSTADT, SITEMAP, townPage, townPayload } from "./lidlPayloadFixtures";

const ORIGIN = "https://www.lidl.de";

describe("decodePayload", () => {
  it("decodes devalue's flat form, with wrappers around values", () => {
    const text = JSON.stringify([{ a: 1, list: 2 }, ["ShallowReactive", 3], [4, 5], { k: 5 }, "x", true]);
    expect(decodePayload(text)).toEqual({ a: { k: true }, list: ["x", true] });
  });
  it("gives nothing for a text that is no payload, and cuts cycles and prototype keys", () => {
    expect(decodePayload("not json")).toBeUndefined();
    expect(decodePayload("{}")).toBeUndefined();
    expect(decodePayload("[]")).toBeUndefined();
    const cyc = decodePayload(JSON.stringify([{ self: 0 }])) as { self: unknown };
    expect(cyc.self).toBe(cyc);
    const poisoned = decodePayload(JSON.stringify([{ __proto__: 1, constructor: 1, ok: 1 }, 7])) as Record<
      string,
      unknown
    >;
    expect(Object.keys(poisoned)).toEqual(["ok"]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("stores of a payload", () => {
  it("reads own stores with coordinates and nearby ones without, each once, the entry with coordinates wins", () => {
    const stores = storesOfPayload(
      decodePayload(townPayload([MUSTERSTADT[0], MUSTERSTADT[1]], [MUSTERSTADT[1], NEARBY[0]])),
    );
    expect(stores.map((s) => s.id)).toEqual(["DE90001", "DE90002", "DE90003"]);
    expect(stores[0]).toEqual({
      chain: "lidl",
      id: "DE90001",
      label: "Lidl, Beispielstr. 20, 12345 Musterstadt",
      zip: "12345",
      town: "Musterstadt",
      region: "901",
      street: "Beispielstr. 20",
      lat: 50.93751,
      lon: 6.9603,
    });
    expect(stores[1].lat).toBe(50.941);
    expect(stores[2].lat).toBeUndefined();
  });
  it("gives the national flyer's region 0 to a store without an offer region, and drops a closed store", () => {
    const stores = storesOfPayload(decodePayload(townPayload([MUSTERSTADT[0]], [NEARBY[1], NEARBY[2]])));
    expect(stores.find((s) => s.id === "DE90004")?.region).toBe("0");
    expect(stores.find((s) => s.id === "DE90005")).toBeUndefined();
  });
  it("accepts only valid ids, postcodes and regions, and coordinates inside Germany", () => {
    const good = {
      objectNumber: "DE90001",
      address: { zip: "12345", city: "Musterstadt", latitude: 50.9, longitude: 6.9 },
      marketingData: { offerRegion: 901 },
    };
    expect(marketOfStore(good)?.lat).toBe(50.9);
    expect(marketOfStore({ ...good, objectNumber: "x1" })).toBeNull();
    expect(marketOfStore({ ...good, address: { ...good.address, zip: "7822" } })).toBeNull();
    expect(marketOfStore({ ...good, marketingData: { offerRegion: "<b>" } })).toBeNull();
    expect(marketOfStore({ ...good, marketingData: { offerRegion: 5000 } })).toBeNull();
    expect(marketOfStore({ ...good, address: { ...good.address, latitude: 0, longitude: 0 } })).toMatchObject({
      id: "DE90001",
    });
    expect(marketOfStore({ ...good, address: { ...good.address, latitude: 0, longitude: 0 } })?.lat).toBeUndefined();
    expect(marketOfStore(null)).toBeNull();
  });
  it("strips markup and control characters from the town and street", () => {
    const m = marketOfStore({
      objectNumber: "DE90001",
      address: { zip: "12345", city: "Mus<b>ter</b>\u0000", streetName: "Weg\n1" },
      marketingData: { offerRegion: 901 },
    });
    expect(m?.town).toBe("Mus ter");
    expect(m?.label).toBe("Lidl, Weg 1, 12345 Mus ter");
  });
});

describe("sitemap, town page, candidates", () => {
  it("lists only the towns, not the street pages, and refuses odd slugs", () => {
    expect(parseSitemap(SITEMAP)).toEqual(["musterstadt", "musterstadt-nord", "koeln"]);
  });
  it("finds the build id of the payload", () => {
    expect(buildOf(townPage("bid_26_22_19"))).toBe("bid_26_22_19");
    expect(buildOf("<html></html>")).toBeUndefined();
    expect(buildOf("_payload.json?_b=../x")).toBeUndefined();
  });
  it("puts the typed town's own slug first, then towns that start with it, at most three", () => {
    expect(townCandidates(["musterstadt-nord", "musterstadt", "koeln"], "Musterstadt")).toEqual([
      "musterstadt",
      "musterstadt-nord",
    ]);
    expect(townCandidates(["koeln", "musterstadt"], "Köln")).toEqual(["koeln"]);
    expect(townCandidates(["bad-1", "bad-2", "bad-3", "bad-4", "bad-5"], "Bad").length).toBe(3);
    expect(townCandidates(["koeln"], "Hamburg")).toEqual([]);
  });
});

describe("findLidlMarkets", () => {
  const table = (): Record<string, string> => ({
    "/s/de-DE/filialen/sitemap.xml": SITEMAP,
    [townPath("musterstadt")]: townPage("bid_a"),
    [payloadPath("musterstadt", "bid_a")]: townPayload(MUSTERSTADT, NEARBY.slice(0, 1)),
  });
  it("reads the sitemap, then a town's page and its payload, and sends nothing but the town's address", async () => {
    const fake = fakeGet(table(), ORIGIN);
    const found = await findLidlMarkets({ town: "Musterstadt" }, fake.get);
    expect(found.markets.map((m) => m.id)).toEqual(["DE90001", "DE90002"]);
    expect(found.markets[0]).toMatchObject({ region: "901", lat: 50.93751 });
    expect(fake.calls.map((c) => c.url)).toEqual([
      `${ORIGIN}/s/de-DE/filialen/sitemap.xml`,
      `${ORIGIN}/s/de-DE/filialen/musterstadt/`,
      `${ORIGIN}/s/de-DE/filialen/musterstadt/_payload.json?_b=bid_a`,
      `${ORIGIN}/s/de-DE/filialen/musterstadt-nord/`,
    ]);
  });
  it("finds the neighbour town's store by its postcode when the postcode is typed with the town", async () => {
    const fake = fakeGet(table(), ORIGIN);
    const found = await findLidlMarkets({ zip: "12346", town: "Musterstadt" }, fake.get);
    expect(found.markets.map((m) => m.id)).toContain("DE90003");
  });
  it("needs the town: a postcode alone throws NeedsTown and sends nothing", async () => {
    const fake = fakeGet(table(), ORIGIN);
    await expect(findLidlMarkets({ zip: "12345" }, fake.get)).rejects.toBeInstanceOf(NeedsTown);
    expect(fake.calls).toEqual([]);
    expect((await findLidlMarkets({}, fake.get)).markets).toEqual([]);
  });
  it("says 'none' for a town without a page, and 'changed' for a sitemap or payload of another shape", async () => {
    expect((await findLidlMarkets({ town: "Hamburg" }, fakeGet(table(), ORIGIN).get)).markets).toEqual([]);
    await expect(
      findLidlMarkets({ town: "Musterstadt" }, fakeGet({ "/s/de-DE/filialen/sitemap.xml": "<urlset/>" }, ORIGIN).get),
    ).rejects.toBeInstanceOf(PageChanged);
    const bad = { ...table(), [payloadPath("musterstadt", "bid_a")]: flatten({ nothing: 1 }) };
    await expect(findLidlMarkets({ town: "Musterstadt" }, fakeGet(bad, ORIGIN).get)).rejects.toBeInstanceOf(
      PageChanged,
    );
    const nobuild = { ...table(), [townPath("musterstadt")]: "<html>no data</html>" };
    await expect(findLidlMarkets({ town: "Musterstadt" }, fakeGet(nobuild, ORIGIN).get)).rejects.toBeInstanceOf(
      PageChanged,
    );
  });
  it("ends with the stores read so far on a cancel, and passes a refusal on", async () => {
    const cancelled = { ...table(), [townPath("musterstadt-nord")]: new FetchFailure("cancelled", "c") };
    expect((await findLidlMarkets({ town: "Musterstadt" }, fakeGet(cancelled, ORIGIN).get)).markets.length).toBe(2);
    const blocked = { ...table(), [townPath("musterstadt")]: new FetchFailure("blocked", "b") };
    await expect(findLidlMarkets({ town: "Musterstadt" }, fakeGet(blocked, ORIGIN).get)).rejects.toMatchObject({
      kind: "blocked",
    });
  });
  it("parsePayload gives null for no valid store", () => {
    expect(parsePayload(flatten({ a: [] }))).toBeNull();
  });
});
