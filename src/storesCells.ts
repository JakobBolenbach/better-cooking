// Words, cells and numbers of the Stores note (issue #238, ADR 0012): labels and column headers in both languages (read both, write the note
// language), table rows with escaped pipes, prices, distances, dates and the source with its "(app)" suffix. Pure, no Obsidian.
// Used by src/storesNote.ts (reading) and src/storesEdit.ts (writing). Tested in tests/storesNote.test.ts.

import { parseDateInput } from "./dates";
import { decimalSeparator } from "./i18n";
import { unescapeLead } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { defuse } from "./recipeNote";
import type { PriceSource } from "./shopPrices";

export const COLUMNS = ["store", "item", "brand", "price", "amount", "from", "until", "seen", "source"] as const;
export type Column = (typeof COLUMNS)[number];

/** The cells of a price book row as text (what the page edits); `source` is a canonical PriceSource or the typed text. */
export interface PriceFields {
  store: string;
  item: string;
  brand: string;
  price: string;
  amount: string;
  from: string;
  until: string;
  seen: string;
  source: string;
  appOnly: boolean;
}

export const HEADERS: Record<NoteLang, Record<Column, string>> = {
  en: {
    store: "Store",
    item: "Item",
    brand: "Brand",
    price: "Price",
    amount: "Amount",
    from: "From",
    until: "Until",
    seen: "Seen",
    source: "Source",
  },
  de: {
    store: "Laden",
    item: "Artikel",
    brand: "Marke",
    price: "Preis",
    amount: "Menge",
    from: "Ab",
    until: "Bis",
    seen: "Gesehen",
    source: "Quelle",
  },
};

export const LABELS: Record<NoteLang, { place: string; distance: string }> = {
  en: { place: "Place", distance: "Distance" },
  de: { place: "Ort", distance: "Entfernung" },
};

/** Heading of the section that holds the price book when the plugin creates it. */
export const PRICE_HEADING: Record<NoteLang, string> = { en: "Prices", de: "Preise" };
/** Headings that are the price book, not a store (folded). */
export const PRICE_HEADINGS = ["prices", "preise", "price book", "preisbuch"];

const COLUMN_BY_WORD = new Map<string, Column>(
  (["en", "de"] as const).flatMap((l) => COLUMNS.map((c) => [HEADERS[l][c].toLowerCase(), c] as const)),
);

/** The column a header cell names, in either language; undefined for anything else. */
export const columnOf = (cell: string): Column | undefined => COLUMN_BY_WORD.get(cell.trim().toLowerCase());

export type LabelKind = "place" | "distance" | "tip";
const LABEL_KIND: Record<string, LabelKind> = {
  place: "place",
  ort: "place",
  distance: "distance",
  entfernung: "distance",
  tip: "tip",
  tipp: "tip",
};
const LABEL_LINE = /^\s*[-*]\s+(place|ort|distance|entfernung|tipp?)\s*:\s*(.*?)\s*$/i;

/** A `- Place: …`, `- Distance: …` or `- Tip: …` line (labels of either language); undefined for any other line. */
export function readLabel(line: string): { kind: LabelKind; value: string } | undefined {
  const m = LABEL_LINE.exec(line);
  return m ? { kind: LABEL_KIND[m[1].toLowerCase()], value: unescapeLead(m[2]) } : undefined;
}

// ---------------------------------------------------------------- table rows

/**
 * One table row as its cells: trimmed and unescaped. As in GFM, a run of backslashes before a pipe pairs up from the left: an odd run
 * ends with an escaped pipe (`\|`, `\\\|` is a backslash and a pipe in the cell), an even run leaves the pipe a delimiter.
 */
export function splitRow(line: string): string[] {
  const t = line.trim();
  const cells: string[] = [];
  let cur = "";
  let closed = false;
  for (let i = t.startsWith("|") ? 1 : 0; i < t.length;) {
    closed = false;
    let run = 0;
    while (t[i + run] === "\\") run++;
    if (run > 0 && t[i + run] === "|") {
      cur += "\\".repeat(Math.floor(run / 2));
      if (run % 2) cur += "|";
      else {
        cells.push(cur.trim());
        cur = "";
        closed = true;
      }
      i += run + 1;
    } else if (run > 0) {
      cur += t.slice(i, i + run);
      i += run;
    } else if (t[i] === "|") {
      cells.push(cur.trim());
      cur = "";
      closed = true;
      i++;
    } else cur += t[i++];
  }
  if (!closed) cells.push(cur.trim());
  return cells;
}

export const isRow = (line: string): boolean => line.trimStart().startsWith("|");
export const isSeparator = (line: string): boolean => {
  const cells = splitRow(line);
  return isRow(line) && cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c));
};

/** A pipe becomes `\\|`; backslashes right before it are doubled, so they stay backslashes (GFM). */
const escapeCell = (s: string): string => s.replace(/(\\*)\|/g, (_m, b: string) => `${b}${b}\\|`);

/** A table row from cells; pipes inside a cell are escaped. */
export const joinRow = (cells: string[]): string => `| ${cells.map(escapeCell).join(" | ")} |`;

/** Typed text for a cell: one line, defused like imported text (no embeds, links, fields, comments), start escaped. */
export const cellText = (s: string): string => defuse(s);
/** The text of a cell as it was typed (the escape at its start taken off). */
export const readCell = (s: string): string => unescapeLead(s);

// ---------------------------------------------------------------- numbers

/** A price: "1,49", "1.49", "1,49 €", "€ 1.49", "1.234,50" (the last separator is the decimal one); undefined for anything else. */
export function parseMoney(s: string): number | undefined {
  const t = s.replace(/€|\beur(?:o)?\b/gi, "").replace(/\s+/g, "");
  if (!/^\d[\d.,]*$/.test(t)) return undefined;
  const cut = Math.max(t.lastIndexOf(","), t.lastIndexOf("."));
  if (cut < 0) return Number(t);
  if (t.split(t[cut]).length > 2) return undefined; // "1,5,5": not a number
  const v = Number(`${t.slice(0, cut).replace(/[.,]/g, "")}.${t.slice(cut + 1)}`);
  return Number.isFinite(v) ? v : undefined;
}

/** A distance in km: "3", "3.5", "3,5 km"; undefined for anything else. */
export function parseKm(s: string): number | undefined {
  const m = /^(\d+(?:[.,]\d+)?)\s*(?:km)?$/i.exec(s.trim());
  return m ? Number(m[1].replace(",", ".")) : undefined;
}

const decimal = (n: number, lang: NoteLang): string => String(n).replace(".", decimalSeparator(lang));
/** A price as written in the note: two decimals, the separator of the note language. */
export const formatMoney = (n: number, lang: NoteLang): string => n.toFixed(2).replace(".", decimalSeparator(lang));
export const formatKm = (n: number, lang: NoteLang): string => `${decimal(n, lang)} km`;

/** A date as written in the note: YYYY-MM-DD when it can be read, the typed text otherwise. */
export const formatDate = (s: string): string => parseDateInput(s) ?? s.trim();

// ---------------------------------------------------------------- source

const SOURCE_WORDS: Record<PriceSource, string[]> = {
  manual: ["manual", "manuell"],
  receipt: ["receipt", "beleg", "kassenbon"],
  flyer: ["flyer", "prospekt"],
  "retailer page": ["retailer page", "händlerseite", "haendlerseite"],
};
const WRITTEN: Record<NoteLang, Record<PriceSource, string>> = {
  en: { manual: "manual", receipt: "receipt", flyer: "flyer", "retailer page": "retailer page" },
  de: { manual: "manuell", receipt: "Kassenbon", flyer: "Prospekt", "retailer page": "Händlerseite" },
};
export const SOURCES = Object.keys(SOURCE_WORDS) as PriceSource[];

/** The source of a price from its cell: the canonical value (either language) or the typed text; `appOnly` for the suffix "(app)". */
export function parseSource(cell: string): { source: string; appOnly: boolean } {
  const m = /^(.*?)\s*\(\s*app\s*\)$/i.exec(cell.trim());
  const text = (m ? m[1] : cell).trim();
  const known = SOURCES.find((s) => SOURCE_WORDS[s].includes(text.toLowerCase()));
  return { source: known ?? text, appOnly: !!m };
}

/** The source cell: a canonical source in the note language, other text as typed, with " (app)" for an app-only price. */
export function formatSource(source: string, appOnly: boolean, lang: NoteLang): string {
  const text = source.trim();
  const known = SOURCES.find((s) => s === text);
  const written = known ? WRITTEN[lang][known] : cellText(text);
  return appOnly ? `${written} (app)`.trim() : written;
}

// ---------------------------------------------------------------- language of the note

/** The language a Stores note is written in: its column headers, otherwise its labels; undefined when it shows neither (a new note takes the device's). */
export function detectNoteLang(lines: string[]): NoteLang | undefined {
  for (const l of lines) {
    if (!isRow(l)) continue;
    const words = splitRow(l).map((c) => c.toLowerCase());
    for (const lang of ["de", "en"] as const)
      if (words.includes(HEADERS[lang].price.toLowerCase()) && words.includes(HEADERS[lang].store.toLowerCase()))
        return lang;
  }
  for (const l of lines) {
    const k = /^\s*[-*]\s+(place|ort|distance|entfernung)\s*:/i.exec(l)?.[1].toLowerCase();
    if (k) return k === "ort" || k === "entfernung" ? "de" : "en";
  }
  const title = lines.find((l) => /^#\s+\S/.test(l));
  if (title) return /^#\s+läden\s*$/i.test(title) ? "de" : /^#\s+stores\s*$/i.test(title) ? "en" : undefined;
  return undefined;
}
