// The short answer of the page "Shopping plan" (#647): the sentence, the one total and the parts of the total. Self-written numbers.
import { afterEach, describe, expect, it } from "vitest";
import { adviceText, breakdown, headline, headlineText, planAdvice } from "../src/shopPlanAdvice";
import { setLanguage } from "../src/i18n";
import type { PlanView, StoreView } from "../src/shopPlanView";
import type { VariantView } from "../src/shopVariants";

afterEach(() => setLanguage("en"));

const store = (name: string, items: number[] = [0]): StoreView => ({
  name,
  lines: items.map((item) => ({ item, title: `Item ${item}`, price: 1, offer: false }) as StoreView["lines"][number]),
  sum: items.length,
  nothingToBuy: items.length === 0,
});
const variant = (stores: number, total: number, over: Partial<VariantView> = {}): VariantView => ({
  stores,
  total,
  selected: false,
  ...over,
});
const view = (over: Partial<PlanView>): PlanView =>
  ({
    stores: [store("Aldi Süd", [0, 1]), store("Kaufland", [2])],
    priceSum: 0,
    total: 0,
    shown: 0,
    estimated: 0,
    boughtEstimated: 0,
    elsewhere: 0,
    storeCost: 0,
    travelCost: 0,
    travelCounted: true,
    variants: [],
    ...over,
  }) as PlanView;

const pick = (vs: VariantView[], at: number): VariantView[] => vs.map((v, i) => ({ ...v, selected: i === at }));

describe("the sentence", () => {
  it("one store is best: it is enough, and more stores save only a little", () => {
    const v = view({
      stores: [store("Aldi Süd", [0, 1, 2])],
      variants: pick([variant(1, 20), variant(2, 19.9, { saving: 0.1 })], 0),
    });
    expect(planAdvice(v, "atMost")).toEqual({ kind: "enough", n: 1, more: 2, saving: 0.1 });
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("1 store is enough: 2 stores save only €0.10.");
    setLanguage("de");
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("1 Laden reicht: 2 Läden sparen nur 0,10 €.");
  });

  it("one store is best and no further variant saves anything", () => {
    const v = view({ variants: pick([variant(1, 20), variant(2, 20.5)], 0) });
    expect(planAdvice(v, "atMost")).toEqual({ kind: "enough", n: 1, more: 0, saving: 0 });
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("1 store is enough: more stores save nothing.");
  });

  it("more stores save a lot: the sentence names the stores and the saving against one store", () => {
    const v = view({ variants: pick([variant(1, 30), variant(2, 25.8, { saving: 4.2 })], 1) });
    expect(planAdvice(v, "atMost")).toMatchObject({ kind: "saves", saving: 4.2, small: false, base: 1 });
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("Aldi Süd and Kaufland: €4.20 cheaper than one store.");
    setLanguage("de");
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("Aldi Süd und Kaufland: 4,20 € günstiger als ein Laden.");
  });

  it("more stores are shown but save only a little (the user picked them): 'only'", () => {
    const v = view({ variants: pick([variant(1, 30), variant(2, 29.5, { saving: 0.5 })], 1) });
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("Aldi Süd and Kaufland: only €0.50 cheaper than one store.");
  });

  it("the one store is shown although two are clearly cheaper: it says so", () => {
    const v = view({
      stores: [store("Aldi Süd", [0, 1, 2])],
      variants: pick([variant(1, 30), variant(2, 25, { saving: 5 })], 0),
    });
    expect(planAdvice(v, "atMost")).toEqual({ kind: "dearer", n: 1, more: 2, saving: 5 });
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("1 store: 2 stores would be €5.00 cheaper.");
  });

  it("a variant that covers more items than the one with the fewest stores says that, not a price", () => {
    const v = view({ variants: pick([variant(1, 30), variant(2, 33, { covers: 2 })], 1) });
    expect(adviceText(planAdvice(v, "atMost")!)).toBe("Aldi Süd and Kaufland: cover 2 more items than one store.");
  });

  it("the three steps add: the saving is against the first variant, not the one before", () => {
    const v = view({
      stores: [store("A"), store("B"), store("C")],
      variants: pick([variant(1, 30), variant(2, 27, { saving: 3 }), variant(3, 25, { saving: 2 })], 2),
    });
    expect(planAdvice(v, "atMost")).toMatchObject({ kind: "saves", saving: 5, base: 1 });
    expect(adviceText(planAdvice(v, "atMost")!)).toMatch(/^A, B and C: €5\.00 cheaper than one store\.$/);
  });

  it("the mode 'only these stores' compares nothing: it names the stores", () => {
    const v = view({ variants: pick([variant(1, 30), variant(2, 25, { saving: 5 })], 1) });
    expect(planAdvice(v, "chosen")).toEqual({ kind: "chosen", stores: ["Aldi Süd", "Kaufland"] });
    expect(adviceText(planAdvice(v, "chosen")!)).toBe("You shop only at Aldi Süd and Kaufland.");
  });

  it("no comparison possible (fewer than two variants): it says so, for one store and for several", () => {
    expect(adviceText(planAdvice(view({ stores: [store("Aldi Süd")] }), "atMost")!)).toBe(
      "Everything at Aldi Süd. There is no other plan to compare with.",
    );
    expect(adviceText(planAdvice(view({}), "atMost")!)).toContain("Shopping at Aldi Süd and Kaufland.");
  });

  it("no store with anything to buy: no sentence", () => {
    expect(planAdvice(view({ stores: [store("Aldi Süd", [])] }), "atMost")).toBeNull();
  });
});

describe("the one total", () => {
  it("counts the items with a price once, and says 'ca.' only when an estimate is in the number", () => {
    const v = view({ shown: 38.72, estimated: 0, stores: [store("Aldi Süd", [0, 1, 1, 2]), store("Kaufland", [3])] });
    // item 1 appears twice in the plan's lines (a mixed buy of one item): it is one item
    expect(headline(v, 12)).toEqual({ sum: 38.72, approx: false, priced: 4, of: 12 });
    expect(headlineText(headline(v, 12))).toBe("€38.72, 4 of 12 with a price");
    const e = headline({ ...v, estimated: 30.05 }, 12);
    expect(headlineText(e)).toBe("approx. €38.72, 4 of 12 with a price");
    setLanguage("de");
    expect(headlineText(e)).toBe("ca. 38,72 €, 4 von 12 mit Preis");
  });
});

describe("the parts of the total add up and each 'of which' is a subset of its line (#647)", () => {
  it("the case of the report: 'of which estimated' 30,05 is larger than 'price unknown' 28,66 because it held the estimate inside the bought items too", () => {
    const v = view({
      shown: 38.72,
      total: 10.06,
      priceSum: 10.06,
      estimated: 30.05,
      boughtEstimated: 1.39,
      fullRange: true,
    });
    const b = breakdown(v);
    expect(b).toMatchObject({
      bought: 10.06,
      boughtEstimated: 1.39,
      rest: 28.66,
      restKind: "unknown",
      restEstimated: 28.66,
    });
    expect(b.boughtEstimated).toBeLessThanOrEqual(b.bought);
    expect(b.restEstimated + b.restElsewhere).toBeLessThanOrEqual(b.rest + 0.001);
    expect(b.bought + b.rest + b.stores + b.travel).toBeCloseTo(b.total, 2);
  });

  it("a real price of another store is its own part of the rest, never in the estimate", () => {
    const v = view({
      shown: 20,
      total: 12,
      priceSum: 10,
      storeCost: 2,
      estimated: 3,
      boughtEstimated: 0,
      elsewhere: 5,
    });
    const b = breakdown(v);
    expect(b).toMatchObject({
      bought: 10,
      rest: 8,
      restKind: "notBought",
      restEstimated: 3,
      restElsewhere: 5,
      stores: 2,
    });
    expect(b.bought + b.rest + b.stores + b.travel).toBeCloseTo(20, 2);
  });

  it("travel counts only when it is part of the total", () => {
    expect(breakdown(view({ shown: 12, total: 12, priceSum: 10, travelCost: 2, travelCounted: true })).travel).toBe(2);
    expect(breakdown(view({ shown: 10, total: 10, priceSum: 10, travelCost: 2, travelCounted: false })).travel).toBe(0);
  });
});
