// The quantity shapes of an item line that carry the quantity in the line itself, shared by the layouts that print them (Kaufland and the general reader).
// As src/receipts/textLines.ts gives the lines (gaps between text items are runs of spaces):
//   `Apfelsaft  2  *  1,49  2,98  A`        the quantity in the item line, separator `*` (only `*`: an `x` in an item line is left in the name, as an existing test asks), then the sum
//   `Sprudel  klar` and below `6  *  0,59  3,54  A`   a name without an amount, then its quantity line
//   `Möhren  kg  0,512  kg  0,61  B`        a weight: the name, `kg`, the weight and `kg`, then the sum (no price per kg is printed)
// Tested through tests/receipts/kauflandLayout.test.ts and genericLayout.test.ts.
import { AMOUNT, ITEM_CLASS_OPTIONAL, PAY_LABELS, TOTAL_ANY } from "./billLayout";
import type { QtyItem } from "./billLayout";
import { parseCents, parseQty } from "./amounts";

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
export function countShape(line: string, prev: string | undefined): QtyItem | undefined {
  const w = WEIGHT_ITEM.exec(line);
  const wq = w ? parseQty(w[2]) : undefined;
  if (w && wq !== undefined) return { name: w[1], amount: w[3], cls: w[4], qty: wq, unit: "kg" };
  const c = COUNT_ITEM.exec(line);
  if (c) return counted(c[1], c[2], c[3], c[4], c[5]);
  const l = COUNT_LINE.exec(line);
  return l && isName(prev) ? counted(prev, l[1], l[2], l[3], l[4]) : undefined;
}
