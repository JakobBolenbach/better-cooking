import { describe, expect, it } from "vitest";
import { planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopStore } from "../src/shopPlan";
import { pickVariant, variantList } from "../src/shopVariants";

// The substitute case of the plan variants (ADR 0016, choices 1 and 6): a store that only prices an item by a substitute product (an estimate) must
// not win a store count, be a variant or be preselected, whether the plan has 1, 2, 3 or 4 stores. Fixed data, no clock.
const TODAY = "2026-12-01";
const item = (key: string): ShopItem => ({ key, name: key });
const store = (id: string): ShopStore => ({ id, name: id.toUpperCase() });
const price = (itemKey: string, s: string, p: number, extra: Partial<PriceRow> = {}): PriceRow => ({
  item: itemKey,
  store: s,
  price: p,
  ...extra,
});
const req = (maxStores: number, extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  settings: { maxStores },
  ...extra,
});

// p is the cheapest for a, q for b, r for c; onion o is priced only by a substitute of store g (1,50), which sells nothing else cheaply.
const items = [item("a"), item("b"), item("c"), item("o")];
const stores = [store("p"), store("q"), store("r"), store("g")];
const rows: PriceRow[] = [
  price("a", "p", 1),
  price("a", "q", 2),
  price("a", "r", 2),
  price("a", "g", 3),
  price("b", "p", 3),
  price("b", "q", 1),
  price("b", "r", 2),
  price("b", "g", 3),
  price("c", "p", 3),
  price("c", "q", 3),
  price("c", "r", 1),
  price("c", "g", 3),
  price("o", "g", 1.5, { substitute: true }),
];

describe("a store that only has a substitute is never part of a variant or the first selection", () => {
  it.each([2, 3, 4])("with up to %i stores: no variant and no preselected plan holds g", (maxStores) => {
    const r = planShopping(items, stores, rows, req(maxStores));
    const list = variantList(r.byStoreCount);
    for (const v of list) expect(v.plan.stores.map((s) => s.id)).not.toContain("g");
    expect(r.best?.stores.map((s) => s.id)).not.toContain("g");
    // the plans without g each save more than the one with fewer stores, none gains by the estimate
    expect(list.map((v) => v.stores)).toEqual([1, 2, 3].slice(0, Math.min(maxStores, 3)));
  });
  it("counts the onion at its estimate of 1,50 in every one of the three variants", () => {
    const r = planShopping(items, stores, rows, req(4));
    const list = variantList(r.byStoreCount);
    expect(list.map((v) => [v.stores, v.total])).toEqual([
      [1, 6.5],
      [2, 5.5],
      [3, 4.5],
    ]);
    expect(pickVariant(list)?.stores).toBe(3);
  });
});

describe("an item that only one store sells, at a real price (the question of the first selection)", () => {
  it("x is cheaper for a, only z sells b: the plan that buys b costs the same as the one that leaves it out, the tie selects the plan with fewer stores that leaves it out", () => {
    const two = [item("a"), item("b")];
    const shops = [store("x"), store("z")];
    const r = planShopping(two, shops, [price("a", "x", 1), price("b", "z", 2)], req(2));
    const list = variantList(r.byStoreCount);
    // x alone: a 1,00 and b counted at its real 2,00 of z = 3,00; x and z: a 1,00 + b 2,00 = 3,00: same number, 1 item more bought
    expect(list.map((v) => [v.stores, v.total, v.covers])).toEqual([
      [1, 3, undefined],
      [2, 3, 1],
    ]);
    expect(pickVariant(list)?.stores).toBe(1);
    expect(r.best?.stores.map((s) => s.id)).toEqual(["x"]);
    expect(pickVariant(list, 2)?.plan.missing).toHaveLength(0);
  });
});
