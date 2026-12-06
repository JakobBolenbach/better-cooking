// A titled pack against a need in pieces or grams (#410): which reading a title gets, and the estimate mark.
import { describe, expect, it } from "vitest";
import { ingredientKey } from "../src/ingredientKey";
import { isSpicePaprikaKey } from "../src/processedWords";
import { pieceWeight } from "../src/pieceWeights";
import { priceNeed } from "../src/shopPrices";
import type { PriceRow } from "../src/shopPrices";

const row = (item: string, product: string, price = 1): PriceRow => ({
  item: ingredientKey(item),
  store: "a",
  price,
  amount: "je Stück",
  product,
});
/** The price of `n` pieces of `name` against a row "je Stück" with this product title. */
const pieces = (name: string, product: string, n: number) => {
  const item = { key: ingredientKey(name), amount: n };
  return priceNeed(row(name, product), item, true)?.price;
};

describe("a titled weight against a need in pieces, decided from the title and the piece weight", () => {
  it("reads a title of twice the piece weight or more as a pack, whatever the count (Fenchel 300 g, Zucchini 250 g, Spitzpaprika 120 g)", () => {
    expect(pieces("Fenchel", "Fenchel 600 g", 3)).toBe(2);
    expect(pieces("Zucchini", "Zucchini 500 g", 3)).toBe(2);
    expect(pieces("Zucchini", "Zucchini 500 g", 4)).toBe(2);
    expect(pieces("Spitzpaprika", "Spitzpaprika rot 240 g", 3)).toBe(2);
    expect(pieces("Spitzpaprika", "Spitzpaprika rot 240 g", 5)).toBe(3);
    expect(pieces("Paprika rot", "Paprika rot 320 g", 6)).toBe(3);
  });
  it("keeps a title below twice the piece weight as one piece, whatever the count: the border is 2.0, not 1.5", () => {
    // Gurke is 400 g: 798 g is 1.995 times, 800 g is exactly twice.
    expect(pieces("Gurke", "Salatgurke 798 g", 3)).toBe(3);
    expect(pieces("Gurke", "Salatgurke 800 g", 3)).toBe(2);
    for (const n of [1, 2, 3, 4, 6]) expect(pieces("Zucchini", "Zucchini 350 g", n)).toBe(n);
  });
  it("keeps a heavy single piece at 1.5 to 1.9 times its table weight as the piece, not a pack (n = 3)", () => {
    expect(pieces("Gurke", "Salatgurke 596 g", 3)).toBe(3);
    expect(pieces("Gurke", "Salatgurke 600 g", 3)).toBe(3);
    expect(pieces("Lauch", "Lauch ca. 300 g", 3)).toBe(3);
    expect(pieces("Mango", "Mango Kent ca. 550 g", 3)).toBe(3);
    expect(pieces("Brokkoli", "Brokkoli ca. 700 g", 3)).toBe(3);
    expect(pieces("Blumenkohl", "Blumenkohl ca. 1,2 kg", 3)).toBe(3);
    expect(pieces("Orange", "Orange, Schale unbehandelt, ca. 250 g", 5)).toBe(5);
    expect(pieces("Orange", "Orange, Schale zum Verzehr nicht geeignet, 250 g", 5)).toBe(5);
  });
  it("reads a count or a pack word in the title as the pack for a light multipack: Zucchini 2er 450 g, Schale, Netz", () => {
    expect(pieces("Zucchini", "Zucchini 2er 450 g", 4)).toBe(2);
    expect(pieces("Zucchini", "Zucchini 450 g Schale", 4)).toBe(3);
    expect(pieces("Zucchini", "Zucchini im Netz 450 g", 4)).toBe(3);
    expect(pieces("Zucchini", "Zucchini 450 g", 4)).toBe(4);
  });
  it("never lets the price fall as the count grows, for one row", () => {
    const titles: [string, string][] = [
      ["Zucchini", "Zucchini 500 g"],
      ["Zucchini", "Zucchini 450 g"],
      ["Zucchini", "Zucchini 350 g"],
      ["Spitzpaprika", "Spitzpaprika rot 240 g"],
      ["Paprika rot", "Paprika rot 300 g"],
      ["Zwiebeln", "Zwiebeln Beutel 150 g"],
      ["Lauch", "Lauch ca. 300 g"],
      ["Orange", "Orange, Schale unbehandelt, ca. 250 g"],
    ];
    for (const [name, title] of titles) {
      let last = 0;
      for (let n = 1; n <= 12; n++) {
        const price = pieces(name, title, n) ?? 0;
        expect(price, `${title} x ${n}`).toBeGreaterThanOrEqual(last);
        last = price;
      }
    }
  });
  it("reads a word for a pack in the title as the pack, whatever the weight", () => {
    expect(pieces("Zucchini", "Zucchini 370 g Schale", 4)).toBe(3);
    expect(pieces("Zucchini", "Zucchini 370 g", 4)).toBe(4);
    expect(pieces("Zwiebeln", "Zwiebeln Beutel 140 g", 4)).toBe(3);
    expect(pieces("Zwiebeln", "Zwiebeln 140 g", 4)).toBe(4);
  });
  it("keeps the row per piece for a pack word without a piece weight of the item", () => {
    expect(pieces("quark", "Quark Becher 500 g", 2)).toBe(2);
  });
});

describe("a weight in the title that is only about", () => {
  const need = { key: ingredientKey("Gurke"), amount: 700, unit: "g" };
  it("marks the price as estimated for a need in grams, and leaves an exact weight unmarked", () => {
    expect(priceNeed(row("Gurke", "Salatgurke ca. 350 g", 0.79), need, true)).toMatchObject({
      price: 1.58,
      estimated: 700,
    });
    expect(priceNeed(row("Gurke", "Salatgurke circa 350 g", 0.79), need, true)?.estimated).toBe(700);
    expect(priceNeed(row("Gurke", "Salatgurke 350 g", 0.79), need, true)?.estimated).toBeUndefined();
  });
});

describe("English paprika", () => {
  it.each(["sweet paprika", "hot paprika", "smoked paprika", "Paprika süß"])("%s is the spice", (name) => {
    expect(pieceWeight(ingredientKey(name))).toBeUndefined();
    expect(isSpicePaprikaKey(ingredientKey(name).split(" ")) || /smoked/.test(name)).toBe(true);
  });
  it("keeps the fresh pepper", () => {
    expect(pieceWeight(ingredientKey("red bell pepper"))).toBe(160);
    expect(pieceWeight(ingredientKey("sweet pointed pepper"))).toBe(120);
    expect(pieceWeight(ingredientKey("sweet pointed pepper"))).toBeDefined();
  });
});
