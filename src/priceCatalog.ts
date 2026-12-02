// The fetched-prices note of one store (issue #238, ADR 0012 "Amended 01.12.2026: fetched prices", Storage): the plugin-owned note in the
// subfolder `Preise/` / `Prices/` next to the Stores note. Front matter (src/priceCatalogHeader.ts: chain, market, region, fetch time, offer
// week, last attempt, the row baseline, source addresses, parser version, remembered misses, row counts), a section of offers and a section
// of regular prices (Kind `regular`, or `earlier` for a struck-through "statt" price), both as one Markdown table, and a banner line saying
// that changes in the note are overwritten. This module reads the format; src/priceCatalogWrite.ts writes it (no vault, no network, no clock).
//
// Reading checks the invariants of the ADR on every read: a note with its marker, a valid front matter, exactly one offers section and one
// regular section each with one table, every row valid (one cell per header cell, every value in its exact form), every Id unique in the
// note, the row counts of the front matter, every offer overlapping the offer week (or the preview week) of the front matter, at most 1500
// rows. A note that breaks one is **unreadable** (`ok: false` with the problem) and is treated as missing by the plan; `salvageRegular`
// gives the regular rows that are valid on their own, which the next fetch keeps (offers are fetched anew). Texts are cut and made one
// line, numbers and dates have one form (src/priceCatalogCells.ts). Tested in tests/priceCatalog.test.ts.

import { fenced, linesOf, sectionsOf, type Span } from "./noteSections";
import { foldName } from "./shopPrices";
import { isRow, isSeparator, splitRow } from "./storesCells";
import { frontMatter, marked, optional, readHeader, type CatalogHeader, type DayRange } from "./priceCatalogHeader";
import {
  MAX_BRAND,
  MAX_PRODUCT,
  MAX_ROWS,
  MAX_UNIT_PRICE,
  OFFERS_HEADINGS,
  OFFER_REQUIRED,
  REGULAR_HEADINGS,
  REGULAR_REQUIRED,
  offerColumnOf,
  readAmountCell,
  readDay,
  readDeposit,
  readId,
  readKind,
  readPage,
  readPrice,
  readText,
  regularColumnOf,
  type OfferColumn,
  type RegularColumn,
  type RegularKind,
} from "./priceCatalogCells";

export type { CatalogHeader, DayRange } from "./priceCatalogHeader";
export type { FetchResult, RegularKind } from "./priceCatalogCells";
export { FOLDER_NAMES, MAX_ROWS } from "./priceCatalogCells";

export interface OfferRow {
  product: string;
  brand: string;
  /** EUR for `amount`; empty when the offer is for the app only. At least one of `price` and `appPrice` is set. */
  price?: number;
  appPrice?: number;
  /** The Amount column's forms ("500 g", "per kg"); empty: not known. */
  amount: string;
  /** The retailer's own unit price text, for the reader; not used. */
  unitPrice: string;
  /** Shown, never compared. */
  deposit?: number;
  from: string;
  until: string;
  id: string;
}

export interface RegularRow {
  product: string;
  brand: string;
  price: number;
  amount: string;
  unitPrice: string;
  deposit?: number;
  /** The day the price was seen. */
  seen: string;
  /** `regular`: the page shows it as the normal price; `earlier`: a struck-through "statt" price of an offer. */
  kind: RegularKind;
  id: string;
  /** The product page's path on the chain's host; empty for `earlier` rows and for a price that has no page. */
  page: string;
}

export interface PriceCatalog {
  header: CatalogHeader;
  offers: OfferRow[];
  regular: RegularRow[];
}

/** Why a note is unreadable: not even a front matter (`format`), another note (`foreign`, no marker), or the first invariant it breaks. */
export type CatalogProblem =
  "format" | "foreign" | "header" | "sections" | "table" | "row" | "ids" | "counts" | "week" | "size";
export type CatalogRead = { ok: true; catalog: PriceCatalog } | { ok: false; problem: CatalogProblem };

// ---------------------------------------------------------------- rows

export type Cells<C extends string> = (c: C) => string;

/** A price cell: undefined when empty, null when not a price. */
function priceCell(t: string): number | undefined | null {
  return t ? (readPrice(t) ?? null) : undefined;
}

function depositCell(t: string): number | undefined | null {
  return t ? (readDeposit(t) ?? null) : undefined;
}

export function readOffer(cell: Cells<OfferColumn>): OfferRow | null {
  const price = priceCell(cell("price"));
  const appPrice = priceCell(cell("appPrice"));
  const deposit = depositCell(cell("deposit"));
  const amount = readAmountCell(cell("amount"));
  const from = readDay(cell("from"));
  const until = readDay(cell("until"));
  const id = readId(cell("id"));
  const product = readText(cell("product"), MAX_PRODUCT);
  if (!product || !id || !from || !until || from > until || amount === undefined) return null;
  if (price === null || appPrice === null || deposit === null) return null;
  if (price === undefined && appPrice === undefined) return null;
  return {
    product,
    brand: readText(cell("brand"), MAX_BRAND),
    ...optional("price", price),
    ...optional("appPrice", appPrice),
    amount,
    unitPrice: readText(cell("unitPrice"), MAX_UNIT_PRICE),
    ...optional("deposit", deposit),
    from,
    until,
    id,
  };
}

export function readRegular(cell: Cells<RegularColumn>): RegularRow | null {
  const price = readPrice(cell("price"));
  const deposit = depositCell(cell("deposit"));
  const amount = readAmountCell(cell("amount"));
  const seen = readDay(cell("seen"));
  const kind = readKind(cell("kind"));
  const id = readId(cell("id"));
  const page = readPage(cell("page"));
  const product = readText(cell("product"), MAX_PRODUCT);
  if (!product || price === undefined || !seen || !kind || !id || page === undefined || amount === undefined)
    return null;
  // An "earlier" price has no product page of its own: it is a price of an offer.
  if (deposit === null || (kind === "earlier" && page !== "")) return null;
  return {
    product,
    brand: readText(cell("brand"), MAX_BRAND),
    price,
    amount,
    unitPrice: readText(cell("unitPrice"), MAX_UNIT_PRICE),
    ...optional("deposit", deposit),
    seen,
    kind,
    id,
    page,
  };
}

interface Located<C extends string> {
  cols: Partial<Record<C, number>>;
  width: number;
  /** The cells of every body row that is not empty. */
  rows: string[][];
}

/** The tables of a section that have every required column: exactly one is the table of the section. */
function tableOf<C extends string>(
  lines: string[],
  skip: boolean[],
  span: Span,
  lookup: (cell: string) => C | undefined,
  required: readonly C[],
): Located<C> | null {
  const found: Located<C>[] = [];
  for (let i = span.start + 1; i < span.end; i++) {
    if (skip[i] || !isRow(lines[i]) || skip[i + 1] || !isSeparator(lines[i + 1])) continue;
    const head = splitRow(lines[i]);
    const cols: Partial<Record<C, number>> = {};
    head.forEach((c, n) => {
      const col = lookup(c);
      if (col && cols[col] === undefined) cols[col] = n;
    });
    let last = i + 1;
    while (last + 1 <= span.end && !skip[last + 1] && isRow(lines[last + 1])) last++;
    if (required.every((c) => cols[c] !== undefined)) {
      const rows = lines.slice(i + 2, last + 1).map(splitRow);
      found.push({ cols, width: head.length, rows: rows.filter((r) => r.some((c) => c)) });
    }
    i = last;
  }
  return found.length === 1 ? found[0] : null;
}

/** The rows of a table; `null` among them marks the invalid ones. */
function readRows<C extends string, R>(t: Located<C>, read: (cell: Cells<C>) => R | null): (R | null)[] {
  return t.rows.map((cells) => {
    if (cells.length !== t.width) return null;
    return read((c) => {
      const at = t.cols[c];
      return at === undefined ? "" : (cells[at] ?? "").trim();
    });
  });
}

export const overlaps = (a: DayRange, b: DayRange): boolean => a.from <= b.until && b.from <= a.until;

/** The section of one of the two kinds: exactly one heading of that name (either language), else none. */
function sectionFor(lines: string[], skip: boolean[], names: readonly string[]): Span | null {
  const found = sectionsOf(lines, skip).filter((s) => names.includes(foldName(s.name)));
  return found.length === 1 ? found[0] : null;
}

/** Reads the note. The result says why a note is unreadable (see the head); a missing note is the caller's `missing`. */
export function parseCatalog(text: string): CatalogRead {
  const lines = linesOf(text);
  const fm = frontMatter(lines);
  if (!fm) return { ok: false, problem: "format" };
  if (!marked(fm.fm)) return { ok: false, problem: "foreign" };
  const head = readHeader(fm.fm);
  if (!head) return { ok: false, problem: "header" };
  const skip = fenced(lines);
  const offersAt = sectionFor(lines, skip, OFFERS_HEADINGS);
  const regularAt = sectionFor(lines, skip, REGULAR_HEADINGS);
  if (!offersAt || !regularAt) return { ok: false, problem: "sections" };
  const offerTable = tableOf(lines, skip, offersAt, offerColumnOf, OFFER_REQUIRED);
  const regularTable = tableOf(lines, skip, regularAt, regularColumnOf, REGULAR_REQUIRED);
  if (!offerTable || !regularTable) return { ok: false, problem: "table" };
  const offers = readRows(offerTable, readOffer);
  const regular = readRows(regularTable, readRegular);
  if (offers.includes(null) || regular.includes(null)) return { ok: false, problem: "row" };
  const o = offers as OfferRow[];
  const r = regular as RegularRow[];
  const ids = new Set([...o, ...r].map((x) => x.id));
  if (ids.size !== o.length + r.length) return { ok: false, problem: "ids" };
  if (o.length !== head.offers || r.length !== head.regular) return { ok: false, problem: "counts" };
  if (o.length + r.length > MAX_ROWS) return { ok: false, problem: "size" };
  const windows = [head.header.week, head.header.preview].filter((w): w is DayRange => !!w);
  if (o.some((x) => !windows.some((w) => overlaps(w, x)))) return { ok: false, problem: "week" };
  return { ok: true, catalog: { header: head.header, offers: o, regular: r } };
}

/**
 * A note with our marker in its front matter, even when the rest of the front matter is broken (a doubled key, a sync merge): the plugin
 * may rewrite it. Another note must never be overwritten.
 */
export function isCatalogText(text: string): boolean {
  const lines = linesOf(text);
  if (lines[0]?.trim() !== "---") return false;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  return lines.slice(1, end < 0 ? 40 : end).some((l) => /^better-cooking:\s*"?fetched-prices"?\s*$/.test(l));
}

/** Of regular rows, one per Id: the newest Seen wins, on a tie the later row. */
export function newestById(rows: readonly RegularRow[]): RegularRow[] {
  const best = new Map<string, RegularRow>();
  for (const r of rows) {
    const old = best.get(r.id);
    if (!old || r.seen >= old.seen) best.set(r.id, r);
  }
  return [...best.values()];
}

/**
 * What the next fetch keeps of an unreadable note: every regular row that is valid on its own (all its cells valid, Kind `regular` or
 * `earlier`), one per Id with the newest Seen. Nothing when the note is not ours or its regular section cannot be read at all.
 */
export function salvageRegular(text: string): RegularRow[] {
  const lines = linesOf(text);
  const fm = frontMatter(lines);
  if (!fm || !marked(fm.fm)) return [];
  const skip = fenced(lines);
  const span = sectionFor(lines, skip, REGULAR_HEADINGS);
  const found = span && tableOf(lines, skip, span, regularColumnOf, REGULAR_REQUIRED);
  if (!found) return [];
  return newestById(readRows(found, readRegular).filter((r): r is RegularRow => r !== null));
}
