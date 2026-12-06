import { describe, expect, it } from "vitest";
import { planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopStore } from "../src/shopPlan";
import { pickVariant, variantList } from "../src/shopVariants";

// The substitute case of the plan variants (ADR 0016, choices 1 and 6, and ADR 0012 addendum 03.12.2026, point 3): a store that prices an item by a substitute
// product (an estimate) counts as having the item, so a plan that buys it covers the item and wins its store count over a plan that leaves it out. Fixed data, no clock.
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

// p is the cheapest for a, q for b, r for c; onion o is priced only by a substitute of store g (1,50), which sells nothing else cheaply (3,00 each).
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

describe("a store that only has a substitute covers the item (ADR 0012 addendum 03.12.2026, point 3, confirmed by the owner 05.12.2026)", () => {
  it.each([2, 3, 4])("with up to %i stores: every plan that is offered buys o, so it holds g", (maxStores) => {
    const r = planShopping(items, stores, rows, req(maxStores));
    const list = variantList(r.byStoreCount);
    for (const v of list) {
      expect(v.plan.missing).toHaveLength(0);
      expect(v.plan.stores.map((s) => s.id)).toContain("g");
    }
    expect(r.best?.stores.map((s) => s.id)).toContain("g");
    expect(list.map((v) => v.stores)).toEqual([1, 2, 3, 4].slice(0, maxStores));
  });
  it("counts the onion at its estimate of 1,50 in every variant, and the cheapest variant is selected", () => {
    const r = planShopping(items, stores, rows, req(4));
    const list = variantList(r.byStoreCount);
    // g alone buys a, b, c at 3,00 each plus o: 10,50; each further store buys one more item at a lower price
    expect(list.map((v) => [v.stores, v.total])).toEqual([
      [1, 10.5],
      [2, 6.5],
      [3, 5.5],
      [4, 4.5],
    ]);
    expect(list.map((v) => v.estimated)).toEqual([1.5, 1.5, 1.5, 1.5]);
    expect(pickVariant(list)?.stores).toBe(4);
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

describe("an item that only one store sells, at a real price, with three stores (the order is items first, then the number)", () => {
  it("p and q split a and b, only g sells o: the plan without o is no variant at any store count, so the plan that buys o is offered and selected", () => {
    const three = [item("a"), item("b"), item("o")];
    const shops = [store("p"), store("q"), store("g")];
    const rowsThree = [
      price("a", "p", 1),
      price("b", "p", 3),
      price("a", "q", 3),
      price("b", "q", 1),
      price("a", "g", 3),
      price("b", "g", 3),
      price("o", "g", 2),
    ];
    const r = planShopping(three, shops, rowsThree, req(3));
    const list = variantList(r.byStoreCount);
    // {p,q} buys a and b for 2,00 (a at p 1, b at q 1) and leaves o out: its number is 2,00 plus o at its real 2,00 of g = 4,00, the same as {p,q,g} (1 + 1 + 2).
    // The 2-store winner is {p,g} (6,00, buys o) because items covered come first, so {p,q} is no variant and the tie is never shown; {p,q,g} is the 3-store variant.
    expect(list.map((v) => [v.stores, v.total, v.plan.missing.length])).toEqual([
      [1, 8, 0],
      [2, 6, 0],
      [3, 4, 0],
    ]);
    expect(pickVariant(list)?.stores).toBe(3);
    // with up to 2 stores {p,q} exists at the number 4,00 but is not offered: it leaves o out, and {p,g} at 6,00 buys it (the owner's order: items first, then the number)
    const two = variantList(planShopping(three, shops, rowsThree, req(2)).byStoreCount);
    expect(pickVariant(two)?.total).toBe(6);
  });
});

describe("an item bought by a substitute product counts as covered (ADR 0012 addendum 03.12.2026, point 3, confirmed by the owner 05.12.2026)", () => {
  it("only g prices o, by a substitute: the plan that buys o is the winner of its store count and shown with 'covers 1'", () => {
    const two = [item("a"), item("o")];
    const shops = [store("x"), store("g")];
    const r = planShopping(
      two,
      shops,
      [price("a", "x", 1), price("a", "g", 3), price("o", "g", 1.5, { substitute: true })],
      req(2),
    );
    // g alone buys a (3,00) and o by the substitute (1,50) = 4,50; x alone buys a and counts o at the estimate: 2,50 with o missing. Covered comes first.
    expect(r.byStoreCount[0]?.stores.map((s) => s.id)).toEqual(["g"]);
    const list = variantList(r.byStoreCount);
    expect(list.map((v) => [v.stores, v.total])).toEqual([
      [1, 4.5],
      [2, 2.5],
    ]);
    expect(list[1].saving).toBe(2);
    expect(pickVariant(list)?.plan.missing).toHaveLength(0);
  });
});
