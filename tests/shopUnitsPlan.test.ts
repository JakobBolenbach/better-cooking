// Units in the plan (#238): spoons, cups, pinches and g against ml are priced as estimates, and the plan's need is never below the list.
// Self-written notes and prices.
import { describe, expect, it } from "vitest";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { priceNeed } from "../src/shopPrices";

const HEAD = `# Stores

## Lidl
- Distance: 2 km

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
`;
const rows = (...r: string[]) => r.map((x) => `| Lidl | ${x} |`).join("\n");
const plan = (list: string, ...prices: string[]) => {
  const input = planInput(list, HEAD + rows(...prices));
  const req = { today: "2026-12-01", mode: "atMost" as const, settings: { perStoreCost: 0, perKm: 0 } };
  const result = runPlan(input, req);
  return { result, view: planView(result, input, req), line: result.best?.stores[0]?.items[0] };
};

describe("the need of an item is at least the sum of its rows", () => {
  const list = "- [ ] 2 EL Butter\n- [ ] 50 g Butter\n- [ ] 1 TL Butter\n";
  it("2 EL + 50 g + 1 TL of butter is about 83 g, one 250 g pack, marked as estimated", () => {
    const { line, view } = plan(list, "Butter |  | 2.19 | 250 g |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ pack: "250 g", packs: 1, unit: "g" });
    expect(line?.amount).toBeCloseTo(83.25);
    expect(line?.estimated).toBeCloseTo(83.25);
    const l = view?.stores[0].lines[0];
    expect(l?.title).toBe("1 × 250 g Butter");
    expect(l?.estimatedNeed).toMatch(/83/);
    expect(l?.need).toBeUndefined();
  });

  it("takes two packs when the need passes the first pack, with the spoons counted", () => {
    const { line } = plan(
      "- [ ] 200 g Butter\n- [ ] 6 EL Butter\n",
      "Butter |  | 2.19 | 250 g |  |  | 2026-11-20 | manual",
    );
    // 200 g + 90 ml * 0.95 = 285.5 g
    expect(line).toMatchObject({ packs: 2, price: 4.38 });
  });
});

describe("spoons, cups and pinches", () => {
  it("prices 2 EL Mehl against a 1 kg pack (30 ml x 0.55 = 16.5 g)", () => {
    const { line } = plan("- [ ] 2 EL Mehl\n", "Mehl |  | 1.19 | 1 kg |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ price: 1.19, packs: 1 });
    // the need is 30 ml, priced as 16.5 g through the density of flour
    expect(line).toMatchObject({ amount: 30, unit: "ml" });
    expect(line?.estimated).toBeCloseTo(16.5);
  });

  it("prices 1 Tasse Milch against a 1 l pack and 1 Prise Salz against a 500 g pack", () => {
    expect(plan("- [ ] 1 Tasse Milch\n", "Milch |  | 1.10 | 1 l |  |  | 2026-11-20 | manual").line).toMatchObject({
      packs: 1,
      amount: 200,
      unit: "ml",
    });
    expect(plan("- [ ] 1 Prise Salz\n", "Salz |  | 0.60 | 500 g |  |  | 2026-11-20 | manual").line).toMatchObject({
      packs: 1,
      amount: 0.5,
      unit: "g",
    });
  });

  it("prices loose goods in proportion", () => {
    const { line } = plan("- [ ] 4 EL Honig\n", "Honig |  | 8 | per kg |  |  | 2026-11-20 | manual");
    // 60 ml x 1.4 = 84 g
    expect(line?.price).toBeCloseTo(0.67, 2);
  });

  it("gives a bunch of herbs one pack of any size", () => {
    const { line } = plan(
      "- [ ] 1 Bund Petersilie\n- [ ] 2 Zweige Petersilie\n",
      "Petersilie |  | 0.99 | 30 g |  |  | 2026-11-20 | manual",
    );
    expect(line).toMatchObject({ price: 0.99 });
    expect(plan("- [ ] 2 Zweige Thymian\n", "Thymian |  | 1.49 | 1 Topf |  |  | 2026-11-20 | manual").line?.price).toBe(
      1.49,
    );
  });

  it("prices a need in oz and lb against a g pack", () => {
    const { line } = plan("- [ ] 1 lb Quark\n", "Quark |  | 1.20 | 250 g |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ packs: 2, price: 2.4 });
  });
});

describe("grams against millilitres", () => {
  const milk = { key: "milch", amount: 300, unit: "g" };
  const row = { item: "milch", store: "a", price: 1.1, amount: "1 l" };
  it("prices 300 g Milch against a 1 l pack only as an estimate, in ml", () => {
    expect(priceNeed(row, milk)).toBeNull();
    expect(priceNeed(row, milk, true)).toMatchObject({ price: 1.1, estimated: 300, estimatedUnit: "ml" });
  });
  it("uses the density of the item: 100 g Olivenöl is about 109 ml", () => {
    const oil = priceNeed(
      { ...row, item: "olivenol", amount: "per l" },
      { key: "olivenol", amount: 100, unit: "g" },
      true,
    );
    expect(oil?.estimated).toBeCloseTo(108.7, 1);
  });
  it("says so in the plan: 300 g Milch against a 1 l pack", () => {
    const { view } = plan("- [ ] 300 g Milch\n", "Milch |  | 1.10 | 1 l |  |  | 2026-11-20 | manual");
    const l = view?.stores[0].lines[0];
    expect(l?.need).toBe("300 g");
    expect(l?.estimated).toMatch(/300/);
    expect(l?.estimated).toMatch(/ml/);
  });
});
