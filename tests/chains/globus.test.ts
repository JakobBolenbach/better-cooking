import { describe, expect, it } from "vitest";
import { fetchGlobusOffers, globus, OFFERS_PATH, parseOffers } from "../../src/chains/globus";
import { euro, flyerUnitPrice, parseMarketId, suggestUnitPrice } from "../../src/chains/globusData";
import {
  filterMarkets,
  findGlobusMarkets,
  joinStores,
  parseCodes,
  parseStoreList,
} from "../../src/chains/globusMarkets";
import { FetchFailure, type Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { CODES, FOOD_PAGE, flyer, marketsPage, normalFlyer, STORES, storeList } from "./globusFixtures";

const WWW = "https://www.globus.de";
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

describe("parseOffers", () => {
  const read = parseOffers(normalFlyer())!;

  it("keeps each food article once, whatever the number of hotspots", () => {
    expect(read.products.map((p) => p.id)).toEqual(["9001", "9002", "9003", "9004"]);
    expect(read.seen).toBe(6);
    expect(read.implausible).toBe(0);
  });

  it("reads the facts of an article", () => {
    expect(read.products[0]).toEqual({
      id: "9001",
      title: "Beispiel-Haferflocken",
      price: 1.29,
      sizeText: "500 g",
      unitPriceText: "2,58 EUR/kg",
      from: "2026-12-07",
      until: "2026-12-12",
      earlier: 1.59,
      category: FOOD_PAGE,
      kind: "offer",
    });
  });

  it("decodes entities and finds the unit price behind a remark", () => {
    expect(read.products[1]).toMatchObject({ title: "Probierkäse überbacken", unitPriceText: "16,60 EUR/kg" });
  });

  it("never takes a suggested price (an asterisk) as the earlier price", () => {
    expect(read.products[2]).toMatchObject({ price: 0.99, sizeText: "je 1 l" });
    expect(read.products[2].earlier).toBeUndefined();
  });

  it("drops non-food pages, from-prices (ab) and keeps an article whose first page is non-food", () => {
    expect(read.products.some((p) => p.id === "9101" || p.id === "9005")).toBe(false);
    const both = parseOffers(
      flyer([
        { name: "Spielwaren2", articles: [{ id: "1", title: "Beispiel-Haferbrei", price: "1,10 €" }] },
        { name: FOOD_PAGE, articles: [{ id: "1", title: "Beispiel-Haferbrei", price: "1,10 €" }] },
      ]),
    )!;
    expect(both.products.map((p) => p.id)).toEqual(["1"]);
  });

  it("gives the offer week from the days of the rows, not from longer offers", () => {
    expect(read.ranges).toEqual([{ from: "2026-12-07", until: "2026-12-12" }]);
  });

  it("drops rows without a price and counts implausible ones once per article", () => {
    const r = parseOffers(
      flyer([
        {
          name: FOOD_PAGE,
          articles: [
            { id: "1", title: "Ohne Preis", price: "" },
            { id: "2", title: "Zu teuer", price: "99999,00 €" },
            { id: "3", title: "Kein Preis", price: "gratis" },
            { id: "4", title: "Gut", price: "1,00 €" },
          ],
        },
      ]),
    )!;
    expect(r.products.map((p) => p.id)).toEqual(["4"]);
    expect(r.implausible).toBe(2);
  });

  it("takes only real days and keeps the row without them", () => {
    const r = parseOffers(
      flyer([{ name: FOOD_PAGE, articles: [{ id: "1", title: "A", price: "1,00 €", begin: "2026-02-31", end: "x" }] }]),
    )!;
    expect(r.products[0].from).toBeUndefined();
    expect(r.products[0].until).toBeUndefined();
  });

  it("is null for anything that is not the flyer file", () => {
    expect(parseOffers("<html></html>")).toBeNull();
    expect(parseOffers("{}")).toBeNull();
    expect(parseOffers('{"pages":"x"}')).toBeNull();
    expect(parseOffers("")).toBeNull();
  });

  it("returns nothing a note could be broken with (hostile fixtures)", () => {
    const evil = parseOffers(
      flyer([
        {
          name: FOOD_PAGE,
          articles: [
            {
              id: "7",
              title:
                "<script>alert(1)</script>Tomaten | [[Link]]\n# Kopf" +
                String.fromCharCode(0, 0x202e) +
                "x".repeat(300),
              price: "1,00 €",
              menge: "je <b>5</b> kg\r\n- Punkt",
              subtitle: "1 kg = 1,00\n## x",
            },
            { id: "8\n- Market: x", title: "Zweite", price: "1,00 €" },
          ],
        },
      ]),
    )!;
    expect(evil.products.map((p) => p.id)).toEqual(["7"]);
    for (const p of evil.products) {
      for (const field of [p.id, p.title, p.sizeText ?? "", p.unitPriceText ?? ""]) {
        expect(field).not.toMatch(/[<>]/);
        expect([...field].some((c) => (c.codePointAt(0) ?? 0) < 0x20 || c === String.fromCharCode(0x202e))).toBe(false);
      }
      expect(p.title.length).toBeLessThanOrEqual(120);
    }
    expect(evil.products[0].title).toContain("[[Link]]");
  });
});

describe("fetchGlobusOffers", () => {
  const path = OFFERS_PATH("mus");

  it("reads the store's flyer with one request and gives the week", async () => {
    const { get, calls } = fakeGet({ [path]: normalFlyer() }, WWW);
    const out = await fetchGlobusOffers(MARKET, get, "2026-12-08");
    expect(out.status).toBe("ok");
    expect(out.products).toHaveLength(4);
    expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
    expect(calls.map((c) => c.url)).toEqual([`${WWW}/faltblatt_online/aktuelle_woche/mus/pageitems.json`]);
    expect(out.urls).toEqual([calls[0].url]);
  });

  it("builds no address from a market id of another shape", async () => {
    const { get, calls } = fakeGet({}, WWW);
    for (const id of ["../../etc", "mus/x\n", "", "mus"]) {
      const out = await fetchGlobusOffers({ ...MARKET, id }, get, "2026-12-08");
      expect(out.status).toBe("error");
      expect(out.products).toEqual([]);
    }
    expect((await fetchGlobusOffers(null, get, "2026-12-08")).status).toBe("error");
    expect(calls).toEqual([]);
  });

  it("is changed for a flyer that is not there, is not the file, or has no food", async () => {
    expect((await fetchGlobusOffers(MARKET, fakeGet({}, WWW).get, "2026-12-08")).status).toBe("changed");
    expect((await fetchGlobusOffers(MARKET, fakeGet({ [path]: "<html>" }, WWW).get, "2026-12-08")).status).toBe(
      "changed",
    );
    const toys = flyer([{ name: "Spielwaren1", articles: [{ id: "1", title: "A", price: "1,00 €" }] }]);
    expect((await fetchGlobusOffers(MARKET, fakeGet({ [path]: toys }, WWW).get, "2026-12-08")).status).toBe("changed");
  });

  it("is changed when more than a tenth of the prices are not plausible", async () => {
    const articles = [1, 2, 3].map((n) => ({ id: `${n}`, title: `A${n}`, price: n === 1 ? "9999,00 €" : "1,00 €" }));
    const out = await fetchGlobusOffers(
      MARKET,
      fakeGet({ [path]: flyer([{ name: FOOD_PAGE, articles }]) }, WWW).get,
      "2026-12-08",
    );
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
  });

  it("turns a refusal into blocked without rows and never retries", async () => {
    const { get, calls } = fakeGet({ [path]: new FetchFailure("blocked", "403") }, WWW);
    const out = await fetchGlobusOffers(MARKET, get, "2026-12-08");
    expect(out).toMatchObject({ status: "blocked", products: [] });
    expect(calls).toHaveLength(1);
  });

  it("falls back to Monday to Sunday when no row has a usable week", async () => {
    const f = flyer([{ name: FOOD_PAGE, articles: [{ id: "1", title: "A", price: "1,00 €", begin: "x", end: "y" }] }]);
    const out = await fetchGlobusOffers(MARKET, fakeGet({ [path]: f }, WWW).get, "2026-12-09");
    expect(out.week).toEqual({ from: "2026-12-07", until: "2026-12-13" });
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
      zip: "44100",
      town: "Musterstadt",
    });
  });

  it("leaves out a store it cannot join, and does not guess between two", () => {
    const two = new Map([...codes, ["altstadt-neustadt-sued", "i-w"]]);
    expect(joinStores(listed, two).map((m) => m.id)).toEqual(["mus/musterstadt", "bei/beispieldorf"]);
    expect(joinStores(listed, new Map([["unbekannt", "xxx"]]))).toEqual([]);
  });

  it("finds stores by postcode (exact, then shorter prefixes), by town, or all", () => {
    const all = joinStores(listed, codes);
    expect(filterMarkets(all, { zip: "44100" }).map((m) => m.town)).toEqual(["Musterstadt"]);
    expect(filterMarkets(all, { zip: "44999" }).map((m) => m.town)).toEqual(["Musterstadt", "Beispieldorf-Nord"]);
    expect(filterMarkets(all, { zip: "99999" })).toEqual([]);
    expect(filterMarkets(all, { town: "altstadt" }).map((m) => m.id)).toEqual(["i-n/altstadt-neustadt"]);
    expect(filterMarkets(all, { zip: "44100", town: "ALTSTADT" })).toHaveLength(2);
    expect(filterMarkets(all, { zip: "x1", town: " " })).toHaveLength(3);
    expect(filterMarkets(all, {})).toHaveLength(3);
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
    expect(found.map((m) => m.id)).toEqual(["mus/musterstadt"]);
    expect(calls.map((c) => c.url)).toEqual([
      "https://www.globus.de/maerkte.php",
      "https://produkte.globus.de/netformic/markets/list",
    ]);
  });

  it("gives no stores for a page that is not there and lets a refusal through", async () => {
    expect(await findGlobusMarkets({}, fakeGet({}, "").get)).toEqual([]);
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
});
