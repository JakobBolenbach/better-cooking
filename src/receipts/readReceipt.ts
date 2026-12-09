// From the lines of a receipt to a read receipt (ADR 0014, route 1): the layouts the plugin reads and why one does not fit. Pure, no Obsidian (the PDF
// side is src/receipts/readPdf.ts, which needs pdf.js). Tested in tests/receipts/readReceipt.test.ts.
import { readGeneric } from "./genericLayout";
import { readKaufland } from "./kauflandLayout";
import { readRewePenny } from "./reweLayout";
import { linesFromText } from "./textLines";
import type { ReadResult, Receipt } from "./types";

/** Why a file or a text could not be read (the message names it, `src/strings/receiptsEn.ts`). */
export type ImportFailure = "size" | "pages" | "items" | "scan" | "failed" | "empty" | "layout" | "total" | "lines";
export type ImportResult = { ok: true; receipt: Receipt } | { ok: false; reason: ImportFailure };

/** The layouts the plugin reads, tried in order: the chain-specific ones first (REWE and Penny, Kaufland; EDEKA is a later part of ADR 0014), the general reader last (owner decision of 09.12.2026). */
const LAYOUTS: ((lines: string[]) => ReadResult)[] = [readRewePenny, readKaufland, readGeneric];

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

/** A receipt from pasted text. */
export const readReceiptText = (text: string): ImportResult => readReceiptLines(linesFromText(text));
