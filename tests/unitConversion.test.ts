// Estimates for units a store cannot price (#238): spoons, cups, pinches, imperial units, density, herb units.
import { describe, expect, it } from "vitest";
import { ingredientKey } from "../src/ingredientKey";
import { convertUnit, densityOf, gramsToMl, mlToGrams } from "../src/unitConversion";

const d = (name: string) => densityOf(ingredientKey(name));

describe("convertUnit", () => {
  it.each([
    ["EL", "ml", 15],
    ["Esslöffel", "ml", 15],
    ["tbsp", "ml", 15],
    ["TL", "ml", 5],
    ["teaspoons", "ml", 5],
    ["Tasse", "ml", 200],
    ["Tassen", "ml", 200],
    ["cup", "ml", 240],
    ["cups", "ml", 240],
    ["Prise", "g", 0.5],
    ["Prisen", "g", 0.5],
    ["Messerspitze", "g", 0.5],
    ["pinch", "g", 0.5],
    ["oz", "g", 28.35],
    ["lb", "g", 453.6],
    ["pounds", "g", 453.6],
  ])("%s is %s x %s", (unit, base, factor) => {
    expect(convertUnit(unit)).toEqual({ unit: base, factor });
  });

  it.each(["Zweig", "Zweige", "Stiel", "Handvoll", "Stängel", "sprigs", "stalk", "stems"])(
    "%s is a part of a pack: at least one",
    (unit) => expect(convertUnit(unit)).toEqual({ pack: "one" }),
  );
  it.each(["Bund", "Topf", "bunch"])("%s is a whole pack: n packs", (unit) =>
    expect(convertUnit(unit)).toEqual({ pack: "count" }),
  );
  it("counts sheets with an unknown pack size", () => expect(convertUnit("Blatt")).toEqual({ pack: "least" }));
  it.each([
    ["Würfel", "hefe", "g", 42],
    ["Päckchen", "trockenhefe", "g", 7],
    ["Pck.", "backpulver", "g", 15],
    ["Päckchen", "vanillezucker", "g", 8],
    ["sticks", "butter", "g", 113],
    ["Becher", "schlagsahne", "ml", 200],
    ["Becher", "joghurt", "g", 150],
    ["Zehen", "knoblauch", "g", 5],
  ])("knows %s of %s as %s %s", (unit, name, base, factor) => {
    expect(convertUnit(unit, ingredientKey(name))).toEqual({ unit: base, factor });
  });
  it("has no size for a piece unit of another ingredient", () => {
    expect(convertUnit("Würfel", ingredientKey("Zucker"))).toBeNull();
    expect(convertUnit("Päckchen", ingredientKey("Puddingpulver"))).toBeNull();
    expect(convertUnit("Würfel")).toBeNull();
  });
  it("knows fl oz", () => expect(convertUnit("fl oz")).toEqual({ unit: "ml", factor: 29.57 }));

  it("knows nothing about metric units, pieces and other units", () => {
    for (const u of ["g", "ml", "kg", "Stück", "Päckchen", "Dose", undefined]) expect(convertUnit(u)).toBeNull();
  });
});

describe("densityOf", () => {
  it.each([
    ["Wasser", 1],
    ["Vollmilch", 1],
    ["Gemüsebrühe", 1],
    ["Schlagsahne", 1],
    ["Olivenöl", 0.92],
    ["olive oil", 0.92],
    ["Sonnenblumenöl", 0.92],
    ["Weizenmehl", 0.55],
    ["Mehl", 0.55],
    ["flour", 0.55],
    ["Zucker", 0.85],
    ["brown sugar", 0.85],
    ["Puderzucker", 0.56],
    ["powdered sugar", 0.56],
    ["Butter", 0.95],
    ["Honig", 1.4],
    ["Basmatireis", 0.85],
    ["Thymian", 0.1],
  ])("%s weighs %s g per ml", (name, density) => expect(d(name)).toBe(density));

  it("does not take alcohol for an oil or buttermilk for butter", () => {
    expect(d("Alkohol")).toBe(1);
    expect(d("Buttermilch")).toBe(1);
  });

  it("converts both ways", () => {
    const key = ingredientKey("Butter");
    expect(mlToGrams(key, 100)).toBeCloseTo(95);
    expect(gramsToMl(key, 95)).toBeCloseTo(100);
  });
});
