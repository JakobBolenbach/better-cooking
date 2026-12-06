// The checks of a read receipt (ADR 0014 "Review screen and sum check"): the sum of the lines against the printed total, and the gross
// amount per tax class against the bon's tax table. One definition for the parser, the review and the note. Pure, in whole cents,
// tested in tests/receipts/sumCheck.test.ts.
import { formatCents } from "./amounts";
import type { Receipt, ReceiptLine } from "./types";

/** The sum of the lines: the line totals (printed amount less its discount) plus the deposits. Payments are never part of it. */
export const linesSum = (lines: readonly ReceiptLine[]): number =>
  lines.reduce((sum, l) => sum + (l.totalCents ?? 0) + (l.depositCents ?? 0), 0);

/** The lines minus the printed total, in cents: 0 when the receipt adds up, negative when a line is missing. */
export const difference = (r: Pick<Receipt, "lines" | "totalCents">): number => linesSum(r.lines) - r.totalCents;

/** The value of the front matter field `check`: `ok`, or the difference in EUR with its sign (`-0.40`). */
export function checkValue(r: Pick<Receipt, "lines" | "totalCents">): string {
  const d = difference(r);
  return d === 0 ? "ok" : `${d > 0 ? "+" : ""}${formatCents(d, ".")}`;
}

/** The tax classes whose lines do not add up to the gross amount of the tax table; none when the table is missing. */
export function vatMismatches(r: Pick<Receipt, "lines" | "vatTable">): string[] {
  return r.vatTable
    .filter((row) => {
      const sum = r.lines
        .filter((l) => l.vat === row.vat)
        .reduce((s, l) => s + (l.totalCents ?? 0) + (l.depositCents ?? 0), 0);
      return sum !== row.grossCents;
    })
    .map((row) => row.vat);
}

/** The total of the deposit rows (Pfand), 0 when there are none. */
export const depositSum = (lines: readonly ReceiptLine[]): number =>
  lines.reduce((sum, l) => sum + (l.depositCents ?? 0), 0);
