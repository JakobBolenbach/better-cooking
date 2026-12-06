// The Kaufland bon layout (ADR 0014 "Digital receipts by chain": the digital bon of the Kaufland app, a PDF with a text layer from 07/2024).
// Built from the ADR's description and public knowledge of the chain's receipts, NOT from a real bon: the shape is the one of
// src/receipts/billLayout.ts, with `Summe` as the total (with or without EUR), a tax class letter that may be missing, and the discount
// `Mengenrabatt` (only known labels) below the item it belongs to. Until the owner has checked a real bon, a line that does not fit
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
 * No bon of this chain is checked yet, so only known labels attach to the item above: `Mengenrabatt`, `Rabatt` and a percent line
 * (`30% Rabatt -0,60`). Any other negative line (the staff discount, a card coupon, a bon discount) stays a row of its own, so it can never
 * be taken for an item's discount unseen; the owner's check of a real bon settles the labels.
 */
const ATTACH = /^(?:mengenrabatt|rabatt|\d{1,3}\s*%)/i;

/** Reads a Kaufland bon from its lines; the reason when the lines are not this layout. */
export const readKaufland = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: KAUFLAND_PARSER,
    chainOf: chainOfHeader,
    total: TOTAL_PLAIN,
    item: ITEM_CLASS_OPTIONAL,
    paid: PAID,
    attach: ATTACH,
  });
