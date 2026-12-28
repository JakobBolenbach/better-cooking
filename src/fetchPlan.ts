// What a price fetch has to do for one chain (issue #238, ADR 0012 "When"): whether the
// offers are fresh (per offer week), which list items need a regular price (no fresh `regular` row, no remembered miss) and which stored
// product pages the chain reads first for them (derived from the stored regular rows that pass the product match, never stored as a link).
// Also the pause after a refusal, and "Fetch again" at most once a day per item for a chain with one request per item (REWE). Pure, no Obsidian, no network, no clock (today is passed in). Tested in tests/fetchPlan.test.ts.

import { chainOf } from "./chains";
import { kindOf } from "./chains/brandKinds";
import { PAGES_PER_ITEM } from "./chains/aldiNordRegular";
import type { ChainSource, WantedItem } from "./chains/types";
import { addDays } from "./dates";
import type { CatalogHeader, DayRange, PriceCatalog, RegularRow } from "./priceCatalog";
import { buyNames, containerOf } from "./buyName";
import { effectiveChoices, type ProductChoice } from "./productChoices";
import { prepareItem, prepareProduct, scoreProduct } from "./productMatch";
import { isVariant, lightReadings } from "./productSubstitute";
import { foldName, isoDay } from "./shopPrices";
import type { ShopItem } from "./shopPlanTypes";

/** A regular price is fresh for a list item for this many days (ADR "When"; an initial value). */
export const REGULAR_FRESH_DAYS = 30;
/** A product that was not found is not asked for again for this many days. */
export const MISS_DAYS = 30;
/** An item whose page showed an offer price or no price is not asked for again for this many days (a short miss, `ChainOutcome.later`). */
export const LATER_DAYS = 7;
/** A regular row that was not refreshed for this many days is dropped. */
export const ROW_KEEP_DAYS = 180;
/** After a refusal or a changed page nothing is fetched automatically for this many days; a changed page also until a newer parser (`pausedUntil`). */
export const PAUSE_DAYS = 7;

const days = (iso: string): number => isoDay(iso) ?? Number.NaN;
/** Whole days from `a` to `b`. */
export const daysBetween = (a: string, b: string): number => days(b) - days(a);

/** The chains whose prices depend on a region that the market list gives. */
export const needsRegionCheck = (chain: ChainSource): boolean => chain.id === "penny";

/** The Sunday of the Monday-to-Sunday week that holds `day`. */
function sundayOf(day: string): string {
  const sinceMonday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(day, 6 - sinceMonday);
}

/** The Monday-to-Sunday week around `day`. */
export function defaultWeek(day: string): DayRange {
  const until = sundayOf(day);
  return { from: addDays(until, -6), until };
}

/**
 * The days within which offers fetched count as fresh: the note's offer week, and a week that ends on a Saturday runs to the Sunday
 * (ADR: a Sunday is not stale before the week changes). Without a week in the note, Monday to Sunday around `today`.
 */
export function freshWindow(header: CatalogHeader | undefined, today: string): DayRange {
  const week = header?.week;
  if (!week) return defaultWeek(today);
  const sunday = sundayOf(week.from);
  return { from: week.from, until: week.until < sunday ? sunday : week.until };
}

const within = (r: DayRange, day: string): boolean => r.from <= day && day <= r.until;

/** The day a note was last fetched successfully ("2026-12-01T18:04" gives "2026-12-01"). */
export const fetchedDay = (h: CatalogHeader | undefined): string | undefined => h?.fetched?.slice(0, 10);

/**
 * Are the offers fresh: fetched successfully on a day inside the current offer week, and today is still inside it. Preview rows never
 * make offers fresh (the week in the note is the current week), and `until` of single offers decides nothing.
 */
export function offersFresh(header: CatalogHeader | undefined, today: string): boolean {
  const day = fetchedDay(header);
  if (!header || !day) return false;
  const window = freshWindow(header, today);
  return within(window, today) && within(window, day);
}

/**
 * The first day of the offers a note holds when they were fetched ahead of it (next week's flyer, already online): nothing newer comes before
 * that day, so they are not due until then. Only up to a week ahead, so a wrong day in a note cannot keep a chain from being asked.
 */
export function pendingFrom(header: CatalogHeader | undefined, today: string): string | undefined {
  const day = fetchedDay(header);
  const from = header?.week?.from;
  if (!day || !from || from <= today) return undefined;
  return daysBetween(today, from) <= 7 && daysBetween(day, from) <= 7 ? from : undefined;
}

/** Is there a reason to read the offers: the ones in the note are neither fresh nor waiting for their week to start. */
export const offersDue = (header: CatalogHeader | undefined, today: string): boolean =>
  !offersFresh(header, today) && !pendingFrom(header, today);

/** The first day of the week that follows the one the note holds, when today is past it; undefined while the note is current. */
export function newWeekSince(header: CatalogHeader | undefined, today: string): string | undefined {
  if (!header?.week) return undefined;
  const window = freshWindow(header, today);
  return today > window.until ? addDays(window.until, 1) : undefined;
}

/** The number of a parser version ("aldi-sued@2" gives 2); NaN when there is none. */
const versionOf = (parser: string | undefined): number => Number(/@(\d+)$/.exec(parser ?? "")?.[1] ?? Number.NaN);

/**
 * Has the chain a newer parser than the one that wrote the note? Unknown on either side: no. Only newer: a note synced from a device with a newer
 * plugin must not lift the pause on one that still has the old parser, or two devices would take turns in lifting it.
 */
const parserRaised = (header: CatalogHeader, chain: Pick<ChainSource, "parser"> | undefined): boolean =>
  versionOf(chain?.parser) > versionOf(header.parser);

/**
 * Until when nothing is fetched automatically after a refusal or a changed page (the day of the attempt plus 7 days); undefined when not paused.
 * A pause after a changed page also ends when the chain's parser has a higher version than the one in the note (`parser`, written with every
 * attempt): the update that brings the fix is not held back by the failure it mends. A refusal stays, no parser mends it.
 * `chain` is the chain of the note; a caller that does not hold it leaves it to the chain list.
 * A market that is not in the chain's list is no pause of the chain: the next stop is tried, and only when none is left the chain is skipped
 * (the `unlisted` entries of the note, src/chainUse.ts; ADR 0012 D14).
 */
export function pausedUntil(
  header: CatalogHeader | undefined,
  today: string,
  chain?: Pick<ChainSource, "parser">,
): string | undefined {
  const a = header?.attempt;
  if (!a || (a.result !== "blocked" && a.result !== "changed")) return undefined;
  if (a.result === "changed" && parserRaised(header, chain ?? chainOf(header.chain))) return undefined;
  const until = addDays(a.day, PAUSE_DAYS);
  return until > today ? until : undefined;
}

/**
 * The key of a buy name: the words of the main name, then those of its alternatives ("schwarz walnussker | walnussker"). Remembered
 * misses are kept under it, so a miss recorded for the name the list wrote does not hide the plainer name or the alternative.
 */
const buyKey = (names: readonly string[], container: string | undefined, fallback: string): string => {
  const own = names
    .map((n) => prepareItem(n).words.join(" "))
    .filter(Boolean)
    .join(" | ");
  // A buy name that reads as nothing (all its words neutral) falls back to the list key: the item is asked for, not dropped.
  return capKey([own || fallback, ...(container ? [`(${container.toLowerCase()})`] : [])].filter(Boolean).join(" "));
};

/** The longest key the prices note keeps for a miss (readMiss in src/priceCatalogHeader.ts takes 60 characters). */
const MAX_KEY = 60;

/** A key within MAX_KEY: a longer one keeps its start and ends in a short fingerprint of the whole, so two long keys stay two. */
export function capKey(key: string): string {
  if (key.length <= MAX_KEY) return key;
  let h = 5381;
  for (const ch of key) h = (Math.imul(h, 33) ^ ch.charCodeAt(0)) >>> 0;
  return `${key.slice(0, MAX_KEY - 8).trimEnd()} ~${h.toString(36).padStart(6, "0").slice(-6)}`;
}

/** The items the list wants a regular price for: buy name, its alternatives and unit of every open item (a buy key once). */
export function wantedOf(items: readonly ShopItem[]): WantedItem[] {
  const seen = new Set<string>();
  const out: WantedItem[] = [];
  for (const it of items) {
    // Items of the list: water that is still on it was written by the shopper and is bought.
    const [name, ...alt] = buyNames(it.name, false);
    if (!name) continue;
    // A packet of yeast travels as the container hint, so the key and the matching tell the dry bag from the fresh cube.
    const container = it.container ?? containerOf(it.name) ?? it.packet;
    const key = buyKey([name, ...alt], container, it.key);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      name,
      ...(alt.length ? { alt } : {}),
      listName: it.name,
      ...(it.unit ? { unit: it.unit } : {}),
      ...(container ? { container } : {}),
    });
  }
  return out;
}

/**
 * The rows of Kind `regular` of a catalog that pass the product match for an item, best first (newest on a tie). A product the user or the
 * AI refused (`no` / `ai-no` in the Stores note) is no match: it neither makes the item fresh nor gives a page to read first.
 */
function matching(
  item: WantedItem,
  rows: readonly RegularRow[],
  refused: ReadonlySet<string>,
  chain?: string,
): RegularRow[] {
  // Light readings too (issue #363): the rows that meet the name as asked decide; only when none does, a full-fat row (the reading without
  // the light word) prices a "Light" line as an estimate, so only then it counts as fresh for it.
  const names = [item.name, ...(item.alt ?? [])].map((n) => prepareItem(n, item.container ?? item.unit));
  const phases = (["asked", "plain"] as const).map((phase) => names.flatMap((n) => lightReadings(n, phase)));
  const prepared = rows
    .filter((row) => row.kind === "regular" && !refused.has(foldName(row.product)))
    .map((row) => ({
      row,
      product: prepareProduct({
        title: row.product,
        brand: row.brand || undefined,
        amount: row.amount || undefined,
        extra: kindOf(chain, row.brand, row.product),
      }),
    }));
  // Like the plan (matchSubstituting): real rows first, variant rows ("Frischkäse leicht" for "Frischkäse") only when no real row exists.
  for (const wanted of phases)
    for (const variant of [false, true]) {
      const scored = prepared
        .map(({ row, product }) => ({
          row,
          score: Math.max(
            -1,
            ...wanted.filter((w) => isVariant(w, product) === variant).map((w) => scoreProduct(w, product) ?? -1),
          ),
        }))
        .filter((s) => s.score >= 0);
      if (scored.length)
        return scored.sort((a, b) => b.score - a.score || b.row.seen.localeCompare(a.row.seen)).map((s) => s.row);
    }
  return [];
}

/** Is a remembered miss for the key still valid today (looked for within MISS_DAYS)? */
const missed = (header: CatalogHeader | undefined, key: string, today: string): boolean =>
  !!header?.misses.some((m) => m.key === key && daysBetween(m.day, today) <= MISS_DAYS);

/** What a plan needs besides the catalog: "Fetch again" (`force`), and the product choices of the Stores note with this chain's name (`store`). */
export interface PlanOptions {
  /** Reference prices (ADR 0012 D9): only the regular prices of the items, never the offers. */
  regularOnly?: boolean;
  force?: boolean;
  choices?: readonly ProductChoice[];
  store?: string;
  /**
   * Order the due items for a chain that costs one request per item (`ChainSource.perItem`): the items without any fitting stored price first, then those whose
   * newest stored price is oldest, so a run that stops early has asked those.
   */
  neediestFirst?: boolean;
  /**
   * "Fetch again" (`force`) asks an item at most once a day (owner, 08.12.2026, ADR 0018): an item with a price or a miss of today is left out,
   * for a chain that costs one request per item (`ChainSource.perItem`, REWE).
   */
  oncePerDay?: boolean;
}

/** The folded titles the choices refuse for an item at a store. */
function refusedTitles(options: PlanOptions, item: WantedItem): Set<string> {
  if (!options.choices?.length || options.store === undefined) return new Set();
  const no = [...effectiveChoices(options.choices, item.listName ?? item.name, options.store)].filter(
    ([, k]) => k === "no",
  );
  return new Set(no.map(([title]) => title));
}

/** What is due for the items of a list at one store, and the stored pages the chain reads first (`WantedItem.pages`). */
export function dueItems(
  items: readonly WantedItem[],
  catalog: Pick<PriceCatalog, "header" | "regular"> | undefined,
  today: string,
  options: PlanOptions = {},
): WantedItem[] {
  const rows = catalog?.regular ?? [];
  const force = options.force === true;
  const out: WantedItem[] = [];
  const newest = new Map<string, string>();
  for (const item of items) {
    const found = matching(item, rows, refusedTitles(options, item), catalog?.header.chain);
    const fresh = found.some((r) => daysBetween(r.seen, today) <= REGULAR_FRESH_DAYS);
    if (!force && (fresh || missed(catalog?.header, item.key, today))) continue;
    // A product the Stores note refuses still shows that the item was asked today: the search would only bring it back.
    if (
      force &&
      options.oncePerDay &&
      askedToday(matching(item, rows, new Set(), catalog?.header.chain), catalog?.header, item.key, today)
    )
      continue;
    const pages = [...new Set(found.map((r) => r.page).filter(Boolean))].slice(0, PAGES_PER_ITEM);
    newest.set(
      item.key,
      found.reduce((a, r) => (r.seen > a ? r.seen : a), ""),
    );
    out.push({ ...item, ...(pages.length ? { pages } : {}) });
  }
  return options.neediestFirst ? neediestFirst(out, newest) : out;
}

/** The due items, no stored price (day "") first, then the oldest price; the list order decides between equals. */
function neediestFirst(due: WantedItem[], newest: ReadonlyMap<string, string>): WantedItem[] {
  return due
    .map((item, i) => ({ item, i, day: newest.get(item.key) ?? "" }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.i - b.i)
    .map((x) => x.item);
}

/**
 * Is the regular part held back: the chain reads it from its own host (`regularApart`, Aldi Süd) and that host refused or changed within the
 * last PAUSE_DAYS (`header.regularHold`)? "Fetch again" (`force`) asks anyway; the offers are never held.
 */
export function regularHeld(
  chain: ChainSource,
  header: CatalogHeader | undefined,
  today: string,
  options: PlanOptions = {},
): boolean {
  const day = header?.regularHold;
  return chain.regularApart === true && !!day && options.force !== true && addDays(day, PAUSE_DAYS) > today;
}

/**
 * Has the item a price (also of a refused product) or a miss of today, so "Fetch again" leaves it out (`oncePerDay`). Read from the rows, not from
 * a record of the requests: an answer that gave neither (one unreadable answer among readable ones) leaves the item to be asked again, and a row
 * of today that fits it, also a variant row another item's search brought, counts as asked (ADR 0018, owner decision of 08.12.2026).
 */
const askedToday = (
  found: readonly RegularRow[],
  header: CatalogHeader | undefined,
  key: string,
  today: string,
): boolean => found.some((r) => r.seen === today) || !!header?.misses.some((m) => m.key === key && m.day === today);

/** What one store needs in this run. */
export interface StorePlan {
  /** The offers are fetched (not fresh, or forced). */
  offers: boolean;
  /** The list items whose regular price is fetched; empty for a chain that publishes none. */
  wanted: WantedItem[];
}

/** What to fetch at a store: see the head. `options.force` ("Fetch again") ignores freshness and remembered misses, except today's for a `perItem` chain (`oncePerDay`). */
export function planStore(
  chain: ChainSource,
  catalog: Pick<PriceCatalog, "header" | "regular"> | undefined,
  items: readonly WantedItem[],
  today: string,
  options: PlanOptions = {},
): StorePlan {
  return {
    offers:
      chain.noOffers !== true &&
      options.regularOnly !== true &&
      (options.force === true || offersDue(catalog?.header, today)),
    wanted:
      chain.fetchRegular && !regularHeld(chain, catalog?.header, today, options)
        ? dueItems(items, catalog, today, {
            ...options,
            ...(chain.perItem ? { neediestFirst: true, oncePerDay: true } : {}),
          })
        : [],
  };
}
