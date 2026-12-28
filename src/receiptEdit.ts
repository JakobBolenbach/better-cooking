// The corrections of the review screen on a receipt in memory (ADR 0014 "Review screen"): one cell of a line, removing a misread line, and confirming one line as
// regular price or taking that back. Typed cells are read to cents or a quantity; a cell that does not read leaves the line as it is. No line can be
// added (first version) and no whole receipt is typed. Pure, tested in tests/receiptEdit.test.ts.
import { dateProblem } from "./receipts/dateForms";
import { todayIso } from "./parse";
import { problems } from "./receiptNote";
import { parseCents, parseQty } from "./receipts/amounts";
import type { LineKind, Receipt, ReceiptLine } from "./receipts/types";

/** One money cell: cents, `null` for an empty cell (the amount is taken away), undefined for text that is no amount. */
export function moneyCell(text: string): number | null | undefined {
  return text.trim() === "" ? null : parseCents(text);
}

/** One quantity cell: a number, `null` for an empty cell, undefined for text that is none. */
export function qtyCell(text: string): number | null | undefined {
  return text.trim() === "" ? null : parseQty(text);
}

/** The receipt with line `i` changed by `patch`; a key set to `undefined` is taken away. Out of range: unchanged. */
export function patchLine(r: Receipt, i: number, patch: Partial<ReceiptLine>): Receipt {
  if (i < 0 || i >= r.lines.length) return r;
  const lines = r.lines.map((l, j) => (j === i ? clean({ ...l, ...patch }) : l));
  return { ...r, lines };
}

/** The line without the keys that are set to undefined (a patch takes a value away that way). */
const clean = (l: ReceiptLine): ReceiptLine => {
  const out: ReceiptLine = { ...l };
  for (const k of Object.keys(out) as (keyof ReceiptLine)[]) if (out[k] === undefined) delete out[k];
  return out;
};

/** The receipt without line `i` (a misread line that is none). */
export const removeLine = (r: Receipt, i: number): Receipt => ({ ...r, lines: r.lines.filter((_, j) => j !== i) });

/** Can a line be a regular price? It has a price above zero (a discount line of the bon is negative), is no deposit and has no discount of its own (that one is an offer). */
export const canBeRegular = (l: ReceiptLine): boolean =>
  (l.totalCents ?? 0) > 0 && l.depositCents === undefined && l.discountCents === undefined && !!l.name;

const REGULAR: LineKind = "regular";

/** Does the review show the box "regular price" at a line? Only where the line can be one and is not an offer (a proposed or chosen offer is changed in its kind cell). */
export const hasRegularMark = (l: ReceiptLine): boolean => canBeRegular(l) && l.kind !== "offer";

/** Confirms line `i` as regular price: only a line that can be one and whose kind is not known yet changes. */
export function markRegular(r: Receipt, i: number): Receipt {
  const l = r.lines[i];
  return l && canBeRegular(l) && l.kind === "" ? patchLine(r, i, { kind: REGULAR }) : r;
}

/** Takes the confirmation of line `i` back: the kind is unknown again, as it was before `markRegular`. */
export function unmarkRegular(r: Receipt, i: number): Receipt {
  return r.lines[i]?.kind === REGULAR ? patchLine(r, i, { kind: "" }) : r;
}

/** The kind cell: only the three known values. */
export const kindOf = (v: string): LineKind => (v === "regular" || v === "offer" ? v : "");

/** The receipt as a string that does not depend on the order of the keys; a missing field and an empty text count the same. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v)
      .filter(([, x]) => x !== undefined && x !== "")
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** Did the user correct anything? The receipt as edited against the draft as read; the review asks before discarding only then. */
export function receiptChanged(read: Receipt, edited: Receipt): boolean {
  return stable(read) !== stable(edited);
}

/** A line total may differ from quantity times unit price by this much (rounding of a weight price), in cents. */
export const LINE_TOLERANCE_CENTS = 1;

/** What is wrong with a line: no printed name (a negative total without a name is a discount line of the bon's own and is fine), or a total (a deposit-only row: the deposit) that is not quantity times unit price, less the discount of the line, beyond the tolerance. */
export function lineProblems(l: ReceiptLine): ("name" | "sum")[] {
  const out: ("name" | "sum")[] = [];
  if (!l.name.trim() && !((l.totalCents ?? 0) < 0)) out.push("name");
  const amount = l.totalCents ?? l.depositCents;
  if (l.qty !== undefined && l.unitCents !== undefined && amount !== undefined) {
    const expected = Math.round(l.qty * l.unitCents) + (l.totalCents !== undefined ? (l.discountCents ?? 0) : 0);
    if (Math.abs(expected - amount) > LINE_TOLERANCE_CENTS) out.push("sum");
  }
  return out;
}

/** A line of the review starts open (its fields shown, marked) when something about it is wrong; every other line starts as one reading row. */
export const lineStartsOpen = (l: ReceiptLine): boolean => lineProblems(l).length > 0;

/** The head of the review starts open when the store, the date or the time is missing or does not read; the band says which. */
export const headStartsOpen = (r: Receipt): boolean =>
  problems(r).some((p) => p !== "lines") || dateProblem(r.date, todayIso()) !== undefined;
