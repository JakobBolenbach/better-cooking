import { describe, expect, it } from "vitest";
import { AISLES, KEYWORD_COUNT, aisleOf, groupByAisle } from "../src/aisles";
import { CASES } from "./aisleCases";

describe("aisleOf", () => {
  for (const [aisle, names] of Object.entries(CASES))
    it(`puts ${aisle} where it belongs (${names.length} names)`, () => {
      const wrong = names.filter((n) => aisleOf(n) !== aisle).map((n) => `${n} → ${aisleOf(n)}`);
      expect(wrong).toEqual([]);
    });

  it("covers more than 250 names and has more than 250 entries in the lists", () => {
    expect(Object.values(CASES).flat().length).toBeGreaterThan(250);
    expect(KEYWORD_COUNT).toBeGreaterThan(250);
  });

  it("lets the last part of a German compound decide", () => {
    expect(aisleOf("Tomaten")).toBe("produce");
    expect(aisleOf("Kirschtomaten")).toBe("produce");
    expect(aisleOf("Tomatenmark")).toBe("cans");
    expect(aisleOf("Dosentomaten")).toBe("cans");
    expect(aisleOf("Schlagsahne")).toBe("dairy");
    expect(aisleOf("Erdnussbutter")).toBe("cans");
    expect(aisleOf("Butterkeks")).toBe("sweets");
    expect(aisleOf("Buttermilch")).toBe("dairy");
    expect(aisleOf("Schweinefleisch")).toBe("meat");
    expect(aisleOf("Wildschwein")).toBe("meat");
  });

  it("lets the last word of an English name decide", () => {
    expect(aisleOf("olive oil")).toBe("spices");
    expect(aisleOf("garlic powder")).toBe("spices");
    expect(aisleOf("chicken stock")).toBe("cans");
    expect(aisleOf("chicken breast")).toBe("meat");
    expect(aisleOf("coconut oil")).toBe("spices");
    expect(aisleOf("lemon juice")).toBe("spices");
    expect(aisleOf("orange juice")).toBe("drinks");
  });

  it("ignores amounts words, case, umlaut spelling and hyphens", () => {
    expect(aisleOf("KÄSE")).toBe("dairy");
    expect(aisleOf("kaese")).toBe("dairy");
    expect(aisleOf("Hähnchenbrust")).toBe("meat");
    expect(aisleOf("Haehnchenbrust")).toBe("meat");
    expect(aisleOf("Dinkel-Vollkornmehl")).toBe("dry");
    expect(aisleOf("Bio-Eier")).toBe("dairy");
    expect(aisleOf("Mozzarella-Kugeln")).toBe("dairy");
  });

  it("does not match the end of an unrelated word", () => {
    expect(aisleOf("Preiselbeeren")).toBe("produce");
    expect(aisleOf("Reise")).not.toBe("frozen");
    expect(aisleOf("Zweig")).toBe("other");
    expect(aisleOf("Hanteln")).toBe("other");
    expect(aisleOf("Brei")).toBe("other");
    expect(aisleOf("Rente")).toBe("other");
    expect(aisleOf("Ente")).toBe("meat");
  });

  it("prefers a word before a comma to the words after it", () => {
    expect(aisleOf("Butter, weich")).toBe("dairy");
    expect(aisleOf("Mehl, Type 405")).toBe("dry");
    expect(aisleOf("Joghurt, 3,5 % Fett")).toBe("dairy");
    expect(aisleOf("Zwiebel, rot")).toBe("produce");
  });

  it("lets frozen and tinned override the shelf of the thing", () => {
    expect(aisleOf("Spinat")).toBe("produce");
    expect(aisleOf("TK Spinat")).toBe("frozen");
    expect(aisleOf("Wasser (Glas)")).toBe("drinks");
    expect(aisleOf("Mais (Dose)")).toBe("cans");
    expect(aisleOf("Pilze, Dose")).toBe("cans");
  });

  it("is the same for the same name every time and never throws", () => {
    for (const n of ["", "!!!", "€€", "Äpfel", "ñandú", "x".repeat(500)]) expect(aisleOf(n)).toBe(aisleOf(n));
  });
});

describe("groupByAisle", () => {
  const rows = ["Milch", "Tomaten", "Zeitschrift", "Brot", "Butter", "Äpfel", "Spülmittel", "TK-Erbsen", "Mehl"].map(
    (name, n) => ({
      name,
      n,
    }),
  );

  it("sorts the groups by the walk through the store and leaves out empty ones", () => {
    const groups = groupByAisle(rows);
    expect(groups.map((g) => g.aisle)).toEqual(["produce", "bakery", "dairy", "dry", "frozen", "household", "other"]);
    expect(groups.map((g) => g.aisle)).toEqual(AISLES.filter((a) => groups.some((g) => g.aisle === a)));
  });

  it("keeps the row objects and their order inside a group", () => {
    const groups = groupByAisle(rows);
    const dairy = groups.find((g) => g.aisle === "dairy")!;
    expect(dairy.rows.map((r) => r.name)).toEqual(["Milch", "Butter"]);
    expect(dairy.rows[0]).toBe(rows[0]);
    expect(dairy.rows[1]).toBe(rows[4]);
    expect(groups.flatMap((g) => g.rows).sort((a, b) => a.n - b.n)).toEqual(rows);
  });

  it("returns no groups for no rows and does not change its input", () => {
    expect(groupByAisle([])).toEqual([]);
    const copy = [...rows];
    groupByAisle(rows);
    expect(rows).toEqual(copy);
  });
});
