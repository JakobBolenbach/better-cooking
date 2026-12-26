// Penny (issue #238, ADR 0012), prices by selling region. The user picks a market (`findMarkets`: the market list `/.rest/market`,
// filtered by postcode or town, src/marketSearch.ts); the market's `sellingRegion` is `Market.region` and goes into the offers address
// `/angebote/<YYYY-WW>/<region>` (pennyOffers.ts). For the categories with app-only offers the page's own JSON `/.rest/offers/by-category/`
// gives the price without the app and the earlier price (pennyRest.ts). Next week's page is tried too: a 404 means "not published yet".
// Penny publishes no regular prices; the struck-through earlier prices of offers are the only reference and come as `earlier`.
// Sent to Penny: the market id is never sent; the selling region and the week are part of the address, the postcode never leaves the
// device (the filter runs on the downloaded list). Pure parsers; the fetch is the injected `get`. Tests: tests/chains/penny.test.ts, pennyFetch.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import { searchMarkets } from "../marketSearch";
import { addDays, changed, offerWeek, previewRows, spanRange } from "./offerWeek";
import { isoWeek } from "./pennyText";
import { parseMarkets, REGION } from "./pennyMarkets";
import { parsePennyOffers, type ParsedPennyPage, type PennyOffer } from "./pennyOffers";
import { applyTiles, tileCategories } from "./pennyRest";
import { readTiles } from "./pennyTiles";
import {
  PageChanged,
  type ChainOutcome,
  type ChainSource,
  type FetchedProduct,
  type Gap,
  type Get,
  type Market,
  type MarketSearch,
} from "./types";

export const HOST = "www.penny.de";
const ORIGIN = `https://${HOST}`;
export const MARKET_PATH = "/.rest/market";

const offersPath = (week: string, region: string): string => `/angebote/${week}/${region}`;
const categoryPath = (week: string, category: string, region: string): string =>
  `/.rest/offers/by-category/${week}/${category}?region=${region}`;

/**
 * Markets near a postcode or town. Only the downloaded list is searched. A list that cannot be read (not 200, not a list, no valid
 * market) is a `PageChanged`, not "no market near you"; failures of `get` are thrown.
 */
export async function findPennyMarkets(query: { zip?: string; town?: string }, get: Get): Promise<MarketSearch> {
  if (!query.zip?.trim() && !query.town?.trim()) return { markets: [] };
  return searchMarkets(await loadMarketList(get), query);
}

/** The whole downloaded list of markets; a list that cannot be read is a `PageChanged`. */
export async function loadMarketList(get: Get): Promise<Market[]> {
  const res = await get(`${ORIGIN}${MARKET_PATH}`);
  const list = res.status === 200 ? parseMarkets(res.text) : null;
  if (!list) throw new PageChanged("Penny: the list of stores could not be read.");
  return list;
}

/** One market of the whole downloaded list by its id (not cut to the nearest few); undefined when the list lacks it. */
export async function findPennyMarketById(id: string, get: Get): Promise<Market | undefined> {
  return (await loadMarketList(get)).find((m) => m.id === id);
}

/** The days of the offers of a page as the offer week range (`spanRange`). */
function ranges(offers: PennyOffer[]): { from: string; until: string }[] {
  const days = (pick: "from" | "until"): string[] =>
    offers
      .map((o) => o.row[pick])
      .filter((d): d is string => !!d)
      .sort();
  return spanRange(days("from")[0], days("until").reverse()[0]);
}

const NO_REGION: ChainOutcome = {
  status: "error",
  products: [],
  urls: [],
  note: "Penny: the store has no valid selling region; search for it again.",
};

/**
 * Whether a page is the one that was asked for: its own address (week and region) and `data-current-week` must match the request, because
 * Obsidian follows redirects and Penny may answer an unknown region or week with another page. Returns a note on a mismatch, "" when it
 * matches, undefined when the page names neither (not checkable). Next week's page (`preview`) names this week in `data-current-week`.
 */
function pageMismatch(page: ParsedPennyPage, week: string, region: string, preview: boolean): string | undefined {
  const a = page.address;
  if (a && (a.week !== week || a.region !== region))
    return `the page is for ${a.week} / ${a.region}, not ${week} / ${region}`;
  if (!preview && page.pageWeek && page.pageWeek !== week) return `the page is for week ${page.pageWeek}, not ${week}`;
  return a || (!preview && page.pageWeek) ? "" : undefined;
}

/**
 * The offers of the market's region: this week's page, the REST tiles (the categories with app offers first, at most
 * `MAX_TILE_REQUESTS`), and next week's page (rows marked `preview`). The market must have a valid selling region. A page for another
 * week or region, fewer than a plausible share of valid prices, or no offer catalogs is `changed`.
 */
export async function fetchPennyOffers(market: Market | null, get: Get, today: string): Promise<ChainOutcome> {
  const region = market?.region ?? "";
  const week = isoWeek(today);
  if (!week || !REGION.test(region)) return { ...NO_REGION };
  const urls: string[] = [];
  const notes: string[] = [];
  // What makes the run partial; a note without one is only a hint (next week's page).
  const gaps: Gap[] = [];
  const read = await readCurrent(get, week, region, urls);
  if ("outcome" in read) return read.outcome;
  const { page } = read;
  // A page that could not be checked lacks no data: the note is kept, the run is not partial for it.
  if (read.note) notes.push(read.note);

  const wanted = tileCategories(page.offers);
  const run = await readTiles(
    get,
    ORIGIN,
    (c) => categoryPath(week, c, region),
    wanted.categories,
    urls,
    market?.nextRegion ? 0 : 1,
  );
  if (run.failed) return run.failed;
  if (wanted.cut) {
    notes.push("Penny: more categories with app offers than one run reads.");
    gaps.push("limit");
  }
  const current = applyTiles(page.offers, run.tiles);
  const weekDays = offerWeek(ranges(current), today);
  const products = current.map((o) => o.row);
  const structure = structureNotes(page);
  notes.push(...structure, ...(run.note ? [run.note] : []));
  // What the tiles could not give comes before what the page lacks: it is what a new fetch can mend.
  if (run.gap) gaps.unshift(run.gap);
  if (structure.length) gaps.push("missing");
  // A market that moves to another region next week would get this region's page; after a lost connection, limit or cancel nothing more is read.
  if (!market?.nextRegion && !run.stopped) {
    const next = await readNextWeek(get, addDays(today, 7), region, urls);
    if (next.failed) return next.failed;
    if (next.rows.length) products.push(...previewRows(next.rows, new Set(products.map((r) => r.id)), weekDays?.until));
    if (next.note) notes.push(next.note);
  }
  const note = [...new Set(notes)].join(" ");
  return {
    status: gaps.length ? "partial" : "ok",
    ...(gaps.length ? { gap: gaps[0] } : {}),
    products,
    urls,
    counted: current.length,
    ...(note ? { note } : {}),
    ...(weekDays ? { week: weekDays } : {}),
  };
}

/** This week's page, checked: the page, or the outcome that ends the run. */
async function readCurrent(
  get: Get,
  week: string,
  region: string,
  urls: string[],
): Promise<{ page: ParsedPennyPage; note?: string } | { outcome: ChainOutcome }> {
  let page: ParsedPennyPage | null;
  try {
    urls.push(`${ORIGIN}${offersPath(week, region)}`);
    const res = await get(urls[0]);
    // The current week's page always exists for a region the chain knows: a 404 means the region is gone, not that the page changed.
    if (res.status === 404 || res.status === 410)
      return {
        outcome: {
          status: "error",
          products: [],
          urls,
          note: "Penny: the selling region of the store is unknown; search for the store again.",
        },
      };
    page = res.status === 200 ? parsePennyOffers(res.text, false) : null;
  } catch (e) {
    return { outcome: failedOutcome(e, urls) };
  }
  if (!page) return { outcome: changed(urls, "Penny: the offers page has no offer data.") };
  const wrong = pageMismatch(page, week, region, false);
  if (wrong) return { outcome: changed(urls, `Penny: ${wrong}.`) };
  if (page.catalogs && !page.matched)
    return { outcome: changed(urls, "Penny: the sections of the offers page are not described any more.") };
  if (!page.offers.length) return { outcome: changed(urls, "Penny: the offers page has no food offers.") };
  const bad = implausibleShare(page.implausible, page.implausible + page.offers.length);
  if (bad) return { outcome: changed(urls, `Penny: ${bad}`) };
  return {
    page,
    ...(wrong === undefined
      ? { note: "Penny: the page does not name its week and region; they could not be checked." }
      : {}),
  };
}

/** A page that parses but looks wrong: app offers that cannot be completed, or none marked at all on a big page (the mark may have changed). */
function structureNotes(page: ParsedPennyPage): string[] {
  const notes: string[] = [];
  const app = page.offers.filter((o) => o.appOnly);
  if (app.some((o) => !o.category)) notes.push("Penny: prices without the app are missing for some app offers.");
  if (!app.length && page.offers.length >= 30)
    notes.push("Penny: no offer is marked as app-only; app prices may show as normal prices.");
  return notes;
}

/**
 * Next week's page: its rows, or none with a note when it could not be read. A 404, or a page that is for another week or region
 * (a redirect), is "not published yet" and gives no note. A refusal ends the run (`failed`, `blocked`), like for Aldi Nord.
 */
async function readNextWeek(
  get: Get,
  day: string,
  region: string,
  urls: string[],
): Promise<{ rows: FetchedProduct[]; note?: string; failed?: ChainOutcome }> {
  const week = isoWeek(day);
  if (!week) return { rows: [] };
  const url = `${ORIGIN}${offersPath(week, region)}`;
  try {
    urls.push(url);
    const res = await get(url, { ahead: 0 });
    if (res.status !== 200) return { rows: [] };
    const page = parsePennyOffers(res.text, true);
    if (page && pageMismatch(page, week, region, true)) return { rows: [] };
    if (!page || implausibleShare(page.implausible, page.implausible + page.offers.length))
      return { rows: [], note: "Penny: the page for next week could not be read." };
    return { rows: page.offers.map((o) => o.row) };
  } catch (e) {
    const failed = failedOutcome(e, urls);
    if (failed.status === "blocked" || failed.status === "error") return { rows: [], failed };
    return { rows: [], note: `Penny: the page for next week was not read (${failed.status}).` };
  }
}

export const penny: ChainSource = {
  id: "penny",
  name: "Penny",
  parser: "penny@1",
  hosts: [HOST],
  needsMarket: true,
  fullRange: true,
  findMarkets: findPennyMarkets,
  findMarketById: findPennyMarketById,
  fetchOffers: (market, get, today) => fetchPennyOffers(market, get, today),
};
