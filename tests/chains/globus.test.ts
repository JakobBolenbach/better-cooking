import { describe, expect, it } from "vitest";
import { createGlobus, globus } from "../../src/chains/globus";
import { euro, flyerUnitPrice, parseMarketId, suggestUnitPrice } from "../../src/chains/globusData";
import {
  findGlobusMarkets,
  listGlobusMarkets,
  joinStores,
  parseCodes,
  parseStoreList,
} from "../../src/chains/globusMarkets";
import { FetchFailure, PageChanged, type Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { CODES, marketsPage, normalFlyer, STORES, storeList, suggest } from "./globusFixtures";

const MARKET: Market = { chain: "globus", id: "mus/musterstadt", label: "Musterstadt" };

describe("price texts", () => {
  it("reads the forms the flyer uses and refuses the rest", () => {
    expect(euro("1,99 €")).toBe(1.99);
    expect(euro("7.99 €")).toBe(7.99);
    expect(euro("29.99** €")).toBe(29.99);
    expect(euro("7,77 €7,77 €")).toBe(7.77);
    expect(euro("7,77 €8,88 €")).toBeUndefined();
    expect(euro("")).toBeUndefined();
    expect(euro("ab 1,99 €")).toBeUndefined();
    expect(euro("1,99 € <script>")).toBeUndefined();
    expect(euro(1.99)).toBeUndefined();
  });

  it("reads unit prices in the two forms and keeps only weight and volume scales", () => {
    expect(flyerUnitPrice("1 kg = 29.88")).toBe("29,88 EUR/kg");
    expect(flyerUnitPrice("Verschiedene Sorten, 100 g = 1,59")).toBe("1,59 EUR/100 g");
    expect(flyerUnitPrice("1 l = 2.65")).toBe("2,65 EUR/l");
    expect(flyerUnitPrice("1 m = 0.14")).toBeUndefined();
    expect(flyerUnitPrice("Ursprung Italien, KL I")).toBeUndefined();
    expect(suggestUnitPrice("(19,95 € / 1 kg)")).toBe("19,95 EUR/kg");
    expect(suggestUnitPrice("(2,70 € / 1 l)")).toBe("2,70 EUR/l");
    expect(suggestUnitPrice("(0,14 € / 1 m)")).toBeUndefined();
  });

  it("takes a market id only in the stored shape", () => {
    expect(parseMarketId("mus/musterstadt")).toEqual({ code: "mus", slug: "musterstadt" });
    expect(parseMarketId("i-o/idar-oberstein")).toEqual({ code: "i-o", slug: "idar-oberstein" });
    for (const bad of [
      "mus",
      "mus/../x",
      "MUS/x1",
      "mus/x?y=1",
      "mus/a b",
      "mus/x/y",
      "",
      undefined,
      "mus/musterstadt\n#x",
    ])
      expect(parseMarketId(bad)).toBeNull();
  });
});

describe("markets", () => {
  const codes = parseCodes(marketsPage(CODES));
  const listed = parseStoreList(storeList(STORES));

  it("reads the flyer code of each town path once", () => {
    expect([...codes]).toEqual([
      ["musterstadt", "mus"],
      ["beispieldorf", "bei"],
      ["altstadt", "i-n"],
    ]);
  });

  it("reads name, street, postcode and town of each store", () => {
    expect(listed[1]).toEqual({
      slug: "beispieldorf",
      name: "Beispieldorf",
      street: "Testallee 22",
      zip: "44250",
      town: "Beispieldorf-Nord",
    });
    expect(listed).toHaveLength(3);
  });

  it("joins the two lists by the town path, and a district path by its unique prefix", () => {
    const markets = joinStores(listed, codes);
    expect(markets.map((m) => m.id)).toEqual(["mus/musterstadt", "bei/beispieldorf", "i-n/altstadt-neustadt"]);
    expect(markets[0]).toEqual({
      chain: "globus",
      id: "mus/musterstadt",
      label: "Musterstadt, Beispielweg 1, 44100 Musterstadt",
      name: "Musterstadt",
      street: "Beispielweg 1",
      zip: "44100",
      town: "Musterstadt",
    });
  });

  it("leaves out a store it cannot join, and does not guess between two", () => {
    const two = new Map([...codes, ["altstadt-neustadt-sued", "i-w"]]);
    expect(joinStores(listed, two).map((m) => m.id)).toEqual(["mus/musterstadt", "bei/beispieldorf"]);
    expect(joinStores(listed, new Map([["unbekannt", "xxx"]]))).toEqual([]);
  });

  it("finds stores with the shared search: same postcode, same town, shorter prefix, at most ten, none for an empty query", async () => {
    const pages = {
      "https://www.globus.de/maerkte.php": marketsPage(CODES),
      "https://produkte.globus.de/netformic/markets/list": storeList(STORES),
    };
    const find = async (q: { zip?: string; town?: string }) =>
      (await findGlobusMarkets(q, fakeGet(pages, "").get)).markets.map((m) => m.town);
    expect(await find({ zip: "44100" })).toEqual(["Musterstadt", "Beispieldorf-Nord"]);
    expect(await find({ town: "MUSTERSTADT" })).toEqual(["Musterstadt"]);
    expect(await find({ zip: "99999" })).toEqual([]);
    expect(await find({})).toEqual([]);
    expect(await find({ town: "Muster" })).toEqual([]);
  });

  it("lists every store of the two pages joined, with name and street", async () => {
    const pages = {
      "https://www.globus.de/maerkte.php": marketsPage(CODES),
      "https://produkte.globus.de/netformic/markets/list": storeList(STORES),
    };
    const list = await listGlobusMarkets(fakeGet(pages, "").get);
    expect(list.map((m) => [m.id, m.name, m.street])).toEqual([
      ["mus/musterstadt", "Musterstadt", "Beispielweg 1"],
      ["bei/beispieldorf", "Beispieldorf", "Testallee 22"],
      ["i-n/altstadt-neustadt", "Altstadt-Neustadt", "Ringstraße 3"],
    ]);
    expect(list.every((m) => m.lat === undefined)).toBe(true);
  });

  it("makes two GET requests and nothing else", async () => {
    const { get, calls } = fakeGet(
      {
        "https://www.globus.de/maerkte.php": marketsPage(CODES),
        "https://produkte.globus.de/netformic/markets/list": storeList(STORES),
      },
      "",
    );
    const found = await findGlobusMarkets({ zip: "44100" }, get);
    expect(found.markets.map((m) => m.id)[0]).toBe("mus/musterstadt");
    expect(calls.map((c) => c.url)).toEqual([
      "https://www.globus.de/maerkte.php",
      "https://produkte.globus.de/netformic/markets/list",
    ]);
  });

  it("is changed for a page that is not there or has no stores, and lets a refusal through", async () => {
    await expect(findGlobusMarkets({}, fakeGet({}, "").get)).rejects.toBeInstanceOf(PageChanged);
    const noList = fakeGet({ "https://www.globus.de/maerkte.php": marketsPage(CODES) }, "").get;
    await expect(findGlobusMarkets({}, noList)).rejects.toBeInstanceOf(PageChanged);
    const blocked = fakeGet({ "https://www.globus.de/maerkte.php": new FetchFailure("blocked", "403") }, "").get;
    await expect(findGlobusMarkets({}, blocked)).rejects.toMatchObject({ kind: "blocked" });
  });

  it("does not take markup or line breaks from the store list", () => {
    const evil = storeList([
      {
        slug: "musterstadt",
        name: "&lt;img src=x onerror=1&gt;Evil | [[x]]",
        street: "Weg 1",
        zip: "44100",
        town: "Ort",
      },
    ]);
    const m = joinStores(parseStoreList(evil), codes)[0];
    expect(m.label).not.toMatch(/[<>\n]/);
    expect(m.label).toContain("Evil | [[x]]");
    expect(
      parseStoreList(storeList([{ slug: "musterstadt", name: "<b>Roh</b>", street: "S", zip: "44100", town: "T" }])),
    ).toEqual([]);
    const bad = storeList([
      { slug: "Bad Slug", name: "A", street: "B", zip: "44100", town: "C" },
      { slug: "musterstadt", name: "N", street: "S", zip: "4410", town: "T" },
    ]);
    expect(parseStoreList(bad)).toEqual([]);
  });
});

describe("the chain", () => {
  it("names its hosts, needs a market and carries a parser version", () => {
    expect(globus).toMatchObject({ id: "globus", parser: "globus@1", needsMarket: true });
    expect(globus.hosts).toEqual(["www.globus.de", "produkte.globus.de"]);
    expect(typeof globus.findMarkets).toBe("function");
    expect(typeof globus.fetchRegular).toBe("function");
  });

  it("hands the offers of its last run to the regular prices of the same store and day, and to no other", async () => {
    const table = {
      "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json": normalFlyer(),
      "https://produkte.globus.de/musterstadt/suggest?search=Haferflocken": suggest([
        { id: "9001", name: "Beispiel-Haferflocken, 500 g", price: "1,29 €" },
      ]),
      "https://produkte.globus.de/beispieldorf/suggest?search=Haferflocken": suggest([
        { id: "9001", name: "Beispiel-Haferflocken, 500 g", price: "1,29 €" },
      ]),
    };
    const want = [{ key: "haferflocken", name: "Haferflocken", unit: "g" }];
    const flyerCalls = (calls: { url: string }[]): number => calls.filter((c) => c.url.includes("pageitems")).length;
    const chain = createGlobus();
    await chain.fetchOffers(MARKET, fakeGet(table, "").get, "2026-12-08");
    const same = fakeGet(table, "");
    const out = await chain.fetchRegular!(MARKET, want, same.get, "2026-12-08");
    expect(flyerCalls(same.calls)).toBe(0);
    expect(out.products).toEqual([]);
    expect(out.misses).toEqual([]);
    const nextDay = fakeGet(table, "");
    await chain.fetchRegular!(MARKET, want, nextDay.get, "2026-12-09");
    expect(flyerCalls(nextDay.calls)).toBe(1);
    const otherStore = fakeGet(table, "");
    await chain.fetchRegular!({ ...MARKET, id: "bei/beispieldorf" }, want, otherStore.get, "2026-12-08");
    expect(flyerCalls(otherStore.calls)).toBe(1);
  });

  it("does not hand on rows of a flyer that does not cover the day (last or next week's)", async () => {
    const table = {
      "https://www.globus.de/faltblatt_online/aktuelle_woche/mus/pageitems.json": normalFlyer(),
      "https://produkte.globus.de/musterstadt/suggest?search=Haferflocken": suggest([
        { id: "9001", name: "Beispiel-Haferflocken, 500 g", price: "1,29 €" },
      ]),
    };
    const want = [{ key: "haferflocken", name: "Haferflocken", unit: "g" }];
    const chain = createGlobus();
    // Sunday: the file ends Saturday, the offers are last week's.
    expect((await chain.fetchOffers(MARKET, fakeGet(table, "").get, "2026-12-13")).note).toContain("last week's");
    const later = fakeGet(table, "");
    await chain.fetchRegular!(MARKET, want, later.get, "2026-12-13");
    expect(later.calls.filter((c) => c.url.includes("pageitems"))).toHaveLength(1);
    expect(later.calls.filter((c) => c.url.includes("suggest"))).toHaveLength(0);
  });
});
