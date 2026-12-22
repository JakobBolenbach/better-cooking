// The search for the best sets of stores has no bound of stores (ADR 0012 D7, amended 21.12.2026): exact while the sets fit the budget (the plans of a maximum up to 4 and up to 8
// candidates are the ones of the full search), a heuristic beyond, deterministic, and it says so when the budget cut it short. Self-written data.
import { describe, expect, it } from "vitest";
import { planSearch, planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopPlan, ShopStore } from "../src/shopPlan";
import { SET_BUDGET, setCount } from "../src/shopSetSearch";
import { variantList } from "../src/shopVariants";

const TODAY = "2026-12-01";
const HOME = { lat: 51, lng: 7 };

/** A small generator with a fixed seed: the same data on every run. */
function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

/** `stops` above 1: each chain has that many stops on a ring around home (the stop choice then works on tours of several chains). */
function data(stores: number, items: number, seed: number, cover = 0.6, stops = 1) {
  const rnd = rng(seed);
  const shops: ShopStore[] = Array.from({ length: stores }, (_, i) => {
    const at = { lat: 51 + (rnd() - 0.5) * 0.3, lng: 7 + (rnd() - 0.5) * 0.3 };
    if (stops <= 1) return { id: `s${i}`, name: `S${i}`, km: 1 + i, at, stop: { name: `S${i}` } };
    const ring = Array.from({ length: stops }, (_, n) => {
      const a = ((n + i / stores) / stops) * 2 * Math.PI;
      return { at: { lat: 51 + 0.08 * Math.sin(a), lng: 7 + 0.08 * Math.cos(a) }, stop: { name: `S${i}-${n}` } };
    });
    return { id: `s${i}`, name: `S${i}`, km: 1 + i, at: ring[0].at, stop: ring[0].stop, stops: ring };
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
  it("counts the sets of exactly k stores, with stores that are in every set", () => {
    expect(setCount(8, 0, 4)).toBe(70);
    expect(setCount(10, 0, 5)).toBe(252);
    expect(setCount(8, 2, 2)).toBe(1);
    expect(setCount(8, 2, 3)).toBe(8);
    expect(setCount(8, 2, 1)).toBe(0);
    expect(setCount(3, 0, 5)).toBe(0);
  });
  it("lets every number of stores up to 8 for 8 candidates be searched exactly (255 sets)", () => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, k) => t + setCount(8, 0, k), 0);
    expect(all).toBe(255);
    expect(SET_BUDGET).toBeGreaterThanOrEqual(255);
  });
});

describe("up to 4 stores of up to 8 candidates: the same plan as the full search", () => {
  // 65 seeded cases (the last 15 with chains of several stops), maximum 1 to 4, with and without a place: every store count and the variants the page shows against an oracle that builds every set.
  const oracles = (d: ReturnType<typeof data>, base: PlanRequest) => [1, 2, 3, 4].map((k) => bruteForce(d, k, base));
  for (let seed = 1; seed <= 65; seed++) {
    // cases 51 to 65: chains with 3 stops each on a ring, always with a place: the tours are chosen together (src/shopStopChoice.ts)
    const ring = seed > 50;
    it(`case ${seed}${ring ? " (chains with several stops)" : ""}`, () => {
      const rnd = rng(seed * 7919);
      const d = data(
        2 + Math.floor(rnd() * (ring ? 5 : 7)),
        3 + Math.floor(rnd() * 10),
        seed,
        0.4 + rnd() * 0.4,
        ring ? 3 : 1,
      );
      // even cases with a place (tours), odd ones without
      const home = ring || seed % 2 === 0 ? {} : { home: undefined };
      const base = req(4, home);
      const oracle = oracles(d, base);
      for (const max of [1, 2, 3, 4]) {
        const r = planShopping(d.list, d.shops, d.prices, req(max, home));
        expect(r.cut).toBe(false);
        expect(r.capped).toBe(false);
        r.byStoreCount.forEach((plan, i) => {
          expect(plan?.choice).toBe(oracle[i]?.choice);
          expect(plan?.stores.map((s) => s.id).sort()).toEqual(oracle[i]?.stores.map((s) => s.id).sort());
        });
        const want = variantList(oracle.slice(0, max));
        expect(variantList(r.byStoreCount).map((v) => [v.stores, v.plan.total])).toEqual(
          want.map((v) => [v.stores, v.plan.total]),
        );
      }
    });
  }
});

describe("beyond the exact search", () => {
  it("a maximum of 6 with 14 candidates gives a plan for every number of stores up to 6, quickly, and says it was not all checked", () => {
    const d = ladder(14);
    const t0 = performance.now();
    const r = planShopping(d.list, d.shops, d.prices, req(6));
    expect(performance.now() - t0).toBeLessThan(2000);
    const sets = [1, 2, 3, 4, 5, 6].reduce((t, k) => t + setCount(14, 0, k), 0);
    expect(sets).toBeGreaterThan(SET_BUDGET);
    expect(r.byStoreCount).toHaveLength(6);
    expect(r.byStoreCount.every((p) => p !== null)).toBe(true);
    r.byStoreCount.forEach((p, i) => expect(p?.stores).toHaveLength(i + 1));
    expect(r.cut).toBe(true);
  });

  it("keeps a stored maximum of 7 and gives plans up to 7 stores", () => {
    const d = ladder(14);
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

  it("is close to the full search: the stores of 1 to 3 are searched exactly, the others within 10 percent", () => {
    const d = data(12, 25, 5);
    const r = planShopping(d.list, d.shops, d.prices, req(5));
    for (const k of [1, 2, 3]) expect(r.byStoreCount[k - 1]?.choice).toBe(bruteForce(d, k, req(5))?.choice);
    for (const k of [4, 5]) {
      const plan = r.byStoreCount[k - 1];
      const oracle = bruteForce(d, k, req(5));
      expect(plan?.missing.length).toBe(oracle?.missing.length);
      expect((plan?.choice ?? Infinity) / (oracle?.choice ?? 1)).toBeLessThan(1.1);
    }
  }, 30000);
});

describe("the search apart from the variant shown", () => {
  it("a pick of another variant takes the plans of the same search and does not search again", () => {
    const d = ladder(6);
    const pick = planSearch(d.list, d.shops, d.prices, req(6));
    const two = pick(2);
    const three = pick(3);
    expect(three.byStoreCount).toBe(two.byStoreCount);
    expect(two.best?.stores).toHaveLength(2);
    expect(three.best?.stores).toHaveLength(3);
    expect(planShopping(d.list, d.shops, d.prices, req(6, { storeCount: 3 })).best?.total).toBe(three.best?.total);
  });
});

/** 8 chains with 10 stops each on a ring around home, and 8 items each cheapest at one chain: the evaluations of the stop choice run out. */
function ringChains() {
  const ring = (c: number): ShopStore => {
    const stops = Array.from({ length: 10 }, (_, n) => {
      const a = ((n + c / 8) / 10) * 2 * Math.PI;
      return { at: { lat: 51 + 0.1 * Math.sin(a), lng: 7 + 0.1 * Math.cos(a) }, stop: { name: `s${c}-${n}` } };
    });
    return { id: `c${c}`, name: `C${c}`, at: stops[0].at, stop: stops[0].stop, stops };
  };
  const items: ShopItem[] = Array.from({ length: 8 }, (_, i) => ({ key: `k${i}`, name: `K${i}` }));
  const prices: PriceRow[] = items.flatMap((it, i) =>
    Array.from({ length: 8 }, (_, c): PriceRow => ({ item: it.key, store: `c${c}`, price: c === i ? 1 : 2 + c / 10 })),
  );
  return { items, stores: Array.from({ length: 8 }, (_, c) => ring(c)), prices };
}

describe("a pick of a variant has no side effects", () => {
  it("shows the same plan and hints for a variant whether another was looked at first or not", () => {
    const d = ringChains();
    const make = () => planSearch(d.items, d.stores, d.prices, req(8));
    // A: pick(2) directly; B: pick(3) first, then pick(2); the other way round for 3
    const direct2 = make()(2);
    const b = make();
    b(3);
    const after3 = b(2);
    expect(JSON.stringify(after3)).toBe(JSON.stringify(direct2));
    const c = make();
    c(2);
    expect(JSON.stringify(c(3))).toBe(JSON.stringify(make()(3)));
    // the evaluations of the stop choice ran out in the search; each pick starts from the state it left
    expect(direct2.capped).toBe(true);
  });
});

describe("the two signals of a search that was not exact", () => {
  it("`cut` (the page says it) is not set while every shown number of stores was searched exactly", () => {
    const d = ladder(6);
    expect(planShopping(d.list, d.shops, d.prices, req(6)).cut).toBe(false);
    const e = ladder(25);
    expect(planShopping(e.list, e.shops, e.prices, req(2)).cut).toBe(false);
  });

  it("`cut` is set when a plan the page shows is the heuristic's", () => {
    const d = ladder(25);
    expect(planShopping(d.list, d.shops, d.prices, req(3)).cut).toBe(true);
  });

  it("`cut` is set when the budget ended the search, and what was found is a real plan", () => {
    const d = ladder(40);
    const t0 = performance.now();
    const r = planShopping(d.list, d.shops, d.prices, req(40));
    expect(performance.now() - t0).toBeLessThan(5000);
    expect(r.cut).toBe(true);
    expect(r.best).not.toBeNull();
    expect(r.byStoreCount.some((p) => p === null)).toBe(true);
  });

  it("keeps the best plan found for the number of stores the budget ended in, and no number of stores before it is left out", () => {
    const d = ladder(40);
    const r = planShopping(d.list, d.shops, d.prices, req(40));
    // 40 stores: 40 sets of 1 and 780 of 2 fit the budget, the 9880 sets of 3 do not: the budget ends in the middle of that level
    expect(r.byStoreCount.map((p) => p?.stores.length ?? 0).slice(0, 5)).toEqual([1, 2, 3, 0, 0]);
    expect(r.cut).toBe(true);
  });

  it("`capped` (the stop choice reached its cap) is kept in the result and does not make `cut`", () => {
    const d = ringChains();
    const r = planShopping(d.items, d.stores, d.prices, req(8));
    expect(r.capped).toBe(true);
    expect(r.cut).toBe(false);
    const quiet = planShopping(d.items, d.stores.slice(0, 2), d.prices, req(2));
    expect(quiet.capped).toBe(false);
  });
});
