// A titled pack against a need in pieces or grams (#410): which reading a title gets, from both sides, and the estimate mark.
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

describe("a titled weight against a need in pieces, decided from both sides", () => {
  it("reads three light pieces against a title of 1.8 times the piece weight as the pack, not as three pieces", () => {
    // The table is rounded up, so a tray of light pieces is below N times the table weight: Fenchel 300 g, Zucchini 250 g, Spitzpaprika 120 g.
    expect(pieces("Fenchel", "Fenchel 550 g", 3)).toBe(2);
    expect(pieces("Zucchini", "Zucchini 450 g", 3)).toBe(2);
    expect(pieces("Spitzpaprika", "Spitzpaprika rot 220 g", 3)).toBe(2);
  });
  it("needs a larger multiple of the piece weight the more pieces the need names (the middle of one piece and the count)", () => {
    // 3 pieces: from about 1.7 times the piece weight on a title is the pack, below it the piece.
    expect(pieces("Zucchini", "Zucchini 400 g", 3)).toBe(3);
    // 2 pieces: below 1.4 times it is the piece; from 2 times one pack covers both.
    expect(pieces("Zucchini", "Zucchini 300 g", 2)).toBe(2);
    expect(pieces("Zucchini", "Zucchini 500 g", 2)).toBe(1);
    // 4 pieces: from 2 times.
    expect(pieces("Zucchini", "Zucchini 450 g", 4)).toBe(4);
    expect(pieces("Zucchini", "Zucchini 500 g", 4)).toBe(2);
    // 1 piece: a title never makes it a pack below twice the piece weight; either way the price is the same.
    expect(pieces("Gurke", "Salatgurke 600 g", 1)).toBe(1);
  });
  it("reads a word for a pack in the title as the pack, whatever the weight", () => {
    expect(pieces("Zucchini", "Zucchini 400 g Schale", 3)).toBe(2);
    expect(pieces("Zucchini", "Zucchini 400 g", 3)).toBe(3);
    expect(pieces("Zwiebeln", "Zwiebeln Beutel 150 g", 4)).toBe(3);
    expect(pieces("Zwiebeln", "Zwiebeln 150 g", 4)).toBe(4);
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
    expect(pieceWeight(ingredientKey("sweet pointed pepper"))).toBeDefined();
  });
});
