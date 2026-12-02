import { describe, expect, it } from "vitest";
import { applyTiles, MAX_TILE_REQUESTS, parseTiles, tileCategories } from "../../src/chains/pennyRest";
import { parsePennyOffers } from "../../src/chains/pennyOffers";
import { NORMAL, NORMAL_EXTRA, type FxSection, NORMAL_TILES, offersPage, tilesJson } from "./pennyFixtures";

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
