// Writing the fetched-prices note (issue #238, ADR 0012, Storage): the text of the note for a catalog, in the note language. Only rows that
// read back are written (valid, one per Id, offers inside the weeks, at most 1500 rows: offers first, then the newest regular rows), so
// what the plugin writes is always readable by src/priceCatalog.ts. Texts are cut, made one line and defused like imported text, pipes are
// escaped. Pure, no Obsidian. Tested in tests/priceCatalog.test.ts.

import { ingredientKey } from "./ingredientKey";
import { cutText, defuse, defuseInline, oneLine } from "./lineEscape";
import { NOTE_WORDS, type NoteLang } from "./noteFormat";
import { joinRow } from "./storesCells";
import { headerLines } from "./priceCatalogHeader";
import {
  BANNER,
  MAX_BRAND,
  MAX_PRODUCT,
  MAX_ROWS,
  MAX_UNIT_PRICE,
  OFFER_COLUMNS,
  OFFER_HEADERS,
  REGULAR_COLUMNS,
  REGULAR_HEADERS,
  SECTION_WORDS,
  TITLE,
  readAmountCell,
  writeMoney,
  type OfferColumn,
  type RegularColumn,
} from "./priceCatalogCells";
import {
  newestById,
  overlaps,
  readOffer,
  readRegular,
  type Cells,
  type DayRange,
  type PriceCatalog,
  type OfferRow,
  type RegularRow,
} from "./priceCatalog";

const cellOf = (s: string, max: number): string => defuse(cutText(oneLine(s), max));
const money = (n: number | undefined): string => (n === undefined ? "" : writeMoney(n));

function offerCells(o: OfferRow): string[] {
  return [
    cellOf(o.product, MAX_PRODUCT),
    cellOf(o.brand, MAX_BRAND),
    money(o.price),
    money(o.appPrice),
    readAmountCell(o.amount) ?? "",
    cellOf(o.unitPrice, MAX_UNIT_PRICE),
    money(o.deposit),
    o.from,
    o.until,
    o.id,
  ];
}

function regularCells(r: RegularRow): string[] {
  return [
    cellOf(r.product, MAX_PRODUCT),
    cellOf(r.brand, MAX_BRAND),
    money(r.price),
    readAmountCell(r.amount) ?? "",
    cellOf(r.unitPrice, MAX_UNIT_PRICE),
    money(r.deposit),
    r.seen,
    r.kind,
    r.id,
    r.page,
  ];
}

const offerCell =
  (cells: string[]): Cells<OfferColumn> =>
  (c) =>
    cells[OFFER_COLUMNS.indexOf(c)] ?? "";
const regularCell =
  (cells: string[]): Cells<RegularColumn> =>
  (c) =>
    cells[REGULAR_COLUMNS.indexOf(c)] ?? "";

/** The rows that read back: valid, one per Id, offers inside the weeks, at most MAX_ROWS (offers first, then the newest regular rows). */
function writable(c: PriceCatalog): { offers: string[][]; regular: string[][] } {
  const windows = [c.header.week, c.header.preview].filter((w): w is DayRange => !!w);
  const seen = new Set<string>();
  const offers = c.offers.filter((o) => {
    const ok = !seen.has(o.id) && windows.some((w) => overlaps(w, o)) && !!readOffer(offerCell(offerCells(o)));
    if (ok) seen.add(o.id);
    return ok;
  });
  const own = newestById(c.regular).filter((r) => !seen.has(r.id) && readRegular(regularCell(regularCells(r))));
  const kept = offers.slice(0, MAX_ROWS);
  const room = MAX_ROWS - kept.length;
  const regular = own.length > room ? [...own].sort((a, b) => b.seen.localeCompare(a.seen)).slice(0, room) : own;
  return { offers: kept.map(offerCells), regular: regular.map(regularCells) };
}

const table = (head: string[], rows: string[][]): string[] => [
  joinRow(head),
  joinRow(head.map(() => "---")),
  ...rows.map(joinRow),
];

/**
 * The text of the note for a catalog, in the note language. Only rows that read back are written, so the result always parses as the
 * catalog it was made from, minus rows that were invalid, doubled or outside the weeks.
 */
export function formatCatalog(c: PriceCatalog, store: string, lang: NoteLang): string {
  const rows = writable(c);
  const stores = NOTE_WORDS[lang].storesNote;
  const title = cutText(oneLine(store), 80);
  return [
    "---",
    ...headerLines(c.header, { offers: rows.offers.length, regular: rows.regular.length }),
    "---",
    `# ${TITLE[lang](defuseInline(title))}`,
    "",
    BANNER[lang](stores),
    "",
    `## ${SECTION_WORDS[lang].offers}`,
    "",
    ...table(
      OFFER_COLUMNS.map((k) => OFFER_HEADERS[lang][k]),
      rows.offers,
    ),
    "",
    `## ${SECTION_WORDS[lang].regular}`,
    "",
    ...table(
      REGULAR_COLUMNS.map((k) => REGULAR_HEADERS[lang][k]),
      rows.regular,
    ),
    "",
  ].join("\n");
}

/** A stable Id for a row from its parts (the product, the kind, the week ...): readable start, then a hash. Valid for the Id column. */
export function catalogId(...parts: string[]): string {
  let h = 2166136261;
  for (const ch of parts.join("\u0001")) h = Math.imul(h ^ (ch.codePointAt(0) ?? 0), 16777619) >>> 0;
  const slug = ingredientKey(parts[0] ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return `${slug ? `${slug}-` : ""}${h.toString(36)}`;
}
