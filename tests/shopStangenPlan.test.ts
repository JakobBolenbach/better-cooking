// "Stangen" of leek count pieces of leek in the plan (#347). Self-written notes and prices.
import { describe, expect, it } from "vitest";
import { plan } from "./shopUnitsPlanHelper";

describe("Stangen Lauch in the plan", () => {
  it("3 Stangen Lauch against a per-kg row is 3 x 200 g, in one pack, priced", () => {
    const { line } = plan("- [ ] 3 Stangen Lauch\n", "Lauch |  | 2.00 | 1 kg |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ packs: 1, estimated: 600, price: 2 });
  });
  it("3 Stangen Lauch against a per-piece row never prices one leek for three", () => {
    const { line } = plan("- [ ] 3 Stangen Lauch\n", "Lauch |  | 0.80 | 1 Stück |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ packs: 3, price: 2.4 });
  });
});

describe("Stangen of an item without a piece weight in the plan", () => {
  it("2 Stangen Rhabarber against a per-piece row is 2 pieces, priced", () => {
    const { line } = plan("- [ ] 2 Stangen Rhabarber\n", "Rhabarber |  | 1.99 | 1 Stück |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ packs: 2, price: 3.98 });
  });
});
