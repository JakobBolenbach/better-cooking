// What the REWE, Penny and Kaufland bons share (ADR 0014 "Digital receipts by chain"): item lines `NAME   3,16 B`, a quantity or weight line under
// the item (`4 Stk x 0,79`, `0,792 kg x 2,49 EUR/kg`), a discount line below the item it belongs to, a total line, the payments after it, a tax
// table, and the date and time near the end. A layout file only says how its chain differs (the header, the total's label, whether the tax class
// letter may be missing, `shape` for a quantity printed in the item line). Only these facts are read; the loyalty and payment card numbers, the TSE data, the cashier and the store's address are
// never taken (they stay in the file). Pure, tested in tests/receipts/billLayout.test.ts and through the layouts' tests (reweLayout, kauflandLayout); the discount and date judgements are in billRules.ts.
import { parseCents, parseQty } from "./amounts";
import { billDate } from "./billRules";
import type { Payment, ReadResult, Receipt, ReceiptLine, VatRow } from "./types";

export const AMOUNT = "-?\\d{1,5},\\d{2}";
const QTY = new RegExp(`^(\\d{1,3})\\s*(?:Stk|St)?\\.?\\s*x\\s*(${AMOUNT})$`, "i");
const WEIGHT = new RegExp(`^(\\d{1,3},\\d{1,3})\\s*kg\\s*x\\s*(${AMOUNT})\\s*EUR\\s*/\\s*kg$`, "i");
const PAID = new RegExp(`^Geg\\.?\\s+(.+?)\\s+EUR\\s+(${AMOUNT})$`, "i");
const VAT_ROW = new RegExp(
  `^([A-D1-4])\\s*=?\\s*\\d{1,2}(?:,\\d{1,2})?\\s*%\\s+(${AMOUNT})\\s+(${AMOUNT})\\s+(${AMOUNT})$`,
);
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
  /** The date needs no `Datum` label: the first line with a date and a time that is no coupon or bonus line (Kaufland may print it bare). */
  looseDate?: boolean;
  /**
   * A negative line whose name matches is a discount that the bon sums per tax class: it belongs to no item and stays a row of its own. Without
   * it every negative line below an item is that item's discount. Per chain, because only the chain's bon says which discounts are summed.
   */
  summed?: RegExp;
  /**
   * The safe default for a layout nobody has checked against a real bon: only a negative line whose name the predicate accepts is a discount of the item above;
   * any other negative line stays a row of its own that the user can assign. Without it, every negative line below an item attaches (REWE, Penny).
   */
  attach?: (name: string) => boolean;
  /**
   * An item line with its quantity or weight in the line itself (Kaufland: `Apfelsaft 2 * 1,49  2,98 A`, `Möhren kg 0,512 kg  0,61 B`, or the
   * quantity line `6 * 0,59  3,54 A` under a name-only line, which is passed as `prev`). Tried before `item`; undefined when the line has no such shape.
   */
  shape?: (line: string, prev: string | undefined) => QtyItem | undefined;
  /** A name that is never an item although an amount stands behind it (the general reader: a total, tax or contact line). Only for an amount that is not negative: a coupon or a discount line between the items stays a row. */
  skip?: RegExp;
  /** A name that is never an item, of any sign (a masked or grouped card number); the general reader only. */
  skipAlways?: RegExp;
  /** The text the chain is looked for in; by default the first six lines joined by a space (the general reader: only the head, see genericLayout.ts). */
  headOf?: (lines: string[]) => string;
  /**
   * A second total line after the first one, before any payment line, is the amount that was paid (`Summe 10,00`, `Coupon -1,00`, `Zu zahlen 9,00`):
   * it is the total and the lines between the two totals are rows (the general reader).
   */
  settle?: boolean;
  /** The date may stand anywhere (the head of the bon too), not only after the total. */
  dateAnywhere?: boolean;
  /** A bon with no date is still read, with an empty date the review asks for (the general reader). */
  optionalDate?: boolean;
}

/** An item line that carries its quantity: the name, the amount (as printed), the tax class letter and the quantity. */
export interface QtyItem {
  name: string;
  amount: string;
  cls?: string;
  qty: number;
  unit: string;
  unitCents?: number;
}

/** REWE and Penny sum the staff discount and any percent discount per tax class (ADR 0014, the two REWE samples). */
export const SUMMED_REWE = /mitarbeiter|\d\s*%/i;

/** `ITEM` of a bon whose every item line ends in a tax class letter. */
export const ITEM_WITH_CLASS = new RegExp(`^(.*\\S)\\s+(${AMOUNT})\\s+([A-D*])$`);
/** A total line `SUMME EUR 13,05`, the REWE and Penny shape. */
export const TOTAL_EUR = new RegExp(`^SUMME\\s+EUR\\s+(${AMOUNT})$`, "i");
/** `ITEM` of a bon that may print the amount without a tax class letter (Kaufland). */
export const ITEM_CLASS_OPTIONAL = new RegExp(`^(.*\\S)\\s+(${AMOUNT})(?:\\s+([A-D*]))?$`);
/** A total line `SUMME 13,05`, with `EUR`, with `€` or with no currency. */
export const TOTAL_ANY = new RegExp(`^SUMME\\s+(?:EUR|€)?\\s*(${AMOUNT})$`, "i");

/** The ways to pay a payment line may start with (after an optional `Geg.`); anything else after the total is no payment. */
export const PAY_LABELS =
  "bar|barzahlung|karte|kartenzahlung|kreditkarte|girocard|ec[ -]?karte|ec[ -]?cash|visa|mastercard|maestro|debit|amex|gutschein|guthaben";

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

/** The row of an item line; a quantity read from the line itself (`shape`) goes onto it, also onto a deposit, as a quantity line under it would. */
function rowOf(name: string, cents: number, cls: string | undefined, q: QtyItem | undefined): ReceiptLine {
  const vat = !cls || cls === "*" ? undefined : cls;
  const amount = DEPOSIT.test(name) ? { depositCents: cents } : { totalCents: cents };
  const qty = q ? { qty: q.qty, unit: q.unit, ...(q.unitCents === undefined ? {} : { unitCents: q.unitCents }) } : {};
  return { name, pack: "", item: "", kind: "", vat, ...amount, ...qty };
}

/** The lines between the start and the total, as rows. A line that is none of the known kinds is skipped (an address, a heading). */
function rowsOf(
  lines: string[],
  o: Pick<BillOptions, "item" | "summed" | "attach" | "shape" | "skip" | "skipAlways">,
): ReceiptLine[] {
  const { item, summed, attach, shape, skip, skipAlways } = o;
  const rows: ReceiptLine[] = [];
  let last: ReceiptLine | undefined;
  let discountable = false;
  // The line above when it was read as nothing (a name without an amount may stand there); a line read as a row or a quantity is never a name.
  let unread: string | undefined;
  for (const line of lines) {
    const t = line.trim();
    const before = unread;
    unread = undefined;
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
    const q = shape?.(t, before);
    const m = q ? ([t, q.name, q.amount, q.cls] as const) : item.exec(t);
    const cents = m ? parseCents(m[2]) : undefined;
    if (!m || cents === undefined) {
      unread = t;
      continue;
    }
    // The words of a name come as separate text items of a PDF and are joined with a run of spaces: one space is stored.
    const name = m[1].trim().replace(/\s+/g, " ");
    const deposit = DEPOSIT.test(name);
    // A line that only looks like an item: a card or coupon number (a long run of digits is never printed into a note) or, with no tax class
    // letter to vouch for it, a 0,00 line (a bonus or card line before the total).
    if (
      /\d{8,}/.test(name) ||
      skipAlways?.test(name) ||
      (cents >= 0 && skip?.test(name)) ||
      (cents === 0 && !m[3] && !deposit)
    )
      continue;
    if (cents < 0 && last && discountable && !deposit && !summed?.test(name) && (!attach || attach(name))) {
      // A discount directly below an item belongs to it: the line total is the printed amount less the discount.
      last.discountCents = (last.discountCents ?? 0) + cents;
      last.totalCents = (last.totalCents ?? 0) + cents;
      last.kind = "offer";
      continue;
    }
    const row = rowOf(name, cents, m[3], q);
    rows.push(row);
    // A deposit takes the quantity line under it (`6 x 0,25`) but no discount; a negative row of the bon's own (a staff or coupon line) takes nothing.
    last = cents < 0 && !deposit ? undefined : row;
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

const TWO_AMOUNTS = new RegExp(`${AMOUNT}\\s+${AMOUNT}`);

/** The index of the total line that was paid: the last total line that follows the first one with nothing but item-like lines between, up to the first payment line. */
function settledTotal(lines: string[], first: number, o: Pick<BillOptions, "total" | "item" | "paid">): number {
  let at = first;
  for (let i = first + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if ((o.paid ?? PAID).test(t) || TWO_AMOUNTS.test(t)) break;
    if (o.total.test(t)) at = i;
    else if (!o.item.test(t)) break;
  }
  return at;
}

/** Reads a bon of the common shape from its lines; the reason when the lines are not this chain's layout. */
export function readBill(lines: string[], o: BillOptions): ReadResult {
  if (!lines.length) return { ok: false, reason: "empty" };
  const chain = o.chainOf(o.headOf ? o.headOf(lines) : lines.slice(0, 6).join(" "));
  if (chain === undefined) return { ok: false, reason: "layout" };
  const first = lines.findIndex((l) => o.total.test(l.trim()));
  if (first < 0) return { ok: false, reason: "total" };
  const at = o.settle ? settledTotal(lines, first, o) : first;
  const total = parseCents(o.total.exec(lines[at].trim())![1]);
  const rows = rowsOf(lines.slice(0, at), o);
  const after = lines.slice(at + 1);
  const { date, time } = billDate(o.dateAnywhere ? lines : after, !!o.looseDate);
  if (!rows.length) return { ok: false, reason: "lines" };
  if (total === undefined || (!date && !o.optionalDate)) return { ok: false, reason: "layout" };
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
    date: date ?? "",
    ...(time ? { time } : {}),
    totalCents: total,
    payment,
    lines: rows,
    vatTable: vatTable(after),
    parser: o.parser,
  };
  return { ok: true, receipt };
}
