// Units and packs, review round of #314: "je Stück" is one whole pack, only the fresh herb is a herb, a hand row is never displaced by a
// pack of unknown size, bunches and pots are counted apart. Self-written notes and prices.
import { describe, expect, it } from "vitest";
import type { PriceCatalog, RegularRow } from "../src/priceCatalog";
import { formatCatalog } from "../src/priceCatalogWrite";
import { parseAmount } from "../src/shopAmount";
import { bundle } from "../src/shopBundle";
import { planInput, runPlan } from "../src/shopPlanItems";
import { shopPlanDe } from "../src/strings/shopPlanDe";
import { shopPlanEn } from "../src/strings/shopPlanEn";
import { plan, row } from "./shopUnitsPlanHelper";
import { densityOf, isHerb } from "../src/unitConversion";
import { ingredientKey } from "../src/ingredientKey";

describe('a price "je Stück" is one whole pack of unknown content', () => {
  it("is told apart from a pack of pieces by the parser", () => {
    expect(parseAmount("je Stück")).toMatchObject({ size: 1, perPiece: true });
    expect(parseAmount("per piece")).toMatchObject({ perPiece: true });
    expect(parseAmount("6 Stück")?.perPiece).toBeUndefined();
    expect(parseAmount("1 Stück")?.perPiece).toBeUndefined();
  });

  it('12 sheets of gelatine or bay leaves against "je Stück" are one pack, not checkable', () => {
    for (const [item, price] of [
      ["Gelatine", "1.29"],
      ["Lorbeer", "0.99"],
    ]) {
      const { line, view } = plan(`- [ ] 12 Blatt ${item}\n`, row(item, "je Stück", price));
      expect(line).toMatchObject({ packs: 1, price: Number(price), unchecked: true });
      expect(view?.stores[0].lines[0].unchecked).toBe(true);
    }
  });

  it("still counts the sheets against a pack of pieces, and prefers it to a price per piece", () => {
    expect(plan("- [ ] 12 Blatt Gelatine\n", row("Gelatine", "6 Stück", "1.00")).line).toMatchObject({ packs: 2 });
    const both = plan(
      "- [ ] 12 Blatt Gelatine\n",
      row("Gelatine", "je Stück", "0.10"),
      row("Gelatine", "6 Stück", "1.00"),
    );
    expect(both.line).toMatchObject({ packs: 2, price: 2 });
    expect(both.line?.unchecked).toBeUndefined();
  });

  it('a plain count against "je Stück" is unchanged: 3 onions cost three pieces', () => {
    expect(plan("- [ ] 3 Zwiebeln\n", row("Zwiebeln", "je Stück", "0.30")).line).toMatchObject({ price: 0.9 });
  });
});

describe("only the fresh herb is a herb", () => {
  it.each(["petersilie", "frisch basilikum", "glatt petersilie", "basil", "fresh mint"])("%s is a herb", (k) => {
    expect(isHerb(ingredientKey(k))).toBe(true);
  });
  it.each([
    "gemahlen koriander",
    "oregano getrocknet",
    "basilikum getrocknet",
    "dill pickles",
    "basil pesto",
    "coriander seeds",
    "mint sauce",
    "dried thyme",
    "ground coriander",
    "minzsauce",
    "dillgurke",
  ])("%s is not", (k) => {
    expect(isHerb(ingredientKey(k))).toBe(false);
  });

  it("gives a spice and a product the default density, the fresh herb 0.1", () => {
    expect(densityOf(ingredientKey("Basilikum"))).toBe(0.1);
    expect(densityOf(ingredientKey("gemahlener Koriander"))).toBe(1);
    expect(densityOf(ingredientKey("dill pickles"))).toBe(1);
  });

  it("a pot per piece of fresh coriander is no price for ground coriander", () => {
    const { line, result } = plan("- [ ] 2 TL gemahlener Koriander\n", row("gemahlener Koriander", "je Stück", "1.99"));
    // no row of the herb pot serves the spice: it is missing, and no line is made
    expect(line).toBeUndefined();
    expect(result.best?.missing ?? []).toHaveLength(1);
    // the spice is not covered by a herb pot either: it needs its own pack, so the plan does not price it as a herb
    expect(
      plan("- [ ] 20 g Koriander getrocknet\n", row("Koriander getrocknet", "je Stück", "1.99")).line,
    ).toBeUndefined();
  });
});

describe("bunches and pots", () => {
  it("3 bunches against a row in sprigs or sheets are not checked; against a row in bunches they are", () => {
    expect(plan("- [ ] 3 Bund Basilikum\n", row("Basilikum", "20 Blatt", "1.00")).line).toMatchObject({
      packs: 3,
      unchecked: true,
    });
    expect(plan("- [ ] 3 Bund Basilikum\n", row("Basilikum", "1 Zweig", "1.00")).line?.unchecked).toBe(true);
    expect(plan("- [ ] 3 Bund Basilikum\n", row("Basilikum", "1 Bund", "1.00")).line?.unchecked).toBeUndefined();
  });

  it("1 Topf and 2 Bund stay two counts, each in its own unit", () => {
    const items = bundle([
      { key: "basilikum", name: "Basilikum", amount: 1, unit: "Topf" },
      { key: "basilikum", name: "Basilikum", amount: 2, unit: "Bund" },
    ]);
    expect(items.map((i) => [i.amount, i.unit])).toEqual([
      [1, "Topf"],
      [2, "Bund"],
    ]);
    // the same unit still adds up
    const same = bundle([
      { key: "basilikum", name: "Basilikum", amount: 1, unit: "Bund" },
      { key: "basilikum", name: "Basilikum", amount: 2, unit: "Bund" },
    ]);
    expect(same).toHaveLength(1);
    expect(same[0].amount).toBe(3);
  });
});

describe("a fetched pack of unknown size never takes a checked hand price away", () => {
  const regular = (r: Partial<RegularRow> & { product: string; id: string }): RegularRow => ({
    brand: "",
    price: 1,
    amount: "1 kg",
    unitPrice: "",
    seen: "2026-12-01",
    kind: "regular",
    page: "",
    ...r,
  });
  const cat = (regulars: RegularRow[]): PriceCatalog => ({
    header: {
      chain: "aldi-nord",
      fetched: "2026-12-01T10:00",
      week: { from: "2026-11-30", until: "2026-12-06" },
      sources: [],
      misses: [],
    },
    offers: [],
    regular: regulars,
  });
  const STORES = `# Stores

## Branches

| Chain | Store | Address | Coordinates | Id | Use |
| --- | --- | --- | --- | --- | --- |
| Aldi Nord | Aldi | | | | yes |
`;
  const make = (list: string, handRows: string[], regulars: RegularRow[]) =>
    planInput(
      list,
      `${STORES}
## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${handRows.join("\n")}
`,
      { catalogs: { "aldi-nord": formatCatalog(cat(regulars), "Aldi", "en") }, today: "2026-12-02" },
    );

  it("keeps the hand row in sheets against a newer fetched 20 g pack, and the plan stays checked", () => {
    const i = make(
      "- [ ] 6 Blatt Gelatine\n",
      ["| Aldi | Gelatine |  | 1.00 | 6 Stück |  |  | 2026-11-20 | manual |"],
      [regular({ product: "Gelatine", id: "g", price: 0.8, amount: "20 g" })],
    );
    const hand = i.prices.filter((p) => p.source !== "retailer page");
    expect(hand).toHaveLength(1);
    const req = { today: "2026-12-02", mode: "atMost" as const, settings: { perStoreCost: 0, perKm: 0, minSaving: 0 } };
    const line = runPlan(i, req).best?.stores[0]?.items[0];
    expect(line).toMatchObject({ price: 1 });
    expect(line?.unchecked).toBeUndefined();
  });

  it("a fetched row without unit ('je Stück', '1', '1 Stück') is a checked pack for bunches and supersedes a hand row, a sized one does not", () => {
    const hand = ["| Aldi | Petersilie |  | 1.00 | 1 Bund |  |  | 2026-11-20 | manual |"];
    const superseded = (amount: string) =>
      make("- [ ] 1 Bund Petersilie\n", hand, [
        regular({ product: "Petersilie", id: "p", price: 0.8, amount }),
      ]).prices.filter((p) => p.source !== "retailer page").length === 0;
    for (const amount of ["je Stück", "1", "1 Stück"]) expect(superseded(amount), amount).toBe(true);
    expect(superseded("10 g")).toBe(false);
    expect(superseded("6 Stück")).toBe(false);
  });

  it("still supersedes a hand row that the fetched row prices as checked", () => {
    const i = make(
      "- [ ] 20 g Gelatine\n",
      ["| Aldi | Gelatine |  | 1.00 | 20 g |  |  | 2026-11-20 | manual |"],
      [regular({ product: "Gelatine", id: "g", price: 0.8, amount: "20 g" })],
    );
    expect(i.prices.filter((p) => p.source !== "retailer page")).toHaveLength(0);
  });
});

describe("round 2 of #314", () => {
  it("bunches and pots against a row without unit are one checkable pack each: je Stück and 1", () => {
    expect(plan("- [ ] 2 Bund Petersilie\n", row("Petersilie", "je Stück", "0.99")).line).toMatchObject({ packs: 2 });
    expect(plan("- [ ] 2 Bund Petersilie\n", row("Petersilie", "je Stück", "0.99")).line?.unchecked).toBeUndefined();
    expect(plan("- [ ] 1 Topf Basilikum\n", row("Basilikum", "1", "1.49")).line?.unchecked).toBeUndefined();
    // a pack of several pieces or of a weight is not one bunch of known content
    expect(plan("- [ ] 2 Bund Petersilie\n", row("Petersilie", "6 Stück", "0.99")).line?.unchecked).toBe(true);
    expect(plan("- [ ] 2 Bund Petersilie\n", row("Petersilie", "10 g", "0.99")).line?.unchecked).toBe(true);
  });

  it("the unchecked label does not claim an unknown pack size: 2 Bund against 10 g knows the 10 g", () => {
    expect(plan("- [ ] 2 Bund Petersilie\n", row("Petersilie", "10 g", "0.99")).line?.unchecked).toBe(true);
    expect(shopPlanDe.shopPlanUnchecked).not.toMatch(/unbekannt/);
    expect(shopPlanEn.shopPlanUnchecked).not.toMatch(/unknown/);
    expect(shopPlanEn.shopPlanUnchecked).toMatch(/cannot be checked/);
  });

  it("frozen and dry herbs are no fresh herb", () => {
    for (const n of ["TK Petersilie", "dry oregano", "Basilikum getr.", "Kräutersauce Dill", "Dillgurke"])
      expect(isHerb(ingredientKey(n))).toBe(false);
    expect(isHerb(ingredientKey("Petersilie"))).toBe(true);
  });
});
