// Aldi Nord, the offers (issue #238, ADR 0012): the pages /angebote.html (this week) and /angebote-vorschau.html (next week) are
// Next.js pages rendered on the server; `<script id="__NEXT_DATA__">` holds `props.pageProps.apiData`, a JSON string with the entry
// "OFFER_GET" whose `res.algoliaDataMap` maps an id to the product (name, brandName, salesUnit, currentPrice, depositValue,
// promotionPrices) and `res.categories` lists the offer blocks with their days. National: the request has no market. Facts only:
// images, descriptions and every other field are dropped. Block titles of non-food ("Damenmode", "Spielzeug") drop their products.
// Regular prices are in aldiNordRegular.ts. Parsers are pure; the fetch is the injected `get`. Tests: tests/chains/aldiNord.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import type { ChainOutcome, ChainSource, FetchedProduct, Get } from "./types";
import { apiEntry, baseUnitPrice, HOST, ORIGIN } from "./aldiNordData";
import { fetchAldiRegular } from "./aldiNordRegular";
import {
  asRecord,
  berlinDay,
  cleanText,
  isoDay,
  MAX_BRAND,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausibleDeposit,
  plausiblePrice,
} from "./common";

export const OFFERS_PATH = "/angebote.html";
export const PREVIEW_PATH = "/angebote-vorschau.html";
/** More products than this in one page are not read (the real page has about 300). */
const MAX_PRODUCTS = 2000;

/** Offer blocks that are not food (block titles of the page): their products are dropped. A block unknown here counts as food. */
const NON_FOOD_BLOCKS =
  /pflanz|haushalt|kosmetik|mode$|spielzeug|basteln|schlafzimmer|wohnen|^k(?:ü|ue)che$|deko|feuerwerk|heimwerk|multimedia|alltagshelfer|geschenk|kfz|haustier|wildtier|festtafel|garten|werkzeug|elektro|sport|auto/i;

export interface ParsedOffers {
  products: FetchedProduct[];
  /** Products seen in the page (before dropping non-food and implausible ones). */
  seen: number;
  /** Food products whose price is not plausible. */
  implausible: number;
}

interface Block {
  title: string;
  from?: string;
  until?: string;
  ids: string[];
}

/** The offer blocks (`res.categories[].content[]`) with the days of their category. */
function blocksOf(categories: unknown): Block[] {
  const out: Block[] = [];
  if (!Array.isArray(categories)) return out;
  for (const cat of categories) {
    const c = asRecord(cat);
    const from = isoDay(c?.startDate);
    const until = isoDay(c?.endDate);
    const content = Array.isArray(c?.content) ? c.content : [];
    for (const b of content) {
      const block = asRecord(b);
      const list = Array.isArray(block?.productIds) ? block.productIds : [];
      const ids = list.filter((i): i is string => typeof i === "string");
      out.push({ title: cleanText(block?.title, MAX_TITLE), from, until, ids });
    }
  }
  return out;
}

interface Period {
  price: unknown;
  from?: string;
  until?: string;
  earlier: unknown;
}

/** The offer periods of a product: its promotions, else the block's days with the current price. */
function periods(p: Record<string, unknown>, block: Block | undefined): Period[] {
  const promos = (Array.isArray(p.promotionPrices) ? p.promotionPrices : []).map(asRecord);
  const out: Period[] = [];
  for (const q of promos)
    if (q)
      out.push({
        price: q.priceValue,
        from: isoDay(q.validFromLocalDate),
        until: isoDay(q.validUntilLocalDate),
        earlier: asRecord(q.strikePrice)?.strikePriceValue,
      });
  if (out.length) return out;
  const cur = asRecord(p.currentPrice);
  return [
    {
      price: cur?.priceValue,
      from: block?.from ?? berlinDay(cur?.validFrom),
      until: block?.until ?? berlinDay(cur?.validUntil),
      earlier: asRecord(cur?.strikePrice)?.strikePriceValue,
    },
  ];
}

function offerRow(
  id: string,
  p: Record<string, unknown>,
  period: Period,
  category: string | undefined,
  preview: boolean,
): FetchedProduct | null {
  const title = cleanText(p.name, MAX_TITLE);
  const price = plausiblePrice(period.price);
  if (!title || price === undefined) return null;
  const brand = cleanText(p.brandName, MAX_BRAND);
  const earlier = plausiblePrice(period.earlier);
  const deposit = plausibleDeposit(p.depositValue);
  const sizeText = cleanText(p.salesUnit, MAX_SIZE_TEXT);
  const unit = baseUnitPrice(asRecord(p.currentPrice)?.basePrice);
  return {
    id,
    title,
    ...(brand ? { brand } : {}),
    price,
    ...(sizeText ? { sizeText } : {}),
    ...(unit ? { unitPriceText: unit } : {}),
    ...(deposit ? { deposit } : {}),
    ...(period.from ? { from: period.from } : {}),
    ...(period.until ? { until: period.until } : {}),
    ...(earlier && earlier > price ? { earlier } : {}),
    ...(category ? { category } : {}),
    kind: "offer",
    ...(preview ? { preview: true } : {}),
  };
}

/**
 * The offers of one page (html of /angebote.html or /angebote-vorschau.html), or null when the page has no `OFFER_GET` data (it changed).
 * `preview` marks the rows of next week's page.
 */
export function parseOffers(html: string, preview: boolean): ParsedOffers | null {
  const res = apiEntry(html, "OFFER_GET");
  const map = asRecord(res?.algoliaDataMap);
  if (!res || !map) return null;
  const blockOf = new Map<string, Block[]>();
  for (const b of blocksOf(res.categories)) for (const id of b.ids) blockOf.set(id, [...(blockOf.get(id) ?? []), b]);
  const products: FetchedProduct[] = [];
  let seen = 0;
  let implausible = 0;
  for (const [key, value] of Object.entries(map).slice(0, MAX_PRODUCTS)) {
    const p = asRecord(value);
    if (!p) continue;
    seen++;
    const mine = blockOf.get(key) ?? [];
    const own = mine.find((b) => !NON_FOOD_BLOCKS.test(b.title));
    if (mine.length && !own) continue;
    const id = cleanText(p.objectID ?? key, 40);
    if (!id) continue;
    periods(p, own).forEach((period, n) => {
      const row = offerRow(n === 0 ? id : `${id}-${period.from ?? n}`, p, period, own?.title, preview);
      if (row) products.push(row);
      else if (n === 0) implausible++;
    });
  }
  return { products, seen, implausible };
}

/** First and last day over the rows' periods, or undefined without any. */
function weekOf(rows: FetchedProduct[]): { from: string; until: string } | undefined {
  const froms = rows.map((r) => r.from).filter((d): d is string => !!d);
  const untils = rows.map((r) => r.until).filter((d): d is string => !!d);
  if (!froms.length || !untils.length) return undefined;
  return { from: froms.reduce((a, b) => (a < b ? a : b)), until: untils.reduce((a, b) => (a > b ? a : b)) };
}

const changed = (urls: string[], note: string): ChainOutcome => ({ status: "changed", products: [], urls, note });

/** Offers of this week, and of next week when the preview page is there. Two requests. */
export async function fetchAldiOffers(get: Get): Promise<ChainOutcome> {
  const urls: string[] = [];
  const current = `${ORIGIN}${OFFERS_PATH}`;
  let now: ParsedOffers | null;
  try {
    urls.push(current);
    const res = await get(current);
    now = res.status === 200 ? parseOffers(res.text, false) : null;
  } catch (e) {
    return failedOutcome(e, urls);
  }
  if (!now) return changed(urls, "Aldi Nord: the offers page has no offer data (OFFER_GET).");
  if (!now.products.length) return changed(urls, "Aldi Nord: the offers page has no food offers.");
  const bad = implausibleShare(now.implausible, now.implausible + now.products.length);
  if (bad) return changed(urls, `Aldi Nord: ${bad}`);
  const products = [...now.products];
  let note: string | undefined;
  const next = `${ORIGIN}${PREVIEW_PATH}`;
  try {
    urls.push(next);
    const res = await get(next);
    // 404 or 410: next week is not published yet, which is not an error.
    if (res.status === 200) {
      const later = parseOffers(res.text, true);
      if (later && !implausibleShare(later.implausible, later.implausible + later.products.length))
        products.push(...later.products);
      else note = "Aldi Nord: the preview page could not be read.";
    }
  } catch (e) {
    note = `Aldi Nord: the preview page was not read (${failedOutcome(e, urls).status}).`;
  }
  const week = weekOf(now.products);
  return { status: note ? "partial" : "ok", products, urls, ...(note ? { note } : {}), ...(week ? { week } : {}) };
}

export const aldiNord: ChainSource = {
  id: "aldi-nord",
  name: "Aldi Nord",
  parser: "aldi-nord@1",
  hosts: [HOST],
  needsMarket: false,
  fetchOffers: (_market, get) => fetchAldiOffers(get),
  fetchRegular: (_market, wanted, get, today) => fetchAldiRegular(wanted, get, today),
};
