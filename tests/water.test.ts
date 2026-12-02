// Water never goes onto the shopping list or into the plan (#238); salt, pepper and oil stay; mineral water is a product.
import { describe, expect, it } from "vitest";
import { itemsFromRecipe } from "../src/shopping";
import { shopItemsFromList } from "../src/shopPlanItems";
import { isWater } from "../src/water";

describe("isWater", () => {
  it.each([
    "Wasser",
    "Leitungswasser",
    "heißes Wasser",
    "kaltes Wasser",
    "lauwarmes Wasser",
    "kochendes Wasser",
    "Wasser, Wasser pro Nudeln",
    "Wasser, kalt",
    "Salzwasser",
    "water",
    "hot water",
    "cold water",
    "tap water",
    "lukewarm water",
  ])("%s", (name) => expect(isWater(name)).toBe(true));

  it.each([
    "Mineralwasser",
    "Kokoswasser",
    "Tonic Water",
    "Wassermelone",
    "Salz",
    "Pfeffer",
    "Olivenöl",
    "Brühe",
    "Wasser Reis",
    "",
  ])("%s is not", (name) => expect(isWater(name)).toBe(false));
});

describe("water on the list and in the plan", () => {
  const groups = [
    {
      title: "",
      ingredients: [
        "500 ml Wasser",
        "1 Liter heißes Wasser",
        "2 EL Olivenöl",
        "1 TL Salz",
        "Pfeffer",
        "1 l Mineralwasser",
        "200 g Mehl",
      ],
    },
  ];
  it("is left out when a recipe is added", () => {
    expect(itemsFromRecipe("R", groups).map((i) => i.name)).toEqual([
      "Olivenöl",
      "Salz",
      "Pfeffer",
      "Mineralwasser",
      "Mehl",
    ]);
  });
  it("is left out of the plan when a recipe put it there on a list written before", () => {
    const list = "- [ ] 500 ml Wasser · R\n- [ ] 2 EL Olivenöl · R\n- [ ] Salz\n- [ ] 1 Mineralwasser\n";
    expect(shopItemsFromList(list).map((i) => i.name)).toEqual(["Olivenöl", "Salz", "Mineralwasser"]);
  });
  it("stays in the plan when the shopper wrote it: it is meant to be bought", () => {
    const list = "- [ ] 6 Flaschen Wasser\n- [ ] Leitungswasser\n- [ ] 1 Kiste Wasser · R\n- [ ] 500 ml Wasser · R\n";
    expect(shopItemsFromList(list).map((i) => i.name)).toEqual(["Flaschen Wasser", "Leitungswasser", "Kiste Wasser"]);
  });
});
