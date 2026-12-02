// Aldi Nord, regular prices on demand (issue #238, ADR 0012): the products sitemap lists every product page as
// /produkt/<slug>-<id>.html. The slugs are matched against the list items (productMatch), and for at most three candidates per item the
// product page is read: schema.org Product/Offer JSON-LD (name, brand, price), plus the page's `PRODUCT_DETAIL_GET` data for the pack, the
// unit price, the deposit and to tell a regular price from an offer price (a product that is on offer today shows the offer price, so it
// gives no regular price). Only paths of the pattern /produkt/<slug>-<id>.html on www.aldi-nord.de are built; Algolia is never called;
// images and descriptions are dropped. A product page address that an earlier fetch stored (`WantedItem.page`) is read directly, without
// the sitemap. The sitemap (about 430 kB, 2400 addresses, measured 02.12.2026) is read at most once per run and only when an item needs it.
// Tests: tests/chains/aldiNord.test.ts.

import { failedOutcome } from "../fetchStatus";
import { matchProducts, prepareCatalog, type CatalogEntry, type MatchProduct } from "../productMatch";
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

/** What a product page gives: the product, or `onOffer` when its price is an offer price (no regular price), or null when nothing was read. */
export type PageRead = { product: PageProduct; onOffer: false } | { onOffer: true } | null;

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

/** Reads a product page (html). `today` is the ISO day. */
export function parseProductPage(html: string, today: string): PageRead {
  const ld = ldProduct(html);
  const detail = apiEntry(html, "PRODUCT_DETAIL_GET");
  const list = Array.isArray(detail?.products) ? detail.products : [];
  const p = asRecord(list[0]);
  if (p && onOfferToday(p, today)) return { onOffer: true };
  const offers = asRecord(Array.isArray(ld?.offers) ? ld.offers[0] : ld?.offers);
  const cur = asRecord(p?.currentPrice);
  const title = cleanText(ld?.name ?? p?.name, MAX_TITLE);
  const price = plausiblePrice(offers?.price ?? cur?.priceValue);
  const id = cleanText(ld?.sku ?? p?.objectID, 40);
  if (!title || price === undefined || !id) return null;
  const brand = cleanText(asRecord(ld?.brand)?.name ?? p?.brandName, MAX_BRAND);
  const sizeText = cleanText(p?.salesUnit, MAX_SIZE_TEXT);
  const unit = baseUnitPrice(cur?.basePrice);
  const deposit = plausibleDeposit(p?.depositValue);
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

const fits = (item: WantedItem, p: PageProduct): boolean =>
  matchProducts(item.name, [{ title: p.title, brand: p.brand }], 1, { unit: item.unit }).length > 0;

/** Regular prices for the wanted items; at most `PAGES_PER_ITEM` product pages per item, the sitemap once and only when needed. */
export async function fetchAldiRegular(wanted: WantedItem[], get: Get, today: string): Promise<ChainOutcome> {
  const urls: string[] = [];
  const products: FetchedProduct[] = [];
  const misses: string[] = [];
  const pages = new Map<string, PageRead>();
  let catalog: CatalogEntry<SitemapProduct>[] | undefined;
  let onOffer = 0;

  async function read(page: string): Promise<PageRead> {
    if (pages.has(page)) return pages.get(page) ?? null;
    const url = `${ORIGIN}${page}`;
    urls.push(url);
    const res = await get(url, { product: true });
    const out = res.status === 200 ? parseProductPage(res.text, today) : null;
    pages.set(page, out);
    return out;
  }

  /** Reads the pages for one item; returns whether it got a regular price or saw an offer price. */
  async function tryPages(item: WantedItem, list: string[]): Promise<boolean> {
    let got = false;
    for (const page of list) {
      const r = await read(page);
      if (!r) continue;
      if (r.onOffer) {
        onOffer++;
        got = true;
      } else if (fits(item, r.product)) {
        products.push({ ...r.product, kind: "regular", page, item: item.key });
        got = true;
      }
    }
    return got;
  }

  try {
    for (const item of wanted) {
      const stored = productPath(item.page);
      if (stored && (await tryPages(item, [stored]))) continue;
      if (!catalog) {
        const url = `${ORIGIN}${SITEMAP_PATH}`;
        urls.push(url);
        const res = await get(url);
        const entries = res.status === 200 ? parseSitemap(res.text) : [];
        if (!entries.length) {
          return {
            status: "changed",
            products,
            urls,
            misses,
            note: "Aldi Nord: the products sitemap has no product pages.",
          };
        }
        catalog = prepareCatalog(entries);
      }
      const candidates = matchProducts(
        item.name,
        catalog.map((c) => c.product),
        PAGES_PER_ITEM,
        { unit: item.unit },
      );
      const list = candidates.slice(0, PAGES_PER_ITEM).map((c) => c.product.page);
      if (!(await tryPages(item, list))) misses.push(item.key);
    }
  } catch (e) {
    if (e instanceof FetchFailure && e.kind === "tooLarge" && urls[urls.length - 1]?.endsWith(SITEMAP_PATH)) {
      return {
        status: "changed",
        products,
        urls,
        misses,
        note: "Aldi Nord: the products sitemap is over the size cap.",
      };
    }
    return { ...failedOutcome(e, urls), products, misses };
  }
  const note = onOffer
    ? `Aldi Nord: ${onOffer} product page(s) show an offer price today, so no regular price was taken.`
    : undefined;
  return { status: "ok", products, urls, misses, ...(note ? { note } : {}) };
}
