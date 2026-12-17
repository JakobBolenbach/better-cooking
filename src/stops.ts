// The stops of the Stores note (issue #322, ADR 0012 D4): the section `## Filialen` / `## Branches` with the table
// `| Kette | Filiale | Adresse | Koordinaten | Id | Nutzen |` (English `| Chain | Store | Address | Coordinates | Id | Use |`). A stop is a store
// the user may drive to; it carries no prices. Reading validates every row, because the table is a note that the user edits and that syncs:
// a value that is there and fails its check (coordinates outside Germany or not a number, an id that does not fit its chain, an unknown Use)
// makes the row invalid, it is not used, not repaired and reported; a value that is missing is not invalid. Three kinds of row: (a) no
// coordinates and no id, (b) an id without coordinates, (c) coordinates and an id (a row with coordinates and no id gets the id `hand:` plus
// the hash of its coordinates). Kinds (a) and (b) are "not on the route", valid and mapped to their chain. Writing is src/stopsWrite.ts,
// the merge of a search src/stopsMerge.ts, the stops the planner sees src/stopsPlan.ts. Pure, no Obsidian. Tested in tests/stops.test.ts.

import { chainOf } from "./chains";
import { MARKET_ID as EDEKA_MARKET_ID } from "./chains/edekaData";
import { MARKET_ID as REWE_MARKET_ID } from "./chains/reweData";
import { MARKET_ID as FRISTO_MARKET_ID } from "./chains/fristoData";
import { MARKET_ID as GLOBUS_MARKET_ID } from "./chains/globusData";
import { STORE_ID } from "./chains/kauflandData";
import { MARKET_ID as PENNY_MARKET_ID } from "./chains/pennyMarkets";
import { fnv1a } from "./fingerprint";
import { cutText, plainLine } from "./lineEscape";
import type { NoteLang } from "./noteFormat";
import { fenced, linesOf, sectionsOf, type Span } from "./noteSections";
import { foldName } from "./shopPrices";
import { STOPS_HEADINGS, headerLookup, isRow, isSeparator, readCell, splitRow } from "./storesCells";
import { formatCoordinates, inGermany, parseCoordinates, roundTo, type LatLng } from "./stopGeo";

export const STOP_COLUMNS = ["chain", "store", "address", "coordinates", "id", "use"] as const;
export type StopColumn = (typeof STOP_COLUMNS)[number];

export const STOP_HEADERS: Record<NoteLang, Record<StopColumn, string>> = {
  en: { chain: "Chain", store: "Store", address: "Address", coordinates: "Coordinates", id: "Id", use: "Use" },
  de: { chain: "Kette", store: "Filiale", address: "Adresse", coordinates: "Koordinaten", id: "Id", use: "Nutzen" },
};

export const stopColumnOf = headerLookup(STOP_COLUMNS, STOP_HEADERS);

/** Whether a stop is a destination: `auto` (the radius search and the plan decide), `yes` (always) or `no` (never). */
export type StopUse = "auto" | "yes" | "no";

/** The words of the Use column as written in each note language; both languages are read. */
export const USE_WORDS: Record<NoteLang, Record<StopUse, string>> = {
  en: { auto: "auto", yes: "yes", no: "no" },
  de: { auto: "auto", yes: "ja", no: "nein" },
};
const USE_BY_WORD = new Map<string, StopUse>(
  (["en", "de"] as const).flatMap((l) => (Object.entries(USE_WORDS[l]) as [StopUse, string][]).map(([u, w]) => [w, u])),
);

/** The Use a cell says (either language, empty is `auto`); undefined for any other text. */
export const useOf = (cell: string): StopUse | undefined =>
  cell.trim() ? USE_BY_WORD.get(cell.trim().toLowerCase()) : "auto";

export interface Stop {
  /** The chain as written ("Penny", "aldi-nord"); empty for a store without a chain. */
  chain: string;
  /** The chain's id when the text names one (`chainOf`), else the text as a slug ("aldi-sued"); undefined for no chain. */
  chainId?: string;
  name: string;
  address: string;
  lat?: number;
  lng?: number;
  /** The chain's market id, `osm:node/<n>`, `osm:way/<n>` or `hand:<hash>`; undefined for kind (a). */
  id?: string;
  use: StopUse;
  /** The selling or offer region of a store section of the beta (`- Region:`, `- Next region:`), read only until the migration; the table has no such column. */
  region?: string;
  nextRegion?: string;
}

export type StopKind = "a" | "b" | "c";
/** (a) no coordinates and no id, (b) an id without coordinates, (c) coordinates (and so an id). */
export const stopKind = (s: Pick<Stop, "id" | "lat">): StopKind => (s.lat !== undefined ? "c" : s.id ? "b" : "a");
/** Kinds (a) and (b) are shown in the list but never routed. */
export const onRoute = (s: Pick<Stop, "id" | "lat">): boolean => s.lat !== undefined;

const MAX = { chain: 40, name: 80, address: 160 } as const;
const MAX_ID = 64;

/** The slug of a chain's name: umlauts spelled out, other characters folded to hyphens ("Aldi Süd" is "aldi-sued"). */
const slug = (s: string): string =>
  s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 31);

/** The chain id of a chain text: a built chain by its names, otherwise the text as a slug; undefined for an empty text. */
export const chainIdOf = (text: string): string | undefined => chainOf(text)?.id ?? (slug(text) || undefined);

/**
 * The id patterns per chain (ADR 0012 "Untrusted input"); a chain not listed takes `SHORT`. The patterns of the chains that have a parser are
 * the parser's own, so the two checks cannot drift apart. A `Map`, because a chain text of a note is untrusted and may be `constructor`.
 * `osm:` and `hand:` ids fit every chain.
 */
const SHORT = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
const CHAIN_ID = new Map<string, RegExp>([
  ["kaufland", STORE_ID],
  ["lidl", /^DE\d{5}$/],
  ["globus", GLOBUS_MARKET_ID],
  ["penny", PENNY_MARKET_ID],
  ["fristo", FRISTO_MARKET_ID],
  ["edeka", EDEKA_MARKET_ID],
  ["rewe", REWE_MARKET_ID],
]);
const OSM_ID = /^osm:(node|way)\/\d{1,12}$/;
const HAND_ID = /^hand:[0-9a-f]{8,16}$/;

/** Is the id a `hand:` id (a store made by hand or by a tap on the map). */
export const isHandId = (id: string | undefined): boolean => id !== undefined && HAND_ID.test(id);

/** Does the id fit the chain (or is it an `osm:` or `hand:` id)? A path, an address or any other shape does not. */
export function idValid(id: string, chainId: string | undefined): boolean {
  if (id.length > MAX_ID) return false;
  return OSM_ID.test(id) || HAND_ID.test(id) || (CHAIN_ID.get(chainId ?? "") ?? SHORT).test(id);
}

/** The id of a stop that has coordinates or an address but no id of a chain: `hand:` plus a hash of the rounded coordinates (or of the address). */
export function handId(source: LatLng | { address: string }): string {
  const text =
    "address" in source
      ? source.address.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim()
      : `${source.lat.toFixed(5)},${source.lng.toFixed(5)}`;
  return `hand:${parseInt(fnv1a(text), 36).toString(16).padStart(8, "0")}`;
}

/**
 * Is the id the chain's own market id (its id pattern, and no `osm:` or `hand:` id)? Only such an id can be asked of the chain's pages,
 * so only such a stop can be the market prices are fetched for (ADR 0012 D1); the other ids serve the route.
 */
export const ownId = (id: string | undefined, chainId: string | undefined): id is string =>
  id !== undefined && !OSM_ID.test(id) && !HAND_ID.test(id) && idValid(id, chainId);

/** The key two stops share when they are the same store: the id, qualified by the chain except for `osm:` and `hand:` ids. */
export const idKey = (chainId: string | undefined, id: string): string =>
  OSM_ID.test(id) || HAND_ID.test(id) ? id : `${chainId ?? ""}|${id}`;

/** A text from a note cell as plain text: the escape of a cell taken off, one line, no control or bidirectional characters, cut. */
export const cellValue = (cell: string, max: number): string => cutText(plainLine(readCell(cell)), max).trim();

export interface StopRow {
  stop: Stop;
  /** The line as written, and its number among identical lines (`nth`): what finds the row again in the note. */
  raw: string;
  nth: number;
  /** Row number in the table body, counting from 1 (what "row 3 of the stops table is invalid" says). */
  index: number;
}

export interface InvalidStopRow {
  index: number;
  raw: string;
  /** The columns whose value is there and fails its check. */
  columns: StopColumn[];
  /** `idKey` of the row's id when that id passes its own check (another column failed): a search must not add the same store a second time. */
  key?: string;
}

/** The stops section's table as it lies in the lines of the note. */
export interface StopsTable {
  section: Span;
  header: number;
  first: number;
  last: number;
  cols: Partial<Record<StopColumn, number>>;
}

/** The stops section (its heading in either language) and its table: the first one whose header names Store and Use. */
export function locateStops(lines: string[], skip: boolean[]): { section?: Span; table?: StopsTable } {
  const section = sectionsOf(lines, skip).find((s) => STOPS_HEADINGS.includes(foldName(s.name)));
  if (!section) return {};
  for (let i = section.start + 1; i < section.end; i++) {
    if (skip[i] || !isRow(lines[i]) || skip[i + 1] || !isSeparator(lines[i + 1])) continue;
    const cols: StopsTable["cols"] = {};
    splitRow(lines[i]).forEach((c, n) => {
      const col = stopColumnOf(c);
      if (col && cols[col] === undefined) cols[col] = n;
    });
    if (cols.store === undefined || cols.use === undefined) continue;
    let last = i + 1;
    while (last + 1 <= section.end && !skip[last + 1] && isRow(lines[last + 1])) last++;
    return { section, table: { section, header: i, first: i + 2, last, cols } };
  }
  return { section };
}

/** The stop of a row's cells, or the columns that fail; undefined stop with no columns: an empty row. */
export function stopOf(cells: string[], cols: StopsTable["cols"]): { stop?: Stop; bad: StopColumn[]; key?: string } {
  const get = (c: StopColumn) => (cols[c] === undefined ? "" : (cells[cols[c]] ?? ""));
  if (STOP_COLUMNS.every((c) => !get(c).trim())) return { bad: [] };
  const bad: StopColumn[] = [];
  const chain = cellValue(get("chain"), MAX.chain);
  const chainId = chainIdOf(chain);
  let coords: LatLng | undefined;
  if (get("coordinates").trim()) {
    const p = parseCoordinates(readCell(get("coordinates")));
    if (p && inGermany(p.lat, p.lng)) coords = { lat: roundTo(p.lat, 5), lng: roundTo(p.lng, 5) };
    else bad.push("coordinates");
  }
  let id: string | undefined = readCell(get("id")).trim() || undefined;
  if (id !== undefined && !idValid(id, chainId)) {
    bad.push("id");
    id = undefined;
  }
  const key = id !== undefined ? idKey(chainId, id) : undefined;
  const use = useOf(readCell(get("use")));
  if (!use) bad.push("use");
  if (bad.length || !use) return { bad, ...(key ? { key } : {}) };
  if (coords && !id) id = handId(coords);
  return {
    bad,
    stop: {
      chain,
      ...(chainId ? { chainId } : {}),
      name: cellValue(get("store"), MAX.name),
      address: cellValue(get("address"), MAX.address),
      ...(coords ? coords : {}),
      ...(id ? { id } : {}),
      use,
    },
  };
}

export interface StopsRead {
  rows: StopRow[];
  invalid: InvalidStopRow[];
  /** The note has a stops section with a table the plugin reads. */
  present: boolean;
}

/** The valid rows of the stops table, in note order, and the rows that are invalid (reported, never used or changed). */
export function readStopsLines(lines: string[]): StopsRead {
  const { table } = locateStops(lines, fenced(lines));
  if (!table) return { rows: [], invalid: [], present: false };
  const seen = new Map<string, number>();
  const rows: StopRow[] = [];
  const invalid: InvalidStopRow[] = [];
  for (let i = table.first; i <= table.last; i++) {
    const raw = lines[i];
    const nth = seen.get(raw) ?? 0;
    seen.set(raw, nth + 1);
    const index = i - table.first + 1;
    const { stop, bad, key } = stopOf(splitRow(raw), table.cols);
    if (stop) rows.push({ stop, raw, nth, index });
    else if (bad.length) invalid.push({ index, raw, columns: bad, ...(key ? { key } : {}) });
  }
  return { rows, invalid, present: true };
}

export const readStops = (text: string): StopsRead => readStopsLines(linesOf(text));

/** The cells a stop is written as, in the note language (text not yet defused: see src/stopsWrite.ts). */
export function stopCells(s: Stop, lang: NoteLang): Record<StopColumn, string> {
  return {
    chain: s.chain,
    store: s.name,
    address: s.address,
    coordinates: s.lat !== undefined && s.lng !== undefined ? formatCoordinates({ lat: s.lat, lng: s.lng }) : "",
    id: s.id ?? "",
    use: USE_WORDS[lang][s.use],
  };
}
