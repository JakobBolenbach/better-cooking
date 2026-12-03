// Self-written words. The completion of an elided stem (src/stemHeads.ts).
import { describe, expect, it } from "vitest";
import { completeStem } from "../src/stemHeads";

describe("completeStem", () => {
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
    expect(completeStem("Pekan", "Walnussöl", true)).toBe("Pekanöl");
  });
  it("an unknown head gives nothing", () => {
    expect(completeStem("Zimt", "Rumxyz", true)).toBeUndefined();
  });
});
