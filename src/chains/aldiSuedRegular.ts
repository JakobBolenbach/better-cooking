// Aldi Süd, regular prices on demand (issue #367, ADR 0012 addendum of 03.12.2026): the products sitemap of www.aldi-sued.de lists every
// product page as /produkt/<slug>-<id>. The slugs are matched against the list items (productMatch), and for at most two candidates per
// item, and only up to the first that fits, the product page is read (the run is aldiRegularRun.ts, as for Aldi Nord). A page gives a regular price only when four things agree:
// the schema.org Offer of the page (name, brand, price in EUR, the product's own address), the price the page shows in its price block,
// no sign of a reduction (a struck-through earlier price, a "Spare ..." tag, a discounted price) and a category that is not an offer
// category ("Wochenangebote"); a page that shows an offer, or a complete record without any price (a variant that is not sold), gives no row and no miss. The pack ("200 g"), the unit price ("21,45 €/1 kg") and
// the deposit come from the same price block. Only paths of the pattern /produkt/<slug>-<id> on www.aldi-sued.de are built; images and
// descriptions are dropped. The retailer's pages are about 850 kB each and the sitemap about 840 kB (5800 addresses, measured 03.12.2026).
// Tests: tests/chains/aldiSuedRegular.test.ts.

import { jsonLdBlocks } from "../schemaorg";
import { fetchRegularPrices, type PageRead, type Site, type SitemapProduct } from "./aldiRegularRun";
import { WWW_ORIGIN } from "./aldiSuedData";
import {
  asRecord,
  cleanText,
  ldProduct,
  MAX_BRAND,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausibleDeposit,
  plausiblePrice,
  unitPriceText,
} from "./common";
import type { ChainOutcome, Get, WantedItem } from "./types";

/** The products sitemap named in the site's robots.txt. */
export const SITEMAP_PATH = "/sitemap_products.xml";
/** The only product paths that are ever requested: a slug and the article number. */
export const PRODUCT_PATH = /^\/produkt\/([a-z0-9-]{1,140}?)-(\d{12,20})$/;
const MAX_SITEMAP_ENTRIES = 12000;

/** The product pages of the sitemap, titled by their slug without the article number; other addresses are ignored. */
export function parseSitemap(xml: string): SitemapProduct[] {
  const out: SitemapProduct[] = [];
  const seen = new Set<string>();
  const loc = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
  for (let m = loc.exec(xml); m && out.length < MAX_SITEMAP_ENTRIES; m = loc.exec(xml)) {
    if (!m[1].startsWith(`${WWW_ORIGIN}/`)) continue;
    const page = m[1].slice(WWW_ORIGIN.length);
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

/** "4,29" or "4,29 €" (also with a no-break space) as a number, else undefined. */
const euros = (s: string | undefined): number | undefined => {
  const m = /^(\d{1,4}),(\d{2})(?:\s|&nbsp;)*€?$/.exec((s ?? "").trim());
  return m ? plausiblePrice(Number(`${m[1]}.${m[2]}`)) : undefined;
};

/** The ld+json Product with an Offer, and the product's article number from the Offer's own address. */
function ldOffer(html: string): { ld: Record<string, unknown>; id: string; price?: number } | undefined {
  const ld = ldProduct(html);
  const offers = asRecord(Array.isArray(ld?.offers) ? ld.offers[0] : ld?.offers);
  const id = new RegExp(`^${WWW_ORIGIN}/produkt/[a-z0-9-]{1,140}?-(\\d{12,20})$`).exec(String(offers?.url))?.[1];
  if (!ld || offers?.priceCurrency !== "EUR" || !id) return undefined;
  // An empty or missing price is a record without a price (a variant that is not sold); a price that is there must read as one.
  const given = offers.price;
  if (given === undefined || given === null || (typeof given === "string" && given.trim() === "")) return { ld, id };
  const raw = typeof given === "string" ? /^\d{1,4}(?:\.\d{1,2})?$/.exec(given)?.[0] : undefined;
  const price = raw ? plausiblePrice(Number(raw)) : undefined;
  return price === undefined ? undefined : { ld, id, price };
}

/** Does the page carry a product with an Offer at all? A page that does but gave no price is unreadable, not gone. */
export const hasProductData = (html: string): boolean => ldProduct(html) !== undefined;

/** Signs of a reduction in the price block: a struck-through earlier price, the "Spare" tag, the discounted price, the on-sale class. */
const REDUCED = /base-price__was-price|base-price__discounted|base-price__discount-tag|base-price--on-sale/;

/**
 * The price block of the page's own product (`product-details__weight-and-price` up to the badges). The page also lists other products
 * (tiles that are on offer), so a sign of a reduction counts only inside this block; a page without it cannot be read.
 */
function priceBlock(html: string): string | undefined {
  const start = html.indexOf('product-details__weight-and-price"');
  if (start < 0) return undefined;
  const end = html.indexOf("product-details__text-badges", start);
  return html.slice(start, end > start && end - start < 4000 ? end : start + 4000);
}

/** The category names of the page's breadcrumb (schema.org BreadcrumbList). */
function crumbs(html: string): string[] {
  const names: string[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    const r = asRecord(n);
    if (!r) return;
    if (r["@type"] === "BreadcrumbList" && Array.isArray(r.itemListElement))
      for (const e of r.itemListElement) names.push(cleanText(asRecord(e)?.name, 80));
    walk(r["@graph"]);
  };
  jsonLdBlocks(html).forEach(walk);
  return names;
}

/** The offer categories ("Wochenangebote", "Aktionsartikel"): a product listed there shows an offer price. */
const OFFER_CATEGORY = /angebot|aktion/i;

/** The price the page shows in its price block ("4,29 €"), and the pack and unit price of its unit line ("200 g (21,45 €/1 kg)"). */
function shown(html: string, block: string): { price?: number; size?: string; unit?: string; deposit?: number } {
  const price = euros(/class="base-price__regular"><span>([^<]{1,20})<\/span>/.exec(block)?.[1]);
  const line = /product-details__unit-of-measurement">([^<]{1,100})</.exec(html)?.[1] ?? "";
  const size = cleanText(line.replace(/\s*\(.*$/, ""), MAX_SIZE_TEXT);
  const per = /\((\d{1,4}),(\d{2})(?:\s)*€\/1 (kg|l)\)/.exec(line);
  const dep = /class="base-price__deposit">\+(?:\s)*(\d{1,3},\d{2})/.exec(block)?.[1];
  return {
    ...(price ? { price } : {}),
    ...(size ? { size } : {}),
    ...(per ? { unit: unitPriceText(Number(`${per[1]}.${per[2]}`), per[3]) } : {}),
    ...(dep ? { deposit: plausibleDeposit(Number(dep.replace(",", "."))) } : {}),
  };
}

/** Reads a product page (html): the regular price, `onOffer` when the page shows a reduction or lies in an offer category, or null when it cannot be trusted. */
export function parseProductPage(html: string): PageRead {
  const o = ldOffer(html);
  if (!o) return null;
  const title = cleanText(o.ld.name, MAX_TITLE);
  const brand = cleanText(asRecord(o.ld.brand)?.name, MAX_BRAND);
  if (!title) return null;
  const who = { title, ...(brand ? { brand } : {}) };
  const block = priceBlock(html);
  if (block === undefined) return null;
  if (REDUCED.test(block) || crumbs(html).some((c) => OFFER_CATEGORY.test(c))) return { onOffer: true, ...who };
  const page = shown(html, block);
  // A record without a price whose price block shows none either: no price today (two readings agree); a price shown beside it is not trusted.
  if (o.price === undefined) return page.price === undefined ? { onOffer: true, noPrice: true, ...who } : null;
  // The page must show the price it states: two readings of one number, or no row.
  if (page.price === undefined || page.price !== o.price) return null;
  return {
    onOffer: false,
    product: {
      id: o.id,
      title,
      ...(brand ? { brand } : {}),
      price: o.price,
      ...(page.size ? { sizeText: page.size } : {}),
      ...(page.unit ? { unitPriceText: page.unit } : {}),
      ...(page.deposit ? { deposit: page.deposit } : {}),
    },
  };
}

const SITE: Site = {
  name: "Aldi Süd",
  origin: WWW_ORIGIN,
  sitemapPath: SITEMAP_PATH,
  dataName: "schema.org Offer",
  parseSitemap,
  productPath,
  parsePage: parseProductPage,
  hasData: hasProductData,
  pagesPerItem: 2,
  stopAtHit: true,
};

/** Regular prices for the wanted items; at most two product pages per item and the first that fits ends it, the sitemap once a day and only when needed (aldiRegularRun.ts). */
export const fetchAldiSuedRegular = (wanted: WantedItem[], get: Get, today: string): Promise<ChainOutcome> =>
  fetchRegularPrices(SITE, wanted, get, today);
