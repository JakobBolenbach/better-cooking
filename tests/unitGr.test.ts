// Units "gr" and lowercase nouns, equipment lines and two piece weights (#347, part of #342).
import { describe, expect, it } from "vitest";
import { ingredientKey } from "../src/ingredientKey";
import { pieceWeight } from "../src/pieceWeights";
import { estimatedGrams } from "../src/pieceWeights";
import { baseUnit } from "../src/units";
import { ingredientName, scaleLine, splitQuantity, readNumber, formatQuantity } from "../src/quantities";
import { itemFromLine, itemsFromRecipe } from "../src/shopping";
import { isEquipmentName } from "../src/equipmentLine";

describe("gr as gram", () => {
  it.each([
    ["250 gr gemahlene Mandeln", 250, "g", "gemahlene Mandeln"],
    ["300 gr Puderzucker", 300, "g", "Puderzucker"],
    ["300 Gr. Puderzucker", 300, "g", "Puderzucker"],
    ["200 gr. Mehl", 200, "g", "Mehl"],
  ])("%s", (line, amount, unit, rest) => {
    expect(splitQuantity(line)).toMatchObject({ amount, unit, rest });
  });

  it("reads gr. in front of a countable item as large: one piece, no unit", () => {
    expect(splitQuantity("1 gr. Zwiebel")).toEqual({ amount: 1, unit: undefined, rest: "Zwiebel" });
    expect(splitQuantity("2 gr Tomaten")).toMatchObject({ amount: 2, unit: undefined, rest: "Tomaten" });
    expect(splitQuantity("1 gr. rote Zwiebel")).toMatchObject({ amount: 1, unit: undefined });
    expect(itemFromLine("1 gr. Zwiebel", "R")).toMatchObject({ amount: 1, unit: undefined, name: "Zwiebel" });
  });

  it("keeps grams for large amounts and items without a piece", () => {
    expect(splitQuantity("100 gr. Zwiebeln")).toMatchObject({ amount: 100, unit: "g" });
    expect(splitQuantity("5 gr Salz")).toMatchObject({ amount: 5, unit: "g" });
  });

  it("does not read a word that only starts with gr", () => {
    expect(splitQuantity("2 grosse Zwiebeln")).toMatchObject({ amount: 2, unit: undefined });
    expect(splitQuantity("1 Grapefruit")).toMatchObject({ amount: 1, unit: undefined });
  });

  it("gives the name without gr", () => {
    expect(ingredientName("250 gr gemahlene Mandeln")).toBe("gemahlene Mandeln");
  });
});

describe("unit nouns in any case", () => {
  it.each([
    ["1 prise Salz", "Prise"],
    ["2 prisen Salz", "Prisen"],
    ["1 msp Zimt", "Msp"],
    ["1 zweig Thymian", "Zweig"],
    ["1 bund Petersilie", "Bund"],
    ["1 dose Tomaten", "Dose"],
    ["1 becher Sahne", "Becher"],
    ["1 packung Hefe", "Packung"],
    ["2 zehen Knoblauch", "Zehen"],
    ["2 scheiben Brot", "Scheiben"],
    ["1 stange Lauch", "Stange"],
    ["2 Stangen Sellerie", "Stangen"],
    ["1 messerspitze Zimt", "Messerspitze"],
  ])("%s", (line, unit) => {
    expect(splitQuantity(line).unit).toBe(unit);
  });

  it("makes no unit of a single letter in the wrong case", () => {
    expect(splitQuantity("1 L Milch").unit).toBe("L");
    expect(splitQuantity("1 G Milch").unit).toBeUndefined();
    expect(splitQuantity("2 Ei").unit).toBeUndefined();
    expect(splitQuantity("2 el Öl").unit).toBeUndefined();
  });

  it("does not take the start of a longer word", () => {
    expect(splitQuantity("1 Prisenkuchen").unit).toBeUndefined();
    expect(splitQuantity("1 Bundmesser").unit).toBeUndefined();
  });

  it("the line becomes a normal need", () => {
    expect(itemFromLine("1 prise Salz", "R")).toMatchObject({ amount: 1, unit: "Prise", name: "Salz" });
  });
});

describe("equipment words are no ingredients", () => {
  it.each(["Mörser", "Springform (26 cm)", "Form", "Schüssel", "Kastenform, gefettet", "Rührschüssel", "springform"])(
    "%s is equipment",
    (n) => expect(isEquipmentName(n)).toBe(true),
  );
  it.each(["Formfleisch", "Pizzaform-Teig", "Brotformen-Mehl", "Salz", "Schüsselbrot", "Käse in Form", "Mörserpaste"])(
    "%s stays on the list",
    (n) => expect(isEquipmentName(n)).toBe(false),
  );
  it("leaves them off the shopping list", () => {
    const items = itemsFromRecipe("R", [
      { title: "Zutaten", ingredients: ["1 Mörser (optional)", "1 Springform (26 cm)", "200 g Mehl", "1 Schüssel"] },
    ]);
    expect(items.map((i) => i.name)).toEqual(["Mehl"]);
  });
});

describe("piece weights", () => {
  it("Spitzpaprika and Walnusskerne have an estimate", () => {
    expect(pieceWeight(ingredientKey("rote Spitzpaprika"))).toBe(120);
    expect(pieceWeight(ingredientKey("Walnusskerne"))).toBe(5);
    expect(pieceWeight(ingredientKey("Paprika"))).toBe(160);
  });
});

describe("gr with a thousands group", () => {
  it("reads 1.000 gr as 1000 g", () => {
    expect(readNumber("1.000", "gr")).toBe(1000);
    expect(splitQuantity("1.000 gr Mehl")).toMatchObject({ amount: 1000, unit: "g", rest: "Mehl" });
    expect(splitQuantity("1.500 gr. Kartoffeln")).toMatchObject({ amount: 1500, unit: "g" });
  });
  it("scales and shows it like g", () => {
    const text = (f: number) =>
      scaleLine("1.000 gr Mehl", f, "de")
        .map((p) => (typeof p === "string" ? p : p.text))
        .join("");
    expect(text(1)).toBe("1.000 gr Mehl");
    expect(text(2)).toBe("2000 gr Mehl");
  });
  it("rounds and adds up like g", () => {
    expect(formatQuantity(41.6667, "gr", "de")).toBe(formatQuantity(41.6667, "g", "de"));
    expect(baseUnit("gr")).toEqual(["g", 1]);
    expect(baseUnit("gr.")).toEqual(["g", 1]);
  });
});

describe("gr is no large mark for a mass", () => {
  it.each([
    "5 gr Paprika edelsüß",
    "8 gr Paprika geräuchert",
    "10 gr getrocknete Tomaten",
    "5 gr Zwiebel getrocknet",
    "2,5 gr Zwiebel",
    "5 gr Zwiebelpulver",
    "5 gr gemahlener Pfeffer",
  ])("%s", (line) => {
    expect(splitQuantity(line).unit).toBe("g");
  });
  it("a large piece stays", () => {
    expect(splitQuantity("2 gr. Tomaten").unit).toBeUndefined();
    expect(splitQuantity("1 gr. rote Zwiebel").unit).toBeUndefined();
  });
});

describe("Stange as a unit", () => {
  it("a stalk of leek is one piece of leek", () => {
    expect(estimatedGrams({ key: ingredientKey("Lauch"), amount: 1, unit: "Stange" })).toBe(200);
    expect(estimatedGrams({ key: ingredientKey("Lauch"), amount: 2, unit: "Stangen" })).toBe(400);
    expect(estimatedGrams({ key: ingredientKey("Zimt"), amount: 1, unit: "Stange" })).toBeUndefined();
  });
  it("is counted, not rounded to thirds", () => {
    expect(formatQuantity(2.4, "Stangen", "de")).toBe("2 ½");
  });
});

describe("gr as large: tails, forms and compounds", () => {
  it.each([
    "1 gr. Zitrone, Saft und Schale",
    "1 gr. Zitrone (Saft und Schale)",
    "4 gr. Kartoffeln für Püree",
    "4 gr. Kartoffeln, gekocht",
    "2 gr. Eier, hartgekocht",
    "2 gr. Zwiebeln, gegrillt",
    "3 gr. gekochte Kartoffeln",
    "2 gr. Äpfel",
    "1 gr. Bio-Zitrone",
    "1 gr. Bio-Orange",
    "1 gr. rote Paprika",
    "2 gr. Paprikaschoten",
  ])("%s stays pieces", (line) => {
    expect(splitQuantity(line).unit).toBeUndefined();
  });

  it.each([
    "5 gr Paprika",
    "5 gr. Paprika, edelsüß",
    "5 gr Paprika edelsüß",
    "5 gr getrocknete Tomaten",
    "5 gr Bio-Zwiebelpulver",
  ])("%s stays grams", (line) => {
    expect(splitQuantity(line).unit).toBe("g");
  });
});

describe("scaleLine reads gr as large like splitQuantity", () => {
  const text = (line: string, f: number) =>
    scaleLine(line, f, "de")
      .map((p) => p.text)
      .join("");
  it("counts in pieces, keeps gr as text", () => {
    expect(text("1 gr. Zwiebel", 0.5)).toBe("½ gr. Zwiebel");
    expect(text("1 gr. Zwiebel", 1.5)).toBe("1 ½ gr. Zwiebel");
    expect(text("2 gr. Tomaten", 2)).toBe("4 gr. Tomaten");
  });
  it("scales grams as grams", () => {
    expect(text("200 gr Mehl", 2)).toBe("400 gr Mehl");
  });
});
