// The pure parts of "Buy at" in the price sheet (#673): the store "Automatic" stands for, and the stores a product choice of the user applies at.
import { describe, expect, it } from "vitest";
import { autoOf, buyAtOf } from "../src/ui/buyAt";
import type { PlanView } from "../src/shopPlanView";

const store = (name: string, items: number[], over: Record<string, unknown> = {}) => ({
  name,
  lines: items.map((item) => ({ item, price: 1 })),
  nothingToBuy: items.length === 0,
  ...over,
});
const view = (over: Record<string, unknown> = {}): PlanView =>
  ({
    itemNames: ["Milch", "Mehl", "Kaviar"],
    stores: [store("Aldi Nord", [0, 1]), store("REWE", [2])],
    otherStores: ["Lidl"],
    pins: {},
    search: { counts: 1, maxStores: 3, minSaving: 0 },
    storePrices: { 0: { "Aldi Nord": { price: 1 } } },
    missing: [],
    ...over,
  }) as unknown as PlanView;

describe("autoOf", () => {
  it("names the store whose line carries the item, the same on the list and on the plan page", () => {
    expect(autoOf(view(), 0)).toEqual({ store: "Aldi Nord" });
    expect(autoOf(view(), 2)).toEqual({ store: "REWE" });
  });
  it("names, for an item without a price, the store the list puts it in (the stop with most items), marked 'no price'", () => {
    expect(autoOf(view(), 7)).toEqual({ store: "Aldi Nord", noPrice: true });
  });
  it("names nothing for an item without a price when the main store is visited only for items chosen by hand", () => {
    const v = view({ stores: [store("Aldi Nord", [0, 1], { pinOnly: true })] });
    expect(autoOf(v, 7)).toBeUndefined();
  });
  it("names nothing where the plan has no stop, and nothing while a store is chosen by hand", () => {
    expect(autoOf(view({ stores: [] }), 0)).toBeUndefined();
    expect(autoOf(view({ pins: { 0: "REWE" } }), 0)).toBeUndefined();
  });
});

describe("buyAtOf", () => {
  const write = () => undefined;
  it("hands over the usable prices of the plan's own lookup and the auto store, and the chosen store when pinned", () => {
    const buy = buyAtOf(view(), 0, write, undefined, "atMost");
    expect(buy?.auto).toEqual({ store: "Aldi Nord" });
    expect(buy?.prices).toEqual({ "Aldi Nord": { price: 1 } });
    expect(buy?.stops).toEqual(["Aldi Nord", "REWE"]);
    expect(buy?.others).toEqual(["Lidl"]);
    const pinned = buyAtOf(view({ pins: { 0: "REWE" } }), 0, write, undefined, "atMost");
    expect(pinned?.current).toBe("REWE");
    expect(pinned?.auto).toBeUndefined();
  });
  it("takes the price of the item's line for the store that carries it, with its estimate mark", () => {
    const v = view({
      stores: [store("Aldi Nord", [0], { lines: [{ item: 0, price: 2.5, bunches: 1 }] })],
      storePrices: { 0: { "Aldi Nord": { price: 9 }, Lidl: { price: 1, estimate: true } } },
    });
    expect(buyAtOf(v, 0, write, undefined, "atMost")?.prices).toEqual({
      "Aldi Nord": { price: 2.5 },
      Lidl: { price: 1, estimate: true },
    });
  });
  it("offers nothing where the page cannot write", () => {
    expect(buyAtOf(view(), 0, undefined, undefined, "atMost")).toBeUndefined();
  });
});
