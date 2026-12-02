// Reading the Stores note (issue #238, ADR 0012): `## <Store>` sections with `- Place:` / `- Distance:` / `- Tip:` lines and ONE price book
// table `| Store | Item | Brand | Price | Amount | From | Until | Seen | Source |` (German headers too, columns found by their header).
// Gives the planner its stores (ShopStore with km) and prices (PriceRow). Everything in the note is untrusted text: a row that cannot be
// read (no store, no item, no price) is listed but gives the planner nothing; an offer whose dates cannot be read never becomes a regular
// price. Pure, no Obsidian. Writing is src/storesEdit.ts. Tested in tests/storesNote.test.ts.

import { parseDateInput } from "./dates";
import { ingredientKey } from "./ingredientKey";
import type { PriceRow, ShopStore } from "./shopPlan";
import type { NoteLang } from "./noteFormat";
import { unescapeTicks } from "./lineEscape";
import { cleanStoreName } from "./shopping";
import { fenced, linesOf, sectionId, sectionsOf, type Span } from "./noteSections";
import { foldName } from "./shopPrices";
import { frontMatter } from "./priceCatalogHeader";
import { STOP_COLUMNS, STOP_HEADERS, locateStops } from "./stops";
import { PLACE_KEYS } from "./storesPlace";
import {
  CHOICE_HEADINGS,
  COLUMNS,
  HEADERS,
  PRICE_HEADINGS,
  STOPS_HEADINGS,
  columnOf,
  isRow,
  isSeparator,
  parseKm,
  parseMoney,
  parseSource,
  readCell,
  readLabel,
  splitRow,
  type Column,
  type PriceFields,
} from "./storesCells";
import type { PriceSource } from "./shopPrices";

export type { PriceFields } from "./storesCells";

export interface StoreInfo {
  /** The folded name: the store id of the planner and of the price rows. */
  id: string;
  name: string;
  place?: string;
  /** One-way distance in km; unknown: undefined. */
  km?: number;
  /** `- Tip:` lines; written by hand only. */
  tips: string[];
  /** The lines of a store with fetched prices (ADR 0012), as written: the chain's name, the market ("<id> · <label>"), the region and the link to the prices note. */
  chain?: string;
  market?: string;
  region?: string;
  /** Penny: the region the market has next week, when it differs (`- Next region:`). */
  nextRegion?: string;
  prices?: string;
  /** The store has a section in the note; false: it is only named in the price book. */
  inNote: boolean;
  /** The section holds lines the plugin does not own (tips, text of the user): they stay when the store is removed. */
  other: boolean;
}

/** A row of the price book. `raw` and `nth` (the nth identical line) find it again in the note. */
export interface PriceEntry {
  raw: string;
  nth: number;
  fields: PriceFields;
  /** What the planner reads; null when store, item or price cannot be read. */
  row: PriceRow | null;
}

export interface StoresNote {
  stores: StoreInfo[];
  prices: PriceEntry[];
}

/** The store id of a name (see foldName); a name without letters or digits keeps its lower-case text. */
export const storeId = sectionId;

export type ColumnIndex = Partial<Record<Column, number>>;
export interface Table {
  header: number;
  /** First and last body row (first > last: no rows). */
  first: number;
  last: number;
  cols: ColumnIndex;
}

/** The price book: the first table outside code whose header names at least Store, Item and Price (either language), followed by a separator row. */
export function locateTable(lines: string[], skip: boolean[]): Table | null {
  for (let i = 0; i + 1 < lines.length; i++) {
    if (skip[i] || !isRow(lines[i]) || skip[i + 1] || !isSeparator(lines[i + 1])) continue;
    const cols: ColumnIndex = {};
    splitRow(lines[i]).forEach((c, n) => {
      const col = columnOf(c);
      if (col && cols[col] === undefined) cols[col] = n;
    });
    if (cols.store === undefined || cols.item === undefined || cols.price === undefined) continue;
    let last = i + 1;
    while (last + 1 < lines.length && !skip[last + 1] && isRow(lines[last + 1])) last++;
    return { header: i, first: i + 2, last, cols };
  }
  return null;
}

/**
 * Is the section a store? Not the price book, the product choices or the stops (a heading of that name, or the section with the table and no store line of its own).
 * Otherwise only with a Place, Distance, Tip or Chain line, or named in the price book's Store column, or empty (the heading alone, as the plugin
 * creates it): a section of prose like "## Notes" is no store.
 */
function isStore(s: Span, lines: string[], skip: boolean[], table: Table | null, priced: Set<string>): boolean {
  const folded = foldName(s.name);
  if (!s.name || [...PRICE_HEADINGS, ...CHOICE_HEADINGS, ...STOPS_HEADINGS].includes(folded)) return false;
  const body = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => i > s.start && i <= s.end && !skip[i] && l);
  const labelled = body.some(({ l }) => {
    const k = readLabel(l)?.kind;
    return k === "place" || k === "distance" || k === "tip" || k === "chain";
  });
  if (table && table.header > s.start && table.header <= s.end) return labelled;
  return labelled || priced.has(storeId(s.name)) || !body.some(({ l }) => l.trim());
}

function readStoreSection(s: Span, lines: string[], table: Table | null): StoreInfo {
  const info: StoreInfo = { id: storeId(s.name), name: s.name, tips: [], inNote: true, other: false };
  let place = false;
  let distance = false;
  const owned: Partial<Record<"chain" | "market" | "region" | "nextRegion" | "prices", boolean>> = {};
  for (let i = s.start + 1; i <= s.end; i++) {
    const l = lines[i];
    const inTable = !!table && i >= table.header && i <= table.last;
    const label = inTable ? undefined : readLabel(l);
    if (label?.kind === "place" && !place) {
      place = true;
      if (label.value) info.place = label.value;
    } else if (label?.kind === "distance" && !distance) {
      distance = true;
      info.km = parseKm(label.value);
    } else if (
      label &&
      label.kind !== "tip" &&
      label.kind !== "place" &&
      label.kind !== "distance" &&
      !owned[label.kind]
    ) {
      // The lines of a store with fetched prices belong to the plugin: they are no text of the user.
      owned[label.kind] = true;
      if (label.value) info[label.kind] = label.value;
    } else if (label?.kind === "tip") {
      if (label.value) info.tips.push(label.value);
      info.other = true;
    } else if (l.trim()) info.other = true;
  }
  return info;
}

export const fieldsOf = (cells: string[], cols: ColumnIndex): PriceFields => {
  const get = (c: Column) => readCell(cols[c] === undefined ? "" : (cells[cols[c]] ?? ""));
  const src = parseSource(get("source"));
  return {
    store: get("store"),
    item: get("item"),
    brand: get("brand"),
    price: get("price"),
    amount: get("amount"),
    from: get("from"),
    until: get("until"),
    seen: get("seen"),
    source: src.source,
    appOnly: src.appOnly,
  };
};

/** A date for the planner: ISO when readable; an unreadable start or end stays as typed, so the planner takes the offer as unusable. */
const day = (s: string, keep: boolean): string | undefined => parseDateInput(s) ?? (keep && s ? s : undefined);

/** The planner's price row for fields; null when store, item or price cannot be read. */
export function rowOf(f: PriceFields): PriceRow | null {
  const price = parseMoney(f.price);
  const item = ingredientKey(f.item);
  const store = cleanStoreName(f.store);
  if (price === undefined || !item || !store) return null;
  const source = (["manual", "receipt", "flyer", "retailer page"] as PriceSource[]).find((s) => s === f.source);
  return {
    item,
    store: storeId(store),
    price,
    ...(f.amount ? { amount: f.amount } : {}),
    ...(f.brand ? { brand: f.brand } : {}),
    ...(f.from ? { from: day(f.from, true) } : {}),
    ...(f.until ? { until: day(f.until, true) } : {}),
    ...(day(f.seen, false) ? { seen: day(f.seen, false) } : {}),
    ...(source ? { source } : {}),
    ...(f.appOnly ? { appOnly: true } : {}),
  };
}

function readPrices(lines: string[], table: Table | null): PriceEntry[] {
  if (!table) return [];
  const seen = new Map<string, number>();
  const out: PriceEntry[] = [];
  for (let i = table.first; i <= table.last; i++) {
    const raw = lines[i];
    const nth = seen.get(raw) ?? 0;
    seen.set(raw, nth + 1);
    const cells = splitRow(raw);
    if (cells.every((c) => !c)) continue;
    const fields = fieldsOf(cells, table.cols);
    out.push({ raw, nth, fields, row: rowOf(fields) });
  }
  return out;
}

/** The stores and the price book of a Stores note; a store only named in the price book comes after the sections (without place and distance). */
export function parseStoresNote(text: string): StoresNote {
  const lines = linesOf(text);
  const skip = fenced(lines);
  const table = locateTable(lines, skip);
  const stores: StoreInfo[] = [];
  const add = (s: StoreInfo) => {
    if (!stores.some((x) => x.id === s.id)) stores.push(s);
  };
  const prices = readPrices(lines, table);
  const priced = new Set(prices.map((p) => storeId(cleanStoreName(p.fields.store))));
  for (const s of storeSections(lines, skip))
    if (isStore(s, lines, skip, table, priced)) add(readStoreSection(s, lines, table));
  for (const p of prices) {
    const name = cleanStoreName(p.fields.store);
    if (name) add({ id: storeId(name), name, tips: [], inNote: false, other: false });
  }
  return { stores, prices };
}

/** What the planner takes: the stores (a store without distance has no km, never 0) and the price rows that could be read. */
export function plannerData(note: StoresNote): { stores: ShopStore[]; prices: PriceRow[] } {
  return {
    stores: note.stores.map((s) => ({ id: s.id, name: s.name, ...(s.km !== undefined ? { km: s.km } : {}) })),
    prices: note.prices.flatMap((p) => (p.row ? [p.row] : [])),
  };
}

/** The level-2 sections outside code, named like a store (see cleanStoreName); the tick escape of a defused heading is taken off, so a name is plain text everywhere (#293). */
export const storeSections = (lines: string[], skip: boolean[]): Span[] =>
  sectionsOf(lines, skip).map((s) => ({ ...s, name: cleanStoreName(unescapeTicks(s.name)) }));

export { fenced, linesOf };

/** The language the stops section shows: the headers of its table, otherwise its heading; undefined when it has neither or they tie. */
function stopsLang(lines: string[], skip: boolean[]): NoteLang | undefined {
  const { section, table } = locateStops(lines, skip);
  if (table) {
    const words = splitRow(lines[table.header]).map((c) => c.toLowerCase());
    const count = (lang: NoteLang) =>
      STOP_COLUMNS.filter((c) => words.includes(STOP_HEADERS[lang][c].toLowerCase())).length;
    if (count("de") !== count("en")) return count("de") > count("en") ? "de" : "en";
  }
  const name = section && foldName(section.name);
  return name === STOPS_HEADINGS[1] ? "de" : name === STOPS_HEADINGS[0] ? "en" : undefined;
}

/** The language the place keys of the front matter are written in (`ort`, `umkreis` are German); undefined when the note has none. */
function placeLang(lines: string[]): NoteLang | undefined {
  const keys = [...(frontMatter(lines)?.fm.keys() ?? [])];
  const has = (lang: NoteLang) => Object.values(PLACE_KEYS[lang]).some((k) => k !== "radius" && keys.includes(k));
  return keys.includes("umkreis") || has("de") ? "de" : has("en") || keys.includes("radius") ? "en" : undefined;
}

/**
 * The language a Stores note is written in: the headers of its price book table, otherwise the stops table or its heading, otherwise the
 * place keys of its front matter, otherwise its labels (outside code and outside the table), otherwise its title; undefined when it shows
 * none (a new note takes the device's language).
 */
export function detectNoteLang(lines: string[]): NoteLang | undefined {
  const skip = fenced(lines);
  const table = locateTable(lines, skip);
  if (table) {
    const words = splitRow(lines[table.header]).map((c) => c.toLowerCase());
    const count = (lang: NoteLang) => COLUMNS.filter((c) => words.includes(HEADERS[lang][c].toLowerCase())).length;
    return count("de") > count("en") ? "de" : "en";
  }
  const stops = stopsLang(lines, skip) ?? placeLang(lines);
  if (stops) return stops;
  const label = lines
    .map((l, i) => (skip[i] ? undefined : /^\s*[-*]\s+(place|ort|distance|entfernung)\s*:/i.exec(l)?.[1]))
    .find(Boolean);
  if (label) return /^(ort|entfernung)$/i.test(label) ? "de" : "en";
  const title = lines.find((l, i) => !skip[i] && /^#\s+\S/.test(l));
  if (title) return /^#\s+läden\s*$/i.test(title) ? "de" : /^#\s+stores\s*$/i.test(title) ? "en" : undefined;
  return undefined;
}
