// Writing the stops table of the Stores note (issue #322, ADR 0012 D4): the rows of a merged search result in one write, and the change of
// the Use cell of one row. The plugin owns only the rows of this table (and the section with its table, which it creates at the end of the
// note, and the columns a row needs that the table lacks); every other line stays byte for byte, so do rows that did not change. A row is found
// again by its exact text and its number among identical lines, as the price rows are, so a note that moved on is never changed in a wrong
// place. Text from outside is cleaned first (src/stopsMerge.ts) and defused last, here: a cell is cut, made one line, defused like imported
// text and its pipes are escaped. Pure, no Obsidian. Tested in tests/stopsWrite.test.ts.

import { stopChainId } from "./chainUse";
import { cutText, plainLine } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { editLines, insertBlock, type EditReason } from "./noteEdit";
import { fenced } from "./noteSections";
import { STOPS_HEADING, cellText, insertCell, joinRow, readCell, replaceCell, splitRow } from "./storesCells";
import {
  STOP_COLUMNS,
  STOP_HEADERS,
  USE_WORDS,
  locateStops,
  readStopsLines,
  stopCells,
  useOf,
  type Stop,
  type StopColumn,
  type StopUse,
  type StopsTable,
} from "./stops";
import { frontMatterOf } from "./storesPlace";
import { readSearchIds } from "./stopsSearchIds";
import { mergeStops, type MergeInput, type MergeResult, type MergedStop } from "./stopsMerge";

const CUT: Partial<Record<StopColumn, number>> = { chain: 40, store: 80, address: 160 };

/** The cells of a stop as they are written: text cut, one line and defused (defuse last), the id and the coordinates as they are. */
function writtenCells(s: Stop, lang: NoteLang): Record<StopColumn, string> {
  const cells = stopCells(s, lang);
  for (const [col, max] of Object.entries(CUT) as [StopColumn, number][])
    cells[col] = cellText(cutText(plainLine(cells[col]), max).trim());
  return cells;
}

/** The cells of a row in the order of the table's header; columns the table does not have are dropped (`ensureColumns` adds them first). */
function cellsFor(s: Stop, cols: StopsTable["cols"], width: number, lang: NoteLang, old?: string[]): string[] {
  const value = writtenCells(s, lang);
  const cells = Array.from({ length: Math.max(width, old?.length ?? 0) }, (_, n) => old?.[n] ?? "");
  for (const c of STOP_COLUMNS) if (cols[c] !== undefined) cells[cols[c]] = value[c];
  return cells;
}

const widthOf = (lines: string[], t: StopsTable): number => splitRow(lines[t.header]).length;

/** Appends the columns the table lacks (header, separator, an empty cell in every row); cells a user wrote beyond the header move behind them. */
function ensureColumns(lines: string[], table: StopsTable, lang: NoteLang): StopsTable {
  const missing = STOP_COLUMNS.filter((c) => table.cols[c] === undefined);
  if (!missing.length) return table;
  for (const c of missing) {
    const width = widthOf(lines, table);
    lines[table.header] = insertCell(lines[table.header], width, STOP_HEADERS[lang][c]);
    lines[table.header + 1] = insertCell(lines[table.header + 1], width, "---");
    for (let i = table.first; i <= table.last; i++) lines[i] = insertCell(lines[i], width, "");
  }
  return locateStops(lines, fenced(lines)).table ?? table;
}

/** The row with the cells of `to` that differ from `from` replaced; cells that did not change keep their spelling. */
function changedLine(lines: string[], t: StopsTable, i: number, from: Stop, to: Stop, lang: NoteLang): string {
  const old = splitRow(lines[i]);
  const width = widthOf(lines, t);
  const fresh = cellsFor(to, t.cols, width, lang, old);
  const before = cellsFor(from, t.cols, width, lang, old);
  return joinRow(fresh.map((c, n) => (c === before[n] ? (old[n] ?? "") : c)));
}

const rowKey = (raw: string, nth: number): string => `${nth}\n${raw}`;

/** A new table (with its section when there is none) holding the rows; the section goes to the end of the note. */
function createTable(lines: string[], rows: Stop[], lang: NoteLang): void {
  const { section } = locateStops(lines, fenced(lines));
  const cols = Object.fromEntries(STOP_COLUMNS.map((c, n) => [c, n])) as StopsTable["cols"];
  const head = STOP_COLUMNS.map((c) => STOP_HEADERS[lang][c]);
  const block = [
    joinRow(head),
    joinRow(head.map(() => "---")),
    ...rows.map((r) => joinRow(cellsFor(r, cols, head.length, lang))),
  ];
  if (!section) {
    insertBlock(lines, [`## ${STOPS_HEADING[lang]}`, "", ...block]);
    return;
  }
  let at = section.end;
  while (at > section.start && !lines[at].trim()) at--;
  lines.splice(at + 1, 0, "", ...block);
}

/** Writes a merge result: removes the rows that go, changes the rows that were filled in, appends the new ones. Nothing else changes. */
export function applyStopsMerge(lines: string[], result: MergeResult, lang: NoteLang): void {
  const added = result.rows.filter((r) => !r.from).map((r) => r.stop);
  const changed = result.rows.filter(
    (r): r is MergedStop & { from: NonNullable<MergedStop["from"]> } => !!r.from && r.changed,
  );
  if (!added.length && !changed.length && !result.removed.length) return;
  const found = locateStops(lines, fenced(lines));
  if (!found.table) {
    if (added.length) createTable(lines, added, lang);
    return;
  }
  // Rows are found by their text before the columns are added (that changes the lines, not their number).
  const wanted = new Map<string, MergedStop | "remove">();
  for (const r of result.removed) wanted.set(rowKey(r.raw, r.nth), "remove");
  for (const r of changed) wanted.set(rowKey(r.from.raw, r.from.nth), r);
  const act = new Map<number, MergedStop | "remove">();
  const seen = new Map<string, number>();
  for (let i = found.table.first; i <= found.table.last; i++) {
    const nth = seen.get(lines[i]) ?? 0;
    seen.set(lines[i], nth + 1);
    const a = wanted.get(rowKey(lines[i], nth));
    if (a) act.set(i, a);
  }
  const table = added.length || changed.length ? ensureColumns(lines, found.table, lang) : found.table;
  const body: string[] = [];
  for (let i = table.first; i <= table.last; i++) {
    const a = act.get(i);
    if (a === "remove") continue;
    body.push(a ? changedLine(lines, table, i, a.from!.stop, a.stop, lang) : lines[i]);
  }
  const width = widthOf(lines, table);
  for (const s of added) body.push(joinRow(cellsFor(s, table.cols, width, lang)));
  lines.splice(table.first, table.last - table.first + 1, ...body);
}

/**
 * Merges a search result into the note's text in one write. The result comes back with the text (the counts for the page); `reason` is
 * `noop` when nothing changed.
 */
export function mergeStopsText(
  text: string,
  input: Omit<MergeInput, "written">,
  lang: NoteLang,
): { text: string; result: MergeResult; reason: EditReason } {
  let result = mergeStops([], { found: [], radius: 0, searched: [], written: [] });
  const r = editLines(text, lang, (lines, own) => {
    const read = readStopsLines(lines);
    result = mergeStops(read.rows, { ...input, written: readSearchIds(frontMatterOf(lines)) }, read.invalid);
    applyStopsMerge(lines, result, own);
    return undefined;
  });
  return { text: r.text, result, reason: r.reason };
}

/** Sets the Use cell of the row that still reads `raw` (the nth of identical lines); no other cell and no other line changes. */
export function setStopUse(
  lines: string[],
  e: { raw: string; nth: number; use: StopUse },
  lang: NoteLang,
): EditReason | undefined {
  const { table } = locateStops(lines, fenced(lines));
  if (!table || table.cols.use === undefined) return "notFound";
  let seen = 0;
  for (let i = table.first; i <= table.last; i++) {
    if (lines[i] !== e.raw || seen++ !== e.nth) continue;
    if (useOf(readCell(splitRow(lines[i])[table.cols.use] ?? "")) === e.use) return "noop";
    lines[i] = replaceCell(lines[i], table.cols.use, USE_WORDS[lang][e.use]);
    return undefined;
  }
  return "notFound";
}

/**
 * Adds one stop as the last row of the table (the table and its section are created when there is none): what "Add chain anyway" writes, a chain
 * stop without position (ADR 0012 D4 kind (a), D5). `clash` when a row of the same chain without position and id is there already; nothing else
 * changes in the note.
 */
export function addStop(lines: string[], stop: Stop, lang: NoteLang): EditReason | undefined {
  const known = readStopsLines(lines).rows.some(
    (r) => r.stop.chainId === stop.chainId && r.stop.lat === undefined && !r.stop.id,
  );
  if (known) return "clash";
  const found = locateStops(lines, fenced(lines));
  if (!found.table) {
    createTable(lines, [stop], lang);
    return undefined;
  }
  const table = ensureColumns(lines, found.table, lang);
  lines.splice(table.last + 1, 0, joinRow(cellsFor(stop, table.cols, widthOf(lines, table), lang)));
  return undefined;
}

/**
 * Switches a chain on again (#690): every row of the chain whose Use cell says `no` gets `auto` (the chain's stores inside the radius are used again); rows set to `yes` or `auto` and every
 * other cell and line stay as they are. "notFound" when no row of the chain is set to `no`.
 */
export function enableChain(lines: string[], chain: string, lang: NoteLang): EditReason | undefined {
  const read = readStopsLines(lines);
  // Last row first: a change of a row never moves the number among identical lines of a row before it.
  const rows = read.rows.filter((r) => r.stop.use === "no" && stopChainId(r.stop) === chain).reverse();
  if (rows.length === 0) return "notFound";
  for (const r of rows) setStopUse(lines, { raw: r.raw, nth: r.nth, use: "auto" }, lang);
  return undefined;
}
