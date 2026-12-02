// Writing the Stores note (issue #238, ADR 0012): the changes the "Stores & prices" page makes. The plugin owns only the `- Place:`, `- Distance:` and `- Chain:` lines of a store section (and the `- Prices:` link of a store that gets a chain; the market and region lines are written by "Find stores" and removed with the chain),
// the section heading it creates, and the rows of the price book table (and the columns it appends
// when a row needs one the table lacks); every other line (tips, text, other tables) stays byte for byte. A row, a store or a value is
// found again by what the page saw (`raw`, `nth`, the old values): when the note moved on, nothing is written and the result says why
// (`notFound`, `clash`) instead of changing the wrong thing. All typed text is defused like imported text, pipes in cells are escaped,
// dates are written as YYYY-MM-DD. The language written is the one the note already has (headers, labels, title), the device's only for
// a note that shows none. The product choices table is written by src/productChoices.ts (a renamed or removed store takes its rows along). Pure, no Obsidian. Tested in tests/storesEdit.test.ts.

import { parseDateInput } from "./dates";
import { cutText, defuseInline, oneLine, unescapeTicks } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { editLines, insertBlock, type EditReason, type EditResult } from "./noteEdit";
import { changeChoiceLines, removeStoreChoices, renameStoreChoices, type ChoiceEdit } from "./productChoices";
import { FOLDER_NAMES } from "./priceCatalogCells";
import { catalogBaseName, catalogLink, catalogNames, namedStore, retargetLink } from "./priceCatalogNames";
import { parseAmount } from "./shopAmount";
import { foldName } from "./shopPrices";
import { SECTION, cleanStoreName } from "./shopping";
import {
  CHOICE_HEADINGS,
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
  insertCell,
  joinRow,
  parseMoney,
  readCell,
  readLabel,
  replaceCell,
  splitRow,
} from "./storesCells";
import type { Column, PriceFields } from "./storesCells";
import { sectionEnd } from "./noteSections";
import { CHAIN_SLUG, labelAt, setChain, setLine } from "./storesChain";
import { addFoundStore, newStoreAt, pricesBase, setMarketRegion, type FoundMarket } from "./storesFound";
import { fenced, fieldsOf, locateTable, parseStoresNote, storeId, storeSections as sectionsOf } from "./storesNote";
import type { Table } from "./storesNote";

/** A value the page changes: what it saw (`from`) and what it wants (`to`). The write only happens when the note still says `from`. */
export interface Change<T> {
  from: T;
  to: T;
}

export type StoresEdit =
  /** Adds a store (no `was`) or changes the one named `was`; only the fields given are changed, an empty place or no km removes that line. */
  | {
      kind: "saveStore";
      name: string;
      was?: string;
      place?: Change<string>;
      km?: Change<number | undefined>;
      /** The chain's slug, empty for none (the store's prices by hand). Writes the `- Chain:` line and the `- Prices:` link of a new chain. */
      chain?: Change<string>;
    }
  /** "Find stores": adds a store section with the chain, the market and its regions and the link to its prices note. `clash` when the name or the market is already in the note. */
  | { kind: "addFoundStore"; name: string; chain: string; market?: FoundMarket }
  /** Penny: sets the region and the next region of the store with market `id` to what the market list says. */
  | { kind: "marketRegion"; name: string; id: string; region: string; nextRegion?: string }
  /** Removes the store's price rows and product choices and its section; lines of the user in the section stay (with the heading). */
  | { kind: "removeStore"; name: string }
  | { kind: "addPrice"; fields: PriceFields }
  | { kind: "editPrice"; raw: string; nth: number; fields: PriceFields }
  | { kind: "removePrice"; raw: string; nth: number }
  /** Points the `- Prices:` link of a store at the note called `base` (the plugin puts it back where the note is when it could not rename it). */
  | { kind: "pricesLink"; name: string; base: string }
  /** A click on "Not this product" or "Always this one" of the plan: one row of the product choices table (src/productChoices.ts). */
  | { kind: "choice"; edit: ChoiceEdit };

export type { EditReason, EditResult } from "./noteEdit";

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

/** A name the page may not give a store: the heading of the price book or of the product choices. */
export const reservedStoreName = (name: string): boolean => {
  const id = foldName(cleanStoreName(name));
  return PRICE_HEADINGS.includes(id) || CHOICE_HEADINGS.includes(id);
};

/** An amount that cannot be priced by the planner ("Dose 400 g"): only a hint, the row is written. */
export const amountUnreadable = (amount: string): boolean => !!amount.trim() && !parseAmount(amount.trim());

type Lines = string[];

/** The most characters a store name has (`cleanStoreName`); a heading that is longer would be cut again by the reader. */
const NAME_MAX = 40;

/**
 * A section name: `clean` is the name as the planner knows it (`cleanStoreName`: no `#`, `[`, `]`, at most 40 characters), `heading` is
 * the same text written as a heading, defused last (#293). Nothing is changed after the defuse: a bracket removed from a defused text
 * would glue what `defuseInline` keeps apart (`<[img …>` becomes a tag). The defuse can make the text longer, so the name is shortened
 * until its heading fits the length the reader allows.
 */
export function storeHeading(s: string): { clean: string; heading: string } {
  let clean = cleanStoreName(s);
  let heading = defuseInline(clean);
  while (clean && heading.length > NAME_MAX) {
    clean = cutText(clean, clean.length - 1).trim();
    heading = defuseInline(clean);
  }
  return { clean, heading };
}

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
  const cells = Array.from({ length: Math.max(width, old?.length ?? 0) }, (_, n) => old?.[n] ?? "");
  for (const c of COLUMNS) if (table.cols[c] !== undefined) cells[table.cols[c]] = value[c];
  return cells;
}

const tableWidth = (lines: Lines, t: Table): number => splitRow(lines[t.header]).length;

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
    const width = tableWidth(lines, table);
    lines[table.header] = insertCell(lines[table.header], width, HEADERS[lang][c]);
    lines[table.header + 1] = insertCell(lines[table.header + 1], width, "---");
    for (let i = table.first; i <= table.last; i++) lines[i] = insertCell(lines[i], width, "");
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
  return !!k && k !== "tip";
};

/** Rewrites the store cell of the rows of store `from` to `to`; other rows stay as they are. */
function renameRows(lines: Lines, from: string, to: string) {
  const table = locateTable(lines, fenced(lines));
  if (!table || table.cols.store === undefined) return;
  for (let i = table.first; i <= table.last; i++)
    if (storeId(readCell(splitRow(lines[i])[table.cols.store] ?? "")) === from)
      lines[i] = replaceCell(lines[i], table.cols.store, cellText(to));
}

type SaveStore = Extract<StoresEdit, { kind: "saveStore" }>;

/** Does the note still say what the page saw? */
function saw(e: SaveStore, now: { place?: string; km?: number; chain?: string } | undefined): boolean {
  return (
    (!e.place || (now?.place ?? "") === e.place.from) &&
    (!e.km || now?.km === e.km.from) &&
    (!e.chain || (now?.chain ?? "") === e.chain.from)
  );
}

/** A renamed store's `- Prices:` link names the store's note under its new name (the folder of the link stays); the plugin renames the note itself. */
function retargetPrices(lines: Lines, start: number, id: string, lang: NoteLang) {
  const at = labelAt(lines, start, "prices");
  const label = at >= 0 ? readLabel(lines[at]) : undefined;
  if (!label) return;
  const stores = parseStoresNote(lines.join("\n")).stores;
  const base = catalogNames(stores.map(namedStore)).get(id);
  if (base) lines[at] = `- ${LABELS[lang].prices}: ${retargetLink(label.value, base, FOLDER_NAMES[lang])}`;
}

function pointPrices(lines: Lines, name: string, base: string, lang: NoteLang): EditReason | undefined {
  const id = storeId(cleanStoreName(name));
  const span = sectionsOf(lines, fenced(lines)).find(
    (s) => storeId(s.name) === id && !PRICE_HEADINGS.includes(foldName(s.name)),
  );
  if (!span) return "notFound";
  const at = labelAt(lines, span.start, "prices");
  const label = at >= 0 ? readLabel(lines[at]) : undefined;
  const text = (value: string) => `- ${LABELS[lang].prices}: ${value}`;
  if (label) lines[at] = text(retargetLink(label.value, catalogBaseName(base), FOLDER_NAMES[lang]));
  else lines.splice(span.start + 1, 0, text(catalogLink(catalogBaseName(base), FOLDER_NAMES[lang])));
  return undefined;
}

function saveStore(lines: Lines, e: SaveStore, lang: NoteLang): EditReason | undefined {
  const { clean, heading } = storeHeading(e.name);
  if (!clean || reservedStoreName(clean)) return "noop";
  const id = storeId(clean);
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
  let start = span?.start ?? insertBlock(lines, [`## ${heading}`], newStoreAt(lines));
  if (span) {
    const written = cleanStoreName(unescapeTicks(SECTION.exec(lines[start])![1]));
    if (written !== clean) lines[start] = `## ${heading}`;
  }
  if (id !== oldId && e.was !== undefined) {
    renameRows(lines, oldId, clean);
    renameStoreChoices(lines, oldId, clean);
    retargetPrices(lines, Math.max(start, 0), id, lang);
  }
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
  if (e.chain) {
    if (e.chain.to && !CHAIN_SLUG.test(e.chain.to)) return "noop";
    setChain(lines, start, e.chain.to, pricesBase(lines, id, clean), lang);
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
  removeStoreChoices(lines, id);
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
  if (edit.kind === "addFoundStore") return addFoundStore(lines, edit, lang);
  if (edit.kind === "marketRegion") return setMarketRegion(lines, edit, lang);
  if (edit.kind === "pricesLink") return pointPrices(lines, edit.name, edit.base, lang);
  if (edit.kind === "choice") return void changeChoiceLines(lines, edit.edit, lang);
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
  return editLines(text, lang, (lines, own) => run(lines, edit, own));
}

/** The text after the change (see `editStoresNote`). */
export const applyStoresEdit = (text: string, edit: StoresEdit, lang: NoteLang): string =>
  editStoresNote(text, edit, lang).text;
