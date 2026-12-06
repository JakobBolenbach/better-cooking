// Units in the plan (#238): herb leaves, converted herb rows and bunches against sized packs. Self-written notes and prices.
import { describe, expect, it } from "vitest";
import { bundle } from "../src/shopBundle";
import { densityOf } from "../src/unitConversion";
import { plan } from "./shopUnitsPlanHelper";

describe("herb leaves, converted herb rows and bunches against sized packs", () => {
  const row = (item: string, amount: string, price: string) =>
    `${item} |  | ${price} | ${amount} |  |  | 2026-11-20 | manual`;

  it("10 leaves of basil against a pot sold per piece are one pack, not checkable", () => {
    const { line } = plan("- [ ] 10 Blätter Basilikum\n", row("Basilikum", "je Stück", "1.99"));
    expect(line).toMatchObject({ packs: 1, price: 1.99, unchecked: true });
    // a checked row of the same store still wins
    const both = plan(
      "- [ ] 10 Blätter Basilikum\n",
      row("Basilikum", "je Stück", "1.99"),
      row("Basilikum", "1 Topf", "1.49"),
    );
    expect(both.line?.price).toBeLessThanOrEqual(1.99);
    expect(both.line?.packs).toBe(1);
  });

  it("keeps counting the sheets of an ingredient that is no herb against a pack of pieces (bay leaves, gelatine)", () => {
    expect(plan("- [ ] 12 Blatt Gelatine\n", row("Gelatine", "6 Stück", "1.00")).line).toMatchObject({ packs: 2 });
    expect(plan("- [ ] 12 Blatt Lorbeer\n", row("Lorbeer", "6 Stück", "1.00")).line).toMatchObject({ packs: 2 });
  });

  it("never drops a converted row of a herb: 4 oz basil with a sprig is 5 packs of 25 g", () => {
    const items = bundle([
      { key: "basilikum", name: "Basilikum", amount: 4, unit: "oz" },
      { key: "basilikum", name: "Basilikum", amount: 1, unit: "sprig" },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].amount).toBeCloseTo(113.4);
    const { line } = plan("- [ ] 4 oz Basilikum\n- [ ] 1 Zweig Basilikum\n", row("Basilikum", "25 g", "1.29"));
    expect(line).toMatchObject({ packs: 5, price: 6.45 });
    for (const [amount, unit] of [
      [1, "cup"],
      [1, "Tasse"],
      [1, "lb"],
      [2, "fl oz"],
    ] as const) {
      const kept = bundle([
        { key: "basilikum", name: "Basilikum", amount, unit },
        { key: "basilikum", name: "Basilikum", amount: 1, unit: "Bund" },
      ]);
      expect(kept.some((o) => o.unit === "g" || o.unit === "ml")).toBe(true);
    }
  });

  it("still covers the spoons of a herb by a bought bunch", () => {
    const items = bundle([
      { key: "basilikum", name: "Basilikum", amount: 2, unit: "EL" },
      { key: "basilikum", name: "Basilikum", amount: 1, unit: "Bund" },
      { key: "basilikum", name: "Basilikum", amount: 1, unit: "Prise" },
    ]);
    expect(items.map((o) => o.unit)).toEqual(["Bund"]);
  });

  it("a herb in grams with no sized pack at the chain is one bunch, not checkable (a herb without a bunch weight)", () => {
    const { line } = plan("- [ ] 4 oz Thymian\n", row("Thymian", "1 Bund", "0.99"));
    expect(line).toMatchObject({ packs: 1, price: 0.99, unchecked: true });
  });

  it("a herb with a bunch weight is counted in bunches instead (#429)", () => {
    const { line } = plan("- [ ] 4 oz Basilikum\n", row("Basilikum", "1 Bund", "0.99"));
    expect(line).toMatchObject({ packs: 4, price: 3.96, bunchGrams: 30 });
    expect(line?.unchecked).toBeUndefined();
  });

  it("3 Bund against a sized pack is unchecked and never beats a bunch row of the same chain", () => {
    const sized = row("Petersilie", "10 g", "0.49");
    const bunch = row("Petersilie", "1 Bund", "0.89");
    expect(plan("- [ ] 3 Bund Petersilie\n", sized, bunch).line).toMatchObject({ packs: 3, price: 2.67 });
    expect(plan("- [ ] 3 Bund Petersilie\n", bunch, sized).line?.unchecked).toBeUndefined();
    expect(plan("- [ ] 3 Bund Petersilie\n", sized).line).toMatchObject({ packs: 3, price: 1.47, unchecked: true });
    // a pot row serves a bunch need exactly
    expect(plan("- [ ] 2 Bund Petersilie\n", row("Petersilie", "1 Topf", "1.00")).line?.unchecked).toBeUndefined();
  });

  it("a herb amount against a pot sold per piece is one pack, not checkable; a sized pack of the chain wins", () => {
    const pot = row("Basilikum", "je Stück", "1.99");
    expect(plan("- [ ] 4 oz Basilikum\n- [ ] 1 Zweig Basilikum\n", pot).line).toMatchObject({
      packs: 1,
      price: 1.99,
      unchecked: true,
    });
    expect(plan("- [ ] 20 g Basilikum\n", pot).line).toMatchObject({ packs: 1, price: 1.99, unchecked: true });
    expect(plan("- [ ] 1 cup Basilikum\n", pot).line).toMatchObject({ packs: 1, unchecked: true });
    const sized = row("Basilikum", "25 g", "1.29");
    const both = plan("- [ ] 20 g Basilikum\n", pot, sized).line;
    expect(both).toMatchObject({ packs: 1, price: 1.29 });
    expect(both?.unchecked).toBeUndefined();
  });

  it("a cup of herb leaves is light: 1 cup of basil is one or two 25 g packs, not ten", () => {
    const { line } = plan("- [ ] 1 cup Basilikum\n", row("Basilikum", "25 g", "1.29"));
    expect(line?.packs).toBeLessThanOrEqual(2);
    expect(densityOf("basilikum")).toBeCloseTo(0.1);
    // other ingredients keep their density
    expect(densityOf("mehl")).toBeCloseTo(0.55);
    expect(densityOf("zucker")).toBeCloseTo(0.85);
  });
});
