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
  });
  it("repeats a tail of use on every line", () => {
    expect(splitAnd("Salz und Pfeffer nach Geschmack")).toEqual(["Salz nach Geschmack", "Pfeffer nach Geschmack"]);
    expect(splitAnd("Salz und Pfeffer zum Abschmecken")).toEqual(["Salz zum Abschmecken", "Pfeffer zum Abschmecken"]);
  });
  it("keeps compounds, fixed pairs and described nouns whole", () => {
    for (const t of [
      "Frucht und Nuss Mischung",
      "Dinkel und Weizen Tortillas",
      "rote und gelbe Paprika",
      "Kirschtomaten, rote und gelbe",
      "Salz und Pfeffer aus der Mühle",
      "Salz und schwarzer Pfeffer",
      "Wolle und Pfeffer",
      "Butter und Mehl für die Form",
      "Zucker, braun",
      "Salz, Pfeffer und frische Kräuter",
      "Sahne und Milch gemischt",
      "Mehl und Wasser",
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
