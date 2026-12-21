// The front matter of the fetched-prices note (issue #238, ADR 0012, Storage): reading it with every value in its exact form (a value that
// is not is no front matter of ours) and writing it. Flat `key: value` lines and block lists only. Pure, no Obsidian. Used by
// src/priceCatalog.ts and src/priceCatalogWrite.ts. Tested in tests/priceCatalog.test.ts.

import { readCause } from "./fetchCause";
import { isoDay } from "./shopPrices";
import { yaml } from "./yamlValue";
import {
  MARKER,
  MAX_MISSES,
  MAX_SOURCES,
  readDay,
  readFlyerId,
  readTried,
  readParser,
  readResult,
  readMarket,
  readSlug,
  readSource,
  readStamp,
  readToken,
  type FetchResult,
} from "./priceCatalogCells";

/** Both ends are ISO days; `from` is not after `until`. */
export interface DayRange {
  from: string;
  until: string;
}

export interface CatalogHeader {
  /** The chain's slug ("penny", "aldi-nord"). */
  chain: string;
  /** `chain`: the note is a note per chain (ADR 0012 D1); no format line: a note per store of the beta (D15). Exactly this word, in every note language. */
  format?: "chain";
  /** The note was only ever written by the reference fetch (ADR 0012 D9: regular prices for items no chain of the plan prices): it says nothing about a store near the user and makes no plan candidate (src/chainPlanInput.ts). A fetch of the chain proper removes it. */
  reference?: true;
  /** The representative market of the chain (D1) and its selling region (Penny); `nextRegion` is the region of next week when the chain moves the market. */
  market?: string;
  region?: string;
  nextRegion?: string;
  /** The last fetch that worked: a day, or a day with the time ("2026-12-01T18:04"). */
  fetched?: string;
  /** The current offer week of the chain (Monday to Sunday unless the parser says otherwise) and the preview week the page also showed. */
  week?: DayRange;
  preview?: DayRange;
  /** The last attempt and what came of it. */
  attempt?: { day: string; result: FetchResult };
  /** Why the last attempt failed (`offline` or `error` only; gone with the next attempt): `timeout`, `server`, `offline`, `unexpected`, a `net::ERR_…` code or the class name of a code error (src/fetchCause.ts). */
  error?: string;
  /** The day the regular prices of a chain with its own host for them (Aldi Süd) were refused or changed: they are not asked for again for 7 days; the offers go on. */
  regularHold?: string;
  /** The id of the document the offers were read from (Lidl: the flyer's slug); an unchanged one is not read again. */
  flyer?: string;
  /** The last document that was downloaded and read, "id@parser", also when nothing of it was kept (Lidl): it is not downloaded again for the same parser. */
  tried?: string;
  /** How many rows of that document were read but not kept (Lidl's flyer: unclear layout, no unit price check). */
  dropped?: number;
  /** The row count the "30 percent" rule compares with. */
  baseline?: number;
  /** Addresses the rows came from (https only). */
  sources: string[];
  parser?: string;
  /** Items remembered as not found at this chain: the item key and the day it was looked for. */
  misses: { key: string; day: string }[];
  /** Markets that are no longer in the chain's market list, with the day that was found out (D14): the choice of the market skips them for 7 days. */
  unlisted?: { id: string; day: string }[];
  /** The offer region of the markets the plugin knows one for (market id, region, next region): "Find stores" (into a note that is there), the first run (from the stores a search found, src/searchState.ts) and the migration write it, a run keeps it (Lidl's flyer region, Penny's selling region); the stops table has no column for it. */
  regions?: { id: string; region: string; nextRegion?: string }[];
  /** Paths of the old notes per store that the migration listed and could not remove (D15): they never block the chain's fetch. */
  migratedLeft?: string[];
}

/** At most this many unlisted markets and left notes are kept. */
export const MAX_UNLISTED = 20;
export const MAX_LEFT = 50;
export const MAX_REGIONS = 40;

// ---------------------------------------------------------------- front matter

export type Fm = Map<string, string | string[]>;

/** Flat `key: value` lines and block lists (`key:` and indented `- item` lines); anything else, or a key twice, is no front matter of ours. */
export function frontMatter(lines: string[]): { fm: Fm; end: number } | null {
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) return null;
  const fm: Fm = new Map();
  let key = "";
  for (let i = 1; i < end; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    const item = /^\s+-\s+(.*)$/.exec(l);
    if (item) {
      const cur = fm.get(key);
      if (!Array.isArray(cur)) return null;
      cur.push(item[1].trim());
      continue;
    }
    const m = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(l);
    if (!m || fm.has(m[1])) return null;
    key = m[1];
    fm.set(key, m[2].trim() === "" ? [] : m[2].trim());
  }
  return { fm, end };
}

/** A value as the text it says: a JSON string is unquoted; undefined when a quoted value is no string. */
export function unquote(v: string): string | undefined {
  if (!v.startsWith('"')) return v;
  try {
    const s: unknown = JSON.parse(v);
    return typeof s === "string" ? s : undefined;
  } catch {
    return undefined;
  }
}

/** The front matter carries our marker. */
export const marked = (fm: Fm): boolean => {
  const v = fm.get("better-cooking");
  return typeof v === "string" && unquote(v) === MARKER;
};

const dayCount = (s: string): number => isoDay(s) ?? 0;

export function readRange(s: string): DayRange | undefined {
  const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(s);
  const from = m && readDay(m[1]);
  const until = m && readDay(m[2]);
  return from && until && from <= until && dayCount(until) - dayCount(from) <= 31 ? { from, until } : undefined;
}

const hasControl = (s: string): boolean => [...s].some((ch) => (ch.codePointAt(0) ?? 0) < 32);

export function readMiss(s: string): { key: string; day: string } | undefined {
  const text = unquote(s);
  const cut = text?.lastIndexOf(" ") ?? -1;
  const key = text?.slice(0, cut).trim();
  const day = text && readDay(text.slice(cut + 1));
  return key && day && key.length <= 60 && !hasControl(key) ? { key, day } : undefined;
}

/** An entry of `unlisted:`: "<market id> <YYYY-MM-DD>" (quoted or not). */
export function readUnlisted(s: string): { id: string; day: string } | undefined {
  const text = unquote(s);
  const cut = text?.lastIndexOf(" ") ?? -1;
  const id = text && readMarket(text.slice(0, cut));
  const day = text && readDay(text.slice(cut + 1));
  return id && day ? { id, day } : undefined;
}

/** An entry of `regions:`: "<market id> <region>" or "<market id> <region> <next region>" (quoted or not). */
export function readRegionEntry(s: string): { id: string; region: string; nextRegion?: string } | undefined {
  const parts = (unquote(s) ?? "").split(" ");
  if (parts.length < 2 || parts.length > 3) return undefined;
  const id = readMarket(parts[0]);
  const region = readToken(parts[1]);
  const next = parts[2] === undefined ? undefined : readToken(parts[2]);
  if (!id || !region || (parts[2] !== undefined && !next)) return undefined;
  return { id, region, ...(next ? { nextRegion: next } : {}) };
}

/** An entry of `migrated-left:`: a JSON string, the path of a note as the vault names it. */
export function readLeftPath(s: string): string | undefined {
  if (!s.startsWith('"')) return undefined;
  const path = unquote(s);
  const ok =
    path !== undefined &&
    path.length <= 200 &&
    /\.md$/i.test(path) &&
    !hasControl(path) &&
    !path.split("/").some((p) => p === ".." || p === ".");
  return ok ? path : undefined;
}

const COUNT = /^\d{1,4}$/;
const readCount = (s: string): number | undefined => (COUNT.test(s) ? Number(s) : undefined);

/** `{ key: value }`, or nothing for an undefined value (so the key is not there at all). */
export const optional = <K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } =>
  (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };

export interface Parsed {
  header: CatalogHeader;
  offers: number;
  regular: number;
}

/** The header and the two counts; null when a value is not in its exact form or a required one is missing. */
export function readHeader(fm: Fm): Parsed | null {
  let ok = true;
  const raw = (k: string): string | undefined => {
    const v = fm.get(k);
    if (v === undefined || (Array.isArray(v) && !v.length)) return undefined;
    const s = Array.isArray(v) ? undefined : unquote(v);
    if (s === undefined) ok = false;
    return s;
  };
  const opt = <T>(k: string, read: (s: string) => T | undefined): T | undefined => {
    const s = raw(k);
    if (s === undefined || s === "") return undefined;
    const r = read(s);
    if (r === undefined) ok = false;
    return r;
  };
  const list = <T>(k: string, read: (s: string) => T | undefined, max: number): T[] => {
    const v = fm.get(k);
    if (v === undefined) return [];
    if (!Array.isArray(v)) {
      ok = false;
      return [];
    }
    const out = v.map(read);
    if (out.some((x) => x === undefined) || out.length > max) ok = false;
    return out.filter((x): x is T => x !== undefined);
  };
  const chain = opt("chain", readSlug);
  const format = opt("format", (v) => (v === "chain" ? ("chain" as const) : undefined));
  const reference = opt("reference", (v) => (v === "true" ? ("true" as const) : undefined));
  const day = opt("attempt", readDay);
  const result = opt("result", readResult);
  const header: CatalogHeader = {
    chain: chain ?? "",
    ...optional("format", format),
    ...(reference ? { reference: true as const } : {}),
    ...optional("market", opt("market", readMarket)),
    ...optional("region", opt("region", readToken)),
    ...optional("nextRegion", opt("next-region", readToken)),
    ...optional("fetched", opt("fetched", readStamp)),
    ...optional("week", opt("week", readRange)),
    ...optional("preview", opt("preview", readRange)),
    ...(day && result ? { attempt: { day, result } } : {}),
    ...optional("error", opt("error", readCause)),
    ...optional("regularHold", opt("regular-hold", readDay)),
    ...optional("flyer", opt("flyer", readFlyerId)),
    ...optional("tried", opt("tried", readTried)),
    ...optional("dropped", opt("dropped", readCount)),
    ...optional("baseline", opt("baseline", readCount)),
    sources: list("sources", (s) => readSource(unquote(s) ?? ""), MAX_SOURCES),
    ...optional("parser", opt("parser", readParser)),
    misses: list("misses", readMiss, MAX_MISSES),
  };
  const unlisted = list("unlisted", readUnlisted, MAX_UNLISTED);
  const left = list("migrated-left", readLeftPath, MAX_LEFT);
  const regions = list("regions", readRegionEntry, MAX_REGIONS);
  if (regions.length) header.regions = regions;
  if (unlisted.length) header.unlisted = unlisted;
  if (left.length) header.migratedLeft = left;
  const offers = opt("offers", readCount);
  const regular = opt("regular", readCount);
  if (!ok || !chain || offers === undefined || regular === undefined || !!day !== !!result) return null;
  return { header, offers, regular };
}

export const range = (r: DayRange | undefined): string | undefined => {
  const text = r && `${r.from}..${r.until}`;
  return text && readRange(text) ? text : undefined;
};

/** The front matter lines for a catalog and its two counts; a value that is not in its exact form is left out. */
export function headerLines(h: CatalogHeader, counts: { offers: number; regular: number }): string[] {
  const out = [`better-cooking: ${MARKER}`, `chain: ${readSlug(h.chain) ?? "unknown"}`];
  if (h.format === "chain") out.push("format: chain");
  if (h.reference === true) out.push("reference: true");
  const add = (k: string, v: string | number | undefined) => void (v !== undefined && out.push(`${k}: ${v}`));
  add("market", h.market && readMarket(h.market) ? yaml(h.market) : undefined);
  add("region", h.region && readToken(h.region) ? yaml(h.region) : undefined);
  add("next-region", h.nextRegion && readToken(h.nextRegion) ? yaml(h.nextRegion) : undefined);
  add("fetched", h.fetched && readStamp(h.fetched));
  add("week", range(h.week));
  add("preview", range(h.preview));
  if (h.attempt && readDay(h.attempt.day) && readResult(h.attempt.result)) {
    add("attempt", h.attempt.day);
    add("result", h.attempt.result);
  }
  add("error", h.error && readCause(h.error) ? yaml(h.error) : undefined);
  add("regular-hold", h.regularHold && readDay(h.regularHold));
  add("flyer", h.flyer && readFlyerId(h.flyer));
  add("tried", h.tried && readTried(h.tried));
  add(
    "dropped",
    h.dropped !== undefined && Number.isInteger(h.dropped) && h.dropped >= 0 && h.dropped <= 9999
      ? h.dropped
      : undefined,
  );
  const base = h.baseline;
  add("baseline", base !== undefined && Number.isInteger(base) && base >= 0 && base <= 9999 ? base : undefined);
  add("parser", h.parser && readParser(h.parser));
  const sources = h.sources.filter((s) => readSource(s)).slice(0, MAX_SOURCES);
  if (sources.length) out.push("sources:", ...sources.map((s) => `  - ${yaml(s)}`));
  const seen = new Set<string>();
  const misses = h.misses.filter((m) => {
    const ok = !seen.has(m.key) && !!readMiss(yaml(`${m.key} ${m.day}`));
    seen.add(m.key);
    return ok;
  });
  if (misses.length) out.push("misses:", ...misses.slice(0, MAX_MISSES).map((m) => `  - ${yaml(`${m.key} ${m.day}`)}`));
  // Both block lists are one key each (the reader rejects a repeated key): the entries of the old notes are JSON strings, a path may hold ": ".
  const unlisted = (h.unlisted ?? []).filter((u) => readUnlisted(`${u.id} ${u.day}`)).slice(0, MAX_UNLISTED);
  if (unlisted.length) out.push("unlisted:", ...unlisted.map((u) => `  - ${u.id} ${u.day}`));
  const regions = (h.regions ?? [])
    .filter((r) => readMarket(r.id) && readToken(r.region) && (!r.nextRegion || readToken(r.nextRegion)))
    .slice(-MAX_REGIONS);
  if (regions.length)
    out.push("regions:", ...regions.map((r) => `  - ${r.id} ${r.region}${r.nextRegion ? ` ${r.nextRegion}` : ""}`));
  const left = (h.migratedLeft ?? []).filter((p) => readLeftPath(JSON.stringify(p))).slice(0, MAX_LEFT);
  if (left.length) out.push("migrated-left:", ...left.map((p) => `  - ${JSON.stringify(p)}`));
  out.push(`offers: ${counts.offers}`, `regular: ${counts.regular}`);
  return out;
}
