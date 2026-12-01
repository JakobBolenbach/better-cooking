// Writing the Stores note (issue #238, ADR 0012): the changes the "Stores & prices" page makes. The plugin owns only the `- Place:` and
// `- Distance:` lines of a store section, the section heading it creates, and the rows of the price book table; every other line
// (tips, text, other tables) stays byte for byte. A row or line is found again by its exact text (`raw`, `nth`), so a change of a
// note that moved on does nothing instead of changing the wrong line. All typed text is defused like imported text, pipes in cells
// are escaped, dates are written as YYYY-MM-DD. Pure, no Obsidian. Tested in tests/storesEdit.test.ts.

import { parseDateInput } from "./dates";
import { withEndings } from "./lineEndings";
import { oneLine, unescapeLead } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { parseAmount } from "./shopAmount";
import { foldName } from "./shopPrices";
import {
  COLUMNS,
  HEADERS,
  LABELS,
  PRICE_HEADING,
  PRICE_HEADINGS,
  cellText,
  formatDate,
  formatKm,
  formatMoney,
  formatSource,
  joinRow,
  parseKm,
  parseMoney,
  readCell,
  readLabel,
  splitRow,
} from "./storesCells";
import type { Column, PriceFields } from "./storesCells";
import { SECTION, cleanStoreName, fieldsOf, fenced, linesOf, locateTable, sectionsOf, storeId } from "./storesNote";
import type { Table } from "./storesNote";

export type StoresEdit =
  /** Adds a store, or changes the one named `was` (rename, place, distance); an empty place or no km removes that line. */
  | { kind: "saveStore"; name: string; place?: string; km?: number; was?: string }
  /** Removes the store's price rows and its section; lines of the user in the section stay (with the heading). */
  | { kind: "removeStore"; name: string }
  | { kind: "addPrice"; fields: PriceFields }
  | { kind: "editPrice"; raw: string; nth: number; fields: PriceFields }
  | { kind: "removePrice"; raw: string; nth: number };

export type PriceProblem = "store" | "item" | "price" | "from" | "until" | "seen";

/** What is wrong with the fields of a price row, in the order of the columns; empty: the row can be written. Dates may be empty. */
export function priceProblems(f: PriceFields): PriceProblem[] {
  const bad: PriceProblem[] = [];
  if (!cleanStoreName(f.store)) bad.push("store");
  if (!oneLine(f.item)) bad.push("item");
  if (parseMoney(f.price) === undefined) bad.push("price");
  for (const c of ["from", "until", "seen"] as const) if (f[c].trim() && !parseDateInput(f[c])) bad.push(c);
  return bad;
}

/** An amount that cannot be priced by the planner ("Dose 400 g"): only a hint, the row is written. */
export const amountUnreadable = (amount: string): boolean => !!amount.trim() && !parseAmount(amount.trim());

type Lines = string[];

/** The text of the section name as a heading: defused, the protective backslash of the start taken off again. */
const headingText = (s: string): string => cleanStoreName(unescapeLead(cellText(s)));

// ---------------------------------------------------------------- price rows

/** Cells of a row in the order of the table's header; columns the table does not have are dropped. */
function cellsFor(f: PriceFields, table: Table, width: number, lang: NoteLang, old?: string[]): string[] {
  const price = parseMoney(f.price);
  const value: Record<Column, string> = {
    store: cellText(cleanStoreName(f.store)),
    item: cellText(oneLine(f.item)),
    brand: cellText(oneLine(f.brand)),
    price: price === undefined ? oneLine(f.price) : formatMoney(price, lang),
    amount: cellText(oneLine(f.amount)),
    from: cellText(formatDate(f.from)),
    until: cellText(formatDate(f.until)),
    seen: cellText(formatDate(f.seen)),
    source: formatSource(f.source, f.appOnly, lang),
  };
  const cells = Array.from({ length: width }, (_, n) => old?.[n] ?? "");
  for (const c of COLUMNS) if (table.cols[c] !== undefined) cells[table.cols[c]] = value[c];
  return cells;
}

const tableWidth = (lines: Lines, t: Table): number => splitRow(lines[t.header]).length;

/** The cells of `old` that did not change are kept as they are (an own spelling of a date, a price with a currency sign). */
function mergeRow(lines: Lines, t: Table, i: number, f: PriceFields, lang: NoteLang): string {
  const old = splitRow(lines[i]);
  const fresh = cellsFor(f, t, tableWidth(lines, t), lang, old);
  const before = cellsFor(fieldsOf(old, t.cols), t, tableWidth(lines, t), lang, old);
  return joinRow(fresh.map((c, n) => (c === before[n] ? (old[n] ?? "") : c)));
}

/** The line of the nth identical `raw` inside the table body; -1 if the note has moved on. */
function findRow(lines: Lines, t: Table, raw: string, nth: number): number {
  let seen = 0;
  for (let i = t.first; i <= t.last; i++) if (lines[i] === raw && seen++ === nth) return i;
  return -1;
}

function addRow(lines: Lines, f: PriceFields, lang: NoteLang) {
  const table = locateTable(lines, fenced(lines));
  if (table) {
    lines.splice(table.last + 1, 0, joinRow(cellsFor(f, table, tableWidth(lines, table), lang)));
    return;
  }
  const head = COLUMNS.map((c) => HEADERS[lang][c]);
  const own: Table = { header: 0, first: 2, last: 2, cols: Object.fromEntries(COLUMNS.map((c, n) => [c, n])) };
  const row = joinRow(cellsFor(f, own, head.length, lang));
  insertBlock(lines, [`## ${PRICE_HEADING[lang]}`, "", joinRow(head), joinRow(head.map(() => "---")), row]);
}

/**
 * Puts a block of lines before line `at` (an empty line after it), or at the end of the note without `at` (before a trailing line
 * end, which stays); one empty line separates it from the text before. Returns the index of its first line.
 */
function insertBlock(lines: Lines, block: string[], at?: number): number {
  let pos = at ?? lines.length;
  if (at === undefined && lines[pos - 1] === "") pos--;
  const gap = pos > 0 && lines[pos - 1].trim() ? [""] : [];
  lines.splice(pos, 0, ...gap, ...block, ...(at === undefined ? [] : [""]));
  return pos + gap.length;
}

// ---------------------------------------------------------------- stores

const OWNED = (l: string) => {
  const k = readLabel(l)?.kind;
  return k === "place" || k === "distance";
};

/** Rewrites the store column of the rows of store `from` to `to`. */
function renameRows(lines: Lines, from: string, to: string) {
  const table = locateTable(lines, fenced(lines));
  if (!table || table.cols.store === undefined) return;
  for (let i = table.first; i <= table.last; i++) {
    const cells = splitRow(lines[i]);
    if (storeId(readCell(cells[table.cols.store] ?? "")) !== from) continue;
    cells[table.cols.store] = cellText(to);
    lines[i] = joinRow(cells);
  }
}

/** Sets, changes or removes (`text` undefined) the first owned line of a kind in a section; a line that already says it is left alone. */
function setLine(
  lines: Lines,
  start: number,
  kind: "place" | "distance",
  text: string | undefined,
  same: (v: string) => boolean,
) {
  const end = sectionEnd(lines, start);
  const at = lines.findIndex((l, i) => i > start && i <= end && readLabel(l)?.kind === kind);
  if (at >= 0) {
    if (text === undefined) lines.splice(at, 1);
    else if (!same(readLabel(lines[at])!.value)) lines[at] = text;
  } else if (text !== undefined) {
    const place =
      kind === "distance" ? lines.findIndex((l, i) => i > start && i <= end && readLabel(l)?.kind === "place") : -1;
    lines.splice((place >= 0 ? place : start) + 1, 0, text);
  }
}

function sectionEnd(lines: Lines, start: number): number {
  const skip = fenced(lines);
  let i = start + 1;
  while (i < lines.length && (skip[i] || !SECTION.test(lines[i]))) i++;
  return i - 1;
}

function saveStore(lines: Lines, e: Extract<StoresEdit, { kind: "saveStore" }>, lang: NoteLang) {
  const name = headingText(e.name);
  if (!name) return;
  const skip = fenced(lines);
  const spans = sectionsOf(lines, skip).filter((s) => !PRICE_HEADINGS.includes(foldName(s.name)));
  const oldId = storeId(e.was ?? e.name);
  const mine = spans.find((s) => storeId(s.name) === oldId);
  const clash = spans.some((s) => s !== mine && storeId(s.name) === storeId(name));
  if (clash) return;
  let start: number;
  if (mine) {
    start = mine.start;
    if (cleanStoreName(SECTION.exec(lines[start])![1]) !== name) lines[start] = `## ${name}`;
  } else {
    const price = sectionsOf(lines, skip).find((s) => PRICE_HEADINGS.includes(foldName(s.name)));
    start = insertBlock(lines, [`## ${name}`], price?.start);
  }
  if (oldId !== storeId(name) && e.was !== undefined) renameRows(lines, oldId, name);
  const place = oneLine(e.place);
  const written = (label: string, v: string) => `- ${label}: ${v}`;
  setLine(lines, start, "place", place ? written(LABELS[lang].place, cellText(place)) : undefined, (v) => v === place);
  const km = e.km !== undefined && Number.isFinite(e.km) && e.km >= 0 ? e.km : undefined;
  const dist = km === undefined ? undefined : written(LABELS[lang].distance, formatKm(km, lang));
  setLine(lines, start, "distance", dist, (v) => parseKm(v) === km);
}

function removeStore(lines: Lines, name: string) {
  const id = storeId(name);
  const table = locateTable(lines, fenced(lines));
  if (table && table.cols.store !== undefined)
    for (let i = table.last; i >= table.first; i--)
      if (storeId(readCell(splitRow(lines[i])[table.cols.store] ?? "")) === id) lines.splice(i, 1);
  const skip = fenced(lines);
  const span = sectionsOf(lines, skip).find(
    (s) => storeId(s.name) === id && !PRICE_HEADINGS.includes(foldName(s.name)),
  );
  if (!span) return;
  const tbl = locateTable(lines, skip);
  const inTable = (i: number) => !!tbl && i >= tbl.header && i <= tbl.last;
  for (let i = span.end; i > span.start; i--) if (!inTable(i) && OWNED(lines[i])) lines.splice(i, 1);
  const end = sectionEnd(lines, span.start);
  const rest = lines.slice(span.start + 1, end + 1).some((l) => l.trim());
  if (!rest) lines.splice(span.start, end - span.start + 1);
}

/** Applies one change of the page to the text of the note; the same text when nothing changed. `lang` is the note language. */
export function applyStoresEdit(text: string, edit: StoresEdit, lang: NoteLang): string {
  const lines = linesOf(text);
  const before = lines.join("\n");
  if (edit.kind === "saveStore") saveStore(lines, edit, lang);
  else if (edit.kind === "removeStore") removeStore(lines, edit.name);
  else if (edit.kind === "addPrice") {
    if (!priceProblems(edit.fields).length) addRow(lines, edit.fields, lang);
  } else {
    const table = locateTable(lines, fenced(lines));
    const at = table ? findRow(lines, table, edit.raw, edit.nth) : -1;
    if (table && at >= 0) {
      if (edit.kind === "removePrice") lines.splice(at, 1);
      else if (!priceProblems(edit.fields).length) lines[at] = mergeRow(lines, table, at, edit.fields, lang);
    }
  }
  const next = lines.join("\n");
  return next === before ? text : withEndings(text, next);
}
