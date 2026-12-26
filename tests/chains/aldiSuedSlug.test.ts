// The flyer slug with more than one suffix (issue #703): "kw53-26-op-mp-regional", next to the forms known before.
import { describe, expect, it } from "vitest";
import { fetchAldiSuedOffers } from "../../src/chains/aldiSued";
import { flyerUrl, hotspotsUrl, nextSlugs, ORIGIN, parseFlyerPage, spreadsUrl } from "../../src/chains/aldiSuedData";
import { fakeGet } from "./fakeGet";
import { flyerPage, hotspots, REIS, spreads, startingOn, TOKEN, WEEK49_FOOD } from "./aldiSuedFixtures";

const REGIONAL = { slug: "kw53-26-op-mp-regional", token: TOKEN };
const DAYS = "Montag 28.12.2026 I Donnerstag 31.12.2026 I Samstag 02.01.2027";
const WEEK = { from: "2026-12-28", until: "2027-01-02" };
const NEXT_DAYS = "Montag 04.01.2027 I Samstag 09.01.2027";

const path = (url: string): string => url.replace(ORIGIN, "");

/** This week's regional flyer, and next week's under each of `next` (the other candidates answer 404). */
function table(next: string[] = []): Record<string, string> {
  const out: Record<string, string> = {
    "/": flyerPage(REGIONAL.slug, REGIONAL.token, DAYS),
    [path(spreadsUrl(REGIONAL))]: spreads(["1"]),
    [path(hotspotsUrl(REGIONAL, "1"))]: hotspots(startingOn(WEEK49_FOOD, "28.12.")),
  };
  for (const slug of next) {
    const flyer = { slug, token: TOKEN };
    out[path(flyerUrl(slug))] = flyerPage(slug, TOKEN, NEXT_DAYS);
    out[path(spreadsUrl(flyer))] = spreads(["1"]);
    out[path(hotspotsUrl(flyer, "1"))] = hotspots([
      { ...REIS, webshopIdentifier: `x_${slug}`, title: slug, customLabel1: "4.1." },
    ]);
  }
  return out;
}

const asked = (calls: { url: string }[]): string[] => calls.map((c) => path(c.url).split("?")[0]);

describe("a slug with more than one suffix", () => {
  it.each(["kw53-26-op-mp-regional", "kw49-26-op-mp", "kw50-26-op", "kw51-26-vop", "kw02-27-op-mp-regional-nord"])(
    "reads the flyer page of %s",
    (slug) => {
      expect(parseFlyerPage(flyerPage(slug, TOKEN, DAYS))).toMatchObject({ slug, week: WEEK });
    },
  );

  it.each(["kw53-26-op-", "kw53-26-op--mp", "kw53-26-op-mp-regional-a-b", "kw53-26-op-mp-Regional", "kw53-26-op/x"])(
    "does not read the page of %s",
    (slug) => {
      expect(parseFlyerPage(flyerPage(slug, TOKEN, DAYS))).toBeNull();
    },
  );

  it("tries the next week with the suffix first, then without it", () => {
    expect(nextSlugs("kw49-26-op-mp-regional")).toEqual(["kw50-26-op-regional", "kw50-26-op"]);
    expect(nextSlugs("kw53-26-op-mp-regional")).toEqual(["kw01-27-op-regional", "kw01-27-op"]);
    expect(nextSlugs("kw52-26-op-mp-regional")).toEqual([
      "kw53-26-op-regional",
      "kw53-26-op",
      "kw01-27-op-regional",
      "kw01-27-op",
    ]);
    expect(nextSlugs("kw50-26-op-regional")).toEqual(["kw51-26-op-regional", "kw51-26-op"]);
    expect(nextSlugs("kw49-26-op-mp")).toEqual(["kw50-26-op"]);
    expect(nextSlugs("kw51-26-vop")).toEqual(["kw52-26-op"]);
  });

  it("reads the week of the regional flyer, and a next week that is not published is no error", async () => {
    const { get, calls } = fakeGet(table(), ORIGIN);
    const out = await fetchAldiSuedOffers(get, "2026-12-28");
    expect(out.status).toBe("ok");
    expect(out.note).toBeUndefined();
    expect(out.week).toEqual(WEEK);
    expect(out.products).toHaveLength(4);
    expect(asked(calls)).toEqual([
      "/",
      "/kw53-26-op-mp-regional/spreads.json",
      "/kw53-26-op-mp-regional/page/1/hotspots_data.json",
      "/kw01-27-op-regional/",
      "/kw01-27-op/",
    ]);
  });

  it.each([
    [["kw01-27-op-regional", "kw01-27-op"], "kw01-27-op-regional"],
    [["kw01-27-op"], "kw01-27-op"],
  ])("takes the preview from %j", async (published, taken) => {
    const out = await fetchAldiSuedOffers(fakeGet(table(published), ORIGIN).get, "2026-12-29");
    expect(out.status).toBe("ok");
    expect(out.products.filter((p) => p.preview).map((p) => p.title)).toEqual([taken]);
  });
});
