// The REWE and Penny eBon layout (one layout, ADR 0014 "Digital receipts by chain"): `Geg. VISA EUR 9,35` for the payment, `Datum:` and
// `Uhrzeit:` labels. Everything else is shared with the other layouts in `bonLayout.ts`. Tested in tests/receipts/reweLayout.test.ts.
import { readBon, type Layout } from "./bonLayout";
import type { ReadResult } from "./types";

export const REWE_PARSER = "rewe-penny@1";

const LAYOUT: Layout = {
  parser: REWE_PARSER,
  chainOf: (head) => (/\bREWE\b/i.test(head) ? "REWE" : /\bPENNY\b/i.test(head) ? "Penny" : undefined),
  // `Geg.` and the label up to the amount (the label is any text, as before the layouts were shared).
  paid: /^Geg\.?\s+(.+?)\s+EUR\s+(-?\d{1,5},\d{2})$/i,
};

/** Reads a REWE or Penny eBon from its lines; the reason when the lines are not this layout. */
export const readRewePenny = (lines: string[]): ReadResult => readBon(lines, LAYOUT);
