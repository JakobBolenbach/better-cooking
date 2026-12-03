// "Stangen" in the plan (#347): a piece only when the item has a piece weight; the unit is read the same way on both sides.
// Self-written notes and prices.
import { describe, expect, it } from "vitest";
import { plan } from "./shopUnitsPlanHelper";

const row = (name: string, price: string, amount: string) =>
  `${name} |  | ${price} | ${amount} |  |  | 2026-11-20 | manual`;

describe("Stangen Lauch in the plan", () => {
  it("3 Stangen Lauch against a per-kg row is 3 x 200 g, in one pack, priced", () => {
    const { line } = plan("- [ ] 3 Stangen Lauch\n", row("Lauch", "2.00", "1 kg"));
    expect(line).toMatchObject({ packs: 1, estimated: 600, price: 2 });
  });
  it("3 Stangen Lauch against a per-piece row is 3 packs", () => {
    const { line } = plan("- [ ] 3 Stangen Lauch\n", row("Lauch", "0.80", "1 Stück"));
    expect(line).toMatchObject({ packs: 3, price: 2.4 });
  });
  it("3 Stangen Lauch against a row written 1 Stange is 3 packs, exact", () => {
    const { line } = plan("- [ ] 3 Stangen Lauch\n", row("Lauch", "0.80", "1 Stange"));
    expect(line).toMatchObject({ packs: 3, price: 2.4 });
    expect(line?.estimated).toBeUndefined();
  });
});

describe("Stangen of an item without a piece weight are not N packs", () => {
  it.each([
    ["2 Stangen Staudensellerie", "Staudensellerie", 2],
    ["2 Stangen Sellerie", "Sellerie", 2],
    ["12 Stangen grüner Spargel", "grüner Spargel", 12],
    ["2 Stangen Zitronengras", "Zitronengras", 2],
  ])("%s against a per-piece row", (need, name, n) => {
    for (const amount of ["1 Stück", "je Stück"]) {
      const { line } = plan(`- [ ] ${need}\n`, row(name, "1.99", amount));
      expect(line?.packs).not.toBe(n);
      expect(line).toBeUndefined();
    }
  });
});
