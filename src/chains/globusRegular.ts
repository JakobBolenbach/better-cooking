// Globus, regular prices on demand (issue #238, ADR 0012): the product site's own search suggestion, GET
// produkte.globus.de/<slug>/suggest?search=<item>, one request per list item, answers an HTML fragment with up to ten products of that store
// (name, price, unit price "(19,95 € / 1 kg)", and a hidden JSON with the article number and the category path). The fragment says nothing
// about offers, so a price may be an offer price of the day; the flyer's offers are the place for those. Only the search words go out
// (the item's name without bracketed text), nothing else. The products are matched against the item by `productMatch`; at most three per
// item. A page of the shape without a product list (neither products nor "no result") counts as unreadable: with none readable the
// layout has changed. Product pages are never read, images are dropped. Tests: tests/chains/globus.test.ts.

import { failedOutcome } from "../fetchStatus";
import { matchProducts, TOP_PER_STORE } from "../productMatch";
import { readPackText } from "../packText";
import { asRecord, MAX_TITLE, plausiblePrice } from "./common";
import { euro, idText, ORIGIN_PRODUKTE, parseMarketId, suggestUnitPrice, text } from "./globusData";
import type { ChainOutcome, FetchedProduct, Get, Market, WantedItem } from "./types";

const MAX_PRODUCTS = 12;
const MAX_TERM = 60;
/** Unreadable answers with none readable before: the layout is gone. */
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

/** What a suggest fragment gives: the products (maybe none), or null when it is not a suggest fragment. */
export function parseSuggest(html: string): FetchedProduct[] | null {
  if (!html.includes("search-suggest-container")) return null;
  const out: FetchedProduct[] = [];
  const item = /<li\b[^>]*class="[^"]*\bsearch-suggest-product\b[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
  for (let m = item.exec(html); m && out.length < MAX_PRODUCTS; m = item.exec(html)) {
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
    out.push({
      id,
      title,
      price,
      ...(sizeText ? { sizeText } : {}),
      ...(unit ? { unitPriceText: unit } : {}),
      ...(category ? { category } : {}),
      kind: "regular",
    });
  }
  return out;
}

const changed = (urls: string[], note: string): ChainOutcome => ({ status: "changed", products: [], urls, note });

/**
 * Regular prices for the wanted items, one suggest request per item. `products`, `misses` and `items` come back for `ok` and for `partial`
 * (limit, cancel); every other status has none (types.ts). A stored product page (`WantedItem.page`) is not used: a suggest answer is
 * smaller than a product page.
 */
export async function fetchGlobusRegular(market: Market | null, wanted: WantedItem[], get: Get): Promise<ChainOutcome> {
  const id = parseMarketId(market?.id);
  if (!id) return { status: "error", products: [], urls: [], note: "Globus: no valid store (market) was chosen." };
  const urls: string[] = [];
  const products = new Map<string, FetchedProduct>();
  const misses: string[] = [];
  const items: Record<string, string[]> = {};
  let parsed = 0;
  let unreadable = 0;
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
        if (++unreadable >= UNREADABLE_LIMIT && !parsed)
          return changed(urls, "Globus: the product search has no product list.");
        continue;
      }
      parsed++;
      const fits = matchProducts(item.name, found, TOP_PER_STORE, { unit: item.unit }).slice(0, TOP_PER_STORE);
      if (!fits.length) {
        misses.push(item.key);
        continue;
      }
      items[item.key] = [...new Set(fits.map((f) => f.product.id))];
      for (const f of fits) if (!products.has(f.product.id)) products.set(f.product.id, f.product);
    }
  } catch (e) {
    const failed = failedOutcome(e, urls);
    return failed.status === "partial" ? { ...failed, products: [...products.values()], misses, items } : failed;
  }
  if (!parsed && unreadable) return changed(urls, "Globus: the product search has no product list.");
  return { status: "ok", products: [...products.values()], urls, misses, items };
}
