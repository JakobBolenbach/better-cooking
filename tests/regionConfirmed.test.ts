// The markets whose region a search read in this session (#238): valid for the week of the reading, for that very region and next region.
import { describe, expect, it } from "vitest";
import type { Market } from "../src/chains/types";
import { RegionConfirmations } from "../src/regionConfirmed";

const market = (over: Partial<Market> = {}): Market => ({
  chain: "penny",
  id: "100001",
  label: "Penny Weg 1, 50667 Köln",
  region: "12A-03-45",
  ...over,
});

describe("RegionConfirmations", () => {
  it("knows a market read in the same week, not a changed region or next region", () => {
    const c = new RegionConfirmations();
    c.mark(market({ nextRegion: "12A-04-45" }), "2026-12-02");
    expect(c.has(market({ nextRegion: "12A-04-45" }), "2026-12-06")).toBe(true);
    expect(c.has(market(), "2026-12-02")).toBe(false);
    expect(c.has(market({ nextRegion: "12A-04-45", region: "99Z-00-00" }), "2026-12-02")).toBe(false);
    expect(c.has(market({ chain: "kaufland" }), "2026-12-02")).toBe(false);
  });
  it("the week change ends it", () => {
    const c = new RegionConfirmations();
    c.mark(market(), "2026-12-02");
    expect(c.has(market(), "2026-12-07")).toBe(false);
  });
  it("a market without a region is never confirmed", () => {
    const c = new RegionConfirmations();
    c.mark(market({ region: undefined }), "2026-12-02");
    expect(c.has(market({ region: undefined }), "2026-12-02")).toBe(false);
  });
});
