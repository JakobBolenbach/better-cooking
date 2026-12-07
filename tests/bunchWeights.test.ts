// Bunch weights of herbs (#429, ADR 0016): a weight against a row in bunches is priced through the typical bunch weight, as an estimate.
import { describe, expect, it } from "vitest";
import { ingredientKey } from "../src/ingredientKey";
import { bunchWeight } from "../src/pieceWeights";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { HEAD, plan, rows } from "./shopUnitsPlanHelper";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { packAmount } from "../src/packText";
import { lineFacts } from "../src/ui/shopPlanParts";
import { estimatedIn } from "../src/shopVariants";
import { priceNeed } from "../src/shopPrices";
import type { PriceRow } from "../src/shopPrices";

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

  it("says one bunch in the singular and takes a bunch row of 20 g to 1 bunch", () => {
    const { view } = plan("- [ ] 20 g Petersilie\n", row("Petersilie", "1 Bund", "0.99"));
    const facts = lineFacts(view!.stores[0].lines[0]);
    expect(facts).toContain("you need 20 g, ≈ 1 bunch (1 bunch ≈ 50 g, estimated)");
    expect(facts).not.toContain("1 bunches");
  });

  it("keeps the old hint as a fallback when the line has no need text", () => {
    expect(lineFacts({ bunchGrams: 50 } as Parameters<typeof lineFacts>[0])).toContain("1 bunch ≈ 50 g, estimated");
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

  it("lets an exact row of the store win even when it costs more", () => {
    const r = plan("- [ ] 25 g Petersilie\n", row("Petersilie", "1 Bund", "0.40"), row("Petersilie", "25 g", "0.60"));
    expect(r.line).toMatchObject({ price: 0.6 });
    expect(r.line?.bunchGrams).toBeUndefined();
  });
});

describe("a row per piece from a chain counts as a bunch", () => {
  const chainRow = (name: string, product?: string): PriceRow => ({
    item: ingredientKey(name),
    store: "a",
    price: 0.99,
    amount: "je Stück",
    ...(product ? { product } : {}),
  });
  const grams = (name: string, amount: number) => ({ key: ingredientKey(name), amount, unit: "g" });

  it.each(["Petersilie glatt Bund", "Bund Petersilie", "Petersilie, 1 Bund", "Petersilie glatt Bd."])(
    "prices 80 g parsley against a per-piece row titled %s as 2 bunches",
    (product) => {
      expect(priceNeed(chainRow("Petersilie", product), grams("Petersilie", 80), true)).toMatchObject({
        price: 1.98,
        packs: 2,
        estimated: 80,
        bunchGrams: 50,
        bunches: 2,
      });
    },
  );

  it("keeps the unchecked pack for a per-piece row that does not say Bund (a pot as often as a bunch) or has no title", () => {
    for (const row of [chainRow("Petersilie", "Petersilie glatt"), chainRow("Petersilie")]) {
      expect(priceNeed(row, grams("Petersilie", 80), true)).toBeNull();
      expect(priceNeed(row, grams("Petersilie", 80), true, true)).toMatchObject({ unchecked: true, packs: 1 });
    }
  });

  it.each([
    "Basilikum Bund im Topf",
    "Kräutertopf Basilikum Bund",
    "Basilikum Bund Pflanze",
    "Basilikum Bund Pesto",
    "Basilikum Bund getrocknet",
    "Basilikum Bund TK",
  ])("keeps the unchecked pack for a per-piece row titled %s (a pot or processed herb)", (product) => {
    const row = chainRow("Basilikum", product);
    expect(priceNeed(row, grams("Basilikum", 20), true)).toBeNull();
    expect(priceNeed(row, grams("Basilikum", 20), true, true)).toMatchObject({ unchecked: true, packs: 1 });
  });

  it("leaves a per-piece row of a herb without a bunch weight and a multi-piece pack alone", () => {
    expect(priceNeed(chainRow("Thymian", "Thymian Bund"), grams("Thymian", 20), true)).toBeNull();
    expect(priceNeed({ ...chainRow("Petersilie"), amount: "6 Stück" }, grams("Petersilie", 80), true)).toBeNull();
  });
});

describe("a row of a chain that says Bund or Topf as its size (#429)", () => {
  const sized = (text: string, name = "Petersilie") => ({
    item: ingredientKey(name),
    store: "a",
    price: 0.99,
    amount: packAmount(text, { price: 0.99, item: `${name} glatt` }).amount ?? "",
  });
  const need = (name: string, amount: number) => ({ key: ingredientKey(name), amount, unit: "g" });

  it.each(["Je Bund", "Bund", "je Bund", "1 Bund", "Je 1 Bd."])(
    "reads %s as one bunch for a herb with a bunch weight",
    (text) => {
      expect(packAmount(text, { item: "Petersilie glatt" }).amount).toBe("1 Bund");
    },
  );
  it.each(["Je Topf", "Topf"])("reads %s as one pot for a herb", (text) => {
    expect(packAmount(text, { item: "Basilikum" }).amount).toBe("1 Topf");
  });
  it("does not read a size that only contains the word", () => {
    expect(packAmount("Bundle 3 Stück", { item: "Petersilie" }).amount).toBe("3");
    expect(packAmount("Topfpflanze", { item: "Basilikum" }).amount).toBeUndefined();
  });
  it.each(["Beispiel Lauchzwiebeln", "Radieschen", "Suppengrün", "Möhren", "Thymian"])(
    "keeps the empty amount of %s for Je Bund (ADR 0012: priced for what the list needs)",
    (item) => {
      expect(packAmount("Je Bund", { item }).amount).toBeUndefined();
      expect(packAmount("Je Bund").amount).toBeUndefined();
    },
  );
  it("keeps the empty amount of a pot of something that is no herb", () => {
    expect(packAmount("Je Topf", { item: "Lauchzwiebeln" }).amount).toBeUndefined();
  });
  it.each([
    ["Lauchzwiebeln", { key: "fruhlingszwiebel", amount: 2 }],
    ["Radieschen", { key: ingredientKey("Radieschen"), amount: 200, unit: "g" }],
    ["Möhren", { key: ingredientKey("Möhren"), amount: 300, unit: "g" }],
  ])("prices %s against Je Bund for what the list needs, as before", (name, wish) => {
    const row = {
      item: ingredientKey(name),
      store: "a",
      price: 0.45,
      amount: packAmount("Je Bund", { item: name }).amount ?? "",
    };
    expect(priceNeed(row, wish, true)).toMatchObject({ price: 0.45 });
  });

  it("prices 80 g parsley against Je Bund as 2 bunches, estimated, like a hand written 1 Bund", () => {
    expect(priceNeed(sized("Je Bund"), need("Petersilie", 80), true)).toMatchObject({
      price: 1.98,
      packs: 2,
      estimated: 80,
      bunchGrams: 50,
      bunches: 2,
    });
  });

  it.each([
    ["Petersilie", "Je Bund", { key: ingredientKey("Petersilie"), amount: 1 }],
    ["Basilikum", "Je Topf", { key: ingredientKey("Basilikum"), amount: 1, unit: "Stück" }],
    ["Schnittlauch", "Je Bund", { key: ingredientKey("Schnittlauch"), amount: 1, unit: "Pck." }],
    ["Basilikum", "Je Topf", { key: ingredientKey("Basilikum"), amount: 1, unit: "Schale" }],
  ])("still prices %s against %s for a need in a unit of its own: %j", (name, text, wish) => {
    const row = sized(text, name);
    const any = priceNeed(row, wish, true) ?? priceNeed(row, wish, true, true);
    expect(any).toMatchObject({ price: 0.99, packs: 1 });
  });
  it("counts a herb need in pieces as that many packs, any other unknown unit as one", () => {
    const row = sized("Je Topf", "Basilikum");
    const any = (wish: Parameters<typeof priceNeed>[1]) => priceNeed(row, wish, true, true);
    expect(any({ key: ingredientKey("Basilikum"), amount: 2, unit: "Stück" })).toMatchObject({ price: 1.98, packs: 2 });
    expect(any({ key: ingredientKey("Basilikum"), amount: 3 })).toMatchObject({ price: 2.97, packs: 3 });
    expect(any({ key: ingredientKey("Basilikum"), amount: 2, unit: "Schale" })).toMatchObject({
      price: 0.99,
      packs: 1,
    });
  });
  it("prices a need of Suppengrün against Je Bund of the title Suppengrün mit Petersilie as before (the item decides, not the title)", () => {
    const title = "Suppengrün mit Petersilie";
    expect(packAmount("Je Bund", { item: title }).amount).toBe("1 Bund");
    const row: PriceRow = {
      item: ingredientKey("Suppengrün"),
      store: "a",
      price: 0.99,
      amount: "1 Bund",
      product: title,
    };
    const key = ingredientKey("Suppengrün");
    for (const wish of [
      { key, amount: 1 },
      { key, amount: 200, unit: "g" },
    ]) {
      const any = priceNeed(row, wish, true) ?? priceNeed(row, wish, true, true);
      expect(any).toMatchObject({ price: 0.99 });
    }
    // A hand written row (no retailer product) keeps its amount: a gram need against 1 Bund is no price.
    expect(priceNeed({ ...row, product: undefined }, { key, amount: 200, unit: "g" }, true, true)).toBeNull();
  });
  it.each([
    ["2 Bund Suppengrün", "Suppengrün mit Petersilie", "Je Bund"],
    ["2 Bund Möhren", "Möhren mit Grün", "Je Bund"],
    ["2 Topf Rucola", "Rucola im Topf", "Je Topf"],
  ])(
    "price and packs of %s against %s agree: the row has no amount, one price and no pack count",
    (line, title, text) => {
      const name = line.replace(/^\d+ \S+ /, "");
      const input = planInput(`- [ ] ${line}\n`, HEAD + rows(row(name, text, "0.99")));
      input.prices = input.prices.map((p) => ({
        ...p,
        product: title,
        amount: packAmount(text, { item: title }).amount,
      }));
      const req = {
        today: "2026-12-01",
        mode: "atMost" as const,
        settings: { perStoreCost: 0, perKm: 0, minSaving: 0 },
      };
      const view = planView(runPlan(input, req), input, req);
      const l = view?.stores[0].lines[0];
      expect(l).toMatchObject({ price: 0.99 });
      expect(l?.packs).toBeUndefined();
    },
  );
  it("never pairs the list item Blattpetersilie (no herb by the table) with the title Petersilie glatt, so that row is not asked", () => {
    expect(scoreProduct(prepareItem("Blattpetersilie"), prepareProduct({ title: "Petersilie glatt" }))).toBeNull();
    // The other way round the row keeps its empty amount (title no herb) and is priced for what the list needs, as before.
    expect(packAmount("Je Bund", { item: "Blattpetersilie" }).amount).toBeUndefined();
    expect(scoreProduct(prepareItem("Petersilie"), prepareProduct({ title: "Blattpetersilie" }))).not.toBeNull();
  });
  it("does not price a need of another ingredient against a hand written 1 Bund by this fallback", () => {
    const row = { item: "radieschen", store: "a", price: 0.99, amount: "1 Bund" };
    expect(priceNeed(row, { key: "radieschen", amount: 200, unit: "g" }, true, true)).toBeNull();
  });

  it("keeps a pot unchecked: 20 g basil against Je Topf is one pack that cannot be checked", () => {
    const row = sized("Je Topf", "Basilikum");
    expect(priceNeed(row, need("Basilikum", 20), true)).toBeNull();
    expect(priceNeed(row, need("Basilikum", 20), true, true)).toMatchObject({ unchecked: true, packs: 1 });
  });
});

describe("the plan names the bunches also for a row per piece", () => {
  it("says you need 80 g, about 2 bunches for a per-piece row titled Bund", () => {
    const input = planInput("- [ ] 80 g Petersilie\n", HEAD + rows(row("Petersilie", "je Stück", "0.99")));
    input.prices = input.prices.map((p) => ({ ...p, product: "Petersilie glatt Bund" }));
    const req = { today: "2026-12-01", mode: "atMost" as const, settings: { perStoreCost: 0, perKm: 0, minSaving: 0 } };
    const view = planView(runPlan(input, req), input, req);
    const line = view?.stores[0].lines[0];
    expect(line).toMatchObject({ need: "80 g", bunches: 2, bunchGrams: 50, price: 1.98 });
    expect(line?.packs).toBeUndefined();
    expect(lineFacts(line as NonNullable<typeof line>)).toContain(
      "you need 80 g, ≈ 2 bunches (1 bunch ≈ 50 g, estimated)",
    );
  });
});
