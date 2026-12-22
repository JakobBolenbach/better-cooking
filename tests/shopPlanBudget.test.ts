// The work of a whole plan run is bounded (#611, src/shopStopChoice.ts `PLAN_EVALUATIONS`): 8 chains with 10 stops each on a ring around home, up to 4 stores, through planShopping.
import { describe, expect, it, vi } from "vitest";
import { planShopping } from "../src/shopPlan";
import { planSearches, runPlans } from "../src/shopPlanChoice";
import type { PlanInput } from "../src/shopPlanItems";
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

describe("the work of the page: the plan and the plan without the choices by hand (#690)", () => {
  // 8 candidates with 10 stops each, 40 items, up to 4 stores, two items chosen by hand at two chains.
  const many: ShopItem[] = Array.from({ length: 40 }, (_, i) => ({
    key: `x${i}`,
    name: `X ${i}`,
    ...(i === 3 ? { pin: "Chain 6" } : i === 9 ? { pin: "Chain 7" } : {}),
  }));
  const rows: PriceRow[] = many.flatMap((it, i) =>
    Array.from({ length: 6 }, (_, c): PriceRow => ({
      item: it.key,
      store: `c${c}`,
      price: c === i % 6 ? 1 : 2 + c / 10,
    })),
  );
  const input = (items: ShopItem[]): PlanInput => ({
    items,
    stores: Array.from({ length: 8 }, (_, c) => ring(c)),
    prices: rows,
    choices: [],
    fetched: {},
    home: HOME,
  });
  const req = { today: "2026-12-14", mode: "atMost" as const, settings: { maxStores: 4 } };
  const evaluated = (): number =>
    vi.mocked(choice.chooseStops).mock.results.reduce((t, r) => t + (r.type === "return" ? r.value.evaluated : 0), 0);

  it("runs the second plan on the budget of the first: no second PLAN_EVALUATIONS", () => {
    const spy = vi.mocked(choice.chooseStops);
    spy.mockClear();
    const t0 = performance.now();
    const both = runPlans(input(many), req, true);
    const ms = performance.now() - t0;
    expect(both.without?.best).toBeTruthy();
    const total = evaluated();
    // one budget for both runs, the sets after it is spent get their minimum each (plus one round of bound checks)
    const bound = choice.PLAN_EVALUATIONS + spy.mock.calls.length * (choice.MIN_EVALUATIONS + 8 * 10 * 4);
    expect(total, `${total} evaluations in ${spy.mock.calls.length} sets, ${ms.toFixed(0)} ms`).toBeLessThanOrEqual(
      bound,
    );
    expect(ms).toBeLessThan(8000);
  });
  it("says the comparison run was cut when its stop choice capped or not every combination was checked, and not otherwise (#691)", () => {
    // exact and within the cap: even a spent budget (each set gets its minimum) says nothing
    expect(runPlans(input(many), req, true).cut).toBeUndefined();
    expect(runPlans(input(many), req, true, 0).cut).toBeUndefined();
    // 8 chains, each cheapest for one item, up to 8 stores, one item chosen by hand: the stop choice reaches its cap in the search
    const eight: ShopItem[] = Array.from({ length: 8 }, (_, i) => ({
      key: `y${i}`,
      name: `Y ${i}`,
      ...(i === 0 ? { pin: "Chain 7" } : {}),
    }));
    const prices8: PriceRow[] = eight.flatMap((it, i) =>
      Array.from({ length: 8 }, (_, c): PriceRow => ({
        item: it.key,
        store: `c${c}`,
        price: c === i ? 1 : 2 + c / 10,
      })),
    );
    const wide = runPlans({ ...input(eight), prices: prices8 }, { ...req, settings: { maxStores: 8 } }, true);
    expect(wide.without?.best).toBeTruthy();
    expect(wide.cut).toBe(true);
  });
  it("shares the budget between the two searches and does not change it with a pick of a variant", () => {
    const pick = planSearches(input(many), req, true);
    const a = JSON.stringify(pick(2));
    pick(3);
    expect(JSON.stringify(pick(2))).toBe(a);
  });
  it("makes no second run without a choice by hand or when the page does not ask for it", () => {
    const plain = many.map((it) => ({ key: it.key, name: it.name }));
    expect(runPlans(input(plain), req, true).without).toBeUndefined();
    expect(runPlans(input(many), req, false).without).toBeUndefined();
  });
});
