// From the lines of a receipt to a read receipt (ADR 0014, route 1): the layouts the plugin reads and why one does not fit. Pure, no Obsidian (the PDF
// side is src/receipts/readPdf.ts, which needs pdf.js). Tested in tests/receipts/readReceipt.test.ts.
import { readGeneric } from "./genericLayout";
import { chainOfHeader as kauflandChain, readKaufland } from "./kauflandLayout";
import { chainOfHeader as reweChain, readRewePenny } from "./reweLayout";
import { linesFromText } from "./textLines";
import type { ReadResult, Receipt } from "./types";

/** Why a file or a text could not be read (the message names it, `src/strings/receiptsEn.ts`). */
export type ImportFailure = "size" | "pages" | "items" | "scan" | "failed" | "empty" | "layout" | "total" | "lines";
export type ImportResult = { ok: true; receipt: Receipt } | { ok: false; reason: ImportFailure };

/** A layout: its reader and, for a chain-specific one, how it recognises its chain among the first lines. */
interface Layout {
  read: (lines: string[]) => ReadResult;
  chainOf?: (head: string) => string | undefined;
}

/** The layouts the plugin reads, tried in order: the chain-specific ones first (REWE and Penny, Kaufland; EDEKA is a later part of ADR 0014), the general reader last (owner decision of 09.12.2026). */
const LAYOUTS: Layout[] = [
  { read: readRewePenny, chainOf: reweChain },
  { read: readKaufland, chainOf: kauflandChain },
  { read: readGeneric },
];

/**
 * The receipt in the lines of a text layer or a paste. A chain-specific layout that recognised its chain and failed does not end it: the general reader tries,
 * and a receipt it reads carries `fallbackFrom` (the chain), so the review says so. When nothing reads it, the reason of the last layout that gave one other than
 * "layout"; the general reader, as the last, names no total or no item.
 */
export function readReceiptLines(lines: string[]): ImportResult {
  if (!lines.length) return { ok: false, reason: "empty" };
  let reason: ImportFailure = "layout";
  let fallbackFrom: string | undefined;
  for (const { read, chainOf } of LAYOUTS) {
    const r = read(lines);
    if (r.ok) {
      const chain = r.receipt.chain || fallbackFrom || "";
      return { ok: true, receipt: { ...r.receipt, chain, ...(fallbackFrom ? { fallbackFrom } : {}) } };
    }
    if (r.reason !== "layout") reason = r.reason;
    fallbackFrom ??= chainOf?.(lines.slice(0, 6).join(" "));
  }
  return { ok: false, reason };
}

/** A receipt from pasted text. */
export const readReceiptText = (text: string): ImportResult => readReceiptLines(linesFromText(text));
