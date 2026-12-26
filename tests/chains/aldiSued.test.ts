import { describe, expect, it } from "vitest";
import { aldiSued, fetchAldiSuedOffers } from "../../src/chains/aldiSued";
import {
  flyerUrl,
  hotspotsUrl,
  nextSlugs,
  ORIGIN,
  parseFlyerPage,
  parseSpreadRanges,
  ROOT_URL,
  spreadsUrl,
  startDay,
} from "../../src/chains/aldiSuedData";
import { parseHotspots } from "../../src/chains/aldiSuedRows";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import {
  CLEMENTINEN,
  COLA,
  flyerPage,
  type FxProduct,
  hotspots,
  LACHS,
  NEXT,
  PREVIEW_ROWS,
  REIS,
  runTable,
  spreads,
  startingOn,
  THIS,
  TOKEN,
  WEEK49_ALL,
  WEEK49_FOOD,
} from "./aldiSuedFixtures";

const WEEK = { from: "2026-11-30", until: "2026-12-05" };
const TODAY = "2026-12-02";

describe("flyer page", () => {
  it("reads slug, token and the week (Monday to Saturday) from the page", () => {
    expect(parseFlyerPage(flyerPage(THIS.slug, TOKEN))).toEqual({
      slug: THIS.slug,
      token: TOKEN,
      week: WEEK,
      outside: [],
    });
  });
  it("takes the Saturday of the week, whatever the days named", () => {
    const page = flyerPage(NEXT.slug, NEXT.token, "Montag 07.12.2026 I Samstag 12.12.2026");
    expect(parseFlyerPage(page)?.week).toEqual({ from: "2026-12-07", until: "2026-12-12" });
  });
  it("is null when the slug, token or days are missing or odd", () => {
    expect(parseFlyerPage("<html></html>")).toBeNull();
    expect(parseFlyerPage(flyerPage(THIS.slug, TOKEN).replace(/"cacheToken":"[^"]*"/, '"cacheToken":""'))).toBeNull();
    expect(parseFlyerPage(flyerPage("../evil", TOKEN))).toBeNull();
    expect(parseFlyerPage(flyerPage(THIS.slug, TOKEN, "bald"))).toBeNull();
    expect(parseFlyerPage(flyerPage(THIS.slug, TOKEN, "Montag 31.02.2026"))).toBeNull();
  });
});

describe("page ranges and addresses", () => {
  it("joins the page numbers of a spread", () => {
    expect(parseSpreadRanges(spreads(["1", "2-3", "34"]))).toEqual(["1", "2-3", "34"]);
  });
  it("is null for a file that is not a list of spreads, and skips odd page numbers", () => {
    expect(parseSpreadRanges("{}")).toBeNull();
    expect(parseSpreadRanges("not json")).toBeNull();
    expect(parseSpreadRanges(JSON.stringify([{ pages: [{ number: "../x" }] }, { pages: [{ number: 4 }] }]))).toEqual([
      "4",
    ]);
  });
  it("builds addresses of the flyer host only, with the token encoded", () => {
    expect(spreadsUrl(THIS)).toBe(`${ORIGIN}/kw49-26-op-mp/spreads.json?version=dG9rZW4rLy0x%2FQ%3D%3D`);
    expect(hotspotsUrl(THIS, "2-3")).toBe(
      `${ORIGIN}/kw49-26-op-mp/page/2-3/hotspots_data.json?version=dG9rZW4rLy0x%2FQ%3D%3D`,
    );
    expect(flyerUrl("kw50-26-op")).toBe(`${ORIGIN}/kw50-26-op/`);
  });
  it("names next week's slug, with both ways at the turn of the year", () => {
    expect(nextSlugs("kw49-26-op-mp")).toEqual(["kw50-26-op"]);
    expect(nextSlugs("kw52-26-op-mp")).toEqual(["kw53-26-op", "kw01-27-op"]);
    expect(nextSlugs("kw53-26-op-mp")).toEqual(["kw01-27-op"]);
    expect(nextSlugs("nonsense")).toEqual([]);
  });
  it("places a start day in the week of the flyer", () => {
    expect(startDay("30.11.", WEEK)).toBe("2026-11-30");
    expect(startDay("3.12.", WEEK)).toBe("2026-12-03");
    expect(startDay("2.1.", { from: "2026-12-28", until: "2027-01-02" })).toBe("2027-01-02");
    expect(startDay("15.6.", WEEK)).toBeNull();
    expect(startDay("7.12.", WEEK)).toBe(WEEK.from); // a preview day just after the week keeps the week's first day
    expect(startDay(undefined, WEEK)).toBe(WEEK.from);
    expect(startDay("31.2.", WEEK)).toBe(WEEK.from);
    expect(startDay("27.12.", { from: "2026-12-21", until: "2026-12-26" })).toBe("2026-12-21");
    expect(startDay("20.12.", { from: "2026-12-28", until: "2027-01-02" })).toBeNull();
  });
});

describe("parseHotspots", () => {
  const read = parseHotspots(hotspots(WEEK49_ALL), WEEK, false, new Set());

  it("keeps the food offers and drops non-food and the recipe hotspots", () => {
    expect(read.shaped).toBe(true);
    expect(read.products.map((p) => p.title)).toEqual([
      "Clementinen",
      "Bio-Räucherlachs",
      "Langkornreis",
      "Beispiel-Cola",
    ]);
    expect(read.seen).toBe(8);
    expect(read.implausible).toBe(0);
  });

  it("keeps foods whose name only looks like a remedy, and still drops the remedies (products without a category)", () => {
    const item = (title: string, label2 = "je 250-ml-Packung"): FxProduct => ({
      title,
      price: "1.99",
      webshopIdentifier: `x_${title}`,
      customLabel2: label2,
      customLabel9: "l-Preis 7.96",
    });
    const foods = [
      "Ahornsirup",
      "Multivitaminsaft",
      "Schokotropfen",
      "Kaffee-Pods",
      "Immun-Tee Salbei",
      "Calcium-reiches Mineralwasser",
    ];
    const drugs = [
      "Hustensirup",
      "Augentropfen",
      "Waschmittel-Pods",
      "Vitamin-Tabletten",
      "Nasenspray",
      "Magnesium-Kapseln",
    ];
    const out = parseHotspots(hotspots([...foods, ...drugs].map((t) => item(t))), WEEK, false, new Set());
    expect(out.products.map((p) => p.title)).toEqual(foods);
  });

  it("makes the discounted price the offer and the price before it the earlier one", () => {
    expect(read.products[0]).toEqual({
      id: "266553_kw49",
      title: "Clementinen",
      price: 1.29,
      earlier: 1.49,
      sizeText: "je 1-kg-Netz",
      unitPriceText: "kg-Preis 1.29",
      from: "2026-11-30",
      until: "2026-12-05",
      category: "Obst - Zitrusfrüchte",
      kind: "offer",
    });
    expect(read.products[1]).toMatchObject({
      brand: "MEERGUT",
      price: 2.69,
      earlier: 3.99,
      sizeText: "je 100-g-Packung",
    });
  });

  it("has no earlier price for an offer without a discounted price, and the start day of the row", () => {
    expect(read.products[2]).toMatchObject({ price: 2.19, from: "2026-12-03", until: "2026-12-05" });
    expect(read.products[2].earlier).toBeUndefined();
  });

  it("reads the deposit out of the unit price and recognises food without a category", () => {
    expect(read.products[3]).toMatchObject({
      price: 7.99,
      deposit: 0.25,
      unitPriceText: "l-Preis 1.33",
      from: "2026-12-04",
    });
    expect(read.products[3].category).toBeUndefined();
  });

  it("keeps no description, photo, address or text of a page", () => {
    const text = JSON.stringify(read.products);
    expect(text).not.toMatch(/http|photo|description|webshop|Beschreibung|Seitentext/i);
  });

  it("drops the categories of the shared non-food list as before (haushalt, deko, heimwerker, sport, tierbedarf)", () => {
    const types = [
      "Haushaltswaren - Töpfe",
      "Deko - Kerzen",
      "Heimwerker - Werkzeug",
      "Sport - Bälle",
      "Tierbedarf - Spielzeug",
    ];
    const rows = types.map((productType, i) => ({ ...REIS, webshopIdentifier: `n${i}`, productType }));
    expect(parseHotspots(hotspots(rows), WEEK, false, new Set()).products).toEqual([]);
  });

  it("marks preview rows and never returns an id twice", () => {
    const taken = new Set<string>();
    const first = parseHotspots(hotspots([CLEMENTINEN, CLEMENTINEN]), WEEK, true, taken);
    expect(first.products).toHaveLength(1);
    expect(first.products[0].preview).toBe(true);
    expect(parseHotspots(hotspots([CLEMENTINEN]), WEEK, true, taken).products).toHaveLength(0);
  });

  it("says a file that is no list has not the shape", () => {
    expect(parseHotspots("{}", WEEK, false, new Set()).shaped).toBe(false);
    expect(parseHotspots("", WEEK, false, new Set()).shaped).toBe(false);
    expect(parseHotspots("[]", WEEK, false, new Set())).toMatchObject({ shaped: true, seen: 0 });
  });
});

describe("fetchAldiSuedOffers", () => {
  it("reads this week: the page, spreads and every page range", async () => {
    const { get, calls } = fakeGet(runTable(["1", "2-3"], [WEEK49_ALL, [LACHS]]), ORIGIN);
    const out = await fetchAldiSuedOffers(get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.week).toEqual(WEEK);
    expect(out.products.map((p) => p.title)).toEqual([
      "Clementinen",
      "Bio-Räucherlachs",
      "Langkornreis",
      "Beispiel-Cola",
    ]);
    expect(calls.map((c) => c.url.replace(ORIGIN, "").split("?")[0])).toEqual([
      "/",
      "/kw49-26-op-mp/spreads.json",
      "/kw49-26-op-mp/page/1/hotspots_data.json",
      "/kw49-26-op-mp/page/2-3/hotspots_data.json",
      "/kw50-26-op/",
    ]);
    expect(out.urls).toHaveLength(5);
    expect(calls.every((c) => !c.options?.product)).toBe(true);
  });

  it("adds next week's flyer as preview rows when it is published", async () => {
    const table = runTable(["1"], [WEEK49_FOOD], { ranges: ["1"], perRange: [PREVIEW_ROWS] });
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.week).toEqual(WEEK);
    const preview = out.products.filter((p) => p.preview);
    expect(preview.map((p) => [p.title, p.from, p.until])).toEqual([
      ["Mandarinen", "2026-12-07", "2026-12-12"],
      ["Basmatireis", "2026-12-10", "2026-12-12"],
    ]);
    expect(preview[0]).toMatchObject({ price: 1.19, earlier: 1.49 });
    expect(new Set(out.products.map((p) => p.id)).size).toBe(out.products.length);
  });

  it("stops reading next week's flyer when its first pages have no prices yet", async () => {
    const ranges = ["1", "2-3", "4-5", "6-7", "8-9", "10-11"];
    const table = runTable(["1"], [WEEK49_FOOD], { ranges, perRange: ranges.map(() => []) });
    const { get, calls } = fakeGet(table, ORIGIN);
    const out = await fetchAldiSuedOffers(get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.note).toBeUndefined();
    expect(out.products).toHaveLength(4);
    // root, spreads, one page, the preview page, its spreads, and only the first four files
    expect(calls).toHaveLength(3 + 2 + 4);
  });

  it("tries the second slug at the turn of the year", async () => {
    const root = flyerPage("kw52-26-op-mp", TOKEN, "Montag 21.12.2026 I Samstag 26.12.2026");
    const url = (slug: string, file: string): string => `/${slug}/${file}`;
    const out = await fetchAldiSuedOffers(
      fakeGet(
        {
          "/": root,
          [`/kw52-26-op-mp/spreads.json?version=${encodeURIComponent(TOKEN)}`]: spreads(["1"]),
          [`/kw52-26-op-mp/page/1/hotspots_data.json?version=${encodeURIComponent(TOKEN)}`]: hotspots(
            startingOn(WEEK49_FOOD, "21.12."),
          ),
          [url("kw01-27-op", "")]: flyerPage("kw01-27-op", NEXT.token, "Montag 28.12.2026 I Samstag 02.01.2027"),
          [`/kw01-27-op/spreads.json?version=${encodeURIComponent(NEXT.token)}`]: spreads(["1"]),
          [`/kw01-27-op/page/1/hotspots_data.json?version=${encodeURIComponent(NEXT.token)}`]: hotspots([
            { ...REIS, webshopIdentifier: "x_kw01", title: "Neujahrsreis", customLabel1: "28.12." },
          ]),
        },
        ORIGIN,
      ).get,
      "2026-12-22",
    );
    expect(out.status).toBe("ok");
    expect(out.products.find((p) => p.preview)).toMatchObject({ title: "Neujahrsreis", from: "2026-12-28" });
  });

  it("ignores a preview page whose days do not follow this week", async () => {
    const table = runTable(["1"], [WEEK49_FOOD], { ranges: ["1"], perRange: [PREVIEW_ROWS] });
    table["/kw50-26-op/"] = flyerPage(NEXT.slug, NEXT.token, "Montag 30.11.2026 I Samstag 05.12.2026");
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.products.some((p) => p.preview)).toBe(false);
  });

  it("is partial when a page range is not there, and keeps the rest", async () => {
    const table = runTable(["1", "2-3"], [WEEK49_FOOD, []]);
    delete table[hotspotsUrl(THIS, "2-3").replace(ORIGIN, "")];
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.note).toMatch(/some pages/);
    expect(out.products).toHaveLength(4);
  });

  it("is partial with what was read when a limit ends the run in the middle", async () => {
    const table = runTable(["1", "2-3"], [WEEK49_FOOD, [LACHS]]);
    const limit = new FetchFailure("limit", "request limit");
    table[hotspotsUrl(THIS, "2-3").replace(ORIGIN, "")] = limit;
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, TODAY);
    expect(out.status).toBe("partial");
    expect(out.products).toHaveLength(4);
  });

  it("keeps this week, with a note only, when the preview fails for another reason than a refusal", async () => {
    const table = runTable(["1"], [WEEK49_FOOD]);
    table["/kw50-26-op/"] = new FetchFailure("offline", "down");
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, TODAY);
    expect(out.status).toBe("ok");
    expect(out.note).toMatch(/preview flyer was not read/);
    expect(out.products).toHaveLength(4);
  });

  it("is blocked, with no rows, when the site refuses (also on the preview)", async () => {
    const root = fakeGet({ "/": new FetchFailure("blocked", "403") }, ORIGIN);
    const first = await fetchAldiSuedOffers(root.get, TODAY);
    expect(first).toMatchObject({ status: "blocked", products: [] });
    const table = runTable(["1"], [WEEK49_FOOD]);
    table["/kw50-26-op/"] = new FetchFailure("blocked", "403");
    const second = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, TODAY);
    expect(second).toMatchObject({ status: "blocked", products: [] });
  });

  it("is changed when the page or the page list has not the shape, or the flyer has no food", async () => {
    expect((await fetchAldiSuedOffers(fakeGet({ "/": "<html>neu</html>" }, ORIGIN).get, TODAY)).status).toBe("changed");
    expect((await fetchAldiSuedOffers(fakeGet({}, ORIGIN).get, TODAY)).status).toBe("changed");
    const noSpreads = runTable(["1"], [WEEK49_FOOD]);
    noSpreads[spreadsUrl(THIS).replace(ORIGIN, "")] = "{}";
    expect((await fetchAldiSuedOffers(fakeGet(noSpreads, ORIGIN).get, TODAY)).status).toBe("changed");
    const nonFood = runTable(["1"], [[WEEK49_ALL[4]]]);
    const out = await fetchAldiSuedOffers(fakeGet(nonFood, ORIGIN).get, TODAY);
    expect(out).toMatchObject({ status: "changed", products: [] });
  });

  it("never asks another host or file than the flyer's", async () => {
    const { get, calls } = fakeGet(runTable(["1"], [WEEK49_FOOD]), ORIGIN);
    await fetchAldiSuedOffers(get, TODAY);
    for (const c of calls) expect(c.url.startsWith(`${ORIGIN}/`)).toBe(true);
    expect(calls[0].url).toBe(ROOT_URL);
  });
});

describe("the chain", () => {
  it("is chain-wide, with the flyer host and the main site (regular prices: aldiSuedRegular.test.ts)", () => {
    expect(aldiSued).toMatchObject({
      id: "aldi-sued",
      name: "Aldi Süd",
      needsMarket: false,
      hosts: ["prospekt.aldi-sued.de", "www.aldi-sued.de"],
    });
    expect(Object.keys(aldiSued)).not.toContain("findMarkets");
  });
  it("fetches through its ChainSource", async () => {
    const { get } = fakeGet(runTable(["1"], [[COLA]]), ORIGIN);
    expect((await aldiSued.fetchOffers(null, get, TODAY)).products).toHaveLength(1);
  });
});
