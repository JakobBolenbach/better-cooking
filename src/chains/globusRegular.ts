// Globus, regular prices on demand (issue #238, ADR 0012): the product site's own search suggestion, GET
// produkte.globus.de/<slug>/suggest?search=<item>, one request per list item, answers an HTML fragment with up to ten products of that store
// (name, price, unit price "(19,95 € / 1 kg)", and a hidden JSON with the article number and the category path). The fragment says nothing
// about offers, so a price may be an offer price of the day. The store's flyer is therefore read too (the offers just fetched, handed in by
// the chain, else one request for the file): a product that is on the flyer today (same article number, or the same price with a shared
// word in the name) gives no regular row; its page goes to `pages` instead, as Aldi Nord does. Only the search words go out (the item's
// name without bracketed text), nothing else. The products are matched against the item by `productMatch`; at most three per item.
// A fragment is readable only with at least one product block that yields a product, or with the "no result" line; anything else (a
// maintenance page, or the container with renamed product classes) is unreadable, and with none readable the layout has changed.
// Product pages are never read, images are dropped. Tests: tests/chains/globusRegular.test.ts.

import { failedOutcome } from "../fetchStatus";
import { matchProducts, TOP_PER_STORE } from "../productMatch";
import { readPackText } from "../packText";
import { foldName } from "../shopPrices";
import { asRecord, MAX_TITLE, plausiblePrice } from "./common";
import { euro, idText, ORIGIN_PRODUKTE, ORIGIN_WWW, parseMarketId, suggestUnitPrice, text } from "./globusData";
import { flyerState, OFFERS_PATH, parseOffers, weekRanges } from "./globusOffers";
import type { ChainOutcome, FetchedProduct, Get, Market, WantedItem } from "./types";

const MAX_PRODUCTS = 12;
const MAX_TERM = 60;
/** Unreadable answers with none readable before (counted over the whole run): the layout is gone. */
const UNREADABLE_LIMIT = 2;

/** The search words of a list item: bracketed text is dropped, at most MAX_TERM characters; "" if nothing is left. */
export function searchTerm(name: string): string {
  return text(name.replace(/\([^)]*\)|\[[^\]]*\]/g, " "), MAX_TERM);
}

/** The pack as the name writes it: its last part after a comma ("..., je kg" is goods by weight), else the whole name; none if no size is in it. */
function sizeOf(title: string): string | undefined {
  const last = title.slice(title.lastIndexOf(",") + 1).trim();
  if (last && readPackText(last)) return last;
  return readPackText(title) ? title : undefined;
}

/** The path of a product's page on the product site, from the link of its block ("/bochum/milch/4045/h-milch"); none for any other shape. */
function pagePath(block: string): string | undefined {
  const href = /<a\b[^>]*\shref="https:\/\/produkte\.globus\.de(\/[a-z0-9\-/_]{3,200})(?:\?[^"]*)?"/.exec(block)?.[1];
  return href && !href.includes("//") ? href : undefined;
}

/**
 * What a suggest fragment gives: the products (maybe none), or null when it is not a readable suggest fragment: neither the "no result"
 * line nor a product block that yields a product (the container alone proves nothing, a renamed class would look like "no result").
 */
export function parseSuggest(html: string): FetchedProduct[] | null {
  if (!html.includes("search-suggest-container")) return null;
  const out: FetchedProduct[] = [];
  const item = /<li\b[^>]*class="[^"]*\bsearch-suggest-product\b[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
  let blocks = 0;
  for (let m = item.exec(html); m && out.length < MAX_PRODUCTS; m = item.exec(html)) {
    blocks++;
    const block = m[1];
    let meta: Record<string, unknown> | undefined;
    try {
      const raw = /data-etracker-search-suggest-product='([^']*)'/.exec(block)?.[1];
      meta = raw ? asRecord(JSON.parse(raw)) : undefined;
    } catch {
      meta = undefined;
    }
    const id = idText(meta?.id || /\/(\d{6,14})\/[^/?"]*[?"]/.exec(block)?.[1]);
    const title = text(/search-suggest-product-name">([\s\S]*?)<\/div>/.exec(block)?.[1], MAX_TITLE);
    const price = plausiblePrice(
      euro(/<span class="search-suggest-product-price">([^<]*)<\/span>/.exec(block)?.[1]?.trim()),
    );
    if (!id || !title || price === undefined) continue;
    const unit = suggestUnitPrice(text(/search-suggest-product-reference-price">([^<]*)</.exec(block)?.[1], 60));
    const category = Array.isArray(meta?.category) ? text(meta.category[1], 60) : "";
    const sizeText = sizeOf(title);
    const page = pagePath(block);
    out.push({
      id,
      title,
      price,
      ...(sizeText ? { sizeText } : {}),
      ...(unit ? { unitPriceText: unit } : {}),
      ...(category ? { category } : {}),
      kind: "regular",
      ...(page ? { page } : {}),
    });
  }
  if (!out.length && (blocks || !/class="[^"]*\bsearch-suggest-no-result\b/.test(html))) return null;
  return out;
}

/** The word stems of a name (first five letters of each word of four or more, so "Banane" meets "Bananen"). */
const words = (title: string): string[] =>
  foldName(title)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4)
    .map((w) => w.slice(0, 5));

/**
 * Is the product on the store's flyer today? The same article number, or the same price with a word stem of the name in common (the flyer names
 * the brand and the shop's list does not, so the names rarely agree). A false hit only costs a regular price; a miss would store an
 * offer price as a regular one.
 */
export function onFlyer(product: FetchedProduct, flyer: FetchedProduct[], today: string): boolean {
  const mine = words(product.title);
  return flyer.some(
    (o) =>
      (o.from ?? "") <= today &&
      today <= (o.until ?? "") &&
      (o.id === product.id || (o.price === product.price && words(o.title).some((w) => mine.includes(w)))),
  );
}

const changed = (urls: string[], note: string): ChainOutcome => ({ status: "changed", products: [], urls, note });

/**
 * Regular prices for the wanted items, one suggest request per item. `offers` are the store's flyer rows if the caller has them from the
 * same day; without them the flyer is read once, when the first product fits. A flyer that is not there, cannot be
 * read or is older than the weekend gap ends the run as `changed` (as for the offers; nothing is written). On a Sunday or Monday morning the
 * file still is last week's: the items found are neither a miss nor a regular row, they wait for the new flyer. `products`, `misses`, `items` and `pages` come back for `ok` and for `partial`
 * (limit, cancel, unreadable answers); every other status has none (types.ts). A stored product page (`WantedItem.page`) is not used: a
 * suggest answer is smaller than a product page.
 */
export async function fetchGlobusRegular(
  market: Market | null,
  wanted: WantedItem[],
  get: Get,
  today: string,
  offers?: FetchedProduct[],
): Promise<ChainOutcome> {
  const id = parseMarketId(market?.id);
  if (!id) return { status: "error", products: [], urls: [], note: "Globus: no valid store (market) was chosen." };
  const urls: string[] = [];
  const products = new Map<string, FetchedProduct>();
  const misses: string[] = [];
  const items: Record<string, string[]> = {};
  const pages: Record<string, string> = {};
  let flyer = offers;
  let held = 0;
  let parsed = 0;
  let unreadable = 0;
  let onOffer = 0;
  const fail = (e: unknown): ChainOutcome => {
    const failed = failedOutcome(e, urls);
    return failed.status === "partial" ? { ...failed, products: [...products.values()], misses, items, pages } : failed;
  };
  // The flyer of the store, read once: its rows and whether it is this week's ("current"), last week's before the new file ("gap"), or
  // neither ("stale"). A file that is not there or not readable is null (the same `changed` as for the offers).
  const flyerRows = async (): Promise<{ rows: FetchedProduct[]; state: string } | null> => {
    if (!flyer) {
      const url = `${ORIGIN_WWW}${OFFERS_PATH(id.code)}`;
      urls.push(url);
      const res = await get(url);
      const read = res.status === 200 ? parseOffers(res.text) : null;
      if (!read) return null;
      flyer = read.products;
    }
    return { rows: flyer, state: flyerState(weekRanges(flyer), today).state };
  };
  try {
    for (const item of wanted) {
      const term = searchTerm(item.name);
      if (!term) {
        misses.push(item.key);
        continue;
      }
      const url = `${ORIGIN_PRODUKTE}/${id.slug}/suggest?search=${encodeURIComponent(term)}`;
      urls.push(url);
      const res = await get(url);
      const found = res.status === 200 ? parseSuggest(res.text) : null;
      if (!found) {
        unreadable++;
        if (unreadable >= UNREADABLE_LIMIT && !parsed)
          return changed(urls, "Globus: the product search has no product list.");
        continue;
      }
      parsed++;
      const fits = matchProducts(item.name, found, TOP_PER_STORE, { unit: item.unit }).slice(0, TOP_PER_STORE);
      if (!fits.length) {
        misses.push(item.key);
        continue;
      }
      const read = await flyerRows();
      if (!read)
        return changed(
          urls,
          "Globus: the flyer file is missing or has no pages, so offer prices cannot be told from regular ones.",
        );
      if (read.state === "stale")
        return changed(
          urls,
          "Globus: no offer of the flyer covers today, so offer prices cannot be told from regular ones.",
        );
      if (read.state === "gap") {
        // Last week's file (Sunday, Monday morning): the suggest may already show the new week's offer prices, so none is taken as regular.
        held++;
        continue;
      }
      const regular = fits.filter((f) => !onFlyer(f.product, read.rows, today));
      onOffer += fits.length - regular.length;
      if (!regular.length) {
        const page = fits.find((f) => f.product.page)?.product.page;
        if (page) pages[item.key] = page;
        continue;
      }
      items[item.key] = [...new Set(regular.map((f) => f.product.id))];
      for (const f of regular) if (!products.has(f.product.id)) products.set(f.product.id, f.product);
    }
  } catch (e) {
    return fail(e);
  }
  if (!parsed && unreadable) return changed(urls, "Globus: the product search has no product list.");
  const notes = [
    onOffer ? `${onOffer} product(s) are on this week's flyer, so no regular price was taken.` : "",
    held
      ? `${held} item(s) wait until the new flyer is published (it was not yet, so offer prices cannot be told from regular ones).`
      : "",
    unreadable ? `${unreadable} search answer(s) could not be read.` : "",
  ].filter(Boolean);
  return {
    status: unreadable ? "partial" : "ok",
    products: [...products.values()],
    urls,
    misses,
    items,
    pages,
    ...(notes.length ? { note: `Globus: ${notes.join(" ")}` } : {}),
  };
}
