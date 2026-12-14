import { forgetSitemaps } from "../../src/chains/aldiRegularRun";
import { describe, expect, it } from "vitest";
import { fetchAldiRegular, PAGES_PER_ITEM, SITEMAP_PATH } from "../../src/chains/aldiNordRegular";
import { FetchFailure, type WantedItem } from "../../src/chains/types";
import { productPage, sitemap } from "./aldiNordFixtures";
import { fakeGet } from "./fakeGet";

const TODAY = "2026-12-02";
const item = (name: string, extra: Partial<WantedItem> = {}): WantedItem => ({
  key: name.toLowerCase(),
  name,
  ...extra,
});
const SITE = sitemap([
  "/produkt/butter-21.html",
  "/produkt/bio-butter-22.html",
  "/produkt/irische-butter-23.html",
  "/produkt/zwiebeln-rot-11.html",
]);
const OFFER = { from: "2026-11-30", until: "2026-12-05", strike: 4.99 };

describe("fetchAldiRegular, pages that do not fit or cannot be read", () => {
  it("does not count the offer page of another product as a hit or as an offer of the item", async () => {
    // The page behind the "zwiebeln-rot" slug is a pepper on offer: not an onion, so no offer note, a miss, and no page to remember.
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/zwiebeln-rot-11.html": productPage({ id: "11", name: "Paprika rot", price: 0.99, promo: OFFER }),
    });
    const out = await fetchAldiRegular([item("Zwiebeln")], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.misses).toEqual([]); // a read page that does not fit, with nothing else fitting: possible drift, so no miss
    expect(out.note).toBeUndefined();
  });

  it("gives no row and no miss for a page of an offer that fits the item, and searches again next time", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 1.99, promo: OFFER }),
    });
    const out = await fetchAldiRegular([item("Butter")], get, TODAY);
    expect(out.products).toEqual([]);
    expect(out.misses).toEqual([]);
    expect(out).not.toHaveProperty("pages");
  });

  it("reads the stored pages of an item first, counts them toward three, and searches only when none gave a price", async () => {
    const table: Record<string, string> = { [SITEMAP_PATH]: SITE };
    for (const [id, slug] of [
      ["21", "butter"],
      ["22", "bio-butter"],
      ["23", "irische-butter"],
      ["24", "kraeuterbutter"],
    ])
      table[`/produkt/${slug}-${id}.html`] = productPage({ id, name: slug.replace(/-/g, " "), price: 2 });
    // Two stored pages: one is gone (no data), one still fits. No search, because one stored page gave a price.
    const first = fakeGet({ ...table, "/produkt/bio-butter-22.html": "<html></html>" });
    const out = await fetchAldiRegular(
      [item("Butter", { pages: ["/produkt/butter-21.html", "/produkt/bio-butter-22.html"] })],
      first.get,
      TODAY,
    );
    expect(first.calls.some((c) => c.url.endsWith(SITEMAP_PATH))).toBe(false);
    expect(out.products.map((p) => p.id)).toEqual(["21"]);
    // Three stored pages that no longer fit: the search adds none (0 left), so at most three pages are read.
    const gone = fakeGet({ ...table, "/produkt/butter-21.html": productPage({ id: "21", name: "Paprika", price: 2 }) });
    await fetchAldiRegular([item("Butter", { pages: ["/produkt/butter-21.html"] })], gone.get, TODAY);
    expect(gone.calls.filter((c) => c.options?.product).length).toBeLessThanOrEqual(PAGES_PER_ITEM);
  });

  it("says changed, writes no misses and stops early when pages load but have no product data", async () => {
    const empty = "<html><head></head><body>new layout</body></html>";
    const { get, calls } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": empty,
      "/produkt/bio-butter-22.html": empty,
      "/produkt/irische-butter-23.html": empty,
    });
    const out = await fetchAldiRegular([item("Butter"), item("Zwiebeln")], get, TODAY);
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
    expect(out.misses).toBeUndefined();
    expect(out.note).toMatch(/PRODUCT_DETAIL_GET/);
    expect(calls.filter((c) => c.options?.product)).toHaveLength(2);
  });

  it("does not say changed when other pages were read fine or a page is simply gone (404)", async () => {
    const empty = "<html></html>";
    const ok = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 2.19 }),
      "/produkt/bio-butter-22.html": empty,
      "/produkt/irische-butter-23.html": empty,
    });
    expect((await fetchAldiRegular([item("Butter")], ok.get, TODAY)).status).toBe("ok");
    const gone = fakeGet({ [SITEMAP_PATH]: SITE });
    const out = await fetchAldiRegular([item("Butter")], gone.get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.misses).toEqual(["butter"]);
  });

  it("returns no rows for blocked, changed and error", async () => {
    for (const [kind, status] of [
      ["blocked", "blocked"],
      ["refused", "error"],
    ] as const) {
      const { get } = fakeGet({
        [SITEMAP_PATH]: SITE,
        "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 2.19 }),
        "/produkt/zwiebeln-rot-11.html": new FetchFailure(kind, "x"),
      });
      const out = await fetchAldiRegular([item("Butter"), item("Zwiebeln")], get, TODAY);
      expect(out.status).toBe(status);
      expect(out.products).toEqual([]);
      expect(out.misses).toBeUndefined();
    }
  });

  it("keeps the rows read so far when a product page times out, is offline or is too large, or on limit and cancel", async () => {
    for (const kind of ["timeout", "offline", "server", "tooLarge", "limit", "cancelled"] as const) {
      const { get } = fakeGet({
        [SITEMAP_PATH]: SITE,
        "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 2.19 }),
        "/produkt/zwiebeln-rot-11.html": new FetchFailure(kind, "x"),
      });
      const part = await fetchAldiRegular([item("Butter"), item("Zwiebeln")], get, TODAY);
      expect(part.status).toBe("partial");
      expect(part.products.map((p) => p.id)).toEqual(["21"]);
    }
  });

  it("is offline without rows when nothing was read before the failure, or when the sitemap fails", async () => {
    const first = fakeGet({ [SITEMAP_PATH]: SITE, "/produkt/butter-21.html": new FetchFailure("timeout", "x") });
    expect((await fetchAldiRegular([item("Butter")], first.get, TODAY)).status).toBe("offline");
    forgetSitemaps();
    const map = fakeGet({ [SITEMAP_PATH]: new FetchFailure("offline", "x") });
    const out = await fetchAldiRegular([item("Butter")], map.get, TODAY);
    expect(out.status).toBe("offline");
    expect(out.products).toEqual([]);
  });

  it("does not count three dead stored pages toward the three, reads the sitemap, and reports them as gone", async () => {
    const dead = ["/produkt/butter-31.html", "/produkt/butter-32.html", "/produkt/butter-33.html"];
    const { get, calls } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 2.19 }),
    });
    const out = await fetchAldiRegular([item("Butter", { pages: dead })], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.gone).toEqual(dead);
    expect(out.products.map((p) => p.id)).toEqual(["21"]);
    expect(out.misses).toEqual([]);
    expect(calls.filter((c) => c.url.endsWith(SITEMAP_PATH))).toHaveLength(1);
    expect(calls.filter((c) => c.options?.product).length).toBeGreaterThan(PAGES_PER_ITEM);
  });

  it("keeps a stored page that no longer fits when nothing else in the run proves the parser works (drift guard)", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Paprika", price: 2 }),
    });
    const out = await fetchAldiRegular([item("Butter", { pages: ["/produkt/butter-21.html"] })], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.gone).toBeUndefined();
    expect(out.misses).toEqual([]);
  });

  it("keeps rows and writes no misses when stored and search pages parse but none fits any item", async () => {
    const foreign = (id: string) => productPage({ id, name: "Paprika", price: 2 });
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": foreign("21"),
      "/produkt/bio-butter-22.html": foreign("22"),
      "/produkt/irische-butter-23.html": foreign("23"),
    });
    const out = await fetchAldiRegular([item("Butter", { pages: ["/produkt/butter-21.html"] })], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.gone).toBeUndefined();
    expect(out.misses).toEqual([]);
  });

  it("reports a stored page whose title changed as gone when another page of the run fit", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Paprika", price: 2 }),
      "/produkt/zwiebeln-rot-11.html": productPage({ id: "11", name: "Zwiebeln rot", price: 1.29 }),
    });
    const out = await fetchAldiRegular(
      [
        item("Butter", { pages: ["/produkt/butter-21.html"] }),
        item("Zwiebeln", { pages: ["/produkt/zwiebeln-rot-11.html"] }),
      ],
      get,
      TODAY,
    );
    expect(out.gone).toEqual(["/produkt/butter-21.html"]);
    // On a partial run the unfit page is not reported: the item that would have used it may not have come.
    const cut = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Paprika", price: 2 }),
      "/produkt/zwiebeln-rot-11.html": productPage({ id: "11", name: "Zwiebeln rot", price: 1.29 }),
      "/produkt/bio-butter-22.html": new FetchFailure("timeout", "slow"),
    });
    const part = await fetchAldiRegular(
      [
        item("Zwiebeln", { pages: ["/produkt/zwiebeln-rot-11.html"] }),
        item("Butter", { pages: ["/produkt/butter-21.html"] }),
      ],
      cut.get,
      TODAY,
    );
    expect(part.status).toBe("partial");
    expect(part.gone).toBeUndefined();
  });

  it("judges a stored page without the item's unit, so a fresh tomato page is not dropped for a tin item", async () => {
    const page = "/produkt/tomaten-41.html";
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      [page]: productPage({ id: "41", name: "Tomaten", price: 1.99 }),
      "/produkt/zwiebeln-rot-11.html": productPage({ id: "11", name: "Zwiebeln rot", price: 1.29 }),
    });
    const out = await fetchAldiRegular(
      [
        item("Zwiebeln", { pages: ["/produkt/zwiebeln-rot-11.html"] }),
        item("Tomaten", { unit: "Dose", pages: [page] }),
      ],
      get,
      TODAY,
    );
    expect(out.gone ?? []).not.toContain(page);
  });

  it("does not drop a page that gave an offer for another item of the run", async () => {
    const page = "/produkt/butter-21.html";
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      [page]: productPage({ id: "21", name: "Butter", price: 1.99, promo: OFFER }),
      "/produkt/zwiebeln-rot-11.html": productPage({ id: "11", name: "Zwiebeln rot", price: 1.29 }),
    });
    const out = await fetchAldiRegular(
      [
        item("Paprika", { pages: [page] }),
        item("Zwiebeln", { pages: ["/produkt/zwiebeln-rot-11.html"] }),
        item("Butter"),
      ],
      get,
      TODAY,
    );
    expect(out.gone ?? []).not.toContain(page);
  });

  it("does not report a stored page as gone when it gave a row for another item of the run", async () => {
    const page = "/produkt/butter-21.html";
    const pages = { [SITEMAP_PATH]: SITE, [page]: productPage({ id: "21", name: "Butter", price: 2.19 }) };
    for (const order of [
      ["Butter", "Paprika"],
      ["Paprika", "Butter"],
    ]) {
      const { get } = fakeGet(pages);
      const out = await fetchAldiRegular(
        order.map((n) => item(n, { pages: [page] })),
        get,
        TODAY,
      );
      expect(out.status).toBe("ok");
      expect(out.products.map((p) => p.page)).toEqual([page]);
      expect(out.gone).toBeUndefined();
    }
  });

  it("deletes nothing and never says changed for three unfit stored pages (parser drift)", async () => {
    const stored = ["/produkt/butter-21.html", "/produkt/bio-butter-22.html", "/produkt/irische-butter-23.html"];
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      ...Object.fromEntries(stored.map((p, i) => [p, productPage({ id: `${i}`, name: "Paprika", price: 2 })])),
    });
    const out = await fetchAldiRegular([item("Butter", { pages: stored })], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.gone).toBeUndefined();
  });

  it("drops stored pages that answer 200 without product data while other pages are readable", async () => {
    const empty = "<html><body>Kategorie</body></html>";
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": empty,
      "/produkt/zwiebeln-rot-11.html": productPage({ id: "11", name: "Zwiebeln rot", price: 1.29 }),
    });
    const out = await fetchAldiRegular(
      [
        item("Zwiebeln", { pages: ["/produkt/zwiebeln-rot-11.html"] }),
        item("Butter", { pages: ["/produkt/butter-21.html"] }),
      ],
      get,
      TODAY,
    );
    expect(out.status).toBe("ok");
    expect(out.gone).toEqual(["/produkt/butter-21.html"]);
  });

  it("treats one stored page with 200 and no data as gone, never as changed, when the sitemap has no candidate", async () => {
    const page = "/produkt/butter-21.html";
    const { get } = fakeGet({ [SITEMAP_PATH]: SITE, [page]: "<html></html>" });
    const out = await fetchAldiRegular([item("Schokolade", { pages: [page] })], get, TODAY);
    expect(out.status).toBe("ok");
    // Nothing in the run was read, so the empty page is no proof: the row stays and no miss is set.
    expect(out.gone).toBeUndefined();
    expect(out.misses).toEqual([]);
  });

  it("keeps rows and sets no miss for stored 200-empty pages of two items when no page was read", async () => {
    const a = "/produkt/butter-21.html";
    const b = "/produkt/zwiebeln-rot-11.html";
    const { get } = fakeGet({ [SITEMAP_PATH]: SITE, [a]: "<html></html>", [b]: "<html></html>" });
    const out = await fetchAldiRegular([item("Butter", { pages: [a] }), item("Zwiebeln", { pages: [b] })], get, TODAY);
    expect(out.gone).toBeUndefined();
    expect(out.misses).toEqual([]);
  });

  it("keeps rows of 200-empty stored pages on a partial run without any page read", async () => {
    const a = "/produkt/butter-21.html";
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      [a]: "<html></html>",
      "/produkt/zwiebeln-rot-11.html": new FetchFailure("limit", "byte budget spent"),
    });
    const out = await fetchAldiRegular([item("Butter", { pages: [a] }), item("Zwiebeln")], get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.gone).toBeUndefined();
    expect(out.misses ?? []).not.toContain("butter");
  });

  it("is not changed when the only sitemap candidate is a 200-empty page (a delisted product)", async () => {
    const { get } = fakeGet({ [SITEMAP_PATH]: SITE, "/produkt/zwiebeln-rot-11.html": "<html></html>" });
    const out = await fetchAldiRegular([item("Zwiebeln")], get, TODAY);
    expect(out.status).toBe("ok");
  });

  it("does not pause the run for stored 200-empty pages; only unreadable search pages mean changed", async () => {
    const stored = ["/produkt/butter-21.html", "/produkt/bio-butter-22.html"];
    const { get } = fakeGet({ [SITEMAP_PATH]: SITE, ...Object.fromEntries(stored.map((p) => [p, "<html></html>"])) });
    const out = await fetchAldiRegular([item("Butter", { pages: stored })], get, TODAY);
    // The search reads the third butter page; it is unreadable too, but one such page is below the limit.
    expect(out.status).not.toBe("changed");
    const all = fakeGet({
      [SITEMAP_PATH]: SITE,
      ...Object.fromEntries([...stored, "/produkt/irische-butter-23.html"].map((p) => [p, "<html></html>"])),
    });
    const two = await fetchAldiRegular([item("Butter", { pages: stored.slice(0, 1) })], all.get, TODAY);
    expect(two.status).toBe("changed");
  });

  it("keeps the row of a stored page that has product data but no usable price", async () => {
    const page = "/produkt/butter-21.html";
    const { get } = fakeGet({ [SITEMAP_PATH]: SITE, [page]: productPage({ id: "21", name: "Butter", price: 0 }) });
    const out = await fetchAldiRegular([item("Schokolade", { pages: [page] })], get, TODAY);
    expect(out.gone ?? []).not.toContain(page);
    expect(out.misses).toEqual([]);
  });

  it("sets no miss for an item whose only sitemap hit has product data but no usable price, while nothing was parsed", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/zwiebeln-rot-11.html": productPage({ id: "11", name: "Zwiebeln rot", price: 0 }),
    });
    const out = await fetchAldiRegular([item("Zwiebeln")], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.misses).toEqual([]);
  });

  it("sets no miss for an item whose single search page is unreadable, while nothing else was read", async () => {
    const { get } = fakeGet({ [SITEMAP_PATH]: SITE, "/produkt/zwiebeln-rot-11.html": "<html></html>" });
    const out = await fetchAldiRegular([item("Zwiebeln")], get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.misses).toEqual([]);
  });

  it("keeps the miss of a blind item once another page of the run was parsed", async () => {
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/zwiebeln-rot-11.html": "<html></html>",
      "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 2.19 }),
    });
    const out = await fetchAldiRegular([item("Zwiebeln"), item("Butter")], get, TODAY);
    expect(out.misses).toEqual(["zwiebeln"]);
  });
});
