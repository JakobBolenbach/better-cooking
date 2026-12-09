// The shapes of a receipt in memory (ADR 0014): what a parser reads, what the review edits and what the note holds. Money is whole cents
// (no floating point in a sum check); a quantity may be a weight (0.792 kg). Pure, no Obsidian.

/** `regular` only after the user confirmed it; `offer` when the bon shows a discount of its own; "" when unknown (ADR 0014 "Kind"). */
export type LineKind = "regular" | "offer" | "";

/** One row of the `Lines` table. */
export interface ReceiptLine {
  /** The name as printed (untrusted text; defused when it is written). */
  name: string;
  qty?: number;
  unit?: string;
  /** Unit price in cents (the price of one piece, or of one kg for a weight line). */
  unitCents?: number;
  /** The printed line amount less the discount that belongs to it; undefined for a pure deposit row. */
  totalCents?: number;
  /** Negative; only shows what was taken off, never added again. */
  discountCents?: number;
  depositCents?: number;
  /** The VAT class letter as printed (A, B, ...). */
  vat?: string;
  /** Pack size or weight ("1 l", "500 g"), as the user kept it; "" when unknown. */
  pack: string;
  /** The list item key the line was matched to; "" when not matched. */
  item: string;
  kind: LineKind;
}

export type Payment = "cash" | "card" | "credit" | "other";

/** The gross amount per VAT class from the bon's tax table, for the second check. */
export interface VatRow {
  vat: string;
  grossCents: number;
}

/** A receipt as read or as the review holds it. */
export interface Receipt {
  /** A chain the plugin knows, or cut to the safe set (`safeChain`). */
  chain: string;
  /** YYYY-MM-DD. */
  date: string;
  /** HH:MM, optional. */
  time?: string;
  /** The printed total (SUMME) in cents. */
  totalCents: number;
  payment: Payment[];
  lines: ReceiptLine[];
  /** The tax table as printed; empty when the layout has none. */
  vatTable: VatRow[];
  /** Name and version of the parser (`rewe@1`). */
  parser: string;
  /** The chain whose own reader recognised the bon and could not read it, so the general reader did (the review says so); not stored in the note. */
  fallbackFrom?: string;
}

/** How the receipt got in; `text` is pasted text (ADR 0014 names `pdf`, `csv` and `ai-photo`; pasted text is added by part 1). `ai-photo`: a picture read by the user's own AI. */
export type ReceiptSource = "pdf" | "text" | "ai-photo";

export type ReadFailure = "empty" | "layout" | "total" | "lines";
export type ReadResult = { ok: true; receipt: Receipt } | { ok: false; reason: ReadFailure };
