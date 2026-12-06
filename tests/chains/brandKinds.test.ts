import { describe, expect, it } from "vitest";
import { buildTable, kindOf, TABLE_BRANDS } from "../../src/chains/brandKinds";

describe("the brand table of Fristo drinks", () => {
  it("gives the kind of a known brand, whatever its spelling", () => {
    expect(kindOf("fristo", "SilberQuelle", "Naturell")).toBe("Mineralwasser");
    expect(kindOf("fristo", "SILBERQUELLE", "Medium")).toBe("Mineralwasser");
    expect(kindOf("fristo", "Krombacher", "Pils")).toBe("Bier");
    expect(kindOf("fristo", "Beck's", "Pils")).toBe("Bier");
    expect(kindOf("fristo", "becks", "Pils")).toBe("Bier");
    expect(kindOf("fristo", "Coca-Cola", "Zero")).toBe("Cola");
    expect(kindOf("fristo", "Fanta", "Orange")).toBe("Limonade");
    expect(kindOf("fristo", "Staatl. Fachingen", "Medium")).toBe("Mineralwasser");
  });
  it("gives nothing for a brand that is not in the table or for no brand", () => {
    expect(kindOf("fristo", "Musterquelle", "Naturell")).toBeUndefined();
    expect(kindOf("fristo", undefined, "Naturell")).toBeUndefined();
    expect(kindOf("fristo", "", "Naturell")).toBeUndefined();
  });
  it("gives nothing for another chain: the table is Fristo's alone", () => {
    expect(kindOf("penny", "Krombacher", "Pils")).toBeUndefined();
    expect(kindOf(undefined, "Krombacher", "Pils")).toBeUndefined();
  });
  it("gives nothing when the variety makes another drink (a mixed beer, a flavoured water)", () => {
    expect(kindOf("fristo", "Krombacher", "Radler")).toBeUndefined();
    expect(kindOf("fristo", "Paulaner", "Spezi")).toBeUndefined();
    expect(kindOf("fristo", "Gerolsteiner", "Orange")).toBeUndefined();
    expect(kindOf("fristo", "Gerolsteiner", "Medium")).toBe("Mineralwasser");
    expect(kindOf("fristo", "Granini", "Apfel Schorle")).toBeUndefined();
  });
  it("sees a variety written as a compound, as Fristo writes it", () => {
    expect(kindOf("fristo", "Vilsa", "Apfelschorle")).toBeUndefined();
    expect(kindOf("fristo", "Rhönsprudel", "Zitronenlimonade")).toBeUndefined();
    expect(kindOf("fristo", "Gerolsteiner", "Orangenlimonade")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Apfelschorle")).toBeUndefined();
    expect(kindOf("fristo", "Krombacher", "Radlerhelles Pils")).toBeUndefined();
    expect(kindOf("fristo", "Rauch", "Eistee Pfirsich")).toBeUndefined();
    expect(kindOf("fristo", "Lipton", "Eistee")).toBeUndefined();
  });
  it("sees the common mixes and flavours of beer, water and juice", () => {
    expect(kindOf("fristo", "Beck's", "Green Lemon")).toBeUndefined();
    expect(kindOf("fristo", "Veltins", "V+ Lemon")).toBeUndefined();
    expect(kindOf("fristo", "Erdinger", "Grapefruit")).toBeUndefined();
    expect(kindOf("fristo", "Krombacher", "Fassbrause")).toBeUndefined();
    expect(kindOf("fristo", "Bitburger", "Alster")).toBeUndefined();
    expect(kindOf("fristo", "Hohes C", "Water")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Die Limo")).toBeUndefined();
    expect(kindOf("fristo", "Vilsa", "Mix")).toBeUndefined();
    expect(kindOf("fristo", "Hohes C", "Orange")).toBe("Saft");
  });
  it("keeps plain varieties", () => {
    expect(kindOf("fristo", "Krombacher", "Pils")).toBe("Bier");
    expect(kindOf("fristo", "Vilsa", "Naturell")).toBe("Mineralwasser");
    expect(kindOf("fristo", "Erdinger", "Weißbier")).toBe("Bier");
  });
  it("gives Rauch no kind: Ice Tea and juice share one brand, so the brand is out of the table", () => {
    expect(kindOf("fristo", "Rauch", "Ice Tea Pfirsich")).toBeUndefined();
    expect(kindOf("fristo", "Rauch", "Ice Tea Zitrone")).toBeUndefined();
    expect(kindOf("fristo", "Rauch", "Orange")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Ice Tea Pfirsich")).toBeUndefined();
  });
  it("gives a known variety that is not plain no kind (the safe default)", () => {
    expect(kindOf("fristo", "Apollinaris", "Big Apple")).toBeUndefined();
    expect(kindOf("fristo", "Veltins", "V+ Curuba")).toBeUndefined();
    expect(kindOf("fristo", "Veltins", "V+ Energy")).toBeUndefined();
    expect(kindOf("fristo", "Volvic", "Erdbeere")).toBeUndefined();
    expect(kindOf("fristo", "Gerolsteiner", "Holunder")).toBeUndefined();
    expect(kindOf("fristo", "Vilsa", "Ingwer Minze")).toBeUndefined();
    expect(kindOf("fristo", "Monster", "Rehab Tea")).toBeUndefined();
    expect(kindOf("fristo", "Gerolsteiner", "Neue Sorte")).toBeUndefined();
  });
  it("gives Cola no kind to a mixed drink of a cola brand", () => {
    expect(kindOf("fristo", "Coca-Cola", "Mezzo Mix")).toBeUndefined();
    expect(kindOf("fristo", "Coca-Cola", "Orange")).toBeUndefined();
    expect(kindOf("fristo", "Coca-Cola", "Cola Mix")).toBeUndefined();
    expect(kindOf("fristo", "Pepsi", "Max")).toBe("Cola");
    expect(kindOf("fristo", "Coca-Cola", "Classic")).toBe("Cola");
  });
  it("folds the words of the lists, so an umlaut or a sharp s works", () => {
    const t = buildTable([{ kind: "Bier", only: ["Weißbier"], except: ["Früchte"], brands: ["X"] }]);
    expect(t.get("x")).toEqual({ kind: "Bier", only: ["weissbier"], except: ["fruchte"] });
  });
  it("refuses a row without a variety list (no open block list)", () => {
    expect(() => buildTable([{ kind: "A", only: [], brands: ["X"] }])).toThrow(/variety list/);
  });
  it("does not equate non-alcoholic beer with beer or nectar with juice", () => {
    expect(kindOf("fristo", "Krombacher", "Alkoholfrei")).toBeUndefined();
    expect(kindOf("fristo", "Krombacher", "Pils Alkoholfrei")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Orange Nektar")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Trinkgenuss Nektar")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Orange")).toBe("Saft");
  });
  it("catches non-alcoholic beer written as 0,0 %", () => {
    expect(kindOf("fristo", "Paulaner", "Weißbier 0,0%")).toBeUndefined();
    expect(kindOf("fristo", "Krombacher", "Pils 0,0 %")).toBeUndefined();
    expect(kindOf("fristo", "Warsteiner", "Pils 0.0")).toBeUndefined();
    expect(kindOf("fristo", "Bitburger", "Drive Pils free")).toBeUndefined();
    expect(kindOf("fristo", "Krombacher", "Pils 0,33 l")).toBe("Bier");
    expect(kindOf("fristo", "Krombacher", "Pils 0,5 l")).toBe("Bier");
  });
  it("gives a juice brand no kind for fruits that are sold as nectar", () => {
    for (const v of [
      "Banane",
      "Pfirsich",
      "Johannisbeere",
      "Kirsch",
      "Mango",
      "Maracuja",
      "Multivitamin",
      "Mehrfrucht",
    ]) {
      expect(kindOf("fristo", "Granini", v)).toBeUndefined();
      expect(kindOf("fristo", "Hohes C", v)).toBeUndefined();
    }
    expect(kindOf("fristo", "Hohes C", "Apfel")).toBe("Saft");
  });
  it("gives no juice kind to a mixed variety that holds a nectar fruit", () => {
    expect(kindOf("fristo", "Granini", "Orange Mango")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Orange Pfirsich")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Apfel Kirsch")).toBeUndefined();
    expect(kindOf("fristo", "Hohes C", "Orange Maracuja")).toBeUndefined();
    expect(kindOf("fristo", "Hohes C", "Apfel Mehrfrucht")).toBeUndefined();
    expect(kindOf("fristo", "Hohes C", "Orange Banane")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Orange Johannisbeere")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Orange Multivitamin")).toBeUndefined();
    expect(kindOf("fristo", "Granini", "Orange Apfel")).toBe("Saft");
  });
  it("gives a lemonade brand its kind only for a listed variety", () => {
    expect(kindOf("fristo", "Fanta", "Orange")).toBe("Limonade");
    expect(kindOf("fristo", "Mezzo Mix", "Mix")).toBeUndefined();
    expect(kindOf("fristo", "Sinalco", "Cola Zero")).toBeUndefined();
    expect(kindOf("fristo", "Sinalco", "Cola Mix")).toBeUndefined();
    expect(kindOf("fristo", "Libella", "Spezi")).toBeUndefined();
    expect(kindOf("fristo", "Sinalco", "Zero")).toBe("Limonade");
    expect(kindOf("fristo", "Fanta", "Neue Sorte")).toBeUndefined();
  });
  it("rejects a brand in two rows", () => {
    expect(() =>
      buildTable([
        { kind: "A", only: ["x"], brands: ["Beck's"] },
        { kind: "B", only: ["x"], brands: ["becks"] },
      ]),
    ).toThrow(/duplicate/);
  });
  it("gives every brand of the table its kind for a plain variety", () => {
    expect(TABLE_BRANDS.length).toBeGreaterThan(30);
    for (const { brand, kind, plain } of TABLE_BRANDS) expect(kindOf("fristo", brand, plain)).toBe(kind);
  });
});
