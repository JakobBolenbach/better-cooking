// From what a PDF's text layer or a paste gives to the lines of a receipt: pdf.js hands out single tokens with a position, so items on
// the same height become one line, left to right, with a run of spaces where there is a gap (a parser splits on runs of whitespace,
// ADR 0014). Pasted text is cut into lines as it is. Pure, tested in tests/receipts/textLines.test.ts.
import type { TextItem } from "../chains/types";

/** The caps of a receipt file (ADR 0014 "Size limits"); a flyer's are larger (src/pdfText.ts). */
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_MAX_PAGES = 10;
export const RECEIPT_MAX_ITEMS = 5000;
/** Longest pasted text taken (a receipt is a few KB). */
export const RECEIPT_MAX_PASTE = 60_000;
/** Longest line kept; a longer one is not a receipt line. */
const MAX_LINE = 200;

/** Items closer than this fraction of the font height are one word. */
const GAP = 0.25;

function lineOf(items: TextItem[]): string {
  let out = "";
  let end: number | undefined;
  for (const it of [...items].sort((a, b) => a.x - b.x)) {
    const gap = end === undefined ? 0 : it.x - end;
    const joined = out.endsWith(" ") || it.str.startsWith(" ");
    out += (end !== undefined && !joined && gap > Math.max(it.height, 1) * GAP ? "  " : "") + it.str;
    end = it.x + it.width;
  }
  return out.replace(/\u00a0/g, " ").trim();
}

/** The lines of a PDF, page after page, top to bottom; items within half a font height of each other are one line. */
export function linesFromItems(pages: TextItem[][]): string[] {
  const out: string[] = [];
  for (const page of pages) {
    const sorted = [...page].sort((a, b) => a.y - b.y || a.x - b.x);
    let group: TextItem[] = [];
    let top = 0;
    for (const it of sorted) {
      if (group.length && it.y - top > Math.max(it.height, 1) * 0.5) {
        out.push(lineOf(group));
        group = [];
      }
      if (!group.length) top = it.y;
      group.push(it);
    }
    if (group.length) out.push(lineOf(group));
  }
  return clean(out);
}

/** The lines of pasted text: tabs and no-break spaces become spaces, empty lines and absurdly long ones are dropped. */
export const linesFromText = (text: string): string[] =>
  clean(text.slice(0, RECEIPT_MAX_PASTE).split(/\r\n|\r|\n|\u2028|\u2029/));

function clean(lines: string[]): string[] {
  return lines
    .map((l) => l.replace(/[\t\u00a0]/g, " ").trimEnd())
    .filter((l) => l.trim() !== "" && l.length <= MAX_LINE);
}

/** Splits a line on runs of whitespace, as the spacing of pdf.js tokens asks for. */
export const tokens = (line: string): string[] => line.trim().split(/\s+/).filter(Boolean);
