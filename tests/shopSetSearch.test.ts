// The search for the best sets of stores has no bound of stores (ADR 0012 D7, amended 21.12.2026): exact while the sets fit the budget (the plans of a maximum up to 4 and up to 8
// candidates are the ones of the full search), a heuristic beyond, deterministic, and it says so when the budget cut it short. Self-written data.
import { describe, expect, it } from "vitest";
import { planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopPlan, ShopStore } from "../src/shopPlan";
import { EXACT_SETS, setCount } from "../src/shopSetSearch";

const TODAY = "2026-12-01";
const HOME = { lat: 51, lng: 7 };

/** A small generator with a fixed seed: the same data on every run. */
function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

function data(stores: number, items: number, seed: number, cover = 0.6) {
  const rnd = rng(seed);
  const shops: ShopStore[] = Array.from({ length: stores }, (_, i) => {
    const at = { lat: 51 + (rnd() - 0.5) * 0.3, lng: 7 + (rnd() - 0.5) * 0.3 };
    return { id: `s${i}`, name: `S${i}`, km: 1 + i, at, stop: { name: `S${i}` } };
  });
  const list: ShopItem[] = Array.from({ length: items }, (_, i) => ({ key: `k${i}`, name: `K${i}` }));
  const prices: PriceRow[] = [];
  for (const it of list)
    for (const s of shops)
      if (rnd() < cover) prices.push({ item: it.key, store: s.id, price: Math.round((0.5 + rnd() * 5) * 100) / 100 });
  return { shops, list, prices };
}

const req = (max: number, extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  home: HOME,
  settings: { maxStores: max, perKm: 0.3, perStoreCost: 0.5, minSaving: 0 },
  ...extra,
});

/** Every store is the cheapest for one item of its own, so each further store pays and a plan with more stores is better up to all of them. */
function ladder(stores: number) {
  const shops: ShopStore[] = Array.from({ length: stores }, (_, i) => ({
    id: `s${i}`,
    name: `S${i}`,
    km: 1,
    at: { lat: 51 + 0.01 * Math.sin(i), lng: 7 + 0.01 * Math.cos(i) },
    stop: { name: `S${i}` },
  }));
  const list: ShopItem[] = shops.map((_, i) => ({ key: `k${i}`, name: `K${i}` }));
  const prices: PriceRow[] = list.flatMap((it, i) =>
    shops.map((s, j): PriceRow => ({ item: it.key, store: s.id, price: i === j ? 1 : 5 })),
  );
  return { shops, list, prices };
}

/** The oracle: every set of k stores as a plan of its own (mode "chosen"), the best one by items left out, then the choice number. */
function bruteForce(d: ReturnType<typeof data>, k: number, base: PlanRequest): ShopPlan | null {
  let best: ShopPlan | null = null;
  const go = (from: number, acc: string[]): void => {
    if (acc.length === k) {
      const plan = planShopping(d.list, d.shops, d.prices, { ...base, mode: "chosen", chosen: acc }).best;
      if (!plan || plan.stores.some((s) => s.nothingToBuy)) return;
      const left = (p: ShopPlan) => p.missing.length;
      if (!best || left(plan) < left(best) || (left(plan) === left(best) && plan.choice < best.choice - 1e-9))
        best = plan;
      return;
    }
    for (let i = from; i < d.shops.length; i++) go(i + 1, [...acc, d.shops[i].id]);
  };
  go(0, []);
  return best;
}

describe("the number of sets", () => {
  it("counts the sets of up to n stores, with stores that are in every set", () => {
    expect(setCount(8, 0, 1, 4)).toBe(162);
    expect(setCount(8, 0, 1, 8)).toBe(255);
    expect(setCount(10, 0, 1, 10)).toBe(1023);
    // two stores in every set: the sets of 2 are one, of 3 are 8 ...
    expect(setCount(8, 2, 2, 4)).toBe(1 + 8 + 28);
    expect(EXACT_SETS).toBeGreaterThanOrEqual(255);
  });
});

describe("up to 4 stores of up to 8 candidates: the same plan as the full search", () => {
  for (const [seed, stores, items] of [
    [1, 8, 6],
    [2, 7, 9],
    [3, 8, 12],
  ] as const) {
    it(`finds the best plan of every store count (seed ${seed})`, () => {
      const d = data(stores, items, seed);
      const r = planShopping(d.list, d.shops, d.prices, req(4));
      expect(r.cut).toBe(false);
      r.byStoreCount.forEach((plan, i) => {
        const oracle = bruteForce(d, i + 1, req(4));
        expect(plan?.choice).toBe(oracle?.choice);
        expect(plan?.missing.length).toBe(oracle?.missing.length);
      });
    });
  }
});

describe("beyond the exact search", () => {
  it("a maximum of 6 with 10 candidates gives a plan for every number of stores up to 6, quickly", () => {
    const d = ladder(10);
    const t0 = performance.now();
    const r = planShopping(d.list, d.shops, d.prices, req(6));
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(setCount(10, 0, 1, 6)).toBeGreaterThan(EXACT_SETS);
    expect(r.byStoreCount).toHaveLength(6);
    expect(r.byStoreCount.every((p) => p !== null)).toBe(true);
    r.byStoreCount.forEach((p, i) => expect(p?.stores).toHaveLength(i + 1));
    expect(r.cut).toBe(false);
  });

  it("keeps a stored maximum of 7 and gives plans up to 7 stores", () => {
    const d = ladder(10);
    const r = planShopping(d.list, d.shops, d.prices, req(7));
    expect(r.byStoreCount).toHaveLength(7);
    expect(r.byStoreCount[6]?.stores).toHaveLength(7);
  });

  it("a maximum above the number of candidates means no limit", () => {
    const d = ladder(10);
    const r = planShopping(d.list, d.shops, d.prices, req(400));
    expect(r.candidates).toBe(10);
    const all = planShopping(d.list, d.shops, d.prices, req(10));
    expect(r.best?.total).toBe(all.best?.total);
    expect(r.byStoreCount.length).toBe(10);
  });

  it("is the same on every run", () => {
    const d = data(14, 25, 9);
    const a = planShopping(d.list, d.shops, d.prices, req(8));
    const b = planShopping(d.list, d.shops, d.prices, req(8));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it("is close to the full search: the best plan of 2 and 3 stores is the same, the others within a few percent", () => {
    const d = data(11, 30, 5);
    const r = planShopping(d.list, d.shops, d.prices, req(5));
    expect(setCount(11, 0, 1, 5)).toBeGreaterThan(EXACT_SETS);
    for (const k of [1, 2]) expect(r.byStoreCount[k - 1]?.choice).toBe(bruteForce(d, k, req(5))?.choice);
    for (const k of [3, 4, 5]) {
      const plan = r.byStoreCount[k - 1];
      const oracle = bruteForce(d, k, req(5));
      expect(plan?.missing.length).toBe(oracle?.missing.length);
      expect((plan?.choice ?? Infinity) / (oracle?.choice ?? 1)).toBeLessThan(1.1);
    }
  });
});

describe("the line that says the search was cut short", () => {
  it("is not set when everything was tried", () => {
    const d = ladder(6);
    expect(planShopping(d.list, d.shops, d.prices, req(6)).cut).toBe(false);
    const e = ladder(25);
    expect(planShopping(e.list, e.shops, e.prices, req(3)).cut).toBe(false);
  });

  it("is set when the budget of plans ended the search before all store counts were tried", () => {
    const d = ladder(40);
    const t0 = performance.now();
    const r = planShopping(d.list, d.shops, d.prices, req(40));
    expect(performance.now() - t0).toBeLessThan(5000);
    expect(r.cut).toBe(true);
    // what was found is a real plan: the best of the store counts tried
    expect(r.best).not.toBeNull();
    expect(r.byStoreCount.some((p) => p === null)).toBe(true);
  });
});
