// Aldi Nord, regular prices on demand (issue #238, ADR 0012): the products sitemap lists every product page as
// /produkt/<slug>-<id>.html. The slugs are matched against the list items (productMatch), and for at most three candidates per item the
// product page is read: schema.org Product/Offer JSON-LD (name, brand, price), plus the page's `PRODUCT_DETAIL_GET` data for the pack, the
// unit price, the deposit and to tell a regular price from an offer price (a product that is on offer today shows the offer price, so it
// gives no regular price; a page without that data is not read, because its JSON-LD price may be an offer price). A page that fits the
// item but is on offer gives no row and no miss. Search pages that load but cannot be read (at least
// UNREADABLE_LIMIT of them, none parsed at all) mean the layout changed (`changed`). Only paths of the pattern /produkt/<slug>-<id>.html on www.aldi-nord.de are built; Algolia is never called;
// images and descriptions are dropped. Product pages that an earlier fetch stored (`WantedItem.pages`, derived by the caller from stored regular rows) are read directly,
// without the sitemap. The first three stored pages of an item are tried (a dead one is not replaced by a fourth). A stored page that
// is gone (404, 410) or answers 200 without any product record (a delisted product, a redirect) does not count: the search takes its
// place, so an item can cost up to six page requests, and it never makes the run `changed` (only search pages that load but cannot be
// read do, see UNREADABLE_LIMIT, also at the end of the run: one such page alone is not `changed`). Such pages come back in `ChainOutcome.gone` so that the caller drops their rows. A stored page whose
// product no longer passes `productMatch` for the item (judged by name, without the item's unit) is reported gone only when the run is complete
// and at least one other page of the run fit an item; otherwise the parser may have drifted and the row stays, and an item whose pages
// parsed but did not fit gets no miss while no page of the run fit any item. A stored page without a product record is dropped only
// when at least one page of the run was read (else the layout may have changed: row stays). An item that loaded a page but could parse
// nothing (stored page without product record or without a usable price, unreadable search page) gets no miss while no page of the run was read. Never a page that gave
// a row or fit some item. The sitemap (about 430 kB, 2400 addresses, measured 02.12.2026) is read at most once per run and only when an item needs it.
// Tests: tests/chains/aldiNordRegular.test.ts, tests/chains/aldiNordRegularCases.test.ts.

import { failedOutcome } from "../fetchStatus";
import { matchPrepared, matchProducts, prepareCatalog, type CatalogEntry, type MatchProduct } from "../productMatch";
import { apiEntry, baseUnitPrice, ORIGIN } from "./aldiNordData";
import {
  asRecord,
  cleanText,
  isoDay,
  ldJsonBlocks,
  MAX_BRAND,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausibleDeposit,
  plausiblePrice,
} from "./common";
import { FetchFailure, type ChainOutcome, type FetchedProduct, type Get, type WantedItem } from "./types";

/** The products sitemap named in the site's sitemap index (/.aldi-nord-sitemap.xml). */
export const SITEMAP_PATH = "/sitemaps/.aldi-nord-sitemap-products.xml";
/** The only product paths that are ever requested. */
export const PRODUCT_PATH = /^\/produkt\/([a-z0-9-]{1,120})-(\d{1,12})\.html$/;
/** Product pages tried per list item. */
export const PAGES_PER_ITEM = 3;
const MAX_SITEMAP_ENTRIES = 6000;
export interface SitemapProduct extends MatchProduct {
  /** The path on the host. */
  page: string;
}

/** The product pages of the sitemap, titled by their slug ("zwiebeln-rot-123" is "zwiebeln rot"); other addresses are ignored. */
export function parseSitemap(xml: string): SitemapProduct[] {
  const out: SitemapProduct[] = [];
  const seen = new Set<string>();
  const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
  for (let m = loc.exec(xml); m && out.length < MAX_SITEMAP_ENTRIES; m = loc.exec(xml)) {
    if (!m[1].startsWith(`${ORIGIN}/`)) continue;
    const page = m[1].slice(ORIGIN.length);
    const parts = PRODUCT_PATH.exec(page);
    if (!parts || seen.has(page)) continue;
    seen.add(page);
    out.push({ title: parts[1].replace(/-/g, " "), page });
  }
  return out;
}

/** A stored or built product path if it has the allowed form, else undefined. */
export const productPath = (page: string | undefined): string | undefined =>
  page && PRODUCT_PATH.test(page) ? page : undefined;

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
 * the title and brand are still read so that the page can be checked against the item), or null when nothing was read.
 */
export type PageRead =
  { onOffer: false; product: PageProduct } | { onOffer: true; title: string; brand?: string } | null;

/** The schema.org Product of a page (a block, a list of blocks or an `@graph`). */
function ldProduct(html: string): Record<string, unknown> | undefined {
  const find = (node: unknown): Record<string, unknown> | undefined => {
    if (Array.isArray(node)) return node.map(find).find((n) => n);
    const r = asRecord(node);
    if (!r) return undefined;
    if (r["@type"] === "Product") return r;
    return find(r["@graph"]);
  };
  return ldJsonBlocks(html)
    .map(find)
    .find((n) => n);
}

/** Is a promotion of the product on today (a promotion price, or a struck-through price)? */
function onOfferToday(p: Record<string, unknown>, today: string): boolean {
  const promos = Array.isArray(p.promotionPrices) ? p.promotionPrices : [];
  for (const q of promos) {
    const r = asRecord(q);
    const from = isoDay(r?.validFromLocalDate);
    const until = isoDay(r?.validUntilLocalDate);
    if (from && until && from <= today && today <= until) return true;
  }
  return asRecord(asRecord(p.currentPrice)?.strikePrice) !== undefined;
}

/**
 * Reads a product page (html). `today` is the ISO day. The page's own data (`PRODUCT_DETAIL_GET`) is required: only it tells an offer
 * price from a regular one, so a page without it is not read (null) instead of taking a possible offer price from the JSON-LD.
 */
export function parseProductPage(html: string, today: string): PageRead {
  const ld = ldProduct(html);
  const detail = apiEntry(html, "PRODUCT_DETAIL_GET");
  const list = Array.isArray(detail?.products) ? detail.products : [];
  const p = asRecord(list[0]);
  if (!p) return null;
  const title = cleanText(ld?.name ?? p.name, MAX_TITLE);
  const brand = cleanText(asRecord(ld?.brand)?.name ?? p.brandName, MAX_BRAND);
  if (!title) return null;
  const who = { title, ...(brand ? { brand } : {}) };
  if (onOfferToday(p, today)) return { onOffer: true, ...who };
  const offers = asRecord(Array.isArray(ld?.offers) ? ld.offers[0] : ld?.offers);
  const cur = asRecord(p.currentPrice);
  const price = plausiblePrice(offers?.price ?? cur?.priceValue);
  const id = cleanText(ld?.sku ?? p.objectID, 40);
  if (price === undefined || !id) return null;
  const sizeText = cleanText(p.salesUnit, MAX_SIZE_TEXT);
  const unit = baseUnitPrice(cur?.basePrice);
  const deposit = plausibleDeposit(p.depositValue);
  return {
    onOffer: false,
    product: {
      id,
      title,
      ...(brand ? { brand } : {}),
      price,
      ...(sizeText ? { sizeText } : {}),
      ...(unit ? { unitPriceText: unit } : {}),
      ...(deposit ? { deposit } : {}),
    },
  };
}

/** Does the page's product pass `productMatch` for the item? `withUnit` adds the item's shelf (the search does); stored pages are judged without it (types.ts). */
const fits = (item: WantedItem, r: { title: string; brand?: string }, withUnit: boolean): boolean =>
  [item.name, ...(item.alt ?? [])].some(
    (name) =>
      matchProducts(
        name,
        [{ title: r.title, brand: r.brand }],
        1,
        withUnit ? { unit: item.container ?? item.unit } : {},
      ).length > 0,
  );

/** Does the page carry a product record at all (`PRODUCT_DETAIL_GET`)? A page that does but gave no price is unreadable, not gone. */
export function hasProductData(html: string): boolean {
  const list = apiEntry(html, "PRODUCT_DETAIL_GET")?.products;
  return Array.isArray(list) && asRecord(list[0]) !== undefined;
}

/** Pages that were read with a 200 but gave nothing: this many with not one page read means the layout is gone. */
const UNREADABLE_LIMIT = 2;

class LayoutGone extends Error {}

/** The state of one run. */
export interface Run {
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
  parsed: number;
  unreadable: number;
}

const newRun = (get: Get, today: string): Run => ({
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
  parsed: 0,
  unreadable: 0,
});

async function readPage(run: Run, page: string, stored: boolean): Promise<PageRead> {
  if (run.pages.has(page)) return run.pages.get(page) ?? null;
  const url = `${ORIGIN}${page}`;
  run.urls.push(url);
  const res = await run.get(url, { product: true });
  if (stored && (res.status === 404 || res.status === 410)) run.dead.add(page);
  const out = res.status === 200 ? parseProductPage(res.text, run.today) : null;
  run.pages.set(page, out);
  if (res.status === 200) run.loaded.add(page);
  if (out) run.parsed++;
  else if (res.status === 200 && stored) {
    if (!hasProductData(res.text)) run.empty.add(page);
  } else if (res.status === 200 && ++run.unreadable >= UNREADABLE_LIMIT && !run.parsed) throw new LayoutGone();
  return out;
}

/**
 * Reads the pages for one item; returns whether a page of a product that fits gave a regular price or showed an offer price. A stored
 * page (`stored`) that is gone, empty or does not fit the item is noted; `gone` is decided at the end of the run (see `goneList`).
 */
async function tryPages(run: Run, item: WantedItem, list: string[], stored = false): Promise<boolean> {
  let got = false;
  for (const page of list) {
    const r = await readPage(run, page, stored);
    if (!r && run.loaded.has(page)) run.blind.add(item.key);
    const who = r && (r.onOffer ? r : r.product);
    const named = who !== null && fits(item, who, false);
    if (named) run.used.add(page);
    else if (r) {
      run.suspect.add(item.key);
      if (stored) run.unfit.add(page);
    }
    const ok = named && who !== null && fits(item, who, true);
    if (!r || !ok) continue;
    got = true;
    if (!r.onOffer && !run.products.some((p) => p.id === r.product.id))
      run.products.push({ ...r.product, kind: "regular", page });
    else if (r.onOffer) run.onOffer++;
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

async function loadSitemap(run: Run): Promise<CatalogEntry<SitemapProduct>[] | null> {
  const url = `${ORIGIN}${SITEMAP_PATH}`;
  run.urls.push(url);
  const res = await run.get(url);
  const entries = res.status === 200 ? parseSitemap(res.text) : [];
  return entries.length ? prepareCatalog(entries) : null;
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
    return changedOutcome(run, "Aldi Nord: the product pages have no product data (PRODUCT_DETAIL_GET).");
  if (e instanceof FetchFailure && e.kind === "tooLarge" && urls[urls.length - 1]?.endsWith(SITEMAP_PATH))
    return changedOutcome(run, "Aldi Nord: the products sitemap is over the size cap.");
  const failed = failedOutcome(e, urls);
  const gone = goneList(run, false);
  if (failed.status === "partial") return { ...failed, products, misses, ...(gone ? { gone } : {}) };
  // A timeout, no connection or an oversized answer on one product page keeps what was read (the sitemap and refusals do not).
  const onProductPage = e instanceof FetchFailure && urls[urls.length - 1] !== `${ORIGIN}${SITEMAP_PATH}`;
  const soft = e instanceof FetchFailure && ["timeout", "offline", "tooLarge"].includes(e.kind);
  if (soft && onProductPage && (products.length || misses.length))
    return {
      status: "partial",
      products,
      urls,
      misses,
      ...(gone ? { gone } : {}),
      note: `Aldi Nord: ${failed.note ?? "a page failed"} The rest was kept.`,
    };
  return failed;
}

/** The outcome of a run that went through all items. */
function finishOutcome(run: Run): ChainOutcome {
  if (!run.parsed && run.unreadable >= UNREADABLE_LIMIT)
    return changedOutcome(run, "Aldi Nord: the product pages have no product data (PRODUCT_DETAIL_GET).");
  const gone = goneList(run, true);
  const note = run.onOffer
    ? `Aldi Nord: ${run.onOffer} product page(s) show an offer price today, so no regular price was taken.`
    : undefined;
  const { products, urls } = run;
  const misses = finalMisses(run);
  return { status: "ok", products, urls, misses, ...(gone ? { gone } : {}), ...(note ? { note } : {}) };
}

/** Does one item: its stored pages first, then the sitemap search. Returns an outcome only when the run ends. */
async function doItem(run: Run, item: WantedItem): Promise<ChainOutcome | undefined> {
  const stored = [...new Set((item.pages ?? []).map(productPath))]
    .filter((s): s is string => s !== undefined)
    .slice(0, PAGES_PER_ITEM);
  if (stored.length && (await tryPages(run, item, stored, true))) return undefined;
  if (!run.catalog) {
    const c = await loadSitemap(run);
    if (!c) return changedOutcome(run, "Aldi Nord: the products sitemap has no product pages.");
    run.catalog = c;
  }
  // The buy name first, an alternative only when the pages of the one before gave no price.
  for (const name of [item.name, ...(item.alt ?? [])]) {
    const list = matchPrepared(name, run.catalog, PAGES_PER_ITEM, { unit: item.container ?? item.unit })
      .map((c) => c.product.page)
      .filter((page) => !stored.includes(page))
      .slice(0, PAGES_PER_ITEM);
    if (await tryPages(run, item, list)) return undefined;
  }
  run.misses.push(item.key);
  return undefined;
}

/**
 * Regular prices for the wanted items; at most `PAGES_PER_ITEM` product pages per item, the sitemap once and only when needed.
 * `products` and `misses` come back for `ok` and for `partial` (limit, cancel, or a timeout, no connection or oversized answer on a product page); every other status has none (types.ts).
 */
export async function fetchAldiRegular(wanted: WantedItem[], get: Get, today: string): Promise<ChainOutcome> {
  const run = newRun(get, today);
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
