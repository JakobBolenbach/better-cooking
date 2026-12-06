// The stored answer of a radius search is covered with the planner in tests/shopPlanSearch.test.ts and with the service in tests/radiusService.test.ts.
import { describe, expect, it } from "vitest";
import { foundRegionsFor, recordRegions, recordSearch, searchKey } from "../src/searchState";

describe("searchKey", () => {
  it("is the place at 2 decimals and the radius", () => {
    expect(searchKey({ lat: 50.9, lng: 6.96 }, 15)).toBe("50.90,6.96,15");
  });
});

describe("found regions (#402)", () => {
  const HOME = { lat: 50.9, lng: 6.96 };
  const e = (id: string, region: string) => ({ id, region });
  it("keeps the regions of a search for the same place and radius, and joins later ones", () => {
    const one = recordRegions(undefined, HOME, 15, { lidl: [e("A", "901")] }, "2026-12-06");
    const two = recordRegions(
      one,
      HOME,
      15,
      { lidl: [e("B", "902"), e("A", "903")], penny: [e("P", "7")] },
      "2026-12-06",
    );
    expect(foundRegionsFor(two, HOME, 15)).toEqual({
      lidl: [e("B", "902"), e("A", "903")],
      penny: [e("P", "7")],
    });
  });
  it("is empty for another place or radius, and a search that follows keeps the regions", () => {
    const kept = recordRegions(undefined, HOME, 15, { lidl: [e("A", "901")] }, "2026-12-06");
    expect(foundRegionsFor(kept, HOME, 10)).toEqual({});
    expect(foundRegionsFor(kept, { lat: 52, lng: 13 }, 15)).toEqual({});
    const after = recordSearch(kept, HOME, 15, [{ id: "lidl", status: "found", incomplete: false }], "2026-12-07");
    expect(foundRegionsFor(after, HOME, 15)).toEqual({ lidl: [e("A", "901")] });
    expect(foundRegionsFor(recordSearch(kept, { lat: 52, lng: 13 }, 15, [], "2026-12-07"), HOME, 15)).toEqual({});
  });
  it("reads no entry that is not a pair of texts", () => {
    const raw = {
      at: searchKey(HOME, 15),
      day: "2026-12-06",
      chains: {},
      regions: { lidl: [{ id: 1 }, e("A", "901"), null], bad: 3 },
    };
    expect(foundRegionsFor(raw, HOME, 15)).toEqual({ lidl: [e("A", "901")] });
  });
});
