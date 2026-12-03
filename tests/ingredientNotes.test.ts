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
    expect(withoutNotes("getrocknet; frisch ist laut Quelle besser, Menge offen")).toBe("getrocknet");
    expect(withoutNotes("festkochend, grobe Angabe")).toBe("festkochend");
    expect(withoutNotes("3,5 %")).toBe("3,5 %");
  });
  it("leave no word of an amount note in the buy name", () => {
    expect(buyNames(name("8 g Pfeffer (5 bis 10 g nach Geschmack)"))).toEqual(["Pfeffer"]);
    expect(buyNames(name("650 g Dinkelmehl Type 630 (9 bis 12 % Eiweiß)"))).toEqual(["Dinkelmehl Type 630"]);
    expect(kindsOf("Milch (ca. 2 EL mehr)")).toBe("");
  });
  it("leave no word of a source note in the buy name", () => {
    expect(buyNames(name("200 g Reis, rund (Original: arroz, entspricht etwa Risottoreis)"))).toEqual(["Reis rund"]);
    expect(buyNames(name("Honig (im Text genannt, Menge nicht angegeben)"))).toEqual(["Honig"]);
  });
  it("keep a kind that sits next to a note", () => {
    expect(plainName("Kartoffeln (festkochend, grobe Angabe)")).toBe("Kartoffeln, festkochend");
    expect(plainName("Thymian (getrocknet; frisch ist laut Quelle besser)")).toBe("Thymian, getrocknet");
    expect(buyNames(name("500 g Kartoffeln (festkochend, grobe Angabe)"))).toEqual(["Kartoffeln festkochend"]);
    expect(meets("500 g Kartoffeln (festkochend, grobe Angabe)", "Kartoffeln mehligkochend")).toBe(false);
  });
  it("keep a negated kind: it can change the product", () => {
    expect(kindsOf("Butter (nicht gesalzen)")).toBe("nicht gesalzen");
  });
});

describe("a product the source names", () => {
  it("is read from the clause and tried before the general name", () => {
    expect(sourceProduct("in der Quelle Weinessig")).toBe("Weinessig");
    expect(sourceProduct("laut Quelle besser")).toBeUndefined();
    expect(sourceProduct("frisch ist laut Quelle besser")).toBeUndefined();
    expect(name("100 ml Essig (in der Quelle Weinessig)")).toBe("Essig (laut Quelle Weinessig)");
    expect(buyNames(name("100 ml Essig (in der Quelle Weinessig)"))).toEqual(["Weinessig", "Essig"]);
    expect(buyNames("Joghurt (laut Quelle Naturjoghurt)")).toEqual(["Naturjoghurt", "Joghurt"]);
  });
  it("makes the line meet that product, and not another oil", () => {
    expect(meets("100 ml Essig (in der Quelle Weinessig)", "Weinessig")).toBe(true);
    expect(meets("100 ml Essig (in der Quelle Weinessig)", "Balsamicoessig")).toBe(false);
  });
  it("is no kind when the source says more than a word", () => {
    expect(buyNames(name("100 g Butter (laut Quelle besser frisch)"))).toEqual(["Butter"]);
  });
  it("keeps a lowercase word after the marker as the kind it says", () => {
    expect(buyNames(name("100 g Butter (laut Quelle ungesalzen)"))).toEqual(["Butter ungesalzen"]);
  });
  it("does not go before the written product when it replaces it", () => {
    expect(buyNames(name("300 g Dinkelmehl (in der Quelle Weizenmehl)"))).toEqual(["Dinkelmehl"]);
    expect(name("300 g Dinkelmehl (in der Quelle Weizenmehl)")).toBe("Dinkelmehl");
    expect(buyNames(name("100 g Butter (in der Quelle Margarine)"))).toEqual(["Butter"]);
    expect(buyNames(name("100 ml Essig (in der Quelle Balsamico)"))).toEqual(["Essig"]);
  });
  it("is no marker when it is only the name of a source", () => {
    expect(buyNames(name("100 g Butter (Quelle: Kochbuch)"))).toEqual(["Butter"]);
    expect(buyNames(name("100 g Butter (Quelle: Margarine)"))).toEqual(["Butter"]);
  });
});

describe("a kind that stands in a note clause", () => {
  it("stays when no other kind is left", () => {
    expect(buyNames(name("500 g Kartoffeln (festkochende sind besser)"))).toEqual(["Kartoffeln festkochende"]);
    expect(buyNames(name("500 g Kartoffeln (festkochend wird empfohlen)"))).toEqual(["Kartoffeln festkochend"]);
    expect(meets("500 g Kartoffeln (festkochend wird empfohlen)", "Kartoffeln mehligkochend")).toBe(false);
  });
  it("keeps a fat level or a type behind a filler word", () => {
    expect(kindsOf("Milch (ca. 3,5 %)")).toBe("3,5 %");
    expect(kindsOf("Sahne (etwa 30 % Fett)")).toContain("30 %");
    expect(kindsOf("Sahne (30 % oder mehr)")).toContain("30 %");
    expect(kindsOf("Schokolade (ca. 70 % Kakao)")).toContain("70 %");
  });
  it("does not make an equivalent type of a note a kind", () => {
    expect(buyNames(name("200 g Reis, rund (entspricht etwa Type 405)"))).toEqual(["Reis rund"]);
  });
  it("keeps 'original' without a colon as a kind", () => {
    expect(kindsOf("Mozzarella (original di Bufala)")).toContain("original");
  });
});

describe("a place note", () => {
  it("of the chilled shelf goes, also in the main name", () => {
    expect(withoutPlaceNote("500 g Tortellini aus dem Kühlregal")).not.toMatch(/Kühl/);
    expect(buyNames(name("500 g Tortellini aus dem Kühlregal"))).toEqual(["Tortellini"]);
    expect(buyNames(name("500 g Tortellini (aus der Kühltheke)"))).toEqual(["Tortellini"]);
  });
  it("of the frozen shelf stays as TK and does not meet fresh", () => {
    expect(buyNames(name("300 g Erbsen (aus dem Tiefkühlregal)"))).toEqual(["Erbsen TK"]);
    expect(buyNames(name("300 g Erbsen aus dem Tiefkühlfach"))).toEqual(["Erbsen TK"]);
    expect(meets("300 g Erbsen (aus dem Tiefkühlregal)", "Erbsen TK")).toBe(true);
    expect(meets("300 g Erbsen (aus dem Tiefkühlregal)", "Erbsen")).toBe(false);
  });
});

describe("water with a preparation", () => {
  it("is water, a sparkling or mineral one is a product", () => {
    for (const line of ["Wasser (abgekocht)", "Wasser, gefiltert", "Wasser (aus dem Wasserkocher)"]) {
      expect(onlyWater(name(line))).toBe(true);
    }
    expect(onlyWater(name("Wasser (sprudelnd)"))).toBe(false);
    expect(onlyWater(name("Wasser, still"))).toBe(false);
  });
});

describe("water with a note", () => {
  it("is water without the note, so it stays off the list", () => {
    const line = "250 ml Wasser, lauwarm (grobe Angabe, ggf. 10 bis 20 ml mehr)";
    expect(isWater(name(line))).toBe(true);
    expect(onlyWater(name(line))).toBe(true);
  });
});
