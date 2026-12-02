// Holiday weeks of the Aldi Süd flyer (#307): the week comes from the first day named, and a day outside Monday to Saturday of that week is a
// note, never a changed page (a "changed" pauses the automatic fetch for a week). Self-written fixtures.
import { describe, expect, it } from "vitest";
import { fetchAldiSuedOffers } from "../../src/chains/aldiSued";
import { flyerUrl, hotspotsUrl, parseFlyerPage, ROOT_URL, spreadsUrl } from "../../src/chains/aldiSuedData";
import { ORIGIN } from "../../src/chains/aldiSuedData";
import { fakeGet } from "./fakeGet";
import { CLEMENTINEN, flyerPage, hotspots, REIS, spreads, startingOn, TOKEN } from "./aldiSuedFixtures";

const path = (url: string): string => url.replace(ORIGIN, "");
const NEW_YEAR = { slug: "kw53-26-op-mp", token: TOKEN };
const NEW_YEAR_DAYS = "Montag 28.12.2026 I Donnerstag 31.12.2026 I Samstag 02.01.2027";
const WEEK53 = { from: "2026-12-28", until: "2027-01-02" };

/** A run for one flyer at the root: its page, spreads.json and one page range; no next flyer is published. */
const run = (
  slug: string,
  days: string,
  products = startingOn([CLEMENTINEN, REIS], /\d\d\.\d\d\./.exec(days)?.[0] ?? ""),
): Record<string, string> => {
  const f = { slug, token: TOKEN };
  return {
    [path(ROOT_URL)]: flyerPage(slug, TOKEN, days),
    [path(spreadsUrl(f))]: spreads(["1"]),
    [path(hotspotsUrl(f, "1"))]: hotspots(products),
  };
};

describe("a week 53 flyer over the new year", () => {
  it("reads the week from the first day, across the year", () => {
    expect(parseFlyerPage(flyerPage(NEW_YEAR.slug, TOKEN, NEW_YEAR_DAYS))).toEqual({
      ...NEW_YEAR,
      week: WEEK53,
      outside: [],
    });
  });

  it("is a normal run: ok, the week across the year, start days in the new year, no note", async () => {
    const products = [...startingOn([CLEMENTINEN], "28.12."), { ...REIS, customLabel1: "02.01." }];
    const get = fakeGet(run(NEW_YEAR.slug, NEW_YEAR_DAYS, products), ORIGIN).get;
    const out = await fetchAldiSuedOffers(get, "2026-12-30");
    expect(out.status).toBe("ok");
    expect(out.week).toEqual(WEEK53);
    expect(out.products.map((p) => p.from)).toEqual(["2026-12-28", "2027-01-02"]);
    expect(out.note ?? "").not.toMatch(/outside/);
  });

  it("holds on the Sunday after, in the new year", async () => {
    const get = fakeGet(run(NEW_YEAR.slug, NEW_YEAR_DAYS), ORIGIN).get;
    const out = await fetchAldiSuedOffers(get, "2027-01-03");
    expect(out.week).toEqual({ ...WEEK53, until: "2027-01-03" }); // the run on the Sunday counts it as the flyer's last day
    expect(out.note ?? "").not.toMatch(/last week/);
  });

  it("finds the next flyer after week 53 (kw01 of the next year)", async () => {
    const table = run(NEW_YEAR.slug, NEW_YEAR_DAYS);
    const next = { slug: "kw01-27-op", token: TOKEN };
    table[path(flyerUrl(next.slug))] = flyerPage(next.slug, TOKEN, "Montag 04.01.2027 I Samstag 09.01.2027");
    table[path(spreadsUrl(next))] = spreads(["1"]);
    table[path(hotspotsUrl(next, "1"))] = hotspots([{ ...REIS, title: "Spaghetti", customLabel1: "04.01." }]);
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-30");
    expect(out.products.filter((p) => p.preview).map((p) => p.title)).toEqual(["Spaghetti"]);
  });
});

describe("a Christmas week with a day after Saturday", () => {
  const DAYS = "Montag 21.12.2026 I Donnerstag 24.12.2026 I Samstag 26.12.2026 I Sonntag 27.12.2026";

  it("keeps the week of the first day and lists the day outside it", () => {
    const page = parseFlyerPage(flyerPage("kw52-26-op-mp", TOKEN, DAYS));
    expect(page?.week).toEqual({ from: "2026-12-21", until: "2026-12-26" });
    expect(page?.outside).toEqual(["2026-12-27"]);
  });

  it("is a partial run with a note, not a changed page, and still has its rows", async () => {
    const get = fakeGet(run("kw52-26-op-mp", DAYS), ORIGIN).get;
    const out = await fetchAldiSuedOffers(get, "2026-12-23");
    expect(out.status).toBe("partial");
    expect(out.products).toHaveLength(2);
    expect(out.week).toEqual({ from: "2026-12-21", until: "2026-12-26" });
    expect(out.note).toMatch(/days outside its week \(2026-12-27\)/);
  });

  it("keeps a product that starts on the day after the Saturday or on Monday of the next week, with the week's first day as before", async () => {
    const products = [
      ...startingOn([CLEMENTINEN], "21.12."),
      { ...REIS, customLabel1: "27.12." },
      { ...REIS, webshopIdentifier: "y_kw52", title: "Vorschaureis", customLabel1: "28.12." },
    ];
    const out = await fetchAldiSuedOffers(fakeGet(run("kw52-26-op-mp", DAYS, products), ORIGIN).get, "2026-12-23");
    expect(out.products.map((p) => p.title)).toEqual([CLEMENTINEN.title, REIS.title, "Vorschaureis"]);
    expect(out.products.every((p) => p.from === "2026-12-21" && p.until === "2026-12-26")).toBe(true);
    expect(out.note ?? "").not.toMatch(/not plausible/);
  });

  it("leaves out a product whose date is more than a week away, with a grammatical note", async () => {
    const one = [...startingOn([CLEMENTINEN], "21.12."), { ...REIS, customLabel1: "15.6." }];
    const out = await fetchAldiSuedOffers(fakeGet(run("kw52-26-op-mp", DAYS, one), ORIGIN).get, "2026-12-23");
    expect(out.products.map((p) => p.title)).toEqual([CLEMENTINEN.title]);
    expect(out.note).toMatch(/1 offer starts on a day that is not plausible for the flyer's week and was left out\./);
    expect(out.status).toBe("partial");
    const two = [...one, { ...REIS, webshopIdentifier: "z_kw52", title: "Zweiter", customLabel1: "1.3." }];
    const out2 = await fetchAldiSuedOffers(fakeGet(run("kw52-26-op-mp", DAYS, two), ORIGIN).get, "2026-12-23");
    expect(out2.note).toMatch(/2 offers start on days that are not plausible for the flyer's week and were left out\./);
  });

  it("does the same for a date far away: a note, the week from the first day", async () => {
    const days = "Montag 21.12.2026 I Samstag 26.12.2026 I Montag 01.03.2027";
    const out = await fetchAldiSuedOffers(fakeGet(run("kw52-26-op-mp", days), ORIGIN).get, "2026-12-23");
    expect(out.status).toBe("partial");
    expect(out.note).toMatch(/outside its week \(2027-03-01\)/);
  });

  it("takes a Sunday as the first day for the week after it", () => {
    const page = parseFlyerPage(flyerPage("kw01-27-op", TOKEN, "Sonntag 03.01.2027 I Samstag 09.01.2027"));
    expect(page?.week).toEqual({ from: "2027-01-04", until: "2027-01-09" });
    expect(page?.outside).toEqual(["2027-01-03"]);
  });
});
