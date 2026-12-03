// Flour Types that stand loose in a title, and the Italian grades (#354 review).
import { describe, expect, it } from "vitest";
import { flourTypes } from "../src/flourType";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";

const meets = (item: string, title: string) => scoreProduct(prepareItem(item), prepareProduct({ title })) !== null;

describe("notations that stand loose in a title", () => {
  const item = "Weizenmehl Type 405";
  it("reads a Type behind other words, with a dash, a colon or the ending er", () => {
    expect(flourTypes("Weizenmehl Bio 1050 1 kg")).toEqual(["t1050"]);
    expect(flourTypes("Weizenmehl glatt 405")).toEqual(["t405"]);
    expect(flourTypes("Weizenmehl 1050er")).toEqual(["t1050"]);
    expect(flourTypes("Weizenmehl Type-550")).toEqual(["t550"]);
    expect(flourTypes("Weizenmehl Typ: 405")).toEqual(["t405"]);
  });
  it("rejects each of them against another Type, meets the same Type", () => {
    const pairs = [
      ["Weizenmehl Bio 1050 1 kg", "Weizenmehl Bio 405 1 kg"],
      ["Weizenmehl glatt 1050", "Weizenmehl glatt 405"],
      ["Weizenmehl 1050er", "Weizenmehl 405er"],
      ["Weizenmehl Type-550", "Weizenmehl Type-405"],
      ["Weizenmehl Typ: 1050", "Weizenmehl Typ: 405"],
    ];
    for (const [other, same] of pairs) {
      expect(meets(item, other)).toBe(false);
      expect(meets(item, same)).toBe(true);
    }
  });
  it("an amount, a pack or a decimal next to the number is no Type", () => {
    expect(flourTypes("Weizenmehl 2 x 405 g")).toEqual([]);
    expect(flourTypes("Weizenmehl 1050 g")).toEqual([]);
    expect(flourTypes("Weizenmehl 1.050 kg")).toEqual([]);
    expect(flourTypes("Zucker 405")).toEqual([]);
    expect(meets(item, "Weizenmehl 1050 g")).toBe(true);
  });
});

describe("Italian grades", () => {
  it("reads Tipo 0, 1 and 00", () => {
    expect(flourTypes("Weizenmehl Tipo 0 1 kg")).toEqual(["t0"]);
    expect(flourTypes("Weizenmehl Tipo 1")).toEqual(["t1"]);
    expect(flourTypes("Pizzamehl Tipo 00")).toEqual(["t00"]);
  });
  it("Tipo 00 and Tipo 0 differ in both directions", () => {
    expect(meets("Weizenmehl Tipo 00", "Weizenmehl Tipo 0 1 kg")).toBe(false);
    expect(meets("Weizenmehl Tipo 0", "Weizenmehl Tipo 00")).toBe(false);
    expect(meets("Weizenmehl Type 405", "Weizenmehl Tipo 0")).toBe(false);
    expect(meets("Weizenmehl Tipo 00", "Weizenmehl Tipo 00 1 kg")).toBe(true);
    expect(meets("Weizenmehl Tipo 0", "Weizenmehl Tipo 0 1 kg")).toBe(true);
  });
});
