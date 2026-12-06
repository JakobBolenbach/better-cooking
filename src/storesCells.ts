// Words, cells and numbers of the Stores note (issue #238, ADR 0012): labels and column headers in both languages (read both, write the note
// language), table rows with escaped pipes, prices, distances, dates and the source with its "(app)" suffix. Pure, no Obsidian.
// Used by src/storesNote.ts (reading), src/storesEdit.ts and src/storesFound.ts (writing); `storeHeading` is here so those two need not import each other. Tested in tests/storesNote.test.ts.

import { chainOf } from "./chains";
import { parseDateInput } from "./dates";
import { decimalSeparator } from "./i18n";
import { cutText, defuseInline, unescapeLead, unescapeTicks } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { defuse } from "./recipeNote";
import { cleanStoreName } from "./shopping";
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
  /** The link target of `receipt [[target]]` in the Source cell (ADR 0014): the receipt note a plugin row belongs to; absent for every other row. */
  note?: string;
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

export const LABELS: Record<NoteLang, Record<Exclude<LabelKind, "tip">, string>> = {
  en: {
    place: "Place",
    distance: "Distance",
    chain: "Chain",
    market: "Market",
    region: "Region",
    nextRegion: "Next region",
    prices: "Prices",
  },
  de: {
    place: "Ort",
    distance: "Entfernung",
    chain: "Kette",
    market: "Markt",
    region: "Region",
    nextRegion: "Nächste Region",
    prices: "Preise",
  },
};

/** Heading of the section that holds the price book when the plugin creates it. */
export const PRICE_HEADING: Record<NoteLang, string> = { en: "Prices", de: "Preise" };
/** Headings that are the price book, not a store (folded). */
export const PRICE_HEADINGS = ["prices", "preise", "price book", "preisbuch"];

/** Heading of the section with the product choices table (src/productChoices.ts) when the plugin creates it. */
export const CHOICE_HEADING: Record<NoteLang, string> = { en: "Product choices", de: "Produktwahl" };
/** Headings that are the product choices, not a store (folded). */
export const CHOICE_HEADINGS = ["product choices", "produktwahl"];

/** Heading of the stops section (ADR 0012 D4: the stores that are route stops) when the plugin creates it. */
export const STOPS_HEADING: Record<NoteLang, string> = { en: "Branches", de: "Filialen" };
/** Headings that are the stops section, not a store (folded). */
export const STOPS_HEADINGS = ["branches", "filialen"];

/** A lookup of the column a header cell names, in either language (case folded, trimmed); undefined for anything else. */
export function headerLookup<C extends string>(
  columns: readonly C[],
  headers: Record<NoteLang, Record<C, string>>,
): (cell: string) => C | undefined {
  const byWord = new Map<string, C>(
    (["en", "de"] as const).flatMap((l) => columns.map((c) => [headers[l][c].toLowerCase(), c] as const)),
  );
  return (cell) => byWord.get(cell.trim().toLowerCase());
}

/** The price book column a header cell names, in either language; undefined for anything else. */
export const columnOf = headerLookup(COLUMNS, HEADERS);

/** The lines of a store section: place, distance and tips of the user; chain, market, region and prices link of a store with fetched prices (ADR 0012). */
export type LabelKind = "place" | "distance" | "tip" | "chain" | "market" | "region" | "nextRegion" | "prices";
const LABEL_KIND: Record<string, LabelKind> = {
  place: "place",
  ort: "place",
  distance: "distance",
  entfernung: "distance",
  tip: "tip",
  tipp: "tip",
  chain: "chain",
  kette: "chain",
  market: "market",
  markt: "market",
  region: "region",
  "next region": "nextRegion",
  "nächste region": "nextRegion",
  "naechste region": "nextRegion",
  prices: "prices",
  preise: "prices",
};
const LABEL_LINE =
  /^\s*[-*]\s+(place|ort|distance|entfernung|tipp?|chain|kette|market|markt|region|next[ \t]+region|n(?:ä|ae)chste[ \t]+region|prices|preise)\s*:\s*(.*?)\s*$/i;

/**
 * What the plugin writes after the label of a fetched-prices line: the chain's slug (read in any case and with spaces: "Aldi Nord"; `chainOf` names the chain), the market as "<id> · <label>", a region token with a
 * digit, the one link to the store's prices note. A line with the same label and any other text ("- Prices: rather dear", "- Region: Tuscany")
 * is text of the user and no line of the plugin.
 */
const OWNED_FORM: Record<"market" | "region" | "nextRegion" | "prices", RegExp> = {
  market: /^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}(?:\/[a-z0-9-]{1,60})? · \S.*$/,
  region: /^(?=[^\d]*\d)[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/,
  nextRegion: /^(?=[^\d]*\d)[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/,
  prices: /^\[\[[^[\]|\n]+\]\]$/,
};
/** A chain line: a slug ("aldi-nord", also one that is not built, "rewe"), or a chain's name as a person writes it ("Aldi Nord", "PENNY"). Other text ("not sure") is the user's. */
const CHAIN_FORM = /^[a-z0-9][a-z0-9-]{0,31}$/;
const isChainValue = (v: string): boolean => CHAIN_FORM.test(v) || chainOf(v) !== undefined;

/**
 * A `- Place: …`, `- Distance: …`, `- Tip: …` line, or a `- Chain: …`, `- Market: …`, `- Region: …` or `- Prices: …` line in the form the plugin
 * writes (labels of either language); undefined for any other line.
 */
export function readLabel(line: string): { kind: LabelKind; value: string } | undefined {
  const m = LABEL_LINE.exec(line);
  if (!m) return undefined;
  const kind = LABEL_KIND[m[1].toLowerCase().replace(/[ \t]+/g, " ")];
  const value = readCell(m[2]);
  if (kind === "chain") return isChainValue(value) ? { kind, value } : undefined;
  const form = kind in OWNED_FORM ? OWNED_FORM[kind as keyof typeof OWNED_FORM] : undefined;
  return form && !form.test(value) ? undefined : { kind, value };
}

// ---------------------------------------------------------------- table rows

/**
 * Indexes of the pipes that delimit cells. As in GFM, a run of backslashes before a pipe pairs up from the left: an odd run ends with an
 * escaped pipe (`\|`; `\\\|` is a backslash and a pipe in the cell), an even run leaves the pipe a delimiter.
 */
export function delimiters(s: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.length;) {
    let run = 0;
    while (s[i + run] === "\\") run++;
    if (s[i + run] === "|") {
      if (run % 2 === 0) out.push(i + run);
      i += run + 1;
    } else i += run || 1;
  }
  return out;
}

/** The text of one cell: escaped pipes are pipes, a run of backslashes before the delimiter (or an escaped pipe) is halved. */
function cellOf(raw: string, delimited: boolean): string {
  return raw
    .replace(/(\\+)(\||$)/g, (m, run: string, end: string) =>
      end === "|" ? `${"\\".repeat((run.length - 1) / 2)}|` : delimited ? "\\".repeat(run.length / 2) : m,
    )
    .trim();
}

/** One table row as its cells: trimmed and unescaped. */
export function splitRow(line: string): string[] {
  const t = line.trim();
  const d = delimiters(t);
  const lead = d[0] === 0;
  const ends = lead ? d.slice(1) : d;
  const cells: string[] = [];
  let from = lead ? 1 : 0;
  for (const p of ends) {
    cells.push(cellOf(t.slice(from, p), true));
    from = p + 1;
  }
  if (!(ends.length && ends[ends.length - 1] === t.length - 1)) cells.push(cellOf(t.slice(from), false));
  return cells;
}

export const isRow = (line: string): boolean => line.trimStart().startsWith("|");
export const isSeparator = (line: string): boolean => {
  const cells = splitRow(line);
  return isRow(line) && cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c));
};

/** A pipe becomes `\\|`; backslashes right before it are doubled, so they stay backslashes (GFM). */
export const escapeCell = (s: string): string => s.replace(/(\\*)\|/g, (_m, b: string) => `${b}${b}\\|`);

/** Does the row end with a delimiter (a closing pipe)? */
const closed = (line: string): boolean => {
  const t = line.trimEnd();
  return delimiters(t).at(-1) === t.length - 1 && t.trim() !== "|";
};

/**
 * The row with the text of cell `index` replaced; everything else in the line stays as it is. A row with fewer cells is returned as it is.
 */
export function replaceCell(line: string, index: number, text: string): string {
  const d = delimiters(line);
  if (index >= d.length) return line;
  const to = index + 1 < d.length ? d[index + 1] : line.length;
  const tail = index + 1 < d.length ? " " : "";
  return `${line.slice(0, d[index] + 1)} ${escapeCell(text)}${tail}${line.slice(to)}`;
}

/**
 * The row with a new cell at position `width` (the width of the header the column is added to): cells a user wrote beyond the header
 * move behind it, so they never end up under the new column; a short row is padded with empty cells. The rest of the line stays as it is.
 */
export function insertCell(line: string, width: number, text: string): string {
  const cells = splitRow(line).length;
  const cell = ` ${escapeCell(text)} |`;
  if (cells > width) {
    const at = delimiters(line)[width];
    return `${line.slice(0, at + 1)}${cell}${line.slice(at + 1)}`;
  }
  let out = line;
  for (let i = cells; i <= width; i++) {
    const c = i === width ? cell : "  |";
    out = closed(out) ? `${out.trimEnd()}${c}` : `${out} |${c}`;
  }
  return out;
}

/** A table row from cells; pipes inside a cell are escaped. */
export const joinRow = (cells: string[]): string => `| ${cells.map(escapeCell).join(" | ")} |`;

/** Typed text for a cell: one line, defused like imported text (no embeds, links, fields, comments), start escaped. */
export const cellText = (s: string): string => defuse(s);
/**
 * The text of a cell as it was typed: the escape at its start taken off, and the backslash that `defuse` puts in front of every backtick
 * (no inline code from imported text; backslashes in front of a backtick are doubled) taken off again, so a text that is written, read and written again stays the same.
 */
export const readCell = (s: string): string => unescapeTicks(unescapeLead(s));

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

/** A link target the plugin writes: plain text of a path, no bracket, pipe, heading or block mark, no line break (so it cannot break the cell or the link). */
export const linkTarget = (s: string | undefined): string | undefined => {
  const t = (s ?? "").trim();
  return t && t.length <= 200 && !/[[\]|#^\r\n\u200b]/.test(t) ? t : undefined;
};

/** `receipt [[target]]` (the word in either language, an alias or heading after the target is dropped): the target, else undefined. */
const LINKED = /^(receipt|beleg|kassenbon)\s*\[\[([^\]]*)\]\]$/i;

/**
 * The source of a price from its cell: the canonical value (either language) or the typed text; `appOnly` for the suffix "(app)";
 * `note` for the structured form `receipt [[note]]`, which a row of the plugin carries (ADR 0014). Other text with a link stays free text.
 */
export function parseSource(cell: string): { source: string; appOnly: boolean; note?: string } {
  const m = /^(.*?)\s*\(\s*app\s*\)$/i.exec(cell.trim());
  const text = (m ? m[1] : cell).trim();
  const linked = LINKED.exec(text);
  const note = linked ? linkTarget(linked[2].split("|")[0].split("#")[0]) : undefined;
  if (note) return { source: "receipt", appOnly: !!m, note };
  const known = SOURCES.find((s) => SOURCE_WORDS[s].includes(text.toLowerCase()));
  return { source: known ?? text, appOnly: !!m };
}

/**
 * The source cell: a canonical source in the note language, other text as typed, with " (app)" for an app-only price. The link of a
 * receipt row is written as it is (never through `defuse`, which would break it) and only after the receipt word.
 */
export function formatSource(source: string, appOnly: boolean, lang: NoteLang, note?: string): string {
  const text = source.trim();
  const known = SOURCES.find((s) => s === text);
  const target = known === "receipt" ? linkTarget(note) : undefined;
  const word = known ? WRITTEN[lang][known] : cellText(text);
  const written = target ? `${word} [[${target}]]` : word;
  return appOnly ? `${written} (app)`.trim() : written;
}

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
