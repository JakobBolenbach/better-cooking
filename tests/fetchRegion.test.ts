// A Penny region is accepted only from the market list (#238, #289): when it is looked up again, what is used, and when it is trusted.
import { describe, expect, it } from "vitest";
import { penny } from "../src/chains/penny";
import { FetchFailure, type Market } from "../src/chains/types";
import { needsRegionCheck, zipOfLabel } from "../src/fetchPlan";
import { checkRegion, regionTrusted } from "../src/fetchRegion";
import type { PriceCatalog } from "../src/priceCatalog";
import { fakeGet } from "./chains/fakeGet";
import { marketList } from "./chains/pennyFixtures";

const LIST = marketList([
  { id: "100001", street: "Weg 1", zip: "50667", city: "Köln", region: "12A-03-45", nextRegion: "12A-04-45" },
  { id: "100002", street: "Weg 2", zip: "50667", city: "Köln", region: "99Z-02-02" },
]);
const ORIGIN = "https://www.penny.de";
const stored = (over: Partial<Market> = {}): Market => ({
  chain: "penny",
  id: "100001",
  label: "Penny Weg 1, Weg 1, 50667 Köln",
  region: "12A-03-45",
  ...over,
});
const note = (header: Partial<PriceCatalog["header"]>): PriceCatalog => ({
  header: { chain: "penny", market: "100001", region: "12A-03-45", sources: [], misses: [], ...header },
  offers: [],
  regular: [],
});

describe("zipOfLabel", () => {
  it("reads the postcode before the town at the end of the label", () => {
    expect(zipOfLabel("Penny Weg 1, Weg 1, 50667 Köln")).toBe("50667");
    expect(zipOfLabel("Penny, Weg 1")).toBeUndefined();
    expect(zipOfLabel("Penny 12345, Köln")).toBeUndefined();
  });
});

describe("regionTrusted", () => {
  const TODAY = "2026-12-02"; // Wednesday
  it("only a fetch that worked for this market and region", () => {
    const ok = note({ fetched: "2026-12-01", attempt: { day: "2026-12-01", result: "ok" } });
    expect(regionTrusted(ok, stored(), TODAY)).toBe(true);
    expect(regionTrusted(note({ fetched: "2026-12-01" }), stored(), TODAY)).toBe(true);
    expect(regionTrusted(undefined, stored(), TODAY)).toBe(false);
    expect(regionTrusted(note({}), stored(), TODAY)).toBe(false);
    expect(regionTrusted(note({ fetched: "2026-12-01" }), stored({ region: "12A-99-99" }), TODAY)).toBe(false);
    expect(regionTrusted(note({ fetched: "2026-12-01" }), stored({ id: "100002" }), TODAY)).toBe(false);
    const failed = note({ fetched: "2026-12-01", attempt: { day: "2026-12-02", result: "changed" } });
    expect(regionTrusted(failed, stored(), TODAY)).toBe(false);
  });
  it("a fetch of an earlier week proves nothing: the market may have moved to its next region", () => {
    const old = note({ fetched: "2026-11-27", attempt: { day: "2026-11-27", result: "ok" } });
    expect(regionTrusted(old, stored(), TODAY)).toBe(false);
    expect(regionTrusted(old, stored({ nextRegion: "12A-04-45" }), TODAY)).toBe(false);
    // Sunday of the fetch week still counts, the Monday after does not.
    const sunday = note({ fetched: "2026-12-06" });
    expect(regionTrusted(sunday, stored({ nextRegion: "12A-04-45" }), "2026-12-06")).toBe(true);
    expect(regionTrusted(sunday, stored({ nextRegion: "12A-04-45" }), "2026-12-07")).toBe(false);
  });
  it("only Penny is looked up", () => {
    expect(needsRegionCheck(penny)).toBe(true);
  });
});

describe("checkRegion", () => {
  it("the same region and next region: same", async () => {
    const { get } = fakeGet({ "/.rest/market": LIST }, ORIGIN);
    const r = await checkRegion(penny, stored({ nextRegion: "12A-04-45" }), get);
    expect(r.kind).toBe("same");
  });
  it("another region in the list: the list's region and next region are used", async () => {
    const { get } = fakeGet({ "/.rest/market": LIST }, ORIGIN);
    const r = await checkRegion(penny, stored({ region: "00X-00-00" }), get);
    expect(r).toMatchObject({
      kind: "changed",
      market: { id: "100001", region: "12A-03-45", nextRegion: "12A-04-45" },
    });
  });
  it("a typed region for a market that moved on loses the old next region", async () => {
    const { get } = fakeGet({ "/.rest/market": LIST }, ORIGIN);
    const r = await checkRegion(penny, stored({ id: "100002", region: "99Z-02-02", nextRegion: "1A" }), get);
    expect(r.kind).toBe("changed");
    expect(r.kind === "changed" && r.market.nextRegion).toBeUndefined();
  });
  it("a market that is not in the list is unknown", async () => {
    const { get } = fakeGet({ "/.rest/market": LIST }, ORIGIN);
    expect((await checkRegion(penny, stored({ id: "555555" }), get)).kind).toBe("unknown");
  });
  it("the market is found by its id in the whole list, whatever postcode the label has and however many markets share the area", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      id: String(200000 + i),
      street: `Weg ${i}`,
      zip: "50667",
      city: "Köln",
      region: "12A-03-45",
    }));
    const far = {
      id: "300001",
      street: "Weg 5",
      zip: "27777",
      city: "Ganderkesee",
      region: "77B-01-01",
      nextRegion: "77B-02-01",
    };
    const { get } = fakeGet({ "/.rest/market": marketList([...many, far]) }, ORIGIN);
    const typed = stored({
      id: "300001",
      region: "77B-01-01",
      nextRegion: "77B-02-01",
      label: "Penny Weg 5, 50668 Köln",
    });
    expect((await checkRegion(penny, typed, get)).kind).toBe("same");
    const moved = stored({ id: "300001", region: "00X-00-00", label: "Penny Weg 5, 50667 Köln" });
    expect(await checkRegion(penny, moved, get)).toMatchObject({ kind: "changed", market: { region: "77B-01-01" } });
    const dense = stored({ id: "200029", region: "12A-03-45", label: "Penny Weg 29, 50667 Köln" });
    expect((await checkRegion(penny, dense, get)).kind).toBe("same");
  });
  it("a label without a postcode is its own kind (not 'not found'), and nothing is asked", async () => {
    const { get, calls } = fakeGet({ "/.rest/market": LIST }, ORIGIN);
    expect((await checkRegion(penny, stored({ label: "Penny Weg 1" }), get)).kind).toBe("noPostcode");
    expect(calls).toEqual([]);
  });
  it("a chain without a market list has nothing to check against: the market is used as it is (not 'no postcode')", async () => {
    const { get, calls } = fakeGet({}, ORIGIN);
    const noList = { ...penny, findMarkets: undefined } as unknown as typeof penny;
    const market = stored({ label: "Somewhere" });
    expect(await checkRegion(noList, market, get)).toEqual({ kind: "same", market });
    expect(calls).toEqual([]);
  });
  it("a refusal is thrown to the caller", async () => {
    const { get } = fakeGet({ "/.rest/market": new FetchFailure("blocked", "no") }, ORIGIN);
    await expect(checkRegion(penny, stored(), get)).rejects.toBeInstanceOf(FetchFailure);
  });
});
