// What the REWE, Penny and EDEKA bons share (ADR 0014 "Digital receipts by chain"; the Kaufland branch builds on the same module): item lines `NAME   3,16 B`, a quantity or weight line under
// the item (`4 Stk x 0,79`, `0,792 kg x 2,49 EUR/kg`), a discount line below the item it belongs to, a total line, the payments after it, a tax
// table, and the date and time near the end. A layout file only says how its chain differs (the header, the total's label, whether the tax class
// letter may be missing). Only these facts are read; the loyalty and payment card numbers, the TSE data, the cashier and the store's address are
// never taken (they stay in the file). Pure, tested in tests/receipts/billLayout.test.ts and through the layouts' tests (reweLayout, edekaLayout).
import { parseCents, parseQty } from "./amounts";
import type { Payment, ReadResult, Receipt, ReceiptLine, VatRow } from "./types";

export const AMOUNT = "-?\\d{1,5},\\d{2}";
const QTY = new RegExp(`^(\\d{1,3})\\s*(?:Stk|St)?\\.?\\s*x\\s*(${AMOUNT})$`, "i");
const WEIGHT = new RegExp(`^(\\d{1,3},\\d{1,3})\\s*kg\\s*x\\s*(${AMOUNT})\\s*EUR\\s*/\\s*kg$`, "i");
const PAID = new RegExp(`^Geg\\.?\\s+(.+?)\\s+EUR\\s+(${AMOUNT})$`, "i");
const VAT_ROW = new RegExp(
  `^([A-D])\\s*=?\\s*\\d{1,2}(?:,\\d{1,2})?\\s*%\\s+(${AMOUNT})\\s+(${AMOUNT})\\s+(${AMOUNT})$`,
);
const DATE = /\b(\d{2})\.(\d{2})\.(\d{4}|\d{2})\b/;
const TIME = /\b(\d{2}):(\d{2})(?::\d{2})?\b/;
const DEPOSIT = /^(pfand|leergut)/i;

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
  /** The date needs no `Datum` label: the first line with a date and a time that is no coupon or bonus line (an EDEKA eBon may print it bare). */
  looseDate?: boolean;
  /**
   * A negative line whose name matches is a discount that the bon sums per tax class: it belongs to no item and stays a row of its own. Without
   * it every negative line below an item is that item's discount. Per chain, because only the chain's bon says which discounts are summed.
   */
  summed?: RegExp;
}

/** REWE and Penny sum the staff discount and any percent discount per tax class (ADR 0014, the two REWE samples). */
export const SUMMED_REWE = /mitarbeiter|\d\s*%/i;

/** `ITEM` of a bon whose every item line ends in a tax class letter. */
export const ITEM_WITH_CLASS = new RegExp(`^(.*\\S)\\s+(${AMOUNT})\\s+([A-D*])$`);
/** A total line `SUMME EUR 13,05`, the REWE and Penny shape. */
export const TOTAL_EUR = new RegExp(`^SUMME\\s+EUR\\s+(${AMOUNT})$`, "i");
/** A total line `SUMME 13,05`, with `EUR`, with `€` or with no currency. */
export const TOTAL_ANY = new RegExp(`^SUMME\\s+(?:EUR|€)?\\s*(${AMOUNT})$`, "i");

const CURRENCY = "(?:EUR|€)";

/**
 * A payment line `<prefix><label> EUR 10,88`. The label is one of the given ways to pay and stands right after the prefix, so neither a change
 * line (`Rückgeld BAR 2,72`) nor a balance or a coupon line (`Ihr Bonus-Guthaben EUR 1,50`) counts.
 */
export const paidLine = (prefix: string, labels: string): RegExp =>
  new RegExp(`^${prefix}(${labels})\\s+${CURRENCY}?\\s*(${AMOUNT})$`, "i");

function paymentOf(label: string): Payment {
  if (/\bbar(?:zahlung)?\b/i.test(label)) return "cash";
  if (/guthaben|gutschein/i.test(label)) return "credit";
  if (/visa|master|maestro|girocard|ec[ -]?(?:karte|cash)|karte|kredit|debit|amex|apple|google/i.test(label))
    return "card";
  return "other";
}

/** A line that names a validity or a bonus balance, not the day of purchase. */
const NOT_PURCHASE = /gültig|gueltig|\bbis\b|\bab\b|\bvom\b|\bpunkt|\bbonus|\bcoupon|\baktion/i;

/** The date of a regex match as `yyyy-mm-dd`, or undefined when the month or the day cannot exist. */
function isoDate(m: RegExpExecArray): string | undefined {
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2]}-${m[1]}`;
}

/**
 * The date of the bon: the line named `Datum`; only for a layout that asks for it (`looseDate`) else the first line with a date and a time that
 * is no coupon or bonus line. The time comes from `Uhrzeit`, else from the date's line.
 */
function dateTime(lines: string[], loose: boolean): { date?: string; time?: string } {
  const found = (l: string): { date: string; end: number } | undefined => {
    const m = DATE.exec(l);
    const date = m ? isoDate(m) : undefined;
    return m && date ? { date, end: m.index + m[0].length } : undefined;
  };
  const labelled = lines.find((l) => /datum/i.test(l) && found(l));
  const line = labelled ?? (loose ? lines.find((l) => TIME.test(l) && !NOT_PURCHASE.test(l) && found(l)) : undefined);
  const hit = line === undefined ? undefined : found(line);
  if (line === undefined || !hit) return {};
  const clock = lines.find((l) => /uhrzeit/i.test(l));
  const t = clock ? TIME.exec(clock.slice(clock.search(/uhrzeit/i))) : TIME.exec(line.slice(hit.end));
  return { date: hit.date, ...(t ? { time: `${t[1]}:${t[2]}` } : {}) };
}

/** The lines between the start and the total, as rows. A line that is none of the known kinds is skipped (an address, a heading). */
function rowsOf(lines: string[], item: RegExp, summed?: RegExp): ReceiptLine[] {
  const rows: ReceiptLine[] = [];
  let last: ReceiptLine | undefined;
  let discountable = false;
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
    // A quantity or weight line with no row above it is read as nothing, never as an item.
    if (weight || qty) continue;
    const m = item.exec(t);
    if (!m) continue;
    const cents = parseCents(m[2]);
    if (cents === undefined) continue;
    const name = m[1].trim();
    const deposit = DEPOSIT.test(name);
    if (cents < 0 && last && discountable && !deposit && !summed?.test(name)) {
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
    // A deposit takes the quantity line under it (`6 x 0,25`) but no discount.
    last = row;
    discountable = cents >= 0 && !deposit;
  }
  return rows;
}

/** The tax table: the gross amount of a row is its amount furthest from zero, with its sign, so the order of the columns does not matter. */
function vatTable(lines: string[]): VatRow[] {
  const out: VatRow[] = [];
  for (const l of lines) {
    const m = VAT_ROW.exec(l.trim());
    const amounts = m ? [m[2], m[3], m[4]].map(parseCents) : [];
    if (!m || amounts.some((a) => a === undefined)) continue;
    const gross = (amounts as number[]).reduce((best, a) => (Math.abs(a) > Math.abs(best) ? a : best));
    out.push({ vat: m[1], grossCents: gross });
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
  const rows = rowsOf(lines.slice(0, at), o.item, o.summed);
  const after = lines.slice(at + 1);
  const { date, time } = dateTime(after, !!o.looseDate);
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
