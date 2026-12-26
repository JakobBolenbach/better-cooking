// The run of the regular prices of an Aldi site (issue #367, ADR 0012): the one engine behind Aldi Nord (aldiNordRegular.ts) and Aldi Süd
// (aldiSuedRegular.ts). A `Site` says where the products sitemap is, which paths are product pages, and how a page and a sitemap are read;
// the run is the same for both: stored product pages first (`WantedItem.pages`), then the sitemap (read at most once per run and, kept in memory, once a day per host, only when an
// item needs it) matched against the items (productMatch), at most `PAGES_PER_ITEM` pages per item. A page that fits the item but shows an
// offer price gives no row and no miss. Pages that load but cannot be read (at least UNREADABLE_LIMIT of them, none parsed at all) mean the
// layout changed (`changed`). A stored page that is gone (404, 410) or answers 200 without any product record does not count: the search
// takes its place, so an item can cost up to six page requests (a "light" line that nothing fits as asked reads one more candidate list without the light word: up to nine at the default of three pages, plus the alternative names), and it never makes the run `changed`. Such pages come back in
// `ChainOutcome.gone` so that the caller drops their rows. A stored page whose product no longer passes `productMatch` for the item (judged
// by name, without the item's unit) is reported gone only when the run is complete and at least one other page of the run fit an item;
// otherwise the parser may have drifted and the row stays, and an item whose pages parsed but did not fit gets no miss while no page of the
// run fit any item. A stored page without a product record is dropped only when at least one page of the run was read (else the layout may
// have changed: row stays). An item that loaded a page but could parse nothing gets no miss while no page of the run was read. Never a
// page that gave a row or fit some item. A record without a price (`noPrice`) gives no row and no miss; it is no `parsed` page (no proof that the parser works), and two of them
// with not one page that has a price are a changed layout. A `Site` with `stopAtHit` (Aldi Süd) reads an item's pages one by one up to the first that gives a price or
// shows an offer price (a page without a price goes on to the next candidate) and reports its offer/no-price items as `later`. Pure apart from the injected `get`. Tests: tests/chains/aldiNordRegular*.test.ts,
// tests/chains/aldiSuedRegular*.test.ts.

import { failedOutcome } from "../fetchStatus";
import { prepareCatalog, type CatalogEntry, type MatchProduct } from "../productMatch";
import { hasLightPhase, matchLight, matchProductsLight, type LightPhase } from "../productSubstitute";
import { FetchFailure, type ChainOutcome, type FetchedProduct, type Get, type WantedItem } from "./types";

/** Product pages tried per list item. */
export const PAGES_PER_ITEM = 3;

export interface SitemapProduct extends MatchProduct {
  /** The path on the host. */
  page: string;
}

export interface PageProduct {
  id: string;
  title: string;
  brand?: string;
  price: number;
  sizeText?: string;
  unitPriceText?: string;
  deposit?: number;
}

/**
 * What a product page gives: the product with its regular price, or `onOffer` (its price today is an offer price, so no regular price;
 * the title and brand are still read so that the page can be checked against the item; `noPrice`: the product record is complete but states no
 * price today, a variant that is not sold: no row, no miss, and never a sign of a changed layout), or null when nothing was read.
 */
export type PageRead =
  { onOffer: false; product: PageProduct } | { onOffer: true; title: string; brand?: string; noPrice?: true } | null;

/** Where and how one Aldi site is read. */
export interface Site {
  /** Display name for notes ("Aldi Nord"). */
  name: string;
  /** The origin without a trailing slash ("https://www.aldi-nord.de"). */
  origin: string;
  /** The products sitemap's path on the host. */
  sitemapPath: string;
  /** What the page data is called in a note ("PRODUCT_DETAIL_GET"). */
  dataName: string;
  parseSitemap(xml: string): SitemapProduct[];
  /** A stored or built product path if it has the allowed form, else undefined. */
  productPath(page: string | undefined): string | undefined;
  parsePage(html: string, today: string): PageRead;
  /** Does the page carry a product record at all? A page that does but gave no price is unreadable, not gone. */
  hasData(html: string): boolean;
  /** Product pages tried per item (default `PAGES_PER_ITEM`). */
  pagesPerItem?: number;
  /**
   * The pages of an item are read one after the other and the item ends at the first one that fits it (a regular price or an offer price): a page
   * is large (Aldi Süd, 0.85 MB), so the rest is not read. An item that ended on an offer price or no price is also reported as `later`.
   */
  stopAtHit?: boolean;
}

/** Does the page's product pass `productMatch` for the item? `withUnit` adds the item's shelf (the search does); stored pages are judged without it (types.ts). */
const fits = (item: WantedItem, r: { title: string; brand?: string }, withUnit: boolean, phase?: LightPhase): boolean =>
  [item.name, ...(item.alt ?? [])].some(
    (name) =>
      matchProductsLight(
        name,
        [{ title: r.title, brand: r.brand }],
        1,
        withUnit ? { unit: item.container ?? item.unit } : {},
        phase,
      ).length > 0,
  );

/** Pages that were read with a 200 but gave nothing: this many with not one page read means the layout is gone. */
const UNREADABLE_LIMIT = 2;

class LayoutGone extends Error {}

/** The state of one run. */
export interface Run {
  site: Site;
  get: Get;
  today: string;
  urls: string[];
  products: FetchedProduct[];
  misses: string[];
  pages: Map<string, PageRead>;
  dead: Set<string>;
  /** Stored pages: answered 200 without data / read but fit the item asked / fit some item. */
  empty: Set<string>;
  unfit: Set<string>;
  used: Set<string>;
  /** Item keys with a page that was read but whose product did not fit the item. */
  suspect: Set<string>;
  /** Pages that answered 200 (parsed or not). */
  loaded: Set<string>;
  /** Item keys that loaded a page but could parse nothing from it (no product data, no usable price, an unreadable search page). */
  blind: Set<string>;
  catalog?: CatalogEntry<SitemapProduct>[];
  onOffer: number;
  noPrice: number;
  /** Item keys that ended on an offer price or no price (stopAtHit only). */
  later: Set<string>;
  /** Pages read as a complete record that states no price today (not counted in `parsed`: two missing readings are no proof that the parser works). */
  noPricePages: number;
  parsed: number;
  unreadable: number;
}

const newRun = (site: Site, get: Get, today: string): Run => ({
  site,
  get,
  today,
  urls: [],
  products: [],
  misses: [],
  pages: new Map(),
  dead: new Set(),
  empty: new Set(),
  unfit: new Set(),
  used: new Set(),
  suspect: new Set(),
  loaded: new Set(),
  blind: new Set(),
  onOffer: 0,
  noPrice: 0,
  later: new Set(),
  noPricePages: 0,
  parsed: 0,
  unreadable: 0,
});

async function readPage(run: Run, page: string, stored: boolean): Promise<PageRead> {
  if (run.pages.has(page)) return run.pages.get(page) ?? null;
  const url = `${run.site.origin}${page}`;
  run.urls.push(url);
  const res = await run.get(url, { product: true });
  if (stored && (res.status === 404 || res.status === 410)) run.dead.add(page);
  const out = res.status === 200 ? run.site.parsePage(res.text, run.today) : null;
  run.pages.set(page, out);
  if (res.status === 200) run.loaded.add(page);
  if (out && out.onOffer && out.noPrice) run.noPricePages++;
  else if (out) run.parsed++;
  else if (res.status === 200 && stored) {
    if (!run.site.hasData(res.text)) run.empty.add(page);
  } else if (res.status === 200 && ++run.unreadable >= UNREADABLE_LIMIT && !run.parsed) throw new LayoutGone();
  return out;
}

/**
 * Reads the pages for one item; returns whether a page of a product that fits gave a regular price or showed an offer price. A stored
 * page (`stored`) that is gone, empty or does not fit the item is noted; `gone` is decided at the end of the run (see `goneList`).
 */
async function tryPages(
  run: Run,
  item: WantedItem,
  list: string[],
  stored = false,
  phase: LightPhase = "asked",
): Promise<boolean> {
  let got = false;
  for (const page of list) {
    const r = await readPage(run, page, stored);
    if (!r && run.loaded.has(page)) run.blind.add(item.key);
    const who = r && (r.onOffer ? r : r.product);
    const named = who !== null && fits(item, who, false, phase);
    // A page that meets a "Light" line only without its light word is for the phase "plain": it neither ends the item here nor counts as unfit.
    if (!named && who && phase === "asked" && fits(item, who, false, "plain")) continue;
    const noPrice = !!r && r.onOffer && r.noPrice === true;
    // A page without a price proves nothing about the parser, so it is no `used` page.
    if (named) {
      if (!noPrice) run.used.add(page);
    } else if (r) {
      run.suspect.add(item.key);
      if (stored) run.unfit.add(page);
    }
    const ok = named && who !== null && fits(item, who, true, phase);
    if (!r || !ok) continue;
    if (noPrice && run.site.stopAtHit) {
      // A variant that is not sold: the next candidate may be the one on the shelf; the item rests if none gives a price.
      run.noPrice++;
      run.later.add(item.key);
      continue;
    }
    got = true;
    if (!r.onOffer && !run.products.some((p) => p.id === r.product.id)) {
      run.products.push({ ...r.product, kind: "regular", page, item: item.key });
      run.later.delete(item.key);
    } else if (r.onOffer) {
      if (r.noPrice) run.noPrice++;
      else run.onOffer++;
      if (run.site.stopAtHit) run.later.add(item.key);
    }
    if (run.site.stopAtHit) break;
  }
  return got;
}

/**
 * The stored pages to drop. Always: pages that answered 404 or 410. Only when at least one page of the run was read (`parsed`, so the
 * layout demonstrably still carries product data): pages that answered 200 without any product record (a delisted product). Only when the run was complete (`complete`) and at least one page of the run fit an item
 * (so the parser demonstrably works): pages whose product no longer passes `productMatch` for the item. Without that proof an unfit
 * page may be parser drift, so nothing is dropped for it. Never a page that gave a row or fit some item.
 */
export function goneList(run: Run, complete: boolean): string[] | undefined {
  const rowPages = new Set(run.products.map((p) => p.page));
  const unfit = complete && run.used.size > 0 ? [...run.unfit] : [];
  const empty = run.parsed > 0 ? [...run.empty] : [];
  const out = [...run.dead, ...empty, ...unfit].filter((p) => !run.used.has(p) && !rowPages.has(p));
  return out.length ? [...new Set(out)] : undefined;
}

/**
 * The misses to report. An item whose pages were read but did not fit, while no page of the run fit any item, gets no miss: the title
 * parser may have drifted, and a 30-day miss would hide the item. A blind item (it loaded a page, stored or searched, but nothing on it
 * could be parsed: no product data, no usable price, an unreadable page) gets none either while no page of the run was read (the layout
 * may have changed; see `goneList`).
 */
function finalMisses(run: Run): string[] {
  const drift = run.used.size === 0 ? run.suspect : new Set<string>();
  const blind = run.parsed === 0 ? run.blind : new Set<string>();
  return run.misses.filter((k) => !drift.has(k) && !blind.has(k));
}

/**
 * The parsed sitemaps of this session, per host and day (in memory only, never in a note): the sitemap is asked for at most once a day, however
 * often the user taps. Only a sitemap that gave addresses is kept.
 */
const SITEMAPS = new Map<string, { day: string; catalog: CatalogEntry<SitemapProduct>[] }>();

/** Forgets the sitemaps of this session (the plugin starts again; tests). */
export const forgetSitemaps = (): void => SITEMAPS.clear();

async function loadSitemap(run: Run): Promise<CatalogEntry<SitemapProduct>[] | null> {
  const known = SITEMAPS.get(run.site.origin);
  if (known && known.day === run.today) return known.catalog;
  const url = `${run.site.origin}${run.site.sitemapPath}`;
  run.urls.push(url);
  const res = await run.get(url);
  const entries = res.status === 200 ? run.site.parseSitemap(res.text) : [];
  if (!entries.length) return null;
  const catalog = prepareCatalog(entries);
  SITEMAPS.set(run.site.origin, { day: run.today, catalog });
  return catalog;
}

const changedOutcome = (run: Run, note: string): ChainOutcome => ({
  status: "changed",
  products: [],
  urls: run.urls,
  note,
});

/** The outcome for an error thrown during the run: layout changes, size cap, partial results, or the plain failure. */
function failureOutcome(run: Run, e: unknown): ChainOutcome {
  const { urls, products } = run;
  const misses = finalMisses(run);
  if (e instanceof LayoutGone)
    return changedOutcome(run, `${run.site.name}: the product pages have no product data (${run.site.dataName}).`);
  if (e instanceof FetchFailure && e.kind === "tooLarge" && urls[urls.length - 1]?.endsWith(run.site.sitemapPath))
    return changedOutcome(run, `${run.site.name}: the products sitemap is over the size cap.`);
  const failed = failedOutcome(e, urls);
  const gone = goneList(run, false);
  const later = run.later.size ? { later: [...run.later] } : {};
  if (failed.status === "partial") return { ...failed, products, misses, ...later, ...(gone ? { gone } : {}) };
  // A timeout, no connection or an oversized answer on one product page keeps what was read (the sitemap and refusals do not).
  const onProductPage =
    e instanceof FetchFailure && urls[urls.length - 1] !== `${run.site.origin}${run.site.sitemapPath}`;
  const soft = e instanceof FetchFailure && ["timeout", "offline", "server", "unexpected", "tooLarge"].includes(e.kind);
  if (soft && onProductPage && (products.length || misses.length))
    return {
      status: "partial",
      gap: e.kind === "tooLarge" ? "unreadable" : "connection",
      products,
      urls,
      misses,
      ...later,
      ...(gone ? { gone } : {}),
      note: `${run.site.name}: ${failed.note ?? "a page failed"} The rest was kept.`,
    };
  return failed;
}

/** The outcome of a run that went through all items. */
function finishOutcome(run: Run): ChainOutcome {
  if (!run.parsed && run.unreadable >= UNREADABLE_LIMIT)
    return changedOutcome(run, `${run.site.name}: the product pages have no product data (${run.site.dataName}).`);
  // Only pages without a price and none with one: prices may now load by script or sit elsewhere, so the layout is taken as changed.
  if (!run.parsed && run.noPricePages >= UNREADABLE_LIMIT)
    return changedOutcome(
      run,
      `${run.site.name}: ${run.noPricePages} product pages state no price and none shows one (${run.site.dataName}).`,
    );
  const gone = goneList(run, true);
  const notes = [
    run.onOffer
      ? `${run.site.name}: ${run.onOffer} product page(s) show an offer price today, so no regular price was taken.`
      : "",
    run.noPrice
      ? `${run.site.name}: ${run.noPrice} product page(s) state no price today, so no regular price was taken.`
      : "",
  ].filter(Boolean);
  const { products, urls } = run;
  const misses = finalMisses(run);
  const later = run.later.size ? [...run.later] : undefined;
  return {
    status: "ok",
    products,
    urls,
    misses,
    ...(later ? { later } : {}),
    ...(gone ? { gone } : {}),
    ...(notes.length ? { note: notes.join(" ") } : {}),
  };
}

/** Does one item: its stored pages first, then the sitemap search. Returns an outcome only when the run ends. */
async function doItem(run: Run, item: WantedItem): Promise<ChainOutcome | undefined> {
  const pages = run.site.pagesPerItem ?? PAGES_PER_ITEM;
  const stored = [...new Set((item.pages ?? []).map((p) => run.site.productPath(p)))]
    .filter((s): s is string => s !== undefined)
    .slice(0, pages);
  // The readings of the name in one order for stored pages and the sitemap: as asked first, then (a "Light" line only) without the light word.
  const names = [item.name, ...(item.alt ?? [])];
  for (const phase of names.some(hasLightPhase) ? (["asked", "plain"] as const) : (["asked"] as const)) {
    if (stored.length && (await tryPages(run, item, stored, true, phase))) return undefined;
    if (!run.catalog) {
      const c = await loadSitemap(run);
      if (!c) return changedOutcome(run, `${run.site.name}: the products sitemap has no product pages.`);
      run.catalog = c;
    }
    // The buy name first, an alternative only when the pages of the one before gave no price.
    for (const name of names) {
      const list = matchLight(name, run.catalog, pages, { unit: item.container ?? item.unit }, phase)
        .map((c) => c.product.page)
        .filter((page) => !stored.includes(page))
        .slice(0, pages);
      if (await tryPages(run, item, list, false, phase)) return undefined;
    }
  }
  // An item that met only pages without a price rests as `later` (a short miss), not as a 30-day miss.
  if (!run.later.has(item.key)) run.misses.push(item.key);
  return undefined;
}

/**
 * Regular prices for the wanted items; at most `PAGES_PER_ITEM` product pages per item, the sitemap once and only when needed.
 * `products` and `misses` come back for `ok` and for `partial` (limit, cancel, or a timeout, no connection or oversized answer on a product page); every other status has none (types.ts).
 */
export async function fetchRegularPrices(
  site: Site,
  wanted: WantedItem[],
  get: Get,
  today: string,
): Promise<ChainOutcome> {
  const run = newRun(site, get, today);
  try {
    for (const item of wanted) {
      const ended = await doItem(run, item);
      if (ended) return ended;
    }
  } catch (e) {
    return failureOutcome(run, e);
  }
  return finishOutcome(run);
}
