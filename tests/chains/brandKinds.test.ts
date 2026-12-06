import { describe, expect, it } from "vitest";
import { kindOf } from "../../src/chains/brandKinds";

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
});
