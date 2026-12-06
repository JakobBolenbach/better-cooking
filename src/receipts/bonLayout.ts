// What the eBon layouts of REWE, Penny and EDEKA share (ADR 0014 "Digital receipts by chain"): item lines `NAME   3,16 B`, a quantity or weight
// line under the item (`4 Stk x 0,79`, `0,792 kg x 2,49 EUR/kg`), discount lines, `SUMME EUR 13,05`, the payments after it, a tax table, and
// the date and time near the end. A layout is a small config (`Layout`) for `readBon`: its chain, its parser name, its payment line and how
// strictly it wants labels. Only these facts are read; the loyalty and payment card numbers, the TSE data, the cashier and the store's
// address are never taken (they stay in the file). Pure, tested with invented bons in tests/receipts/reweLayout.test.ts and edekaLayout.test.ts.
import { parseCents, parseQty } from "./amounts";
import type { Payment, ReadResult, Receipt, ReceiptLine, VatRow } from "./types";

export const AMOUNT = "-?\\d{1,5},\\d{2}";
const CURRENCY = "(?:EUR|€)";
const ITEM = new RegExp(`^(.*\\S)\\s+(${AMOUNT})\\s+([A-D*])$`);
const QTY = new RegExp(`^(\\d{1,3})\\s*(?:Stk|St)?\\.?\\s*x\\s*(${AMOUNT})$`, "i");
const WEIGHT = new RegExp(`^(\\d{1,3},\\d{1,3})\\s*kg\\s*x\\s*(${AMOUNT})\\s*EUR\\s*/\\s*kg$`, "i");
const TOTAL = new RegExp(`^SUMME\\s+${CURRENCY}?\\s*(${AMOUNT})$`, "i");
const VAT_ROW = new RegExp(
  `^([A-D])\\s*=?\\s*\\d{1,2}(?:,\\d{1,2})?\\s*%\\s+(${AMOUNT})\\s+(${AMOUNT})\\s+(${AMOUNT})$`,
);
const DATE = /\b(\d{2})\.(\d{2})\.(\d{4}|\d{2})\b/;
const TIME = /\b(\d{2}):(\d{2})(?::\d{2})?\b/;
const DEPOSIT = /^(pfand|leergut)/i;
/** A discount that the bon sums per tax class belongs to no item. */
const SUMMED = /mitarbeiter|\d\s*%/i;

/** The facts that differ between the layouts. */
export interface Layout {
  /** Name and version of the parser (`edeka@1`), written to the note. */
  parser: string;
  /** The chain printed among the first lines, as the plugin names it; undefined when the lines are another chain's. */
  chainOf: (head: string) => string | undefined;
  /** A payment line: group 1 is its label, group 2 the amount. */
  paid: RegExp;
  /** The date and time need no `Datum` and `Uhrzeit` label: the first date after the total is the bon's, the time next to it. */
  looseDate?: boolean;
}

/** A payment line `<prefix> <label> EUR 10,88`; the label must name a way to pay, so a change line (Rückgeld) never counts. */
export const paidLine = (prefix: string, labels: string): RegExp =>
  new RegExp(`^${prefix}(.*?\\b(?:${labels})\\b.*?)\\s+${CURRENCY}?\\s*(${AMOUNT})$`, "i");

export function paymentOf(label: string): Payment {
  if (/\bbar(?:zahlung)?\b/i.test(label)) return "cash";
  if (/guthaben|gutschein/i.test(label)) return "credit";
  if (/visa|master|maestro|girocard|ec[ -]?karte|karte|debit|amex|apple|google/i.test(label)) return "card";
  return "other";
}

const isoDate = (m: RegExpExecArray): string => `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`;

function dateTime(lines: string[], loose: boolean): { date?: string; time?: string } {
  let date: string | undefined;
  let time: string | undefined;
  for (const l of lines) {
    if (!date && /datum/i.test(l)) {
      const m = DATE.exec(l);
      if (m) date = isoDate(m);
    }
    if (!time && /uhrzeit/i.test(l)) {
      const m = TIME.exec(l.slice(l.search(/uhrzeit/i)));
      if (m) time = `${m[1]}:${m[2]}`;
    }
  }
  if (loose && !date) {
    const at = lines.find((l) => DATE.test(l));
    const m = at ? DATE.exec(at) : null;
    if (at && m) {
      date = isoDate(m);
      const t = TIME.exec(at.slice(m.index + m[0].length));
      if (t && !time) time = `${t[1]}:${t[2]}`;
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

/** The tax table: the gross amount of a row is the largest of its three amounts, so the order of the columns does not matter. */
function vatTable(lines: string[]): VatRow[] {
  const out: VatRow[] = [];
  for (const l of lines) {
    const m = VAT_ROW.exec(l.trim());
    const amounts = m ? [m[2], m[3], m[4]].map(parseCents) : [];
    if (m && amounts.every((a) => a !== undefined)) out.push({ vat: m[1], grossCents: Math.max(...amounts) });
  }
  return out;
}

/** Reads a bon of the given layout from its lines; the reason when the lines are not this layout. */
export function readBon(lines: string[], layout: Layout): ReadResult {
  if (!lines.length) return { ok: false, reason: "empty" };
  const chain = layout.chainOf(lines.slice(0, 6).join(" "));
  if (!chain) return { ok: false, reason: "layout" };
  const at = lines.findIndex((l) => TOTAL.test(l.trim()));
  if (at < 0) return { ok: false, reason: "total" };
  const total = parseCents(TOTAL.exec(lines[at].trim())![1]);
  const rows = rowsOf(lines.slice(0, at));
  const after = lines.slice(at + 1);
  const { date, time } = dateTime(after, !!layout.looseDate);
  if (total === undefined || !rows.length || !date) return { ok: false, reason: rows.length ? "layout" : "lines" };
  const payment = [
    ...new Set(
      after
        .map((l) => layout.paid.exec(l.trim()))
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
    parser: layout.parser,
  };
  return { ok: true, receipt };
}
