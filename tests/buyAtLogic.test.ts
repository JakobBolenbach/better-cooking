// The pure parts of "Buy at" in the price sheet (#673): the item's price per store from the plan view, and the row the arrow keys go to.
import { describe, expect, it } from "vitest";
import { pricesOf } from "../src/ui/buyAt";
import { nextRow } from "../src/ui/buyAtChoice";
import type { PlanView } from "../src/shopPlanView";

const view = (over: Partial<PlanView>): PlanView =>
  ({
    stores: [
      {
        name: "Aldi",
        lines: [
          { item: 0, price: 1.5 },
          { item: 1, price: 2 },
        ],
      },
      {
        name: "Lidl",
        lines: [
          { item: 0, price: 1.2 },
          { item: 0, price: 0.3 },
        ],
      },
    ],
    missing: [],
    ...over,
  }) as unknown as PlanView;

describe("pricesOf", () => {
  it("gives the price of the item in each store of the plan that has a line for it, the lines of one store added", () => {
    expect(pricesOf(view({}), 0)).toEqual({ Aldi: 1.5, Lidl: 1.5 });
    expect(pricesOf(view({}), 1)).toEqual({ Aldi: 2 });
  });
  it("adds the cheapest store outside the plan, and never replaces a price of the plan", () => {
    const missing = [{ name: "Kaviar", index: 5, elsewhere: { store: "Globus", price: 9 } }];
    expect(pricesOf(view({ missing }), 5)).toEqual({ Globus: 9 });
    const same = [{ name: "Mehl", index: 1, elsewhere: { store: "Aldi", price: 1 } }];
    expect(pricesOf(view({ missing: same }), 1)).toEqual({ Aldi: 2 });
  });
  it("is empty for an item no store prices", () => {
    expect(pricesOf(view({}), 7)).toEqual({});
  });
});

describe("nextRow", () => {
  it("goes down and up round the ends, and to the ends with Home and End", () => {
    expect(nextRow("ArrowDown", 2, 3)).toBe(0);
    expect(nextRow("ArrowRight", 0, 3)).toBe(1);
    expect(nextRow("ArrowUp", 0, 3)).toBe(2);
    expect(nextRow("ArrowLeft", 2, 3)).toBe(1);
    expect(nextRow("Home", 2, 3)).toBe(0);
    expect(nextRow("End", 0, 3)).toBe(2);
  });
  it("leaves every other key alone", () => {
    expect(nextRow("Enter", 0, 3)).toBeNull();
    expect(nextRow("a", 0, 3)).toBeNull();
  });
});
