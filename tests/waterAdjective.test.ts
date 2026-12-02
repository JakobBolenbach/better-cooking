// Review round 7 of PR 312 (#238): beside a water side only a recognised adjective belongs to the water; a name replaces it.
import { describe, expect, it } from "vitest";
import { buyNames, onlyWater } from "../src/buyName";
import { splitOr } from "../src/buyOr";
import { itemsFromRecipe } from "../src/shopping";
import { shopItemsFromList } from "../src/shopPlanItems";

describe("a name beside water replaces the water", () => {
  it.each([
    ["Rum oder Wasser", "Rum"],
    ["Wasser oder Rum", "Rum"],
    ["lemon juice or water", "lemon juice"],
    ["coffee or water", "coffee"],
    ["wine or water", "wine"],
    ["Rum oder heißes Wasser", "Rum"],
    ["coffee or hot water", "coffee"],
    ["Kaffee oder kaltes Wasser", "Kaffee"],
  ])("%s buys %s", (line, buy) => {
    expect(splitOr(line)).toEqual([buy]);
    expect(buyNames(line)).toEqual([buy]);
    expect(onlyWater(line)).toBe(false);
    expect(shopItemsFromList(`- [ ] 1 l ${line} · A\n`).map((i) => i.name)).toHaveLength(1);
    expect(itemsFromRecipe("A", [{ ingredients: [`1 l ${line}`] }]).map((i) => i.name)).toHaveLength(1);
  });
  it("keeps an English adjective of the list beside water as water", () => {
    for (const adj of [
      "hot",
      "cold",
      "boiling",
      "lukewarm",
      "warm",
      "filtered",
      "tap",
      "sparkling",
      "still",
      "iced",
      "cool",
    ]) {
      expect(onlyWater(`${adj} or water`), adj).toBe(true);
    }
  });
});

describe("the adjective cases stay water", () => {
  it.each([
    "heißes oder warmes Wasser",
    "hot or cold water",
    "heißes oder Eiswasser",
    "boiling or cold water",
    "abgekochtes oder gefiltertes Wasser",
  ])("%s", (line) => {
    expect(buyNames(line)).toEqual([]);
    expect(onlyWater(line)).toBe(true);
    expect(shopItemsFromList(`- [ ] 1 l ${line} · A\n`)).toEqual([]);
    expect(itemsFromRecipe("A", [{ ingredients: [`1 l ${line}`] }])).toEqual([]);
  });
});
