// The corrections of the review screen on a receipt in memory (ADR 0014 "Review screen"): one cell of a line, removing a misread line, and the one action that
// confirms a selection of lines as regular price. Typed cells are read to cents or a quantity; a cell that does not read leaves the line as it is. No line can be
// added (first version) and no whole receipt is typed. Pure, tested in tests/receiptEdit.test.ts.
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

/** The receipt without the cells only the price book uses (item, pack, kind): what is saved when the review did not show them (ADR 0020). */
export const withoutPriceBookCells = (r: Receipt): Receipt => ({
  ...r,
  lines: r.lines.map((l) => ({ ...l, item: "", pack: "", kind: "" })),
});

/** The line without the keys that are set to undefined (a patch takes a value away that way). */
const clean = (l: ReceiptLine): ReceiptLine => {
  const out: ReceiptLine = { ...l };
  for (const k of Object.keys(out) as (keyof ReceiptLine)[]) if (out[k] === undefined) delete out[k];
  return out;
};

/** The receipt without line `i` (a misread line that is none). */
export const removeLine = (r: Receipt, i: number): Receipt => ({ ...r, lines: r.lines.filter((_, j) => j !== i) });

/** Can a line be a regular price? It has a price, is no deposit and has no discount of its own (that one is an offer). */
export const canBeRegular = (l: ReceiptLine): boolean =>
  l.totalCents !== undefined && l.depositCents === undefined && l.discountCents === undefined && !!l.name;

const REGULAR: LineKind = "regular";

/** Confirms the selected lines as regular price: only a line that can be one and whose kind is not known yet changes; nothing is confirmed that the user did not select. */
export function markRegular(r: Receipt, selected: ReadonlySet<number>): Receipt {
  const lines = r.lines.map((l, i) =>
    selected.has(i) && canBeRegular(l) && l.kind === "" ? { ...l, kind: REGULAR } : l,
  );
  return { ...r, lines };
}

/** The kind cell: only the three known values. */
export const kindOf = (v: string): LineKind => (v === "regular" || v === "offer" ? v : "");
