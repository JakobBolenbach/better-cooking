// The shared reader of flour Types (src/flourType.ts) and what the matcher does with it (#354).
import { describe, expect, it } from "vitest";
import { flourTypes } from "../src/flourType";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";

const meets = (item: string, title: string) => scoreProduct(prepareItem(item), prepareProduct({ title })) !== null;

describe("flourTypes", () => {
  it("reads every notation", () => {
    expect(flourTypes("Weizenmehl Type 405")).toEqual(["t405"]);
    expect(flourTypes("Weizenmehl Typ 1050")).toEqual(["t1050"]);
    expect(flourTypes("Weizenmehl T550")).toEqual(["t550"]);
    expect(flourTypes("Pizzamehl Tipo 00")).toEqual(["t00"]);
    expect(flourTypes("Bio Weizenmehl 1050 1 kg")).toEqual(["t1050"]);
    expect(flourTypes("Weizenmehl (405)")).toEqual(["t405"]);
  });
  it("an amount is no Type", () => {
    expect(flourTypes("Weizenmehl 1800 g")).toEqual([]);
    expect(flourTypes("Weizenmehl 1 kg")).toEqual([]);
    expect(flourTypes("Zucker 405")).toEqual([]);
  });
});

describe("a Type of the item against a title that writes another Type in any notation", () => {
  it("rejects", () => {
    expect(meets("Weizenmehl Type 405", "Bio Weizenmehl 1050 1 kg")).toBe(false);
    expect(meets("Weizenmehl Type 405", "Weizenmehl T550")).toBe(false);
    expect(meets("Weizenmehl Type 405", "Weizenmehl Tipo 00")).toBe(false);
    expect(meets("Weizenmehl Type 405", "Weizenmehl (1050)")).toBe(false);
    expect(meets("Weizenmehl 405", "Weizenmehl Typ 1050")).toBe(false);
  });
  it("the same Type in another notation meets, a title without a Type leaves it open", () => {
    expect(meets("Weizenmehl Type 405", "Weizenmehl T405 1 kg")).toBe(true);
    expect(meets("Weizenmehl 405", "Weizenmehl Type 405")).toBe(true);
    expect(meets("Weizenmehl Type 405", "Weizenmehl 1 kg")).toBe(true);
  });
});

describe("a percent is mandatory, a Type is not", () => {
  it("a title without the percent is rejected, the same title with it meets", () => {
    expect(meets("Milch 1,5%", "H-Milch 1 l")).toBe(false);
    expect(meets("Milch 1,5%", "H-Milch 1,5% 1 l")).toBe(true);
    expect(meets("Quark 40%", "Speisequark 500 g")).toBe(false);
    expect(meets("Quark 40%", "Speisequark 40% 500 g")).toBe(true);
    expect(meets("Schokolade 70%", "Zartbitter Schokolade 100 g")).toBe(false);
    expect(meets("Schokolade 70%", "Zartbitter Schokolade 70% 100 g")).toBe(true);
  });
});
