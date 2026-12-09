// The REWE and Penny eBon layout (one layout, ADR 0014 "Digital receipts by chain"): the shape that src/receipts/billLayout.ts reads, with
// `SUMME EUR 13,05` as the total and a tax class letter on every item line. Pure and tested with invented bons in tests/receipts/reweLayout.test.ts.
import { ITEM_WITH_CLASS, readBill, SUMMED_REWE, TOTAL_EUR } from "./billLayout";
import type { ReadResult } from "./types";

export const REWE_PARSER = "rewe-penny@1";

/** Which chain printed the bon: its name among the first lines, else none. */
export function chainOfHeader(head: string): string | undefined {
  if (/\bREWE\b/i.test(head)) return "REWE";
  if (/\bPENNY\b/i.test(head)) return "Penny";
  return undefined;
}

/** Reads a REWE or Penny eBon from its lines; the reason when the lines are not this layout. */
export const readRewePenny = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: REWE_PARSER,
    chainOf: chainOfHeader,
    total: TOTAL_EUR,
    item: ITEM_WITH_CLASS,
    summed: SUMMED_REWE,
  });
