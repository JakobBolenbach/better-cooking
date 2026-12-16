import { describe, expect, it } from "vitest";
import { MAX_CANDIDATES, planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopStore } from "../src/shopPlan";

const TODAY = "2026-12-01";
const home = { lat: 51, lng: 7 };
const north = (km: number, east = 0) => ({ lat: 51 + km / 111.195, lng: 7 + east });
const store = (id: string, km: number | undefined, extra: Partial<ShopStore> = {}): ShopStore => ({
  id,
  name: id.toUpperCase(),
  ...(km !== undefined ? { at: north(km), stop: { name: `${id} stop` } } : {}),
  ...extra,
});
const item = (key: string): ShopItem => ({ key, name: key });
const price = (itemKey: string, s: string, p: number): PriceRow => ({ item: itemKey, store: s, price: p });
const req = (extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  home,
  settings: { perKm: 0.5, perStoreCost: 2 },
  ...extra,
});

describe("travel is the tour, not the sum of single trips", () => {
  it("costs the round trip once for two stores on the same road", () => {
    // a at 5 km, b at 10 km on the same line: the tour is 20 km, not 10 + 20
    const r = planShopping(
      [item("x"), item("y")],
      [store("a", 5), store("b", 10)],
      [price("x", "a", 1), price("y", "b", 1)],
      req({ storeCount: 2 }),
    );
    expect(r.tour).toBe(true);
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a", "b"]);
    expect(r.best?.travelCost).toBeCloseTo(20 * 1.3 * 0.5, 1);
    expect(r.best?.storeCost).toBe(2);
    expect(r.best?.route?.km).toBeCloseTo(20, 1);
    expect(r.best?.route?.order).toEqual(["a", "b"]);
    expect(r.best?.route?.legs).toHaveLength(3);
  });
  it("lists the stores of the plan in route order", () => {
    const stores = [store("far", 12), store("near", 2), store("mid", 7)];
    const items = [item("x"), item("y"), item("z")];
    const prices = [price("x", "far", 1), price("y", "near", 1), price("z", "mid", 1)];
    const r = planShopping(items, stores, prices, req({ storeCount: 3 }));
    expect(r.best?.stores.map((s) => s.id)).toEqual(["near", "mid", "far"]);
  });
  it("lets coverage win over travel: a far store that sells the missing item is taken", () => {
    const r = planShopping(
      [item("x"), item("y")],
      [store("a", 1), store("b", 40)],
      [price("x", "a", 1), price("y", "b", 1)],
      req({ settings: { perKm: 1 }, storeCount: 2 }),
    );
    expect(r.best?.missing).toEqual([]);
    expect(r.best?.stores.map((s) => s.id).sort()).toEqual(["a", "b"]);
  });
  it("takes the cheaper total on equal coverage: the near store with the dearer item beats the far one", () => {
    const r = planShopping(
      [item("x")],
      [store("near", 1), store("far", 30)],
      [price("x", "near", 3), price("x", "far", 2)],
      req(),
    );
    expect(r.best?.stores.map((s) => s.id)).toEqual(["near"]);
  });
  it("takes fewer stores on a tie", () => {
    const r = planShopping(
      [item("x"), item("y")],
      [store("a", 2), store("b", 2, { at: north(2, 0.0001) })],
      [price("x", "a", 1), price("y", "a", 1), price("x", "b", 1), price("y", "b", 1)],
      req({ settings: { perKm: 0, perStoreCost: 0 } }),
    );
    expect(r.best?.stores).toHaveLength(1);
  });
});

describe("a store that is not on the route", () => {
  it("costs the per-store cost and no km, and is named", () => {
    const r = planShopping(
      [item("x"), item("y")],
      [store("a", 5), store("local", undefined)],
      [price("x", "a", 1), price("y", "local", 1)],
      req({ storeCount: 2 }),
    );
    expect(r.best?.stores.map((s) => s.id)).toEqual(["a", "local"]);
    expect(r.best?.travelCost).toBeCloseTo(10 * 1.3 * 0.5, 1);
    expect(r.best?.storeCost).toBe(2);
    expect(r.offRoute).toEqual(["LOCAL"]);
    expect(r.best?.route?.order).toEqual(["a"]);
  });
  it("counts a hand distance of such a store as a fallback for its cost only", () => {
    const r = planShopping([item("y")], [store("local", undefined, { km: 3 })], [price("y", "local", 1)], req());
    expect(r.best?.travelCost).toBeCloseTo(6 * 0.5, 1);
    expect(r.best?.route).toBeUndefined();
  });
  it("has no route when nothing is placed", () => {
    const r = planShopping([item("y")], [store("local", undefined)], [price("y", "local", 1)], req());
    expect(r.best?.travelCost).toBe(0);
    expect(r.offRoute).toEqual(["LOCAL"]);
  });
});

describe("without a place the stores' distances count as before", () => {
  it("ignores positions and uses the one-way km", () => {
    const r = planShopping([item("x")], [store("a", 5, { km: 2 })], [price("x", "a", 1)], req({ home: undefined }));
    expect(r.tour).toBe(false);
    expect(r.best?.travelCost).toBeCloseTo(4 * 0.5, 1);
    expect(r.best?.route).toBeUndefined();
  });
});

describe("the bound of eight candidates", () => {
  const many = Array.from({ length: 10 }, (_, i) => store(`s${i}`, 1 + i));
  const items = [item("x"), item("y")];
  it("is 8", () => expect(MAX_CANDIDATES).toBe(8));
  it("keeps the strongest by coverage and says who was left out", () => {
    const prices = many.flatMap((s, i) => [price("x", s.id, 1), ...(i < 8 ? [price("y", s.id, 1)] : [])]);
    const r = planShopping(items, many, prices, req());
    expect(r.leftOut).toEqual(["S8", "S9"]);
  });
  it("keeps the `ja` chains first, then fills by coverage", () => {
    const ja = many.map((s, i) => (i === 9 ? { ...s, ja: true } : s));
    const prices = ja.flatMap((s, i) => [price("x", s.id, 1), ...(i < 8 ? [price("y", s.id, 1)] : [])]);
    const r = planShopping(items, ja, prices, req());
    expect(r.leftOut).toEqual(["S7", "S8"]);
  });
  it("counts `ja` chains in the bound: more than eight keep the strongest eight", () => {
    const allJa = many.map((s) => ({ ...s, ja: true }));
    const prices = allJa.flatMap((s, i) => [price("x", s.id, 1), ...(i >= 2 ? [price("y", s.id, 1)] : [])]);
    const r = planShopping(items, allJa, prices, req());
    expect(r.leftOut).toEqual(["S0", "S1"]);
  });
  it("searches sets of at most 4 stores with a few hundred tours, quickly", () => {
    const eight = many.slice(0, 8).map((s, i) => ({ ...s, at: north(3 + i, i % 2 ? 0.2 : -0.2) }));
    const prices = eight.flatMap((s, i) => [price(`k${i}`, s.id, 1)]);
    const list = eight.map((_, i) => item(`k${i}`));
    const t0 = Date.now();
    const r = planShopping(list, eight, prices, req({ settings: { maxStores: 4 }, storeCount: 4 }));
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(r.byStoreCount).toHaveLength(4);
    expect(r.best?.missing.length).toBe(4);
  });
});

describe("the detour hint is the marginal tour", () => {
  it("names a far store for one cheap item: its tour minus the tour without it plus the per-store cost", () => {
    const stores = [store("a", 2), store("b", 2, { at: north(2, 0.0005) }), store("far", 25)];
    const items = [item("x"), item("y"), item("z")];
    const prices = [
      price("x", "a", 1),
      price("y", "a", 1),
      price("x", "b", 1),
      price("y", "b", 1),
      price("z", "far", 0.5),
    ];
    const r = planShopping(items, stores, prices, req({ mode: "chosen", chosen: ["a", "far"] }));
    expect(r.hints).toHaveLength(1);
    expect(r.hints[0].store).toBe("FAR");
    // (2 x 25 - 2 x 2) km straight, times 1.3, times 0.5, plus 2 EUR
    expect(r.hints[0].costs).toBeCloseTo((50 - 4) * 1.3 * 0.5 + 2, 0);
  });
  it("gives no hint when the store lies on the way", () => {
    const stores = [store("a", 10), store("b", 5, { at: north(5, 0.0001) })];
    const r = planShopping(
      [item("x"), item("y")],
      stores,
      [price("x", "a", 5), price("y", "b", 5)],
      req({ mode: "chosen", chosen: ["a", "b"], settings: { perKm: 0.3, perStoreCost: 0 } }),
    );
    expect(r.hints).toEqual([]);
  });
});

describe("the detour hint counts the stores the user pinned items to (#659)", () => {
  it("takes a pinned store without a priced line into the tour, as the plan does", () => {
    // far (25 km) lies on the way to the pinned store (26 km): the extra way of far is nothing, only its per-store cost is left
    const stores = [store("a", 2), store("far", 25), store("pin", 26)];
    const items = [item("x"), item("z"), { ...item("w"), pin: "PIN" }];
    const prices = [price("x", "a", 1), price("z", "far", 0.5), price("w", "a", 1)];
    const r = planShopping(items, stores, prices, req({ mode: "chosen", chosen: ["a", "far"] }));
    expect(r.best?.stores.map((s) => s.id)).toContain("pin");
    expect(r.hints.find((h) => h.store === "FAR")?.costs).toBeCloseTo(2, 0);
  });
});
