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
  it("is kept on the device: a new object reads what the old one stored, a changed region still is not trusted", () => {
    let kept: unknown;
    const store = { load: () => kept, save: (v: unknown) => void (kept = v) };
    const a = new RegionConfirmations(store);
    a.mark(market(), "2026-12-02");
    a.markGone(market({ id: "200002" }), "2026-12-02");
    const b = new RegionConfirmations(store);
    expect(b.has(market(), "2026-12-04")).toBe(true);
    expect(b.has(market({ region: "99Z-00-00" }), "2026-12-04")).toBe(false);
    expect(b.isGone(market({ id: "200002" }), "2026-12-02")).toBe(true);
    expect(b.isGone(market({ id: "200002" }), "2026-12-03")).toBe(false);
  });
  it("drops entries older than two weeks when it saves, and survives a store that throws or holds garbage", () => {
    let kept: unknown;
    const a = new RegionConfirmations({ load: () => kept, save: (v) => void (kept = v) });
    a.mark(market({ id: "1" }), "2026-11-02");
    a.mark(market({ id: "2" }), "2026-12-02");
    const b = new RegionConfirmations({ load: () => kept, save: () => undefined });
    expect(b.has(market({ id: "1" }), "2026-11-02")).toBe(false);
    expect(b.has(market({ id: "2" }), "2026-12-02")).toBe(true);
    const broken = new RegionConfirmations({
      load: () => ({
        seen: "x",
        gone: [
          [1, 2],
          ["k", "nodate"],
        ],
      }),
      save: () => {
        throw new Error("full");
      },
    });
    expect(() => broken.mark(market(), "2026-12-02")).not.toThrow();
    expect(broken.has(market(), "2026-12-02")).toBe(true);
    expect(
      () =>
        new RegionConfirmations({
          load: () => {
            throw new Error("x");
          },
          save: () => undefined,
        }),
    ).not.toThrow();
  });
});
