import { describe, expect, it } from "vitest";
import { fetchPennyOffers, penny } from "../../src/chains/penny";
import { MAX_TILE_REQUESTS } from "../../src/chains/pennyRest";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import { NORMAL, NORMAL_TILES, type FxSection, offersPage, tilesJson } from "./pennyFixtures";
import { MARKET, normalTable, ORIGIN, PAGE_PATH, tilePath, TODAY } from "./pennyRun";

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
    // The count test and the baseline are of this week alone, so next week's page does not raise them (#704).
    expect(out.counted).toBe(out.products.length - previews.length);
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
    // No data is missing: the note is a hint, not a gap (#704).
    expect(out.status).toBe("ok");
    expect(out).not.toHaveProperty("gap");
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

  it("keeps this week as a whole run when only next week's page cannot be read (#704)", async () => {
    for (const next of [new FetchFailure("offline", "x"), "<html>other</html>"]) {
      const table = { ...normalTable(), "/angebote/2026-50/99Z-01-01": next };
      const out = await fetchPennyOffers(MARKET, fakeGet(table, ORIGIN).get, TODAY);
      expect(out.status).toBe("ok");
      expect(out.note).toMatch(/next week/);
      expect(out).not.toHaveProperty("gap");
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
