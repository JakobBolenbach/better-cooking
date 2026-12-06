// A receipt from a PDF with a text layer (ADR 0014, route 1): the size caps of a receipt file, pdf.js through src/pdfText.ts (Obsidian's own, no dependency of
// ours), the lines from the text items and the parser. Nothing is requested and nothing is written; the PDF reader is given in, so a test uses a fake.
// Tested in tests/receipts/readReceipt.test.ts.
import type { PdfReader } from "../chains/types";
import { pdfReaderWith } from "../pdfText";
import { readReceiptLines, type ImportResult } from "./readReceipt";
import { RECEIPT_MAX_BYTES, RECEIPT_MAX_ITEMS, RECEIPT_MAX_PAGES, linesFromItems } from "./textLines";

/** The reader a receipt file goes through: one page and one item more than the caps, so that a file over them is seen. */
export const receiptPdfReader: PdfReader = pdfReaderWith(RECEIPT_MAX_PAGES + 1, RECEIPT_MAX_ITEMS + 1);

/** A receipt from the bytes of a PDF with a text layer. Refuses a file over the caps and a PDF without text (a scan or a photo). */
export async function readReceiptPdf(data: ArrayBuffer, reader: PdfReader = receiptPdfReader): Promise<ImportResult> {
  if (data.byteLength > RECEIPT_MAX_BYTES) return { ok: false, reason: "size" };
  let pages;
  try {
    pages = await reader(data);
  } catch {
    return { ok: false, reason: "failed" };
  }
  if (pages.length > RECEIPT_MAX_PAGES) return { ok: false, reason: "pages" };
  if (pages.reduce((n, p) => n + p.length, 0) > RECEIPT_MAX_ITEMS) return { ok: false, reason: "items" };
  const lines = linesFromItems(pages);
  return lines.length ? readReceiptLines(lines) : { ok: false, reason: "scan" };
}
