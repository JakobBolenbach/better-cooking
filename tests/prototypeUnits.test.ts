// A unit word that is a member name of a plain object ("1 toString", "1 constructor") in an amount, a note cell or a receipt line is an unknown unit, never an inherited
// member (#635; SECURITY.md: note content is untrusted). Self-written data.
import { describe, expect, it } from "vitest";
import { convertUnit } from "../src/unitConversion";
import { amountKind } from "../src/shopBundle";
import { baseUnit, singularUnit, unitFor } from "../src/units";
import { readNumber } from "../src/quantities";
import { unitPrice } from "../src/storesView";
import { unitPriceOf } from "../src/receiptItems";
import { readLines } from "../src/receiptNote";
import type { PriceRow } from "../src/shopPrices";

const WORDS = ["toString", "valueOf", "constructor", "hasOwnProperty", "__proto__"];

describe.each(WORDS)("the unit word %s", (word) => {
  it("is an unknown unit: itself, factor 1", () => {
    expect(baseUnit(word)).toEqual([word, 1]);
    expect(singularUnit(word)).toBe(word);
    expect(unitFor(word, 2)).toBe(word);
  });
  it("is no unit of a number", () => {
    expect(readNumber("1.000", word)).toBe(1);
  });
  it("prices a pack of that unit as a piece count, no crash", () => {
    const row = { item: "x", store: "s", price: 2, amount: `1 ${word}` } as PriceRow;
    expect(unitPrice(row)).toBe(2);
  });
});

describe("a receipt line with such a unit (and, for the kind cell, such a kind)", () => {
  const note = (unit: string, kind: string): string =>
    `| Printed name | Qty | Unit | Total | Kind |\n| --- | --- | --- | --- | --- |\n| Milch | 1 | ${unit} | 1.00 | ${kind} |\n`;
  it.each(WORDS)("reads %s as a unit and as a kind without a crash", (word) => {
    const lines = readLines(note(word, word));
    expect(lines).toHaveLength(1);
    expect(lines[0]?.kind).toBe("");
    // An unknown unit cannot be priced; the line stays readable.
    expect(unitPriceOf(lines[0])).toBeUndefined();
  });
});

describe("unit conversion and amount kind read own keys only (#635)", () => {
  it("a unit named like an object member converts to nothing", () => {
    expect(convertUnit("constructor")).toBeNull();
    expect(convertUnit("Constructor")).toBeNull();
  });
  it("an amount in such a unit is of the kind other", () => {
    expect(amountKind(1, "constructor")).toBe("other");
  });
});
