import { describe, expect, it } from "vitest";
import { MAX_STORES, bestOffers, haversineKm, planShopping } from "../src/shopPlan";
import type { ShopItem, ShopPrice, ShopStore } from "../src/shopPlan";

// Home and two stores on a grid near 52.5 N (Berlin): 0.01 degrees of latitude are 1.112 km, 0.01 degrees of longitude 0.678 km there.
const HOME = { lat: 52.5, lon: 13.4 };
const A: ShopStore = { id: "a", name: "Markt A", at: { lat: 52.51, lon: 13.4 } };
const B: ShopStore = { id: "b", name: "Markt B", at: { lat: 52.5, lon: 13.41 } };
const milk: ShopItem = { key: "milch", name: "Milch" };
const bread: ShopItem = { key: "brot", name: "Brot" };
const price = (item: string, store: string, p: number, extra: Partial<ShopPrice> = {}): ShopPrice => ({
  item,
  store,
  price: p,
  ...extra,
});
const BASE = { costPerStore: 0, detour: 1 };

describe("haversineKm", () => {
  it("measures the grid distances", () => {
    expect(haversineKm(HOME, A.at!)).toBeCloseTo(1.112, 2);
    expect(haversineKm(HOME, B.at!)).toBeCloseTo(0.6775, 2);
    expect(haversineKm(A.at!, B.at!)).toBeCloseTo(1.302, 2);
    expect(haversineKm(HOME, HOME)).toBe(0);
  });
});

describe("planShopping: route and store count", () => {
  const prices = [price("milch", "a", 1), price("milch", "b", 0.8), price("brot", "a", 1.5), price("brot", "b", 2)];

  it("prefers one store when the way costs more than it saves", () => {
    const r = planShopping([milk, bread], [A, B], prices, HOME, { ...BASE, costPerKm: 0.3 });
    // A alone: 2.50 + 2 x 1.112 km x 0.30 = 3.167; both: 2.30 + 3.092 km x 0.30 = 3.228
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(r.best?.km).toBeCloseTo(2.224, 2);
    expect(r.best?.total).toBeCloseTo(3.167, 2);
    expect(r.byStoreCount[1]?.total).toBeCloseTo(3.228, 2);
    expect(r.byStoreCount[1]?.saving).toBeCloseTo(-0.061, 2);
    expect(r.best?.saving).toBeNull();
  });

  it("splits the basket when the way is cheap", () => {
    const r = planShopping([milk, bread], [A, B], prices, HOME, { ...BASE, costPerKm: 0.1 });
    // A alone: 2.50 + 0.222 = 2.722; both: 2.30 + 0.309 = 2.609
    expect(r.best?.stores.map((s) => s.id)).toEqual(["b", "a"]); // driving order: B is the nearer stop
    expect(r.best?.stores[0].items.map((i) => i.key)).toEqual(["milch"]);
    expect(r.best?.stores[1].items.map((i) => i.key)).toEqual(["brot"]);
    expect(r.best?.km).toBeCloseTo(3.092, 1);
    expect(r.best?.priceSum).toBeCloseTo(2.3, 6);
    expect(r.best?.total).toBeCloseTo(2.609, 2);
    expect(r.best?.saving).toBeCloseTo(0.113, 2);
    expect(r.best?.routeKnown).toBe(true);
    expect(r.byStoreCount).toHaveLength(2);
  });

  it("adds the cost per store", () => {
    const r = planShopping([milk, bread], [A, B], prices, HOME, { costPerKm: 0.1, costPerStore: 1, detour: 1 });
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(r.best?.storeCost).toBe(1);
    expect(r.byStoreCount[1]?.storeCost).toBe(2);
  });

  it("applies the detour factor to the kilometres", () => {
    const r = planShopping([milk], [A], [price("milch", "a", 1)], HOME, { costPerStore: 0, costPerKm: 1 });
    expect(r.best?.km).toBeCloseTo(2 * 1.112 * 1.3, 2);
    expect(r.best?.travelCost).toBeCloseTo(r.best?.km ?? 0, 6);
  });

  it("finds the shortest tour over three stores", () => {
    const C: ShopStore = { id: "c", name: "Markt C", at: { lat: 52.51, lon: 13.41 } };
    const items = [milk, bread, { key: "ei", name: "Eier" }];
    const p = [price("milch", "a", 1), price("brot", "b", 1), price("ei", "c", 1)];
    const r = planShopping(items, [A, B, C], p, HOME, { ...BASE, costPerKm: 0, maxStores: 3 });
    // Round trip around the rectangle: 1.112 + 0.678 + 1.112 + 0.678 = 3.58 km (no shortcut is shorter)
    expect(r.best?.stores).toHaveLength(3);
    expect(r.best?.km).toBeCloseTo(3.58, 1);
    // The order follows the tour: neighbours are next to each other, C (the far corner) in the middle
    expect(r.best?.stores[1].id).toBe("c");
  });

  it("respects maxStores", () => {
    const prices3 = [price("milch", "a", 1), price("brot", "b", 1), price("ei", "c", 1)];
    const C: ShopStore = { id: "c", name: "C", at: { lat: 52.49, lon: 13.4 } };
    const items = [milk, bread, { key: "ei", name: "Eier" }];
    const one = planShopping(items, [A, B, C], prices3, HOME, { ...BASE, maxStores: 1 });
    expect(one.byStoreCount).toHaveLength(1);
    expect(one.best?.missing).toHaveLength(2);
    const many = planShopping(items, [A, B, C], prices3, HOME, { ...BASE, maxStores: 9 });
    expect(many.byStoreCount).toHaveLength(3);
    expect(many.best?.missing).toEqual([]);
  });

  it("cuts candidates beyond the limit and reports them", () => {
    const stores = Array.from({ length: MAX_STORES + 2 }, (_, i): ShopStore => ({ id: `s${i}`, name: `S${i}` }));
    const r = planShopping([milk], stores, [price("milch", "s9", 1)], undefined);
    expect(r.ignoredStores).toEqual(["s8", "s9"]);
    expect(r.best).toBeNull();
  });
});

describe("planShopping: options", () => {
  it("brand any/same", () => {
    const m: ShopItem = { key: "milch", name: "Milch", brand: "Weihenstephan" };
    const p = [
      price("milch", "a", 1.2, { brand: "Weihenstephan Frische Milch" }),
      price("milch", "b", 0.8, { brand: "Eigenmarke" }),
      price("milch", "b", 0.7),
    ];
    expect(planShopping([m], [A, B], p, HOME, { ...BASE, brand: "any" }).best?.stores[0].id).toBe("b");
    const same = planShopping([m], [A, B], p, HOME, { ...BASE, brand: "same" });
    expect(same.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(same.best?.stores[0].items[0].price).toBe(1.2);
    // case-insensitive, and an item without a brand takes everything
    const lower = planShopping([{ ...m, brand: "WEIHENSTEPHAN" }], [A], p, HOME, { ...BASE, brand: "same" });
    expect(lower.best?.missing).toEqual([]);
    expect(planShopping([milk], [B], p, HOME, { ...BASE, brand: "same" }).best?.stores[0].items[0].price).toBe(0.7);
  });

  it("app-only prices can be switched off", () => {
    const p = [price("milch", "a", 1), price("milch", "b", 0.5, { appOnly: true, label: "App" })];
    const on = planShopping([milk], [A, B], p, HOME, { ...BASE });
    expect(on.best?.stores[0].items[0]).toMatchObject({ price: 0.5, appOnly: true, label: "App" });
    const off = planShopping([milk], [A, B], p, HOME, { ...BASE, useAppOnly: false });
    expect(off.best?.stores[0].id).toBe("a");
  });

  it("reports missing items and ranks fewer missing first", () => {
    const caviar: ShopItem = { key: "kaviar", name: "Kaviar" };
    const p = [price("milch", "a", 1), price("milch", "c", 0.1)];
    const C: ShopStore = { id: "c", name: "C", at: { lat: 52.5, lon: 13.5 } };
    const items = [milk, bread, caviar];
    const r = planShopping(items, [A, C], [...p, price("brot", "a", 2)], HOME, { ...BASE, costPerKm: 0 });
    expect(r.best?.missing).toEqual(["kaviar"]);
    expect(r.best?.stores.map((s) => s.id).sort()).toEqual(["a", "c"]);
    expect(r.best?.priceSum).toBeCloseTo(2.1, 6);
    // a cheaper plan with more missing items does not win
    expect(r.byStoreCount[0]?.missing).toEqual(["kaviar"]);
    const rc = planShopping(
      [milk, bread],
      [A, C],
      [price("milch", "c", 0.1), price("brot", "a", 2), price("milch", "a", 1)],
      HOME,
      { ...BASE, costPerKm: 0 },
    );
    expect(rc.byStoreCount[0]?.missing).toHaveLength(0);
    expect(rc.byStoreCount[0]?.stores[0].id).toBe("a");
    expect(planShopping(items, [A], [price("milch", "a", 1)], HOME, { ...BASE }).best?.missingCost).toBe(0);
    const pen = planShopping(items, [A], [price("milch", "a", 1)], HOME, { ...BASE, missingPenalty: 5 }).best;
    expect(pen?.missingCost).toBe(10);
    expect(pen?.total).toBeCloseTo(11 + 2 * 1.112 * 0.3, 1);
  });

  it("returns no plan when nothing is sold or there is nothing to buy", () => {
    expect(planShopping([milk], [A], [], HOME).best).toBeNull();
    expect(planShopping([], [A], [], HOME).best).toBeNull();
    expect(planShopping([milk], [], [], HOME).best).toBeNull();
  });
});

describe("planShopping: unknown positions", () => {
  const p = [price("milch", "a", 1), price("milch", "n", 0.5)];
  const N: ShopStore = { id: "n", name: "Ohne Position" };

  it("counts 0 km for a store without coordinates and says so", () => {
    const r = planShopping([milk], [A, N], p, HOME, { ...BASE, costPerKm: 1 });
    expect(r.best?.stores[0].id).toBe("n");
    expect(r.best?.km).toBe(0);
    expect(r.best?.routeKnown).toBe(false);
    const known = planShopping([milk], [A, N], [price("milch", "a", 1)], HOME, { ...BASE, costPerKm: 1 });
    expect(known.best?.routeKnown).toBe(true);
  });

  it("counts 0 km without a home", () => {
    const r = planShopping([milk], [A, B], [price("milch", "a", 1)], undefined, { ...BASE, costPerKm: 1 });
    expect(r.best).toMatchObject({ km: 0, travelCost: 0, routeKnown: false });
  });

  it("measures the located stores of a mixed plan", () => {
    const items = [milk, bread];
    const r = planShopping(items, [A, N], [price("milch", "a", 1), price("brot", "n", 1)], HOME, {
      ...BASE,
      costPerKm: 0,
    });
    expect(r.best?.km).toBeCloseTo(2.224, 2);
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a", "n"]);
    expect(r.best?.routeKnown).toBe(false);
  });
});

describe("planShopping: ties", () => {
  it("takes the first store on equal prices and plans", () => {
    const r = planShopping([milk], [A, B], [price("milch", "b", 1), price("milch", "a", 1)], undefined, { ...BASE });
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
    const dup = planShopping(
      [milk],
      [A],
      [price("milch", "a", 1, { label: "first" }), price("milch", "a", 1, { label: "second" })],
      undefined,
    );
    expect(dup.best?.stores[0].items[0].label).toBe("first");
  });

  it("ignores invalid prices", () => {
    const p = [price("milch", "a", Number.NaN), price("milch", "a", -1), price("milch", "b", 2)];
    expect(planShopping([milk], [A, B], p, undefined, { ...BASE }).best?.stores[0].id).toBe("b");
  });
});

describe("bestOffers", () => {
  it("returns the cheapest offer per item regardless of route", () => {
    const p = [
      price("milch", "a", 1),
      price("milch", "b", 0.8, { brand: "X", label: "Angebot" }),
      price("brot", "a", 2, { appOnly: true }),
    ];
    const r = bestOffers([milk, bread, { key: "ei", name: "Eier" }], p);
    expect(r[0]).toMatchObject({ item: "milch", store: "b", price: 0.8, brand: "X", label: "Angebot" });
    expect(r[1]).toMatchObject({ store: "a", appOnly: true });
    expect(r[2]).toBeNull();
    expect(bestOffers([bread], p, { useAppOnly: false })[0]).toBeNull();
  });
});

describe("planShopping: performance", () => {
  const stores = Array.from({ length: 8 }, (_, i): ShopStore => ({
    id: `s${i}`,
    name: `S${i}`,
    at: { lat: 52.5 + i * 0.01, lon: 13.4 + ((i * 7) % 5) * 0.01 },
  }));
  const items = Array.from({ length: 60 }, (_, i): ShopItem => ({ key: `i${i}`, name: `Item ${i}` }));
  const prices = items.flatMap((it, i) => stores.map((s, j) => price(it.key, s.id, 1 + ((i * 7 + j * 13) % 17) / 10)));

  it("8 stores x 60 items with up to 3 stores in under 50 ms", () => {
    planShopping(items, stores, prices, HOME); // warm up
    const t = performance.now();
    const r = planShopping(items, stores, prices, HOME);
    expect(performance.now() - t).toBeLessThan(50);
    expect(r.best?.missing).toEqual([]);
  });

  it("all 255 subsets stay fast too", () => {
    const t = performance.now();
    const r = planShopping(items, stores, prices, HOME, { maxStores: 8 });
    expect(performance.now() - t).toBeLessThan(250);
    expect(r.byStoreCount).toHaveLength(8);
  });
});
