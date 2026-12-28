// @vitest-environment jsdom
// The sum beside a store (#718): a sum that leaves items without a price out is an estimate and says how many it counts, on the plan page as on the list. Self-written data.
import { describe, expect, it } from "vitest";
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { setLanguage } from "../src/i18n";
import { sumText } from "../src/shopPlanAdvice";
import type { StoreView } from "../src/shopPlanView";
import { StoreSections } from "../src/ui/shopPlanStores";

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
  const store = (name: string, lines: number): StoreView => ({
    name,
    nothingToBuy: false,
    sum: lines,
    lines: Array.from(
      { length: lines },
      (_, i) => ({ item: i, title: `x${i}`, price: 1 }) as StoreView["lines"][number],
    ),
  });
  const heads = (stores: StoreView[], pins: Record<number, string>) => {
    setLanguage("en");
    const root = document.createElement("div");
    void act(() => render(h(StoreSections, { stores, pins }), root));
    return [...root.querySelectorAll(".rz-ek-laden-kopf")].map(
      (k) => k.querySelector(".rz-ek-laden-summe")?.textContent ?? null,
    );
  };

  it("counts the items chosen for the store by hand that have no price there", () => {
    expect(heads([store("A", 2), store("B", 1)], { 0: "A", 7: "A" })).toEqual(["approx. €2.00 for 2 of 3", "€1.00"]);
  });

  it("shows no sum for a store with such items only, not zero", () => {
    expect(heads([store("A", 0)], { 7: "A" })).toEqual([null]);
  });
});
