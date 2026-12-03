// Self-written product titles; no real retailer data. "unge" is no compound prefix (src/productMatch.ts).
import { describe, expect, it } from "vitest";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";

const hit = (item: string, title: string): boolean =>
  scoreProduct(prepareItem(item), prepareProduct({ title })) !== null;

describe("the prefix unge", () => {
  it("is no prefix of the item", () => {
    expect(hit("Salz", "Streichcreme Ungesalzen")).toBe(false);
    expect(hit("Salz", "Ungesalzene Butter")).toBe(false);
    expect(hit("Salz", "Speisesalz")).toBe(true);
  });
  it("leaves compounds with ge alone", () => {
    expect(hit("Brühe", "Gemüsebrühe")).toBe(true);
    expect(hit("Würstchen", "Geflügelwürstchen")).toBe(true);
    expect(hit("Schinken", "Genießerschinken")).toBe(true);
  });
});
