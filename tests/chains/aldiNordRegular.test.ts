import { describe, expect, it } from "vitest";
import {
  fetchAldiRegular,
  PAGES_PER_ITEM,
  parseProductPage,
  parseSitemap,
  productPath,
  SITEMAP_PATH,
} from "../../src/chains/aldiNordRegular";
import { FetchFailure, type WantedItem } from "../../src/chains/types";
import { productPage, sitemap } from "./aldiNordFixtures";
import { fakeGet } from "./fakeGet";

const TODAY = "2026-12-02";
const item = (name: string, extra: Partial<WantedItem> = {}): WantedItem => ({
  key: name.toLowerCase(),
  name,
  ...extra,
});

describe("parseSitemap", () => {
  it("lists the product pages of the host and titles them by their slug", () => {
    const list = parseSitemap(
      sitemap(["/produkt/zwiebeln-rot-123.html", "/produkt/bio-butter-45.html", "/produkt/zwiebeln-rot-123.html"]),
    );
    expect(list).toEqual([
      { title: "zwiebeln rot", page: "/produkt/zwiebeln-rot-123.html" },
      { title: "bio butter", page: "/produkt/bio-butter-45.html" },
    ]);
  });

  it("ignores other hosts, other paths and addresses of the wrong shape", () => {
    const xml = [
      sitemap(["/produkt/ok-1.html"]),
      sitemap(["/produkt/evil-2.html"], "https://evil.example"),
      sitemap([
        "/produkt/x-3.html?a=b",
        "/sortiment/x.html",
        "/produkt/../../etc-4.html",
        "/produkt/UPPER-5.html",
        "/produkt/no-id.html",
      ]),
      "<loc>javascript:alert(1)</loc>",
      "<loc>https://www.aldi-nord.de.evil.example/produkt/x-6.html</loc>",
      "<loc>http://www.aldi-nord.de/produkt/x-7.html</loc>",
    ].join("\n");
    expect(parseSitemap(xml).map((p) => p.page)).toEqual(["/produkt/ok-1.html"]);
  });

  it("caps the number of entries", () => {
    const paths = Array.from({ length: 7000 }, (_, i) => `/produkt/p-${i}.html`);
    expect(parseSitemap(sitemap(paths))).toHaveLength(6000);
  });

  it("accepts only product paths as stored pages", () => {
    expect(productPath("/produkt/a-b-12.html")).toBe("/produkt/a-b-12.html");
    for (const bad of [
      undefined,
      "",
      "https://evil.example/produkt/a-1.html",
      "/produkt/a-1.html?x=1",
      "//evil.example/produkt/a-1.html",
      "/x/a-1.html",
    ])
      expect(productPath(bad)).toBeUndefined();
  });
});

describe("parseProductPage", () => {
  it("reads name, brand, price, pack, unit price and deposit", () => {
    const r = parseProductPage(
      productPage({
        id: "9",
        name: "Probe-Milch",
        brand: "MARKE",
        price: 1.15,
        unit: "1-L-Packung",
        base: { value: 1.15, scale: "Liter" },
        deposit: 0.25,
      }),
      TODAY,
    );
    expect(r).toEqual({
      onOffer: false,
      product: {
        id: "9",
        title: "Probe-Milch",
        brand: "MARKE",
        price: 1.15,
        sizeText: "1-L-Packung",
        unitPriceText: "1,15 EUR/l",
        deposit: 0.25,
      },
    });
  });

  it("gives no regular price for a product that is on offer today, but one that ran or will run is regular", () => {
    expect(
      parseProductPage(
        productPage({
          id: "9",
          name: "Probe",
          price: 0.99,
          promo: { from: "2026-11-30", until: "2026-12-05", strike: 1.29 },
        }),
        TODAY,
      ),
    ).toMatchObject({ onOffer: true, title: "Probe" });
    const later = parseProductPage(
      productPage({ id: "9", name: "Probe", price: 1.29, promo: { from: "2026-12-07", until: "2026-12-12" } }),
      TODAY,
    );
    expect(later).toMatchObject({ onOffer: false, product: { price: 1.29 } });
  });

  it("reads the page data without JSON-LD, but takes no price from JSON-LD alone (it may be an offer price)", () => {
    expect(parseProductPage(productPage({ id: "9", name: "Probe", price: 2.5, noLd: true }), TODAY)).toMatchObject({
      product: { id: "9", price: 2.5 },
    });
    expect(parseProductPage(productPage({ id: "9", name: "Probe", price: 2.5, noApi: true }), TODAY)).toBeNull();
  });

  it("returns null when nothing usable is there", () => {
    expect(parseProductPage("<html></html>", TODAY)).toBeNull();
    expect(parseProductPage(productPage({ id: "9", name: "Probe", price: "2,50", noApi: true }), TODAY)).toBeNull();
    expect(parseProductPage(productPage({ id: "9", name: "Probe", price: -1 }), TODAY)).toBeNull();
    expect(parseProductPage(productPage({ id: "9", name: "", price: 1 }), TODAY)).toBeNull();
  });

  it("returns plain text of limited length for hostile names", () => {
    const r = parseProductPage(
      productPage({
        id: "9",
        name: "Hack\n# Titel <b>fett</b> |x| [[l]] " + "y".repeat(300),
        brand: "<i>B</i>\n- [ ]",
        price: 1,
      }),
      TODAY,
    );
    if (!r || r.onOffer) throw new Error("expected a product");
    expect(r.product.title.length).toBeLessThanOrEqual(120);
    expect(r.product.title).not.toMatch(/[\n<>]/);
    expect(r.product.brand).toBe("B - [ ]");
  });
});

const SITE = sitemap([
  "/produkt/zwiebeln-rot-11.html",
  "/produkt/gemuesezwiebeln-12.html",
  "/produkt/roestzwiebeln-13.html",
  "/produkt/zwiebelbrot-14.html",
  "/produkt/butter-21.html",
  "/produkt/bio-butter-22.html",
  "/produkt/irische-butter-23.html",
  "/produkt/kraeuterbutter-24.html",
  "/produkt/mehl-31.html",
]);
const page = (id: string, name: string, price: number, extra = {}) =>
  productPage({ id, name, price, unit: "1-kg-Netz", ...extra });

describe("fetchAldiRegular", () => {
  it("matches the items against the sitemap slugs and reads the pages of the candidates", async () => {
    const { get, calls } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/zwiebeln-rot-11.html": page("11", "Zwiebeln rot", 1.19),
      "/produkt/gemuesezwiebeln-12.html": page("12", "Gemüsezwiebeln", 1.49),
      "/produkt/butter-21.html": page("21", "Butter", 2.19, { unit: "250-g-Packung" }),
    });
    const out = await fetchAldiRegular([item("Gemüsezwiebeln"), item("Butter")], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.products.map((p) => [p.id, p.page, p.kind])).toEqual([
      ["12", "/produkt/gemuesezwiebeln-12.html", "regular"],
      ["21", "/produkt/butter-21.html", "regular"],
    ]);
    expect(out.items).toEqual({ gemüsezwiebeln: ["12"], butter: ["21"] });
    expect(calls[0].url).toBe(`https://www.aldi-nord.de${SITEMAP_PATH}`);
    expect(calls[0].options?.product).toBeUndefined();
    expect(calls.slice(1).every((c) => c.options?.product === true)).toBe(true);
    expect(out.urls).toEqual(calls.map((c) => c.url));
  });

  it("does not take Röstzwiebeln or Zwiebelbrot for Zwiebeln, and says which items found nothing", async () => {
    const { get, calls } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/zwiebeln-rot-11.html": page("11", "Zwiebeln rot", 1.19),
      "/produkt/roestzwiebeln-13.html": page("13", "Röstzwiebeln", 1.29),
      "/produkt/zwiebelbrot-14.html": page("14", "Zwiebelbrot", 1.99),
    });
    const out = await fetchAldiRegular([item("Zwiebeln"), item("Drachenfrucht")], get, TODAY);
    const urls = calls.map((c) => c.url);
    expect(urls.some((u) => u.includes("roestzwiebeln") || u.includes("zwiebelbrot"))).toBe(false);
    expect(out.misses).toEqual(["drachenfrucht"]);
    expect(out.products.map((p) => p.id)).toEqual(["11"]);
  });

  it("reads at most three product pages per item", async () => {
    const table: Record<string, string> = { [SITEMAP_PATH]: SITE };
    for (const [id, slug] of [
      ["21", "butter"],
      ["22", "bio-butter"],
      ["23", "irische-butter"],
      ["24", "kraeuterbutter"],
    ])
      table[`/produkt/${slug}-${id}.html`] = page(id, slug, 2);
    const { get, calls } = fakeGet(table);
    await fetchAldiRegular([item("Butter")], get, TODAY);
    expect(calls.filter((c) => c.options?.product).length).toBeLessThanOrEqual(PAGES_PER_ITEM);
  });

  it("reads a stored page directly and does not read the sitemap", async () => {
    const { get, calls } = fakeGet({
      "/produkt/butter-21.html": page("21", "Butter", 2.29, { unit: "250-g-Packung" }),
    });
    const out = await fetchAldiRegular([item("Butter", { page: "/produkt/butter-21.html" })], get, TODAY);
    expect(calls.map((c) => c.url)).toEqual(["https://www.aldi-nord.de/produkt/butter-21.html"]);
    expect(out.products).toMatchObject([{ id: "21", price: 2.29 }]);
    expect(out.items).toEqual({ butter: ["21"] });
  });

  it("falls back to the search when a stored page is gone, and ignores a stored page that is not a product path", async () => {
    const { get, calls } = fakeGet({ [SITEMAP_PATH]: SITE, "/produkt/butter-21.html": page("21", "Butter", 2.19) });
    const out = await fetchAldiRegular(
      [
        item("Butter", { page: "/produkt/old-99.html" }),
        item("Butter", { key: "b2", page: "https://evil.example/produkt/x-1.html" }),
      ],
      get,
      TODAY,
    );
    expect(calls.every((c) => c.url.startsWith("https://www.aldi-nord.de/"))).toBe(true);
    expect(calls.filter((c) => c.url.endsWith(SITEMAP_PATH))).toHaveLength(1);
    expect(out.products.map((p) => p.id)).toEqual(["21"]);
    expect(out.items).toEqual({ butter: ["21"], b2: ["21"] });
  });

  it("does not take a page whose product no longer fits the item (slug and page differ)", async () => {
    const { get } = fakeGet({ [SITEMAP_PATH]: SITE, "/produkt/butter-21.html": page("21", "Paprika rot", 3.33) });
    const out = await fetchAldiRegular([item("Butter")], get, TODAY);
    expect(out.products).toEqual([]);
    expect(out.misses).toEqual(["butter"]);
  });

  it("takes no price of a product that is on offer today, and says so without calling it a miss", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": page("21", "Butter", 0.99, {
        promo: { from: "2026-11-30", until: "2026-12-05", strike: 2.19 },
      }),
    });
    const out = await fetchAldiRegular([item("Butter")], get, TODAY);
    expect(out.products).toEqual([]);
    expect(out.misses).toEqual([]);
    expect(out.pages).toEqual({ butter: "/produkt/butter-21.html" });
    expect(out.note).toMatch(/offer price/);
  });

  it("uses a page once for two items", async () => {
    const { get, calls } = fakeGet({ [SITEMAP_PATH]: SITE, "/produkt/butter-21.html": page("21", "Butter", 2.19) });
    const out = await fetchAldiRegular([item("Butter"), item("Butter", { key: "butter2" })], get, TODAY);
    expect(calls.filter((c) => c.url.endsWith("/produkt/butter-21.html"))).toHaveLength(1);
    const ids = out.products.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(out.items).toEqual({ butter: ["21"], butter2: ["21"] });
  });

  it("stops with what it has when the limit is reached", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": page("21", "Butter", 2.19),
      "/produkt/zwiebeln-rot-11.html": new FetchFailure("limit", "byte budget spent"),
    });
    const out = await fetchAldiRegular([item("Butter"), item("Zwiebeln"), item("Mehl")], get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.products.map((p) => p.id)).toEqual(["21"]);
    expect(out.misses).toEqual([]);
  });

  it("maps a refusal and a changed sitemap", async () => {
    expect(
      (
        await fetchAldiRegular(
          [item("Butter")],
          fakeGet({ [SITEMAP_PATH]: new FetchFailure("blocked", "403") }).get,
          TODAY,
        )
      ).status,
    ).toBe("blocked");
    expect(
      (await fetchAldiRegular([item("Butter")], fakeGet({ [SITEMAP_PATH]: "<html>moved</html>" }).get, TODAY)).status,
    ).toBe("changed");
    expect((await fetchAldiRegular([item("Butter")], fakeGet({}).get, TODAY)).status).toBe("changed");
    const big = await fetchAldiRegular(
      [item("Butter")],
      fakeGet({ [SITEMAP_PATH]: new FetchFailure("tooLarge", "big") }).get,
      TODAY,
    );
    expect(big.status).toBe("changed");
    expect(big.note).toMatch(/sitemap/);
  });

  it("returns no rows for a refusal, even when some were read before (one rule: rows only for ok and partial)", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": page("21", "Butter", 2.19),
      "/produkt/zwiebeln-rot-11.html": new FetchFailure("blocked", "403"),
    });
    const out = await fetchAldiRegular([item("Butter"), item("Zwiebeln")], get, TODAY);
    expect(out.status).toBe("blocked");
    expect(out.products).toEqual([]);
    expect(out.misses).toBeUndefined();
  });

  it("asks nothing when nothing is wanted", async () => {
    const { get, calls } = fakeGet({});
    expect((await fetchAldiRegular([], get, TODAY)).status).toBe("ok");
    expect(calls).toEqual([]);
  });
});
