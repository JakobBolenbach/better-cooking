// What a chain tells the bar with its requests (`GetOptions.ahead`, issue #393): Penny knows its tile pages after the first page, Aldi Süd its hotspot files after
// spreads.json. The hints must add up to the requests that really follow, or the bar would show a made-up total.
import { describe, expect, it } from "vitest";
import { fetchAldiSuedOffers } from "../../src/chains/aldiSued";
import { fetchPennyOffers } from "../../src/chains/penny";
import { countRequest, NO_REQUESTS, type RequestCount } from "../../src/fetchCounts";
import { fakeGet } from "./fakeGet";
import { ORIGIN as SUED } from "../../src/chains/aldiSuedData";
import { LACHS, runTable, WEEK49_ALL, WEEK49_FOOD, PREVIEW_ROWS } from "./aldiSuedFixtures";
import { MARKET, normalTable, ORIGIN, TODAY } from "./pennyRun";

/** The count of the bar after each request of a run, as the guarded fetch would tell it (each request is sent, then done). */
function counts(calls: { options?: { ahead?: number; open?: true } }[]): RequestCount[] {
  const seen: RequestCount[] = [];
  let c = NO_REQUESTS;
  for (const call of calls) {
    c = countRequest(c, { phase: "sent", ahead: call.options?.ahead, open: call.options?.open });
    c = countRequest(c, { phase: "done", ms: 100 });
    seen.push(c);
  }
  return seen;
}

describe("Penny", () => {
  it("knows its total after the first page: the tile pages and next week's page", async () => {
    const fake = fakeGet(normalTable(), ORIGIN);
    await fetchPennyOffers(MARKET, fake.get, TODAY);
    const seen = counts(fake.calls);
    expect(fake.calls).toHaveLength(5);
    // after the offers page the total is not known; from the first tile page on it is, and it is right
    expect(seen[0].total).toBeUndefined();
    expect(seen.slice(1).map((c) => c.total)).toEqual([5, 5, 5, 5]);
    expect(seen.slice(1).some((c) => c.open)).toBe(false);
    expect(seen.at(-1)).toMatchObject({ sent: 5, done: 5, total: 5 });
  });

  it("does not count next week's page when the market moves to another region", async () => {
    const fake = fakeGet(normalTable(), ORIGIN);
    await fetchPennyOffers({ ...MARKET, nextRegion: "AB" }, fake.get, TODAY);
    const seen = counts(fake.calls);
    expect(fake.calls).toHaveLength(4);
    expect(seen.at(-1)?.total).toBe(4);
  });
});

describe("Aldi Süd", () => {
  it("knows the hotspot files after spreads.json, and says that next week's pages are not counted", async () => {
    const fake = fakeGet(runTable(["1", "2-3"], [WEEK49_ALL, [LACHS]]), SUED);
    await fetchAldiSuedOffers(fake.get, "2026-12-02");
    const hotspots = fake.calls.filter((c) => c.url.includes("hotspots_data"));
    expect(hotspots.map((c) => c.options?.ahead)).toEqual([1, 0]);
    expect(hotspots.every((c) => c.options?.open === true)).toBe(true);
    const seen = counts(fake.calls);
    // the page and spreads.json come before the hint; the files then name the two files, and that more follows
    expect(seen[1].total).toBeUndefined();
    expect(seen[2]).toMatchObject({ total: 4, open: true });
  });

  it("is sure only of the probe files of next week's flyer until a priced product is seen, and does not promise more", async () => {
    const table = runTable(["1", "2", "3", "4", "5", "6"], [WEEK49_FOOD], {
      ranges: ["1", "2", "3", "4", "5", "6"],
      perRange: [PREVIEW_ROWS],
    });
    const fake = fakeGet(table, SUED);
    await fetchAldiSuedOffers(fake.get, "2026-12-02");
    const next = fake.calls.filter((c) => c.url.includes("kw50") && c.url.includes("hotspots_data"));
    expect(next.length).toBeGreaterThan(0);
    // while no priced product was seen the files after the probe are not sure (`open`); no hint is larger than the files that exist
    for (const c of next) expect(c.options?.ahead).toBeLessThanOrEqual(5);
    expect(next[0].options?.open).toBe(true);
  });
});
