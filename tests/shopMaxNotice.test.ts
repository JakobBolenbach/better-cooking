// The maximum of stores against the stores chosen by hand (#675, ADR 0012 amended 17.12.2026): the plan counts the chosen stores in the maximum and picks only the difference itself, never
// goes over the maximum on its own, and when more stores are chosen than the maximum allows it keeps them all and the page says so. Fixed data, no clock.
import { describe, expect, it } from "vitest";
import { maxNotice, pinTarget, pinnedCount } from "../src/shopMaxNotice";
import { planShopping } from "../src/shopPlan";
import { variantChoices } from "../src/shopVariants";
import type { PlanRequest, PriceRow, ShopItem, ShopStore } from "../src/shopPlan";

const TODAY = "2026-12-01";
const stores: ShopStore[] = ["A", "B", "C", "D", "E"].map((n, i) => ({
  id: n.toLowerCase(),
  name: `Markt ${n}`,
  km: i + 1,
}));
const item = (key: string, pin?: string): ShopItem => ({ key, name: key, ...(pin ? { pin } : {}) });
const price = (i: string, s: string, p: number): PriceRow => ({ item: i, store: s, price: p });
const plan = (max: number, extra: Partial<PlanRequest> = {}): PlanRequest => ({
  today: TODAY,
  mode: "atMost",
  ...extra,
  settings: { perStoreCost: 0, perKm: 0, minSaving: 0, maxStores: max },
});
// Every store is cheapest for one of the five items, so with free stores the best plan would use all five.
const KEYS = ["a1", "b1", "c1", "d1", "e1"];
const rows: PriceRow[] = stores.flatMap((st) => KEYS.map((k) => price(k, st.id, k[0] === st.id ? 1 : 3)));
const used = (r: ReturnType<typeof planShopping>) =>
  r.best?.stores
    .filter((s) => !s.nothingToBuy)
    .map((s) => s.name)
    .sort();

describe("the stores chosen by hand count in the maximum", () => {
  it("fewer chosen stores than the maximum: the plan picks only the difference itself", () => {
    const items = [item("a1", "Markt A"), ...KEYS.slice(1).map((k) => item(k))];
    const r = planShopping(items, stores, rows, plan(3));
    expect(used(r)).toHaveLength(3);
    expect(used(r)).toContain("Markt A");
    // The sets tried hold the chosen store plus at most two others: no variant has more than 3 stores.
    expect(r.byStoreCount).toHaveLength(3);
  });

  it("as many chosen stores as the maximum: no store of its own is added", () => {
    const items = [item("a1", "Markt A"), item("b1", "Markt B"), ...KEYS.slice(2).map((k) => item(k))];
    const r = planShopping(items, stores, rows, plan(2));
    expect(used(r)).toEqual(["Markt A", "Markt B"]);
    expect(r.byStoreCount).toHaveLength(2);
    expect(r.byStoreCount[0]).toBeNull();
  });

  it("more chosen stores than the maximum: all of them are visited, no store of its own is added", () => {
    const items = [
      item("a1", "Markt A"),
      item("b1", "Markt B"),
      item("c1", "Markt C"),
      ...KEYS.slice(3).map((k) => item(k)),
    ];
    const r = planShopping(items, stores, rows, plan(2));
    expect(used(r)).toEqual(["Markt A", "Markt B", "Markt C"]);
    expect(r.byStoreCount).toHaveLength(3);
    expect(r.byStoreCount.slice(0, 2)).toEqual([null, null]);
  });

  it("counts the variants: one per store count from the chosen stores up to the maximum, never one above it", () => {
    const items = [item("a1", "Markt A"), ...KEYS.slice(1).map((k) => item(k))];
    const r = planShopping(items, stores, rows, plan(4));
    const counts = variantChoices(r.byStoreCount, r.best).map((v) => v.stores);
    expect(Math.max(...counts)).toBeLessThanOrEqual(4);
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(1);
    // With five chosen stores and a maximum of 4 there is one plan and so no buttons.
    const five = planShopping(
      KEYS.map((k, i) => item(k, stores[i].name)),
      stores,
      rows,
      plan(4),
    );
    expect(used(five)).toHaveLength(5);
    expect(variantChoices(five.byStoreCount, five.best)).toEqual([]);
  });
});

describe("the sentence about too many chosen stores", () => {
  it("is absent while the chosen stores fit, and in 'Only these stores', where the user picks the stores", () => {
    expect(maxNotice(2, 3, "atMost")).toBeNull();
    expect(maxNotice(3, 3, "atMost")).toBeNull();
    expect(maxNotice(0, 1, "atMost")).toBeNull();
    expect(maxNotice(5, 3, "chosen")).toBeNull();
  });

  it("offers to raise the maximum to the number of chosen stores when the setting allows that", () => {
    expect(maxNotice(4, 3, "atMost")).toEqual({ pinned: 4, max: 3, raiseTo: 4 });
    expect(maxNotice(3, 2, "atMost")).toEqual({ pinned: 3, max: 2, raiseTo: 3 });
  });

  it("offers no raise above the highest maximum of the setting (4): the way out is to take a choice back", () => {
    expect(maxNotice(5, 4, "atMost")).toEqual({ pinned: 5, max: 4, raiseTo: null });
    expect(maxNotice(6, 3, "atMost")).toEqual({ pinned: 6, max: 3, raiseTo: null });
  });

  it("counts every store once, however many items are chosen there", () => {
    expect(pinnedCount({ 0: "Markt A", 3: "Markt A", 4: "Markt B" })).toBe(2);
    expect(pinnedCount({})).toBe(0);
  });

  it("leads to the first item chosen by hand: its line, else the item without a price", () => {
    const shown = [
      { name: "Markt A", lines: [{ item: 2 }, { item: 4 }] },
      { name: "Markt B", lines: [] },
    ];
    expect(pinTarget({ pins: { 4: "Markt A", 2: "Markt A" }, stores: shown })).toEqual({ store: "Markt A", item: 2 });
    expect(pinTarget({ pins: { 1: "Markt B" }, stores: shown })).toEqual({ store: "", item: 1, unpriced: true });
    expect(pinTarget({ pins: {}, stores: shown })).toBeNull();
  });
});
