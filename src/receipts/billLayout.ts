// What the REWE, Penny and Kaufland bons share (ADR 0014 "Digital receipts by chain"): item lines `NAME   3,16 B`, a quantity or weight line under
// the item (`4 Stk x 0,79`, `0,792 kg x 2,49 EUR/kg`), a discount line below the item it belongs to, a total line, the payments after it, a tax
// table, and the date and time near the end. A layout file only says how its chain differs (the header, the total's label, whether the tax class
// letter may be missing). Only these facts are read; the loyalty and payment card numbers, the TSE data, the cashier and the store's address are
// never taken (they stay in the file). Pure, tested through tests/receipts/reweLayout.test.ts and tests/receipts/kauflandLayout.test.ts.
import { parseCents, parseQty } from "./amounts";
import type { Payment, ReadResult, Receipt, ReceiptLine, VatRow } from "./types";

export const AMOUNT = "-?\\d{1,5},\\d{2}";
const QTY = new RegExp(`^(\\d{1,3})\\s*(?:Stk|St)?\\.?\\s*x\\s*(${AMOUNT})$`, "i");
const WEIGHT = new RegExp(`^(\\d{1,3},\\d{1,3})\\s*kg\\s*x\\s*(${AMOUNT})\\s*EUR\\s*/\\s*kg$`, "i");
const PAID = new RegExp(`^Geg\\.?\\s+(.+?)\\s+EUR\\s+(${AMOUNT})$`, "i");
const VAT_ROW = new RegExp(`^([A-D])\\s*=?\\s*\\d{1,2}(?:,\\d{1,2})?\\s*%\\s+${AMOUNT}\\s+${AMOUNT}\\s+(${AMOUNT})$`);
const DATE = /\b(\d{2})\.(\d{2})\.(\d{4}|\d{2})\b/;
const TIME = /\b(\d{2}):(\d{2})(?::\d{2})?\b/;
const DEPOSIT = /^(pfand|leergut)/i;
/** A discount that the bon sums per tax class belongs to no item. */
const SUMMED = /mitarbeiter|\d\s*%/i;

/** How one chain's bon differs from the common shape. */
export interface BillOptions {
  parser: string;
  /** The chain's name in the first lines, or undefined when it is not there. */
  chainOf: (head: string) => string | undefined;
  /** The total line; its first group is the amount. */
  total: RegExp;
  /** The item line: name, amount, tax class letter (a layout may leave the letter out). */
  item: RegExp;
  /** The payments are read from lines of this shape: label, amount. */
  paid?: RegExp;
}

/** `ITEM` of a bon whose every item line ends in a tax class letter. */
export const ITEM_WITH_CLASS = new RegExp(`^(.*\\S)\\s+(${AMOUNT})\\s+([A-D*])$`);
/** `ITEM` of a bon that may print the amount without a tax class letter. */
export const ITEM_CLASS_OPTIONAL = new RegExp(`^(.*\\S)\\s+(${AMOUNT})(?:\\s+([A-D*]))?$`);
/** A total line `SUMME EUR 13,05`. */
export const TOTAL_EUR = new RegExp(`^SUMME\\s+EUR\\s+(${AMOUNT})$`, "i");
/** A total line `SUMME 13,05`, with or without `EUR`. */
export const TOTAL_PLAIN = new RegExp(`^SUMME(?:\\s+EUR)?\\s+(${AMOUNT})$`, "i");

function paymentOf(label: string): Payment {
  if (/\bbar(?:zahlung)?\b/i.test(label)) return "cash";
  if (/guthaben|gutschein/i.test(label)) return "credit";
  if (/visa|master|maestro|girocard|ec[ -]?karte|karte|debit|amex|apple|google/i.test(label)) return "card";
  return "other";
}

/** The date of the bon: the line named `Datum`, else the first line with a date; the time from `Uhrzeit`, else from the date's line. */
function dateTime(lines: string[]): { date?: string; time?: string } {
  const at = lines.findIndex((l) => /datum/i.test(l) && DATE.test(l));
  const line = lines[at >= 0 ? at : lines.findIndex((l) => DATE.test(l))];
  const m = line ? DATE.exec(line) : null;
  if (!m) return {};
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  const labelled = lines.find((l) => /uhrzeit/i.test(l));
  const t = labelled
    ? TIME.exec(labelled.slice(labelled.search(/uhrzeit/i)))
    : TIME.exec(line.slice((m.index ?? 0) + m[0].length));
  return { date: `${year}-${m[2]}-${m[1]}`, ...(t ? { time: `${t[1]}:${t[2]}` } : {}) };
}

/** The lines between the start and the total, as rows. A line that is none of the known kinds is skipped (an address, a heading). */
function rowsOf(lines: string[], item: RegExp): ReceiptLine[] {
  const rows: ReceiptLine[] = [];
  let last: ReceiptLine | undefined;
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
    const m = item.exec(t);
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
    const row: ReceiptLine = { name, pack: "", item: "", kind: "", vat: !m[3] || m[3] === "*" ? undefined : m[3] };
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

/** Reads a bon of the common shape from its lines; the reason when the lines are not this chain's layout. */
export function readBill(lines: string[], o: BillOptions): ReadResult {
  if (!lines.length) return { ok: false, reason: "empty" };
  const chain = o.chainOf(lines.slice(0, 6).join(" "));
  if (!chain) return { ok: false, reason: "layout" };
  const at = lines.findIndex((l) => o.total.test(l.trim()));
  if (at < 0) return { ok: false, reason: "total" };
  const total = parseCents(o.total.exec(lines[at].trim())![1]);
  const rows = rowsOf(lines.slice(0, at), o.item);
  const after = lines.slice(at + 1);
  const { date, time } = dateTime(after);
  if (total === undefined || !rows.length || !date) return { ok: false, reason: rows.length ? "layout" : "lines" };
  const payment = [
    ...new Set(
      after
        .map((l) => (o.paid ?? PAID).exec(l.trim()))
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
    parser: o.parser,
  };
  return { ok: true, receipt };
}
