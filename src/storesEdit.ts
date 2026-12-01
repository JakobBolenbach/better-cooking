// Writing the Stores note (issue #238, ADR 0012): the changes the "Stores & prices" page makes. The plugin owns only the `- Place:` and
// `- Distance:` lines of a store section, the section heading it creates, and the rows of the price book table (and the columns it appends
// when a row needs one the table lacks); every other line (tips, text, other tables) stays byte for byte. A row, a store or a value is
// found again by what the page saw (`raw`, `nth`, the old values): when the note moved on, nothing is written and the result says why
// (`notFound`, `clash`) instead of changing the wrong thing. All typed text is defused like imported text, pipes in cells are escaped,
// dates are written as YYYY-MM-DD. The language written is the one the note already has (headers, labels, title), the device's only for
// a note that shows none. Pure, no Obsidian. Tested in tests/storesEdit.test.ts.

import { parseDateInput } from "./dates";
import { withEndings } from "./lineEndings";
import { oneLine, unescapeLead } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { parseAmount } from "./shopAmount";
import { foldName } from "./shopPrices";
import { SECTION, cleanStoreName } from "./shopping";
import {
  COLUMNS,
  HEADERS,
  LABELS,
  PRICE_HEADING,
  PRICE_HEADINGS,
  cellText,
  detectNoteLang,
  formatDate,
  formatKm,
  formatMoney,
  formatSource,
  joinRow,
  parseMoney,
  readCell,
  readLabel,
  splitRow,
} from "./storesCells";
import type { Column, PriceFields } from "./storesCells";
import { sectionEnd } from "./noteSections";
import {
  fenced,
  fieldsOf,
  linesOf,
  locateTable,
  parseStoresNote,
  storeId,
  storeSections as sectionsOf,
} from "./storesNote";
import type { Table } from "./storesNote";

/** A value the page changes: what it saw (`from`) and what it wants (`to`). The write only happens when the note still says `from`. */
export interface Change<T> {
  from: T;
  to: T;
}

export type StoresEdit =
  /** Adds a store (no `was`) or changes the one named `was`; only the fields given are changed, an empty place or no km removes that line. */
  | { kind: "saveStore"; name: string; was?: string; place?: Change<string>; km?: Change<number | undefined> }
  /** Removes the store's price rows and its section; lines of the user in the section stay (with the heading). */
  | { kind: "removeStore"; name: string }
  | { kind: "addPrice"; fields: PriceFields }
  | { kind: "editPrice"; raw: string; nth: number; fields: PriceFields }
  | { kind: "removePrice"; raw: string; nth: number };

/** written; noop (nothing to change, or refused for an invalid value); notFound (the row or store is not in the note any more); clash (a value or name is not what the page saw). */
export type EditReason = "written" | "noop" | "notFound" | "clash";
export interface EditResult {
  text: string;
  reason: EditReason;
}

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

/** A name the page may not give a store: the heading of the price book. */
export const reservedStoreName = (name: string): boolean => PRICE_HEADINGS.includes(foldName(cleanStoreName(name)));

/** An amount that cannot be priced by the planner ("Dose 400 g"): only a hint, the row is written. */
export const amountUnreadable = (amount: string): boolean => !!amount.trim() && !parseAmount(amount.trim());

type Lines = string[];

/** The text of the section name as a heading: defused, the protective backslash of the start taken off again. */
const headingText = (s: string): string => cleanStoreName(unescapeLead(cellText(s)));

// ---------------------------------------------------------------- price rows

/** The cells of a row in the order of the table's header; columns the table does not have are dropped (`ensureColumns` adds them first). */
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

/** A cell added to the end of a table line as it is written (the line itself stays as it was). */
const appendCell = (line: string, text: string): string =>
  /[^\\]\|\s*$/.test(line) || /^\s*\|\s*$/.test(line) ? `${line.trimEnd()} ${text} |` : `${line} | ${text} |`;

/** The columns a row has a value for. */
function neededColumns(f: PriceFields): Column[] {
  const has: Record<Column, boolean> = {
    store: true,
    item: true,
    price: true,
    brand: !!f.brand.trim(),
    amount: !!f.amount.trim(),
    from: !!f.from.trim(),
    until: !!f.until.trim(),
    seen: !!f.seen.trim(),
    source: !!f.source.trim() || f.appOnly,
  };
  return COLUMNS.filter((c) => has[c]);
}

/**
 * Appends the columns the row needs and the table lacks: header, separator and an empty cell in every row (the lines are only
 * extended, nothing else in them changes). Returns the table as it is then.
 */
function ensureColumns(lines: Lines, table: Table, f: PriceFields, lang: NoteLang): Table {
  const missing = neededColumns(f).filter((c) => table.cols[c] === undefined);
  if (!missing.length) return table;
  for (const c of missing) {
    lines[table.header] = appendCell(lines[table.header], HEADERS[lang][c]);
    lines[table.header + 1] = appendCell(lines[table.header + 1], "---");
    for (let i = table.first; i <= table.last; i++) lines[i] = appendCell(lines[i], "");
  }
  return locateTable(lines, fenced(lines)) ?? table;
}

/** The cells of `old` that did not change are kept as they are (an own spelling of a date, a price with a currency sign). */
function mergeRow(lines: Lines, t: Table, i: number, f: PriceFields, lang: NoteLang): string {
  const old = splitRow(lines[i]);
  const width = tableWidth(lines, t);
  const fresh = cellsFor(f, t, width, lang, old);
  const before = cellsFor(fieldsOf(old, t.cols), t, width, lang, old);
  return joinRow(fresh.map((c, n) => (c === before[n] ? (old[n] ?? "") : c)));
}

/** The line of the nth identical `raw` inside the table body; -1 if the note has moved on. */
function findRow(lines: Lines, t: Table, raw: string, nth: number): number {
  let seen = 0;
  for (let i = t.first; i <= t.last; i++) if (lines[i] === raw && seen++ === nth) return i;
  return -1;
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

function addRow(lines: Lines, f: PriceFields, lang: NoteLang) {
  const found = locateTable(lines, fenced(lines));
  if (found) {
    const table = ensureColumns(lines, found, f, lang);
    lines.splice(table.last + 1, 0, joinRow(cellsFor(f, table, tableWidth(lines, table), lang)));
    return;
  }
  const head = COLUMNS.map((c) => HEADERS[lang][c]);
  const own: Table = { header: 0, first: 2, last: 2, cols: Object.fromEntries(COLUMNS.map((c, n) => [c, n])) };
  const row = joinRow(cellsFor(f, own, head.length, lang));
  insertBlock(lines, [`## ${PRICE_HEADING[lang]}`, "", joinRow(head), joinRow(head.map(() => "---")), row]);
}

function changeRow(lines: Lines, edit: Extract<StoresEdit, { raw: string }>, lang: NoteLang): EditReason | undefined {
  const table = locateTable(lines, fenced(lines));
  const at = table ? findRow(lines, table, edit.raw, edit.nth) : -1;
  if (!table || at < 0) return "notFound";
  if (edit.kind === "removePrice") {
    lines.splice(at, 1);
    return undefined;
  }
  if (priceProblems(edit.fields).length) return "noop";
  const full = ensureColumns(lines, table, edit.fields, lang);
  lines[at] = mergeRow(lines, full, at, edit.fields, lang);
  return undefined;
}

// ---------------------------------------------------------------- stores

const isOwned = (l: string) => {
  const k = readLabel(l)?.kind;
  return k === "place" || k === "distance";
};

/** Rewrites the store cell of the rows of store `from` to `to`; other rows stay as they are. */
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

/** Index of the first line of a kind in a section, outside code; -1 if there is none. */
function labelAt(lines: Lines, start: number, kind: "place" | "distance"): number {
  const skip = fenced(lines);
  const end = sectionEnd(lines, start);
  return lines.findIndex((l, i) => i > start && i <= end && !skip[i] && readLabel(l)?.kind === kind);
}

/** Sets, changes or removes (`text` undefined) the first owned line of a kind in a section. */
function setLine(lines: Lines, start: number, kind: "place" | "distance", text: string | undefined) {
  const at = labelAt(lines, start, kind);
  if (at >= 0) {
    if (text === undefined) lines.splice(at, 1);
    else lines[at] = text;
  } else if (text !== undefined) {
    const place = kind === "distance" ? labelAt(lines, start, "place") : -1;
    lines.splice((place >= 0 ? place : start) + 1, 0, text);
  }
}

/** Where a new store goes: before the price book section, else at the end. */
function newStoreAt(lines: Lines): number | undefined {
  return sectionsOf(lines, fenced(lines)).find((s) => PRICE_HEADINGS.includes(foldName(s.name)))?.start;
}

type SaveStore = Extract<StoresEdit, { kind: "saveStore" }>;

/** Does the note still say what the page saw? */
function saw(e: SaveStore, now: { place?: string; km?: number } | undefined): boolean {
  return (!e.place || (now?.place ?? "") === e.place.from) && (!e.km || now?.km === e.km.from);
}

function saveStore(lines: Lines, e: SaveStore, lang: NoteLang): EditReason | undefined {
  const name = headingText(e.name);
  if (!name || reservedStoreName(name)) return "noop";
  const id = storeId(name);
  const oldId = storeId(e.was ?? e.name);
  const stores = parseStoresNote(lines.join("\n")).stores;
  const now = stores.find((s) => s.id === oldId);
  if (e.was === undefined ? stores.some((s) => s.id === id) : !now) return e.was === undefined ? "clash" : "notFound";
  if (id !== oldId && stores.some((s) => s.id === id)) return "clash";
  if (!saw(e, now)) return "clash";
  const skip = fenced(lines);
  const span = sectionsOf(lines, skip).find(
    (s) => storeId(s.name) === oldId && !PRICE_HEADINGS.includes(foldName(s.name)),
  );
  let start = span?.start ?? insertBlock(lines, [`## ${name}`], newStoreAt(lines));
  if (span && cleanStoreName(SECTION.exec(lines[start])![1]) !== name) lines[start] = `## ${name}`;
  if (id !== oldId && e.was !== undefined) renameRows(lines, oldId, name);
  start = Math.max(start, 0);
  if (e.place) {
    const place = oneLine(e.place.to);
    setLine(lines, start, "place", place ? `- ${LABELS[lang].place}: ${cellText(place)}` : undefined);
  }
  if (e.km) {
    const km = e.km.to !== undefined && Number.isFinite(e.km.to) && e.km.to >= 0 ? e.km.to : undefined;
    setLine(
      lines,
      start,
      "distance",
      km === undefined ? undefined : `- ${LABELS[lang].distance}: ${formatKm(km, lang)}`,
    );
  }
  return undefined;
}

function removeStore(lines: Lines, name: string): EditReason | undefined {
  const id = storeId(name);
  const known = parseStoresNote(lines.join("\n")).stores.find((s) => s.id === id);
  if (!known) return "notFound";
  const table = locateTable(lines, fenced(lines));
  if (table && table.cols.store !== undefined)
    for (let i = table.last; i >= table.first; i--)
      if (storeId(readCell(splitRow(lines[i])[table.cols.store] ?? "")) === id) lines.splice(i, 1);
  if (!known.inNote) return undefined;
  const skip = fenced(lines);
  const span = sectionsOf(lines, skip).find(
    (s) => storeId(s.name) === id && !PRICE_HEADINGS.includes(foldName(s.name)),
  );
  if (!span) return undefined;
  const tbl = locateTable(lines, skip);
  for (let i = span.end; i > span.start; i--)
    if (!(tbl && i >= tbl.header && i <= tbl.last) && !skip[i] && isOwned(lines[i])) lines.splice(i, 1);
  const end = sectionEnd(lines, span.start);
  if (!lines.slice(span.start + 1, end + 1).some((l) => l.trim())) lines.splice(span.start, end - span.start + 1);
  return undefined;
}

function run(lines: Lines, edit: StoresEdit, lang: NoteLang): EditReason | undefined {
  if (edit.kind === "saveStore") return saveStore(lines, edit, lang);
  if (edit.kind === "removeStore") return removeStore(lines, edit.name);
  if (edit.kind === "addPrice") {
    if (!priceProblems(edit.fields).length) addRow(lines, edit.fields, lang);
    return undefined;
  }
  return changeRow(lines, edit, lang);
}

/**
 * Applies one change of the page to the text of the note. `lang` is the device's language, used only for a note that shows none of
 * its own. The text is the same one when nothing was written.
 */
export function editStoresNote(text: string, edit: StoresEdit, lang: NoteLang): EditResult {
  const lines = linesOf(text);
  const before = lines.join("\n");
  const reason = run(lines, edit, detectNoteLang(lines) ?? lang);
  const next = lines.join("\n");
  if (next === before) return { text, reason: reason ?? "noop" };
  return { text: withEndings(text, next), reason: "written" };
}

/** The text after the change (see `editStoresNote`). */
export const applyStoresEdit = (text: string, edit: StoresEdit, lang: NoteLang): string =>
  editStoresNote(text, edit, lang).text;
