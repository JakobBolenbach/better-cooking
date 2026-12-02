// Aldi Nord, the offers (issue #238, ADR 0012): the pages /angebote.html (this week) and /angebote-vorschau.html (next week) are
// Next.js pages rendered on the server; `<script id="__NEXT_DATA__">` holds `props.pageProps.apiData`, a JSON string with the entry
// "OFFER_GET" whose `res.algoliaDataMap` maps an id to the product (name, brandName, salesUnit, currentPrice, depositValue,
// promotionPrices) and `res.categories` lists the offer blocks with their days. National: the request has no market. Facts only:
// images, descriptions and every other field are dropped. Block titles of non-food ("Damenmode", "Spielzeug") drop their products.
// Regular prices are in aldiNordRegular.ts. Parsers are pure; the fetch is the injected `get`. Tests: tests/chains/aldiNord.test.ts.

import { addDays } from "../dates";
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
  /** The days of the page's offer categories (`res.categories`), where both are real dates. */
  ranges: { from: string; until: string }[];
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
  const ids = new Set<string>();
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
      if (!row) {
        if (n === 0) implausible++;
      } else if (!ids.has(row.id)) {
        ids.add(row.id);
        products.push(row);
      }
    });
  }
  return { products, ranges: rangesOf(res.categories), seen, implausible };
}

/** The days of the offer categories; ranges over 8 days (permanent ranges such as "always cheap") are no offer week. */
function rangesOf(categories: unknown): { from: string; until: string }[] {
  const out: { from: string; until: string }[] = [];
  for (const b of blocksOf(categories)) {
    if (!b.from || !b.until || b.until < b.from || addDays(b.from, 8) < b.until) continue;
    if (!out.some((r) => r.from === b.from && r.until === b.until)) out.push({ from: b.from, until: b.until });
  }
  return out;
}

/**
 * The current offer week (ADR "Offers are fresh"): the span of the categories that contain `today` (the page's own days, about Monday to
 * Saturday), else Monday to Sunday around `today`. The days of single promotions are not used: some run Thursday to Wednesday into the
 * next week and would make an old fetch look fresh until then.
 */
export function offerWeek(
  ranges: { from: string; until: string }[],
  today: string,
): { from: string; until: string } | undefined {
  const day = isoDay(today);
  if (!day) return undefined;
  const now = ranges.filter((r) => r.from <= day && day <= r.until);
  if (now.length)
    return {
      from: now.reduce((a, r) => (r.from < a ? r.from : a), now[0].from),
      until: now.reduce((a, r) => (r.until > a ? r.until : a), now[0].until),
    };
  const sinceMonday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const from = addDays(day, -sinceMonday);
  return { from, until: addDays(from, 6) };
}

/**
 * The preview rows that are next week's: they start after `until` of this week. A product on offer in both weeks has the same id; its
 * preview row takes the id with its first day (`-<from>`), and a row whose id is still taken is dropped. `taken` is updated.
 */
function previewRows(rows: FetchedProduct[], taken: Set<string>, until: string | undefined): FetchedProduct[] {
  const out: FetchedProduct[] = [];
  for (const r of rows) {
    if (!r.from || (until && r.from <= until)) continue;
    const id = taken.has(r.id) ? `${r.id}-${r.from}` : r.id;
    if (taken.has(id)) continue;
    taken.add(id);
    out.push(id === r.id ? r : { ...r, id });
  }
  return out;
}

const changed = (urls: string[], note: string): ChainOutcome => ({ status: "changed", products: [], urls, note });

/**
 * Offers of this week, and of next week when the preview page is there. Two requests. Preview rows that repeat a row of this week, or
 * that start inside this week (the page may show this week's offers while next week's are not published), are dropped, so every id is
 * unique in the outcome.
 */
export async function fetchAldiOffers(get: Get, today: string): Promise<ChainOutcome> {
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
  const week = offerWeek(now.ranges, today);
  const products = [...now.products];
  const ids = new Set(products.map((r) => r.id));
  let note: string | undefined;
  const next = `${ORIGIN}${PREVIEW_PATH}`;
  try {
    urls.push(next);
    const res = await get(next);
    // 404 or 410: next week is not published yet, which is not an error.
    if (res.status === 200) {
      const later = parseOffers(res.text, true);
      if (later && !implausibleShare(later.implausible, later.implausible + later.products.length))
        products.push(...previewRows(later.products, ids, week?.until));
      else note = "Aldi Nord: the preview page could not be read.";
    }
  } catch (e) {
    const failed = failedOutcome(e, urls);
    // A refusal of the preview ends everything: the chain is `blocked` (the caller pauses the store), the current offers are not kept.
    if (failed.status === "blocked") return failed;
    note = `Aldi Nord: the preview page was not read (${failed.status}).`;
  }
  return { status: note ? "partial" : "ok", products, urls, ...(note ? { note } : {}), ...(week ? { week } : {}) };
}

export const aldiNord: ChainSource = {
  id: "aldi-nord",
  name: "Aldi Nord",
  parser: "aldi-nord@1",
  hosts: [HOST],
  needsMarket: false,
  fetchOffers: (_market, get, today) => fetchAldiOffers(get, today),
  fetchRegular: (_market, wanted, get, today) => fetchAldiRegular(wanted, get, today),
};
