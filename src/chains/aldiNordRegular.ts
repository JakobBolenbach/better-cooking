// Aldi Nord, regular prices on demand (issue #238, ADR 0012): the products sitemap lists every product page as
// /produkt/<slug>-<id>.html. The slugs are matched against the list items (productMatch), and for at most three candidates per item the
// product page is read: schema.org Product/Offer JSON-LD (name, brand, price), plus the page's `PRODUCT_DETAIL_GET` data for the pack, the
// unit price, the deposit and to tell a regular price from an offer price (a product that is on offer today shows the offer price, so it
// gives no regular price; a page without that data is not read, because its JSON-LD price may be an offer price). Only paths of the pattern
// /produkt/<slug>-<id>.html on www.aldi-nord.de are built; Algolia is never called; images and descriptions are dropped. The sitemap (about
// 430 kB, 2400 addresses, measured 02.12.2026) is read at most once per run and only when an item needs it. The run itself (stored pages,
// misses, gone pages, limits) is aldiRegularRun.ts and is shared with Aldi Süd. Tests: tests/chains/aldiNordRegular.test.ts,
// tests/chains/aldiNordRegularCases.test.ts.

import { apiEntry, baseUnitPrice, ORIGIN } from "./aldiNordData";
import { fetchRegularPrices, PAGES_PER_ITEM, type PageRead, type Site, type SitemapProduct } from "./aldiRegularRun";
import {
  asRecord,
  cleanText,
  isoDay,
  ldProduct,
  MAX_BRAND,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausibleDeposit,
  plausiblePrice,
} from "./common";
import type { ChainOutcome, Get, WantedItem } from "./types";

export { PAGES_PER_ITEM };
export type { PageRead, SitemapProduct };

/** The products sitemap named in the site's sitemap index (/.aldi-nord-sitemap.xml). */
export const SITEMAP_PATH = "/sitemaps/.aldi-nord-sitemap-products.xml";
/** The only product paths that are ever requested. */
export const PRODUCT_PATH = /^\/produkt\/([a-z0-9-]{1,120})-(\d{1,12})\.html$/;
const MAX_SITEMAP_ENTRIES = 6000;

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

/** Does the page carry a product record at all (`PRODUCT_DETAIL_GET`)? */
export function hasProductData(html: string): boolean {
  const list = apiEntry(html, "PRODUCT_DETAIL_GET")?.products;
  return Array.isArray(list) && asRecord(list[0]) !== undefined;
}

const SITE: Site = {
  name: "Aldi Nord",
  origin: ORIGIN,
  sitemapPath: SITEMAP_PATH,
  dataName: "PRODUCT_DETAIL_GET",
  parseSitemap,
  productPath,
  parsePage: parseProductPage,
  hasData: hasProductData,
};

/**
 * Regular prices for the wanted items; at most `PAGES_PER_ITEM` product pages per item, the sitemap once and only when needed.
 * `products` and `misses` come back for `ok` and for `partial` (limit, cancel, or a timeout, no connection or oversized answer on a product page); every other status has none (types.ts).
 */
export const fetchAldiRegular = (wanted: WantedItem[], get: Get, today: string): Promise<ChainOutcome> =>
  fetchRegularPrices(SITE, wanted, get, today);
