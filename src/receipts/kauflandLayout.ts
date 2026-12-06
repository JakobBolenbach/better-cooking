// The Kaufland bon layout (ADR 0014 "Digital receipts by chain": the digital bon of the Kaufland app, a PDF with a text layer from 07/2024).
// Built from the ADR's description and public knowledge of the chain's receipts, NOT from a real bon: the shape is the one of
// src/receipts/billLayout.ts, with `Summe` as the total (with or without EUR), a tax class letter that may be missing, and the discount
// `Mengenrabatt` (or another negative line) below the item it belongs to. Until the owner has checked a real bon, a line that does not fit
// is simply not read and the sum check in the review shows the difference. Tested with invented bons in tests/receipts/kauflandLayout.test.ts.
import { AMOUNT, ITEM_CLASS_OPTIONAL, readBill, TOTAL_PLAIN } from "./billLayout";
import type { ReadResult } from "./types";

export const KAUFLAND_PARSER = "kaufland@1";

/** A payment line after the total: its label, then the amount. Change given back ("Rückgeld") is none. */
const PAID = new RegExp(
  `^(Bar(?:zahlung)?|Karte(?:nzahlung)?|EC[- ]?Karte|Girocard|Kreditkarte|Gutschein|Geg\\.?\\s+.+?)\\s+(?:EUR\\s+)?(${AMOUNT})$`,
  "i",
);

/** Kaufland printed its name among the first lines. */
const chainOfHeader = (head: string): string | undefined => (/\bKAUFLAND\b/i.test(head) ? "Kaufland" : undefined);

/**
 * Only the staff discount is summed per tax class. A percent discount (`30% Rabatt -0,60`) sits below its item and is that item's own discount
 * (ADR 0014: "Kaufland's Mengenrabatt"); a real bon may differ, which the owner's check of a sample settles.
 */
const SUMMED = /mitarbeiter/i;

/** Reads a Kaufland bon from its lines; the reason when the lines are not this layout. */
export const readKaufland = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: KAUFLAND_PARSER,
    chainOf: chainOfHeader,
    total: TOTAL_PLAIN,
    item: ITEM_CLASS_OPTIONAL,
    paid: PAID,
    summed: SUMMED,
  });
