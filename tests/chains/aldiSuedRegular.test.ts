import { describe, expect, it } from "vitest";
import { forgetSitemaps } from "../../src/chains/aldiRegularRun";
import {
  fetchAldiSuedRegular,
  parseProductPage,
  parseSitemap,
  productPath,
  SITEMAP_PATH,
} from "../../src/chains/aldiSuedRegular";
import { FetchFailure, type WantedItem } from "../../src/chains/types";
import { ORIGIN, pathOf, productPage, sitemap, type PageSpec } from "./aldiSuedRegularFixtures";
import { fakeGet } from "./fakeGet";

const TODAY = "2026-12-03";
const item = (name: string, extra: Partial<WantedItem> = {}): WantedItem => ({
  key: name.toLowerCase(),
  name,
  ...extra,
});
const get = (table: Record<string, string | FetchFailure>) => fakeGet(table, ORIGIN);

const MILK: PageSpec = { slug: "probe-milch-1-l", id: "000000000000100001", name: "Probe-Milch 1 l", brand: "MARKE" };
const BUTTER: PageSpec = {
  slug: "probe-butter-250-g",
  id: "000000000000100002",
  name: "Probe-Butter 250 g",
  ld: "2.19",
  shown: "2,19 €",
  size: "250 g",
  per: "(8,76 €/1 kg)",
};

describe("parseSitemap and productPath", () => {
  it("lists the product pages of the host and titles them by their slug without the article number", () => {
    const list = parseSitemap(sitemap([pathOf(MILK), pathOf(BUTTER), pathOf(MILK)]));
    expect(list).toEqual([
      { title: "probe milch 1 l", page: pathOf(MILK) },
      { title: "probe butter 250 g", page: pathOf(BUTTER) },
    ]);
  });

  it("ignores other hosts, other paths and addresses of the wrong shape", () => {
    const xml = [
      sitemap([pathOf(MILK)]),
      sitemap([pathOf(BUTTER)], "https://evil.example"),
      sitemap([
        "/produkt/x-3?a=b",
        "/produkte/x",
        "/produkt/../etc-000000000000100003",
        "/produkt/UP-000000000000100004",
      ]),
      sitemap(["/produkt/no-id", "/produkt/short-123"]),
      `<loc>http://www.aldi-sued.de${pathOf(BUTTER)}</loc>`,
      `<loc>https://www.aldi-sued.de.evil.example${pathOf(BUTTER)}</loc>`,
    ].join("");
    expect(parseSitemap(xml).map((p) => p.page)).toEqual([pathOf(MILK)]);
  });

  it("caps the number of entries", () => {
    const paths = Array.from({ length: 13000 }, (_, i) => `/produkt/p-${String(i).padStart(12, "0")}`);
    expect(parseSitemap(sitemap(paths))).toHaveLength(12000);
  });

  it("accepts only product paths as stored pages", () => {
    expect(productPath(pathOf(MILK))).toBe(pathOf(MILK));
    for (const bad of [
      undefined,
      "",
      `${ORIGIN}${pathOf(MILK)}`,
      `${pathOf(MILK)}?x=1`,
      "//evil.example/produkt/a-000000000000100001",
      "/x/a-000000000000100001",
    ])
      expect(productPath(bad)).toBeUndefined();
  });
});

describe("parseProductPage", () => {
  it("reads name, brand, price, pack, unit price and deposit", () => {
    const r = parseProductPage(productPage({ ...MILK, deposit: "0,25 €" }));
    expect(r).toEqual({
      onOffer: false,
      product: {
        id: "000000000000100001",
        title: "Probe-Milch 1 l",
        brand: "MARKE",
        price: 1.15,
        sizeText: "1 l",
        unitPriceText: "1,15 EUR/l",
        deposit: 0.25,
      },
    });
  });

  it("reads a no-break space in the price and an amount per kilo", () => {
    const r = parseProductPage(productPage({ ...BUTTER, shown: "2,19 €", per: "(8,76 €/1 kg)" }));
    expect(r).toMatchObject({ product: { price: 2.19, unitPriceText: "8,76 EUR/kg" } });
  });

  it("gives no regular price for a page that shows a reduction", () => {
    expect(parseProductPage(productPage({ ...BUTTER, ld: "1.99", shown: "1,99 €", was: "2,19 €" }))).toEqual({
      onOffer: true,
      title: "Probe-Butter 250 g",
    });
  });

  it("is not misled by another product on offer that the page lists, and cannot read a page without its own price block", () => {
    expect(parseProductPage(productPage(BUTTER))).toMatchObject({ onOffer: false, product: { price: 2.19 } });
    expect(parseProductPage(productPage({ ...BUTTER, noBlock: true }))).toBeNull();
  });

  it("gives no regular price for a product in an offer category, also without a struck-through price", () => {
    for (const categories of [["Wochenangebote"], ["Probe-Lebensmittel", "Aktionsartikel"], ["Angebote der Woche"]])
      expect(parseProductPage(productPage({ ...BUTTER, categories }))).toMatchObject({ onOffer: true });
  });

  it("is null when the price the page states and the price it shows differ, or one is missing", () => {
    expect(parseProductPage(productPage({ ...BUTTER, ld: "2.19", shown: "1,99 €" }))).toBeNull();
    expect(parseProductPage(productPage({ ...BUTTER, shown: "ab 2,19 €" }))).toBeNull();
    expect(parseProductPage(productPage({ ...BUTTER, noLd: true }))).toBeNull();
    expect(parseProductPage(productPage({ ...BUTTER, currency: "USD" }))).toBeNull();
  });

  it("is null for prices that are not plausible and for an address that is not the product's own", () => {
    for (const ld of ["0", "-1", "0.00", "99999", "1,50", "abc", ""])
      expect(parseProductPage(productPage({ ...BUTTER, ld }))).toBeNull();
    expect(parseProductPage(productPage({ ...BUTTER, id: "12" }))).toBeNull();
    expect(parseProductPage("<html></html>")).toBeNull();
  });

  it("returns plain text of limited length for hostile names", () => {
    const r = parseProductPage(
      productPage({
        ...BUTTER,
        name: "Hack\n# Titel <b>fett</b> |x| [[l]] " + "y".repeat(300),
        brand: "<i>B</i>\n- [ ]",
      }),
    );
    if (!r || r.onOffer) throw new Error("expected a product");
    expect(r.product.title.length).toBeLessThanOrEqual(120);
    for (const text of [r.product.title, r.product.brand ?? ""]) expect(text).not.toMatch(/[\n<>]/);
  });
});

const SITE = sitemap([
  "/produkt/probe-milch-1-l-000000000000100001",
  "/produkt/probe-bio-milch-1-l-000000000000100005",
  "/produkt/probe-butter-250-g-000000000000100002",
  "/produkt/probe-buttergebaeck-300-g-000000000000100006",
]);
const page = (spec: PageSpec, extra: Partial<PageSpec> = {}) => productPage({ ...spec, ...extra });
const BIO: PageSpec = {
  slug: "probe-bio-milch-1-l",
  id: "000000000000100005",
  name: "Probe Bio-Milch 1 l",
  brand: "MARKE",
};

describe("fetchAldiSuedRegular", () => {
  it("matches the items against the sitemap slugs and reads the pages of the candidates", async () => {
    const { get: g, calls } = get({
      [SITEMAP_PATH]: SITE,
      [pathOf(MILK)]: page(MILK),
      [pathOf(BUTTER)]: page(BUTTER),
      [pathOf(BIO)]: page(BIO),
    });
    const out = await fetchAldiSuedRegular([item("Butter"), item("Milch")], g, TODAY);
    expect(out.status).toBe("ok");
    expect(out.products.map((p) => [p.id, p.page, p.kind])).toContainEqual([
      "000000000000100002",
      pathOf(BUTTER),
      "regular",
    ]);
    expect(calls[0].url).toBe(`${ORIGIN}${SITEMAP_PATH}`);
    expect(calls[0].options?.product).toBeUndefined();
    expect(calls.slice(1).every((c) => c.options?.product === true)).toBe(true);
    expect(calls.every((c) => c.url.startsWith(`${ORIGIN}/`))).toBe(true);
    expect(out.urls).toEqual(calls.map((c) => c.url));
  });

  it("does not take a Buttergebäck for Butter and says which items found nothing", async () => {
    const { get: g, calls } = get({ [SITEMAP_PATH]: SITE, [pathOf(BUTTER)]: page(BUTTER) });
    const out = await fetchAldiSuedRegular([item("Butter"), item("Drachenfrucht")], g, TODAY);
    expect(calls.some((c) => c.url.includes("buttergebaeck"))).toBe(false);
    expect(out.misses).toEqual(["drachenfrucht"]);
    expect(out.products.map((p) => p.id)).toEqual(["000000000000100002"]);
  });

  it("reads a stored page directly and does not read the sitemap", async () => {
    const { get: g, calls } = get({ [pathOf(BUTTER)]: page(BUTTER, { ld: "2.29", shown: "2,29 €" }) });
    const out = await fetchAldiSuedRegular([item("Butter", { pages: [pathOf(BUTTER)] })], g, TODAY);
    expect(calls.map((c) => c.url)).toEqual([`${ORIGIN}${pathOf(BUTTER)}`]);
    expect(out.products).toMatchObject([{ price: 2.29 }]);
  });

  describe("a light line (issue #363)", () => {
    const FETA: PageSpec = {
      slug: "probe-feta-200-g",
      id: "000000000000100031",
      name: "Probe-Feta 200 g",
      ld: "1.99",
      shown: "1,99 €",
    };
    const LIGHT: PageSpec = {
      slug: "probe-feta-light-200-g",
      id: "000000000000100032",
      name: "Probe-Feta light 200 g",
      ld: "2.39",
      shown: "2,39 €",
    };

    it("a stored full-fat page does not end the item: the search finds the light product", async () => {
      const { get: g } = get({
        [SITEMAP_PATH]: sitemap([pathOf(FETA), pathOf(LIGHT)]),
        [pathOf(FETA)]: page(FETA),
        [pathOf(LIGHT)]: page(LIGHT),
      });
      const out = await fetchAldiSuedRegular([item("Light Feta", { pages: [pathOf(FETA)] })], g, TODAY);
      expect(out.products.map((p) => p.title)).toEqual(["Probe-Feta light 200 g"]);
      expect(out.misses).toEqual([]);
      expect(out.gone).toBeUndefined();
    });

    it("without a light product the stored full-fat page prices the line, read once", async () => {
      const { get: g, calls } = get({ [SITEMAP_PATH]: sitemap([pathOf(FETA)]), [pathOf(FETA)]: page(FETA) });
      const out = await fetchAldiSuedRegular([item("Light Feta", { pages: [pathOf(FETA)] })], g, TODAY);
      expect(out.products.map((p) => p.title)).toEqual(["Probe-Feta 200 g"]);
      expect(calls.filter((c) => c.url.endsWith(pathOf(FETA)))).toHaveLength(1);
      expect(out.gone).toBeUndefined();
    });
  });

  it("falls back to the search when a stored page is gone, and names it in `gone`", async () => {
    const old = "/produkt/probe-butter-alt-000000000000099999";
    const { get: g, calls } = get({ [SITEMAP_PATH]: SITE, [pathOf(BUTTER)]: page(BUTTER) });
    const out = await fetchAldiSuedRegular(
      [item("Butter", { pages: [old, "https://evil.example/produkt/x-000000000000100009"] })],
      g,
      TODAY,
    );
    expect(calls.every((c) => c.url.startsWith(`${ORIGIN}/`))).toBe(true);
    expect(out.gone).toEqual([old]);
    expect(out.products).toHaveLength(1);
  });

  it("takes no price of a product that shows a reduction, and says so without calling it a miss", async () => {
    const { get: g } = get({
      [SITEMAP_PATH]: SITE,
      [pathOf(BUTTER)]: page(BUTTER, { ld: "1.99", shown: "1,99 €", was: "2,19 €" }),
    });
    const out = await fetchAldiSuedRegular([item("Butter")], g, TODAY);
    expect(out.products).toEqual([]);
    expect(out.misses).toEqual([]);
    expect(out.note).toMatch(/Aldi Süd: 1 product page\(s\) show an offer price/);
  });

  it("is `changed` when the pages carry no product data, and `blocked` after a refusal", async () => {
    const bare = "<html><body>no data</body></html>";
    const two = sitemap([pathOf(BUTTER), "/produkt/zwiebeln-rot-1-kg-000000000000100007"]);
    const lost = await fetchAldiSuedRegular(
      [item("Butter"), item("Zwiebeln")],
      get({ [SITEMAP_PATH]: two, [pathOf(BUTTER)]: bare, "/produkt/zwiebeln-rot-1-kg-000000000000100007": bare }).get,
      TODAY,
    );
    expect(lost.status).toBe("changed");
    expect(lost.note).toMatch(/Aldi Süd: .*schema\.org Offer/);
    forgetSitemaps();
    const refused = await fetchAldiSuedRegular(
      [item("Butter")],
      get({ [SITEMAP_PATH]: new FetchFailure("blocked", "403") }).get,
      TODAY,
    );
    expect(refused).toMatchObject({ status: "blocked", products: [] });
    expect((await fetchAldiSuedRegular([item("Butter")], get({}).get, TODAY)).status).toBe("changed");
  });
});

describe("the chain", () => {
  it("reads regular prices", async () => {
    const { aldiSued } = await import("../../src/chains/aldiSued");
    expect(typeof aldiSued.fetchRegular).toBe("function");
  });
});
