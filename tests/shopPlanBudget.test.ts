// The work of a whole plan run is bounded (#611, src/shopStopChoice.ts `PLAN_EVALUATIONS`): 8 chains with 10 stops each on a ring around home, up to 4 stores, through planShopping.
import { describe, expect, it, vi } from "vitest";
import { planShopping } from "../src/shopPlan";
import type { PriceRow, ShopItem, ShopStore } from "../src/shopPlan";
import { tourOf, type Tour } from "../src/shopTour";
import * as choice from "../src/shopStopChoice";

vi.mock("../src/shopStopChoice", async (original) => {
  const m = await original<typeof import("../src/shopStopChoice")>();
  return { ...m, chooseStops: vi.fn(m.chooseStops) };
});

const HOME = { lat: 51, lng: 7 };
const ring = (c: number): ShopStore => {
  const stops = Array.from({ length: 10 }, (_, n) => {
    const a = ((n + c / 8) / 10) * 2 * Math.PI;
    return { at: { lat: 51 + 0.1 * Math.sin(a), lng: 7 + 0.1 * Math.cos(a) }, stop: { name: `s${c}-${n}` } };
  });
  return { id: `c${c}`, name: `Chain ${c}`, at: stops[0].at, stop: stops[0].stop, stops };
};
const items: ShopItem[] = Array.from({ length: 8 }, (_, i) => ({ key: `item${i}`, name: `Item ${i}` }));
// every chain is cheapest for one item, so many sets are worth building
const prices: PriceRow[] = items.flatMap((it, i) =>
  Array.from({ length: 8 }, (_, c): PriceRow => ({ item: it.key, store: `c${c}`, price: c === i ? 1 : 2 + c / 10 })),
);

describe("the work of a plan run", () => {
  it("stays under the budget of the plan run for 8 chains with 10 stops on a ring and up to 4 stores", () => {
    const spy = vi.mocked(choice.chooseStops);
    spy.mockClear();
    const t0 = performance.now();
    const result = planShopping(
      items,
      Array.from({ length: 8 }, (_, c) => ring(c)),
      prices,
      {
        today: "2026-12-14",
        mode: "atMost",
        home: HOME,
        settings: { maxStores: 4 },
      },
    );
    const ms = performance.now() - t0;
    const total = spy.mock.results.reduce((t, r) => t + (r.type === "return" ? r.value.evaluated : 0), 0);
    expect(result.byStoreCount).toHaveLength(4);
    expect(spy.mock.calls.length).toBeGreaterThan(20);
    // the sets after the budget is spent get at most their minimum each (plus one round of bound checks)
    const bound = choice.PLAN_EVALUATIONS + spy.mock.calls.length * (choice.MIN_EVALUATIONS + 8 * 10 * 4);
    expect(total, `${total} evaluations in ${spy.mock.calls.length} sets, ${ms.toFixed(0)} ms`).toBeLessThanOrEqual(
      bound,
    );
    expect(ms).toBeLessThan(5000); // a loose upper bound; the count above is the real check
  });
  it("gives a set that finds the budget spent its minimum and still a stop per chain, and takes what it used from the budget", () => {
    const stores = Array.from({ length: 6 }, (_, c) => ring(c));
    const budget = { left: 0 };
    const t = tourOf({ home: HOME, stores, cache: new Map<string, Tour>(), budget }, [0, 1, 2, 3, 4, 5]);
    expect(t.picks?.size).toBe(6);
    expect(-budget.left).toBeGreaterThan(0);
    expect(-budget.left).toBeLessThanOrEqual(choice.MIN_EVALUATIONS + 6 * 10 * 6);
  });
});
