// The maximum of stores against the stores chosen by hand (#675, ADR 0012 amended 17.12.2026): the plan counts the chosen stores in the maximum and picks only the difference itself, never
// goes over the maximum on its own, and when more stores are chosen than the maximum allows it keeps them all and the page says so. Fixed data, no clock.
import { describe, expect, it } from "vitest";
import { clampMax, maxNotice, pinnedCount, pinnedStops, sheetOf, wouldExceed } from "../src/shopMaxNotice";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { applyStoresEdit } from "../src/storesEdit";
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

describe("pins current behaviour: the stores chosen by hand count in the maximum", () => {
  it("fewer chosen stores than the maximum: the plan picks only the difference itself", () => {
    const items = [item("a1", "Markt A"), ...KEYS.slice(1).map((k) => item(k))];
    const r = planShopping(items, stores, rows, plan(3));
    expect(used(r)).toHaveLength(3);
    expect(used(r)).toContain("Markt A");
    // The sets tried hold the chosen store plus at most two others: no variant has more than 3 stores.
    expect(r.byStoreCount).toHaveLength(3);
  });

  it("never goes above the maximum on its own: one chosen store and a maximum of 2 give at most 2 stores, and 1 gives the chosen store alone", () => {
    const items = [item("a1", "Markt A"), ...KEYS.slice(1).map((k) => item(k))];
    expect(used(planShopping(items, stores, rows, plan(2)))).toHaveLength(2);
    expect(used(planShopping(items, stores, rows, plan(1)))).toEqual(["Markt A"]);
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

  it("names the chosen stores with an item each, and the sheet of an item: its line, else an item without a price", () => {
    const shown = [
      { name: "Markt A", lines: [{ item: 2 }, { item: 4 }] },
      { name: "Markt B", lines: [] },
    ];
    const view = {
      pins: { 4: "Markt A", 2: "Markt A", 1: "Markt B" },
      itemNames: ["a", "Milch", "Brot", "d", "Eier"],
      stores: shown,
    };
    expect(pinnedStops(view)).toEqual([
      { store: "Markt B", item: 1, name: "Milch" },
      { store: "Markt A", item: 2, name: "Brot" },
    ]);
    expect(sheetOf(shown, 2)).toEqual({ store: "Markt A", item: 2 });
    expect(sheetOf(shown, 1)).toEqual({ store: "", item: 1, unpriced: true });
    expect(pinnedStops({ ...view, pins: {} })).toEqual([]);
  });

  it("says when a choice would go over the maximum: only for a store new to the others' choices", () => {
    const pins = { 0: "Markt A", 1: "Markt B", 2: "Markt C" };
    expect(wouldExceed(pins, 3, "Markt D", 3)).toBe(4);
    expect(wouldExceed(pins, 3, "Markt A", 3)).toBeNull();
    // the item's own store does not count against it: moving item 2 from C to D keeps three
    expect(wouldExceed(pins, 2, "Markt D", 3)).toBeNull();
    expect(wouldExceed(pins, 2, "Markt D", 2)).toBe(3);
    expect(wouldExceed({}, 0, "Markt A", 1)).toBeNull();
    // the store the item is chosen at now is no new choice, even when it alone is over the maximum
    expect(wouldExceed({ ...pins, 3: "Markt D" }, 3, "Markt D", 3)).toBeNull();
  });

  it("keeps the maximum between 1 and 4", () => {
    expect([0, 1, 2.4, 2.7, 4, 5, 9, Infinity, -Infinity, -3].map(clampMax)).toEqual([1, 1, 2, 3, 4, 4, 4, 4, 1, 1]);
    expect(clampMax(Number.NaN)).toBe(3);
  });
});

describe("the number of chosen stores of a plan view", () => {
  const TODAY2 = "2026-12-01";
  const HEAD = "| Chain | Store | Address | Coordinates | Id | Use |\n| --- | --- | --- | --- | --- | --- |\n";
  const PRICES = [
    "## Prices",
    "",
    "| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    "| Penny | Milch |  | 1 |  |  |  | 2026-11-30 | manual |",
    "| Penny | Brot |  | 1 |  |  |  | 2026-11-30 | manual |",
    "| Penny | Mehl |  | 1 |  |  |  | 2026-11-30 | manual |",
  ].join("\n");
  const NOTE = `---\nplace: 50667 Musterstadt\nplace-coordinates: [51, 7]\nradius: 15\n---\n# Stores\n\n## Branches\n\n${HEAD}| Penny | Penny Nord | Weg 1, 50667 Musterstadt | 51.00100, 7.00000 | 1 | yes |\n| Kaufland | Kaufland Ost | Weg 2, 50667 Musterstadt | 51.00200, 7.00000 | 2 | no |\n| Aldi Süd | Aldi Süd West | Weg 3, 50667 Musterstadt |  | 3 | yes |\n| Rewe | Rewe Mitte | Weg 4, 50667 Musterstadt | 51.00300, 7.00000 | 4 | yes |\n\n${PRICES}\n`;
  const LIST = "# Shopping list\n\n- [ ] Milch\n- [ ] Brot\n- [ ] Mehl\n";
  const countFor = (pins: [string, string][], mode: "atMost" | "chosen" = "atMost") => {
    const note = pins.reduce(
      (t, [it, st]) => applyStoresEdit(t, { kind: "pin", edit: { kind: "set", item: it, store: st } }, "en"),
      NOTE,
    );
    const input = planInput(LIST, note, { catalogs: {}, today: TODAY2 });
    const req = { today: TODAY2, mode, chosen: ["penny"], settings: { maxStores: 2 } };
    const view = planView(runPlan(input, req), input, req);
    return view ? pinnedCount(view.pins) : -1;
  };

  it("counts a store with no price that is off the route, and every store once", () => {
    expect(
      countFor([
        ["Milch", "Penny"],
        ["Brot", "Penny"],
      ]),
    ).toBe(1);
    // Aldi Süd has no price and no position: it is visited all the same and counts
    expect(
      countFor([
        ["Milch", "Aldi Süd"],
        ["Brot", "Penny"],
        ["Mehl", "Penny"],
      ]),
    ).toBe(2);
  });

  it("does not count a choice for a store set to no: the planner ignores it", () => {
    expect(
      countFor([
        ["Milch", "Kaufland"],
        ["Brot", "Penny"],
      ]),
    ).toBe(1);
  });
});
