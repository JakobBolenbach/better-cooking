// A run that holds only next week's rows, or the week before the one of a fresh note, never replaces fresh offers (#307, src/fetchMerge.ts).
import { describe, expect, it } from "vitest";
import { many, outcome, read, run, TODAY, WEEK, write } from "./fetchMergeHelpers";

describe("a run that holds only next week's rows", () => {
  const first = write("", run({ offers: outcome({ products: many(6), week: WEEK }) })).text;
  const NEXT = { from: "2026-12-07", until: "2026-12-12" };
  const only = (today: string) =>
    run({
      today,
      stamp: `${today}T09:00`,
      offers: outcome({
        status: "partial",
        previewOnly: true,
        note: "already next week's",
        week: NEXT,
        products: many(3).map((p) => ({ ...p, id: `n${p.id}`, from: NEXT.from, until: NEXT.until, preview: true })),
      }),
    });
  it("keeps the fresh offers of this week and their header", () => {
    const c = read(write(first, only("2026-12-05")).text);
    expect(c.offers.map((o) => o.id)).toEqual(read(first).offers.map((o) => o.id));
    expect(c.header).toMatchObject({ fetched: `${TODAY}T14:05`, week: WEEK });
  });
  it("replaces them when they are no longer fresh", () => {
    const c = read(write(first, only("2026-12-09")).text);
    expect(c.offers).toHaveLength(3);
    expect(c.header.week).toEqual(NEXT);
  });
});

describe("a run that holds last week's flyer", () => {
  const first = write("", run({ offers: outcome({ products: many(6), week: WEEK }) })).text;
  const LAST = { from: "2026-11-23", until: "2026-11-28" };
  const stale = (today: string) =>
    run({
      today,
      stamp: `${today}T09:00`,
      offers: outcome({
        status: "partial",
        note: "last week's flyer",
        week: LAST,
        products: many(3).map((p) => ({ ...p, id: `l${p.id}`, from: LAST.from, until: LAST.until })),
      }),
    });
  it("keeps the fresh offers of this week (a CDN edge with the old flyer on the second tap)", () => {
    const c = read(write(first, stale("2026-12-03")).text);
    expect(c.offers.map((o) => o.id)).toEqual(read(first).offers.map((o) => o.id));
    expect(c.header).toMatchObject({ fetched: `${TODAY}T14:05`, week: WEEK });
  });
});
