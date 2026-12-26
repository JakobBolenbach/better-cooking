// Globus, regular prices on demand (issue #238, ADR 0012): the product site's own search suggestion, GET
// produkte.globus.de/<slug>/suggest?search=<item>, one request per list item, answers an HTML fragment with up to ten products of that store
// (name, price, unit price "(19,95 € / 1 kg)", and a hidden JSON with the article number and the category path). The fragment says nothing
// about offers, so a price may be an offer price of the day. The store's flyer is therefore read too (the offers just fetched, handed in by
// the chain, else one request for the file, read and checked by `readFlyer` as for the offers, before any search): a product that is on the
// flyer today (same article number, or the same price with a shared word in the name) gives no regular row; the item is then neither found
// nor a miss and is searched again next time. Only the search words go out (the item's name without bracketed text), nothing else. The
// products are matched against the item by `productMatch`; at most three per item, each row carries its `page` (the caller keeps no map).
// Stored pages (`WantedItem.pages`) are not read: a suggest answer is smaller than a product page.
// A fragment is readable only with at least one product block that yields a product, or with the "no result" line; anything else (a
// maintenance page, or the container with renamed product classes) is unreadable, and with none readable the layout has changed.
// Product pages are never read, images are dropped. Tests: tests/chains/globusRegular.test.ts.

import { failedOutcome } from "../fetchStatus";
import { changed } from "./offerWeek";
import { TOP_PER_STORE } from "../productMatch";
import { matchProductsLight, type LightPhase } from "../productSubstitute";
import { readPackText } from "../packText";
import { foldName } from "../shopPrices";
import { asRecord, MAX_TITLE, plausiblePrice, searchTerm, text } from "./common";

export { searchTerm };
import { euro, idText, ORIGIN_PRODUKTE, parseMarketId, suggestUnitPrice } from "./globusData";
import { type Flyer, flyerState, readFlyer, weekRanges } from "./globusOffers";
import { FetchFailure, type ChainOutcome, type FetchedProduct, type Get, type Market, type WantedItem } from "./types";

const MAX_PRODUCTS = 12;
/** Unreadable answers with none readable before (counted over the whole run): the layout is gone. */
const UNREADABLE_LIMIT = 2;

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

/** What one run has collected. */
interface Run {
  urls: string[];
  products: Map<string, FetchedProduct>;
  /** Keys of the items whose answer was read (#483). */
  asked: string[];
  misses: string[];
  /** Fitting products that are on the flyer today. */
  onOffer: number;
  /** Search answers that were not a suggest fragment, and how many were. */
  unreadable: number;
  parsed: number;
}

/** Failures of one search answer that end the reading but keep what was read. */
const SOFT: ReadonlySet<string> = new Set(["timeout", "offline", "server", "unexpected", "tooLarge"]);

const gone = "Globus: the product search has no product list.";

/** What the search for one name gave: the matching products, or an outcome that ends the run, or none when the answer was unreadable. */
type Fits = ReturnType<typeof matchProductsLight<FetchedProduct>>;
type Searched = { fits: Fits; plain: Fits } | ChainOutcome | undefined;

async function searchName(name: string, item: WantedItem, slug: string, get: Get, run: Run): Promise<Searched> {
  const url = `${ORIGIN_PRODUKTE}/${slug}/suggest?search=${encodeURIComponent(searchTerm(name))}`;
  run.urls.push(url);
  const res = await get(url);
  const found = res.status === 200 ? parseSuggest(res.text) : null;
  if (!found) {
    run.unreadable++;
    return run.unreadable >= UNREADABLE_LIMIT && !run.parsed ? changed(run.urls, gone) : undefined;
  }
  run.parsed++;
  const need = { unit: item.container ?? item.unit };
  // The reading as asked decides per name; the reading without "light" is kept for the case that no name found a product as asked.
  const read = (phase: LightPhase) =>
    matchProductsLight(name, found, TOP_PER_STORE, need, phase).slice(0, TOP_PER_STORE);
  return { fits: read("asked"), plain: read("plain") };
}

/**
 * One list item: the search, the match, the flyer check. Returns an outcome only when the run ends (`changed`). The buy name is searched
 * first; an alternative ("ersatzweise ...") only when that search found no fitting product. An unreadable answer ends the item without a miss.
 */
async function searchItem(
  item: WantedItem,
  slug: string,
  get: Get,
  run: Run,
  flyer: FetchedProduct[],
  today: string,
): Promise<ChainOutcome | undefined> {
  const take = (fits: Fits) => {
    const regular = fits.filter((f) => !onFlyer(f.product, flyer, today));
    run.onOffer += fits.length - regular.length;
    for (const f of regular) if (!run.products.has(f.product.id)) run.products.set(f.product.id, f.product);
  };
  let plain: Fits = [];
  for (const name of [item.name, ...(item.alt ?? [])]) {
    if (!searchTerm(name)) continue;
    const searched = await searchName(name, item, slug, get, run);
    if (!searched || "status" in searched) return searched;
    if (searched.fits.length) {
      take(searched.fits);
      return undefined;
    }
    if (!plain.length) plain = searched.plain;
  }
  if (plain.length) {
    take(plain);
    return undefined;
  }
  run.misses.push(item.key);
  return undefined;
}

/** The flyer of the day: the offers handed in when they are this week's, else the checked file (one request); or the outcome that ends the run. */
async function flyerOf(
  code: string,
  get: Get,
  today: string,
  run: Run,
  offers?: FetchedProduct[],
): Promise<Flyer | ChainOutcome> {
  const state = offers ? flyerState(weekRanges(offers), today) : undefined;
  if (offers && state && state.state === "current") return { rows: offers, flyer: state };
  return readFlyer(code, get, today, run.urls);
}

function finish(run: Run): ChainOutcome {
  const notes = [
    run.onOffer ? `${run.onOffer} product(s) are on this week's flyer, so no regular price was taken.` : "",
    run.unreadable ? `${run.unreadable} search answer(s) could not be read.` : "",
  ].filter(Boolean);
  return {
    status: run.unreadable ? "partial" : "ok",
    ...(run.unreadable ? { gap: "unreadable" as const } : {}),
    products: [...run.products.values()],
    urls: run.urls,
    misses: run.misses,
    asked: run.asked,
    ...(notes.length ? { note: `Globus: ${notes.join(" ")}` } : {}),
  };
}

/**
 * Regular prices for the wanted items, one suggest request per item. `offers` are the store's flyer rows if the caller has them from the
 * same day and this week; without them the flyer is read before the first search. A flyer that is not there, cannot be read or is
 * not understood ends the run as `changed` (as for the offers; nothing is written). When the file is last week's (Sunday, Monday morning)
 * or already next week's, the suggest may show the other week's offer prices: the run then ends `ok` without a search, rows or misses, with a
 * note, and the items are asked for again on the next run. `products` and `misses` come back for `ok` and `partial` (limit, cancel,
 * unreadable answers, and a timeout, no connection or an oversized answer on one search once a row or a miss was read); every other status has none (types.ts).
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
  const run: Run = { urls: [], products: new Map(), asked: [], misses: [], onOffer: 0, unreadable: 0, parsed: 0 };
  let searching = false;
  try {
    const read = await flyerOf(id.code, get, today, run, offers);
    if (!("flyer" in read)) return read;
    if (read.flyer.state !== "current")
      return {
        status: "ok",
        products: [],
        urls: run.urls,
        misses: [],
        asked: [],
        note: "Globus: the flyer is not this week's yet or already next week's, so offer prices cannot be told from regular ones; asked again next time.",
      };
    searching = true;
    for (const item of wanted) {
      const unreadable = run.unreadable;
      const stop = await searchItem(item, id.slug, get, run, read.rows, today);
      if (stop) return stop;
      // An answer that could not be read told nothing: the item counts as not asked.
      if (run.unreadable === unreadable) run.asked.push(item.key);
    }
  } catch (e) {
    const failed = failedOutcome(e, run.urls);
    // A timeout, a lost connection or an oversized answer on one search keeps the rows read so far (ADR "Errors"), as at Aldi Nord. With
    // no row and no miss yet there is nothing to keep: the failure then counts as it is (no connection is a gap, not a partial run).
    const soft =
      searching && e instanceof FetchFailure && SOFT.has(e.kind) && (run.products.size > 0 || run.misses.length > 0);
    return soft || failed.status === "partial"
      ? {
          ...failed,
          status: "partial",
          gap: failed.gap ?? (failed.status === "changed" ? "unreadable" : "connection"),
          products: [...run.products.values()],
          misses: run.misses,
          asked: run.asked,
        }
      : failed;
  }
  if (!run.parsed && run.unreadable) return changed(run.urls, gone);
  return finish(run);
}
