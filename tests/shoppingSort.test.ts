import { describe, expect, it } from "vitest";
import { orderRows, parseShoppingSort, sortByName } from "../src/shoppingSort";

const rows = (...names: string[]) => names.map((name, i) => ({ name, i }));
const names = (r: { name: string }[]) => r.map((x) => x.name);

describe("sortByName", () => {
  it("sorts A to Z and Z to A, ignoring case", () => {
    const r = rows("milch", "Äpfel", "Butter", "apfelmus");
    expect(names(sortByName(r, false, "de"))).toEqual(["Äpfel", "apfelmus", "Butter", "milch"]);
    expect(names(sortByName(r, true, "de"))).toEqual(["milch", "Butter", "apfelmus", "Äpfel"]);
  });

  it("counts numbers by value", () => {
    expect(names(sortByName(rows("10 Eier", "2 Eier", "Eier"), false, "en"))).toEqual(["2 Eier", "10 Eier", "Eier"]);
  });

  it("keeps equal names in their order, in both directions, and does not change the input", () => {
    const r = [
      { name: "Milch", i: 0 },
      { name: "milch", i: 1 },
      { name: "Brot", i: 2 },
      { name: "MILCH", i: 3 },
    ];
    expect(sortByName(r, false, "de").map((x) => x.i)).toEqual([2, 0, 1, 3]);
    expect(sortByName(r, true, "de").map((x) => x.i)).toEqual([0, 1, 3, 2]);
    expect(r.map((x) => x.i)).toEqual([0, 1, 2, 3]);
  });

  it("follows the alphabet of the language", () => {
    expect(names(sortByName(rows("Zucker", "Ölivenöl", "Olive"), false, "de"))).toEqual([
      "Olive",
      "Ölivenöl",
      "Zucker",
    ]);
    expect(names(sortByName(rows("Zander", "Ärmel", "Anis"), false, "sv"))).toEqual(["Anis", "Zander", "Ärmel"]);
  });
});

describe("orderRows", () => {
  const r = rows("Spaghetti", "Äpfel", "Milch", "Brötchen");
  it("by category groups in the order of the walk and keeps the order inside a category", () => {
    expect(names(orderRows(r, "aisle", "de"))).toEqual(["Äpfel", "Brötchen", "Milch", "Spaghetti"]);
    expect(names(orderRows(rows("Milch", "Käse", "Gurke", "Apfel"), "aisle", "de"))).toEqual([
      "Gurke",
      "Apfel",
      "Milch",
      "Käse",
    ]);
  });
  it("sorts by name in the other modes", () => {
    expect(names(orderRows(r, "az", "de"))).toEqual(["Äpfel", "Brötchen", "Milch", "Spaghetti"]);
    expect(names(orderRows(r, "za", "de"))).toEqual(["Spaghetti", "Milch", "Brötchen", "Äpfel"]);
  });
});

describe("parseShoppingSort", () => {
  it("knows the three modes", () => {
    for (const m of ["aisle", "az", "za"]) expect(parseShoppingSort(m)).toBe(m);
  });
  it("reads the old switch, nothing and broken values as category", () => {
    for (const v of [true, false, null, undefined, "", "yes", "AZ", 1, {}]) expect(parseShoppingSort(v)).toBe("aisle");
  });
});
