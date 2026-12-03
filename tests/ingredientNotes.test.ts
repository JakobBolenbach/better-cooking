// Note clauses in a list name that are no part of what is bought (src/ingredientNotes.ts, docs/shopping-identity.md "What is no kind of the ingredient").
import { describe, expect, it } from "vitest";
import { buyNames, onlyWater } from "../src/buyName";
import { kindsOf, plainName } from "../src/ingredientKey";
import { isNoteClause, sourceProduct, withoutNotes, withoutPlaceNote } from "../src/ingredientNotes";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { itemFromLine, itemLine, merge, readItemLine } from "../src/shopping";
import { isWater } from "../src/water";

const name = (line: string) => itemFromLine(line, "r").name;
const meets = (line: string, title: string): boolean =>
  (scoreProduct(prepareItem(buyNames(name(line))[0]), prepareProduct({ title })) ?? 0) > 0;

describe("note clauses", () => {
  it("are told from kinds", () => {
    expect(isNoteClause("3 bis 5 g nach Gefühl")).toBe(true);
    expect(isNoteClause("ungefähre Angabe")).toBe(true);
    expect(isNoteClause("Gewicht ist unbekannt")).toBe(true);
    expect(isNoteClause("die Zahl ist nur geschätzt")).toBe(true);
    expect(isNoteClause("von einer Limette")).toBe(false);
    expect(isNoteClause("festkochend")).toBe(false);
    expect(isNoteClause("nicht gesalzen")).toBe(false);
    expect(isNoteClause("3,5 %")).toBe(false);
  });
  it("drop as a clause, the rest of a bracket stays", () => {
    expect(withoutNotes("getrocknet, die Zahl ist nur geschätzt; Gewicht ist offen")).toBe("getrocknet");
    expect(withoutNotes("festkochend, ungefähre Angabe")).toBe("festkochend");
    expect(withoutNotes("3,5 %")).toBe("3,5 %");
  });
  it("leave no word of an amount note in the buy name", () => {
    expect(buyNames(name("8 g Paprikapulver (2 bis 4 EL nach Gefühl)"))).toEqual(["Paprikapulver"]);
    expect(buyNames(name("350 g Roggenmehl Type 997 (ca. 7 bis 9 % Protein)"))).toEqual(["Roggenmehl Type 997"]);
    expect(kindsOf("Kakao (ca. 1 EL weniger)")).toBe("");
  });
  it("leave no word of a source note in the buy name", () => {
    expect(buyNames(name("150 g Bulgur, grob (Zubereitung siehe Schritt 2)"))).toEqual(["Bulgur grob"]);
    expect(kindsOf("Reis (Original: Pilav)")).toBe("");
    expect(buyNames(name("Zimt (vom Autor genannt, Gewicht ist unbekannt)"))).toEqual(["Zimt"]);
  });
  it("keep a kind that sits next to a note", () => {
    expect(plainName("Kartoffeln (festkochend, ungefähre Angabe)")).toBe("Kartoffeln, festkochend");
    expect(plainName("Thymian (getrocknet, Menge hängt vom Topf ab, Zahl ist geschätzt)")).toBe("Thymian, getrocknet");
    expect(buyNames(name("500 g Kartoffeln (festkochend, ungefähre Angabe)"))).toEqual(["Kartoffeln festkochend"]);
    expect(meets("500 g Kartoffeln (festkochend, ungefähre Angabe)", "Kartoffeln mehligkochend")).toBe(false);
  });
  it("keep a negated kind: it can change the product", () => {
    expect(kindsOf("Butter (nicht gesalzen)")).toBe("nicht gesalzen");
  });
});

describe("a product the source names", () => {
  it("is read from the clause and tried before the general name", () => {
    expect(sourceProduct("in der Quelle Weinessig")).toBe("Weinessig");
    expect(sourceProduct("laut Quelle besser")).toBeUndefined();
    expect(sourceProduct("Zahl ist laut Autor geschätzt")).toBeUndefined();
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
    expect(buyNames(name("90 g Mehl (Type 550 entspricht hier dem Typ 405)"))).toEqual(["Mehl"]);
  });
  it("keeps 'original' without a colon as a kind", () => {
    expect(kindsOf("Mozzarella (original di Bufala)")).toContain("original");
  });
});

describe("a place note", () => {
  it("of the chilled shelf goes, also in the main name", () => {
    expect(withoutPlaceNote("400 g Penne von der Kühltheke")).not.toMatch(/Kühl/);
    expect(buyNames(name("400 g Penne von der Kühltheke"))).toEqual(["Penne"]);
    expect(buyNames(name("400 g Penne (aus dem Kühlfach)"))).toEqual(["Penne"]);
  });
  it("of the chilled shelf goes with a hyphen and with other letters", () => {
    expect(buyNames(name("400 g Penne (im Kühlschrank-Regal)"))).toEqual(["Penne"]);
    expect(buyNames(name("400 g Penne aus dem Kühlschrank-Regal"))).toEqual(["Penne"]);
    expect(buyNames(name("400 g Penne aus der Kühlschrankabteilung"))).toEqual(["Penne"]);
  });
  it("of a chest is no shelf of chilled goods: its word stays, so nothing is matched wider", () => {
    expect(meets("450 g Spinat aus der Kühltruhe", "Spinat")).toBe(false);
  });
  it("of the frozen shelf stays as TK and does not meet fresh", () => {
    expect(buyNames(name("450 g Spinat (aus dem Tiefkühlregal)"))).toEqual(["Spinat TK"]);
    expect(buyNames(name("450 g Spinat aus dem Tiefkühlfach"))).toEqual(["Spinat TK"]);
    expect(meets("450 g Spinat (aus dem Tiefkühlregal)", "Spinat TK")).toBe(true);
    expect(meets("450 g Spinat (aus dem Tiefkühlregal)", "Spinat")).toBe(false);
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
    const line = "250 ml Wasser, lauwarm (ungefähre Angabe, evtl. 20 ml weniger)";
    expect(isWater(name(line))).toBe(true);
    expect(onlyWater(name(line))).toBe(true);
  });
});

describe("a rejecting note clause", () => {
  it("keeps the original name: its words stay required, nothing is matched wider", () => {
    for (const line of [
      "300 g Erbsen (TK sind nicht geeignet)",
      "300 g Erbsen (frische sind nicht nötig)",
      "500 g Mehl (Vollkorn wird nicht empfohlen)",
    ]) {
      expect(meets(line, "Erbsen TK")).toBe(false);
      expect(meets(line, "Erbsen")).toBe(false);
      expect(buyNames(name(line))[0]).toMatch(/nicht|zu/);
    }
  });
  it("does not let a rejected kind match", () => {
    expect(meets("200 g Tomaten (getrocknete sind zu salzig)", "Tomaten getrocknet")).toBe(false);
  });
  it("lets a recommendation with 'zu' keep its kind and not match the other one", () => {
    const line = "500 g Kartoffeln (festkochende sind zu bevorzugen)";
    expect(buyNames(name(line))).toEqual(["Kartoffeln festkochende"]);
    expect(meets(line, "Kartoffeln mehligkochend")).toBe(false);
  });
  it("with 'zu' keeps the wanted kind in the name as written and in the list line", () => {
    const line = "500 g Kartoffeln, festkochend (mehligkochende sind zu weich)";
    expect(name(line)).toContain("festkochend");
    expect(buyNames(name(line))[0]).toMatch(/festkochend/);
    expect(meets(line, "Kartoffeln mehligkochend")).toBe(false);
    const again = readItemLine(itemLine(itemFromLine(line, "r"), "de"));
    expect(again && buyNames(again.name)[0]).toBe(buyNames(name(line))[0]);
    expect(kindsOf("Erbsen, frisch (TK sind zu hart)")).toContain("frisch");
  });
  it("keeps a recommended number like a recommended word", () => {
    expect(kindsOf("Schokolade (70 % ist ideal)")).toContain("70 %");
    expect(kindsOf("Milch (3,5 % ist besser)")).toContain("3,5 %");
    expect(kindsOf("Kartoffeln (festkochende sind besser)")).toContain("festkochende");
  });
});

describe("a kind word in a note that is no kind", () => {
  it("is not kept when the recommendation is weakened or turned round", () => {
    expect(kindsOf("Erbsen (TK sind weniger zu empfehlen)")).toBe("");
    expect(kindsOf("Erbsen (TK sind nur bedingt zu empfehlen)")).toBe("");
    expect(kindsOf("Mehl (Vollkorn ist kaum besser)")).toBe("");
    expect(kindsOf("Erbsen (frozen is less recommended)")).toBe("");
    expect(kindsOf("Kartoffeln (festkochende sind am besten)")).toContain("festkochende");
  });
  it("is not kept as an adverb or an option", () => {
    expect(kindsOf("Hafermilch (Menge ist leicht anpassbar)")).toBe("");
    expect(kindsOf("Salz (Menge ist grob geschätzt)")).toBe("");
    expect(kindsOf("Reis (Gewicht ist gekocht angegeben)")).toBe("");
    expect(kindsOf("Mehl (evtl. Vollkorn)")).toBe("");
    expect(kindsOf("Milch (optional laktosefrei)")).toBe("");
    expect(kindsOf("Erbsen (alternativ sind TK-Erbsen möglich)")).toBe("");
    expect(kindsOf("Erbsen (TK oder frisch ist egal)")).toBe("");
    expect(kindsOf("Erbsen (TK ist auch ok)")).toBe("");
  });
  it("is judged together with the other brackets and comma parts", () => {
    expect(kindsOf("Erbsen, frisch, TK ist auch ok")).toBe("frisch");
    expect(kindsOf("Erbsen, frisch (TK ist auch ok)")).toBe("frisch");
    expect(kindsOf("Erbsen (frisch, TK ist auch ok)")).toBe("frisch");
    expect(kindsOf("Kartoffeln, festkochende sind besser (ungefähre Angabe)")).toContain("festkochende");
  });
});

describe("a source product that is no closer form", () => {
  it("is dropped when the matcher takes it for another thing", () => {
    expect(buyNames(name("100 g Zucker (in der Quelle Puderzucker)"))).toEqual(["Zucker"]);
    expect(buyNames(name("200 ml Milch (in der Quelle Kokosmilch)"))).toEqual(["Milch"]);
    expect(buyNames(name("500 g Kartoffeln (in der Quelle Süßkartoffeln)"))).toEqual(["Kartoffeln"]);
    expect(buyNames(name("2 Zwiebeln (in der Quelle Lauchzwiebeln)"))).toEqual(["Zwiebeln"]);
    expect(buyNames(name("50 g Butter (in der Quelle Erdnussbutter)"))).toEqual(["Butter"]);
  });
  it("does not travel into a merged line that never named it, in either order", () => {
    const a = itemFromLine("200 ml Essig (in der Quelle Weinessig)", "a");
    const b = itemFromLine("100 ml Essig", "b");
    expect(merge(b, a)?.name).not.toMatch(/Weinessig/);
    expect(merge(a, b)?.name).not.toMatch(/Weinessig/);
    expect(merge(a, a)?.name).toMatch(/Weinessig/);
  });
});

describe("a word after the source marker", () => {
  it("is a kind only when it is one", () => {
    expect(buyNames(name("100 g Zucker (laut Quelle weniger)"))).toEqual(["Zucker"]);
    expect(buyNames(name("100 g Butter (laut Quelle doppelt)"))).toEqual(["Butter"]);
    expect(buyNames(name("1 TL Salz (laut Quelle reichlich)"))).toEqual(["Salz"]);
  });
});

describe("a source product with a short head", () => {
  it("is kept when the matcher takes it for the head of the written name", () => {
    expect(buyNames(name("250 g Quark (laut Quelle Magerquark)"))).toEqual(["Magerquark", "Quark"]);
  });
});
