// The pure parts of "Buy at" in the price sheet (#673): the store "Automatic" stands for, and the stores a product choice of the user applies at.
import { describe, expect, it } from "vitest";
import { autoOf, buyAtOf, ownChoiceAt } from "../src/ui/buyAt";
import type { PlanView } from "../src/shopPlanView";

const store = (name: string, items: number[], over: Record<string, unknown> = {}) => ({
  name,
  lines: items.map((item) => ({ item, price: 1 })),
  nothingToBuy: items.length === 0,
  ...over,
});
const view = (over: Partial<PlanView> = {}): PlanView =>
  ({
    itemNames: ["Milch", "Mehl", "Kaviar"],
    stores: [store("Aldi Nord", [0, 1]), store("REWE", [2])],
    otherStores: ["Lidl"],
    pins: {},
    storePrices: { 0: { "Aldi Nord": { price: 1 } } },
    ownChoices: {},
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
  it("names nothing where the plan has no stop, and nothing while a store is chosen by hand", () => {
    expect(autoOf(view({ stores: [] }), 0)).toBeUndefined();
    expect(autoOf(view({ pins: { 0: "REWE" } }), 0)).toBeUndefined();
  });
});

describe("buyAtOf", () => {
  const write = () => undefined;
  it("hands over the usable prices of the plan's own lookup and the auto store, and the chosen store when pinned", () => {
    const buy = buyAtOf(view(), 0, write);
    expect(buy?.auto).toEqual({ store: "Aldi Nord" });
    expect(buy?.prices).toEqual({ "Aldi Nord": { price: 1 } });
    expect(buy?.stops).toEqual(["Aldi Nord", "REWE"]);
    expect(buy?.others).toEqual(["Lidl"]);
    const pinned = buyAtOf(view({ pins: { 0: "REWE" } }), 0, write);
    expect(pinned?.current).toBe("REWE");
    expect(pinned?.auto).toBeUndefined();
  });
  it("offers nothing where the page cannot write", () => {
    expect(buyAtOf(view(), 0, undefined)).toBeUndefined();
  });
});

describe("ownChoiceAt", () => {
  it("is true for the item at the store of the user's choice only", () => {
    const v = view({ ownChoices: { 0: ["Aldi Nord"] } });
    expect(ownChoiceAt(v, 0, "Aldi Nord")).toBe(true);
    expect(ownChoiceAt(v, 0, "REWE")).toBe(false);
    expect(ownChoiceAt(v, 1, "Aldi Nord")).toBe(false);
  });
});
