import { describe, expect, it } from "vitest";
import { planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopPlan, ShopStore } from "../src/shopPlan";
import { planInput, runPlan, shopSettingsOf } from "../src/shopPlanItems";
import { DEFAULTS } from "../src/settings";
import { planView } from "../src/shopPlanView";
import {
  estimatedIn,
  standIns,
  parseStoreCount,
  pickVariant,
  planBetter,
  variantChoices,
  variantList,
} from "../src/shopVariants";

const TODAY = "2026-12-01";
const home = { lat: 51, lng: 7 };
const north = (km: number) => ({ lat: 51 + km / 111.195, lng: 7 });
const store = (id: string, km: number | undefined): ShopStore => ({
  id,
  name: id.toUpperCase(),
  ...(km !== undefined ? { at: north(km), stop: { name: `${id} stop` } } : {}),
});
const item = (key: string): ShopItem => ({ key, name: key });
const price = (itemKey: string, s: string, p: number): PriceRow => ({ item: itemKey, store: s, price: p });
const req = (extra: Partial<PlanRequest> = {}): PlanRequest => ({ today: TODAY, mode: "atMost", home, ...extra });

// a sells everything at 1.00 (3.00), b is 0.50 cheaper for y, c is 0.30 cheaper for z.
const items = [item("x"), item("y"), item("z")];
const prices = [price("x", "a", 1), price("y", "a", 1), price("z", "a", 1), price("y", "b", 0.5), price("z", "c", 0.7)];
const stores = [store("a", 2), store("b", 6), store("c", 10)];

/** A bare plan for the pure functions. */
const plan = (total: number, over: Partial<ShopPlan> = {}): ShopPlan => ({
  stores: [],
  priceSum: total,
  travelCost: 0,
  storeCost: 0,
  total,
  ranking: total,
  choice: over.ranking ?? total,
  missing: [],
  ...over,
});
const withRoute = (total: number, km: number, ids: string[], over: Partial<ShopPlan> = {}): ShopPlan =>
  plan(total, {
    route: { order: ids, legs: [], km },
    stores: ids.map((id) => ({ id, name: id, items: [], sum: 0, nothingToBuy: false })),
    ...over,
  });

describe("variantList", () => {
  it("names the best plan per store count with the saving against the variant before it (the example of ADR 0016)", () => {
    const v = variantList([plan(34.2), plan(32.1), plan(31.5)]);
    expect(v.map((x) => [x.stores, x.total, x.saving])).toEqual([
      [1, 34.2, undefined],
      [2, 32.1, 2.1],
      [3, 31.5, 0.6],
    ]);
  });
  it("counts the missing items of the variant before it too: covers is relative as well", () => {
    const gone = (k: string) => ({ key: k, index: 0 });
    const v = variantList([
      plan(5, { ranking: 9, missing: [gone("a"), gone("b"), gone("c")] }),
      plan(6, { ranking: 8, missing: [gone("a"), gone("b")] }),
      plan(9, { ranking: 7, missing: [gone("a")] }),
    ]);
    expect(v.map((x) => x.covers)).toEqual([undefined, 1, 1]);
  });
  it("gives a saving between plans that miss the same number of different items, from the numbers shown (total plus what the missing items count)", () => {
    const gone = (k: string) => ({ key: k, index: 0 });
    const v = variantList([
      plan(5, { ranking: 7, missing: [gone("a")] }),
      plan(4, { ranking: 6.5, missing: [gone("b")] }),
    ]);
    expect(v.map((x) => [x.stores, x.total, x.saving, x.covers, x.estimated])).toEqual([
      [1, 7, undefined, undefined, 2],
      [2, 6.5, 0.5, undefined, 2.5],
    ]);
  });
  it("shows the number that orders the variants: 1 store with 5,00 and a missing item counted 2,00 against 2 stores with 6,00 and one counted 0,50", () => {
    const gone = (k: string) => ({ key: k, index: 0 });
    const v = variantList([
      plan(5, { ranking: 7, missing: [gone("a")] }),
      plan(6, { ranking: 6.5, missing: [gone("b")] }),
    ]);
    // the 2-store variant is shown and preselected because it is cheaper on the same items: its button says 6,50 against 7,00 and "spart 0,50"
    expect(v.map((x) => [x.stores, x.total, x.saving, x.estimated])).toEqual([
      [1, 7, undefined, 2],
      [2, 6.5, 0.5, 0.5],
    ]);
    expect(pickVariant(v)?.stores).toBe(2);
  });
  it("names the real prices of other stores and the estimates apart, so that geschätzt only means an estimate", () => {
    const v = variantList([
      plan(5, {
        ranking: 6.5,
        missing: [
          { key: "a", index: 0, store: "B", price: 1, counted: { price: 1, kind: "real" } },
          { key: "b", index: 1 },
        ],
      }),
    ]);
    expect([v[0].total, v[0].elsewhere, v[0].estimated]).toEqual([6.5, 1, 0.5]);
    const real = variantList([
      plan(5, {
        ranking: 6,
        missing: [{ key: "a", index: 0, store: "B", price: 1, counted: { price: 1, kind: "real" } }],
      }),
    ]);
    expect([real[0].elsewhere, real[0].estimated]).toEqual([1, undefined]);
    const est = variantList([plan(5, { ranking: 6, missing: [{ key: "a", index: 0 }] })]);
    expect([est[0].elsewhere, est[0].estimated]).toEqual([undefined, 1]);
  });
  it("never preselects a variant with a higher number than a smaller one that misses as many items", () => {
    const gone = (k: string) => ({ key: k, index: 0 });
    const cases = [
      [plan(5, { ranking: 7, missing: [gone("a")] }), plan(6, { ranking: 6.5, missing: [gone("b")] })],
      [plan(5, { ranking: 6, missing: [gone("a")] }), plan(6, { ranking: 6.5, missing: [gone("b")] })],
      [plan(5), plan(5.5), plan(4.9)],
    ];
    for (const list of cases) {
      const v = variantList(list);
      const picked = pickVariant(v)!;
      for (const o of v)
        if (o.plan.missing.length === picked.plan.missing.length) expect(picked.total).toBeLessThanOrEqual(o.total);
    }
  });
  it("a tie in the shown number keeps the variant with fewer stores, whatever the parts are", () => {
    const gone = (k: string) => ({ key: k, index: 0 });
    const v = variantList([
      plan(5, { ranking: 7, missing: [gone("a")] }),
      plan(6, { ranking: 7, missing: [gone("b")] }),
    ]);
    expect(v.map((x) => x.stores)).toEqual([1]);
  });
  it("leaves out counts without a plan and plans that are no better than one with fewer stores", () => {
    expect(variantList([plan(10), null, plan(9)]).map((x) => x.stores)).toEqual([1, 3]);
    expect(variantList([plan(10), plan(10), plan(10.5)]).map((x) => x.stores)).toEqual([1]);
    expect(variantList([plan(10), plan(8), plan(8)]).map((x) => x.stores)).toEqual([1, 2]);
  });
  it("gives no saving for a variant that covers more items instead (a different number of missing items)", () => {
    const gone = { key: "k", index: 0 };
    const v = variantList([plan(5, { ranking: 7, missing: [gone] }), plan(9, { ranking: 9 })]);
    expect(v.map((x) => [x.stores, x.saving, x.covers])).toEqual([
      [1, undefined, undefined],
      [2, undefined, 1],
    ]);
  });
  it("gives the extra km of the route (road km, straight times 1.3) against the variant before it, only when both routes are known", () => {
    const v = variantList([withRoute(10, 4, ["a"]), withRoute(9, 12, ["a", "b"]), withRoute(8, 4, ["a", "b", "c"])]);
    expect(v[1].extraKm).toBeCloseTo(8 * 1.3, 1);
    expect(v[2].extraKm).toBeCloseTo(-8 * 1.3, 1);
    const w = variantList([withRoute(10, 4, ["a"]), withRoute(9, 6, ["a", "b"]), withRoute(8, 10, ["a", "b", "c"])]);
    expect([w[1].extraKm, w[2].extraKm]).toEqual([2.6, 5.2]);
  });
  it("leaves the km out for the variant after one whose route is not known", () => {
    const v = variantList([withRoute(10, 4, ["a"]), plan(9), withRoute(8, 10, ["a", "b", "c"])]);
    expect([v[1].extraKm, v[2].extraKm]).toEqual([undefined, undefined]);
  });
  it("leaves the km out when a visited store is not on the route or there is no route", () => {
    const off = withRoute(9, 12, ["a"], {
      stores: [
        { id: "a", name: "a", items: [], sum: 0, nothingToBuy: false },
        { id: "b", name: "b", items: [], sum: 0, nothingToBuy: false },
      ],
    });
    expect(variantList([withRoute(10, 4, ["a"]), off])[1].extraKm).toBeUndefined();
    expect(variantList([plan(10), plan(9)])[1].extraKm).toBeUndefined();
    expect(variantList([withRoute(10, 4, ["a"]), plan(9)])[1].extraKm).toBeUndefined();
  });
  it("gives the first variant no numbers, also when it has 2 stores; the next one compares with it", () => {
    const v = variantList([null, withRoute(9, 12, ["a", "b"]), withRoute(8, 14, ["a", "b", "c"])]);
    expect(v.map((x) => [x.stores, x.saving, x.extraKm])).toEqual([
      [2, undefined, undefined],
      [3, 1, 2.6],
    ]);
  });
  it("makes the km difference from the km shown on the routes (13,7 and 26,0 km: 12,3 more, not 12,4)", () => {
    const v = variantList([withRoute(10, 10.5, ["a"]), withRoute(9, 20, ["a", "b"])]);
    expect(v[1].extraKm).toBe(12.3);
  });
  it("leaves out a km difference that rounds to nothing", () => {
    const v = variantList([withRoute(10, 4, ["a"]), withRoute(9, 4.01, ["a", "b"])]);
    expect(v[1].extraKm).toBeUndefined();
  });
});

describe("planBetter", () => {
  it("fewer missing items first, then a lower ranking, a tie stays with the other", () => {
    const gone = { key: "k", index: 0 };
    expect(planBetter(plan(9, { missing: [] }), plan(5, { missing: [gone] }))).toBe(true);
    expect(planBetter(plan(9), plan(9.2))).toBe(true);
    expect(planBetter(plan(9), plan(9))).toBe(false);
    expect(planBetter(plan(9), null)).toBe(true);
  });
});

describe("pickVariant", () => {
  const v = variantList([plan(34.2), plan(32.1), plan(31.5)]);
  it("first selection: the lowest total when every variant misses the same items", () => {
    expect(pickVariant(v)?.stores).toBe(3);
  });
  it("first selection: the cheapest variant is selected even when a dearer one covers more items (ADR 0016, choice 1, confirmed 06.12.2026)", () => {
    const gone = { key: "k", index: 0 };
    const list = variantList([plan(10, { missing: [gone] }), plan(14, { missing: [] })]);
    expect(list.map((x) => [x.stores, x.total, x.covers])).toEqual([
      [1, 10, undefined],
      [2, 14, 1],
    ]);
    expect(pickVariant(list)?.stores).toBe(1);
    // the tap of the user still wins
    expect(pickVariant(list, 2)?.stores).toBe(2);
  });
  it("first selection: bread only at Y and the same number in both variants selects the one with fewer stores (test point of ADR 0016)", () => {
    const gone = { key: "bread", index: 0, store: "Y", price: 2 };
    const one = plan(8, { ranking: 10, missing: [gone] });
    const two = plan(10, { ranking: 10, missing: [] });
    const list = variantList([one, two]);
    expect(list.map((x) => [x.stores, x.total, x.covers])).toEqual([
      [1, 10, undefined],
      [2, 10, 1],
    ]);
    expect(pickVariant(list)?.stores).toBe(1);
  });
  it("a tie in the ranking keeps the variant with fewer stores", () => {
    expect(pickVariant(variantList([plan(10), plan(9), plan(9)]))?.stores).toBe(2);
  });
  it("uses the remembered number when that variant exists", () => {
    expect(pickVariant(v, 1)?.stores).toBe(1);
    expect(pickVariant(v, 2)?.stores).toBe(2);
  });
  it("falls back to the cheapest one when the remembered number is not offered", () => {
    expect(pickVariant(v, 4)?.stores).toBe(3);
    expect(pickVariant(variantList([plan(10), null, plan(9)]), 2)?.stores).toBe(3);
    expect(pickVariant(v, 0)?.stores).toBe(3);
  });
  it("is null without variants", () => {
    expect(pickVariant([])).toBeNull();
  });
});

describe("the planner with a chosen number of stores", () => {
  const settings = { maxStores: 3, minSaving: 0, perKm: 0 };
  it("has the variants per store count and picks the cheapest one first", () => {
    const r = planShopping(items, stores, prices, req({ settings }));
    expect(r.byStoreCount.map((p) => p?.stores.length)).toEqual([1, 2, 3]);
    expect(variantList(r.byStoreCount).map((x) => x.stores)).toEqual([1, 2, 3]);
    expect(r.best?.stores).toHaveLength(3);
  });
  it("shows the plan of the chosen number and follows it in route, hints and totals", () => {
    const r = planShopping(items, stores, prices, req({ settings, storeCount: 2 }));
    expect(r.best).toBe(r.byStoreCount[1]);
    expect(r.best?.stores).toHaveLength(2);
    expect(r.best?.route?.order).toHaveLength(2);
    const one = planShopping(items, stores, prices, req({ settings, storeCount: 1 }));
    expect(one.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(one.best?.total).toBe(3);
  });
  it("ignores a number that is not offered", () => {
    const auto = planShopping(items, stores, prices, req({ settings }));
    const r = planShopping(items, stores, prices, req({ settings, storeCount: 9 }));
    expect(r.best).toEqual(auto.best);
  });
  it("counts a cost per store the user set: the variant with more stores that no longer saves is not offered", () => {
    const r = planShopping(items, stores, prices, req({ settings: { ...settings, perStoreCost: 5 } }));
    expect(variantList(r.byStoreCount).map((x) => x.stores)).toEqual([1]);
    expect(r.best?.stores).toHaveLength(1);
  });
  it("counts a cost per km the user set in the totals of the variants", () => {
    const free = planShopping(items, stores, prices, req({ settings }));
    const dear = planShopping(items, stores, prices, req({ settings: { ...settings, perKm: 0.2 } }));
    expect(dear.byStoreCount[1]!.total).toBeGreaterThan(free.byStoreCount[1]!.total);
    expect(dear.byStoreCount[1]!.travelCost).toBeGreaterThan(0);
  });
});

describe("the default cost per km (ADR 0016, amendment of 14.12.2026)", () => {
  // The near store a sells both at 1.00; the far store f (50 km) is 0.10 cheaper for y.
  const two = [item("x"), item("y")];
  const rows = [price("x", "a", 1), price("y", "a", 1), price("y", "f", 0.9)];
  const shops = [store("a", 2), store("f", 50)];
  const defaults = { ...shopSettingsOf(DEFAULTS), minSaving: 0 };
  it("a far store that saves a few cents does not win, and the variant with more stores is not shown", () => {
    const r = planShopping(two, shops, rows, req({ settings: defaults }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a"]);
    expect(variantList(r.byStoreCount).map((x) => x.stores)).toEqual([1]);
  });
  it("with 0 EUR per km the same far store wins by price alone", () => {
    const r = planShopping(two, shops, rows, req({ settings: { ...defaults, perKm: 0 } }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a", "f"]);
  });
});

describe("an estimate never makes a store or a variant look cheaper than a real price (ADR 0016, choice 6)", () => {
  const two = [item("butter"), item("milk")];
  const shops = [store("x", 2), store("y", 3)];
  const settings = { maxStores: 2, minSaving: 0, perKm: 0 };
  const estimate = (i: number) => [1.79, 1.5][i];
  it("counts what a variant cannot buy at the cheapest real price of any store, not at the estimate: X has the butter for 3,00, Y only the milk for 1,00", () => {
    const rows = [price("butter", "x", 3), price("milk", "y", 1)];
    // both single stores count the same items at real prices (3,00 + 1,00): neither wins by an estimate of 1,79, so the earlier store of the list stays
    const r = planShopping(two, shops, rows, req({ settings, estimate }));
    expect(r.byStoreCount[0]?.ranking).toBe(4);
    expect(r.byStoreCount[0]?.stores.map((s) => s.id)).toEqual(["x"]);
    const flipped = planShopping(two, [shops[1], shops[0]], rows, req({ settings, estimate }));
    expect(flipped.byStoreCount[0]?.ranking).toBe(4);
    expect(flipped.byStoreCount[0]?.stores.map((s) => s.id)).toEqual(["y"]);
  });
  it("counts an item that only a substitute prices in the store Z the same in a variant without Z (like for like)", () => {
    const sub: PriceRow = { ...price("milk", "y", 1.5), substitute: true };
    const rows = [price("butter", "x", 3), sub];
    // Y alone would buy the milk by substitute for 1,50 and count the butter at the real 3,00 of X (4,50); X alone buys the butter and must count the milk at the same 1,50
    const withX = planShopping(two, shops, rows, req({ settings }));
    expect(withX.byStoreCount[0]?.ranking).toBe(4.5);
    expect(withX.byStoreCount[0]?.stores.map((s) => s.id)).toEqual(["x"]);
    // the part for the milk is an estimate, never named as a real price of another store
    const v = variantList(withX.byStoreCount)[0];
    expect([v.total, v.elsewhere, v.estimated]).toEqual([4.5, undefined, 1.5]);
  });
  it("names the substitute estimate the same whether the plan buys the item or only counts it (davon geschätzt, like for like)", () => {
    const rows = [price("butter", "x", 3), { ...price("milk", "y", 1.5), substitute: true } as PriceRow];
    const counts = planShopping(two, shops, rows, req({ settings })).byStoreCount[0] as ShopPlan;
    const buys = planShopping(two, shops, rows, req({ settings, mode: "chosen", chosen: ["x", "y"] })).best as ShopPlan;
    expect(counts.stores.map((s) => s.id)).toEqual(["x"]);
    expect(buys.stores.flatMap((s) => s.items.filter((l) => l.substitute)).length).toBe(1);
    expect([estimatedIn(counts), estimatedIn(buys)]).toEqual([1.5, 1.5]);
    expect(counts.ranking).toBe(buys.ranking);
  });
  it("names a converted price (spoons, cups, density) as an estimate: bought, and as the stand-in of another store (ADR 0016, choice 10)", () => {
    const flour: ShopItem = { key: "flour", name: "flour", amount: 200, unit: "g", convertedPart: 50 };
    const rows = [price("butter", "x", 3), price("flour", "y", 1)];
    const items2 = [item("butter"), flour];
    // X alone cannot buy the flour: Y's price for it rests on a conversion, so it is a stand-in that is a guess, never "nicht in diesem Plan"
    const counts = planShopping(items2, shops, rows, req({ settings })).byStoreCount[0] as ShopPlan;
    expect(counts.stores.map((s) => s.id)).toEqual(["x"]);
    expect(counts.missing[0].converted).toBe(true);
    expect([standIns(counts).elsewhere, estimatedIn(counts)]).toEqual([0, 1]);
    // the plan that buys the flour at Y names the same 1,00 as estimated
    const buys = planShopping(items2, shops, rows, req({ settings, mode: "chosen", chosen: ["x", "y"] }))
      .best as ShopPlan;
    expect(estimatedIn(buys)).toBe(1);
    expect(buys.ranking).toBe(counts.ranking);
    const v = variantList(planShopping(items2, shops, rows, req({ settings })).byStoreCount)[0];
    expect([v.elsewhere, v.estimated]).toEqual([undefined, 1]);
  });
  it("names a price from a piece weight as an estimate when the plan buys it", () => {
    const l = { key: "k", name: "k", price: 2, offer: false, old: false };
    const p = plan(5, {
      priceSum: 5,
      stores: [
        {
          id: "x",
          name: "X",
          nothingToBuy: false,
          sum: 5,
          items: [
            { ...l, price: 1 },
            { ...l, price: 2, estimated: 150 },
            { ...l, price: 1.5, estimatedAll: true },
            { ...l, price: 0.5 },
          ],
        },
      ],
    });
    expect(estimatedIn(p)).toBe(3.5);
  });
  it("offers the store that buys the item by substitute as a variant: a substitute covers the item (ADR 0012 addendum 03.12.2026, point 3)", () => {
    const rows = [price("butter", "x", 3), { ...price("milk", "y", 1.5), substitute: true } as PriceRow];
    const r = planShopping(two, shops, rows, req({ settings }));
    // the 2-store plan buys both, the 1-store plan counts the milk at the same 1,50: same number, one item more covered
    expect(r.byStoreCount[1]?.ranking).toBe(r.byStoreCount[0]?.ranking);
    const list = variantList(r.byStoreCount);
    expect(list.map((v) => [v.stores, v.covers])).toEqual([
      [1, undefined],
      [2, 1],
    ]);
    // the same number: the first selection is the plan with fewer stores
    expect(pickVariant(list)?.stores).toBe(1);
  });
  it("still offers the store with a real price for an item the 1-store plan can only cover by substitute", () => {
    const rows = [
      price("butter", "x", 3),
      { ...price("milk", "y", 1.5), substitute: true } as PriceRow,
      price("milk", "z", 1),
    ];
    const r = planShopping(two, [...shops, store("z", 4)], rows, req({ settings: { maxStores: 3, perKm: 0 } }));
    const list = variantList(r.byStoreCount);
    expect(list.at(-1)?.plan.stores.map((s) => s.id)).toContain("z");
    expect(list.at(-1)?.covers).toBe(1);
    // the milk costs 1 at z and is counted at 1 in the plan without z: same number, so the plan with fewer stores is selected first
    expect(pickVariant(list)?.stores).toBe(list[0].stores);
  });
  it("counts the estimate only for an item that no store sells, and leaves an item without any price out of the number", () => {
    const r = planShopping(two, shops, [price("butter", "x", 3)], req({ settings, estimate }));
    expect(r.byStoreCount[0]?.total).toBe(3);
    expect(r.byStoreCount[0]?.ranking).toBe(4.5);
    const none = planShopping(two, shops, [price("butter", "x", 3)], req({ settings }));
    expect(none.byStoreCount[0]?.ranking).toBe(3);
  });
  it("shows the same number on the variant button that orders it, with the part that is not bought named", () => {
    const list = variantList(
      planShopping(two, shops, [price("butter", "x", 3), price("milk", "y", 1)], req({ settings, estimate }))
        .byStoreCount,
    );
    for (const v of list) expect(v.total).toBe(v.plan.ranking);
    // the milk is a real price of Y, not an estimate: it is named "not in this plan", never "geschätzt"
    expect(list[0].elsewhere).toBe(1);
    expect(list[0].estimated).toBeUndefined();
  });
});

describe("variantChoices", () => {
  it("marks the shown plan and gives nothing when there is only one variant", () => {
    const list = [plan(34.2), plan(32.1)];
    expect(variantChoices(list, list[1]).map((v) => [v.stores, v.selected])).toEqual([
      [1, false],
      [2, true],
    ]);
    expect(variantChoices([plan(10), plan(11)], null)).toEqual([]);
    expect(variantChoices([null, null], null)).toEqual([]);
  });
});

describe("the variants in the view of the plan", () => {
  const input = planInput(
    "- [ ] Milch\n- [ ] Brot\n- [ ] Mehl\n",
    [
      "## A\n- Distance: 2 km\n",
      "## B\n- Distance: 3 km\n",
      "## Prices\n",
      "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
      "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
      "| A | Milch |  | 1 |  |  |  | 2026-11-20 | manual |",
      "| A | Brot |  | 1 |  |  |  | 2026-11-20 | manual |",
      "| A | Mehl |  | 1 |  |  |  | 2026-11-20 | manual |",
      "| B | Brot |  | 0.5 |  |  |  | 2026-11-20 | manual |",
    ].join("\n"),
  );
  const view = (storeCount?: number) => {
    const r = {
      today: TODAY,
      mode: "atMost" as const,
      settings: { maxStores: 3, minSaving: 0, perKm: 0 },
      ...(storeCount ? { storeCount } : {}),
    };
    return planView(runPlan(input, r), input, r)!;
  };
  it("has two variants, the cheaper one shown first and marked", () => {
    const v = view();
    expect(v.variants.map((x) => [x.stores, x.total, x.saving, x.selected])).toEqual([
      [1, 3, undefined, false],
      [2, 2.5, 0.5, true],
    ]);
    expect(v.stores).toHaveLength(2);
  });
  it("follows the chosen number: the plan below is the 1-store plan, its totals and stores", () => {
    const v = view(1);
    expect(v.variants.map((x) => x.selected)).toEqual([true, false]);
    expect(v.stores.map((s) => s.name)).toEqual(["A"]);
    expect(v.total).toBe(3);
  });
});

describe("parseStoreCount", () => {
  it("reads a stored number of stores, as a number or as text, from 1, with no upper bound (21.12.2026)", () => {
    expect(parseStoreCount(2)).toBe(2);
    expect(parseStoreCount("3")).toBe(3);
    expect(parseStoreCount(4)).toBe(4);
    expect(parseStoreCount(9)).toBe(9);
  });
  it("reads anything else as nothing remembered", () => {
    for (const v of [0, 1.5, "", " ", "x", "2.5", null, undefined, {}, [2], NaN, -1])
      expect(parseStoreCount(v)).toBeUndefined();
  });
});

describe("variantList judges by the shown number, not by the choice number (ADR 0016, choice 7)", () => {
  it("a plan with more stores whose ranking is higher is not shown, though its choice is lower", () => {
    const one = plan(2.5);
    const two = plan(1.4, { ranking: 3.4, choice: 1.4 });
    expect(planBetter(two, one)).toBe(true);
    expect(variantList([one, two]).map((v) => v.stores)).toEqual([1]);
  });
  it("a plan with a lower ranking but a higher choice is shown", () => {
    const one = plan(3, { choice: 1 });
    const two = plan(2.5, { choice: 2 });
    expect(planBetter(two, one)).toBe(false);
    expect(variantList([one, two]).map((v) => v.stores)).toEqual([1, 2]);
    expect(variantList([one, two])[1].saving).toBe(0.5);
  });
});
