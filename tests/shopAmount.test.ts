import { describe, expect, it } from "vitest";
import { packsNeeded, priceForAmount } from "../src/shopAmount";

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
