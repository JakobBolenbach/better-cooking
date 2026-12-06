// A weight on the list and a titled pack against a market that sells by the piece (#410); split from tests/pieceWeights.test.ts.
import { describe, expect, it } from "vitest";
import { ingredientKey } from "../src/ingredientKey";
import { aisleOf } from "../src/aisles";
import { pieceWeight } from "../src/pieceWeights";
import { withTitledPack } from "../src/shopNeed";
import { priceNeed, usablePrices, DEFAULT_SHOP_SETTINGS } from "../src/shopPrices";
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
  it("keeps a heavy single piece as the piece: 3 Zucchini against a 350 g title (1.4 times) are three", () => {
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
    // From twice the piece weight a title is a pack: 750 g need, 500 g packs.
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
