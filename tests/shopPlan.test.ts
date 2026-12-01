import { describe, expect, it } from "vitest";
import { DEFAULT_MISSING_COST, MAX_STORES, bestOffers, planShopping } from "../src/shopPlan";
import type { PlanRequest, ShopItem, ShopPrice, ShopStore } from "../src/shopPlan";

const TODAY = "2026-12-01";
const A: ShopStore = { id: "a", name: "Markt A", km: 1 };
const B: ShopStore = { id: "b", name: "Markt B", km: 2 };
const milk: ShopItem = { key: "milch", name: "Milch" };
const bread: ShopItem = { key: "brot", name: "Brot" };
const price = (item: string, store: string, p: number, extra: Partial<ShopPrice> = {}): ShopPrice => ({
  item,
  store,
  price: p,
  ...extra,
});
const atMost = (extra: Partial<PlanRequest> = {}): PlanRequest => ({ today: TODAY, mode: "atMost", ...extra });
const chosen = (ids: string[], extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "chosen",
  chosen: ids,
  ...extra,
});

describe("best price wins, offer or regular", () => {
  it("takes the Lidl regular price of 1.40 over the Aldi flyer price of 1.50", () => {
    const aldi: ShopStore = { id: "aldi", name: "Aldi" };
    const lidl: ShopStore = { id: "lidl", name: "Lidl" };
    const prices = [
      price("milch", "aldi", 1.5, { from: "2026-11-30", until: "2026-12-06", source: "flyer" }),
      price("milch", "lidl", 1.4, { source: "manual", seen: "2026-11-20" }),
    ];
    const r = planShopping([milk], [aldi, lidl], prices, atMost());
    expect(r.best?.stores.map((s) => s.id)).toEqual(["lidl"]);
    expect(r.best?.total).toBe(1.4);
    expect(r.best?.stores[0].items[0]).toMatchObject({ offer: false, old: false, source: "manual" });
  });
  it("takes the offer when it is cheaper and marks it", () => {
    const r = planShopping(
      [milk],
      [A],
      [price("milch", "a", 1.5), price("milch", "a", 1.0, { until: "2026-12-06" })],
      atMost(),
    );
    expect(r.best?.stores[0].items[0]).toMatchObject({ price: 1, offer: true });
  });
});

describe("offer validity", () => {
  const prices = (extra: Partial<ShopPrice>) => [price("milch", "a", 0.5, extra), price("milch", "a", 1.5)];
  it("ignores an expired offer", () => {
    const r = planShopping([milk], [A], prices({ from: "2026-11-01", until: "2026-11-30" }), atMost());
    expect(r.best?.priceSum).toBe(1.5);
  });
  it("ignores an offer that has not started", () => {
    const r = planShopping([milk], [A], prices({ from: "2026-12-02", until: "2026-12-08" }), atMost());
    expect(r.best?.priceSum).toBe(1.5);
  });
  it("uses the passed-in day, not the clock", () => {
    const p = prices({ from: "2026-12-02", until: "2026-12-08" });
    expect(planShopping([milk], [A], p, atMost({ today: "2026-12-03" })).best?.priceSum).toBe(0.5);
  });
  it("never expires a regular price but marks it old after 90 days", () => {
    const p = [price("milch", "a", 1.2, { seen: "2025-01-01" })];
    const r = planShopping([milk], [A], p, atMost());
    expect(r.best?.priceSum).toBe(1.2);
    expect(r.best?.stores[0].items[0].old).toBe(true);
    expect(
      planShopping([milk], [A], p, atMost({ settings: { oldAfterDays: 1000 } })).best?.stores[0].items[0].old,
    ).toBe(false);
  });
});

describe("options", () => {
  it("can leave out app-only prices", () => {
    const p = [price("milch", "a", 1, { appOnly: true }), price("milch", "a", 2)];
    expect(planShopping([milk], [A], p, atMost()).best?.priceSum).toBe(1);
    expect(planShopping([milk], [A], p, atMost({ settings: { includeAppOnly: false } })).best?.priceSum).toBe(2);
  });
  it("with brand same only takes prices of the wanted brand", () => {
    const wanted: ShopItem = { ...milk, brand: "Milbona" };
    const p = [price("milch", "a", 1, { brand: "Ja!" }), price("milch", "b", 2, { brand: "Milbona" })];
    const r = planShopping([wanted], [A, B], p, atMost({ settings: { brand: "same" } }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["b"]);
    expect(planShopping([wanted], [A, B], p, atMost()).best?.stores.map((s) => s.id)).toEqual(["a"]);
  });
});

describe("travel is all or nothing", () => {
  const prices = [price("milch", "a", 1), price("brot", "b", 1)];
  it("counts one-way km doubled times the cost per km for every visited store", () => {
    const r = planShopping([milk, bread], [A, B], prices, chosen(["a", "b"]));
    expect(r.travelCounted).toBe(true);
    expect(r.noDistance).toEqual([]);
    // (1 + 2) km one way = 6 km there and back, 0.30 EUR per km = 1.80; second store 2.00
    expect(r.best?.travelCost).toBe(1.8);
    expect(r.best?.storeCost).toBe(2);
    expect(r.best?.total).toBe(2 + 1.8 + 2);
  });
  it("ignores travel for all stores and names the ones without distance when one is unknown", () => {
    const noKm: ShopStore = { id: "b", name: "Markt B" };
    const r = planShopping([milk, bread], [A, noKm], prices, chosen(["a", "b"]));
    expect(r.travelCounted).toBe(false);
    expect(r.noDistance).toEqual(["Markt B"]);
    expect(r.best?.travelCost).toBe(0);
    expect(r.best?.total).toBe(2 + 2);
  });
  it("does not treat an unknown distance as 0 km", () => {
    const noKm: ShopStore = { id: "n", name: "Nah" };
    const r = planShopping(
      [milk],
      [noKm, { ...A, km: 50 }],
      [price("milch", "n", 1), price("milch", "a", 1)],
      atMost(),
    );
    expect(r.travelCounted).toBe(false);
    expect(r.best?.travelCost).toBe(0);
  });
  it("lets a far store lose against a near one at the same price", () => {
    const far: ShopStore = { id: "f", name: "Far", km: 20 };
    const r = planShopping([milk], [far, A], [price("milch", "f", 1), price("milch", "a", 1)], atMost());
    expect(r.best?.stores[0].id).toBe("a");
  });
  it("uses the cost per km of the settings", () => {
    const r = planShopping([milk], [A], [price("milch", "a", 1)], atMost({ settings: { perKm: 1 } }));
    expect(r.best?.travelCost).toBe(2);
  });
});

describe("mode chosen", () => {
  it("sends each item to its cheapest chosen store only", () => {
    const p = [price("milch", "a", 2), price("milch", "b", 1), price("milch", "c", 0.1)];
    const c: ShopStore = { id: "c", name: "Markt C", km: 1 };
    const r = planShopping([milk], [A, B, c], p, chosen(["a", "b"]));
    expect(r.best?.stores.find((s) => s.id === "b")?.items).toHaveLength(1);
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("allows a chosen store with nothing to buy, flags it and charges nothing for it", () => {
    const r = planShopping([milk], [A, B], [price("milch", "a", 1)], chosen(["a", "b"]));
    const empty = r.best?.stores.find((s) => s.id === "b");
    expect(empty).toMatchObject({ nothingToBuy: true, items: [], sum: 0 });
    expect(r.best?.stores.find((s) => s.id === "a")?.nothingToBuy).toBe(false);
    expect(r.best?.storeCost).toBe(0);
    expect(r.best?.travelCost).toBe(0.6); // only store A: 1 km x 2 x 0.30
    expect(r.best?.total).toBe(1.6);
  });
  it("only looks at the chosen stores for the distances", () => {
    const noKm: ShopStore = { id: "n", name: "Nah" };
    const r = planShopping([milk], [A, noKm], [price("milch", "a", 1)], chosen(["a"]));
    expect(r.travelCounted).toBe(true);
  });
  it("lists items the chosen stores do not sell and weights them at the price elsewhere", () => {
    const r = planShopping([milk, bread], [A, B], [price("milch", "a", 1), price("brot", "b", 1.7)], chosen(["a"]));
    expect(r.best?.missing).toEqual(["brot"]);
    expect(r.best?.missingCost).toBe(1.7);
  });
  it("has no plan without chosen stores", () => {
    expect(planShopping([milk], [A], [price("milch", "a", 1)], chosen([])).best).toBeNull();
  });
});

describe("mode at most", () => {
  const shops: ShopStore[] = [
    { id: "a", name: "Markt A" },
    { id: "b", name: "Markt B" },
    { id: "c", name: "Markt C" },
  ];
  it("trades a cheaper basket against the cost of another store", () => {
    const p = [price("milch", "a", 1), price("brot", "a", 3), price("milch", "b", 3), price("brot", "b", 1.5)];
    // both stores: 1 + 1.5 + 2 = 4.5; only A: 4; only B: 4.5
    const r = planShopping([milk, bread], shops, p, atMost({ settings: { maxStores: 2 } }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(r.best?.total).toBe(4);
    expect(r.byStoreCount[1]?.total).toBe(4.5);
    expect(r.extraStoreSaving).toBe(0);
    const cheapStore = planShopping([milk, bread], shops, p, atMost({ settings: { perStoreCost: 0.2, maxStores: 2 } }));
    expect(cheapStore.best?.stores.map((s) => s.id)).toEqual(["a", "b"]);
  });
  it("says what one extra store saves", () => {
    const p = [price("milch", "a", 1), price("brot", "a", 9), price("milch", "b", 9), price("brot", "b", 1)];
    const r = planShopping([milk, bread], shops, p, atMost({ settings: { maxStores: 1 } }));
    expect(r.best?.total).toBe(10);
    expect(r.extraStoreSaving).toBe(10 - 4); // 1 + 1 + 2 EUR for the second store
    expect(r.byStoreCount).toHaveLength(1);
  });
  it("has no extra-store saving when there is no further store", () => {
    const r = planShopping([milk], [A], [price("milch", "a", 1)], atMost());
    expect(r.extraStoreSaving).toBeNull();
  });
  it("respects the maximum number of stores", () => {
    const p = [price("milch", "a", 1), price("brot", "b", 1), price("kaese", "c", 1)];
    const items = [milk, bread, { key: "kaese", name: "Käse" }];
    const r = planShopping(items, shops, p, atMost({ settings: { maxStores: 2, perStoreCost: 0 } }));
    expect(r.best?.stores).toHaveLength(2);
    expect(r.best?.missing).toHaveLength(1);
  });
  it("ranks fewer missing items first, even when the plan costs more", () => {
    // neither store sells both: only B (bread 1.5, milk missing at 1) would total 2.5, A + B totals 1 + 1.5 + 5 = 7.5
    const p = [price("milch", "a", 1), price("brot", "b", 1.5)];
    const r = planShopping([milk, bread], [A, B], p, atMost({ settings: { perStoreCost: 5 } }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a", "b"]);
    expect(r.best?.missing).toEqual([]);
  });
  it("does not let a store that skips an item beat one that covers everything", () => {
    const p = [price("milch", "a", 1), price("brot", "a", 3), price("brot", "b", 1.5)];
    const r = planShopping([milk, bread], [A, B], p, atMost());
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]); // B alone is cheaper in total but misses milk
    expect(r.best?.missing).toEqual([]);
  });
  it("counts missing items at their cheapest price elsewhere among plans with equally many missing", () => {
    const p = [price("milch", "a", 1), price("brot", "b", 1.5)];
    const r = planShopping([milk, bread], [A, B], p, atMost({ settings: { maxStores: 1 } }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(r.best?.missingCost).toBe(1.5);
  });
  it("counts a missing item nobody sells at 2 EUR and lists it", () => {
    const r = planShopping([milk, bread], [A], [price("milch", "a", 1)], atMost());
    expect(r.best?.missing).toEqual(["brot"]);
    expect(r.best?.missingCost).toBe(DEFAULT_MISSING_COST);
    expect(r.best?.total).toBe(1 + 2 + 0.6);
  });
  it("does not charge the first store", () => {
    expect(planShopping([milk], [A], [price("milch", "a", 1)], atMost()).best?.storeCost).toBe(0);
  });
});

describe("candidate limit", () => {
  const many = Array.from({ length: 10 }, (_, i): ShopStore => ({ id: `s${i}`, name: `Store ${i}`, km: 1 }));
  it("keeps the 8 stores with most prices for the list and reports the others", () => {
    const items = [milk, bread];
    const prices = [
      ...many.slice(0, 8).map((s) => price("milch", s.id, 5)),
      price("milch", "s8", 1),
      price("brot", "s8", 1),
      price("brot", "s9", 1),
    ];
    const r = planShopping(items, many, prices, atMost());
    expect(MAX_STORES).toBe(8);
    expect(r.leftOut).toEqual(["Store 7", "Store 9"].filter((n) => r.leftOut.includes(n)));
    expect(r.leftOut).toHaveLength(2);
    expect(r.leftOut).not.toContain("Store 8");
    expect(r.best?.stores.map((s) => s.id)).toContain("s8");
  });
  it("is deterministic on ties: the earlier stores stay", () => {
    const r = planShopping(
      [milk],
      many,
      many.map((s) => price("milch", s.id, 1)),
      atMost(),
    );
    expect(r.leftOut).toEqual(["Store 8", "Store 9"]);
  });
  it("reports nothing left out up to 8 stores", () => {
    expect(planShopping([milk], many.slice(0, 8), [price("milch", "s0", 1)], atMost()).leftOut).toEqual([]);
  });
});

describe("edge cases", () => {
  it("returns no plan for no items or no stores", () => {
    expect(planShopping([], [A], [], atMost()).best).toBeNull();
    expect(planShopping([milk], [], [], atMost()).best).toBeNull();
  });
  it("is deterministic: the earlier store wins a tie", () => {
    const r = planShopping(
      [milk],
      [A, B],
      [price("milch", "a", 1), price("milch", "b", 1)],
      atMost({ settings: { perKm: 0 } }),
    );
    expect(r.best?.stores[0].id).toBe("a");
  });
  it("ignores a store id given twice", () => {
    const r = planShopping([milk], [A, A], [price("milch", "a", 1)], atMost());
    expect(r.best?.stores).toHaveLength(1);
  });
});

describe("bestOffers", () => {
  it("returns the cheapest usable price per item", () => {
    const p = [
      price("milch", "a", 1.5),
      price("milch", "b", 1.2, { until: "2026-12-05" }),
      price("milch", "c", 0.5, { until: "2026-11-01" }),
    ];
    const [m, b] = bestOffers([milk, bread], p, atMost());
    expect(m).toMatchObject({ store: "b", price: 1.2, offer: true });
    expect(b).toBeNull();
  });
});
