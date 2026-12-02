import { describe, expect, it } from "vitest";
import { fetchAldiRegular, SITEMAP_PATH } from "../../src/chains/aldiNordRegular";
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
    expect(out.misses).toEqual(["zwiebeln"]);
    expect(out.pages).toEqual({});
    expect(out.note).toBeUndefined();
  });

  it("returns the page of an offer that fits, so the next run needs no sitemap", async () => {
    const { get, calls } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 1.99, promo: OFFER }),
    });
    const out = await fetchAldiRegular([item("Butter")], get, TODAY);
    expect(out.pages).toEqual({ butter: "/produkt/butter-21.html" });
    expect(out.misses).toEqual([]);
    const again = fakeGet({ "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 2.39 }) });
    const next = await fetchAldiRegular([item("Butter", { page: out.pages?.butter })], again.get, TODAY);
    expect(again.calls).toHaveLength(1);
    expect(calls.length).toBeGreaterThan(1);
    expect(next.products).toMatchObject([{ id: "21", price: 2.39 }]);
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

  it("returns no rows for changed, offline and error, rows and misses only with partial", async () => {
    for (const [kind, status] of [
      ["offline", "offline"],
      ["timeout", "offline"],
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
    const { get } = fakeGet({
      [SITEMAP_PATH]: SITE,
      "/produkt/butter-21.html": productPage({ id: "21", name: "Butter", price: 2.19 }),
      "/produkt/zwiebeln-rot-11.html": new FetchFailure("cancelled", "x"),
    });
    const part = await fetchAldiRegular([item("Butter"), item("Zwiebeln")], get, TODAY);
    expect(part.status).toBe("partial");
    expect(part.products).toHaveLength(1);
  });
});
