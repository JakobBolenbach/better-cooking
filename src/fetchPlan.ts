// What a price fetch has to do for one store (issue #238, ADR 0012 "When"): which store is fetched from which chain and market, whether the
// offers are fresh (per offer week), which list items need a regular price (no fresh `regular` row, no remembered miss) and which stored
// product pages the chain reads first for them (derived from the stored regular rows that pass the product match, never stored as a link).
// Also the pause after a refusal. Pure, no Obsidian, no network, no clock (today is passed in). Tested in tests/fetchPlan.test.ts.

import { chainOf } from "./chains";
import { PAGES_PER_ITEM } from "./chains/aldiNordRegular";
import type { ChainSource, Market, WantedItem } from "./chains/types";
import { addDays } from "./dates";
import { marketId } from "./priceCatalogNames";
import type { CatalogHeader, DayRange, PriceCatalog, RegularRow } from "./priceCatalog";
import { buyNames, containerOf } from "./buyName";
import { effectiveChoices, type ProductChoice } from "./productChoices";
import { prepareItem, prepareProduct, scoreProduct } from "./productMatch";
import { foldName, isoDay } from "./shopPrices";
import type { ShopItem } from "./shopPlanTypes";
import type { StoreInfo } from "./storesNote";

/** A regular price is fresh for a list item for this many days (ADR "When"; an initial value). */
export const REGULAR_FRESH_DAYS = 30;
/** A product that was not found is not asked for again for this many days. */
export const MISS_DAYS = 30;
/** A regular row that was not refreshed for this many days is dropped. */
export const ROW_KEEP_DAYS = 180;
/** After a refusal or a changed page nothing is fetched automatically for this many days. */
export const PAUSE_DAYS = 7;

const days = (iso: string): number => isoDay(iso) ?? Number.NaN;
/** Whole days from `a` to `b`. */
export const daysBetween = (a: string, b: string): number => days(b) - days(a);

/** What a store of the Stores note is for a fetch: ready, or why it cannot be fetched. */
export type Target =
  | { kind: "ready"; chain: ChainSource; market: Market | null }
  | { kind: "unknown"; slug: string }
  | { kind: "noMarket"; chain: ChainSource };

/** The chains whose prices depend on a region that the market list gives. */
export const needsRegionCheck = (chain: ChainSource): boolean => chain.id === "penny";

/** The market of a store line `- Market: <id> · <label>` with the region line, for a chain that needs one. */
export function marketOfStore(store: StoreInfo, chain: ChainSource): Market | null {
  const id = marketId(store.market);
  if (!id) return null;
  const label = (store.market ?? "").split("·").slice(1).join("·").trim();
  return {
    chain: chain.id,
    id,
    label,
    ...(store.region ? { region: store.region } : {}),
    ...(store.nextRegion ? { nextRegion: store.nextRegion } : {}),
  };
}

/** The chain and market of a store with a `- Chain:` line; undefined for a store without one (prices by hand). */
export function targetOf(store: StoreInfo): Target | undefined {
  if (!store.chain) return undefined;
  const chain = chainOf(store.chain);
  if (!chain) return { kind: "unknown", slug: store.chain };
  if (!chain.needsMarket) return { kind: "ready", chain, market: null };
  const market = marketOfStore(store, chain);
  if (!market) return { kind: "noMarket", chain };
  return { kind: "ready", chain, market };
}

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

/** The first day of the week that follows the one the note holds, when today is past it; undefined while the note is current. */
export function newWeekSince(header: CatalogHeader | undefined, today: string): string | undefined {
  if (!header?.week) return undefined;
  const window = freshWindow(header, today);
  return today > window.until ? addDays(window.until, 1) : undefined;
}

/** Until when nothing is fetched automatically after a refusal, a changed page or a market that is not in the chain's list (the day of the attempt plus 7 days); undefined when not paused. */
export function pausedUntil(header: CatalogHeader | undefined, today: string): string | undefined {
  const a = header?.attempt;
  if (!a || (a.result !== "blocked" && a.result !== "changed" && a.result !== "unlisted")) return undefined;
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
    const container = it.container ?? containerOf(it.name);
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
 * AI refused ("Not this product", `no` / `ai-no`) is no match: it neither makes the item fresh nor gives a page to read first.
 */
function matching(item: WantedItem, rows: readonly RegularRow[], refused: ReadonlySet<string>): RegularRow[] {
  const wanted = [item.name, ...(item.alt ?? [])].map((n) => prepareItem(n, item.container ?? item.unit));
  const scored: { row: RegularRow; score: number }[] = [];
  for (const row of rows) {
    if (row.kind !== "regular" || refused.has(foldName(row.product))) continue;
    const product = prepareProduct({
      title: row.product,
      brand: row.brand || undefined,
      amount: row.amount || undefined,
    });
    const score = Math.max(-1, ...wanted.map((w) => scoreProduct(w, product) ?? -1));
    if (score >= 0) scored.push({ row, score });
  }
  return scored.sort((a, b) => b.score - a.score || b.row.seen.localeCompare(a.row.seen)).map((s) => s.row);
}

/** Is a remembered miss for the key still valid today (looked for within MISS_DAYS)? */
const missed = (header: CatalogHeader | undefined, key: string, today: string): boolean =>
  !!header?.misses.some((m) => m.key === key && daysBetween(m.day, today) <= MISS_DAYS);

/** What a plan needs besides the catalog: "Fetch again" (`force`), and the product choices of the Stores note with this store's name. */
export interface PlanOptions {
  force?: boolean;
  choices?: readonly ProductChoice[];
  store?: string;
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
  for (const item of items) {
    const found = matching(item, rows, refusedTitles(options, item));
    const fresh = found.some((r) => daysBetween(r.seen, today) <= REGULAR_FRESH_DAYS);
    if (!force && (fresh || missed(catalog?.header, item.key, today))) continue;
    const pages = [...new Set(found.map((r) => r.page).filter(Boolean))].slice(0, PAGES_PER_ITEM);
    out.push({ ...item, ...(pages.length ? { pages } : {}) });
  }
  return out;
}

/** What one store needs in this run. */
export interface StorePlan {
  /** The offers are fetched (not fresh, or forced). */
  offers: boolean;
  /** The list items whose regular price is fetched; empty for a chain that publishes none. */
  wanted: WantedItem[];
}

/** What to fetch at a store: see the head. `options.force` ("Fetch again") ignores freshness and remembered misses. */
export function planStore(
  chain: ChainSource,
  catalog: Pick<PriceCatalog, "header" | "regular"> | undefined,
  items: readonly WantedItem[],
  today: string,
  options: PlanOptions = {},
): StorePlan {
  return {
    offers: options.force === true || !offersFresh(catalog?.header, today),
    wanted: chain.fetchRegular ? dueItems(items, catalog, today, options) : [],
  };
}
