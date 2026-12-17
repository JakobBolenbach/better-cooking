// REWE, regular prices on demand (ADR 0018): the stationary product search of the user's market, GET /api/stationary-product-search/products?query=<item>&wwIdent=<market id>,
// one request per list item (every due item in one run, the plan puts the items without any price first), answers JSON `{ products: [...] }` with about twelve products of that
// market's shelf. A product is read for: `id` (the article number, no GTIN), `title`, `pricing.current` and `pricing.regular` (cents), `pricing.refund` (deposit, cents),
// `pricing.grammage` (the pack, "500ml (1 l = 1,98 €)") and `pricing.base` (unit price in cents with `quantity` and `unit` "KG" or "L"). Not read, not stored: the image address, the brand
// text, the commodity group, `availableInOnlineShop`. The first buy name of an item is searched; when no product of the answer fits and the item has an alternative buy name, that name is searched once more (#671, never a third request). The products are matched against the item by `productMatch`
// (the buy name, then its alternatives), every fitting product of an answer is kept. The regular price is stored as the product's regular row; when `current` is below `regular` the lower price is a day offer (`ChainOutcome.dayOffers`, valid on the fetch
// day only, REWE gives no end day) so the plan does not carry an unknown end into the next week. A refusal (also a web page where JSON is expected) is `blocked` and stops the run; a 404 or
// 410 (the market is gone) is `error` with the hint to search for the market again; an answer of another shape is unreadable (a price field in euro instead of cents is no price): the first one with none read before is `changed`
// (nothing is written, the old prices stay), one among readable answers is skipped (`partial`), and the run is `changed` once more answers were unreadable than readable. Pure apart from the injected `get`. Tests: tests/chains/reweSearch.test.ts, reweFlow.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import { MAX_PER_STORE, type MatchNeed } from "../productMatch";
import { matchProductsLight } from "../productSubstitute";
import {
  asRecord,
  MAX_SIZE_TEXT,
  MAX_TITLE,
  plausibleDeposit,
  plausiblePrice,
  searchTerm,
  text,
  unitPriceText,
} from "./common";
import { changed } from "./offerWeek";
import { ORIGIN, parseMarketId, refuseHtml, searchPath } from "./reweData";
import { FetchFailure, type ChainOutcome, type FetchedProduct, type Get, type Market, type WantedItem } from "./types";

/** More products than this in one answer are not read (the service gave 12). */
const MAX_PRODUCTS = 40;
/** At most two searches per item: its buy name, and when that fits nothing its first alternative. */
const SEARCHES_PER_ITEM = 2;
const ARTICLE = /^\d{1,12}$/;
/** A price field in whole cents. A fraction is not cents (a service that moved to euro would write 1.79, which would read as 0,02 EUR), so it is no price. */
const cents = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isInteger(v) ? plausiblePrice(v / 100) : undefined;

/** The pack from the grammage text without the unit price in brackets: "500ml (1 l = 1,98 €)" is "500ml"; "1 Stück" stays. */
const packOf = (grammage: unknown): string =>
  text(typeof grammage === "string" ? grammage.replace(/\s*\([^)]*\)\s*$/, "") : "", MAX_SIZE_TEXT);

/** The unit price of `pricing.base` ("quantity" 1 and the unit "KG" or "L"; 0 and "" mean none): "1,98 EUR/l"; undefined for anything else. */
function unitOf(base: unknown): string | undefined {
  const b = asRecord(base);
  const per =
    typeof b?.unit === "string" ? ({ KG: "kg", L: "l" } as Record<string, string>)[b.unit.toUpperCase()] : undefined;
  const value = cents(b?.value);
  return per && b?.quantity === 1 && value !== undefined ? unitPriceText(value, per) : undefined;
}

/** A product as read from the answer, with the day offer it carries when `current` is below `regular`. */
export interface ReweHit {
  product: FetchedProduct;
  offer?: FetchedProduct;
}

/**
 * The products of an answer (maybe none), or null when it is not an answer of the service: no JSON, no `products` list, a list in which not one product has an
 * article number, a title and a plausible price (a changed field name would look like "nothing found"), or one with too many products without a plausible price.
 */
export function parseProducts(body: string, today: string): ReweHit[] | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  const list = asRecord(data)?.products;
  if (!Array.isArray(list)) return null;
  const out: ReweHit[] = [];
  const seen = list.slice(0, MAX_PRODUCTS);
  let bad = 0;
  for (const entry of seen) {
    const r = asRecord(entry);
    const pricing = asRecord(r?.pricing);
    const id = typeof r?.id === "string" ? r.id.trim() : "";
    const title = text(r?.title, MAX_TITLE);
    const current = cents(pricing?.current);
    // No `regular` at all means the current price is the regular one; one that is there and unreadable (a fraction, a text) is no price, the product is odd.
    const given = pricing?.regular !== undefined && pricing.regular !== null;
    const regular = given ? cents(pricing?.regular) : current;
    if (r && (current === undefined || regular === undefined)) bad++;
    if (!ARTICLE.test(id) || !title || regular === undefined || current === undefined) continue;
    const sizeText = packOf(pricing?.grammage);
    const unit = unitOf(pricing?.base);
    const deposit = plausibleDeposit(cents(pricing?.refund));
    const common = {
      id,
      title,
      ...(sizeText ? { sizeText } : {}),
      ...(unit ? { unitPriceText: unit } : {}),
      ...(deposit ? { deposit } : {}),
    };
    out.push({
      // A shelf price above `regular` (the shelf asks more): that is the price to plan with, and no offer.
      product: { ...common, price: Math.max(regular, current), kind: "regular" },
      ...(current < regular
        ? { offer: { ...common, price: current, earlier: regular, from: today, until: today, kind: "offer" } }
        : {}),
    });
  }
  if (!out.length && list.length) return null;
  // More than the share of ADR 0012 without a plausible price: the fields changed, the answer is not read (a few odd products are only dropped).
  return implausibleShare(bad, seen.length) ? null : out;
}

/** What one run has collected. */
interface Run {
  urls: string[];
  products: Map<string, FetchedProduct>;
  /** Keys of the items whose answer was read (#483). */
  asked: string[];
  offers: Map<string, FetchedProduct>;
  misses: string[];
  unreadable: number;
  parsed: number;
}

/** Failures of one search answer that end the reading but keep what was read. */
const SOFT: ReadonlySet<string> = new Set(["timeout", "offline", "server", "tooLarge"]);

const gone = "REWE: the product search has not the expected shape.";
/** A market that answers 404 or 410 to its product search (ADR 0018 "Errors"): closed or never there, so "search for the market again" as for EDEKA. Nothing is written. */
const GONE: Omit<ChainOutcome, "urls"> = {
  status: "error",
  products: [],
  marketGone: true,
  note: "REWE: the product search of this market is gone; search for the market again.",
};

/** The answer to one search: the products it read, an outcome that ends the run, or nothing when the answer could not be read (counted in `run.unreadable`). */
async function ask(
  term: string,
  id: string,
  left: number,
  get: Get,
  run: Run,
  today: string,
): Promise<ReweHit[] | ChainOutcome | undefined> {
  const url = `${ORIGIN}${searchPath(id, term)}`;
  run.urls.push(url);
  const res = await get(url, { ahead: left });
  if (res.status === 404 || res.status === 410) return { ...GONE, urls: run.urls };
  if (res.status === 200) refuseHtml(res.text, url);
  const hits = res.status === 200 ? parseProducts(res.text, today) : null;
  if (!hits) {
    run.unreadable++;
    // ADR 0018 "Errors": an answer that is not understood is `changed`, nothing is written. Once answers were read, a single odd one is skipped (`partial`), until more
    // answers were not understood than were read: then the layout is gone, the run ends and writes nothing.
    return run.unreadable > run.parsed ? changed(run.urls, gone) : undefined;
  }
  run.parsed++;
  return hits;
}

/** The first of the buy names that has fitting products among the hits (the main name before its alternatives, like the plan), best first, every fit kept (at most MAX_PER_STORE). */
export function fitsOf(
  names: readonly string[],
  hits: readonly ReweHit[],
  need: MatchNeed<FetchedProduct>,
): FetchedProduct[] {
  const products = hits.map((h) => h.product);
  for (const name of names) {
    const fits = matchProductsLight(name, products, MAX_PER_STORE, need);
    if (fits.length) return fits.map((f) => f.product);
  }
  return [];
}

/**
 * One list item: the search for its first buy name and the match; when that gives no fitting product and the item has an alternative buy name ("Parmesan oder Pecorino"),
 * one more search for that name (#671), the only second request an item costs. Returns an outcome only when the run ends (`changed`, or `error` for a market that is gone).
 * An unreadable answer ends the item without a miss. An item is a miss only when its names were searched and none fitted.
 */
async function searchItem(
  item: WantedItem,
  id: string,
  left: number,
  get: Get,
  run: Run,
  today: string,
): Promise<ChainOutcome | undefined> {
  const names = [item.name, ...(item.alt ?? [])].filter((n) => searchTerm(n));
  const need = { unit: item.container ?? item.unit };
  for (const [i, name] of names.slice(0, SEARCHES_PER_ITEM).entries()) {
    const answer = await ask(searchTerm(name), id, left, get, run, today);
    if (!Array.isArray(answer)) return answer;
    const fits = fitsOf(names.slice(i), answer, need);
    if (fits.length) {
      const byId = new Map(answer.map((h) => [h.product.id, h]));
      for (const f of fits) {
        if (!run.products.has(f.id)) run.products.set(f.id, f);
        const offer = byId.get(f.id)?.offer;
        if (offer && !run.offers.has(offer.id)) run.offers.set(offer.id, offer);
      }
      return undefined;
    }
  }
  run.misses.push(item.key);
  return undefined;
}

function finish(run: Run): ChainOutcome {
  return {
    status: run.unreadable ? "partial" : "ok",
    products: [...run.products.values()],
    ...(run.offers.size ? { dayOffers: [...run.offers.values()] } : {}),
    urls: run.urls,
    misses: run.misses,
    asked: run.asked,
    ...(run.unreadable ? { note: `REWE: ${run.unreadable} search answer(s) could not be read.` } : {}),
  };
}

/**
 * Regular prices for the wanted items, one request each, every item the plan found due up to the general request limit of the run (ADR 0018, owner decision of 07.12.2026). `products`, `dayOffers` and `misses` come back for
 * `ok` and `partial` (limit, cancel, unreadable answers, and a timeout, no connection or an oversized answer once a row or a miss was read); every other status has none (types.ts).
 */
export async function fetchReweRegular(
  market: Market | null,
  wanted: WantedItem[],
  get: Get,
  today: string,
): Promise<ChainOutcome> {
  const id = parseMarketId(market?.id);
  if (!id) return { status: "error", products: [], urls: [], note: "REWE: no valid market was chosen." };
  const run: Run = {
    urls: [],
    products: new Map(),
    asked: [],
    offers: new Map(),
    misses: [],
    unreadable: 0,
    parsed: 0,
  };
  try {
    for (const [i, item] of wanted.entries()) {
      const unreadable = run.unreadable;
      const stop = await searchItem(item, id, wanted.length - 1 - i, get, run, today);
      if (stop) return stop;
      // An answer that could not be read told nothing: the item counts as not asked.
      if (run.unreadable === unreadable) run.asked.push(item.key);
    }
  } catch (e) {
    const failed = failedOutcome(e, run.urls);
    // A timeout, a lost connection or an oversized answer on one search keeps the rows read so far (ADR "Errors"). With no row and no miss yet there is nothing to keep.
    const soft = e instanceof FetchFailure && SOFT.has(e.kind) && (run.products.size > 0 || run.misses.length > 0);
    return soft || failed.status === "partial"
      ? {
          ...failed,
          status: "partial",
          products: [...run.products.values()],
          misses: run.misses,
          asked: run.asked,
          ...(run.offers.size ? { dayOffers: [...run.offers.values()] } : {}),
        }
      : failed;
  }
  return finish(run);
}
