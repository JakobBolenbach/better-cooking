// Note clauses in a list name that are no part of what is bought (src/ingredientNotes.ts, docs/shopping-identity.md "What is no kind of the ingredient").
// The examples are written for this file: other foods, units and amounts, notes at the front, in brackets and after commas.
import { describe, expect, it } from "vitest";
import { buyNames, onlyWater } from "../src/buyName";
import { kindsOf, plainName, sameIngredient } from "../src/ingredientKey";
import { isNoteClause, isRejection, sourceProduct, withoutNotes, withoutPlaceNote } from "../src/ingredientNotes";
import { prepareItem, prepareProduct, scoreProduct } from "../src/productMatch";
import { itemFromLine, itemLine, merge, readItemLine } from "../src/shopping";
import { isWater } from "../src/water";

const name = (line: string) => itemFromLine(line, "r").name;
const meets = (line: string, title: string): boolean =>
  (scoreProduct(prepareItem(buyNames(name(line))[0]), prepareProduct({ title })) ?? 0) > 0;

describe("note clauses", () => {
  it("are told from kinds", () => {
    expect(isNoteClause("2 bis 3 Stück nach Gefühl")).toBe(true);
    expect(isNoteClause("grobe Angabe")).toBe(true);
    expect(isNoteClause("das Gewicht ist offen")).toBe(true);
    expect(isNoteClause("Zahl nur geschätzt, Gewicht ist unbekannt")).toBe(true);
    expect(isNoteClause("von einer Orange")).toBe(false);
    expect(isNoteClause("rotschalig")).toBe(false);
    expect(isNoteClause("ohne Haut")).toBe(false);
    expect(isNoteClause("1,5 %")).toBe(false);
  });
  it("drop as a clause, the rest of a bracket stays", () => {
    expect(withoutNotes("frisch; Zahl ist nur geschätzt, Gewicht ist offen")).toBe("frisch");
    expect(withoutNotes("geräuchert, grobe Angabe")).toBe("geräuchert");
    expect(withoutNotes("1,5 %")).toBe("1,5 %");
  });
  it("leave no word of an amount note in the buy name", () => {
    expect(buyNames(name("Kreuzkümmel, 1 bis 2 TL nach Gefühl (1 Prise)"))).toEqual(["Kreuzkümmel"]);
    expect(buyNames(name("2 Becher Dinkelmehl Type 630, ca. 8 bis 10 % Protein"))).toEqual(["Dinkelmehl Type 630"]);
    expect(kindsOf("Backkakao, ca. 2 EL mehr")).toBe("");
  });
  it("leave no word of a source note in the buy name", () => {
    expect(buyNames(name("3 Bund Lauch, Zubereitung siehe Schritt 4"))).toEqual(["Lauch"]);
    expect(kindsOf("Couscous (Original: Maftoul)")).toBe("");
    expect(buyNames(name("1 TL Kümmel (vom Autor genannt; Gewicht ist offen)"))).toEqual(["Kümmel"]);
  });
  it("keep a kind that sits next to a note", () => {
    expect(plainName("Möhren (bunt, grobe Angabe)")).toBe("Möhren, bunt");
    expect(plainName("Oregano, getrocknet, Menge hängt vom Topf ab, Zahl ist geschätzt")).toBe("Oregano, getrocknet");
    expect(buyNames(name("3 Bund Möhren, bunt, grobe Angabe"))).toEqual(["Möhren bunt"]);
    expect(meets("3 Bund Möhren, bunt, grobe Angabe", "Möhren orange")).toBe(false);
  });
  it("keep a negated kind that is no sentence: it can change the product", () => {
    expect(kindsOf("Margarine (nicht gesalzen)")).toBe("nicht gesalzen");
  });
});

describe("a clause that rejects a kind", () => {
  it("needs a kind and no source or amount word", () => {
    expect(isRejection("TK sind nicht geeignet")).toBe(true);
    expect(isRejection("getrocknete sind zu herb")).toBe(true);
    expect(isRejection("Menge nicht angegeben")).toBe(false);
    expect(isRejection("Zahl ist nicht genau")).toBe(false);
    expect(isRejection("laut Quelle zu süß")).toBe(false);
    expect(isRejection("in den Schritten zu salzig")).toBe(false);
    expect(isRejection("festkochende sind zu bevorzugen")).toBe(false);
  });
  it("keeps the exact name as written, so no product meets it", () => {
    const line = "3 Stück Kürbis, TK nicht verwenden";
    expect(name(line)).toBe("Kürbis, TK nicht verwenden");
    expect(meets(line, "Kürbis")).toBe(false);
    expect(meets(line, "Kürbis TK")).toBe(false);
  });
  it("keeps the whole text in its place beside kinds and other notes", () => {
    const line = "4 Pfirsiche, reif (Dosenobst ist zu süß; Gewicht ist offen)";
    expect(name(line)).toBe("Pfirsiche, reif, Dosenobst ist zu süß; Gewicht ist offen");
    expect(meets(line, "Pfirsiche reif Dosenobst")).toBe(false);
    expect(meets(line, "Pfirsiche reif")).toBe(false);
  });
  it("is never cut at 'oder': no search name is the rejected kind", () => {
    const meetsAny = (line: string, title: string): boolean =>
      buyNames(name(line)).some((n) => (scoreProduct(prepareItem(n), prepareProduct({ title })) ?? 0) > 0);
    const clause = "1 Glas Erbsen, TK oder Dosenware ist nicht geeignet";
    expect(name(clause)).toBe("Erbsen, TK oder Dosenware ist nicht geeignet");
    expect(buyNames(name(clause))).toEqual(["Erbsen TK oder Dosenware ist nicht geeignet"]);
    expect(meetsAny(clause, "Erbsen TK")).toBe(false);
    expect(meetsAny(clause, "Erbsen")).toBe(false);
    const main = "250 g Butter oder Margarine (gesalzene ist nicht geeignet)";
    expect(buyNames(name(main))).toHaveLength(1);
    expect(meetsAny(main, "Butter")).toBe(false);
    expect(meetsAny(main, "Margarine")).toBe(false);
    expect(meetsAny(main, "Butter gesalzen")).toBe(false);
  });
  it("rejects without a verb too", () => {
    expect(isRejection("keine TK")).toBe(false);
    expect(isRejection("nicht gesalzen")).toBe(false);
    expect(isRejection("ohne Haut")).toBe(false);
    expect(isRejection("TK nicht verwenden")).toBe(true);
    expect(isRejection("keine TK oder Dosenware")).toBe(true);
    expect(isRejection("TK oder Dose nicht verwenden")).toBe(true);
    expect(isRejection("Menge nicht angegeben")).toBe(false);
  });
  it("is never cut at 'oder' without a verb", () => {
    const meetsAny = (line: string, title: string): boolean =>
      buyNames(name(line)).some((n) => (scoreProduct(prepareItem(n), prepareProduct({ title })) ?? 0) > 0);
    const a = "500 g Brokkoli, keine TK oder Dosenware";
    expect(buyNames(name(a))).toEqual(["Brokkoli keine TK oder Dosenware"]);
    expect(meetsAny(a, "Brokkoli TK")).toBe(false);
    expect(meetsAny(a, "Brokkoli Dose")).toBe(false);
    const b = "300 g Pilze (TK oder Dose nicht verwenden)";
    expect(buyNames(name(b))).toEqual(["Pilze TK oder Dose nicht verwenden"]);
    expect(meetsAny(b, "Pilze TK")).toBe(false);
    expect(meetsAny(b, "Pilze Dose")).toBe(false);
    expect(meetsAny(b, "Pilze")).toBe(false);
  });
  it("is its own identity with and without 'oder', so no merge drops the rejection", () => {
    const plain = itemFromLine("500 g Brokkoli", "a");
    for (const text of [
      "Brokkoli, keine TK oder Dosenware",
      "Brokkoli (TK oder Dose nicht verwenden)",
      "Brokkoli, TK oder Dosenware ist nicht geeignet",
      "Brokkoli, keine TK",
      "Brokkoli, TK nicht verwenden",
    ]) {
      expect(sameIngredient("Brokkoli", text)).toBe(false);
      expect(merge(plain, itemFromLine(`1 kg ${text}`, "b"))).toBeUndefined();
    }
    const rejecting = itemFromLine("1 kg Brokkoli, keine TK oder Dosenware", "b");
    expect(merge(rejecting, itemFromLine("2 kg Brokkoli, keine TK oder Dosenware", "c"))?.name).toBe(
      "Brokkoli, keine TK oder Dosenware",
    );
  });
  it("keeps 'nicht gesalzen' and 'ohne Haut' as kinds of the name", () => {
    expect(buyNames(name("250 g Butter, nicht gesalzen"))).toEqual(["Butter nicht gesalzen"]);
    expect(buyNames(name("2 Hähnchenbrust, ohne Haut"))).toEqual(["Hähnchenbrust ohne Haut"]);
  });
  it("reads again as the same name from the list line", () => {
    const item = itemFromLine("1 Glas Spargel, weißer nicht nötig", "r");
    expect(item.name).toBe("Spargel, weißer nicht nötig");
    expect(readItemLine(itemLine(item, "de"))?.name).toBe(item.name);
  });
  it("is no rejection when it is a note on the amount or the source", () => {
    expect(buyNames(name("1 Bund Dill (Menge nicht angegeben)"))).toEqual(["Dill"]);
    expect(buyNames(name("2 Dosen Mozzarella (laut Quelle zu salzig)"))).toEqual(["Mozzarella"]);
    expect(buyNames(name("Pfeffer, Gewicht ist nicht bekannt"))).toEqual(["Pfeffer"]);
    expect(buyNames(name("3 Becher Nudeln, Menge zu hoch geschätzt"))).toEqual(["Nudeln"]);
  });
  it("lets a recommendation with 'zu' keep its kind and not match the other one", () => {
    const line = "2 kg Zwiebeln (rote sind zu bevorzugen)";
    expect(buyNames(name(line))).toEqual(["Zwiebeln rote"]);
    expect(meets(line, "Zwiebeln gelb")).toBe(false);
  });
  it("keeps a recommended number like a recommended word", () => {
    expect(kindsOf("Joghurt (10 % ist ideal)")).toContain("10 %");
    expect(kindsOf("Frischkäse (0,2 % ist besser)")).toContain("0,2 %");
    expect(kindsOf("Nudeln (Vollkorn ist ideal)")).toContain("Vollkorn");
  });
});

describe("a product the source names", () => {
  it("is read from the clause and tried before the general name", () => {
    expect(sourceProduct("in der Quelle Himbeeressig")).toBe("Himbeeressig");
    expect(sourceProduct("laut Quelle besser")).toBeUndefined();
    expect(sourceProduct("Zahl ist laut Autor geschätzt")).toBeUndefined();
    expect(name("Essig, in der Quelle Himbeeressig")).toBe("Essig (laut Quelle Himbeeressig)");
    expect(buyNames(name("Essig, in der Quelle Himbeeressig"))).toEqual(["Himbeeressig", "Essig"]);
    expect(buyNames("Sahne (laut Quelle Schlagsahne)")).toEqual(["Schlagsahne", "Sahne"]);
  });
  it("makes the line meet that product, and not another vinegar", () => {
    expect(meets("Essig, in der Quelle Himbeeressig", "Himbeeressig")).toBe(true);
    expect(meets("Essig, in der Quelle Himbeeressig", "Reisessig")).toBe(false);
  });
  it("is no kind when the source says more than a word", () => {
    expect(buyNames(name("2 EL Honig (laut Quelle besser flüssig)"))).toEqual(["Honig"]);
  });
  it("keeps a lowercase word after the marker as the kind it says", () => {
    expect(buyNames(name("2 EL Mandelmus (laut Quelle ungesalzen)"))).toEqual(["Mandelmus ungesalzen"]);
  });
  it("does not go before the written product when it replaces it", () => {
    expect(buyNames(name("Hafermilch, in der Quelle Sojamilch"))).toEqual(["Hafermilch"]);
    expect(name("Hafermilch, in der Quelle Sojamilch")).toBe("Hafermilch");
    expect(buyNames(name("Quark, in der Quelle Skyr, 1 Tasse"))).toEqual(["Quark"]);
  });
  it("is no marker when it is only the name of a source", () => {
    expect(buyNames(name("2 EL Honig (Quelle: Imkerbuch)"))).toEqual(["Honig"]);
    expect(buyNames(name("2 EL Honig (Quelle: Ahornsirup)"))).toEqual(["Honig"]);
  });
});

describe("a kind that stands in a note clause", () => {
  it("stays when no other kind is left", () => {
    expect(buyNames(name("3 Tassen Linsen (rote sind besser)"))).toEqual(["Linsen rote"]);
    expect(buyNames(name("Linsen, rot wird empfohlen"))).toEqual(["Linsen rot"]);
    expect(meets("Linsen, rot wird empfohlen", "Linsen grün")).toBe(false);
  });
  it("keeps a fat level or a type behind a filler word", () => {
    expect(kindsOf("Joghurt, ca. 1,5 %")).toBe("1,5 %");
    expect(kindsOf("Schmand (etwa 24 % Fett)")).toContain("24 %");
    expect(kindsOf("Kuvertüre, 50 % oder mehr")).toContain("50 %");
  });
  it("does not make an equivalent type of a note a kind", () => {
    expect(buyNames(name("2 Tassen Mehl, Type 405 entspricht hier dem Typ 550"))).toEqual(["Mehl"]);
  });
  it("keeps 'original' without a colon as a kind", () => {
    expect(kindsOf("Ricotta (original aus Schaf)")).toContain("original");
  });
});

describe("a place note", () => {
  it("of the chilled shelf goes, also in the main name", () => {
    expect(withoutPlaceNote("Gnocchi (2 Tassen) aus dem Kühlregal")).not.toMatch(/Kühl/);
    expect(buyNames(name("Gnocchi (2 Tassen) aus dem Kühlregal"))).toEqual(["Gnocchi"]);
    expect(buyNames(name("2 Tassen Gnocchi, von der Kühltheke"))).toEqual(["Gnocchi"]);
  });
  it("of the chilled shelf goes with a hyphen and with other letters", () => {
    expect(buyNames(name("2 Dosen Teig (im Kühlschrank-Fach)"))).toEqual(["Teig"]);
    expect(buyNames(name("2 Dosen Teig aus dem Kühlschrank-Regal"))).toEqual(["Teig"]);
  });
  it("of a chest is no shelf of chilled goods: its word stays, so nothing is matched wider", () => {
    expect(meets("Brokkoli (1 kg) aus der Kühltruhe", "Brokkoli")).toBe(false);
  });
  it("of the frozen shelf stays as TK and does not meet fresh", () => {
    expect(buyNames(name("1 kg Brokkoli (aus dem Tiefkühlregal)"))).toEqual(["Brokkoli TK"]);
    expect(buyNames(name("Brokkoli (1 kg) aus dem Gefrierfach"))).toEqual(["Brokkoli TK"]);
    expect(meets("1 kg Brokkoli (aus dem Tiefkühlregal)", "Brokkoli TK")).toBe(true);
    expect(meets("1 kg Brokkoli (aus dem Tiefkühlregal)", "Brokkoli")).toBe(false);
  });
});

describe("water with a preparation or a note", () => {
  it("is water, a sparkling or mineral one is a product", () => {
    for (const line of ["Wasser (gekocht)", "Wasser, abgestanden", "Wasser (aus dem Hahn)"]) {
      expect(onlyWater(name(line))).toBe(true);
    }
    expect(onlyWater(name("Wasser (mit Kohlensäure)"))).toBe(false);
    expect(onlyWater(name("Wasser, Mineral"))).toBe(false);
  });
  it("is water without the note, so it stays off the list", () => {
    const line = "1 Liter Wasser, warm; grobe Angabe, evtl. 100 ml mehr";
    expect(isWater(name(line))).toBe(true);
    expect(onlyWater(name(line))).toBe(true);
  });
});

describe("a kind word in a note that is no kind", () => {
  it("is not kept when the recommendation is weakened or turned round", () => {
    expect(kindsOf("Linsen (rote sind weniger zu empfehlen)")).toBe("");
    expect(kindsOf("Linsen (rote sind nur bedingt zu empfehlen)")).toBe("");
    expect(kindsOf("Reismehl (Vollkorn ist kaum besser)")).toBe("");
    expect(kindsOf("Linsen (red is less recommended)")).toBe("");
    expect(kindsOf("Nudeln (Vollkorn sind am besten)")).toContain("Vollkorn");
  });
  it("is not kept as an adverb or an option", () => {
    expect(kindsOf("Reismilch (Menge ist leicht änderbar)")).toBe("");
    expect(kindsOf("Chili (Menge ist grob geschätzt)")).toBe("");
    expect(kindsOf("Quinoa (Gewicht ist roh angegeben)")).toBe("");
    expect(kindsOf("Hirse (evtl. Vollkorn)")).toBe("");
    expect(kindsOf("Kefir (optional laktosefrei)")).toBe("");
    expect(kindsOf("Linsen (alternativ sind rote Linsen möglich)")).toBe("");
    expect(kindsOf("Linsen (rot oder grün ist egal)")).toBe("");
    expect(kindsOf("Linsen (rote ist auch ok)")).toBe("");
  });
  it("is judged together with the other brackets and comma parts", () => {
    expect(kindsOf("Linsen, braun, rote ist auch ok")).toBe("braun");
    expect(kindsOf("Linsen, braun (rote ist auch ok)")).toBe("braun");
    expect(kindsOf("Linsen (braun, rote ist auch ok)")).toBe("braun");
  });
});

describe("a source product that is no closer form", () => {
  it("is dropped when the matcher takes it for another thing", () => {
    expect(buyNames(name("Senf, in der Quelle Senfsaat"))).toEqual(["Senf"]);
    expect(buyNames(name("Reis, in der Quelle Reismilch"))).toEqual(["Reis"]);
    expect(buyNames(name("3 Tomaten (in der Quelle Tomatenmark)"))).toEqual(["Tomaten"]);
    expect(buyNames(name("Mandeln, laut Quelle Mandelmus"))).toEqual(["Mandeln"]);
  });
  it("does not travel into a merged line that never named it, in either order", () => {
    const a = itemFromLine("Essig (laut Quelle Himbeeressig), 2 EL", "a");
    const b = itemFromLine("Essig, 1 EL", "b");
    expect(merge(b, a)?.name).not.toMatch(/Himbeeressig/);
    expect(merge(a, b)?.name).not.toMatch(/Himbeeressig/);
    expect(merge(a, a)?.name).toMatch(/Himbeeressig/);
  });
});

describe("a word after the source marker", () => {
  it("is a kind only when it is one", () => {
    expect(buyNames(name("2 EL Honig (laut Quelle weniger)"))).toEqual(["Honig"]);
    expect(buyNames(name("2 EL Honig (laut Quelle doppelt)"))).toEqual(["Honig"]);
    expect(buyNames(name("1 Prise Pfeffer (laut Quelle reichlich)"))).toEqual(["Pfeffer"]);
  });
});

describe("a source product with a short head", () => {
  it("is kept when the matcher takes it for the head of the written name", () => {
    expect(buyNames(name("2 Becher Sahne (laut Quelle Kochsahne)"))).toEqual(["Kochsahne", "Sahne"]);
  });
});
