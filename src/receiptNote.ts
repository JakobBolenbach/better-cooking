// The receipt note (ADR 0014, "Receipt notes"): the marker that makes a note the plugin's receipt, the file name, the front matter fields in their
// order, the `Lines` table in the note language and the reading of both back. Pure, no Obsidian; the writes are src/receiptsService.ts. The marker
// is `better-cooking: receipt`, the first key of the front matter; every reader goes by it, never by the folder. Text from a PDF is untrusted: the
// chain and the file name are cut to a safe set, printed names are defused and their pipes escaped. Tested in tests/receiptNote.test.ts.
import { chainOf } from "./chains";
import { cutText } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { joinRow, cellText, isRow, isSeparator, parseMoney, readCell, splitRow } from "./storesCells";
import { centsNumber, formatCents, formatQty, parseQty } from "./receipts/amounts";
import { checkValue, depositSum } from "./receipts/sumCheck";
import type { LineKind, Receipt, ReceiptLine, ReceiptSource } from "./receipts/types";
import { ownValue } from "./ownKeys";

export const RECEIPT_KEY = "better-cooking";
export const RECEIPT_VALUE = "receipt";
export const RECEIPT_FORMAT = 1;
/** The front matter a new receipt note starts with: only the marker, so a note is the plugin's from its first write. The rest goes through `processFrontMatter`. */
export const MARKER_HEAD = `---\n${RECEIPT_KEY}: ${RECEIPT_VALUE}\n---\n`;

// ---------------------------------------------------------------- the marker

const unquoted = (v: string): string => v.trim().replace(/^(["'])(.*)\1$/, "$2");

/** The simple `key: value` lines of the front matter at the start of `text` (anything else is skipped); null without a front matter. */
export function readHead(text: string): Record<string, string> | null {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/, 80);
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) return null;
  const out: Record<string, string> = {};
  for (const l of lines.slice(1, end)) {
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l);
    if (m && !(m[1] in out)) out[m[1]] = unquoted(m[2]);
  }
  return out;
}

/** The head of the file carries the marker (the key and the word, as the plugin writes them). */
export const hasReceiptMarker = (text: string): boolean => readHead(text)?.[RECEIPT_KEY] === RECEIPT_VALUE;

// ---------------------------------------------------------------- untrusted names

const SAFE = /[^\p{L}\p{N} .-]/gu;
const MAX_CHAIN = 30;

/** A chain the plugin knows by its display name; anything else cut to letters, digits, space, `.` and `-`, at most 30 characters (never `/`, `\`, `..`, `:`, `#`, `[`, `]`, `|`). */
export function safeChain(raw: string): string {
  const known = chainOf(raw.trim())?.name;
  if (known) return known;
  const cut = raw
    .normalize("NFC")
    .replace(SAFE, "")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+/g, " ")
    .trim();
  return cutText(cut, MAX_CHAIN)
    .replace(/^[. -]+|[. -]+$/g, "")
    .trim();
}

/** Is the chain one the plugin knows? The review asks the user to confirm any other. */
export const chainKnown = (chain: string): boolean => !!chainOf(chain);

// ---------------------------------------------------------------- dedup and file name

/** A 64 bit hash in 16 hex characters (two FNV-1a runs with different seeds). A duplicate check, not a secret. */
export function hex64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0xdeadbeef;
  for (const x of bytes) {
    a = Math.imul(a ^ x, 0x01000193) >>> 0;
    b = Math.imul(b ^ x, 0x85ebca6b) >>> 0;
    b ^= b >>> 13;
  }
  return a.toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

/**
 * The dedup hash: chain, date, time, total and number of lines and nothing else (ADR 0014 Privacy: no TSE data, no card or customer number, not even as
 * a hash). Every input is in the front matter in plain text anyway.
 */
export const dedupOf = (r: Pick<Receipt, "chain" | "date" | "time" | "totalCents" | "lines">): string =>
  hex64([r.chain, r.date, r.time ?? "", r.totalCents, r.lines.length].join("\n"));

/** The file name (without `.md`) of try `n`: `YYYY-MM-DD <Chain> <short id>`; the id has 6 hex characters, then 8, then a counter. */
export function receiptFileBase(r: Pick<Receipt, "chain" | "date">, dedup: string, n: number): string {
  const base = `${r.date} ${r.chain || "Receipt"}`;
  if (n === 0) return `${base} ${dedup.slice(0, 6)}`;
  if (n === 1) return `${base} ${dedup.slice(0, 8)}`;
  return `${base} ${dedup.slice(0, 8)} ${n - 1}`;
}

/** The year folder of a receipt: the four digits of its date. */
export const yearOf = (r: Pick<Receipt, "date">): string => /^(\d{4})-/.exec(r.date)?.[1] ?? "0000";

// ---------------------------------------------------------------- front matter

export interface NoteMeta {
  source: ReceiptSource;
  /** The link to the kept original, only if the user chose to keep it. */
  original?: string;
}

/** The fields in the order they are written: the marker first, plain values only (Dataview and Bases read them). Absent fields are left out. */
export function frontMatterOf(r: Receipt, meta: NoteMeta): Record<string, string | number | string[]> {
  const deposit = depositSum(r.lines);
  return {
    [RECEIPT_KEY]: RECEIPT_VALUE,
    format: RECEIPT_FORMAT,
    chain: r.chain,
    date: r.date,
    ...(r.time ? { time: r.time } : {}),
    total: centsNumber(r.totalCents),
    currency: "EUR",
    ...(r.payment.length ? { payment: r.payment.length === 1 ? r.payment[0] : [...r.payment] } : {}),
    ...(deposit ? { deposit: centsNumber(deposit) } : {}),
    source: meta.source,
    parser: r.parser,
    check: checkValue(r),
    dedup: dedupOf(r),
    ...(meta.original ? { original: meta.original } : {}),
  };
}

// ---------------------------------------------------------------- the table

const COLUMNS = [
  "name",
  "qty",
  "unit",
  "unitPrice",
  "total",
  "discount",
  "deposit",
  "vat",
  "pack",
  "item",
  "kind",
] as const;
type Column = (typeof COLUMNS)[number];

export const HEADERS: Record<NoteLang, Record<Column, string>> = {
  en: {
    name: "Printed name",
    qty: "Qty",
    unit: "Unit",
    unitPrice: "Unit price",
    total: "Total",
    discount: "Discount",
    deposit: "Deposit",
    vat: "VAT",
    pack: "Pack",
    item: "Item",
    kind: "Kind",
  },
  de: {
    name: "Gedruckter Name",
    qty: "Menge",
    unit: "Einheit",
    unitPrice: "Einzelpreis",
    total: "Summe",
    discount: "Rabatt",
    deposit: "Pfand",
    vat: "MwSt",
    pack: "Packung",
    item: "Artikel",
    kind: "Art",
  },
};

export const SECTION: Record<NoteLang, string> = { en: "Lines", de: "Positionen" };
const NOTES: Record<NoteLang, string> = { en: "Notes", de: "Notizen" };
const KIND_WORDS: Record<string, LineKind> = {
  regular: "regular",
  normal: "regular",
  offer: "offer",
  angebot: "offer",
};
const sep = (lang: NoteLang): "," | "." => (lang === "de" ? "," : ".");

/** A printed name as a cell: one line, defused like an import (no link, embed or field), pipes escaped by the row. */
const nameCell = (s: string): string => cellText(cutText(s, 120));
/** A cell the user typed (item, pack): one defused line. */
const textCell = (s: string): string => cellText(cutText(s, 60));

function rowOf(l: ReceiptLine, lang: NoteLang): string {
  const money = (c: number | undefined) => (c === undefined ? "" : formatCents(c, sep(lang)));
  return joinRow([
    nameCell(l.name),
    l.qty === undefined ? "" : formatQty(l.qty, sep(lang)),
    l.unit ? textCell(l.unit) : "",
    money(l.unitCents),
    money(l.totalCents),
    money(l.discountCents),
    money(l.depositCents),
    textCell(l.vat ?? ""),
    textCell(l.pack),
    textCell(l.item),
    l.kind,
  ]);
}

/** The body of a new note: the title line, the `Lines` section with its table, and the free section the plugin never touches. */
export function noteBody(r: Receipt, lang: NoteLang): string {
  const head = COLUMNS.map((c) => HEADERS[lang][c]);
  const lines = [
    `# ${r.chain || "Receipt"} ${r.date}`,
    "",
    `## ${SECTION[lang]}`,
    "",
    joinRow(head),
    joinRow(head.map(() => "---")),
    ...r.lines.map((l) => rowOf(l, lang)),
    "",
    `## ${NOTES[lang]}`,
    "",
  ];
  return lines.join("\n");
}

/** The whole text of a new note (the marker head and the body). */
export const noteText = (r: Receipt, lang: NoteLang): string => `${MARKER_HEAD}\n${noteBody(r, lang)}`;

/** The column of each header text, in either language. */
function columnOf(header: string): Column | undefined {
  const key = header.trim().toLowerCase();
  return COLUMNS.find((c) => HEADERS.en[c].toLowerCase() === key || HEADERS.de[c].toLowerCase() === key);
}

/** A money cell or front matter value in whole cents (sign kept); undefined when empty or not a number. */
export const readMoney = (s: string): number | undefined => {
  const v = s.trim() === "" ? undefined : parseMoney(s.replace(/^-/, ""));
  return v === undefined ? undefined : (s.trim().startsWith("-") ? -1 : 1) * Math.round(v * 100);
};

/** The rows of the `Lines` table of a note (either language); an empty list when there is none. A bad cell reads as empty, never as a guess. */
export function readLines(text: string): ReceiptLine[] {
  const rows = text.split(/\r\n|\n|\r/);
  const head = rows.findIndex((l, i) => isRow(l) && rows[i + 1] !== undefined && isSeparator(rows[i + 1]));
  if (head < 0) return [];
  const cols = splitRow(rows[head]).map(columnOf);
  // A table of another kind (no printed name or no total column) is no `Lines` table.
  if (!cols.includes("name") || !cols.includes("total")) return [];
  const out: ReceiptLine[] = [];
  for (const row of rows.slice(head + 2)) {
    if (!isRow(row)) break;
    const cells = splitRow(row);
    const get = (c: Column): string => {
      const i = cols.indexOf(c);
      return i < 0 ? "" : readCell(cells[i] ?? "");
    };
    const qty = parseQty(get("qty"));
    out.push({
      name: get("name"),
      ...(qty === undefined ? {} : { qty }),
      ...(get("unit") ? { unit: get("unit") } : {}),
      ...pick("unitCents", readMoney(get("unitPrice"))),
      ...pick("totalCents", readMoney(get("total"))),
      ...pick("discountCents", readMoney(get("discount"))),
      ...pick("depositCents", readMoney(get("deposit"))),
      ...(get("vat") ? { vat: get("vat") } : {}),
      pack: get("pack"),
      item: get("item"),
      kind: ownValue(KIND_WORDS, get("kind").toLowerCase()) ?? "",
    });
  }
  return out;
}

const pick = <K extends string>(key: K, v: number | undefined): Partial<Record<K, number>> =>
  v === undefined ? {} : ({ [key]: v } as Record<K, number>);

// ---------------------------------------------------------------- before it is written

/** A date as YYYY-MM-DD that exists in the calendar. */
export function validDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  // setUTCFullYear, because Date.UTC reads the years 0 to 99 as 1900 to 1999 (a date typed digit by digit passes 0002).
  const d = new Date(0);
  d.setUTCFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** A time as HH:MM. */
export const validTime = (s: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** What stops a receipt from being saved: the chain is empty after the safe cut, the date or time is not one, there is no line. Empty list: it can be saved. */
export function problems(r: Receipt): ("chain" | "date" | "time" | "lines")[] {
  return [
    ...(safeChain(r.chain) ? [] : (["chain"] as const)),
    ...(validDate(r.date) ? [] : (["date"] as const)),
    ...(!r.time || validTime(r.time) ? [] : (["time"] as const)),
    ...(r.lines.length ? [] : (["lines"] as const)),
  ];
}

/** The receipt as it is written: the chain cut to the safe set, texts trimmed and capped. Never changes an amount. */
export const finalize = (r: Receipt): Receipt => ({
  ...r,
  chain: safeChain(r.chain),
  lines: r.lines.map((l) => ({
    ...l,
    name: cutText(l.name.trim(), 120),
    pack: cutText(l.pack.trim(), 30),
    item: cutText(l.item.trim(), 60),
  })),
});
