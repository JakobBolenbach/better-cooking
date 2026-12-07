// The normal value of an item and the minimum saving per extra store (ADR 0016, owner decisions P4 and P1 of 07.12.2026). Self-written prices.
// P4: an item a store of a full-range chain has no price for counts at the middle of the regular prices of the stores (the median, offers left out), the same in
// every plan; a known price counts as it is. P1: a variant with more stores is preselected only when it saves at least the minimum per extra store.
import { describe, expect, it } from "vitest";
import { planShopping } from "../src/shopPlan";
import type { PlanRequest, PriceRow, ShopItem, ShopPlan, ShopStore } from "../src/shopPlan";
import { pickVariant, unbought, variantList } from "../src/shopVariants";

const TODAY = "2026-12-07";
const KEYS = ["milch", "mehl", "butter", "eier"];
const items: ShopItem[] = KEYS.map((key) => ({ key, name: key }));
const chain = (id: string): ShopStore => ({ id, name: id, fullRange: true });
const hand = (id: string): ShopStore => ({ id, name: id });
const price = (item: string, store: string, p: number, offer = false): PriceRow => ({
  item,
  store,
  price: p,
  ...(offer ? { from: "2026-12-07", until: "2026-12-12" } : {}),
});
const all = (store: string, p: number) => KEYS.map((k) => price(k, store, p));
const req = (settings: PlanRequest["settings"] = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  settings: { maxStores: 1, ...settings },
});
const ids = (p: ShopPlan | null | undefined) => p?.stores.filter((s) => !s.nothingToBuy).map((s) => s.id);
const three = [chain("rewe"), chain("lidl"), chain("aldi")];

describe("the normal value of an item (P4 of 07.12.2026)", () => {
  it("lets known regular prices decide: Aldi at 1,00 beats REWE at 2,00, though Lidl knows only one price", () => {
    // Under the rejected reading "every regular price counts the same" all three tied and REWE (most prices) won at 8,00.
    const r = planShopping(items, three, [...all("rewe", 2), ...all("aldi", 1), price("milch", "lidl", 1)], req());
    expect(ids(r.best)).toEqual(["aldi"]);
    expect(r.best?.total).toBe(4);
  });

  it("gives REWE no edge for publishing more prices: a store without them counts the same, and an offer below the usual price wins", () => {
    const only = planShopping(items, three, [...all("rewe", 2), price("milch", "lidl", 2)], req());
    expect(only.byStoreCount[0]?.ranking).toBe(8);
    const lidl = planShopping(items, three, [...all("rewe", 2), price("milch", "lidl", 1.5, true)], req());
    expect(ids(lidl.best)).toEqual(["lidl"]);
    // the offer 1,50 and three items at REWE's usual 2,00
    expect(lidl.best?.ranking).toBe(7.5);
  });

  it("is the middle of the regular prices: of three the middle one, of two their mean, offers left out", () => {
    // store x has no price: the milk counts there at its normal value
    const counted = (rows: PriceRow[]) =>
      planShopping([items[0]], [chain("x"), ...three], rows, { ...req(), mode: "chosen", chosen: ["x"] }).best
        ?.missing[0]?.counted;
    const odd = [price("milch", "rewe", 1.2), price("milch", "aldi", 0.8), price("milch", "lidl", 1)];
    // Lidl's offer 0,50 does not count: the middle of 0,80, 1,00 and 1,20
    expect(counted([...odd, price("milch", "lidl", 0.5, true)])).toEqual({ price: 1, kind: "real", middle: true });
    expect(counted([price("milch", "rewe", 1.2), price("milch", "aldi", 0.8)])).toEqual({
      price: 1,
      kind: "real",
      middle: true,
    });
    expect(counted([price("milch", "rewe", 1.2)])).toEqual({ price: 1.2, kind: "real", middle: true });
  });

  it("takes only the stores given: a row of a store not in the list (a switched-off chain) does not set the usual price", () => {
    const rows = [price("milch", "rewe", 2), price("milch", "kaufland", 0.5)];
    const r = planShopping([items[0]], [chain("lidl"), chain("rewe")], rows, {
      ...req(),
      mode: "chosen",
      chosen: ["lidl"],
    });
    expect(r.best?.missing[0]?.counted).toEqual({ price: 2, kind: "real", middle: true });
  });

  it("keeps coverage for hand stores and drinks markets: a plan of them misses what they have no price for", () => {
    const r = planShopping(items, [hand("hof"), chain("rewe")], [...all("rewe", 2), price("milch", "hof", 0.5)], req());
    expect(ids(r.best)).toEqual(["rewe"]);
    const hof = planShopping(items, [hand("hof")], [price("milch", "hof", 0.5)], req());
    expect(hof.best && unbought(hof.best)).toBe(3);
    const mixed = planShopping(items, [hand("hof"), chain("rewe")], [...all("rewe", 2), price("milch", "hof", 0.5)], {
      ...req({ maxStores: 2, minSaving: 0 }),
    });
    expect(mixed.byStoreCount[0]?.fullRange).toBe(true);
    expect(ids(mixed.best)?.sort()).toEqual(["hof", "rewe"]);
  });
});

/** A bare plan for the pure functions: `choice` is the number the variants are compared by. */
const bare = (choice: number): ShopPlan => ({
  stores: [],
  priceSum: choice,
  travelCost: 0,
  storeCost: 0,
  total: choice,
  ranking: choice,
  choice,
  missing: [],
});

describe("the minimum saving per extra store (P1 of 07.12.2026)", () => {
  it("preselects a further store only for at least the minimum per extra store; the other variants stay listed", () => {
    const v = variantList([bare(20), bare(17.5), bare(14)]);
    expect(v.map((x) => x.stores)).toEqual([1, 2, 3]);
    // 2 stores save 2,50 (less than 3,00), 3 stores save 6,00 against 1 store (3,00 per extra store)
    expect(pickVariant(v, undefined, 3)?.stores).toBe(3);
    expect(pickVariant(variantList([bare(20), bare(17.5), bare(14.5)]), undefined, 3)?.stores).toBe(1);
    expect(pickVariant(variantList([bare(20), bare(17)]), undefined, 3)?.stores).toBe(2);
    expect(pickVariant(variantList([bare(20), bare(17.01)]), undefined, 3)?.stores).toBe(1);
  });

  it("takes the cheapest variant with 0, and the remembered number before any minimum", () => {
    const v = variantList([bare(20), bare(19.9)]);
    expect(pickVariant(v, undefined, 0)?.stores).toBe(2);
    expect(pickVariant(v, 2, 3)?.stores).toBe(2);
  });

  it("is 3 EUR by default in the planner", () => {
    const stores = [chain("a"), chain("b")];
    const rows = [price("milch", "a", 1), price("mehl", "a", 3), price("milch", "b", 3), price("mehl", "b", 1)];
    // one store: 4,00 (both items at its own prices); both stores: 2,00, a saving of 2,00, less than 3,00
    const r = planShopping([items[0], items[1]], stores, rows, req({ maxStores: 2 }));
    expect(r.byStoreCount.map((p) => p?.ranking)).toEqual([4, 2]);
    expect(ids(r.best)).toHaveLength(1);
    expect(
      ids(planShopping([items[0], items[1]], stores, rows, req({ maxStores: 2, minSaving: 2 })).best),
    ).toHaveLength(2);
  });
});
