// Piece weights and their use in the plan's prices (#238): pieces against prices by weight.
import { describe, expect, it } from "vitest";
import { ingredientKey } from "../src/ingredientKey";
import { aisleOf } from "../src/aisles";
import { estimatedGrams, pieceWeight } from "../src/pieceWeights";
import { withTitledPack } from "../src/shopNeed";
import { priceForNeed, priceNeed, usablePrices, DEFAULT_SHOP_SETTINGS } from "../src/shopPrices";
import type { PriceRow } from "../src/shopPrices";
import { planInput, runPlan } from "../src/shopPlanItems";
import { planView } from "../src/shopPlanView";
import { lineFacts } from "../src/ui/shopPlanParts";

const w = (name: string) => pieceWeight(ingredientKey(name));
const row = (extra: Partial<PriceRow>): PriceRow => ({
  item: ingredientKey("Zwiebeln"),
  store: "a",
  price: 1,
  ...extra,
});
const onions = { key: ingredientKey("Zwiebeln"), amount: 2 };

describe("pieceWeight", () => {
  it.each([
    ["Zwiebeln", 100],
    ["onions", 100],
    ["rote Zwiebeln", 80],
    ["gelbe Zwiebeln", 100],
    ["Knoblauch", 50],
    ["Knoblauchzehe", 5],
    ["festkochende Kartoffeln", 100],
    ["Karotten", 80],
    ["Möhren", 80],
    ["rote Paprika", 160],
    ["Zitronen", 100],
    ["Bananen", 120],
  ])("%s weighs %s g", (name, grams) => expect(w(name)).toBe(grams));
  it("gives processed goods no weight: dried tomatoes are not a fresh tomato", () => {
    for (const n of [
      "getrocknete Tomaten",
      "geröstete Paprika",
      "eingelegte Zwiebeln",
      "sonnengetrocknete Tomaten",
      "dried tomatoes",
      "gegrillte Zucchini",
    ])
      expect(w(n), n).toBeUndefined();
  });
  it("has no weight for eggs, avocados or what it does not know", () => {
    for (const n of ["Eier", "Avocado", "Tomatenmark", "Zwiebelringe", "Mehl"]) expect(w(n)).toBeUndefined();
  });
});

describe("estimatedGrams", () => {
  it("multiplies pieces with the piece weight", () => {
    expect(estimatedGrams({ ...onions })).toBe(200);
    expect(estimatedGrams({ key: ingredientKey("Zitrone"), amount: 1.5, unit: "Stück" })).toBe(150);
  });
  it("counts a clove of garlic as a clove", () => {
    expect(estimatedGrams({ key: ingredientKey("Knoblauch"), amount: 3, unit: "Zehen" })).toBe(15);
    expect(estimatedGrams({ key: ingredientKey("Zwiebel"), amount: 3, unit: "Zehen" })).toBeUndefined();
  });
  it("gives nothing for weights, a container, no amount or an unknown item", () => {
    expect(estimatedGrams({ ...onions, unit: "g" })).toBeUndefined();
    expect(estimatedGrams({ ...onions, packOnly: true })).toBeUndefined();
    expect(estimatedGrams({ key: onions.key })).toBeUndefined();
    expect(estimatedGrams({ key: "ei", amount: 6 })).toBeUndefined();
  });
});

describe("priceNeed with piece weights", () => {
  it("prices pieces against loose goods by weight: 2 onions are 200 g of 1.50 per kg", () => {
    const r = row({ price: 1.5, amount: "per kg" });
    expect(priceNeed(r, onions)).toBeNull();
    expect(priceNeed(r, onions, true)).toMatchObject({ price: 0.3, estimated: 200 });
  });
  it("prices pieces against a pack by weight in whole packs: 12 onions are 1200 g, a 2-kg net", () => {
    expect(priceNeed(row({ price: 1.99, amount: "2 kg" }), { ...onions, amount: 12 }, true)).toMatchObject({
      price: 1.99,
      estimated: 1200,
    });
    expect(priceNeed(row({ price: 1.99, amount: "2 kg" }), { ...onions, amount: 25 }, true)).toMatchObject({
      price: 3.98,
      estimated: 2500,
    });
  });
  it("prefers an exact price: a price per piece or a pack of pieces is never estimated", () => {
    expect(priceNeed(row({ price: 0.4, amount: "per piece" }), onions, true)).toMatchObject({ price: 0.8 });
    expect(priceNeed(row({ price: 2, amount: "4" }), onions, true)).toMatchObject({ price: 2 });
  });
  it("never estimates a container, an unknown item or without the switch", () => {
    const r = row({ price: 1.5, amount: "per kg" });
    expect(priceNeed(r, { ...onions, packOnly: true }, true)).toBeNull();
    expect(priceNeed(r, { key: "ei", amount: 6 }, true)).toBeNull();
    expect(priceForNeed(r, onions)).toBeNull();
  });
});

describe("priceNeed for weight and pieces together", () => {
  const mixed = { ...onions, amount: 500, unit: "g", estimatedPart: 200, estimatedPieces: 2 };
  it("still prices a store that only has a price per piece: 300 g and 2 onions are 5 pieces", () => {
    const r = row({ price: 0.4, amount: "per piece" });
    expect(priceNeed(r, mixed)).toBeNull();
    expect(priceNeed(r, mixed, true)).toMatchObject({ price: 2, estimated: 500, need: { amount: 5 }, pieces: 5 });
    expect(priceNeed(row({ price: 2, amount: "4" }), mixed, true)?.price).toBe(4);
  });
  it("counts the packs in pieces for the price per piece", () => {
    const m = usablePrices(mixed, [row({ store: "a", price: 2, amount: "4" })], DEFAULT_SHOP_SETTINGS, "2026-12-01");
    expect(m.get("a")).toMatchObject({ price: 4, packs: 2, estimated: 500 });
  });
  it("prices by weight as before", () => {
    expect(priceNeed(row({ price: 1.5, amount: "per kg" }), mixed, true)).toEqual({ price: 0.75, estimated: 500 });
  });
});

describe("a merged need against a weight price and a price per piece at one store", () => {
  const mixed = { ...onions, amount: 500, unit: "g", estimatedPart: 200, estimatedPieces: 2 };
  const rows = [row({ price: 0.2, amount: "per piece" }), row({ price: 1.99, amount: "2 kg" })];
  it("counts the weight price as estimated and picks the cheaper per-piece price (5 pieces, 1.00)", () => {
    const m = usablePrices(mixed, rows, DEFAULT_SHOP_SETTINGS, "2026-12-01");
    expect(m.get("a")).toMatchObject({ price: 1, estimated: 500, pieces: 5 });
    const only = usablePrices(mixed, [rows[1]], DEFAULT_SHOP_SETTINGS, "2026-12-01");
    expect(only.get("a")).toMatchObject({ price: 1.99, packs: 1, estimated: 500 });
    expect(only.get("a")?.pieces).toBeUndefined();
  });
  it("keeps the weight price when it is cheaper", () => {
    const m = usablePrices(
      mixed,
      [rows[1], row({ price: 0.5, amount: "per piece" })],
      DEFAULT_SHOP_SETTINGS,
      "2026-12-01",
    );
    expect(m.get("a")).toMatchObject({ price: 1.99, packs: 1 });
  });
});

describe("usablePrices with piece weights", () => {
  const s = DEFAULT_SHOP_SETTINGS;
  it("estimates only for a store without an exact price and tells the packs", () => {
    const rows = [
      row({ store: "a", price: 1.99, amount: "2 kg" }),
      row({ store: "b", price: 0.5, amount: "per piece" }),
      row({ store: "c", price: 1.2, amount: "per kg" }),
    ];
    const m = usablePrices(onions, rows, s, "2026-12-01");
    expect(m.get("a")).toMatchObject({ price: 1.99, packs: 1, estimated: 200 });
    expect(m.get("b")).toMatchObject({ price: 1 });
    expect(m.get("b")?.estimated).toBeUndefined();
    expect(m.get("c")).toMatchObject({ price: 0.24, estimated: 200 });
    expect(m.get("c")?.packs).toBeUndefined();
  });
});

describe("the plan shows the estimate", () => {
  const STORES = `# Stores

## Aldi

## Prices

| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Aldi | Zwiebeln |  | 1.99 | 2 kg |  |  | 2026-11-20 | retailer page |
| Aldi | Möhren |  | 1.50 | per kg |  |  | 2026-11-20 | retailer page |
`;
  const view = (list: string) => {
    const input = planInput(list, STORES);
    const req = { today: "2026-12-01", mode: "atMost" as const };
    return planView(runPlan(input, req), input, req)!;
  };
  it("marks a line in pieces priced by weight with the estimated weight", () => {
    const lines = view("- [ ] 2 Zwiebeln\n- [ ] 3 Möhren\n").stores[0].lines;
    expect(lines.map((l) => l.price)).toEqual([1.99, 0.36]);
    expect(lines[0].estimated).toBe("200 g");
    expect(lines[0].packs).toEqual({ count: 1, pack: "2 kg" });
    expect(lines[1].estimated).toBe("240 g");
    expect(lines[1].title).toBe("3 Möhren");
  });
  it("shows no estimate for an amount by weight and keeps items without a piece weight missing", () => {
    const v = view("- [ ] 500 g Zwiebeln\n- [ ] 2 Eier\n");
    expect(v.stores[0].lines[0].estimated).toBeUndefined();
    expect(v.missing.map((m) => m.name)).toEqual(["Eier"]);
  });
  it("counts pieces and grams of one ingredient as one need: one net, not two", () => {
    const v = view("- [ ] 300 g Zwiebeln\n- [ ] 2 Zwiebeln\n");
    expect(v.stores[0].lines).toHaveLength(1);
    expect(v.stores[0].lines[0]).toMatchObject({
      price: 1.99,
      need: "≈ 500 g",
      estimatedPieces: 2,
      packs: { count: 1, pack: "2 kg" },
    });
    expect(v.stores[0].lines[0].estimated).toBeUndefined();
    expect(v.stores[0].sum).toBe(1.99);
  });
  it("shows the need once with a ≈ when there is no pack, and the estimated pieces", () => {
    const l = view("- [ ] 300 g Möhren\n- [ ] 2 Möhren\n").stores[0].lines[0];
    expect(l).toMatchObject({ title: "≈ 460 g Möhren", price: 0.69, estimatedPieces: 2 });
    expect(l.estimated).toBeUndefined();
  });
  it("prices 300 g and 2 cucumbers at a store that only has a price per piece", () => {
    const stores = `# Stores\n\n## Rewe\n\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Rewe | Gurken |  | 0.8 | per piece |  |  | 2026-11-20 | retailer page |\n`;
    const input = planInput("- [ ] 300 g Gurken\n- [ ] 2 Gurken\n", stores);
    const req = { today: "2026-12-01", mode: "atMost" as const };
    const v = planView(runPlan(input, req), input, req)!;
    expect(v.missing).toEqual([]);
    expect(v.stores[0].lines[0].price).toBe(2.4);
  });
  it("shows the pieces actually priced and says they are all estimated", () => {
    const stores = `# Stores\n\n## Rewe\n\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Rewe | Zwiebeln |  | 0.2 | per piece |  |  | 2026-11-20 | retailer page |\n| Rewe | Zwiebeln |  | 1.99 | 2 kg |  |  | 2026-11-20 | retailer page |\n`;
    const input = planInput("- [ ] 300 g Zwiebeln\n- [ ] 2 Zwiebeln\n", stores);
    const req = { today: "2026-12-01", mode: "atMost" as const };
    const l = planView(runPlan(input, req), input, req)!.stores[0].lines[0];
    expect(l).toMatchObject({ title: "≈ 5 Zwiebeln", price: 1, estimatedAll: 5 });
    expect(l.estimatedPieces).toBeUndefined();
    expect(l.estimated).toBeUndefined();
  });
});

describe("a weight on the list against a market that sells by the piece (#410)", () => {
  const lemons = { key: ingredientKey("Zitronen"), amount: 200, unit: "g" };
  const garlic = { key: ingredientKey("Knoblauch"), amount: 100, unit: "g" };
  const pack = (item: string, price: number, amount: string): PriceRow =>
    row({ item: ingredientKey(item), price, amount });
  it("turns 200 g lemons into 2 pieces (rounded up) and prices the pack of 5", () => {
    const r = pack("Zitronen", 1.49, "5 Stück");
    expect(priceNeed(r, lemons)).toBeNull();
    expect(priceNeed(r, lemons, true)).toMatchObject({
      price: 1.49,
      estimated: 200,
      pieces: 2,
      pieceGrams: 100,
    });
  });
  it("turns 100 g garlic into 2 bulbs and prices the pack of 3", () => {
    expect(priceNeed(pack("Knoblauch", 0.99, "3 Stück"), garlic, true)).toMatchObject({
      price: 0.99,
      pieces: 2,
    });
  });
  it("rounds up and counts the packs: 550 g lemons are 6 pieces, two packs of 5", () => {
    const rows = [pack("Zitronen", 1.49, "5 Stück")];
    const got = usablePrices({ ...lemons, amount: 550 }, rows, DEFAULT_SHOP_SETTINGS, "2026-12-01").get("a");
    expect(got).toMatchObject({ price: 2.98, pieces: 6, packs: 2, pieceGrams: 100 });
  });
  it('reads "je Stück" as one piece, like a need in pieces and the merged need do', () => {
    const tomatoes = { key: ingredientKey("Tomaten"), amount: 500, unit: "g" };
    expect(priceNeed(pack("Tomaten", 0.4, "je Stück"), { key: tomatoes.key, amount: 3 }, true)).toMatchObject({
      price: 1.2,
    });
    expect(priceNeed(pack("Tomaten", 0.4, "je Stück"), tomatoes, true)).toMatchObject({ price: 2.8, pieces: 7 });
    expect(priceNeed(pack("Zitronen", 0.4, "per piece"), lemons, true)).toMatchObject({
      price: 0.8,
      estimated: 200,
      pieces: 2,
      pieceGrams: 100,
    });
  });
  it('prices a tray sold "je Stück" by the weight its product names, not as seven pieces', () => {
    const tomatoes = { key: ingredientKey("Tomaten"), amount: 500, unit: "g" };
    const tray = row({ item: tomatoes.key, price: 1.99, amount: "je Stück", product: "Rispentomaten 500 g" });
    expect(priceNeed(tray, tomatoes, true)).toMatchObject({ price: 1.99 });
    expect(priceNeed(tray, { ...tomatoes, amount: 900 }, true)).toMatchObject({ price: 3.98 });
    const plain = row({ item: tomatoes.key, price: 0.4, amount: "je Stück", product: "Tomate" });
    expect(priceNeed(plain, tomatoes, true)).toMatchObject({ price: 2.8, pieces: 7 });
  });
  it('reads a 1 kg title as a pack for produce, too: "Zwiebeln 1 kg" sold "je Stück" is one net, not five pieces', () => {
    const onions = { key: ingredientKey("Zwiebeln"), amount: 500, unit: "g" };
    expect(aisleOf(onions.key)).toBe("produce");
    expect(pieceWeight(onions.key)).toBeDefined();
    const net = row({ item: onions.key, price: 2.99, amount: "je Stück", product: "Zwiebeln 1 kg" });
    expect(priceNeed(net, onions, true)).toMatchObject({ price: 2.99 });
    expect(priceNeed(net, { ...onions, amount: 1500 }, true)).toMatchObject({ price: 5.98 });
  });
  it('reads a count in the title as the pack: 150 g of limes against "Limetten 5 Stück" are one net, not three pieces', () => {
    const limes = { key: ingredientKey("Limetten"), amount: 150, unit: "g" };
    expect(pieceWeight(limes.key)).toBeDefined();
    const net = row({ item: limes.key, price: 1.29, amount: "je Stück", product: "Limetten 5 Stück" });
    expect(priceNeed(net, limes, true)).toMatchObject({ price: 1.29 });
    expect(priceNeed(net, { ...limes, amount: 300 }, true)).toMatchObject({ price: 1.29 });
    expect(priceNeed(net, { key: limes.key, amount: 6 }, true)).toMatchObject({ price: 2.58 });
  });
  it("reads a titled weight for a need in pieces through the piece weight: 6 tomatoes are one 500 g tray", () => {
    const tray = row({
      item: ingredientKey("Tomaten"),
      price: 1.99,
      amount: "je Stück",
      product: "Rispentomaten 500 g",
    });
    expect(priceNeed(tray, { key: ingredientKey("Tomaten"), amount: 6 }, true)).toMatchObject({ price: 1.99 });
    expect(priceNeed(tray, { key: ingredientKey("Tomaten"), amount: 12 }, true)).toMatchObject({ price: 3.98 });
    // An item without a piece weight keeps the row per piece.
    const odd = row({ item: "quark", price: 1.99, amount: "je Stück", product: "Quark 500 g" });
    expect(priceNeed(odd, { key: "quark", amount: 2 }, true)).toMatchObject({ price: 3.98 });
  });
  it("shows the packs of a tray priced by its title: 900 g are 2 x 500 g, also in a mixed buy", () => {
    const tomatoes = { key: ingredientKey("Tomaten"), amount: 900, unit: "g" };
    const tray = (store: string, price: number, product: string) =>
      row({ item: tomatoes.key, store, price, amount: "je Stück", product });
    const m = usablePrices(tomatoes, [tray("a", 1.99, "Rispentomaten 500 g")], DEFAULT_SHOP_SETTINGS, "2026-12-01").get(
      "a",
    );
    expect(m).toMatchObject({ price: 3.98, packs: 2 });
    expect(m?.row.amount).toBe("500 g");
    const stores = "# Stores\n\n## Rewe\n\n## Prices\n";
    const input = {
      ...planInput("- [ ] 900 g Tomaten\n", stores),
      prices: [tray("rewe", 1.99, "Rispentomaten 500 g")],
    };
    const req = { today: "2026-12-01", mode: "atMost" as const };
    const line = planView(runPlan(input, req), input, req)!.stores[0].lines[0];
    expect(line).toMatchObject({ price: 3.98, packs: { count: 2, pack: "500 g" }, title: "2 × 500 g Tomaten" });
    expect(lineFacts(line)).not.toContain("per piece");
    const mixed = {
      ...input,
      prices: [
        tray("rewe", 1.99, "Rispentomaten 500 g"),
        row({ item: tomatoes.key, store: "rewe", price: 1.29, amount: "400 g" }),
      ],
    };
    const mv = planView(runPlan(mixed, req), mixed, req)!.stores[0].lines[0];
    expect(mv.title).not.toContain("per piece");
    expect(mv.title).toMatch(/× 500 g/);
  });
  it("keeps a weight that describes one piece as the piece: 1 Gurke against Salatgurke ca. 350 g je Stück is one, exact", () => {
    const one = (name: string, product: string, n = 1) => {
      const item = { key: ingredientKey(name), amount: n };
      return priceNeed(row({ item: item.key, price: 0.79, amount: "je Stück", product }), item, true);
    };
    expect(one("Gurke", "Salatgurke ca. 350 g")).toMatchObject({ price: 0.79 });
    expect(one("Gurke", "Salatgurke ca. 350 g")?.estimated).toBeUndefined();
    expect(one("Blumenkohl", "Blumenkohl ca. 600 g")).toMatchObject({ price: 0.79 });
    expect(one("Mango", "Mango ca. 300 g", 2)).toMatchObject({ price: 1.58 });
    expect(one("Kohlrabi", "Kohlrabi ca. 250 g")).toMatchObject({ price: 0.79 });
    // A weight without "ca." that is still near one piece stays a piece, too.
    expect(one("Gurke", "Salatgurke 400 g")).toMatchObject({ price: 0.79 });
    // A clear multiple of a piece is a pack: 6 tomatoes (480 g) against a 500 g tray, with or without "ca.".
    expect(one("Tomaten", "Rispentomaten ca. 500 g", 6)).toMatchObject({ price: 0.79 });
    expect(one("Tomaten", "Rispentomaten 500 g", 12)).toMatchObject({ price: 1.58 });
    // A need in grams reads the weight as a pack in any case.
    const grams = { key: ingredientKey("Gurke"), amount: 700, unit: "g" };
    const cuc = row({ item: grams.key, price: 0.79, amount: "je Stück", product: "Salatgurke ca. 350 g" });
    expect(priceNeed(cuc, grams, true)).toMatchObject({ price: 1.58 });
  });
  it("reads a kilo title as a pack for a need in pieces: 12 tomatoes against 1 kg are one tray, 5 onions one net", () => {
    const one = (name: string, product: string, n: number) => {
      const item = { key: ingredientKey(name), amount: n };
      return priceNeed(row({ item: item.key, price: 2.5, amount: "je Stück", product }), item, true);
    };
    expect(one("Tomaten", "Rispentomaten 1 kg", 12)).toMatchObject({ price: 2.5 });
    expect(one("Zwiebeln", "Zwiebeln 1 kg", 5)).toMatchObject({ price: 2.5 });
    expect(one("Kartoffeln", "Kartoffeln 2,5 kg", 20)).toMatchObject({ price: 2.5 });
    // A kilo title near one piece is still the piece.
    expect(one("Blumenkohl", "Blumenkohl 1 kg", 1)).toMatchObject({ price: 2.5 });
  });
  it("keeps a heavy single piece as the piece below 1.5 times the table weight: 3 Zucchini against a 350 g title (1.4 times) are three", () => {
    const one = (name: string, product: string, n: number) => {
      const item = { key: ingredientKey(name), amount: n };
      return priceNeed(row({ item: item.key, price: 0.69, amount: "je Stück", product }), item, true);
    };
    expect(one("Zucchini", "Zucchini ca. 350 g", 3)).toMatchObject({ price: 2.07 });
    expect(one("Süßkartoffel", "Süßkartoffel ca. 350 g", 3)).toMatchObject({ price: 2.07 });
    expect(one("Aubergine", "Aubergine ca. 440 g", 3)).toMatchObject({ price: 2.07 });
    expect(one("Brokkoli", "Brokkoli ca. 670 g", 3)).toMatchObject({ price: 2.07 });
    // The wording does not matter, only the ratio: a tray of two (2.4 times) for 2 Zucchini is one tray, not two.
    expect(one("Zucchini", "Zucchini ca. 600 g", 2)).toMatchObject({ price: 0.69 });
    // From 1.5 times the piece weight a title is a pack: 750 g need, 500 g packs.
    expect(one("Zucchini", "Zucchini 500 g", 3)).toMatchObject({ price: 0.69 * 2 });
  });
  it("reads a volume title as a pack for a need in millilitres, and keeps a piece need per piece", () => {
    const cream = { key: ingredientKey("Sahne"), amount: 400, unit: "ml" };
    const r = row({ item: cream.key, price: 0.99, amount: "je Stück", product: "Schlagsahne 200 ml" });
    expect(priceNeed(r, cream, true)).toMatchObject({ price: 1.98 });
    expect(priceNeed(r, { key: cream.key, amount: 2 }, true)).toMatchObject({ price: 1.98 });
  });
  it("does the titled-pack work once per row and item", () => {
    const item = { key: ingredientKey("Tomaten"), amount: 500, unit: "g" };
    const tray = row({ item: item.key, price: 1.99, amount: "je Stück", product: "Rispentomaten 500 g" });
    const sized = withTitledPack(tray, item);
    expect(sized.amount).toBe("500 g");
    expect(withTitledPack(tray, item)).toBe(sized);
    expect(withTitledPack(sized, item)).toBe(sized);
    // Another need for the same row object is read afresh.
    expect(withTitledPack(tray, { key: item.key, amount: 6 }).amount).toBe("500 g");
    expect(withTitledPack(tray, { key: ingredientKey("Gurken"), amount: 1 }).amount).toBe("je Stück");
  });
  it("treats Paprika süß and Paprika Delikatess as the spice, not as 160 g fresh produce", () => {
    for (const name of ["Paprika süß", "Paprika Delikatess", "Paprika delikat"]) expect(w(name), name).toBeUndefined();
    expect(w("Spitzpaprika")).toBe(120);
    expect(w("rote Paprika")).toBe(160);
  });
  it("does not turn a weight of a spice form into pieces", () => {
    const spice = { key: ingredientKey("Paprika edelsüß"), amount: 10, unit: "g" };
    expect(w("Paprika edelsüß")).toBeUndefined();
    expect(w("Knoblauch granuliert")).toBeUndefined();
    expect(priceNeed(pack("Paprika edelsüß", 1.5, "3 Stück"), spice, true)).toBeNull();
  });
  it("spice forms of paprika (isMassForm and isSpicePaprikaKey) have no piece weight: rosenscharf, scharf, mild, ungarisch", () => {
    for (const name of [
      "Paprika rosenscharf",
      "Paprika scharf",
      "Paprika mild",
      "Paprika ungarisch",
      "Paprika granulat",
    ])
      expect(w(name), name).toBeUndefined();
    expect(w("rote Paprika")).toBe(160);
    expect(w("scharfe Chilischote")).toBe(15);
  });
  it("keeps an item without a piece weight, and a need from a container, unpriced", () => {
    expect(
      priceNeed(pack("Eier", 2, "6 Stück"), { key: ingredientKey("Eier"), amount: 200, unit: "g" }, true),
    ).toBeNull();
    expect(priceNeed(pack("Zitronen", 1.49, "5 Stück"), { ...lemons, packOnly: true }, true)).toBeNull();
  });
  it("shows the plan line in pieces with the piece weight", () => {
    const stores = `# Stores\n\n## Rewe\n\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Rewe | Zitronen |  | 1.49 | 5 Stück |  |  | 2026-11-20 | retailer page |\n`;
    const input = planInput("- [ ] 200 g Zitronen\n", stores);
    const req = { today: "2026-12-01", mode: "atMost" as const };
    const v = planView(runPlan(input, req), input, req)!;
    expect(v.missing).toEqual([]);
    expect(v.stores[0].lines[0]).toMatchObject({ price: 1.49, estimatedAll: 2, pieceGrams: 100 });
  });
  it("says the need once, with its unit, and the pieces with their weight", () => {
    const stores = `# Stores\n\n## Rewe\n\n## Prices\n\n| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |\n| Rewe | Zitronen |  | 1.49 | 5 Stück |  |  | 2026-11-20 | retailer page |\n`;
    const input = planInput("- [ ] 200 g Zitronen\n", stores);
    const req = { today: "2026-12-01", mode: "atMost" as const };
    const line = planView(runPlan(input, req), input, req)!.stores[0].lines[0];
    expect(line.need).toBe("200 g");
    const facts = lineFacts(line);
    expect(facts).toContain("you need 200 g, ≈ 2 pcs (1 pc ≈ 100 g, estimated)");
    expect(facts).not.toContain("you need ≈ 2");
    expect(facts.match(/2 pcs/g)).toHaveLength(1);
  });
});
