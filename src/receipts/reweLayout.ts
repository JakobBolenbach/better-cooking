// The REWE and Penny eBon layout (one layout, ADR 0014 "Digital receipts by chain"): item lines `NAME   3,16 B`, a quantity or weight line
// under the item (`4 Stk x 0,79`, `0,792 kg x 2,49 EUR/kg`), discount lines, `SUMME EUR 13,05`, the payments after it, a tax table, and the
// date and time near the end. Only these facts are read; the loyalty and payment card numbers, the TSE data, the cashier and the store's
// address are never taken (they stay in the file). Pure and tested with invented bons in tests/receipts/reweLayout.test.ts.
import { parseCents, parseQty } from "./amounts";
import type { Payment, ReadResult, Receipt, ReceiptLine, VatRow } from "./types";

export const REWE_PARSER = "rewe-penny@1";

const AMOUNT = "-?\\d{1,5},\\d{2}";
const ITEM = new RegExp(`^(.*\\S)\\s+(${AMOUNT})\\s+([A-D*])$`);
const QTY = new RegExp(`^(\\d{1,3})\\s*(?:Stk|St)?\\.?\\s*x\\s*(${AMOUNT})$`, "i");
const WEIGHT = new RegExp(`^(\\d{1,3},\\d{1,3})\\s*kg\\s*x\\s*(${AMOUNT})\\s*EUR\\s*/\\s*kg$`, "i");
const TOTAL = new RegExp(`^SUMME\\s+EUR\\s+(${AMOUNT})$`, "i");
const PAID = new RegExp(`^Geg\\.?\\s+(.+?)\\s+EUR\\s+(${AMOUNT})$`, "i");
const VAT_ROW = new RegExp(`^([A-D])\\s*=?\\s*\\d{1,2}(?:,\\d{1,2})?\\s*%\\s+${AMOUNT}\\s+${AMOUNT}\\s+(${AMOUNT})$`);
const DATE = /\b(\d{2})\.(\d{2})\.(\d{4})\b/;
const TIME = /\b(\d{2}):(\d{2})(?::\d{2})?\b/;
const DEPOSIT = /^(pfand|leergut)/i;
/** A discount that the bon sums per tax class belongs to no item. */
const SUMMED = /mitarbeiter|\d\s*%/i;

/** Which chain printed the bon: its name among the first lines, else none. */
function chainOfHeader(lines: string[]): string | undefined {
  const head = lines.slice(0, 6).join(" ");
  if (/\bREWE\b/i.test(head)) return "REWE";
  if (/\bPENNY\b/i.test(head)) return "Penny";
  return undefined;
}

function paymentOf(label: string): Payment {
  if (/\bbar\b/i.test(label)) return "cash";
  if (/guthaben|gutschein/i.test(label)) return "credit";
  if (/visa|master|maestro|girocard|ec[ -]?karte|karte|debit|amex|apple|google/i.test(label)) return "card";
  return "other";
}

function dateTime(lines: string[]): { date?: string; time?: string } {
  let date: string | undefined;
  let time: string | undefined;
  for (const l of lines) {
    if (!date && /datum/i.test(l)) {
      const m = DATE.exec(l);
      if (m) date = `${m[3]}-${m[2]}-${m[1]}`;
    }
    if (!time && /uhrzeit/i.test(l)) {
      const m = TIME.exec(l.slice(l.search(/uhrzeit/i)));
      if (m) time = `${m[1]}:${m[2]}`;
    }
  }
  return { date, time };
}

/** The lines between the start and SUMME, as rows. A line that is none of the known kinds is skipped (an address, a heading). */
function rowsOf(lines: string[]): ReceiptLine[] {
  const rows: ReceiptLine[] = [];
  let last: ReceiptLine | undefined;
  const blank = (name: string): ReceiptLine => ({ name, pack: "", item: "", kind: "" });
  for (const line of lines) {
    const t = line.trim();
    const weight = WEIGHT.exec(t);
    const qty = QTY.exec(t);
    if (last && weight) {
      last.qty = parseQty(weight[1]);
      last.unit = "kg";
      last.unitCents = parseCents(weight[2]);
      continue;
    }
    if (last && qty) {
      last.qty = parseQty(qty[1]);
      last.unit = "Stk";
      last.unitCents = parseCents(qty[2]);
      continue;
    }
    const m = ITEM.exec(t);
    if (!m) continue;
    const cents = parseCents(m[2]);
    if (cents === undefined) continue;
    const name = m[1].trim();
    const deposit = DEPOSIT.test(name);
    if (cents < 0 && last && !deposit && !SUMMED.test(name)) {
      // A discount directly below an item belongs to it: the line total is the printed amount less the discount.
      last.discountCents = (last.discountCents ?? 0) + cents;
      last.totalCents = (last.totalCents ?? 0) + cents;
      last.kind = "offer";
      continue;
    }
    const row: ReceiptLine = { ...blank(name), vat: m[3] === "*" ? undefined : m[3] };
    if (deposit) row.depositCents = cents;
    else row.totalCents = cents;
    rows.push(row);
    last = cents < 0 || deposit ? undefined : row;
  }
  return rows;
}

function vatTable(lines: string[]): VatRow[] {
  const out: VatRow[] = [];
  for (const l of lines) {
    const m = VAT_ROW.exec(l.trim());
    const gross = m ? parseCents(m[2]) : undefined;
    if (m && gross !== undefined) out.push({ vat: m[1], grossCents: gross });
  }
  return out;
}

/** Reads a REWE or Penny eBon from its lines; the reason when the lines are not this layout. */
export function readRewePenny(lines: string[]): ReadResult {
  if (!lines.length) return { ok: false, reason: "empty" };
  const chain = chainOfHeader(lines);
  if (!chain) return { ok: false, reason: "layout" };
  const at = lines.findIndex((l) => TOTAL.test(l.trim()));
  if (at < 0) return { ok: false, reason: "total" };
  const total = parseCents(TOTAL.exec(lines[at].trim())![1]);
  const rows = rowsOf(lines.slice(0, at));
  const after = lines.slice(at + 1);
  const { date, time } = dateTime(after);
  if (total === undefined || !rows.length || !date) return { ok: false, reason: rows.length ? "layout" : "lines" };
  const payment = [
    ...new Set(
      after
        .map((l) => PAID.exec(l.trim()))
        .filter((m): m is RegExpExecArray => !!m)
        .map((m) => paymentOf(m[1])),
    ),
  ];
  const receipt: Receipt = {
    chain,
    date,
    ...(time ? { time } : {}),
    totalCents: total,
    payment,
    lines: rows,
    vatTable: vatTable(after),
    parser: REWE_PARSER,
  };
  return { ok: true, receipt };
}
