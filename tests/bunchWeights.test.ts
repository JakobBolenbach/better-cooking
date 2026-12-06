// Bunch weights of herbs (#429, ADR 0016): a weight against a row in bunches is priced through the typical bunch weight, as an estimate.
import { describe, expect, it } from "vitest";
import { ingredientKey } from "../src/ingredientKey";
import { bunchWeight } from "../src/pieceWeights";
import { plan } from "./shopUnitsPlanHelper";
import { lineFacts } from "../src/ui/shopPlanParts";
import { estimatedIn } from "../src/shopVariants";

const row = (item: string, amount: string, price: string) =>
  `${item} |  | ${price} | ${amount} |  |  | 2026-11-20 | manual`;
const w = (name: string) => bunchWeight(ingredientKey(name));

describe("bunchWeight", () => {
  it.each([
    ["Petersilie", 50],
    ["glatte Petersilie", 50],
    ["parsley", 50],
    ["Schnittlauch", 30],
    ["Basilikum", 30],
    ["Dill", 25],
    ["Koriander", 25],
    ["Minze", 30],
    ["Salbei", 40],
    ["Oregano", 20],
    ["Rosmarin", 30],
  ])("%s is %i g", (name, grams) => expect(w(name)).toBe(grams));

  it("has none for a herb without a source, a dried herb, a product or another ingredient", () => {
    expect(w("Thymian")).toBeUndefined();
    expect(w("getrockneter Oregano")).toBeUndefined();
    expect(w("Basilikumpesto")).toBeUndefined();
    expect(w("Möhren")).toBeUndefined();
  });
});

describe("a weight of a herb against a row in bunches", () => {
  it("prices 80 g parsley as 2 bunches of 50 g, estimated, and names the bunch weight", () => {
    const { line, view } = plan("- [ ] 80 g Petersilie\n", row("Petersilie", "1 Bund", "0.99"));
    expect(line).toMatchObject({ packs: 2, price: 1.98, estimated: 80, bunchGrams: 50 });
    expect(line?.unchecked).toBeUndefined();
    expect(view?.stores[0].lines[0]).toMatchObject({ bunchGrams: 50 });
  });

  it("says the exact weight once and marks only the bunches as estimated", () => {
    const { view } = plan("- [ ] 80 g Petersilie\n", row("Petersilie", "1 Bund", "0.99"));
    const line = view!.stores[0].lines[0];
    expect(line).toMatchObject({ need: "80 g", bunches: 2, bunchGrams: 50 });
    expect(line.estimatedNeed).toBeUndefined();
    const facts = lineFacts(line);
    expect(facts).toContain("you need 80 g, ≈ 2 bunches (1 bunch ≈ 50 g, estimated)");
    expect(facts).not.toContain("you need ≈");
    expect(facts.match(/estimated/g)).toHaveLength(1);
  });

  it("rounds the bunches up and counts a row of several bunches as packs", () => {
    expect(plan("- [ ] 20 g Petersilie\n", row("Petersilie", "1 Bund", "0.99")).line).toMatchObject({
      packs: 1,
      price: 0.99,
    });
    expect(plan("- [ ] 150 g Petersilie\n", row("Petersilie", "2 Bund", "1.50")).line).toMatchObject({
      packs: 2,
      price: 3,
    });
    expect(plan("- [ ] 100 g Petersilie\n", row("Petersilie", "2 Bund", "1.50")).line).toMatchObject({
      packs: 1,
      price: 1.5,
    });
  });

  it("counts the estimate in the part of the total that is estimated", () => {
    const { result } = plan("- [ ] 80 g Petersilie\n", row("Petersilie", "1 Bund", "0.99"));
    expect(result.best && estimatedIn(result.best)).toBe(1.98);
  });

  it("keeps the old unchecked pack for a pot, a herb without a bunch weight and a need in millilitres", () => {
    expect(plan("- [ ] 20 g Basilikum\n", row("Basilikum", "1 Topf", "1.99")).line).toMatchObject({
      unchecked: true,
      packs: 1,
    });
    expect(plan("- [ ] 20 g Thymian\n", row("Thymian", "1 Bund", "1.29")).line).toMatchObject({
      unchecked: true,
      packs: 1,
    });
    expect(plan("- [ ] 20 ml Petersilie\n", row("Petersilie", "1 Bund", "0.99")).line).toMatchObject({
      unchecked: true,
    });
  });

  it("lets an exact row of the store win and leaves another ingredient alone", () => {
    const exact = plan(
      "- [ ] 50 g Petersilie\n",
      row("Petersilie", "1 Bund", "0.99"),
      row("Petersilie", "25 g", "0.40"),
    );
    expect(exact.line).toMatchObject({ packs: 2, price: 0.8 });
    expect(exact.line?.bunchGrams).toBeUndefined();
    expect(plan("- [ ] 1 kg Möhren\n", row("Möhren", "1 Bund", "1.49")).result.best?.missing).toHaveLength(1);
  });
});
