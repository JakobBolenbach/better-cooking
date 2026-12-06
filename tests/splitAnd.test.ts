// "X und Y" between two independent nouns is two list items (#362, part of #352).
import { describe, expect, it } from "vitest";
import { addToList, itemsFromRecipe, itemLine } from "../src/shopping";
import { splitAnd } from "../src/splitAnd";

describe("splitAnd", () => {
  it("splits two nouns of the list", () => {
    expect(splitAnd("Salz und Pfeffer")).toEqual(["Salz", "Pfeffer"]);
    expect(splitAnd("Knoblauch und Ingwer")).toEqual(["Knoblauch", "Ingwer"]);
    expect(splitAnd("Öl und Essig")).toEqual(["Öl", "Essig"]);
    expect(splitAnd("salt and pepper")).toEqual(["salt", "pepper"]);
  });
  it("splits a list of nouns", () => {
    expect(splitAnd("Salz, Pfeffer und Zucker")).toEqual(["Salz", "Pfeffer", "Zucker"]);
    expect(splitAnd("Zimt, Muskat")).toEqual(["Zimt", "Muskat"]);
  });
  it("puts the amount on every line", () => {
    expect(splitAnd("1 TL Salz und Pfeffer")).toEqual(["1 TL Salz", "1 TL Pfeffer"]);
    expect(splitAnd("2 EL Öl und Essig")).toEqual(["2 EL Öl", "2 EL Essig"]);
    expect(splitAnd("2 EL Zimt und Zucker")).toEqual(["2 EL Zimt", "2 EL Zucker"]);
  });
  it("repeats a tail of use on every line", () => {
    expect(splitAnd("Salz und Pfeffer nach Geschmack")).toEqual(["Salz nach Geschmack", "Pfeffer nach Geschmack"]);
    expect(splitAnd("Salz und Pfeffer zum Abschmecken")).toEqual(["Salz zum Abschmecken", "Pfeffer zum Abschmecken"]);
  });
  it("copies the amount to every line only after je or in a small unit", () => {
    expect(splitAnd("je 1 TL Salz und Pfeffer")).toEqual(["1 TL Salz", "1 TL Pfeffer"]);
    expect(splitAnd("je 200 g Butter und Zucker")).toEqual(["200 g Butter", "200 g Zucker"]);
    expect(splitAnd("each 1 tsp salt and pepper")).toEqual(["1 tsp salt", "1 tsp pepper"]);
    expect(splitAnd("1 Prise Salz und Pfeffer")).toEqual(["1 Prise Salz", "1 Prise Pfeffer"]);
    expect(splitAnd("1 tbsp sugar and cinnamon")).toEqual(["1 tbsp sugar", "1 tbsp cinnamon"]);
  });
  it("does not double an amount in grams, millilitres or pieces", () => {
    for (const t of [
      "200 g Butter und Zucker",
      "2 Becher Zimt und Zucker",
      "2 Zehen Knoblauch und Ingwer",
      "100 ml Öl und Essig",
      "2 Knoblauch und Ingwer",
      "1 cup sugar and flour",
    ])
      expect(splitAnd(t), t).toEqual([t]);
  });
  it("repeats a tail of use after a comma and every note word", () => {
    expect(splitAnd("Salz und Pfeffer, nach Geschmack")).toEqual(["Salz nach Geschmack", "Pfeffer nach Geschmack"]);
    expect(splitAnd("Salz und Pfeffer, zum Abschmecken")).toEqual(["Salz zum Abschmecken", "Pfeffer zum Abschmecken"]);
    expect(splitAnd("Salz und Pfeffer nach Belieben")).toEqual(["Salz nach Belieben", "Pfeffer nach Belieben"]);
    expect(splitAnd("Salz und Pfeffer bei Bedarf")).toEqual(["Salz bei Bedarf", "Pfeffer bei Bedarf"]);
    expect(splitAnd("salt and pepper, as needed")).toEqual(["salt as needed", "pepper as needed"]);
    expect(splitAnd("Salz und Pfeffer optional")).toEqual(["Salz optional", "Pfeffer optional"]);
    expect(splitAnd("Salz und Pfeffer,")).toEqual(["Salz und Pfeffer,"]);
    expect(splitAnd(", nach Geschmack")).toEqual([", nach Geschmack"]);
  });
  it("takes the basics of the shared list, and the ampersand", () => {
    expect(splitAnd("Meersalz und schwarzer Pfeffer")).toEqual(["Meersalz", "schwarzer Pfeffer"]);
    expect(splitAnd("Salz und weißer Pfeffer")).toEqual(["Salz", "weißer Pfeffer"]);
    expect(splitAnd("Meersalz und Pfeffer")).toEqual(["Meersalz", "Pfeffer"]);
    expect(splitAnd("Olivenöl und Essig")).toEqual(["Olivenöl", "Essig"]);
    expect(splitAnd("olive oil and black pepper")).toEqual(["olive oil", "black pepper"]);
    expect(splitAnd("Salz & Pfeffer")).toEqual(["Salz", "Pfeffer"]);
  });
  it("splits water off: the recipe water is dropped from the list anyway", () => {
    expect(splitAnd("Mehl und Wasser")).toEqual(["Mehl", "Wasser"]);
    expect(itemsFromRecipe("R", [{ ingredients: ["Mehl und Wasser"] }], 1, []).map((i) => i.name)).toEqual(["Mehl"]);
  });
  it("reads the small units as isSpoonUnit does, also their plurals", () => {
    expect(splitAnd("2 Prisen Salz und Pfeffer")).toEqual(["2 Prisen Salz", "2 Prisen Pfeffer"]);
    expect(splitAnd("2 teaspoons salt and pepper")).toEqual(["2 teaspoons salt", "2 teaspoons pepper"]);
    expect(splitAnd("2 cups flour and sugar")).toEqual(["2 cups flour and sugar"]);
  });
  it("keeps compounds, fixed pairs and described nouns whole", () => {
    for (const t of [
      "Frucht und Nuss Mischung",
      "Dinkel und Weizen Tortillas",
      "rote und gelbe Paprika",
      "Kirschtomaten, rote und gelbe",
      "Salz und Pfeffer aus der Mühle",
      "Salz und schwarzer Pfeffer aus der Mühle",
      "Wolle und Pfeffer",
      "Butter und Mehl für die Form",
      "Zucker, braun",
      "Salz, Pfeffer und frische Kräuter",
      "Sahne und Milch gemischt",
      "Salz",
      "Salz und",
      "",
    ])
      expect(splitAnd(t), t).toEqual([t]);
  });
});

describe("itemsFromRecipe with a split line", () => {
  const lines = (g: string[], skip: string[] = []) =>
    itemsFromRecipe("R", [{ ingredients: g }], 1, skip).map((i) => itemLine(i, "de"));
  it("makes one item per noun, for the factor too", () => {
    expect(lines(["Salz und Pfeffer", "2 EL Öl"])).toEqual([
      "- [ ] Salz · R",
      "- [ ] Pfeffer · R",
      "- [ ] 2 EL Öl · R",
    ]);
    expect(itemsFromRecipe("R", [{ ingredients: ["1 TL Salz und Pfeffer"] }], 2).map((i) => i.amount)).toEqual([2, 2]);
  });
  it("leaves out both items of a skipped line", () => {
    expect(lines(["Salz und Pfeffer", "1 Zwiebel"], ["0-0"])).toEqual(["- [ ] 1 Zwiebel · R"]);
  });
  it("merges with the same noun of another recipe on the list", () => {
    const items = itemsFromRecipe("R", [{ ingredients: ["Salz und Pfeffer"] }]);
    const once = addToList("", items, "Einkauf", [], "de");
    const twice = addToList(once, itemsFromRecipe("S", [{ ingredients: ["Salz"] }]), "Einkauf", [], "de");
    expect(twice.split("\n").filter((l) => l.startsWith("- ["))).toEqual(["- [ ] Salz · R, S", "- [ ] Pfeffer · R"]);
  });
});
