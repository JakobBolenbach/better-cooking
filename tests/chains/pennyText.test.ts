import { describe, expect, it } from "vitest";
import { slugOf } from "../../src/chains/pennyOffers";
import { baseUnit, isoWeek, priceText, readDescription } from "../../src/chains/pennyText";

describe("texts", () => {
  it("reads prices with footnote marks and refuses the rest", () => {
    expect(priceText("4.99²")).toBe(4.99);
    expect(priceText(" 1,49* ")).toBe(1.49);
    expect(priceText("12")).toBe(12);
    expect(priceText(0.99)).toBe(0.99);
    for (const bad of [
      "",
      "abc",
      "1e3",
      "1.999",
      "1.000,00",
      "NaN",
      "-1",
      "0",
      "0.00",
      "999.00",
      "4.99 EUR",
      "²",
      "4.99²x",
      7e9,
      null,
      {},
    ])
      expect(priceText(bad)).toBeUndefined();
  });

  it("splits a description into the pack and the unit price", () => {
    expect(readDescription("je 90 g (1 kg = 16.56)")).toEqual({ size: "je 90 g", unit: "16,56 EUR/kg" });
    // forms of the shared reader: per 100 g, and a bracket that is no unit price stays in the text
    expect(readDescription("je 200 g (100 g = 1.25)")).toEqual({ size: "je 200 g", unit: "12,50 EUR/kg" });
    expect(readDescription("je Stück (Sorte nach Wahl)")).toEqual({ size: "je Stück (Sorte nach Wahl)" });
    expect(readDescription("je 2 l (1 l = 0.65)")).toEqual({ size: "je 2 l", unit: "0,65 EUR/l" });
    expect(readDescription("je 4,5 I (1 I = 2.66)")).toEqual({ size: "je 4,5 l", unit: "2,66 EUR/l" });
    expect(readDescription("je 1-kg-Packung")).toEqual({ size: "je 1-kg-Packung" });
    expect(readDescription("je Stück")).toEqual({ size: "je Stück" });
    expect(readDescription("je 1,5 (1 l = 0.59)")).toEqual({ size: "je 1,5", unit: "0,59 EUR/l" });
    expect(baseUnit("(1 kg = 6.05) ")).toBe("6,05 EUR/kg");
    expect(baseUnit(null)).toBeUndefined();
  });

  it("counts the ISO week as Penny's addresses do", () => {
    expect(isoWeek("2026-12-02")).toBe("2026-49");
    expect(isoWeek("2026-11-30")).toBe("2026-49");
    expect(isoWeek("2026-12-06")).toBe("2026-49");
    expect(isoWeek("2026-12-07")).toBe("2026-50");
    expect(isoWeek("2027-01-01")).toBe("2026-53");
    expect(isoWeek("2027-01-04")).toBe("2027-01");
    expect(isoWeek("2026-02-31")).toBeUndefined();
    expect(isoWeek("morgen")).toBeUndefined();
  });

  it("takes the slug from the last path segment only if it is one", () => {
    expect(slugOf("https://www.penny.de/angebote/top-angebote/milka-weihnachtsmann")).toBe("milka-weihnachtsmann");
    expect(slugOf("https://www.penny.de/angebote/15A-02-35/obst/feldsalat/")).toBe("feldsalat");
    expect(slugOf("https://www.penny.de/angebote/x/y?utm=1#a")).toBe("y");
    for (const bad of [
      "",
      "https://www.penny.de/angebote/x/%0a",
      "https://www.penny.de/angebote/x/a b",
      "/",
      5,
      undefined,
    ])
      expect(slugOf(bad)).toBeUndefined();
  });
});
