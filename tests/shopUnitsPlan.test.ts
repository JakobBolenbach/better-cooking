// Units in the plan (#238): spoons, cups, pinches and g against ml are priced as estimates, and the plan's need is never below the list.
// Self-written notes and prices.
import { describe, expect, it } from "vitest";
import { bundle } from "../src/shopBundle";
import { planInput, runPlan, shopItemsFromList } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { priceNeed } from "../src/shopPrices";
import { densityOf } from "../src/unitConversion";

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

describe("bunches, sheets and units that cannot be converted", () => {
  it("prices three bunches as three packs of any size", () => {
    const { line } = plan(
      "- [ ] 3 Bund Frühlingszwiebeln\n",
      "Frühlingszwiebeln |  | 0.99 | 150 g |  |  | 2026-11-20 | manual",
    );
    expect(line).toMatchObject({ packs: 3, price: 2.97 });
    expect(
      plan("- [ ] 2 Bund Petersilie\n", "Petersilie |  | 0.89 | 1 Bund |  |  | 2026-11-20 | manual").line,
    ).toMatchObject({
      packs: 2,
      price: 1.78,
    });
  });

  it("prices 12 sheets of gelatine against a pack of 6 sheets exactly, and at least one pack otherwise", () => {
    const row = (amount: string) => `Gelatine |  | 1.20 | ${amount} |  |  | 2026-11-20 | manual`;
    expect(plan("- [ ] 12 Blatt Gelatine\n", row("6 Blatt")).line).toMatchObject({ packs: 2, price: 2.4 });
    expect(plan("- [ ] 12 Blatt Gelatine\n", row("20 g")).line).toMatchObject({ packs: 1, price: 1.2 });
  });

  it("adds 1 Würfel Hefe and 10 g Hefe to 52 g: two packs of 42 g", () => {
    const { result, line } = plan(
      "- [ ] 1 Würfel Hefe\n- [ ] 10 g Hefe\n",
      "Hefe |  | 0.50 | 42 g |  |  | 2026-11-20 | manual",
    );
    expect(result.best?.missing).toHaveLength(0);
    expect(line).toMatchObject({ packs: 2, price: 1, amount: 52, unit: "g" });
  });

  it("adds 2 sticks of butter and 100 g butter to 326 g: two packs of 250 g", () => {
    const { line } = plan(
      "- [ ] 2 sticks butter\n- [ ] 100 g butter\n",
      "butter |  | 2.19 | 250 g |  |  | 2026-11-20 | manual",
    );
    expect(line).toMatchObject({ packs: 2, price: 4.38, unit: "g" });
    expect(line?.amount).toBeCloseTo(326);
  });

  it("adds 1 Becher Sahne and 100 ml Sahne to 300 ml", () => {
    const { line } = plan(
      "- [ ] 1 Becher Sahne\n- [ ] 100 ml Sahne\n",
      "Sahne |  | 0.99 | 200 ml |  |  | 2026-11-20 | manual",
    );
    expect(line).toMatchObject({ amount: 300, unit: "ml", packs: 2, price: 1.98 });
  });

  it("prices 1 TL Hefe with 1 Würfel Hefe, and a pack written in Würfel or Päckchen", () => {
    const g = plan("- [ ] 1 TL Hefe\n- [ ] 1 Würfel Hefe\n", "Hefe |  | 0.50 | 42 g |  |  | 2026-11-20 | manual");
    expect(g.result.best?.missing).toHaveLength(0);
    expect(g.line).toMatchObject({ packs: 2, price: 1 });
    const cubes = plan("- [ ] 4 Würfel Hefe\n", "Hefe |  | 1.20 | 3 Würfel |  |  | 2026-11-20 | manual");
    expect(cubes.line).toMatchObject({ packs: 2, price: 2.4 });
    const powder = plan(
      "- [ ] 2 Päckchen Backpulver\n- [ ] 1 TL Backpulver\n",
      "Backpulver |  | 0.60 | 4 Päckchen |  |  | 2026-11-20 | manual",
    );
    expect(powder.line).toMatchObject({ packs: 1, price: 0.6 });
    expect(powder.result.best?.missing).toHaveLength(0);
  });

  it("covers a herb unit without a size by any pack of the herb", () => {
    const row = "Thymian |  | 1.29 | 1 Topf |  |  | 2026-11-20 | manual";
    expect(plan("- [ ] 2 Zweige Thymian\n- [ ] 1 Bund Thymian\n", row).line).toMatchObject({ packs: 1, price: 1.29 });
    expect(plan("- [ ] 2 Zweige Thymian\n", row).line).toMatchObject({ price: 1.29 });
    expect(plan("- [ ] 2 Zweige Thymian\n- [ ] 20 g Thymian\n", row.replace("1 Topf", "30 g")).line).toMatchObject({
      packs: 1,
      amount: 20,
    });
  });

  it("prices mixed rows of one herb against a pot or a bunch, without a missing row", () => {
    const pot = "Thymian |  | 1.29 | 1 Topf |  |  | 2026-11-20 | manual";
    const mixed = plan("- [ ] 2 Zweige Thymian\n- [ ] 1 TL Thymian\n", pot);
    expect(mixed.result.best?.missing).toHaveLength(0);
    expect(mixed.line).toMatchObject({ price: 1.29 });
    const bunch = "Petersilie |  | 0.89 | 1 Bund |  |  | 2026-11-20 | manual";
    const parsley = plan("- [ ] 1 Bund Petersilie\n- [ ] 2 EL Petersilie, gehackt\n", bunch);
    expect(parsley.result.best?.missing).toHaveLength(0);
    expect(parsley.line).toMatchObject({ packs: 1, price: 0.89 });
    const basil = plan(
      "- [ ] 1 Topf Basilikum\n- [ ] 6 Blätter Basilikum\n",
      "Basilikum |  | 1.49 | 1 Topf |  |  | 2026-11-20 | manual",
    );
    expect(basil.line).toMatchObject({ packs: 1, price: 1.49 });
    // a firm amount against a pot of unknown size: one pack, marked as not checked
    const grams = plan("- [ ] 2 Zweige Thymian\n- [ ] 20 g Thymian\n", pot);
    expect(grams.line).toMatchObject({ packs: 1, price: 1.29, unchecked: true });
  });

  it("does not let a pack of unknown size beat an exact row, and only serves herbs", () => {
    const row = (item: string, amount: string, price: string) =>
      `${item} |  | ${price} | ${amount} |  |  | 2026-11-20 | manual`;
    // a herb: the exact 25 g rows win over the pot at the same store
    const basil = plan("- [ ] 50 g Basilikum\n", row("Basilikum", "1 Topf", "1.99"), row("Basilikum", "25 g", "1.29"));
    expect(basil.line).toMatchObject({ packs: 2, price: 2.58 });
    expect(basil.line?.unchecked).toBeUndefined();
    // a herb without any checked row at the store: one pack, not checked
    expect(plan("- [ ] 50 g Basilikum\n", row("Basilikum", "1 Topf", "1.99")).line).toMatchObject({
      price: 1.99,
      unchecked: true,
    });
    // another ingredient: a bunch never stands for a weight
    const carrots = plan("- [ ] 1 kg Möhren\n", row("Möhren", "1 Bund", "1.49"), row("Möhren", "per kg", "1.99"));
    expect(carrots.line).toMatchObject({ price: 1.99 });
    expect(plan("- [ ] 1 kg Möhren\n", row("Möhren", "1 Bund", "1.49")).result.best?.missing).toHaveLength(1);
  });

  it("keeps bunches when another amount of the herb stands next to them", () => {
    const bunch = "Petersilie |  | 0.89 | 1 Bund |  |  | 2026-11-20 | manual";
    const items = (list: string, row: string) => plan(list, row).result.best?.stores.flatMap((s) => s.items) ?? [];
    expect(items("- [ ] 3 Bund Petersilie\n- [ ] 20 g Petersilie\n", bunch).map((i) => i.packs)).toContain(3);
    // spoons of the herb are covered by the bought bunches
    expect(items("- [ ] 3 Bund Petersilie\n- [ ] 2 EL Petersilie\n", bunch)).toMatchObject([{ packs: 3, price: 2.67 }]);
    // a fixed piece count does not displace a bunch: two needs
    const onions = bundle([
      { key: "fruhlingszwiebel", name: "Frühlingszwiebeln", amount: 1, unit: "Bund" },
      { key: "fruhlingszwiebel", name: "Frühlingszwiebeln", amount: 2 },
    ]);
    expect(onions.map((o) => `${o.amount}${o.unit ?? ""}`).sort()).toEqual(["1Bund", "2"]);
  });

  it("never lets a pack of unknown size beat a checked price of the same store, exact or estimated", () => {
    const row = (item: string, amount: string, price: string) =>
      `${item} |  | ${price} | ${amount} |  |  | 2026-11-20 | manual`;
    // 40 g + 1 EL basil (41.5 g, 1.5 g of it converted) is priced by the 25 g rows, not by the pot
    const basil = plan(
      "- [ ] 40 g Basilikum\n- [ ] 1 EL Basilikum\n",
      row("Basilikum", "25 g", "1.29"),
      row("Basilikum", "1 Topf", "1.99"),
    );
    expect(basil.line).toMatchObject({ packs: 2, price: 2.58 });
    expect(basil.line?.unchecked).toBeUndefined();
    // 12 sheets: the exact pieces row wins over a pack in grams that is cheaper
    const gelatine = plan(
      "- [ ] 12 Blatt Gelatine\n",
      row("Gelatine", "6 Stück", "1.00"),
      row("Gelatine", "20 g", "1.20"),
    );
    expect(gelatine.line).toMatchObject({ packs: 2, price: 2 });
    expect(gelatine.line?.unchecked).toBeUndefined();
  });

  it("keeps the sheets of an ingredient that is no herb next to an amount", () => {
    const sheets = bundle([
      { key: "gelatine", name: "Gelatine", amount: 6, unit: "Blatt" },
      { key: "gelatine", name: "Gelatine", amount: 10, unit: "g" },
      { key: "gelatine", name: "Gelatine", amount: 2, unit: "Blatt" },
    ]);
    expect(sheets.map((o) => `${o.amount}${o.unit ?? ""}`).sort()).toEqual(["10g", "8Blatt"]);
    const { result, line } = plan(
      "- [ ] 6 Blatt Gelatine\n- [ ] 10 g Gelatine\n",
      "Gelatine |  | 1.00 | 6 Stück |  |  | 2026-11-20 | manual",
    );
    // the sheets are priced, the grams are shown as missing and not dropped
    expect(line).toMatchObject({ packs: 1, price: 1 });
    expect(result.best?.missing).toHaveLength(1);
    // a herb's sheet still gives way to a firm amount
    expect(
      bundle([
        { key: "basilikum", name: "Basilikum", amount: 6, unit: "Blatt" },
        { key: "basilikum", name: "Basilikum", amount: 10, unit: "g" },
      ]),
    ).toHaveLength(1);
  });

  it("3 Bund Petersilie with 20 g: three bunches and the grams, a bunch-only store takes four packs", () => {
    const bunch = "Petersilie |  | 0.89 | 1 Bund |  |  | 2026-11-20 | manual";
    const lines = plan("- [ ] 3 Bund Petersilie\n- [ ] 20 g Petersilie\n", bunch).result.best?.stores[0]?.items ?? [];
    expect(lines.map((i) => i.packs).sort()).toEqual([1, 3]);
    expect(lines.reduce((t, i) => t + i.price, 0)).toBeCloseTo(3.56);
  });

  it("reads a bracket of a cup or slice as a size only when it is a weight or volume", () => {
    const keep = (line: string) => shopItemsFromList(line).map((i) => `${i.name}|${i.amount}|${i.unit}`);
    expect(keep("- [ ] 2 Scheiben Ingwer (2 cm)\n")).toEqual(["Ingwer (2 cm)|2|Scheiben"]);
    expect(keep("- [ ] 1 Becher Joghurt (3,5 %)\n")).toEqual(["Joghurt (3,5 %)|150|g"]);
  });

  it("uses a size written on the line before the table: 1 Becher Joghurt (500 g) + 200 g Joghurt", () => {
    const { line } = plan(
      "- [ ] 1 Becher Joghurt (500 g)\n- [ ] 200 g Joghurt\n",
      "Joghurt |  | 0.89 | 500 g |  |  | 2026-11-20 | manual",
    );
    expect(line).toMatchObject({ amount: 700, unit: "g", packs: 2, price: 1.78 });
    const cream = plan(
      "- [ ] 2 Becher Sahne (à 250 g)\n- [ ] 100 ml Sahne\n",
      "Sahne |  | 0.99 | 200 ml |  |  | 2026-11-20 | manual",
    );
    expect(cream.line).toMatchObject({ unit: "g", amount: 600 });
  });

  it("marks a price whose pack was read through the table as estimated", () => {
    const { line, view } = plan("- [ ] 300 g Joghurt\n", "Joghurt |  | 0.40 | 1 Becher |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ packs: 2, price: 0.8, estimated: 300 });
    expect(view?.stores[0].lines[0].estimatedNeed).toMatch(/300/);
    const exact = plan("- [ ] 300 g Joghurt\n", "Joghurt |  | 0.40 | 150 g |  |  | 2026-11-20 | manual");
    expect(exact.line?.estimated).toBeUndefined();
  });

  it("prices a lower-case pack in sheets exactly", () => {
    const { line } = plan("- [ ] 12 Blatt Gelatine\n", "Gelatine |  | 1.20 | 6 blatt |  |  | 2026-11-20 | manual");
    expect(line).toMatchObject({ packs: 2, price: 2.4 });
    expect(line?.unchecked).toBeUndefined();
  });

  it("marks 12 sheets against a pack that does not say its sheets as unchecked, and counts pieces of a pack as sheets", () => {
    const row = (amount: string) => `Gelatine |  | 1.20 | ${amount} |  |  | 2026-11-20 | manual`;
    const unchecked = plan("- [ ] 12 Blatt Gelatine\n", row("20 g"));
    expect(unchecked.line).toMatchObject({ packs: 1, price: 1.2, unchecked: true });
    expect(unchecked.view?.stores[0].lines[0].unchecked).toBe(true);
    expect(plan("- [ ] 12 Blatt Gelatine\n", row("6 Stück")).line).toMatchObject({ packs: 2, price: 2.4 });
    expect(plan("- [ ] 12 Blatt Gelatine\n", row("6 Blatt")).line?.unchecked).toBeUndefined();
  });

  it("takes an empty Amount as the price for what the list needs, also for bunches", () => {
    expect(plan("- [ ] 3 Bund Petersilie\n", "Petersilie |  | 0.99 |  |  |  | 2026-11-20 | manual").line).toMatchObject(
      {
        price: 0.99,
      },
    );
  });
});

describe("how the plan says what was estimated", () => {
  it("marks a converted need with ≈, rounds it, and shows a pinch as 1 g", () => {
    const flour = plan("- [ ] 2 EL Mehl\n", "Mehl |  | 1.19 | 1 kg |  |  | 2026-11-20 | manual").view?.stores[0]
      .lines[0];
    expect(flour?.need).toBe("≈ 30 ml");
    expect(flour?.estimated).toMatch(/17 g/);
    const salt = plan("- [ ] 1 Prise Salz\n", "Salz |  | 0.60 | 500 g |  |  | 2026-11-20 | manual").view?.stores[0]
      .lines[0];
    expect(salt?.estimatedNeed).toBe("1 g");
    const honey = plan("- [ ] 4 EL Honig\n", "Honig |  | 8 | per kg |  |  | 2026-11-20 | manual").view?.stores[0]
      .lines[0];
    expect(honey?.title).toBe("≈ 60 ml Honig");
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

  it("a herb in grams with no sized pack at the chain is one bunch, not checkable", () => {
    const { line } = plan("- [ ] 4 oz Basilikum\n", row("Basilikum", "1 Bund", "0.99"));
    expect(line).toMatchObject({ packs: 1, price: 0.99, unchecked: true });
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
