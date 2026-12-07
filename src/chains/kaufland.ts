// Kaufland, the offers (issue #238, ADR 0012 "Amended 01.12.2026: fetched prices"): the page filiale.kaufland.de/angebote/uebersicht.html
// carries the state of its offers in `window.SSR['<id>'] = {component: 'OfferTemplate', props: {offerData: {cycles: [{categories: [{offers}]}]}}}`.
// It is the page of a default store, so the offers of the chosen store are those whose article number (`klNr`) is in the store's own list
// `/.kloffers.storeName=<id>.json` (article and period: an article counts for the store only in a period the store lists). About 5 % of a
// store's offers are regional and not on the shared page (counted in `note`, outcome still `ok`; `partial` is only for a limit or a cancel).
// Facts only: no images, no descriptions. The loyalty price (Kaufland Card, "XTRA") is the app price; an offer with price 0 has only that
// price (`appPrice` only, no `price`). A struck-through "UVP" price is never an earlier price. Non-food categories are dropped. No cookie,
// no store choice by header. Stores are in kauflandMarkets.ts. Parsers are pure; the fetch is the injected `get`. Tests: tests/chains/kaufland.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import type { ChainOutcome, ChainSource, FetchedProduct, Get, Market } from "./types";
import { asRecord, isoDay, MAX_BRAND, MAX_SIZE_TEXT, MAX_TITLE, plausiblePrice } from "./common";
import {
  ARTICLE,
  basePriceText,
  FOOD_PACK,
  HOST,
  isNonFoodCategory,
  isNonFoodTitle,
  moneyText,
  ORIGIN,
  pageText,
  sizeFrom,
  ssrProps,
  STORE_ID,
  storeHas,
  storeOfferList,
} from "./kauflandData";
import { findKauflandMarkets } from "./kauflandMarkets";

export const OFFERS_PATH = "/angebote/uebersicht.html";
export const storeOffersPath = (id: string): string => `/.kloffers.storeName=${id}.json`;
/** More offer entries than this in one page are not read (the real page has about 1100). */
const MAX_ENTRIES = 6000;

export interface ParsedOffers {
  /** Food offers of the whole page, preview rows marked, ids unique. Not yet filtered by a store. */
  products: (FetchedProduct & { klNr: string })[];
  /** Every article number on the page, also of dropped non-food (to count what a store has that the page lacks). */
  numbers: Set<string>;
  /** The current offer week of the page. */
  week?: { from: string; until: string };
  /** Offer entries seen, and the food ones whose price is not plausible. */
  seen: number;
  implausible: number;
}

interface Entry {
  offer: Record<string, unknown>;
  category: string;
  display: string;
  preview: boolean;
}

/** The offer entries of the page in order, or undefined when there is no `offerData.cycles[].categories[].offers[]`. */
function entriesOf(html: string): Entry[] | undefined {
  const cycles = asRecord(ssrProps(html, "OfferTemplate")?.offerData)?.cycles;
  if (!Array.isArray(cycles)) return undefined;
  const out: Entry[] = [];
  for (const cycle of cycles) {
    const categories = asRecord(cycle)?.categories;
    if (!Array.isArray(categories)) continue;
    for (const cat of categories) {
      const c = asRecord(cat);
      const offers = Array.isArray(c?.offers) ? c.offers : [];
      const name = typeof c?.name === "string" ? c.name.slice(0, 80) : "";
      for (const o of offers) {
        const offer = asRecord(o);
        if (offer && out.length < MAX_ENTRIES)
          out.push({
            offer,
            category: name,
            display: pageText(c?.displayName, MAX_TITLE),
            preview: /vorwerbung/i.test(name),
          });
      }
    }
  }
  return out;
}

const dayOf = (o: Record<string, unknown>, sales: string, plain: string): string | undefined =>
  isoDay(o[sales]) ?? isoDay(o[plain]);

/** The current week: the most common last day of the non-preview offers, and the earliest first day of those. */
function weekOf(entries: Entry[]): { from: string; until: string } | undefined {
  const count = new Map<string, number>();
  for (const e of entries) {
    if (e.preview) continue;
    const until = dayOf(e.offer, "salesTo", "dateTo");
    if (until) count.set(until, (count.get(until) ?? 0) + 1);
  }
  let until: string | undefined;
  for (const [day, n] of count)
    if (!until || n > (count.get(until) ?? 0) || (n === count.get(until) && day > until)) until = day;
  if (!until) return undefined;
  let from: string | undefined;
  for (const e of entries) {
    if (e.preview || dayOf(e.offer, "salesTo", "dateTo") !== until) continue;
    const day = dayOf(e.offer, "salesFrom", "dateFrom");
    if (day && (!from || day < from)) from = day;
  }
  return from && from <= until ? { from, until } : undefined;
}

/** The offer of one entry as a product; null if it has no name or no plausible price (`bad` tells the second case). */
function offerRow(e: Entry, klNr: string): { row?: FetchedProduct & { klNr: string }; bad?: boolean } {
  const o = e.offer;
  const brandOrName = pageText(o.title, MAX_TITLE);
  const subtitle = pageText(o.subtitle, MAX_TITLE);
  const title = subtitle || brandOrName || pageText(o.detailTitle, MAX_TITLE);
  if (!title) return {};
  const brand = subtitle && brandOrName ? brandOrName.slice(0, MAX_BRAND) : "";
  const app = moneyText(o.loyaltyFormattedPrice);
  const price = plausiblePrice(o.price);
  // An XTRA-only offer (the page's price is 0) has only the app price; `price` stays absent, never 0.
  const appOnly = price === undefined && o.price === 0 && app !== undefined;
  if (price === undefined && !appOnly) return { bad: true };
  const first = price ?? app ?? 0;
  const appPrice = appOnly ? app : app !== undefined && app < first ? app : undefined;
  const earlierRaw = moneyText(appOnly ? (o.loyaltyFormattedOldPrice ?? o.formattedOldPrice) : o.formattedOldPrice);
  const from = dayOf(o, "salesFrom", "dateFrom");
  const until = dayOf(o, "salesTo", "dateTo");
  if (!from || !until || until < from) return {};
  const size = sizeFrom(o.unit, MAX_SIZE_TEXT);
  const unit = basePriceText(o.basePrice) ?? (appOnly ? basePriceText(o.loyaltyBasePrice) : undefined);
  return {
    row: {
      id: klNr,
      klNr,
      title,
      ...(brand ? { brand } : {}),
      ...(price !== undefined ? { price } : {}),
      ...(appPrice !== undefined ? { appPrice } : {}),
      ...(size ? { sizeText: size } : {}),
      ...(unit ? { unitPriceText: unit } : {}),
      from,
      until,
      ...(earlierRaw !== undefined && earlierRaw > first ? { earlier: earlierRaw } : {}),
      ...(e.display ? { category: e.display } : {}),
      kind: "offer",
    },
  };
}

type Row = FetchedProduct & { klNr: string };

/** The same offer in a second category (the page lists a product under its aisle and under "Foodknüller"): fill what the first row lacks. */
function mergeRow(into: Row, other: Row): void {
  if (into.price === undefined && other.price !== undefined) into.price = other.price;
  for (const key of ["brand", "appPrice", "sizeText", "unitPriceText", "earlier", "category"] as const)
    if (into[key] === undefined && other[key] !== undefined) Object.assign(into, { [key]: other[key] });
  if (into.earlier !== undefined && into.earlier <= (into.price ?? into.appPrice ?? 0)) delete into.earlier;
}

/** The offers of the page (html of /angebote/uebersicht.html), or null when it has no offer data (the page changed). */
export function parseOffers(html: string): ParsedOffers | null {
  const entries = entriesOf(html);
  if (!entries) return null;
  const week = weekOf(entries);
  const numbers = new Set<string>();
  const denied = new Set<string>();
  const badNumbers: string[] = [];
  const byKey = new Map<string, Row>();
  // Articles that sit only in the preview have no aisle to tell food from non-food: their pack decides (FOOD_PACK).
  const inPreview = new Set<string>();
  const aisled = new Set<string>();
  for (const e of entries) {
    const nr = e.offer.klNr;
    if (typeof nr === "string") (e.preview ? inPreview : aisled).add(nr);
  }
  for (const nr of aisled) inPreview.delete(nr);
  for (const e of entries) {
    const raw = e.offer.klNr;
    if (typeof raw !== "string" || !ARTICLE.test(raw)) continue;
    numbers.add(raw);
    if (isNonFoodCategory(e.category)) denied.add(raw);
    const { row, bad } = offerRow(e, raw);
    if (bad) badNumbers.push(raw);
    if (!row) continue;
    if (week && row.from! > week.until) row.preview = true;
    const key = `${raw}|${row.from}`;
    const have = byKey.get(key);
    if (have) mergeRow(have, row);
    else byKey.set(key, row);
  }
  const food = [...byKey.values()].filter(
    (r) =>
      !denied.has(r.klNr) && !isNonFoodTitle(r.title) && (!inPreview.has(r.klNr) || FOOD_PACK.test(r.sizeText ?? "")),
  );
  // Ids: the article number; a second period of the same article (this week and next, or a second start day) gets `-<from>`.
  const products: Row[] = [];
  const used = new Set<string>();
  for (const r of [...food.filter((x) => !x.preview), ...food.filter((x) => x.preview)]) {
    const id = used.has(r.klNr) ? `${r.klNr}-${r.from}` : r.klNr;
    if (used.has(id)) continue;
    used.add(id);
    used.add(r.klNr);
    products.push({ ...r, id });
  }
  const implausible = new Set(badNumbers.filter((n) => !denied.has(n))).size;
  return { products, numbers, ...(week ? { week } : {}), seen: entries.length, implausible };
}

const changed = (urls: string[], note: string): ChainOutcome => ({ status: "changed", products: [], urls, note });

/** The offers of a store: the page's offers that are in the store's list for their period; regional ones that the page lacks are counted. */
export async function fetchKauflandOffers(market: Market | null, get: Get): Promise<ChainOutcome> {
  if (!market || market.chain !== "kaufland" || !STORE_ID.test(market.id))
    return { status: "error", products: [], urls: [], note: "Kaufland: no store chosen." };
  const urls: string[] = [];
  let page: ParsedOffers | null;
  let mine: ReturnType<typeof storeOfferList>;
  try {
    urls.push(`${ORIGIN}${OFFERS_PATH}`);
    const res = await get(urls[0], { ahead: 1 });
    page = res.status === 200 ? parseOffers(res.text) : null;
    if (!page) return changed(urls, "Kaufland: the offers page has no offer data.");
    urls.push(`${ORIGIN}${storeOffersPath(market.id)}`);
    const list = await get(urls[1], { ahead: 0 });
    mine = list.status === 200 ? storeOfferList(list.text) : undefined;
  } catch (e) {
    return failedOutcome(e, urls);
  }
  if (!mine) return changed(urls, "Kaufland: the store's offer list could not be read.");
  const bad = implausibleShare(page.implausible, page.implausible + page.products.length);
  if (bad) return changed(urls, `Kaufland: ${bad}`);
  const products = page.products
    .filter((p) => storeHas(mine, p.klNr, p.from, p.until))
    .map(({ klNr: _nr, ...rest }) => rest);
  if (!products.length) return changed(urls, "Kaufland: the store has no food offers on the page.");
  const missing = [...mine.keys()].filter((nr) => !page.numbers.has(nr)).length;
  // The page never has every offer of a store (93-98 %), so this is the normal state, not `partial` (which is for a limit or a cancel).
  const note = missing
    ? `Kaufland: ${missing} regional offers of this store have no details on the shared page.`
    : undefined;
  return {
    status: "ok",
    products,
    urls,
    ...(note ? { note } : {}),
    ...(page.week ? { week: page.week } : {}),
  };
}

export const kaufland: ChainSource = {
  id: "kaufland",
  name: "Kaufland",
  parser: "kaufland@1",
  hosts: [HOST],
  needsMarket: true,
  fullRange: true,
  findMarkets: findKauflandMarkets,
  fetchOffers: (market, get) => fetchKauflandOffers(market, get),
};
