// The Kaufland bon layout (ADR 0014 "Digital receipts by chain": the digital bon of the Kaufland app, a PDF with a text layer from 07/2024).
// Checked against one real digital bon by the owner (09.12.2026): header, date, time, payment, line count and total were right. The shapes
// of its lines, as src/receipts/textLines.ts gives them (gaps between text items are runs of spaces):
//   `Butter  Kerrygold  2,29  A`            an item with its amount and tax class letter (the letter may be missing)
//   `Apfelsaft  2  *  1,49  2,98  A`        the quantity in the item line, separator `*` (only `*`: an `x` in an item line is left in the name, as an existing test asks), then the sum
//   `Sprudel  klar` and below `6  *  0,59  3,54  A`   a name without an amount, then its quantity line
//   `Möhren  kg  0,512  kg  0,61  B`        a weight: the name, `kg`, the weight and `kg`, then the sum (no price per kg is printed)
// The total is `Summe` (with or without EUR); the discount `Mengenrabatt`, `Rabatt` and a percent rabatt (only these whole names, see
// isItemDiscount in billRules.ts) below an item belongs to it. A line that does not fit is not read and the sum check in the review shows the difference.
// Tested with invented bons in tests/receipts/kauflandLayout.test.ts.
import { ITEM_CLASS_OPTIONAL, paidLine, PAY_LABELS, readBill, TOTAL_ANY } from "./billLayout";
import { countShape } from "./qtyShape";
import { isItemDiscount } from "./billRules";
import type { ReadResult } from "./types";

export const KAUFLAND_PARSER = "kaufland@2";

/** Kaufland printed its name among the first lines. */
export const chainOfHeader = (head: string): string | undefined =>
  /\bKAUFLAND\b/i.test(head) ? "Kaufland" : undefined;

/** Reads a Kaufland bon from its lines; the reason when the lines are not this layout. */
export const readKaufland = (lines: string[]): ReadResult =>
  readBill(lines, {
    parser: KAUFLAND_PARSER,
    chainOf: chainOfHeader,
    total: TOTAL_ANY,
    item: ITEM_CLASS_OPTIONAL,
    paid: paidLine("(?:Geg\\.?\\s+)?", PAY_LABELS),
    looseDate: true,
    attach: isItemDiscount,
    shape: countShape,
  });
