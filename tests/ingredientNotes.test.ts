// Note clauses in a list name that are no part of what is bought (src/ingredientNotes.ts, docs/shopping-identity.md "What is no kind of the ingredient").
import { describe, expect, it } from "vitest";
import { buyNames, onlyWater } from "../src/buyName";
import { kindsOf, plainName } from "../src/ingredientKey";
import { isNoteClause, sourceProduct, withoutNotes, withoutPlaceNote } from "../src/ingredientNotes";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { itemFromLine } from "../src/shopping";
import { isWater } from "../src/water";

const name = (line: string) => itemFromLine(line, "r").name;
const meets = (line: string, title: string): boolean =>
  (scoreProduct(prepareItem(buyNames(name(line))[0]), prepareProduct({ title })) ?? 0) > 0;

describe("note clauses", () => {
  it("are told from kinds", () => {
    expect(isNoteClause("10 bis 15 g nach Geschmack")).toBe(true);
    expect(isNoteClause("grobe Angabe")).toBe(true);
    expect(isNoteClause("Menge nicht angegeben")).toBe(true);
    expect(isNoteClause("frisch ist laut Quelle besser")).toBe(true);
    expect(isNoteClause("von einer Limette")).toBe(false);
    expect(isNoteClause("festkochend")).toBe(false);
    expect(isNoteClause("nicht gesalzen")).toBe(false);
    expect(isNoteClause("3,5 %")).toBe(false);
  });
  it("drop as a clause, the rest of a bracket stays", () => {
    expect(withoutNotes("getrocknet; frisch ist laut Quelle besser, Menge nach Geschmack")).toBe("getrocknet");
    expect(withoutNotes("festkochend, grobe Angabe")).toBe("festkochend");
    expect(withoutNotes("3,5 %")).toBe("3,5 %");
  });
  it("leave no word of an amount note in the buy name", () => {
    expect(buyNames(name("12 g Salz (10 bis 15 g nach Geschmack)"))).toEqual(["Salz"]);
    expect(buyNames(name("650 g Weizenmehl Type 405 (11 bis 15 % Eiweiß)"))).toEqual(["Weizenmehl Type 405"]);
    expect(kindsOf("Milch (ca. 2 EL mehr)")).toBe("");
  });
  it("leave no word of a source note in the buy name", () => {
    expect(buyNames(name("200 g Weizenmehl, schwach (Original: harina, entspricht etwa Type 405)"))).toEqual([
      "Weizenmehl schwach",
    ]);
    expect(buyNames(name("Zitronensaft (in den Schritten genannt, Menge nicht angegeben)"))).toEqual(["Zitronensaft"]);
  });
  it("keep a kind that sits next to a note", () => {
    expect(plainName("Kartoffeln (festkochend, grobe Angabe)")).toBe("Kartoffeln, festkochend");
    expect(plainName("Majoran (getrocknet; frisch ist laut Quelle besser)")).toBe("Majoran, getrocknet");
    expect(buyNames(name("500 g Kartoffeln (festkochend, grobe Angabe)"))).toEqual(["Kartoffeln festkochend"]);
    expect(meets("500 g Kartoffeln (festkochend, grobe Angabe)", "Kartoffeln mehligkochend")).toBe(false);
  });
  it("keep a negated kind: it can change the product", () => {
    expect(kindsOf("Butter (nicht gesalzen)")).toBe("nicht gesalzen");
  });
});

describe("a product the source names", () => {
  it("is read from the clause and tried before the general name", () => {
    expect(sourceProduct("in der Quelle Sonnenblumenöl")).toBe("Sonnenblumenöl");
    expect(sourceProduct("laut Quelle besser")).toBeUndefined();
    expect(sourceProduct("frisch ist laut Quelle besser")).toBeUndefined();
    expect(name("100 ml Öl (in der Quelle Sonnenblumenöl)")).toBe("Öl (laut Quelle Sonnenblumenöl)");
    expect(buyNames(name("100 ml Öl (in der Quelle Sonnenblumenöl)"))).toEqual(["Sonnenblumenöl", "Öl"]);
    expect(buyNames("Sahne (laut Quelle Schlagsahne)")).toEqual(["Schlagsahne", "Sahne"]);
  });
  it("makes the line meet that product, and not another oil", () => {
    expect(meets("100 ml Öl (in der Quelle Sonnenblumenöl)", "Sonnenblumenöl")).toBe(true);
    expect(meets("100 ml Öl (in der Quelle Sonnenblumenöl)", "Olivenöl")).toBe(false);
  });
  it("is a note when no product follows", () => {
    expect(buyNames(name("100 g Butter (laut Quelle gesalzen)"))).toEqual(["Butter"]);
  });
});

describe("a place note", () => {
  it("of the chilled shelf goes, also in the main name", () => {
    expect(withoutPlaceNote("500 g Gnocchi aus dem Kühlregal")).not.toMatch(/Kühl/);
    expect(buyNames(name("500 g Gnocchi aus dem Kühlregal"))).toEqual(["Gnocchi"]);
    expect(buyNames(name("500 g Gnocchi (aus der Kühltheke)"))).toEqual(["Gnocchi"]);
  });
  it("of the frozen shelf stays as TK and does not meet fresh", () => {
    expect(buyNames(name("300 g Erbsen (aus dem Tiefkühlregal)"))).toEqual(["Erbsen TK"]);
    expect(buyNames(name("300 g Erbsen aus dem Tiefkühlfach"))).toEqual(["Erbsen TK"]);
    expect(meets("300 g Erbsen (aus dem Tiefkühlregal)", "Erbsen TK")).toBe(true);
    expect(meets("300 g Erbsen (aus dem Tiefkühlregal)", "Erbsen")).toBe(false);
  });
});

describe("water with a note", () => {
  it("is water without the note, so it stays off the list", () => {
    const line = "340 ml Wasser, lauwarm (grobe Angabe, ggf. 10 bis 20 ml mehr)";
    expect(isWater(name(line))).toBe(true);
    expect(onlyWater(name(line))).toBe(true);
  });
});
