// Fristo, a drinks store chain (issue #238, ADR 0012 "Amended 01.12.2026: fetched prices"). The user picks a market (`findMarkets`: the market
// finder's list, src/chains/fristoMarkets.ts, filtered by postcode or town on the device); the market's page (fristoPage.ts) gives
// - the "Auf Dauer günstig" list (about 20 drinks the market always sells at that price) as regular rows: price per pack, the pack text
//   ("6x 1,0 l"), the unit price and the deposit. The deposit (`FetchedProduct.deposit`, the pack's own, e.g. one crate) is never part of the price: it goes to the
//   note's Deposit column and the plan shows "+ 2,40 € Pfand";
// - the "Highlights" (a wine and a spirit of the month) with the validity the page gives, as offers.
// Weekly offers of the market are not published on a plain page (the offers page loads them by script, the market page links a regional PDF "Regionale Angebote" that is not read), so the offers are only the highlights
// (none is a quiet week). The count test (ADR 0012) counts the page's rows, the permanent ones too (`ChainOutcome.counted`), and the
// permanent list is a whole snapshot (`ChainOutcome.complete`): a drink that left it leaves the note. A page without the permanent
// section, with fewer than 90 % plausible prices, or for another market (its
// canonical address) is `changed`; highlight boxes without a readable validity leave only the highlights out (`partial`, a note; the permanent prices are written); the market finder's page instead of the market's (a closed market) ends in an error "search again". One page serves both parts: the chain keeps the last parsed page of the offers part in memory (same market, same day, never on disk), and the next regular part of that day takes it instead of asking again.
// Fristo names a drink by brand and variety only; `regularOutcome` adds the kind from the brand table (brandKinds.ts) as an extra match word, so "Mineralwasser" is no miss for a known water brand.
// Only the market page is requested, the postcode never leaves the device. Paths follow fristo.de's robots.txt (plain pages, no query).
// Pure parsers; the fetch is the injected `get`. Tests: tests/chains/fristo.test.ts, fristoHostile.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import { packAmount } from "../packText";
import { matchPrepared, prepareCatalog, TOP_PER_STORE } from "../productMatch";
import { kindOf } from "./brandKinds";
import { canonicalSlug, detailPath, HOST, MARKET_LIST_PATH, ORIGIN, parseMarketId } from "./fristoData";
import { findFristoMarkets } from "./fristoMarkets";
import { parseMarketPage, plainPage, type ParsedMarketPage } from "./fristoPage";
import { changed, offerWeek, spanRange } from "./offerWeek";
import type { ChainOutcome, ChainSource, FetchedProduct, Get, Market, WantedItem } from "./types";

export { HOST };

const NO_MARKET: ChainOutcome = {
  status: "error",
  products: [],
  urls: [],
  note: "Fristo: the store has no valid market; search for it again.",
};

const gone = (urls: string[]): ChainOutcome => ({
  status: "error",
  products: [],
  urls,
  note: "Fristo: the market page is gone; search for the market again.",
});

/** The offer week from the highlights' validity (`spanRange`: at most 6 days from the first start), else Monday to Sunday around today. */
function weekOf(highlights: FetchedProduct[], today: string): { from: string; until: string } | undefined {
  const from = highlights
    .map((h) => h.from)
    .filter((d): d is string => !!d)
    .sort()[0];
  const until = highlights
    .map((h) => h.until)
    .filter((d): d is string => !!d)
    .sort()
    .reverse()[0];
  return offerWeek(spanRange(from, until), today);
}

/** The market page, read and checked: the parsed page, or the outcome that ends the run. */
export async function readMarketPage(
  market: Market | null,
  get: Get,
): Promise<{ page: ParsedMarketPage; url: string } | { outcome: ChainOutcome }> {
  const id = parseMarketId(market?.id);
  if (!id) return { outcome: { ...NO_MARKET } };
  const url = `${ORIGIN}${detailPath(id.slug)}`;
  const urls = [url];
  let html: string | null = null;
  try {
    const res = await get(url, { ahead: 0 });
    // A market page that is gone (404, 410): the market closed or moved; the user searches again.
    if (res.status === 404 || res.status === 410) return { outcome: gone(urls) };
    html = res.status === 200 ? res.text : null;
  } catch (e) {
    return { outcome: failedOutcome(e, urls) };
  }
  if (html === null) return { outcome: changed(urls, "Fristo: the market page could not be read.") };
  const own = canonicalSlug(plainPage(html));
  // A closed market may be sent on to the market finder (exactly its address): the same as a page that is gone. Any other address that is no
  // market's (another format) is a changed page, not a vanished market.
  if (own === MARKET_LIST_PATH) return { outcome: gone(urls) };
  if (own === "") return { outcome: changed(urls, "Fristo: the page names an address of another shape.") };
  if (own !== undefined && own !== id.slug)
    return { outcome: changed(urls, "Fristo: the page is for another market.") };
  const page = parseMarketPage(html);
  if (!page.hasPermanent || !page.permanent.length)
    return { outcome: changed(urls, "Fristo: the market page has no permanent prices.") };
  const bad = implausibleShare(page.implausible, page.seen);
  if (bad) return { outcome: changed(urls, `Fristo: ${bad}`) };
  return { page, url };
}

/** The highlights of a read page as the offers outcome. */
export function offersOutcome(page: ParsedMarketPage, url: string, today: string): ChainOutcome {
  const week = weekOf(page.highlights, today);
  const counted = page.permanent.length + page.highlights.length;
  const seenAgain = page.permanent.flatMap((p) => (p.price === undefined ? [] : [{ id: p.id, price: p.price }]));
  // Highlight boxes without one readable validity (the date format changed): the highlights are left out with a note, the permanent
  // prices (the chain's real use) are not held back; a real change of the structure shows in the count.
  if (page.highlightBoxes > 0 && !page.highlights.length)
    return {
      status: "partial",
      gap: "missing",
      products: [],
      urls: [url],
      counted,
      seenAgain,
      note: "Fristo: the highlights have no readable validity and were left out.",
    };
  return { status: "ok", products: page.highlights, urls: [url], counted, seenAgain, ...(week ? { week } : {}) };
}

/** The permanent prices of a read page as the regular outcome; `misses` are the wanted items that none of them meets. */
export function regularOutcome(page: ParsedMarketPage, url: string, wanted: WantedItem[]): ChainOutcome {
  const catalog = prepareCatalog(
    page.permanent.map((p) => ({
      title: p.title,
      brand: p.brand,
      amount: packAmount(p.sizeText, { price: p.price, unitPrice: p.unitPriceText, item: p.title }).amount,
      extra: kindOf("fristo", p.brand, p.title),
    })),
  );
  const misses = wanted
    .filter((w) => !matchPrepared(w.name, catalog, TOP_PER_STORE, { unit: w.unit }).length)
    .map((w) => w.key);
  return {
    status: "ok",
    products: page.permanent,
    urls: [url],
    misses,
    counted: page.permanent.length,
    complete: true,
  };
}

export function createFristo(): ChainSource {
  let recent: { id: string; day: string; page: ParsedMarketPage; url: string } | undefined;
  // The offers part keeps its page for the regular part of the same run; the regular part takes it (once) and the offers part never does,
  // so "Fetch again" always asks the market again.
  const takeRecent = (market: Market | null, today: string) => {
    const same = recent && recent.id === market?.id && recent.day === today ? recent : undefined;
    recent = undefined;
    return same ? { page: same.page, url: same.url } : undefined;
  };
  return {
    id: "fristo",
    name: "Fristo",
    parser: "fristo@1",
    hosts: [HOST],
    needsMarket: true,
    findMarkets: findFristoMarkets,
    async fetchOffers(market, get, today) {
      const out = await readMarketPage(market, get);
      if ("page" in out && market) recent = { id: market.id, day: today, ...out };
      return "outcome" in out ? out.outcome : offersOutcome(out.page, out.url, today);
    },
    async fetchRegular(market, wanted, get, today) {
      const out = takeRecent(market, today) ?? (await readMarketPage(market, get));
      return "outcome" in out ? out.outcome : regularOutcome(out.page, out.url, wanted);
    },
  };
}

export const fristo: ChainSource = createFristo();
