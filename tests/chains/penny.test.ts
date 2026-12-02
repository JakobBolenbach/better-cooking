import { describe, expect, it } from "vitest";
import { fetchPennyOffers, penny } from "../../src/chains/penny";
import { applyTiles, MAX_TILE_REQUESTS, parseTiles, tileCategories } from "../../src/chains/pennyRest";
import { parsePennyOffers } from "../../src/chains/pennyOffers";
import { FetchFailure, type Market } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { NORMAL, NORMAL_EXTRA, type FxSection, NORMAL_TILES, offersPage, tilesJson } from "./pennyFixtures";

const ORIGIN = "https://www.penny.de";
const MARKET: Market = {
  chain: "penny",
  id: "100001",
  label: "Penny Test",
  zip: "50668",
  town: "Köln",
  region: "99Z-01-01",
};
const TODAY = "2026-12-02";
const PAGE_PATH = "/angebote/2026-49/99Z-01-01";
const tilePath = (c: string): string => `/.rest/offers/by-category/2026-49/${c}?region=99Z-01-01`;

/** A table with the normal week: page, the tiles of the categories with app offers, and next week not published. */
function normalTable(): Record<string, string> {
  return {
    [PAGE_PATH]: offersPage(NORMAL),
    [tilePath("top-angebote")]: tilesJson(NORMAL_TILES["top-angebote"]),
    [tilePath("obst-und-gemuese")]: tilesJson(NORMAL_TILES["obst-und-gemuese"]),
    [tilePath("getraenke")]: tilesJson(NORMAL_TILES["getraenke"]),
  };
}

describe("parsePennyOffers", () => {
  const page = parsePennyOffers(offersPage([...NORMAL, ...NORMAL_EXTRA]), false)!;
  const byId = (id: string) => page.offers.find((o) => o.row.id === id);

  it("drops non-food by the explicit tag and by the category name, keeps a section tagged false", () => {
    expect(page.seen).toBe(10);
    expect(page.catalogs).toBe(6);
    expect(page.matched).toBe(6);
    expect(page.implausible).toBe(0);
    expect(page.pageWeek).toBe("2026-49");
    expect(page.offers.map((o) => o.row.id)).toEqual([
      "beispiel-haferflocken",
      "fantasia-nuss-creme",
      "orangen",
      "beispiel-aepfel",
      "fantasia-limo",
      "orangen-2026-12-03",
      "beispiel-hackfleisch",
    ]);
    // Drugstore goods are tagged food on the real page; the Christmas tree sits in a food section; the pillow is tagged nonfood.
    expect(byId("beispiel-zahncreme")).toBeUndefined();
    expect(byId("weihnachtsbaum")).toBeUndefined();
    expect(byId("beispiel-kissen")).toBeUndefined();
  });

  it("reads the facts of an offer", () => {
    expect(byId("beispiel-haferflocken")!.row).toEqual({
      id: "beispiel-haferflocken",
      title: "KÖLLN Beispiel-Haferflocken",
      price: 0.99,
      sizeText: "je 500 g",
      unitPriceText: "1,98 EUR/kg",
      from: "2026-11-30",
      until: "2026-12-05",
      category: "Top Angebote",
      kind: "offer",
    });
  });

  it("takes the offer's own days, strips soft hyphens and reads the capital I as litre", () => {
    expect(byId("fantasia-limo")!.row).toMatchObject({
      title: "FANTASIA Limo",
      sizeText: "je 0,2 l",
      unitPriceText: "2,50 EUR/l",
      from: "2026-12-03",
      until: "2026-12-05",
    });
  });

  it("gives an app-only offer the app price and no price without the app", () => {
    for (const [id, appPrice] of [
      ["fantasia-nuss-creme", 2.19],
      ["beispiel-aepfel", 1.49],
    ] as const) {
      const o = byId(id)!;
      expect(o.appOnly).toBe(true);
      expect(o.row.appPrice).toBe(appPrice);
      // never 0 and no unit price: the page's unit price belongs to the app price
      expect("price" in o.row).toBe(false);
      expect("unitPriceText" in o.row).toBe(false);
    }
    expect(byId("beispiel-haferflocken")!.appOnly).toBe(false);
  });

  it("drops a product that is listed twice with the same days", () => {
    const twice: FxSection[] = [
      { name: "top-angebote", offers: [{ slug: "a", name: "A", price: "1.00" }] },
      { name: "obst-und-gemuese", offers: [{ slug: "a", name: "A", price: "1.00" }] },
    ];
    expect(parsePennyOffers(offersPage(twice), false)!.offers.map((o) => o.row.id)).toEqual(["a"]);
  });

  it("reads the address of the page for itself", () => {
    expect(page.address).toEqual({ week: "2026-49", region: "99Z-01-01" });
    const jsonLd = offersPage(NORMAL)
      .replace(/<link rel="canonical"[^>]*>/, "")
      .replace(
        "</head>",
        '<script type="application/ld+json">{"url":"https://www.penny.de/angebote/2026-49/99Z-01-02"}</script></head>',
      );
    expect(parsePennyOffers(jsonLd, false)!.address).toEqual({ week: "2026-49", region: "99Z-01-02" });
    expect(
      parsePennyOffers(offersPage(NORMAL).replace(/<link rel="canonical"[^>]*>/, ""), false)!.address,
    ).toBeUndefined();
  });

  it("keeps a product that is listed twice once, the second with its first day", () => {
    expect(page.offers.filter((o) => o.row.id.startsWith("orangen")).map((o) => o.key)).toEqual([
      "obst-und-gemuese/orangen",
      "getraenke/orangen",
    ]);
  });

  it("marks preview rows and keeps no image, link or other field", () => {
    const later = parsePennyOffers(offersPage(NORMAL, "2026-50"), true)!;
    expect(later.offers.every((o) => o.row.preview === true)).toBe(true);
    const text = JSON.stringify(page.offers.map((o) => o.row));
    expect(text).not.toMatch(/http|cdn\.penny|image|seller|availability|@id/);
    for (const o of page.offers)
      for (const k of Object.keys(o.row))
        expect([
          "id",
          "title",
          "price",
          "appPrice",
          "sizeText",
          "unitPriceText",
          "from",
          "until",
          "category",
          "kind",
          "preview",
        ]).toContain(k);
  });

  it("is null when the page has no offer catalogs", () => {
    expect(parsePennyOffers("<html>Nicht gefunden</html>", false)).toBeNull();
    expect(parsePennyOffers("", false)).toBeNull();
  });

  it("asks the categories with app offers first, then the other food categories, once each", () => {
    expect(tileCategories(page.offers)).toEqual({
      categories: ["top-angebote", "obst-und-gemuese", "getraenke", "framstag"],
      cut: false,
    });
  });

  it("asks at most the cap, app categories first, and says when some of those did not fit", () => {
    const sections: FxSection[] = Array.from({ length: 20 }, (_, i) => ({
      name: `kat-${i}`,
      offers: [{ slug: `p${i}`, name: `P ${i}`, price: "1.00", app: i >= 17 }],
    }));
    const many = parsePennyOffers(offersPage(sections), false)!;
    const got = tileCategories(many.offers);
    expect(got.categories).toHaveLength(MAX_TILE_REQUESTS);
    expect(got.categories.slice(0, 3)).toEqual(["kat-17", "kat-18", "kat-19"]);
    expect(got.cut).toBe(false);
    expect(tileCategories(many.offers, 2)).toMatchObject({ categories: ["kat-17", "kat-18"], cut: true });
  });
});

describe("tiles", () => {
  const tiles = parseTiles(tilesJson(NORMAL_TILES["top-angebote"]), "top-angebote")!;

  it("reads price, app price, unit price and the struck-through earlier price, and skips teasers", () => {
    expect([...tiles.keys()]).toEqual(["top-angebote/fantasia-nuss-creme", "top-angebote/weihnachtsbaum"]);
    expect(tiles.get("top-angebote/fantasia-nuss-creme")).toEqual({
      price: 2.49,
      appPrice: 2.19,
      unit: "6,23 EUR/kg",
      earlier: 3.49,
    });
  });

  it("never takes a UVP, a list price or a cross-out price as the earlier price", () => {
    const t = parseTiles(tilesJson(NORMAL_TILES["obst-und-gemuese"]), "obst-und-gemuese")!;
    expect(t.get("obst-und-gemuese/beispiel-aepfel")!.earlier).toBeUndefined();
  });

  it("is null for an answer that is no list of tiles", () => {
    expect(parseTiles("<html>", "top-angebote")).toBeNull();
    expect(parseTiles("{}", "top-angebote")).toBeNull();
    expect(parseTiles('{"offerTiles":[]}', "../x")).toBeNull();
  });

  it("completes the offers: both prices, the unit of the price without the app, earlier", () => {
    const page = parsePennyOffers(offersPage(NORMAL), false)!;
    const all = new Map([...tiles, ...parseTiles(tilesJson(NORMAL_TILES["obst-und-gemuese"]), "obst-und-gemuese")!]);
    const rows = applyTiles(page.offers, all).map((o) => o.row);
    expect(rows.find((r) => r.id === "fantasia-nuss-creme")).toMatchObject({
      price: 2.49,
      appPrice: 2.19,
      unitPriceText: "6,23 EUR/kg",
      earlier: 3.49,
    });
    const apples = rows.find((r) => r.id === "beispiel-aepfel")!;
    expect(apples).toMatchObject({ appPrice: 1.49 });
    expect("price" in apples).toBe(false);
    expect(apples.earlier).toBeUndefined();
  });

  it("drops an earlier price that is not above the price", () => {
    const page = parsePennyOffers(offersPage(NORMAL), false)!;
    const tile = parseTiles(
      tilesJson([
        {
          slug: "beispiel-haferflocken",
          category: "top-angebote",
          price: "0.99",
          original: { price: "0.99", type: "striketrough" },
        },
      ]),
      "top-angebote",
    )!;
    expect(
      applyTiles(page.offers, tile).find((o) => o.row.id === "beispiel-haferflocken")!.row.earlier,
    ).toBeUndefined();
  });
});

describe("fetchPennyOffers", () => {
  it("reads the page, the tiles of the app categories and treats next week's 404 as not published", async () => {
    const fake = fakeGet(normalTable(), ORIGIN);
    const out = await fetchPennyOffers(MARKET, fake.get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.week).toEqual({ from: "2026-11-30", until: "2026-12-05" });
    expect(out.products.map((p) => p.id)).toEqual([
      "beispiel-haferflocken",
      "fantasia-nuss-creme",
      "orangen",
      "beispiel-aepfel",
      "fantasia-limo",
      "orangen-2026-12-03",
    ]);
    expect(out.products.find((p) => p.id === "fantasia-nuss-creme")).toMatchObject({
      price: 2.49,
      appPrice: 2.19,
      earlier: 3.49,
    });
    // a category without app offers: its tile still gives the earlier price
    expect(out.products.find((p) => p.id === "fantasia-limo")).toMatchObject({ price: 0.5, earlier: 0.79 });
    expect(out.products.every((p) => !p.preview)).toBe(true);
    expect(fake.calls.map((c) => c.url)).toEqual([
      `${ORIGIN}${PAGE_PATH}`,
      `${ORIGIN}${tilePath("top-angebote")}`,
      `${ORIGIN}${tilePath("obst-und-gemuese")}`,
      `${ORIGIN}${tilePath("getraenke")}`,
      `${ORIGIN}/angebote/2026-50/99Z-01-01`,
    ]);
    expect(out.urls).toEqual(fake.calls.map((c) => c.url));
  });

  it("asks the tiles of food categories without app offers too, for the earlier prices", async () => {
    const plain = NORMAL.map((s) => ({ ...s, offers: s.offers.map((o) => ({ ...o, app: false })) }));
    const fake = fakeGet(
      { [PAGE_PATH]: offersPage(plain), [tilePath("getraenke")]: tilesJson(NORMAL_TILES["getraenke"]) },
      ORIGIN,
    );
    const out = await fetchPennyOffers(MARKET, fake.get, TODAY);
    expect(fake.calls.map((c) => c.url).slice(1, 4)).toEqual(
      ["top-angebote", "obst-und-gemuese", "getraenke"].map((c) => `${ORIGIN}${tilePath(c)}`),
    );
    // two categories have no tiles in this table: skipped, the third is read
    expect(out.status).toBe("partial");
    expect(out.products.find((p) => p.id === "fantasia-limo")!.earlier).toBe(0.79);
  });

  it("makes at most the capped number of tile requests", async () => {
    const sections: FxSection[] = Array.from({ length: 25 }, (_, i) => ({
      name: `kat-${i}`,
      offers: [{ slug: `p${i}`, name: `P ${i}`, price: "1.00" }],
    }));
    const table: Record<string, string> = { [PAGE_PATH]: offersPage(sections) };
    for (let i = 0; i < 25; i++) table[tilePath(`kat-${i}`)] = tilesJson([]);
    const fake = fakeGet(table, ORIGIN);
    await fetchPennyOffers(MARKET, fake.get, TODAY);
    expect(fake.calls.filter((c) => c.url.includes("/.rest/offers/"))).toHaveLength(MAX_TILE_REQUESTS);
    expect(MAX_TILE_REQUESTS).toBe(15);
  });

  it("adds next week's page as preview rows that start after this week", async () => {
    const next = offersPage(
      [
        {
          name: "top-angebote",
          offers: [
            {
              slug: "beispiel-haferflocken",
              name: "KÖLLN Beispiel-Haferflocken",
              price: "0.89",
              from: "2026-12-07",
              until: "2026-12-12",
            },
            { slug: "beispiel-reis", name: "Beispiel Reis", price: "1.99", from: "2026-11-30", until: "2026-12-05" },
          ],
        },
      ],
      "2026-50",
    );
    const fake = fakeGet({ ...normalTable(), "/angebote/2026-50/99Z-01-01": next }, ORIGIN);
    const out = await fetchPennyOffers(MARKET, fake.get, TODAY);
    expect(out.status).toBe("ok");
    const previews = out.products.filter((p) => p.preview);
    expect(previews.map((p) => p.id)).toEqual(["beispiel-haferflocken-2026-12-07"]);
    expect(previews[0]).toMatchObject({ price: 0.89, from: "2026-12-07" });
    expect(out.week).toEqual({ from: "2026-11-30", until: "2026-12-05" });
    expect(new Set(out.products.map((p) => p.id)).size).toBe(out.products.length);
  });

  it("is partial with the app prices of the page when a category's tiles are not there", async () => {
    const table = normalTable();
    delete table[tilePath("obst-und-gemuese")];
    const out = await fetchPennyOffers(MARKET, fakeGet(table, ORIGIN).get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.note).toMatch(/some categories could not be read/);
    expect(out.products.find((p) => p.id === "fantasia-nuss-creme")).toMatchObject({ price: 2.49, appPrice: 2.19 });
  });

  it("goes on with the other categories when the first one is missing or unreadable", async () => {
    for (const bad of [undefined, "<html>nope</html>", '{"offerTiles":"x"}']) {
      const table: Record<string, string> = { ...normalTable(), ...(bad ? { [tilePath("top-angebote")]: bad } : {}) };
      if (!bad) delete table[tilePath("top-angebote")];
      const fake = fakeGet(table, ORIGIN);
      const out = await fetchPennyOffers(MARKET, fake.get, TODAY);
      expect(out.status).toBe("partial");
      expect(out.note).toMatch(/some categories could not be read/);
      // the later categories were still asked and applied; the app offer of the failed one has no price without the app, not 0
      expect(fake.calls.map((c) => c.url)).toContain(`${ORIGIN}${tilePath("getraenke")}`);
      expect(out.products.find((p) => p.id === "fantasia-limo")!.earlier).toBe(0.79);
      const nut = out.products.find((p) => p.id === "fantasia-nuss-creme")!;
      expect(nut.appPrice).toBe(2.19);
      expect("price" in nut).toBe(false);
      expect("unitPriceText" in nut).toBe(false);
      expect(out.products.some((p) => p.id === "fantasia-nuss-creme" && p.price === 0)).toBe(false);
    }
  });

  it("is partial with the limit's note and reads nothing more when the request limit ends the run", async () => {
    const table: Record<string, string | FetchFailure> = {
      ...normalTable(),
      [tilePath("obst-und-gemuese")]: new FetchFailure("limit", "x"),
    };
    const fake = fakeGet(table, ORIGIN);
    const out = await fetchPennyOffers(MARKET, fake.get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.note).toMatch(/limit of requests/);
    expect(out.products.length).toBeGreaterThan(0);
    expect(fake.calls.some((c) => c.url.includes("getraenke") || c.url.includes("2026-50"))).toBe(false);
  });

  it("ends the run with the rows read after a timeout or a cancel in the tiles, without next week's page", async () => {
    for (const kind of ["timeout", "offline", "cancelled"] as const) {
      const table: Record<string, string | FetchFailure> = {
        ...normalTable(),
        [tilePath("top-angebote")]: new FetchFailure(kind, "x"),
      };
      const fake = fakeGet(table, ORIGIN);
      const out = await fetchPennyOffers(MARKET, fake.get, TODAY);
      expect(out.status).toBe("partial");
      expect(out.products.length).toBeGreaterThan(0);
      expect(fake.calls).toHaveLength(2);
    }
  });

  it("is blocked when only next week's page is refused", async () => {
    const table: Record<string, string | FetchFailure> = {
      ...normalTable(),
      "/angebote/2026-50/99Z-01-01": new FetchFailure("blocked", "x"),
    };
    expect(await fetchPennyOffers(MARKET, fakeGet(table, ORIGIN).get, TODAY)).toMatchObject({
      status: "blocked",
      products: [],
    });
  });

  it("is changed when the page is for another region or week than asked for, never wrong prices", async () => {
    for (const html of [
      offersPage(NORMAL, "2026-49", "99Z-01-02"),
      offersPage(NORMAL, "2026-48", "99Z-01-01"),
      offersPage(NORMAL)
        .replace('data-current-week="2026-49"', 'data-current-week="2026-48"')
        .replace(/<link rel="canonical"[^>]*>/, ""),
    ]) {
      const out = await fetchPennyOffers(MARKET, fakeGet({ ...normalTable(), [PAGE_PATH]: html }, ORIGIN).get, TODAY);
      expect(out).toMatchObject({ status: "changed", products: [] });
      expect(out.note).toMatch(/the page is for/);
    }
  });

  it("notes a page that names neither its week nor its region, and reads it", async () => {
    const html = offersPage(NORMAL)
      .replace(/<link rel="canonical"[^>]*>/, "")
      .replace(/data-current-week="[^"]*"/, "");
    const out = await fetchPennyOffers(MARKET, fakeGet({ ...normalTable(), [PAGE_PATH]: html }, ORIGIN).get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.note).toMatch(/could not be checked/);
  });

  it("takes next week's page for another week or region as not published yet, without rows or note", async () => {
    for (const html of [offersPage(NORMAL, "2026-49", "99Z-01-01"), offersPage(NORMAL, "2026-50", "99Z-01-02")]) {
      const table = { ...normalTable(), "/angebote/2026-50/99Z-01-01": html };
      const out = await fetchPennyOffers(MARKET, fakeGet(table, ORIGIN).get, TODAY);
      expect(out.status).toBe("ok");
      expect(out.products.some((p) => p.preview)).toBe(false);
    }
  });

  it("limits the offer week to a week when one offer runs into the next", async () => {
    const long = NORMAL.map((s, i) => ({
      ...s,
      offers: s.offers.map((o, j) => (i === 0 && j === 0 ? { ...o, until: "2026-12-08" } : o)),
    }));
    const table = { ...normalTable(), [PAGE_PATH]: offersPage(long) };
    const out = await fetchPennyOffers(MARKET, fakeGet(table, ORIGIN).get, TODAY);
    expect(out.week).toEqual({ from: "2026-11-30", until: "2026-12-06" });
  });

  it("is blocked, without rows, when a tile request is refused", async () => {
    const table: Record<string, string | FetchFailure> = {
      ...normalTable(),
      [tilePath("top-angebote")]: new FetchFailure("blocked", "x"),
    };
    const out = await fetchPennyOffers(MARKET, fakeGet(table, ORIGIN).get, TODAY);
    expect(out).toMatchObject({ status: "blocked", products: [] });
  });

  it("is blocked or offline for a refusal or a timeout of the page", async () => {
    const blocked = await fetchPennyOffers(
      MARKET,
      fakeGet({ [PAGE_PATH]: new FetchFailure("blocked", "x") }, ORIGIN).get,
      TODAY,
    );
    expect(blocked.status).toBe("blocked");
    const slow = await fetchPennyOffers(
      MARKET,
      fakeGet({ [PAGE_PATH]: new FetchFailure("timeout", "x") }, ORIGIN).get,
      TODAY,
    );
    expect(slow.status).toBe("offline");
  });

  it("says the region is unknown for a 404 of this week's page, which is no structure change", async () => {
    const out = await fetchPennyOffers(MARKET, fakeGet({}, ORIGIN).get, TODAY);
    expect(out).toMatchObject({ status: "error", products: [] });
    expect(out.note).toMatch(/selling region.*search for the store again/);
  });

  it("is changed when no catalog has a described section", async () => {
    const html = offersPage(NORMAL).replace(/data-category-name=/g, "data-x=");
    const out = await fetchPennyOffers(MARKET, fakeGet({ [PAGE_PATH]: html }, ORIGIN).get, TODAY);
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(out.note).toMatch(/sections/);
  });

  it("is partial with a note when app offers have no category to ask the tiles for", async () => {
    const html = offersPage(NORMAL).replace(/data-category-name="top-angebote"/, 'data-category-name="Top Angebote"');
    const table = { ...normalTable(), [PAGE_PATH]: html };
    const out = await fetchPennyOffers(MARKET, fakeGet(table, ORIGIN).get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.note).toMatch(/without the app are missing/);
  });

  it("notes a big page on which no offer is marked as app-only", async () => {
    const many: FxSection[] = [
      {
        name: "top-angebote",
        offers: Array.from({ length: 31 }, (_, i) => ({ slug: `p${i}`, name: `Produkt ${i}`, price: "1.99" })),
      },
    ];
    const out = await fetchPennyOffers(MARKET, fakeGet({ [PAGE_PATH]: offersPage(many) }, ORIGIN).get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.note).toMatch(/no offer is marked as app-only/);
    const few = await fetchPennyOffers(
      MARKET,
      fakeGet({ [PAGE_PATH]: offersPage(NORMAL.slice(1, 2)) }, ORIGIN).get,
      TODAY,
    );
    expect(few.note ?? "").not.toMatch(/app-only/);
  });

  it("skips next week's page for a market that moves to another region", async () => {
    const fake = fakeGet(normalTable(), ORIGIN);
    const out = await fetchPennyOffers({ ...MARKET, nextRegion: "99Z-03-03" }, fake.get, TODAY);
    expect(out.status).toBe("ok");
    expect(fake.calls.some((c) => c.url.includes("2026-50"))).toBe(false);
  });

  it("is changed for a page that is not valid, has no catalogs or has no food", async () => {
    expect(
      (await fetchPennyOffers(MARKET, fakeGet({ [PAGE_PATH]: "<html>neu</html>" }, ORIGIN).get, TODAY)).status,
    ).toBe("changed");
    const nonfood = offersPage([{ ...NORMAL[3] }]);
    expect((await fetchPennyOffers(MARKET, fakeGet({ [PAGE_PATH]: nonfood }, ORIGIN).get, TODAY)).status).toBe(
      "changed",
    );
  });

  it("is changed when more than a tenth of the prices are not plausible", async () => {
    const bad = NORMAL.map((s) => ({
      ...s,
      offers: s.offers.map((o, i) => ({ ...o, price: i === 0 ? "9999" : o.price })),
    }));
    const out = await fetchPennyOffers(MARKET, fakeGet({ [PAGE_PATH]: offersPage(bad) }, ORIGIN).get, TODAY);
    expect(out).toMatchObject({ status: "changed", products: [] });
    expect(out.note).toMatch(/not plausible/);
  });

  it("refuses a market whose region could not be part of an address, without a request", async () => {
    const fake = fakeGet(normalTable(), ORIGIN);
    for (const region of ["../../admin", "a b", "", "99Z-01-01/../x", "99Z-01-01?x=1"]) {
      const out = await fetchPennyOffers({ ...MARKET, region }, fake.get, TODAY);
      expect(out).toMatchObject({ status: "error", products: [] });
    }
    expect((await fetchPennyOffers(null, fake.get, TODAY)).status).toBe("error");
    expect(fake.calls).toHaveLength(0);
  });

  it("is a ChainSource of one host that needs a market", () => {
    expect(penny).toMatchObject({ id: "penny", hosts: ["www.penny.de"], needsMarket: true, parser: "penny@1" });
    expect("fetchRegular" in penny).toBe(false);
  });
});
