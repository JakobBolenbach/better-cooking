import { describe, expect, it } from "vitest";
import { effectiveSort, orderRows, parseShoppingSort, sortByName } from "../src/shoppingSort";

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

  it("sorts umlauts with their base letter in German and English", () => {
    for (const lang of ["de", "de-DE", "en"]) {
      expect(names(sortByName(rows("Zucker", "Äpfel", "Butter", "Ananas"), false, lang))).toEqual([
        "Ananas",
        "Äpfel",
        "Butter",
        "Zucker",
      ]);
    }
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
  it("knows the four modes", () => {
    for (const m of ["aisle", "store", "az", "za"]) expect(parseShoppingSort(m)).toBe(m);
  });
  it("reads the old switch, nothing and broken values as category", () => {
    for (const v of [true, false, null, undefined, "", "yes", "AZ", 1, {}]) expect(parseShoppingSort(v)).toBe("aisle");
  });
});

describe("effectiveSort", () => {
  it("uses 'by store' only where a plan is shown, else the categories; the other modes are never changed", () => {
    expect(effectiveSort("store", true)).toBe("store");
    expect(effectiveSort("store", false)).toBe("aisle");
    for (const m of ["aisle", "az", "za"] as const)
      for (const shown of [true, false]) expect(effectiveSort(m, shown)).toBe(m);
  });
  it("orders the rows of the plan's sections by category", () => {
    const r = rows("Milch", "Käse", "Gurke", "Apfel");
    expect(names(orderRows(r, "store", "de"))).toEqual(names(orderRows(r, "aisle", "de")));
  });
});
