import { describe, expect, it } from "vitest";
import type { PdfReader, TextItem } from "../../src/chains/types";
import { readReceiptPdf } from "../../src/receipts/readPdf";
import { readReceiptText } from "../../src/receipts/readReceipt";
import { RECEIPT_MAX_BYTES, RECEIPT_MAX_ITEMS, RECEIPT_MAX_PAGES } from "../../src/receipts/textLines";
import { OTHER_BON, REWE_BON } from "./fixtures";

/** A fake PDF whose text layer is the fixture's lines, one item per line (a reader that never touches pdf.js). */
const readerOf =
  (text: string): PdfReader =>
  async () => [
    text
      .split("\n")
      .map((str, i): TextItem => ({ str, x: 10, y: 10 + i * 12, width: 100, height: 10, fontName: "f", page: 1 })),
  ];
const bytes = (n = 10) => new ArrayBuffer(n);

describe("reading a receipt file or text", () => {
  it("reads pasted text", () => {
    const r = readReceiptText(REWE_BON);
    expect(r.ok && r.receipt.chain).toBe("REWE");
  });

  it("reads a PDF through the reader it is given", async () => {
    const r = await readReceiptPdf(bytes(), readerOf(REWE_BON));
    expect(r.ok && [r.receipt.date, r.receipt.totalCents]).toEqual(["2026-12-04", 935]);
  });

  it("refuses a file over 5 MB before it is read", async () => {
    let called = false;
    const reader: PdfReader = async () => {
      called = true;
      return [];
    };
    expect(await readReceiptPdf(bytes(RECEIPT_MAX_BYTES + 1), reader)).toEqual({ ok: false, reason: "size" });
    expect(called).toBe(false);
  });

  it("refuses more than 10 pages and more than 5000 items", async () => {
    const page = (n: number): TextItem[] =>
      Array.from({ length: n }, (_, i) => ({ str: "x", x: i, y: i, width: 1, height: 1, fontName: "f", page: 1 }));
    const pages = async () => Array.from({ length: RECEIPT_MAX_PAGES + 1 }, () => page(1));
    expect(await readReceiptPdf(bytes(), pages)).toEqual({ ok: false, reason: "pages" });
    const items = async () => [page(RECEIPT_MAX_ITEMS + 1)];
    expect(await readReceiptPdf(bytes(), items)).toEqual({ ok: false, reason: "items" });
  });

  it("says a PDF without text is a scan, and does not send the user anywhere", async () => {
    expect(await readReceiptPdf(bytes(), async () => [[]])).toEqual({ ok: false, reason: "scan" });
  });

  it("says a PDF that cannot be opened failed", async () => {
    const reader: PdfReader = async () => {
      throw new Error("bad pdf");
    };
    expect(await readReceiptPdf(bytes(), reader)).toEqual({ ok: false, reason: "failed" });
  });

  it("refuses a text with no item lines and empty text", () => {
    expect(readReceiptText(OTHER_BON)).toEqual({ ok: false, reason: "lines" });
    expect(readReceiptText("   \n\n")).toEqual({ ok: false, reason: "empty" });
  });
});
