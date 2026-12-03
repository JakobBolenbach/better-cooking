// "gr." in front of product forms and unit nouns, and the stick form after "Stange" (#347).
import { describe, expect, it } from "vitest";
import { ingredientName, splitQuantity } from "../src/quantities";
import { itemFromLine } from "../src/shopping";

describe("gr as large: product form in the tail", () => {
  it.each([
    "2 gr Chilischoten, getrocknet",
    "10 gr Tomaten, getrocknet",
    "5 gr Zwiebel (getrocknet)",
    "10 gr TK-Zwiebeln",
    "10 gr passierte Tomaten",
    "4 gr Tomaten, passiert",
  ])("%s stays grams", (line) => {
    expect(splitQuantity(line).unit).toBe("g");
  });

  it.each(["2 gr. Eis", "5 gr Eis"])("%s is no egg", (line) => {
    expect(splitQuantity(line).unit).toBe("g");
  });

  it("an egg is still large", () => {
    expect(splitQuantity("3 gr. Eier").unit).toBeUndefined();
  });
});

describe("gr. in front of a unit noun", () => {
  it.each([
    ["1 gr. Stück Ingwer", "Stück", "Ingwer"],
    ["1 gr. Bund Petersilie", "Bund", "Petersilie"],
    ["1 gr. Dose Kichererbsen", "Dose", "Kichererbsen"],
    ["2 gr. Dosen Tomaten", "Dosen", "Tomaten"],
  ])("%s reads the noun as the unit", (line, unit, rest) => {
    expect(splitQuantity(line)).toMatchObject({ unit, rest });
    expect(ingredientName(line)).toBe(rest);
    expect(itemFromLine(line, "R")).toMatchObject({ unit, name: rest });
  });
});

describe("Stange keeps the stick form", () => {
  it.each([
    ["1 Stange Zimt", "Zimtstange"],
    ["2 Stangen Zimt", "Zimtstangen"],
    ["1 Stange Vanille", "Vanilleschote"],
  ])("%s is searched as %s", (line, name) => {
    expect(itemFromLine(line, "R")).toMatchObject({ unit: undefined, name });
  });

  it("keeps celery as a stalk, not a stick", () => {
    expect(itemFromLine("2 Stangen Sellerie", "R")).toMatchObject({ unit: "Stangen", name: "Sellerie" });
  });

  it("keeps leek as a stalk", () => {
    expect(itemFromLine("1 Stange Lauch", "R")).toMatchObject({ unit: "Stange", name: "Lauch" });
  });
});
