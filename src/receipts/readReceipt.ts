// From a picked file or pasted text to a read receipt (ADR 0014, route 1): the size caps of a receipt file, the lines from the text layer, and the
// parser of the layout. Nothing is requested and nothing is written; the PDF reader is given in, so a test uses a fake. Tested in
// tests/receipts/readReceipt.test.ts.
import type { PdfReader } from "../chains/types";
import { pdfReaderWith } from "../pdfText";
import { readRewePenny } from "./reweLayout";
import { RECEIPT_MAX_BYTES, RECEIPT_MAX_ITEMS, RECEIPT_MAX_PAGES, linesFromItems, linesFromText } from "./textLines";
import type { ReadResult, Receipt } from "./types";

/** Why a file or a text could not be read (the message names it, `src/strings/receiptsEn.ts`). */
export type ImportFailure = "size" | "pages" | "items" | "scan" | "failed" | "empty" | "layout" | "total" | "lines";
export type ImportResult = { ok: true; receipt: Receipt } | { ok: false; reason: ImportFailure };

/** The layouts the plugin reads, tried in order (REWE and Penny first; Kaufland and EDEKA are later parts of ADR 0014). */
const LAYOUTS: ((lines: string[]) => ReadResult)[] = [readRewePenny];

/** The receipt in the lines of a text layer or a paste; the reason of the first layout that recognised its chain but could not read it, else "layout". */
export function readReceiptLines(lines: string[]): ImportResult {
  if (!lines.length) return { ok: false, reason: "empty" };
  let reason: ImportFailure = "layout";
  for (const read of LAYOUTS) {
    const r = read(lines);
    if (r.ok) return r;
    if (r.reason !== "layout") reason = r.reason;
  }
  return { ok: false, reason };
}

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

/** A receipt from pasted text. */
export const readReceiptText = (text: string): ImportResult => readReceiptLines(linesFromText(text));
