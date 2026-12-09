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
import { AMOUNT, ITEM_CLASS_OPTIONAL, paidLine, PAY_LABELS, readBill, TOTAL_ANY } from "./billLayout";
import type { QtyItem } from "./billLayout";
import { parseCents, parseQty } from "./amounts";
import { isItemDiscount } from "./billRules";
import type { ReadResult } from "./types";

export const KAUFLAND_PARSER = "kaufland@2";

/** Kaufland printed its name among the first lines. */
const chainOfHeader = (head: string): string | undefined => (/\bKAUFLAND\b/i.test(head) ? "Kaufland" : undefined);

// The tax class letter is upper case; only `kg` may be written in any case.
const SUM = `\\s+(${AMOUNT})(?:\\s+([A-D*]))?$`;
const COUNT = `(\\d{1,3})\\s*\\*\\s*(${AMOUNT})`;
const COUNT_ITEM = new RegExp(`^(.*\\S)\\s+${COUNT}${SUM}`);
const COUNT_LINE = new RegExp(`^${COUNT}${SUM}`);
const WEIGHT_ITEM = new RegExp(`^(.*\\S)\\s+[kK][gG]\\s+(\\d{1,3},\\d{1,3})\\s*[kK][gG]${SUM}`);
/** Lines that are never the name of a quantity line below them: the column header, quantity and weight lines of every form, the total, payments and the tax table. */
const NOT_A_NAME = new RegExp(
  `^(?:preis\\b|steuer\\b|summe\\b|(?:geg\\.?\\s+)?(?:${PAY_LABELS})\\b|[A-D]\\s*=?\\s*\\d{1,2}(?:,\\d+)?\\s*%)|\\bx\\s*${AMOUNT}$|/\\s*kg$|\\*\\s*${AMOUNT}`,
  "i",
);

/** A name for a quantity line: it has a letter and is none of NOT_A_NAME, no item of its own and no total line. */
const isName = (prev: string | undefined): prev is string =>
  !!prev && /\p{L}/u.test(prev) && !NOT_A_NAME.test(prev) && !ITEM_CLASS_OPTIONAL.test(prev) && !TOTAL_ANY.test(prev);

/** The quantity counts only when it multiplies to the printed amount, else the line is read as a plain item. */
function counted(name: string, count: string, price: string, amount: string, cls?: string): QtyItem | undefined {
  const qty = parseQty(count);
  const unitCents = parseCents(price);
  if (qty === undefined || unitCents === undefined || qty * unitCents !== parseCents(amount)) return undefined;
  return { name, amount, cls, qty, unit: "Stk", unitCents };
}

/** The quantity of an item line: `NAME 2 * 1,49 2,98 A`, `NAME kg 0,512 kg 0,61 B`, or `6 * 0,59 3,54 A` under a name-only line (`prev`). */
export function kauflandShape(line: string, prev: string | undefined): QtyItem | undefined {
  const w = WEIGHT_ITEM.exec(line);
  const wq = w ? parseQty(w[2]) : undefined;
  if (w && wq !== undefined) return { name: w[1], amount: w[3], cls: w[4], qty: wq, unit: "kg" };
  const c = COUNT_ITEM.exec(line);
  if (c) return counted(c[1], c[2], c[3], c[4], c[5]);
  const l = COUNT_LINE.exec(line);
  return l && isName(prev) ? counted(prev, l[1], l[2], l[3], l[4]) : undefined;
}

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
    shape: kauflandShape,
  });
