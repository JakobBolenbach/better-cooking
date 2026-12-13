// The price of one item over time (ADR 0014 "History view", part 10): the lines of the receipt notes of the history, grouped by item. A group is the
// item key the price book feed uses (`ingredientKey` of the `Item` cell); a line with no item is grouped by its printed name. Per item the purchases,
// newest first, each with its unit price where the line says a quantity or a pack size, and a short summary. Unit prices are compared within one base
// unit only (kg, l, piece), never across. Pure, no Obsidian: the receipts are the ones src/receiptHistory.ts counts (EUR only, a receipt in two places
// once, unreadable and foreign notes left out). Tested in tests/receiptItems.test.ts.
import { ingredientKey } from "./ingredientKey";
import { oneLine } from "./lineEscape";
import { normalize } from "./ingredientWords";
import { newestFirst, type HistoryReceipt } from "./receiptHistory";
import type { LineKind, ReceiptLine } from "./receipts/types";
import { countUnit, parseAmount } from "./shopAmount";
import { baseUnit } from "./units";

/** What a unit price is per: a kilogram, a litre or a piece. */
export type PerUnit = "kg" | "l" | "piece";

export interface UnitPrice {
  /** Whole cents per kilogram, per litre or per piece. */
  cents: number;
  per: PerUnit;
}

/** One line of one receipt that is an item (no deposit row, no discount row). */
export interface ItemPurchase {
  /** The receipt note. */
  path: string;
  /** YYYY-MM-DD. */
  date: string;
  time?: string;
  /** The chain as written in the note. */
  chain: string;
  /** The name as printed. */
  name: string;
  qty?: number;
  unit?: string;
  /** The pack size the user kept ("1 l"), "" when none. */
  pack: string;
  /** What was paid for the line (the printed amount less the discount that belongs to it), cents; 0 for a line without a usable price. */
  totalCents: number;
  unitPrice?: UnitPrice;
  kind: LineKind;
}

/** A unit price with where and when it was paid. */
export interface PricePoint extends UnitPrice {
  date: string;
  chain: string;
  kind: LineKind;
}

export interface ItemSummary {
  count: number;
  /** The base unit the prices below are in: the one most purchases have a unit price in (the newest on a tie); undefined without any. */
  per?: PerUnit;
  /** The newest unit price in `per`. */
  last?: PricePoint;
  lowest?: PricePoint;
  highest?: PricePoint;
}

export interface HistoryItem {
  /** The group: the item key, or the printed name of a line with no item. */
  key: string;
  /** What the item is called: the `Item` cell of its newest line, else the printed name. */
  name: string;
  /** Newest first. */
  purchases: ItemPurchase[];
  /** What the search looks in, folded once: the name and the printed names of the purchases. */
  search: string;
  summary: ItemSummary;
}

const WEIGHED_OR_FILLED = new Set(["g", "ml"]);
const PER: Record<string, PerUnit> = { g: "kg", ml: "l" };

/** Cents for one base unit's thousand (per kg from grams), rounded. */
const perThousand = (totalCents: number, amount: number): number => Math.round((totalCents / amount) * 1000);

/**
 * The unit price of a line: per kg or l for a weighed or filled line (the line's own unit, else the pack size), per piece for a counted one. Undefined
 * when the line has no price, or its quantity and pack say nothing that can be priced against.
 */
export function unitPriceOf(l: ReceiptLine): UnitPrice | undefined {
  const total = l.totalCents;
  if (total === undefined || total <= 0) return undefined;
  const qty = l.qty !== undefined && l.qty > 0 ? l.qty : undefined;
  // The line total is net of the discount of the line, the printed unit price is not: with a discount the price is computed from the total.
  const printed =
    l.discountCents === undefined && l.unitCents !== undefined && l.unitCents > 0 ? l.unitCents : undefined;
  const [lineBase, lineFactor] = baseUnit(countUnit(l.unit));
  if (qty && WEIGHED_OR_FILLED.has(lineBase)) {
    const per = PER[lineBase];
    // The printed price per kg is exact; the line total is rounded to the cent.
    if (lineFactor === 1000 && printed !== undefined) return { cents: printed, per };
    return { cents: perThousand(total, qty * lineFactor), per };
  }
  const pack = l.pack.trim() ? parseAmount(l.pack) : null;
  if (pack && !pack.loose && !pack.perPiece) {
    const [packBase, packFactor] = baseUnit(pack.unit);
    const packs = qty ?? 1;
    if (WEIGHED_OR_FILLED.has(packBase))
      return { cents: perThousand(total, packs * pack.size * packFactor), per: PER[packBase] };
    // "6": a pack of six pieces.
    if (!pack.unit) return { cents: Math.round(total / (packs * pack.size)), per: "piece" };
  }
  // A quantity that is not a count of pieces (a unit we do not know) cannot be priced.
  if (l.unit && countUnit(l.unit)) return undefined;
  // Also a pack the reader cannot divide ("6 x 1,5 l"): the price of the whole pack, per piece (a pack is one piece; its content is not guessed).
  return { cents: printed ?? Math.round(total / (qty ?? 1)), per: "piece" };
}

/** A line of a receipt that is an item: no deposit row (it has no amount), no discount row of no line (it is negative). */
const isItem = (l: ReceiptLine): boolean => !!l.name && l.totalCents !== undefined && l.totalCents >= 0;

/** The group of a line: its item key, or its printed name (folded, behind a tilde that no key starts with) when it has none. */
function keyOf(l: ReceiptLine): string {
  const item = oneLine(l.item);
  const key = item ? ingredientKey(item) : "";
  return key || `~${oneLine(l.name).toLowerCase()}`;
}

function purchaseOf(r: HistoryReceipt, l: ReceiptLine): ItemPurchase {
  const unitPrice = unitPriceOf(l);
  return {
    path: r.path,
    date: r.date,
    ...(r.time ? { time: r.time } : {}),
    chain: r.chain,
    name: l.name,
    ...(l.qty !== undefined ? { qty: l.qty } : {}),
    ...(l.unit ? { unit: l.unit } : {}),
    pack: l.pack,
    totalCents: l.totalCents ?? 0,
    ...(unitPrice ? { unitPrice } : {}),
    kind: l.kind,
  };
}

/** The summary of purchases, newest first. Lines without a usable price are counted but give no price. */
export function summaryOf(purchases: readonly ItemPurchase[]): ItemSummary {
  const priced = purchases.flatMap((p) =>
    p.unitPrice ? [{ ...p.unitPrice, date: p.date, chain: p.chain, kind: p.kind }] : [],
  );
  const counts = new Map<PerUnit, number>();
  for (const p of priced) counts.set(p.per, (counts.get(p.per) ?? 0) + 1);
  // Most purchases first; on a tie the unit of the newest priced purchase (the list is newest first, and sort is stable).
  const per = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))[0];
  if (!per) return { count: purchases.length };
  const same = priced.filter((p) => p.per === per);
  // The cheapest and dearest; on a tie the newer one (earlier in the list).
  const lowest = same.reduce((m, p) => (p.cents < m.cents ? p : m));
  const highest = same.reduce((m, p) => (p.cents > m.cents ? p : m));
  return { count: purchases.length, per, last: same[0], lowest, highest };
}

function itemOf(key: string, rows: { p: ItemPurchase; item: string }[]): HistoryItem {
  rows.sort((a, b) => newestFirst(a.p, b.p));
  const purchases = rows.map((r) => r.p);
  // The newest line that has an `Item` cell names the item; else the printed name of the newest line.
  const name = rows.find((r) => r.item)?.item || purchases[0].name;
  const search = normalize([name, ...new Set(purchases.map((p) => p.name))].join("\n"));
  return { key, name, purchases, search, summary: summaryOf(purchases) };
}

/** The items of the receipts, most purchases first (then by name). */
export function itemsOf(receipts: readonly HistoryReceipt[]): HistoryItem[] {
  const groups = new Map<string, { p: ItemPurchase; item: string }[]>();
  for (const r of receipts)
    for (const l of (r.lines ?? []).filter(isItem)) {
      const key = keyOf(l);
      const rows = groups.get(key) ?? [];
      rows.push({ p: purchaseOf(r, l), item: oneLine(l.item) });
      groups.set(key, rows);
    }
  return [...groups]
    .map(([key, rows]) => itemOf(key, rows))
    .sort((a, b) => b.purchases.length - a.purchases.length || a.name.localeCompare(b.name));
}

/** The items bought in one year, with the purchases and the summary of that year alone. */
export function itemsOfYear(items: readonly HistoryItem[], year: number): HistoryItem[] {
  const mine = String(year);
  return items
    .flatMap((i) => {
      const purchases = i.purchases.filter((p) => p.date.startsWith(mine));
      return purchases.length ? [{ ...i, purchases, summary: summaryOf(purchases) }] : [];
    })
    .sort((a, b) => b.purchases.length - a.purchases.length || a.name.localeCompare(b.name));
}

/** The items whose name, or a printed name of a purchase, holds every word of the search (case and accents ignored, "ß" as "ss"). */
export function searchItems(items: readonly HistoryItem[], query: string): HistoryItem[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return words.length ? items.filter((i) => words.every((w) => i.search.includes(w))) : [...items];
}
