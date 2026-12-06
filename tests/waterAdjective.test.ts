// Review round 7 of PR 312 (#238): beside a water side only a recognised adjective belongs to the water; a name replaces it.
import { describe, expect, it } from "vitest";
import { buyNames, onlyWater } from "../src/buyName";
import { splitOr } from "../src/buyOr";
import { isWater } from "../src/water";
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
    const list = shopItemsFromList(`- [ ] 1 l ${line} · A\n`);
    expect(list).toHaveLength(1);
    expect(buyNames(list[0].name)).toEqual([buy]);
    const items = itemsFromRecipe("A", [{ ingredients: [`1 l ${line}`] }]);
    expect(items).toHaveLength(1);
    expect(buyNames(items[0].name)).toEqual([buy]);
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
      "ice",
      "iced",
      "cool",
      "room-temperature",
    ]) {
      expect(onlyWater(`${adj} or water`), adj).toBe(true);
    }
  });
  it("a name, not a water word, beside water, also an English plural or noun ending in -es", () => {
    for (const [line, buy] of [
      ["juices or water", "juices"],
      ["molasses or water", "molasses"],
      ["pickles or water", "pickles"],
      ["water or juices", "juices"],
      ["sprudel or water", "sprudel"],
    ]) {
      expect(splitOr(line), line).toEqual([buy]);
      expect(onlyWater(line), line).toBe(false);
      const items = itemsFromRecipe("A", [{ ingredients: [`1 cup ${line}`] }]);
      expect(items.map((i) => buyNames(i.name))).toEqual([[buy]]);
    }
  });
});

describe("one truth for a water word: isWater and the adjective agree", () => {
  it.each(["ice water", "iced water", "cool water", "room-temperature water", "heißes Wasser", "eiskaltes Wasser"])(
    "%s is water and never listed",
    (name) => {
      expect(isWater(name)).toBe(true);
      expect(onlyWater(name)).toBe(true);
      expect(itemsFromRecipe("A", [{ ingredients: [`1/2 cup ${name}`] }])).toEqual([]);
      expect(shopItemsFromList(`- [ ] 1/2 cup ${name} · A\n`)).toEqual([]);
    },
  );
  it.each(["cold or ice water", "ice or cold water", "ice or water", "cool or iced water", "kaltes oder Eiswasser"])(
    "%s is only water",
    (line) => {
      expect(onlyWater(line)).toBe(true);
      expect(buyNames(line)).toEqual([]);
      expect(itemsFromRecipe("A", [{ ingredients: [`1 cup ${line}`] }])).toEqual([]);
    },
  );
  it("sparkling and still water are products and are bought", () => {
    for (const name of ["sparkling water", "still water", "sparkling or still water"]) {
      expect(isWater(name), name).toBe(false);
      expect(onlyWater(name), name).toBe(false);
      expect(itemsFromRecipe("A", [{ ingredients: [`1 l ${name}`] }]), name).toHaveLength(1);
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
    "Heißes oder kaltes Wasser",
    "Kochendes oder warmes Wasser",
    "Kaltes oder lauwarmes Wasser",
    "Hot or cold water",
    "Heisses oder kaltes Wasser",
    "heisses oder kaltes Wasser",
    "Kochendes oder heisses Wasser",
  ])("%s", (line) => {
    expect(buyNames(line)).toEqual([]);
    expect(onlyWater(line)).toBe(true);
    expect(shopItemsFromList(`- [ ] 1 l ${line} · A\n`)).toEqual([]);
    expect(itemsFromRecipe("A", [{ ingredients: [`1 l ${line}`] }])).toEqual([]);
  });
});

describe("a line of water without its temperature word", () => {
  it("fresh or cold water is only water for buyNames, which still sees the raw line", () => {
    expect(buyNames("fresh or cold water")).toEqual([]);
  });
  it("a recipe line of it is water too and never reaches the list as 'fresh or water'", () => {
    for (const line of ["fresh or cold water", "frisches oder kaltes Wasser"])
      expect(itemsFromRecipe("A", [{ ingredients: [`1 l ${line}`] }])).toEqual([]);
  });
<<<<<<< Updated upstream
  it("a sparkling, mineral or still water of a recipe line stays on the list", () => {
    for (const line of [
      "200 ml Wasser (mit Kohlensäure)",
      "200 ml Wasser, Mineral",
      "200 ml Wasser, still",
      "200 ml Wasser (sprudelnd)",
    ])
      expect(itemsFromRecipe("A", [{ ingredients: [line] }])).toHaveLength(1);
    expect(itemsFromRecipe("A", [{ ingredients: ["200 ml Wasser, kalt"] }])).toEqual([]);
  });
  it("a note that is no water product leaves a temperature line water (#324, round 9)", () => {
    for (const line of [
      "1 l frisches oder kaltes Wasser (zum Quellen)",
      "1 cup fresh or cold water, plus more if the dough is still dry",
      "1 cup fresh or cold water (more if the dough is still dry)",
    ])
      expect(itemsFromRecipe("A", [{ ingredients: [line] }])).toEqual([]);
    expect(itemsFromRecipe("A", [{ ingredients: ["200 ml Wasser (zum Quellen)"] }])).toEqual([]);
    expect(itemsFromRecipe("A", [{ ingredients: ["200 ml Wasser (still)"] }])).toHaveLength(1);
    expect(itemsFromRecipe("A", [{ ingredients: ["200 ml Quellwasser"] }])).toHaveLength(1);
  });
=======
>>>>>>> Stashed changes
  it("a capitalised adjective beside a water is the water's", () => {
    expect(buyNames("Heißes oder Wasser")).toEqual([]);
    expect(buyNames("Rum oder Wasser")).toEqual(["Rum"]);
  });
});

describe("temperature words stay noise outside a water", () => {
  it("lauwarme Milch is Milch, kaltes Wasser oder Milch buys Milch", () => {
    expect(buyNames("lauwarme Milch")).toEqual(["Milch"]);
    expect(buyNames("kaltes Wasser oder Milch")).toEqual(["Milch"]);
  });
});
