// Self-written words. The completion of an elided stem (src/stemHeads.ts).
import { describe, expect, it } from "vitest";
import { completeStem } from "../src/stemHeads";

describe("completeStem", () => {
  it("a bound nut or kernel stem invents no word beside a head that needs its middle", () => {
    for (const [stem, word] of [
      ["Hasel", "Mandelmehl"],
      ["Hasel", "Mandelmilch"],
      ["Erd", "Mandelbutter"],
      ["Wal", "Pinienkerne"],
      ["Trauben", "Weizenmehl"],
    ]) {
      expect(completeStem(stem, word)).toBeUndefined();
      expect(completeStem(stem, word, true)).toBeUndefined();
    }
    expect(completeStem("Hasel", "Walnüsse")).toBe("Haselnüsse");
    expect(completeStem("Erd", "Walnussbutter")).toBe("Erdnussbutter");
    expect(completeStem("Rot", "Weißkohl")).toBe("Rotkohl");
  });
  it("completes at a certain cut", () => {
    expect(completeStem("Schweine", "Rinderhackfleisch")).toBe("Schweinehackfleisch");
    expect(completeStem("Zimt", "Rumstollen")).toBe("Zimtstollen");
  });
  it("strict: a front part much longer than the stem gives nothing, loose keeps it", () => {
    expect(completeStem("Oliven", "Sonnenblumenöl")).toBeUndefined();
    expect(completeStem("Oliven", "Sonnenblumenöl", true)).toBe("Olivenöl");
  });
  it("a front part ending in a head is no cut, also loose", () => {
    expect(completeStem("Hähnchen", "Putenbrustfilet", true)).toBeUndefined();
    expect(completeStem("Schweine", "Rinderhackfleisch", true)).toBe("Schweinehackfleisch");
  });
  it("Rotweinessig is a cut only loose", () => {
    expect(completeStem("Balsamico", "Rotweinessig")).toBeUndefined();
    expect(completeStem("Balsamico", "Rotweinessig", true)).toBe("Balsamicoessig");
  });
  it("a stem of a middle group shares the middle, never invents a compound", () => {
    expect(completeStem("Rot", "Weißweinessig", true)).toBe("Rotweinessig");
    expect(completeStem("Weiß", "Rotweinessig", true)).toBe("Weißweinessig");
    expect(completeStem("Wal", "Haselnussöl", true)).toBe("Walnussöl");
    expect(completeStem("Erd", "Walnussöl", true)).toBe("Erdnussöl");
    expect(completeStem("Hasel", "Walnussöl", true)).toBe("Haselnussöl");
    expect(completeStem("Hasel", "Walnussöl")).toBe("Haselnussöl");
    expect(completeStem("Trauben", "Kürbiskernöl", true)).toBe("Traubenkernöl");
    expect(completeStem("Kürbis", "Traubenkernöl", true)).toBe("Kürbiskernöl");
  });
  it("a stem of a group beside a front of another group gives nothing (no Rotessig, Walöl, Erdöl, Haselöl, Traubenöl)", () => {
    expect(completeStem("Rot", "Walnussöl", true)).toBeUndefined();
    expect(completeStem("Wal", "Kürbiskernöl", true)).toBeUndefined();
    expect(completeStem("Erd", "Kürbiskernöl", true)).toBeUndefined();
    expect(completeStem("Hasel", "Traubenkernöl", true)).toBeUndefined();
    expect(completeStem("Trauben", "Haselnussöl", true)).toBeUndefined();
    expect(completeStem("Kürbis", "Walnussöl", true)).toBeUndefined();
  });
  it("a stem of no group keeps the plain cut", () => {
    expect(completeStem("Sesam", "Walnussöl", true)).toBe("Sesamöl");
  });
  it("a free stem keeps the plain cut: sunflower, macadamia, cashew are products of their own", () => {
    expect(completeStem("Sonnenblumen", "Traubenkernöl", true)).toBe("Sonnenblumenöl");
    expect(completeStem("Sonnenblumen", "Kürbiskernöl", true)).toBe("Sonnenblumenöl");
    expect(completeStem("Macadamia", "Walnussöl", true)).toBe("Macadamiaöl");
    expect(completeStem("Cashew", "Haselnussöl", true)).toBe("Cashewöl");
  });
  it("Pekan and Para are bound: Pekannussöl, Paranussöl, never Pekanöl", () => {
    expect(completeStem("Pekan", "Walnussöl", true)).toBe("Pekannussöl");
    expect(completeStem("Para", "Haselnussöl")).toBe("Paranussöl");
    expect(completeStem("Pekan", "Kürbiskernöl", true)).toBeUndefined();
  });
  it("strict: a bound stem shares the middle with a long front too", () => {
    expect(completeStem("Trauben", "Kürbiskernöl")).toBe("Traubenkernöl");
    expect(completeStem("Kürbis", "Traubenkernöl")).toBe("Kürbiskernöl");
    expect(completeStem("Rot", "Weißweinessig")).toBe("Rotweinessig");
    expect(completeStem("Weiß", "Rotweinessig")).toBe("Weißweinessig");
    expect(completeStem("Pekan", "Walnussöl")).toBe("Pekannussöl");
  });
  it("strict: a long front without the stem's middle, a free stem and a non-listed front stay as they were", () => {
    expect(completeStem("Trauben", "Walnussöl")).toBeUndefined();
    expect(completeStem("Rot", "Walnussöl")).toBeUndefined();
    expect(completeStem("Oliven", "Sonnenblumenöl")).toBeUndefined();
    expect(completeStem("Sonnenblumen", "Kürbiskernöl")).toBe("Sonnenblumenöl");
    expect(completeStem("Balsamico", "Rotweinessig")).toBeUndefined();
  });
  it("a bound stem beside a front without a middle gives nothing, not an invented word", () => {
    expect(completeStem("Erd", "Sonnenblumenöl", true)).toBeUndefined();
    expect(completeStem("Trauben", "Sonnenblumenöl", true)).toBeUndefined();
    expect(completeStem("Trauben", "Sonnenblumenöl")).toBeUndefined();
    expect(completeStem("Wal", "Sesamöl", true)).toBeUndefined();
    expect(completeStem("Hasel", "Mandelöl", true)).toBeUndefined();
  });
  it("a bound stem beside a head that needs no middle keeps the plain cut, loose and strict", () => {
    for (const loose of [true, false]) {
      expect(completeStem("Rot", "Weißkohl", loose)).toBe("Rotkohl");
      expect(completeStem("Weiß", "Rotkohl", loose)).toBe("Weißkohl");
      expect(completeStem("Trauben", "Apfelsaft", loose)).toBe("Traubensaft");
      expect(completeStem("Trauben", "Rohrzucker", loose)).toBe("Traubenzucker");
      expect(completeStem("Weiß", "Graubrot", loose)).toBe("Weißbrot");
      expect(completeStem("Rot", "Weißwein", loose)).toBe("Rotwein");
      expect(completeStem("Hasel", "Walnüsse", loose)).toBe("Haselnüsse");
    }
    expect(completeStem("Trauben", "Sonnenblumenkerne", true)).toBe("Traubenkerne");
  });
  it("an unknown head gives nothing", () => {
    expect(completeStem("Zimt", "Rumxyz", true)).toBeUndefined();
  });
});
