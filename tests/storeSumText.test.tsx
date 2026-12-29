// @vitest-environment jsdom
// The sum beside a store (#718): a sum that leaves items without a price out is an estimate and says how many it counts, on the plan page as on the list. Self-written data.
import { describe, expect, it } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { setLanguage } from "../src/i18n";
import { sumText } from "../src/shopPlanAdvice";
import type { PlanView, StoreView } from "../src/shopPlanView";
import { StoreSections } from "../src/ui/shopPlanStores";
import { Breakdown } from "../src/ui/shopPlanTotal";

const plain = (s: string) => s.replace(/\u00a0/g, " ");

describe("sumText", () => {
  it("says for how many items a partial sum stands, in both languages", () => {
    setLanguage("de");
    expect(plain(sumText(12.34, false, { priced: 6, of: 8 }))).toBe("ca. 12,34 € für 6 von 8");
    setLanguage("en");
    expect(plain(sumText(12.34, false, { priced: 6, of: 8 }))).toBe("approx. €12.34 for 6 of 8");
  });
  it("leaves a complete sum as it was", () => {
    setLanguage("en");
    expect(sumText(12.34, false, { priced: 8, of: 8 })).toBe("€12.34");
    expect(sumText(12.34, true)).toBe("approx. €12.34");
  });
});

describe("the sum of a store on the plan page", () => {
  type Line = StoreView["lines"][number];
  const line = (item: number, over: Partial<Line> = {}) => ({ item, title: `x${item}`, price: 1, ...over }) as Line;
  const store = (name: string, lines: Line[]): StoreView => ({
    name,
    nothingToBuy: false,
    sum: lines.length,
    lines,
  });
  const heads = (
    stores: StoreView[],
    pins: Record<number, string>,
    items: number,
    standIns: PlanView["standIns"] = {},
  ) => {
    setLanguage("en");
    const root = document.createElement("div");
    const view = { stores, pins, standIns, itemNames: Array.from({ length: items }, (_, i) => `x${i}`) };
    void act(() => render(h(StoreSections, { view }), root));
    return [...root.querySelectorAll(".rz-ek-laden-kopf")].map(
      (k) => k.querySelector(".rz-ek-laden-summe")?.textContent ?? null,
    );
  };

  it("counts the items without a price where the list puts them: the chosen store, else the main store", () => {
    const stores = [store("A", [line(0), line(1)]), store("B", [line(2)])];
    // item 3 is chosen for B by hand, item 4 is nobody's and stands in the main store A
    expect(heads(stores, { 3: "B" }, 5)).toEqual(["approx. €2.00 for 2 of 3", "approx. €1.00 for 1 of 2"]);
  });

  it("counts a substitute price as a price: only an item without any leaves the sum partial (#732)", () => {
    expect(heads([store("A", [line(0), line(1, { substitute: true })])], {}, 2)).toEqual(["approx. €2.00"]);
  });

  it("adds the estimate of an item the plan does not buy to the store where it stands (#732)", () => {
    const standIns = { 1: { price: 0.5, source: "reference", from: "Aldi Nord" } } as const;
    expect(heads([store("A", [line(0)])], {}, 2, standIns)).toEqual(["approx. €1.50"]);
  });

  it("says apart what is estimated and what is the price of another store, and never “without a price” for either", () => {
    setLanguage("en");
    const root = document.createElement("div");
    const standIns: PlanView["standIns"] = {
      1: { price: 0.5, source: "reference", from: "Aldi Nord" },
      2: { price: 2, source: "elsewhere", from: "Kaufland" },
      3: { price: 1, source: "elsewhere", from: "REWE" },
    };
    const view = { stores: [store("A", [line(0)])], pins: {}, standIns, itemNames: ["x0", "x1", "x2", "x3"] };
    void act(() => render(h(StoreSections, { view }), root));
    const notes = [...root.querySelectorAll(".rz-ek-laden-stand")].map((p) => plain(p.textContent ?? ""));
    expect(notes).toEqual([
      "Includes an estimated €0.50 for 1 item.",
      "Includes €3.00 for 2 items at prices of Kaufland and REWE.",
    ]);
  });

  it("says “approx.” for a complete sum that holds an estimate, and not for one that holds none", () => {
    const guess = { estimatedPieces: 2 } as Partial<Line>;
    expect(heads([store("A", [line(0, guess)]), store("B", [line(1)])], {}, 2)).toEqual(["approx. €1.00", "€1.00"]);
  });

  it("shows no sum for a store with unpriced items only, not zero", () => {
    expect(heads([store("A", [])], { 0: "A" }, 1)).toEqual([null]);
  });
});

describe("the real prices counted in the breakdown (ADR 0016, A2)", () => {
  it("counts the price of another store as a real one, an estimate not", () => {
    setLanguage("en");
    const root = document.createElement("div");
    const view = {
      standIns: {
        2: { price: 1, source: "elsewhere", from: "Kaufland" },
        3: { price: 1, source: "reference", from: "Aldi Nord" },
      },
      shown: 4,
      total: 2,
      priceSum: 2,
      estimated: 1,
      boughtEstimated: 0,
      elsewhere: 1,
      storeCost: 0,
      travelCost: 0,
      travelCounted: true,
      missingLeftOut: 0,
      noDistance: [],
      withDistance: 0,
    } as unknown as PlanView;
    void act(() => render(h(Breakdown, { view, totals: { known: 2, priced: 4, open: 5 } }), root));
    void act(() => root.querySelector("summary")?.click());
    expect(plain(root.textContent ?? "")).toContain("Real prices for 3 of your 5 items.");
  });
});
