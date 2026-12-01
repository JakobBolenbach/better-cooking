// Retailer size texts as Amount and the unit-price cross-check (#238). The strings are self-written in the shape the chains use.
import { describe, expect, it } from "vitest";
import { packAmount, readPackText, readUnitPrice } from "../src/packText";
import { ingredientKey } from "../src/ingredientKey";
import { priceNeed } from "../src/shopPrices";
import { parseAmount } from "../src/shopAmount";

describe("readPackText", () => {
  const cases: [string, string | null, boolean?][] = [
    ["500-g-Packung", "500 g"],
    ["550-g-Packung", "550 g"],
    ["0,75-L-Flasche", "0.75 l"],
    ["300-g-Netz", "300 g"],
    ["je 1,5-kg-Netz", "1.5 kg"],
    ["je 2-kg-Netz", "2 kg"],
    ["je 1.250 g", "1250 g"],
    ["je 350 g", "350 g"],
    ["80 g", "80 g"],
    ["500g Becher", "500 g"],
    ["Butaris, feines Butterschmalz, 500g Becher", "500 g"],
    ["1 Liter Packung", "1 l"],
    ["Weihenstephan Haltbare Milch, verschiedene Fettstufen, 1 Liter Packung", "1 l"],
    ["750 ml", "750 ml"],
    ["1,5 kg", "1.5 kg"],
    ["6 x 1,5 l", "9 l"],
    ["6x0,33 l", "1.98 l"],
    ["2 x 500 g", "1000 g"],
    ["je 400/450 g Becher", "400 g", true],
    ["je 400/450g Becher", "400 g", true],
    ["je 670 g, Abtr.-Gew. 360 g", "670 g"],
    ["10er", "10"],
    ["10er Pack", "10"],
    ["10 Stück", "10"],
    ["6 St.", "6"],
    ["je 100 g", "per 100 g"],
    ["je 100 ml", "per 100 ml"],
    ["je kg", "per kg"],
    ["pro kg", "per kg"],
    ["je 1 kg", "1 kg"],
    ["Nüsse XXL, geröstet | Je 1 kg", "1 kg"],
    ["je 1000 g", "1000 g"],
    ["je 1 l", "1 l"],
    ["je 350 g", "350 g"],
    ["je l", "per l"],
    ["kg", "per kg"],
    ["1 kg", "1 kg"],
    ["1 l", "1 l"],
    ["je Stück", "per piece"],
    ["Stück", "per piece"],
    ["Gut & Günstig Eisbergsalat, Stück", "per piece"],
    ["je 2 kg", "2 kg"],
    ["Sorten", null],
    ["", null],
    ["verschiedene Sorten", null],
  ];
  it.each(cases)("%s -> %s", (text, amount, guessed) => {
    const r = readPackText(text);
    expect(r?.amount ?? null).toBe(amount);
    expect(!!r?.guessed).toBe(!!guessed);
  });
  it("only gives Amounts that parseAmount reads", () => {
    for (const [text, amount] of cases) if (amount) expect(parseAmount(readPackText(text)!.amount)).not.toBeNull();
  });
  it("reads undefined as no size", () => {
    expect(readPackText(undefined)).toBeNull();
  });
});

describe("readUnitPrice", () => {
  const cases: [string, "weight" | "volume" | null, number[]][] = [
    ["1 kg = 1.66", "weight", [1.66]],
    ["(1 kg = 1.66)", "weight", [1.66]],
    ["(2,22 EUR/kg)", "weight", [2.22]],
    ["3,78 EUR/1 kg", "weight", [3.78]],
    ["kg-Preis 3,98", "weight", [3.98]],
    ["l-Preis 17,16", "volume", [17.16]],
    ["Grundpreis 1kg=9.98", "weight", [9.98]],
    ["1kg=3.73/3.31", "weight", [3.73, 3.31]],
    ["1 l = 2,65", "volume", [2.65]],
    ["1 l = 1,00 €", "volume", [1]],
    ["1 kg = 2,–", "weight", [2]],
    ["100 g = 1,29", "weight", [12.9]],
    ["(1,32 EUR/l)", "volume", [1.32]],
    ["Ursprung Italien/Spanien, KL I", null, []],
    ["", null, []],
    ["je 400/450 g", null, []],
    ["je 400/450 g Becher, 1 kg = 3,73", "weight", [3.73]],
    ["1 kg = 0,00", null, []],
    ["0,00 EUR/kg", null, []],
    ["1.234,56 EUR/kg", null, []],
    ["2 EUR/kg", "weight", [2]],
  ];
  it.each(cases)("%s", (text, kind, values) => {
    const r = readUnitPrice(text);
    expect(r?.kind ?? null).toBe(kind);
    r?.values.forEach((v, i) => expect(v).toBeCloseTo(values[i], 6));
    expect(r?.values.length ?? 0).toBe(values.length);
  });
});

describe("packAmount: the unit price as a cross-check", () => {
  it("keeps a size that fits the unit price", () => {
    expect(packAmount("500-g-Packung", { price: 1.19, unitPrice: "(2,38 EUR/kg)" })).toEqual({
      amount: "500 g",
      from: "text",
    });
    expect(packAmount("0,75-L-Flasche", { price: 0.99, unitPrice: "(1,32 EUR/l)" })).toEqual({
      amount: "0.75 l",
      from: "text",
    });
    expect(packAmount("je 1,5-kg-Netz", { price: 2.49, unitPrice: "(1 kg = 1.66)" })).toEqual({
      amount: "1.5 kg",
      from: "text",
    });
  });
  it("accepts either value of two sizes and stays guessed", () => {
    expect(packAmount("Arla Skyr, je 400/450g Becher", { price: 1.49, unitPrice: "1kg=3.73/3.31" })).toEqual({
      amount: "400 g",
      guessed: true,
      from: "text",
    });
  });
  it("takes the size from the unit price when the text does not fit it", () => {
    // 2.29 EUR for 350 g would be 6.54 per kg, the retailer says 3.27: the pack is 700 g.
    expect(packAmount("je 350 g", { price: 2.29, unitPrice: "1 kg = 3,27" })).toEqual({
      amount: "700 g",
      guessed: true,
      from: "unitPrice",
    });
    expect(packAmount("1 l", { price: 1.39, unitPrice: "1,39 EUR/l" })).toEqual({ amount: "1 l", from: "text" });
    expect(packAmount("1 l", { price: 3.0, unitPrice: "1,50 EUR/l" })).toEqual({
      amount: "2000 ml",
      guessed: true,
      from: "unitPrice",
    });
  });
  it("rounds a size from the unit price to a pack size", () => {
    expect(packAmount("Sorten", { price: 2.19, unitPrice: "kg-Preis 4,87" })).toEqual({
      amount: "450 g",
      guessed: true,
      from: "unitPrice",
    });
    expect(packAmount(undefined, { price: 1.99, unitPrice: "3,78 EUR/1 kg" }).amount).toBe("525 g");
  });
  it("gives no amount when neither text nor unit price can be read", () => {
    expect(packAmount("Sorten", { price: 1.5 })).toEqual({ from: "none" });
    expect(packAmount("Sorten", { price: 1.5, unitPrice: "Ursprung Spanien" })).toEqual({ from: "none" });
    expect(packAmount(undefined)).toEqual({ from: "none" });
    expect(packAmount("Sorten", { price: 0, unitPrice: "1 kg = 2" })).toEqual({ from: "none" });
  });
  it("does not compare what cannot be compared", () => {
    expect(packAmount("10 Stück", { price: 2, unitPrice: "1 kg = 9" })).toEqual({ amount: "10", from: "text" });
    expect(packAmount("je 100 g", { price: 0.77, unitPrice: "1 kg = 7,70" })).toEqual({
      amount: "per 100 g",
      from: "text",
    });
    expect(packAmount("500 g", { price: 2, unitPrice: "1 l = 9" })).toEqual({ amount: "500 g", from: "text" });
    expect(packAmount("500 g", { price: 1.5 })).toEqual({ amount: "500 g", from: "text" });
  });
  it("keeps the text size when the unit price is garbage", () => {
    expect(packAmount("500 g", { price: 1.49, unitPrice: "1 kg = 0,00" })).toEqual({ amount: "500 g", from: "text" });
    expect(packAmount("500 g", { price: 1.49, unitPrice: "1.234,56 EUR/kg" })).toEqual({
      amount: "500 g",
      from: "text",
    });
    expect(packAmount("400 g", { price: 1.49, unitPrice: "je 400/450 g" })).toEqual({ amount: "400 g", from: "text" });
    expect(packAmount(undefined, { price: 1.49, unitPrice: "je 400/450 g" })).toEqual({ from: "none" });
  });
  it("accepts a difference within 5 percent (rounded cents)", () => {
    expect(packAmount("450-g-Packung", { price: 2.19, unitPrice: "(4,87 EUR/kg)" }).from).toBe("text");
  });
});

describe("loose goods against a pack: produce", () => {
  it("reads 1 kg of produce as a price per kg, other aisles keep the pack", () => {
    expect(readPackText("Chiquita Bananen, 1 kg 1,99", "Bananen")).toEqual({ amount: "per kg" });
    expect(readPackText("je 1 kg", "Äpfel")).toEqual({ amount: "per kg" });
    expect(readPackText("Chiquita Bananen, 1 kg 1,99")).toEqual({ amount: "1 kg" });
    expect(readPackText("Speisezwiebeln, 1-kg-Netz", "Zwiebeln")).toEqual({ amount: "1 kg" });
    expect(readPackText("Möhren 1 kg Beutel", "Möhren")).toEqual({ amount: "1 kg" });
    expect(readPackText("Tomaten 2 x 500 g Schale", "Tomaten")).toEqual({ amount: "1000 g" });
    expect(readPackText("1 kg", "Mehl")).toEqual({ amount: "1 kg" });
    expect(readPackText("1,5 kg", "Äpfel")).toEqual({ amount: "1.5 kg" });
  });
  it("prices 3 bananas at about 0.72, not at the whole 1.99", () => {
    const got = packAmount("Chiquita Bananen, 1 kg", { price: 1.99, item: "Bananen" });
    expect(got).toEqual({ amount: "per kg", from: "text" });
    expect(
      priceNeed(
        { item: ingredientKey("Bananen"), store: "a", price: 1.99, amount: got.amount },
        { key: ingredientKey("Bananen"), amount: 3 },
        true,
      )?.price,
    ).toBeCloseTo(0.72, 2);
  });
});
