import { describe, expect, it } from "vitest";
import { MAX_CANDIDATES, planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopStore } from "../src/shopPlan";

const TODAY = "2026-12-01";
const A: ShopStore = { id: "a", name: "Markt A", km: 1 };
const B: ShopStore = { id: "b", name: "Markt B", km: 2 };
const milk: ShopItem = { key: "milch", name: "Milch" };
const bread: ShopItem = { key: "brot", name: "Brot" };
const price = (item: string, store: string, p: number, extra: Partial<PriceRow> = {}): PriceRow => ({
  item,
  store,
  price: p,
  ...extra,
});
// The planner's own defaults are 0 (no hidden cost); these tests are about costs, so they pin the old 2 EUR and 0.30 EUR per km.
const COSTS = { perStoreCost: 2, perKm: 0.3 };
const atMost = (extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  ...extra,
  settings: { ...COSTS, ...extra.settings },
});
const chosen = (ids: string[], extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "chosen",
  chosen: ids,
  ...extra,
  settings: { ...COSTS, ...extra.settings },
});
const keys = (r: { best: { missing: { key: string }[] } | null }) => r.best?.missing.map((m) => m.key);
const ids = (r: { best: { stores: { id: string }[] } | null }) => r.best?.stores.map((s) => s.id);

describe("best price wins, offer or regular", () => {
  it("takes the Lidl regular price of 1.40 over the Aldi flyer price of 1.50", () => {
    const aldi: ShopStore = { id: "aldi", name: "Aldi" };
    const lidl: ShopStore = { id: "lidl", name: "Lidl" };
    const prices = [
      price("milch", "aldi", 1.5, { from: "2026-11-30", until: "2026-12-06", source: "flyer" }),
      price("milch", "lidl", 1.4, { source: "manual", seen: "2026-11-20" }),
    ];
    const r = planShopping([milk], [aldi, lidl], prices, atMost());
    expect(ids(r)).toEqual(["lidl"]);
    expect(r.best?.total).toBe(1.4);
    expect(r.best?.stores[0].items[0]).toMatchObject({
      offer: false,
      old: false,
      source: "manual",
      seen: "2026-11-20",
    });
  });
  it("takes the offer when it is cheaper, marks it and carries its last day", () => {
    const p = [price("milch", "a", 1.5), price("milch", "a", 1.0, { until: "2026-12-06", source: "flyer" })];
    const r = planShopping([milk], [A], p, atMost());
    expect(r.best?.stores[0].items[0]).toMatchObject({ price: 1, offer: true, until: "2026-12-06", source: "flyer" });
  });
});

describe("offer validity", () => {
  const prices = (extra: Partial<PriceRow>) => [price("milch", "a", 0.5, extra), price("milch", "a", 1.5)];
  it("ignores an expired offer", () => {
    expect(
      planShopping([milk], [A], prices({ from: "2026-11-01", until: "2026-11-30" }), atMost()).best?.priceSum,
    ).toBe(1.5);
  });
  it("ignores an offer that has not started", () => {
    expect(
      planShopping([milk], [A], prices({ from: "2026-12-02", until: "2026-12-08" }), atMost()).best?.priceSum,
    ).toBe(1.5);
  });
  it("uses the passed-in day, not the clock", () => {
    const p = prices({ from: "2026-12-02", until: "2026-12-08" });
    expect(planShopping([milk], [A], p, atMost({ today: "2026-12-03" })).best?.priceSum).toBe(0.5);
  });
  it("reports an invalid day and then counts no offers", () => {
    const r = planShopping([milk], [A], prices({ until: "2026-12-08" }), atMost({ today: "heute" }));
    expect(r.warnings).toEqual([{ kind: "invalidToday" }]);
    expect(r.best?.priceSum).toBe(1.5);
    expect(planShopping([milk], [A], prices({}), atMost()).warnings).toEqual([]);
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
  it("marks an offer with a start but no end as old like a regular price", () => {
    const p = [price("milch", "a", 1, { from: "2026-01-01" })];
    expect(planShopping([milk], [A], p, atMost()).best?.stores[0].items[0]).toMatchObject({ offer: true, old: true });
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
    expect(ids(planShopping([wanted], [A, B], p, atMost({ settings: { brand: "same" } })))).toEqual(["b"]);
    expect(ids(planShopping([wanted], [A, B], p, atMost()))).toEqual(["a"]);
  });
});

describe("amounts to prices, end to end", () => {
  const flour: ShopItem = { key: "mehl", name: "Mehl", amount: 1.2, unit: "kg" };
  it("prices packs by whole packs and loose goods proportionally, then ranks the stores", () => {
    const p = [
      price("mehl", "a", 1.29, { amount: "1 kg" }), // 2 packs: 2.58
      price("mehl", "b", 2.5, { amount: "per kg" }), // 1.2 kg: 3.00
    ];
    const r = planShopping([flour], [A, B], p, atMost());
    expect(ids(r)).toEqual(["a"]);
    expect(r.best?.priceSum).toBe(2.58);
    const loose = planShopping(
      [flour],
      [A, B],
      [p[1], price("mehl", "a", 9, { amount: "1 kg" })],
      atMost({ settings: { perKm: 0 } }),
    );
    expect(ids(loose)).toEqual(["b"]);
    expect(loose.best?.priceSum).toBe(3);
  });
  it("shows the deposit of every pack: two crates carry two deposits", () => {
    const water: ShopItem = { key: "wasser", name: "Mineralwasser", amount: 16.8, unit: "l" };
    const p = [price("wasser", "a", 5.49, { amount: "8.4 l", deposit: 3.3 })]; // 12 x 0,7 l = 8.4 l a crate: 2 crates
    const line = planShopping([water], [A], p, atMost()).best?.stores[0].items[0];
    expect(line).toMatchObject({ packs: 2, deposit: 6.6 });
    expect(line?.price).toBe(10.98);
  });
  it("lists the item as missing when no store has a usable price for the unit", () => {
    const spoon: ShopItem = { key: "mehl", name: "Mehl", amount: 2, unit: "EL" };
    const r = planShopping([spoon], [A], [price("mehl", "a", 1, { amount: "500 g" })], atMost());
    expect(r.noPrices).toEqual(["Markt A"]);
    expect(keys(r)).toEqual(["mehl"]);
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
  it("treats NaN and negative km as unknown and 0 km as a known distance", () => {
    const bad = (km: number): ShopStore[] => [A, { id: "b", name: "Markt B", km }];
    expect(planShopping([milk, bread], bad(Number.NaN), prices, chosen(["a", "b"])).noDistance).toEqual(["Markt B"]);
    expect(planShopping([milk, bread], bad(-3), prices, chosen(["a", "b"])).noDistance).toEqual(["Markt B"]);
    const zero = planShopping([milk, bread], bad(0), prices, chosen(["a", "b"]));
    expect(zero.travelCounted).toBe(true);
    expect(zero.best?.travelCost).toBe(0.6);
  });
  it("lets a far store lose against a near one at the same price", () => {
    const far: ShopStore = { id: "f", name: "Far", km: 20 };
    expect(ids(planShopping([milk], [far, A], [price("milch", "f", 1), price("milch", "a", 1)], atMost()))).toEqual([
      "a",
    ]);
  });
  it("uses the cost per km of the settings", () => {
    expect(
      planShopping([milk], [A], [price("milch", "a", 1)], atMost({ settings: { perKm: 1 } })).best?.travelCost,
    ).toBe(2);
  });
  it("does not let a store without any price spoil the distance check", () => {
    const r = planShopping([milk], [A, { id: "x", name: "Ohne" }], [price("milch", "a", 1)], atMost());
    expect(r.travelCounted).toBe(true);
    expect(r.noPrices).toEqual(["Ohne"]);
  });
});

describe("mode chosen", () => {
  it("sends each item to its cheapest chosen store only", () => {
    const p = [price("milch", "a", 2), price("milch", "b", 1), price("milch", "c", 0.1)];
    const c: ShopStore = { id: "c", name: "Markt C", km: 1 };
    const r = planShopping([milk], [A, B, c], p, chosen(["a", "b"]));
    expect(r.best?.stores.find((s) => s.id === "b")?.items).toHaveLength(1);
    expect(ids(r)).toEqual(["a", "b"]);
  });
  it("allows a chosen store with nothing to buy, flags it and charges nothing for it", () => {
    const r = planShopping([milk], [A, B], [price("milch", "a", 1)], chosen(["a", "b"]));
    expect(r.best?.stores.find((s) => s.id === "b")).toMatchObject({ nothingToBuy: true, items: [], sum: 0 });
    expect(r.best?.stores.find((s) => s.id === "a")?.nothingToBuy).toBe(false);
    expect(r.best?.storeCost).toBe(0);
    expect(r.best?.travelCost).toBe(0.6); // only store A: 1 km x 2 x 0.30
    expect(r.best?.total).toBe(1.6);
  });
  it("only looks at the chosen stores for the distances", () => {
    const noKm: ShopStore = { id: "n", name: "Nah" };
    expect(planShopping([milk], [A, noKm], [price("milch", "a", 1)], chosen(["a"])).travelCounted).toBe(true);
  });
  it("lists items the chosen stores do not sell with the cheapest store elsewhere, and adds nothing to the total", () => {
    const r = planShopping([milk, bread], [A, B], [price("milch", "a", 1), price("brot", "b", 1.7)], chosen(["a"]));
    expect(r.best?.missing).toEqual([{ key: "brot", index: 1, store: "Markt B", price: 1.7 }]);
    expect(r.best?.total).toBe(1.6); // 1 EUR + 0.60 trip to A
  });
  it("lists two missing items that the same other store sells", () => {
    const cheese: ShopItem = { key: "kaese", name: "Käse" };
    const p = [price("milch", "a", 1), price("brot", "b", 1.7), price("kaese", "b", 3)];
    const r = planShopping([milk, bread, cheese], [A, B], p, chosen(["a"]));
    expect(r.best?.missing).toEqual([
      { key: "brot", index: 1, store: "Markt B", price: 1.7 },
      { key: "kaese", index: 2, store: "Markt B", price: 3 },
    ]);
  });
  it("reports unknown chosen ids", () => {
    const r = planShopping([milk], [A], [price("milch", "a", 1)], chosen(["a", "zzz"]));
    expect(r.warnings).toEqual([{ kind: "unknownStore", ids: ["zzz"] }]);
    expect(ids(r)).toEqual(["a"]);
  });
  it("without chosen stores returns a plan with all items missing", () => {
    const r = planShopping([milk], [A], [price("milch", "a", 1)], chosen([]));
    expect(r.best).toMatchObject({ stores: [], missing: [{ key: "milch", store: "Markt A", price: 1 }] });
    expect(r.travelCounted).toBe(false);
  });
  it("hints at a detour: a store for one item whose saving is smaller than its per-store and trip cost", () => {
    const p = [price("milch", "a", 1.0), price("milch", "b", 1.01), price("brot", "b", 1)];
    const r = planShopping([milk, bread], [A, B], p, chosen(["a", "b"]));
    expect(ids(r)).toEqual(["a", "b"]); // the plan stays as chosen
    expect(r.hints).toContainEqual({ kind: "detour", store: "Markt A", items: ["milch"], saves: 0.01, costs: 2.6 });
  });
  it("gives no detour hint without a cost per store and per km (the defaults are 0)", () => {
    const p = [price("milch", "a", 1.0), price("milch", "b", 1.01), price("brot", "b", 1)];
    const r = planShopping([milk, bread], [A, B], p, chosen(["a", "b"], { settings: { perStoreCost: 0, perKm: 0 } }));
    expect(r.hints).toEqual([]);
  });
  it("gives no hint for a store that saves more than it costs, and none for a store with three items", () => {
    const p = [price("milch", "a", 1.0), price("milch", "b", 9), price("brot", "b", 1)];
    expect(planShopping([milk, bread], [A, B], p, chosen(["a", "b"])).hints.map((h) => h.store)).not.toContain(
      "Markt A",
    );
    const items = ["x", "y", "z"].map((key): ShopItem => ({ key, name: key }));
    const many = [price("x", "a", 0.1), price("y", "a", 0.1), price("z", "a", 0.1), price("x", "b", 1)];
    expect(planShopping(items, [A, B], many, chosen(["a", "b"])).hints.map((h) => h.store)).not.toContain("Markt A");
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
    // both stores: 1 + 1.5 + 2 = 4.5; only A: 4; only B: 4.5; store C sells nothing and is dropped
    const r = planShopping([milk, bread], shops, p, atMost({ settings: { maxStores: 2 } }));
    expect(ids(r)).toEqual(["a"]);
    expect(r.best?.total).toBe(4);
    expect(r.byStoreCount[1]?.total).toBe(4.5);
    expect(r.noPrices).toEqual(["Markt C"]);
    expect(r.extraStoreSaving).toBeNull();
    expect(
      ids(planShopping([milk, bread], shops, p, atMost({ settings: { perStoreCost: 0.2, maxStores: 2 } }))),
    ).toEqual(["a", "b"]);
  });
  it("says what one extra store saves", () => {
    const p = [price("milch", "a", 1), price("brot", "a", 9), price("milch", "b", 9), price("brot", "b", 1)];
    const r = planShopping([milk, bread], shops, p, atMost({ settings: { maxStores: 1 } }));
    expect(r.best?.total).toBe(10);
    expect(r.extraStoreSaving).toBe(10 - 4); // 1 + 1 + 2 EUR for the second store
    expect(r.byStoreCount).toHaveLength(1);
  });
  it("says how many missing items one more store covers instead of a saving", () => {
    const p = [price("milch", "a", 1), price("brot", "b", 1.5)];
    const r = planShopping([milk, bread], shops, p, atMost({ settings: { maxStores: 1 } }));
    // with one store each plan misses an item (A first on the tie); A + B misses nothing
    expect(ids(r)).toEqual(["a"]);
    expect(r.best?.missing).toEqual([{ key: "brot", index: 1, store: "Markt B", price: 1.5 }]);
    expect(r.extraStoreSaving).toBeNull();
    expect(r.coversMissing).toBe(1);
  });
  it("never reports a negative saving", () => {
    const p = [price("milch", "a", 1), price("brot", "a", 1), price("milch", "b", 0.5), price("brot", "b", 2)];
    const r = planShopping([milk, bread], shops, p, atMost({ settings: { maxStores: 1 } }));
    expect(r.extraStoreSaving).toBe(0); // A + B costs 2 EUR more than A alone
    expect(r.coversMissing).toBe(0);
  });
  it("has no extra-store saving when there is no further store", () => {
    const r = planShopping([milk], [A], [price("milch", "a", 1)], atMost());
    expect(r.extraStoreSaving).toBeNull();
    expect(r.coversMissing).toBe(0);
  });
  it("respects the maximum number of stores", () => {
    const p = [price("milch", "a", 1), price("brot", "b", 1), price("kaese", "c", 1), price("kaese", "a", 9)];
    const items = [milk, bread, { key: "kaese", name: "Käse" }];
    const r = planShopping(items, shops, p, atMost({ settings: { maxStores: 2, perStoreCost: 0 } }));
    expect(r.best?.stores.length).toBeLessThanOrEqual(2);
    expect(r.byStoreCount).toHaveLength(2);
  });
  it("covers everything in one store rather than skipping items: the A/B example", () => {
    const p = [price("milch", "a", 1), price("brot", "a", 3), price("brot", "b", 1.5)];
    const r = planShopping([milk, bread], [A, B], p, atMost());
    // A alone 4 + 0.60 travel and nothing missing; B alone misses the milk; A + B 2.5 + 2 + 1.8
    expect(ids(r)).toEqual(["a"]);
    expect(r.best?.total).toBe(4.6);
    expect(keys(r)).toEqual([]);
  });
  it("chooses a nearby store for the one item the other store lacks", () => {
    const p = [price("milch", "a", 1), price("brot", "b", 1.5)];
    const r = planShopping([milk, bread], [A, B], p, atMost());
    expect(ids(r)).toEqual(["a", "b"]);
    expect(keys(r)).toEqual([]);
    expect(r.best?.total).toBe(2.5 + 1.8 + 2);
  });
  it("chooses a store 30 km away for its one item but flags the detour", () => {
    const far: ShopStore = { id: "f", name: "Far", km: 30 };
    const p = [price("milch", "a", 1), price("brot", "f", 1)];
    const r = planShopping([milk, bread], [A, far], p, atMost({ settings: { perKm: 0.2 } }));
    expect(ids(r)).toEqual(["a", "f"]);
    expect(keys(r)).toEqual([]);
    expect(r.hints).toContainEqual({ kind: "detour", store: "Far", items: ["brot"], saves: undefined, costs: 14 }); // 2 + 12 EUR
  });
  it("ranks fewer missing items first, then the total", () => {
    const p = [price("milch", "b", 1), price("brot", "a", 9), price("brot", "b", 1), price("kaese", "a", 1)];
    const cheese: ShopItem = { key: "kaese", name: "Käse" };
    const r = planShopping([milk, bread, cheese], shops, p, atMost({ settings: { maxStores: 1 } }));
    expect(ids(r)).toEqual(["b"]); // B misses only the cheese, A misses the milk too
    expect(keys(r)).toEqual(["kaese"]);
  });
  it("breaks a tie in the missing count by total plus the missing items' cheapest prices", () => {
    const meat: ShopItem = { key: "fleisch", name: "Fleisch" };
    const C: ShopStore = { id: "c", name: "Markt C", km: 1 };
    const p = [
      price("milch", "a", 1),
      price("fleisch", "a", 15),
      price("milch", "b", 1),
      price("brot", "b", 1),
      price("brot", "c", 0.5),
    ];
    const r = planShopping(
      [milk, meat, bread],
      [{ ...A, km: 1 }, { ...B, km: 1 }, C],
      p,
      atMost({ settings: { maxStores: 1 } }),
    );
    // A and B each miss one item; A: 16.60 + bread 0.50, B: 2.60 + meat 15; C misses two
    expect(ids(r)).toEqual(["a"]);
    expect(r.best?.total).toBe(16.6); // the displayed total has no missing items in it
  });
  it("gives no detour hint when only one store is visited", () => {
    const far: ShopStore = { id: "f", name: "Far", km: 30 };
    expect(planShopping([milk], [far], [price("milch", "f", 1)], atMost()).hints).toEqual([]);
  });
  it("lists a missing item nobody sells without store and price, and adds nothing to the total", () => {
    const r = planShopping([milk, bread], [A], [price("milch", "a", 1)], atMost());
    expect(r.best?.missing).toEqual([{ key: "brot", index: 1 }]);
    expect(r.best?.total).toBe(1 + 0.6);
  });
  it("returns a plan with all items missing when no store sells anything", () => {
    const r = planShopping([milk, bread], [A, B], [], atMost());
    expect(r.best).toMatchObject({ stores: [], missing: [{ key: "milch" }, { key: "brot" }], total: 0 });
    expect(r.noPrices).toEqual(["Markt A", "Markt B"]);
    expect(r.travelCounted).toBe(false);
  });
  it("does not charge the first store", () => {
    expect(planShopping([milk], [A], [price("milch", "a", 1)], atMost()).best?.storeCost).toBe(0);
  });
  it("breaks an exact tie of 0.1 + 0.2 against 0.3 by store order and rounds to cents", () => {
    const items: ShopItem[] = [
      { key: "x", name: "X" },
      { key: "y", name: "Y" },
    ];
    const sa: ShopStore = { id: "a", name: "A" };
    const sb: ShopStore = { id: "b", name: "B" };
    const p = [price("x", "a", 0.1), price("y", "a", 0.2), price("x", "b", 0.15), price("y", "b", 0.15)];
    const first = planShopping(items, [sa, sb], p, atMost());
    expect(first.best?.total).toBe(0.3);
    expect(ids(first)).toEqual(["a"]);
    expect(ids(planShopping(items, [sb, sa], p, atMost()))).toEqual(["b"]);
  });
});

describe("candidate limit", () => {
  const many = Array.from({ length: 10 }, (_, i): ShopStore => ({ id: `s${i}`, name: `Store ${i}`, km: 1 }));
  it("keeps the 8 stores with most prices for the list and reports exactly the others", () => {
    const rows = (n: number, store: string) => [price("milch", store, 5), ...(n > 1 ? [price("brot", store, 5)] : [])];
    const prices = many.flatMap((s, i) => rows(i === 7 || i === 9 ? 1 : 2, s.id));
    const r = planShopping([milk, bread], many, prices, atMost());
    expect(MAX_CANDIDATES).toBe(8);
    expect(r.leftOut).toEqual(["Store 7", "Store 9"]);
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
  it("drops stores without prices before the cut", () => {
    const r = planShopping(
      [milk],
      many,
      many.slice(2).map((s) => price("milch", s.id, 1)),
      atMost(),
    );
    expect(r.noPrices).toEqual(["Store 0", "Store 1"]);
    expect(r.leftOut).toEqual([]);
  });
  it("tries every set of up to maxStores of 8 candidates and checks one more store", () => {
    const eight = many.slice(0, 8);
    const items: ShopItem[] = eight.slice(0, 5).map((_, i) => ({ key: `k${i}`, name: `K${i}` }));
    const p = eight.slice(0, 5).map((s, i) => price(`k${i}`, s.id, 1));
    const r = planShopping(items, eight, p, atMost({ settings: { maxStores: 4 } }));
    expect(r.byStoreCount).toHaveLength(4);
    expect(r.byStoreCount[3]?.stores).toHaveLength(4);
    // the fifth store covers one more item: the plan with one more store is checked and named
    expect(r.coversMissing).toBe(1);
  });
  it("reads a stored maximum of 8 as 4", () => {
    const r = planShopping(
      [milk],
      many,
      many.map((s) => price("milch", s.id, 1)),
      atMost({ settings: { maxStores: 8 } }),
    );
    expect(r.byStoreCount).toHaveLength(4);
  });
  it("falls back to the default 3 for a maxStores above 8", () => {
    const r = planShopping(
      [milk],
      many,
      many.map((s) => price("milch", s.id, 1)),
      atMost({ settings: { maxStores: 99 } }),
    );
    expect(r.byStoreCount).toHaveLength(3);
  });
});

describe("edge cases", () => {
  it("returns no plan without items", () => {
    expect(planShopping([], [A], [], atMost()).best).toBeNull();
  });
  it("returns a plan with all items missing without stores", () => {
    expect(planShopping([milk], [], [], atMost()).best).toMatchObject({ stores: [], missing: [{ key: "milch" }] });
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
    expect(planShopping([milk], [A, A], [price("milch", "a", 1)], atMost()).best?.stores).toHaveLength(1);
  });
});
