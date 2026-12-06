import { describe, expect, it } from "vitest";
import type { TextItem } from "../../src/chains/types";
import { linesFromItems, linesFromText, tokens } from "../../src/receipts/textLines";

const item = (str: string, x: number, y: number, width = str.length * 5): TextItem => ({
  str,
  x,
  y,
  width,
  height: 10,
  fontName: "f",
  page: 1,
});

describe("receipt lines", () => {
  it("joins the items on one height into a line, left to right, with a run of spaces at a gap", () => {
    const lines = linesFromItems([
      [item("3,16", 150, 20.4), item("KIWI GOLD", 10, 20), item("B", 190, 20), item("SUMME", 10, 40)],
    ]);
    expect(lines).toEqual(["KIWI GOLD  3,16  B", "SUMME"]);
  });

  it("keeps a word whole when its pieces touch", () => {
    expect(linesFromItems([[item("HAFER", 10, 5), item("DRINK", 35, 5)]])).toEqual(["HAFERDRINK"]);
  });

  it("goes page after page and drops empty lines", () => {
    const second = item("Datum: 04.12.2026", 10, 5);
    expect(linesFromItems([[item("REWE", 10, 5)], [second]])).toEqual(["REWE", "Datum: 04.12.2026"]);
  });

  it("cuts pasted text into lines: tabs and no-break spaces become spaces, empty and absurdly long lines go", () => {
    const text = `REWE\r\n\r\nKIWI\t3,16\u00a0B\n${"x".repeat(300)}\nSUMME`;
    expect(linesFromText(text)).toEqual(["REWE", "KIWI 3,16 B", "SUMME"]);
  });

  it("splits a line on runs of whitespace", () => {
    expect(tokens("  KIWI   GOLD \t 3,16  B ")).toEqual(["KIWI", "GOLD", "3,16", "B"]);
  });
});
