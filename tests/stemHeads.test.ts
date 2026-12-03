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
  it("an unknown head gives nothing", () => {
    expect(completeStem("Zimt", "Rumxyz", true)).toBeUndefined();
  });
});
