import { describe, expect, it } from "vitest";
import { fetchAldiSuedOffers } from "../../src/chains/aldiSued";
import { hotspotsUrl, ORIGIN, ROOT_URL, spreadsUrl } from "../../src/chains/aldiSuedData";
import { FetchFailure } from "../../src/chains/types";
import { fakeGet } from "./fakeGet";
import {
  CLEMENTINEN,
  flyerPage,
  hotspots,
  LACHS,
  NEXT,
  PREVIEW_ROWS,
  REIS,
  runTable,
  spreads,
  WEEK49_FOOD,
} from "./aldiSuedFixtures";

const WEEK = { from: "2026-11-30", until: "2026-12-05" };
const NEXT_WEEK = { from: "2026-12-07", until: "2026-12-12" };
const path = (url: string): string => url.replace(ORIGIN, "");

/** The address already leads to next week's flyer (kw50), as it may on a Saturday or Sunday. */
const nextOnly = (): Record<string, string | FetchFailure> => ({
  [path(ROOT_URL)]: flyerPage(NEXT.slug, NEXT.token, "Montag 07.12.2026 I Donnerstag 10.12.2026 I Samstag 12.12.2026"),
  [path(spreadsUrl(NEXT))]: spreads(["1"]),
  [path(hotspotsUrl(NEXT, "1"))]: hotspots(PREVIEW_ROWS),
});

describe("the flyer against today", () => {
  it("is the current flyer on its days and on the Sunday after, without a note", async () => {
    for (const today of ["2026-11-30", "2026-12-05"]) {
      const out = await fetchAldiSuedOffers(fakeGet(runTable(["1"], [WEEK49_FOOD]), ORIGIN).get, today);
      expect(out).toMatchObject({ status: "ok", week: WEEK });
      expect(out.products.some((p) => p.preview)).toBe(false);
    }
    const sunday = await fetchAldiSuedOffers(fakeGet(runTable(["1"], [WEEK49_FOOD]), ORIGIN).get, "2026-12-06");
    expect(sunday.status).toBe("ok");
    expect(sunday.note).toBeUndefined();
    // The day is inside the week the note keeps, so the rows are written and the note counts as fresh.
    expect(sunday.week?.from).toBe("2026-11-30");
    expect(sunday.week?.until).toBe("2026-12-06");
  });

  it("on a Sunday that already leads to next week: preview rows, next week's own week, and a note", async () => {
    const { get, calls } = fakeGet(nextOnly(), ORIGIN);
    const out = await fetchAldiSuedOffers(get, "2026-12-06");
    // A hint about next week, nothing is missing from a week (#704).
    expect(out.status).toBe("ok");
    expect(out.week).toEqual(NEXT_WEEK);
    expect(out.note).toMatch(/already is next week's \(from 2026-12-07\)/);
    expect(out.products.length).toBeGreaterThan(0);
    expect(out.products.every((p) => p.preview === true)).toBe(true);
    expect(out.previewOnly).toBe(true);
    // no look for a further flyer
    expect(calls.map((c) => path(c.url).split("?")[0])).toEqual([
      "/",
      "/kw50-26-op/spreads.json",
      "/kw50-26-op/page/1/hotspots_data.json",
    ]);
  });

  it("on a Monday that still leads to last week: a note, the old week, rows that are not this week's", async () => {
    const table = runTable(["1"], [WEEK49_FOOD]);
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-07");
    expect(out.status).toBe("partial");
    expect(out.week).toEqual(WEEK);
    expect(out.note).toMatch(/last week's flyer \(until 2026-12-05\)/);
    expect(out.gap).toBe("oldFlyer");
    expect(out.products).toHaveLength(4);
    expect(out.products.some((p) => p.preview)).toBe(false);
  });

  it("on that Monday still reads next week's flyer when it is published", async () => {
    const table = runTable(["1"], [WEEK49_FOOD], { ranges: ["1"], perRange: [PREVIEW_ROWS] });
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-07");
    expect(out.status).toBe("partial");
    expect(out.products.filter((p) => p.preview).map((p) => p.title)).toEqual(["Mandarinen", "Basmatireis"]);
  });
});

describe("a run that ends in the middle", () => {
  const limit = new FetchFailure("limit", "request limit");

  it("keeps the flyer's own week (Monday to Saturday), as a complete run would", async () => {
    const table = runTable(["1", "2-3"], [WEEK49_FOOD, [LACHS]]);
    table[path(hotspotsUrl({ slug: "kw49-26-op-mp", token: "dG9rZW4rLy0x/Q==" }, "2-3"))] = limit;
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-02");
    expect(out.status).toBe("partial");
    expect(out.week).toEqual(WEEK);
  });

  it("is changed, not partial, when most of what was read has no plausible price", async () => {
    const bad = { ...CLEMENTINEN, price: "99999", discountedPrice: undefined };
    const rows = [bad, { ...bad, webshopIdentifier: "b" }, { ...bad, webshopIdentifier: "c" }, REIS];
    const table = runTable(["1", "2-3"], [rows, [LACHS]]);
    table[path(hotspotsUrl({ slug: "kw49-26-op-mp", token: "dG9rZW4rLy0x/Q==" }, "2-3"))] = limit;
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-02");
    expect(out.status).toBe("changed");
    expect(out.products).toEqual([]);
  });

  it("keeps the pages read only for a cut: a lost connection and a timeout do, a too large answer does not", async () => {
    const url = hotspotsUrl({ slug: "kw49-26-op-mp", token: "dG9rZW4rLy0x/Q==" }, "2-3");
    for (const [kind, status] of [
      ["cancelled", "partial"],
      ["offline", "partial"],
      ["timeout", "partial"],
      ["tooLarge", "changed"],
      ["refused", "error"],
    ] as const) {
      const table = runTable(["1", "2-3"], [WEEK49_FOOD, [LACHS]]);
      table[path(url)] = new FetchFailure(kind, "x");
      const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-02");
      expect(out.status, kind).toBe(status);
      if (status === "partial") expect(out.products.length, kind).toBeGreaterThan(0);
      else expect(out.products, kind).toEqual([]);
    }
  });

  it("gives no rows when an unexpected error is thrown in the middle of the flyer", async () => {
    const url = hotspotsUrl({ slug: "kw49-26-op-mp", token: "dG9rZW4rLy0x/Q==" }, "2-3");
    const inner = fakeGet(runTable(["1", "2-3"], [WEEK49_FOOD, [LACHS]]), ORIGIN).get;
    const get: typeof inner = async (u, o) => {
      if (u === url) throw new TypeError("bug");
      return inner(u, o);
    };
    const out = await fetchAldiSuedOffers(get, "2026-12-02");
    expect(out.status).toBe("error");
    expect(out.products).toEqual([]);
  });

  it("marks the rows of a flyer that is already next week's, and notes it", async () => {
    const table = nextOnly();
    table[path(hotspotsUrl(NEXT, "1"))] = hotspots(PREVIEW_ROWS);
    table[path(spreadsUrl(NEXT))] = spreads(["1", "2-3"]);
    table[path(hotspotsUrl(NEXT, "2-3"))] = limit;
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-06");
    expect(out.status).toBe("partial");
    expect(out.week).toEqual(NEXT_WEEK);
    expect(out.note).toMatch(/only in part/);
    expect(out.note).toMatch(/already is next week's/);
    expect(out.products.every((p) => p.preview)).toBe(true);
  });
});

describe("the preview with the retailer's numeric ids", () => {
  it("renames a preview row whose numeric id is also in this week, instead of losing it", async () => {
    const weekRow = { ...REIS, webshopIdentifier: undefined, id: 555 };
    const previewRow = { ...REIS, webshopIdentifier: undefined, id: 555, customLabel1: "10.12.", title: "Basmatireis" };
    const table = runTable(["1"], [[weekRow]], { ranges: ["1"], perRange: [[previewRow]] });
    const out = await fetchAldiSuedOffers(fakeGet(table, ORIGIN).get, "2026-12-02");
    expect(out.products.map((p) => [p.id, p.preview ?? false])).toEqual([
      ["555", false],
      ["555-2026-12-10", true],
    ]);
  });
});
