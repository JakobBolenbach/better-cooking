// Amounts on a receipt: "3,16" or "-0,40" to whole cents and back, and quantities like "0,792". A bon prints German numbers with a comma
// and no thousands separator; the review also accepts a dot. Pure, tested in tests/receipts/amounts.test.ts.

/** Cents of "3,16", "-0,40", "1.234,50", "3.16"; undefined for anything that is no amount. */
export function parseCents(text: string): number | undefined {
  const t = text.replace(/\s+/g, "").replace(/€|EUR/gi, "");
  const m = /^([+-])?(\d{1,3}(?:\.\d{3})*|\d+)(?:[.,](\d{1,2}))?$/.exec(t);
  if (!m) return undefined;
  const whole = Number(m[2].replace(/\./g, ""));
  const frac = Number((m[3] ?? "").padEnd(2, "0") || "0");
  if (!Number.isFinite(whole)) return undefined;
  const value = whole * 100 + frac;
  return m[1] === "-" ? -value : value;
}

/** A quantity such as "4" or "0,792"; undefined for anything else or a value that is not above zero. */
export function parseQty(text: string): number | undefined {
  const m = /^(\d{1,4})(?:[.,](\d{1,3}))?$/.exec(text.trim());
  if (!m) return undefined;
  const v = Number(`${m[1]}.${m[2] ?? "0"}`);
  return v > 0 ? v : undefined;
}

/** Cents as "3,16" or "3.16" (the separator of the note language), with a minus sign for a negative amount. */
export function formatCents(cents: number, separator: "," | "." = ","): string {
  const abs = Math.abs(Math.round(cents));
  const text = `${Math.floor(abs / 100)}${separator}${String(abs % 100).padStart(2, "0")}`;
  return cents < 0 ? `-${text}` : text;
}

/** A quantity as written: up to three decimals, no trailing zeros. */
export const formatQty = (q: number, separator: "," | "." = ","): string =>
  String(Math.round(q * 1000) / 1000).replace(".", separator);

/** Cents as a plain number for the front matter (`13.05`). */
export const centsNumber = (cents: number): number => Math.round(cents) / 100;
