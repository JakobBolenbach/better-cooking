// The product choices of the Stores note (issue #238, ADR 0012, price design section 4): the section `## Produktwahl` / `## Product choices`
// with the table `| Item | Store | Product | Choice |`. A click on "Not this product" or "Always this one" writes a row (choice yes / no; the
// check with the user's own AI writes ai-yes / ai-no, which a choice of the user always overrides). A `no` is matched by the folded product
// title, so it holds across weeks; a `yes` makes the product the only candidate at its store while the store has it and it is usable for the need, otherwise the
// automatic matching decides (applyChoices). The plugin owns only this section's table rows (and the section with its table when it creates
// them); every other line of the note stays byte for byte. Typed text is defused and pipes are escaped like every other write to the
// note, and a note that has moved on is never changed in a wrong place (the key of a row is item, store and product). Choice words are read
// in both languages, written in the note's language. The same table also holds the rows that pin an item to a store (empty product, the word "hier kaufen" / "buy here", #659):
// they are no product choice here (`readRow` skips them), `src/itemStorePins.ts` reads and writes them, and a removed or renamed store takes them along. Pure, no Obsidian.
// Tested in tests/productChoices.test.ts.

import { ingredientKey } from "./ingredientKey";
import { oneLine } from "./lineEscape";
import { fenced, linesOf, sectionsOf } from "./noteSections";
import type { NoteLang } from "./noteFormat";
import { foldName } from "./shopPrices";
import { cleanStoreName } from "./shopping";
import { editLines, insertBlock, type EditResult } from "./noteEdit";
import {
  CHOICE_HEADING,
  CHOICE_HEADINGS,
  cellText,
  headerLookup,
  isRow,
  isSeparator,
  joinRow,
  readCell,
  replaceCell,
  splitRow,
} from "./storesCells";
import { storeId } from "./storesNote";

export type ChoiceKind = "yes" | "no" | "ai-yes" | "ai-no";

/** One row of the table as the page sees it: the item as written, the store's name, the product's title. */
export interface ProductChoice {
  item: string;
  store: string;
  product: string;
  choice: ChoiceKind;
}

export type ChoiceEdit =
  /** Sets the choice for item, store and product; an ai kind never replaces a choice of the user. */
  | ({ kind: "set" } & ProductChoice)
  /** Removes the choice (of either kind) for item, store and product. */
  | { kind: "remove"; item: string; store: string; product: string }
  /** Removes every ai-yes and ai-no row (before a new check with the user's AI). */
  | { kind: "clearAi" };

export const COLUMNS = ["item", "store", "product", "choice"] as const;
export type Column = (typeof COLUMNS)[number];

export const HEADERS: Record<NoteLang, Record<Column, string>> = {
  en: { item: "Item", store: "Store", product: "Product", choice: "Choice" },
  de: { item: "Artikel", store: "Laden", product: "Produkt", choice: "Wahl" },
};

const WORDS: Record<NoteLang, Record<ChoiceKind, string>> = {
  en: { yes: "yes", no: "no", "ai-yes": "ai-yes", "ai-no": "ai-no" },
  de: { yes: "ja", no: "nein", "ai-yes": "ki-ja", "ai-no": "ki-nein" },
};

const columnOf = headerLookup(COLUMNS, HEADERS);
const KIND_BY_WORD = new Map<string, ChoiceKind>(
  (["en", "de"] as const).flatMap((l) =>
    (Object.entries(WORDS[l]) as [ChoiceKind, string][]).map(([k, w]) => [w, k] as const),
  ),
);

/** The choice a cell says, in either language; undefined for anything else. */
export const choiceOf = (cell: string): ChoiceKind | undefined => KIND_BY_WORD.get(readCell(cell).trim().toLowerCase());
const isAi = (k: ChoiceKind): boolean => k.startsWith("ai-");

/** What identifies a choice: the item's key, the store's id and the folded product title (a `no` holds for a weekly offer of the same name). */
export const choiceId = (c: Pick<ProductChoice, "item" | "store" | "product">): string =>
  [ingredientKey(c.item), storeId(cleanStoreName(c.store)), foldName(c.product)].join("\n");

export interface Table {
  header: number;
  first: number;
  last: number;
  cols: Record<Column, number>;
  /** The section's heading line and last line. */
  start: number;
  end: number;
}

export interface Located {
  lines: string[];
  skip: boolean[];
  /** The section, when there is one. */
  section?: { start: number; end: number };
  table?: Table;
}

/** The section of the product choices and its table (the first table of the section whose header has all four columns). */
export function locate(lines: string[]): Located {
  const skip = fenced(lines);
  const span = sectionsOf(lines, skip).find((s) => CHOICE_HEADINGS.includes(foldName(s.name)));
  if (!span) return { lines, skip };
  const section = { start: span.start, end: span.end };
  for (let i = span.start + 1; i < span.end; i++) {
    if (skip[i] || !isRow(lines[i]) || skip[i + 1] || !isSeparator(lines[i + 1])) continue;
    const cols: Partial<Record<Column, number>> = {};
    splitRow(lines[i]).forEach((c, n) => {
      const col = columnOf(c);
      if (col && cols[col] === undefined) cols[col] = n;
    });
    if (COLUMNS.some((c) => cols[c] === undefined)) continue;
    let last = i + 1;
    while (last + 1 <= span.end && !skip[last + 1] && isRow(lines[last + 1])) last++;
    return { lines, skip, section, table: { header: i, first: i + 2, last, cols: cols as Table["cols"], ...section } };
  }
  return { lines, skip, section };
}

/** The word of a row that pins an item to a store (src/itemStorePins.ts): the product cell is empty, the choice cell says this, read in both languages, written in the note's. */
export const PIN_WORDS: Record<NoteLang, string> = { en: "buy here", de: "hier kaufen" };
const isPinWord = (cell: string): boolean => Object.values(PIN_WORDS).includes(readCell(cell).trim().toLowerCase());

/** The cells of a table row as the pin of an item to a store; undefined for any other row. */
export function readPinRow(cells: string[], cols: Table["cols"]): { item: string; store: string } | undefined {
  const get = (c: Column) => readCell(cells[cols[c]] ?? "").trim();
  if (get("product") || !isPinWord(cells[cols.choice] ?? "")) return undefined;
  const row = { item: get("item"), store: get("store") };
  return ingredientKey(row.item) && storeId(cleanStoreName(row.store)) ? row : undefined;
}

/** The cells of a table row as a choice; undefined when item, store, product or choice cannot be read. */
function readRow(cells: string[], cols: Table["cols"]): ProductChoice | undefined {
  const get = (c: Column) => readCell(cells[cols[c]] ?? "").trim();
  const choice = choiceOf(cells[cols.choice] ?? "");
  const row = { item: get("item"), store: get("store"), product: get("product") };
  return choice && ingredientKey(row.item) && storeId(cleanStoreName(row.store)) && foldName(row.product)
    ? { ...row, choice }
    : undefined;
}

/** The choices of a Stores note, in the order of the table; a row that cannot be read is left out. */
export function parseProductChoices(text: string): ProductChoice[] {
  const { lines, table } = locate(linesOf(text));
  if (!table) return [];
  const out: ProductChoice[] = [];
  for (let i = table.first; i <= table.last; i++) {
    const row = readRow(splitRow(lines[i]), table.cols);
    if (row) out.push(row);
  }
  return out;
}

/** The effective choice per folded product title for an item at a store: a choice of the user beats an ai one; of equal kind the later row. */
function effectiveKinds(choices: readonly ProductChoice[], item: string, store: string): Map<string, ChoiceKind> {
  const key = ingredientKey(item);
  const id = storeId(cleanStoreName(store));
  const best = new Map<string, ProductChoice>();
  for (const c of choices) {
    if (ingredientKey(c.item) !== key || storeId(cleanStoreName(c.store)) !== id) continue;
    const title = foldName(c.product);
    const old = best.get(title);
    if (!old || isAi(old.choice) || !isAi(c.choice)) best.set(title, c);
  }
  return new Map([...best].map(([title, c]) => [title, c.choice] as const));
}

/** The effective choice per folded product title for an item at a store, as yes or no (the kind of the ai is dropped). */
export function effectiveChoices(
  choices: readonly ProductChoice[],
  item: string,
  store: string,
): Map<string, "yes" | "no"> {
  const kinds = effectiveKinds(choices, item, store);
  return new Map([...kinds].map(([title, k]) => [title, k.endsWith("yes") ? "yes" : "no"] as const));
}

/**
 * What the choices leave of the candidates: `picked` are the candidates to price, `passed` the usable ones a `yes` or `ai-yes` choice
 * passed over, `marked` the `ai-no` candidates among `picked` (they are taken only because no other candidate is usable).
 */
export interface Chosen<T> {
  picked: T[];
  passed: T[];
  marked: T[];
}

/** The choice for a product title ("Not this product" is `no`, the AI's is `ai-no`) for the item at the store; looked up once per item and store. */
export function choiceFor(
  choices: readonly ProductChoice[],
  item: string,
  store: string,
): (title: string) => ChoiceKind | undefined {
  const kinds = effectiveKinds(choices, item, store);
  return (title) => kinds.get(foldName(title));
}

/** True when the user or the AI made a choice for the item at the store (the pool is only needed then). */
export const hasChoices = (choices: readonly ProductChoice[], item: string, store: string): boolean =>
  effectiveKinds(choices, item, store).size > 0;

/**
 * The candidates for an item at a store after the choices: `auto` are the products the matching found, `pool` the products of the store
 * that pass the matching for this need (the caller filters; a product that never passed is no candidate). A `no` product is dropped.
 * The user's `yes` product in `pool` that is `usable` for the need is then the only candidate, even if the top of the matching would not
 * have kept it; else an `ai-yes` one that is usable (ranked first); else the automatic candidates stay and the planner takes the cheapest
 * usable one. An `ai-no` candidate is never removed or hidden: it ranks last, and it is taken (and marked) only when no other
 * candidate is usable. `passed` are the usable automatic candidates a `yes` or `ai-yes` choice left out.
 */
export function chooseCandidates<T extends { title: string }>(
  auto: readonly T[],
  pool: readonly T[],
  choices: readonly ProductChoice[],
  item: string,
  store: string,
  usable: (p: T) => boolean = () => true,
): Chosen<T> {
  const kinds = effectiveKinds(choices, item, store);
  if (!kinds.size) return { picked: [...auto], passed: [], marked: [] };
  const kind = (p: T) => kinds.get(foldName(p.title));
  const rest = auto.filter((p) => kind(p) !== "no");
  const plain = rest.filter((p) => kind(p) !== "ai-no");
  for (const tier of ["yes", "ai-yes"] as const) {
    const wanted = pool.filter((p) => kind(p) === tier && usable(p));
    if (wanted.length)
      return { picked: wanted, passed: plain.filter((p) => !wanted.includes(p) && usable(p)), marked: [] };
  }
  const last = rest.filter((p) => kind(p) === "ai-no");
  if (plain.some(usable) || !last.some(usable)) return { picked: plain, passed: [], marked: [] };
  return { picked: [...plain, ...last], passed: [], marked: last };
}

/** The candidates after the choices without a check of the need (see `chooseCandidates`). */
export const applyChoices = <T extends { title: string }>(
  auto: readonly T[],
  pool: readonly T[],
  choices: readonly ProductChoice[],
  item: string,
  store: string,
): T[] => chooseCandidates(auto, pool, choices, item, store).picked;

// ---------------------------------------------------------------- writing

type Lines = string[];

/** The cells of a row in the order of `COLUMNS`; typed text is defused and pipes are escaped. */
export const rowCells = (c: Pick<ProductChoice, "item" | "store" | "product">, word: string): string[] => [
  cellText(oneLine(c.item)),
  cellText(cleanStoreName(c.store)),
  cellText(oneLine(c.product)),
  word,
];

const cellsFor = (c: ProductChoice, lang: NoteLang): string[] => rowCells(c, WORDS[lang][c.choice]);

/** The table with its header and the one row. */
export const newTable = (cells: string[], lang: NoteLang): string[] => {
  const head = COLUMNS.map((k) => HEADERS[lang][k]);
  return [joinRow(head), joinRow(head.map(() => "---")), joinRow(cells)];
};

/** The block after the last non-empty line of the section, which only has a heading and text of the user (no table). */
export function addTable(lines: Lines, at: { start: number; end: number }, block: string[]) {
  let last = at.end;
  while (last > at.start && !lines[last].trim()) last--;
  const next = lines[last + 1];
  lines.splice(last + 1, 0, "", ...block, ...(next !== undefined && next.trim() ? [""] : []));
}

const rowKey = (cells: string[], t: Table): string | undefined => {
  const r = readRow(cells, t.cols);
  return r && choiceId(r);
};

/** Writes the choice; nothing is changed for an unreadable choice or when the section holds a table of another shape. */
function setChoice(lines: Lines, e: ProductChoice, lang: NoteLang): void {
  const found = locate(lines);
  const c = { ...e, item: oneLine(e.item), product: oneLine(e.product) };
  if (!ingredientKey(c.item) || !storeId(cleanStoreName(c.store)) || !foldName(c.product)) return;
  if (!found.section)
    return void insertBlock(lines, [`## ${CHOICE_HEADING[lang]}`, "", ...newTable(cellsFor(c, lang), lang)]);
  if (!found.table) {
    const { start, end } = found.section;
    // A table of another shape in the section belongs to the user: leave it alone.
    if (lines.some((l, i) => i > start && i <= end && !found.skip[i] && isRow(l))) return;
    return addTable(lines, found.section, newTable(cellsFor(c, lang), lang));
  }
  const { table } = found;
  const id = choiceId(c);
  const hits: number[] = [];
  for (let i = table.first; i <= table.last; i++) if (rowKey(splitRow(lines[i]), table) === id) hits.push(i);
  if (!hits.length) return void lines.splice(table.last + 1, 0, joinRow(width(lines, table, cellsFor(c, lang))));
  const rows = hits.map((i) => readRow(splitRow(lines[i]), table.cols));
  // A choice of the user in any of the rows (a sync merge or a hand edit can leave duplicates) is never replaced by an ai one.
  if (isAi(c.choice) && rows.some((r) => r && !isAi(r.choice))) return;
  const cells = splitRow(lines[hits[0]]);
  while (cells.length < splitRow(lines[table.header]).length) cells.push("");
  cells[table.cols.choice] = WORDS[lang][c.choice];
  if (rows[0]?.choice !== c.choice) lines[hits[0]] = joinRow(cells);
  for (const i of hits.slice(1).reverse()) lines.splice(i, 1);
}

/** The cells of a new row placed under the columns of the table's header. */
export function width(lines: Lines, t: Table, cells: string[]): string[] {
  const out = Array.from({ length: splitRow(lines[t.header]).length }, () => "");
  COLUMNS.forEach((c, n) => (out[t.cols[c]] = cells[n]));
  return out;
}

/** Removes the rows of the table that `read` reads and `match` takes. */
function removeChoices<R>(
  lines: Lines,
  read: (cells: string[], cols: Table["cols"]) => R | undefined,
  match: (row: R) => boolean,
) {
  const { table } = locate(lines);
  if (!table) return;
  for (let i = table.last; i >= table.first; i--) {
    const row = read(splitRow(lines[i]), table.cols);
    if (row && match(row)) lines.splice(i, 1);
  }
}

/** Gives the rows of store `fromId` the new store name (the Stores page renamed the store), so its choices keep holding. */
export function renameStoreChoices(lines: Lines, fromId: string, to: string): void {
  const { table } = locate(lines);
  if (!table) return;
  for (let i = table.first; i <= table.last; i++) {
    const cells = splitRow(lines[i]);
    if (storeId(cleanStoreName(readCell(cells[table.cols.store] ?? ""))) === fromId)
      lines[i] = replaceCell(lines[i], table.cols.store, cellText(to));
  }
}

/** Removes the rows of store `id` (the Stores page removed the store), so no orphan rows stay behind. */
export function removeStoreChoices(lines: Lines, id: string): void {
  // A product choice or a pin of an item to the store (src/itemStorePins.ts).
  removeChoices(
    lines,
    (cells, cols) => readRow(cells, cols) ?? readPinRow(cells, cols),
    (c) => storeId(cleanStoreName(c.store)) === id,
  );
}

/** One change on the lines of the Stores note; `own` is the language the note shows (see `editLines`). */
export function changeChoiceLines(lines: Lines, edit: ChoiceEdit, own: NoteLang): void {
  if (edit.kind === "set") setChoice(lines, edit, own);
  else if (edit.kind === "remove") {
    const id = choiceId(edit);
    removeChoices(lines, readRow, (c) => choiceId(c) === id);
  } else removeChoices(lines, readRow, (c) => isAi(c.choice));
}

/**
 * Applies one change of the page to the text of the note. `lang` is the device's language, used only for a note that shows none of its own.
 * The text is the same one when nothing was written (`noop`).
 */
export function editProductChoices(text: string, edit: ChoiceEdit, lang: NoteLang): EditResult {
  return editLines(text, lang, (lines, own) => {
    changeChoiceLines(lines, edit, own);
    return undefined;
  });
}

/** The text after the change (see `editProductChoices`). */
export const applyChoiceEdit = (text: string, edit: ChoiceEdit, lang: NoteLang): string =>
  editProductChoices(text, edit, lang).text;
