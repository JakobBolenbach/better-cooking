// Self-written lines and product titles (#411): a fresh vegetable is not the ground spice of the same name, and cocoa asked in spoons
// or grams is baking cocoa, not a long-life cocoa drink.
import { describe, expect, it } from "vitest";
import { aisleOf } from "../src/aisles";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";

const hit = (item: string, title: string, unit?: string): boolean =>
  scoreProduct(prepareItem(item, unit), prepareProduct({ title })) !== null;

describe("Paprika: vegetable and spice", () => {
  it("puts the ground spice forms in the spice aisle and keeps the vegetable in produce", () => {
    for (const t of ["Paprika Scharf 50 g", "Paprika gemahlen 50 g", "Paprika süß 50 g", "Gemahlene Paprika 50 g"])
      expect(aisleOf(t)).toBe("spices");
    for (const t of ["Paprika", "Paprika rot 500 g", "Rote Paprika", "Paprika Mix 500 g", "Spitzpaprika"])
      expect(aisleOf(t)).toBe("produce");
  });
  it("does not offer a spice jar for a fresh Paprika", () => {
    for (const t of ["Paprika Scharf 50 g", "Paprika gemahlen 50 g", "Paprika süß 50 g", "Paprika Edelsüß 50 g"]) {
      expect(hit("Paprika", t)).toBe(false);
      expect(hit("Paprika", t, "g")).toBe(false);
    }
  });
  it("still matches the fresh vegetable, and the spice for a spice line", () => {
    expect(hit("Paprika", "Paprika rot 500 g")).toBe(true);
    expect(hit("Paprika", "Paprika Mix 500 g", "g")).toBe(true);
    expect(hit("Paprikapulver edelsüß", "Paprika Edelsüss 50 g")).toBe(true);
    expect(hit("Paprika", "Paprika Scharf 50 g", "TL")).toBe(true);
    expect(hit("Paprika, edelsüß", "Paprika Edelsüß 50 g")).toBe(true);
  });
});

describe("Kakao: baking cocoa and drink", () => {
  it("matches the powder for a spoon or a weight", () => {
    for (const unit of ["EL", "TL", "g", "kg"]) expect(hit("Kakao", "Kakaopulver 125 g", unit)).toBe(true);
    expect(hit("Kakao", "Kakaopulver stark entölt 125 g", "EL")).toBe(true);
  });
  it("keeps a long-life cocoa drink and an instant drink powder out for a spoon or a weight", () => {
    for (const unit of ["EL", "g"]) {
      expect(hit("Kakao", "Haltbarer Kakao 1 l", unit)).toBe(false);
      expect(hit("Kakao", "Kakao Drink 0,5 l", unit)).toBe(false);
      expect(hit("Kakao", "Kakao Getränk 1 l", unit)).toBe(false);
      expect(hit("Kakao", "Instant Kakaopulver 400 g", unit)).toBe(false);
    }
  });
  it("keeps the matches that were right", () => {
    expect(hit("Backkakao", "Kakaopulver 125 g")).toBe(true);
    expect(hit("Backkakao", "Haltbarer Kakao 1 l")).toBe(false);
    expect(hit("Kakaopulver", "Kakaopulver 125 g")).toBe(true);
    expect(hit("Milch", "Haltbare Milch 1 l")).toBe(true);
  });
});
