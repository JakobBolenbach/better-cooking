import { describe, expect, it } from "vitest";
import { centsNumber, formatCents, formatQty, parseCents, parseQty } from "../../src/receipts/amounts";

describe("receipt amounts", () => {
  it("reads German and plain amounts to whole cents", () => {
    expect(parseCents("3,16")).toBe(316);
    expect(parseCents("-0,40")).toBe(-40);
    expect(parseCents("1.234,50")).toBe(123450);
    expect(parseCents("3.16")).toBe(316);
    expect(parseCents("3,1")).toBe(310);
    expect(parseCents("12")).toBe(1200);
    expect(parseCents(" 1,29 EUR")).toBe(129);
  });

  it("reads nothing from text that is no amount", () => {
    for (const bad of ["", "abc", "1,2,3", "3,160", "--1", "1e5"]) expect(parseCents(bad)).toBeUndefined();
  });

  it("reads a quantity and refuses zero", () => {
    expect(parseQty("4")).toBe(4);
    expect(parseQty("0,792")).toBe(0.792);
    expect(parseQty("0")).toBeUndefined();
    expect(parseQty("x")).toBeUndefined();
  });

  it("writes amounts with the separator asked for", () => {
    expect(formatCents(316)).toBe("3,16");
    expect(formatCents(-40, ".")).toBe("-0.40");
    expect(formatCents(5)).toBe("0,05");
    expect(formatQty(0.792)).toBe("0,792");
    expect(formatQty(4, ".")).toBe("4");
    expect(centsNumber(1305)).toBe(13.05);
  });
});
