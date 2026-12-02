import { describe, expect, it } from "vitest";
import { packsNeeded, parseAmount, priceForAmount } from "../src/shopAmount";

describe("packsNeeded", () => {
  it("rounds up to whole packs", () => {
    expect(packsNeeded({ size: 500, unit: "g" }, { amount: 200, unit: "g" })).toBe(1);
    expect(packsNeeded({ size: 500, unit: "g" }, { amount: 500, unit: "g" })).toBe(1);
    expect(packsNeeded({ size: 500, unit: "g" }, { amount: 501, unit: "g" })).toBe(2);
    expect(packsNeeded({ size: 250, unit: "g" }, { amount: 1, unit: "kg" })).toBe(4);
  });
  it("converts units", () => {
    expect(packsNeeded({ size: 1, unit: "l" }, { amount: 300, unit: "ml" })).toBe(1);
    expect(packsNeeded({ size: 200, unit: "ml" }, { amount: 0.5, unit: "l" })).toBe(3);
    expect(packsNeeded({ size: 1, unit: "kg" }, { amount: 1500, unit: "g" })).toBe(2);
  });
  it("counts pieces", () => {
    expect(packsNeeded({ size: 10 }, { amount: 12 })).toBe(2);
    expect(packsNeeded({ size: 1 }, { amount: 3, unit: "Stück" })).toBe(3);
    expect(packsNeeded({ size: 1 }, { amount: 0.5 })).toBe(1);
  });
  it("returns null when units do not fit or numbers are invalid", () => {
    expect(packsNeeded({ size: 500, unit: "g" }, { amount: 1, unit: "l" })).toBeNull();
    expect(packsNeeded({ size: 500, unit: "g" }, { amount: 2, unit: "EL" })).toBeNull();
    expect(packsNeeded({ size: 0, unit: "g" }, { amount: 2, unit: "g" })).toBeNull();
    expect(packsNeeded({ size: 5, unit: "g" }, { amount: 0, unit: "g" })).toBeNull();
    expect(packsNeeded({ size: 5, unit: "g" }, { amount: Number.NaN, unit: "g" })).toBeNull();
  });
});

describe("priceForAmount", () => {
  it("multiplies packs by the pack price", () => {
    expect(priceForAmount({ price: 1.29, size: 1, unit: "kg" }, { amount: 1.2, unit: "kg" })).toBe(2.58);
    expect(priceForAmount({ price: 2.19, size: 250, unit: "g" }, { amount: 200, unit: "g" })).toBe(2.19);
    expect(priceForAmount({ price: 0.89, size: 6 }, { amount: 8 })).toBe(1.78);
  });
  it("returns null for a mismatch or an invalid price", () => {
    expect(priceForAmount({ price: 1, size: 1, unit: "kg" }, { amount: 1, unit: "l" })).toBeNull();
    expect(priceForAmount({ price: -1, size: 1, unit: "kg" }, { amount: 1, unit: "kg" })).toBeNull();
  });
});

describe("parseAmount", () => {
  it("marks loose goods in both languages", () => {
    for (const t of ["per kg", "/kg", "je kg", "Je KG", "/ kg"])
      expect(parseAmount(t)).toEqual({ size: 1, unit: "kg", loose: true });
    for (const t of ["per l", "/l", "je l"]) expect(parseAmount(t)).toEqual({ size: 1, unit: "l", loose: true });
  });
  it("reads packs", () => {
    expect(parseAmount("500 g")).toEqual({ size: 500, unit: "g" });
    expect(parseAmount("1,5 l")).toEqual({ size: 1.5, unit: "l" });
    expect(parseAmount("6")).toEqual({ size: 6, unit: undefined });
  });
  it("returns null for what it cannot read", () => {
    for (const t of ["", "per", "viel", "0 g", "per Stück kg"]) expect(parseAmount(t)).toBeNull();
  });
});

describe("loose goods", () => {
  it("are priced proportionally, not by whole packs", () => {
    const loose = { price: 2.5, size: 1, unit: "kg", loose: true };
    expect(priceForAmount(loose, { amount: 300, unit: "g" })).toBe(0.75);
    expect(priceForAmount(loose, { amount: 1.5, unit: "kg" })).toBe(3.75);
    expect(priceForAmount({ price: 1.2, size: 1, unit: "l", loose: true }, { amount: 250, unit: "ml" })).toBe(0.3);
  });
  it("give no price for a mismatch, a spoon or pieces", () => {
    const loose = { price: 2.5, size: 1, unit: "kg", loose: true };
    expect(priceForAmount(loose, { amount: 1, unit: "l" })).toBeNull();
    expect(priceForAmount(loose, { amount: 1, unit: "EL" })).toBeNull();
    expect(priceForAmount(loose, { amount: 1, unit: "Prise" })).toBeNull();
    expect(priceForAmount(loose, { amount: 3 })).toBeNull();
    expect(priceForAmount({ price: 1, size: 1, loose: true }, { amount: 3 })).toBeNull();
  });
  it("contrast with a pack, which rounds up", () => {
    expect(priceForAmount({ price: 2.5, size: 1, unit: "kg" }, { amount: 300, unit: "g" })).toBe(2.5);
  });
});

describe("parseAmount reads numbers like the rest of the plugin", () => {
  it("handles thousands groups, decimals and glued units", () => {
    expect(parseAmount("1.000 g")).toEqual({ size: 1000, unit: "g" });
    expect(parseAmount("1,500 kg")).toEqual({ size: 1.5, unit: "kg" });
    expect(parseAmount("500g")).toEqual({ size: 500, unit: "g" });
    expect(parseAmount("per 100 g")).toEqual({ size: 100, unit: "g", loose: true });
  });
  it("prices loose goods by the size in the amount", () => {
    expect(priceForAmount({ price: 0.5, size: 100, unit: "g", loose: true }, { amount: 250, unit: "g" })).toBe(1.25);
  });
  it("rejects a size of zero like a pack of zero", () => {
    for (const t of ["per 0 kg", "0 kg", "je 0 l"]) expect(parseAmount(t)).toBeNull();
  });
});

describe("pieces", () => {
  it('reads "per piece", "je Stück", "1 Stück" and "6 pcs" as counts', () => {
    for (const t of ["per piece", "je Stück", "/Stück", "pro Stk."])
      expect(parseAmount(t)).toEqual({ size: 1, unit: undefined, perPiece: true });
    expect(parseAmount("1 Stück")).toEqual({ size: 1, unit: undefined });
    expect(parseAmount("6 pcs")).toEqual({ size: 6, unit: undefined });
  });

  it("prices counted items per piece and per pack of pieces, and never against weight", () => {
    const perPiece = { price: 0.3, size: 1 };
    expect(priceForAmount(perPiece, { amount: 2 })).toBe(0.6);
    expect(priceForAmount(perPiece, { amount: 2, unit: "Stück" })).toBe(0.6);
    expect(priceForAmount({ price: 2, size: 6 }, { amount: 8, unit: "Stk" })).toBe(4);
    expect(priceForAmount(perPiece, { amount: 500, unit: "g" })).toBeNull();
    expect(priceForAmount({ price: 1.5, size: 1, unit: "kg" }, { amount: 2 })).toBeNull();
  });
});
