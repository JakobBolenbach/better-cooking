// Penny (issue #238, ADR 0012), prices by selling region. The user picks a market (`findMarkets`: the market list `/.rest/market`,
// filtered by postcode or town, src/marketSearch.ts); the market's `sellingRegion` is `Market.region` and goes into the offers address
// `/angebote/<YYYY-WW>/<region>` (pennyOffers.ts). For the categories with app-only offers the page's own JSON `/.rest/offers/by-category/`
// gives the price without the app and the earlier price (pennyRest.ts). Next week's page is tried too: a 404 means "not published yet".
// Penny publishes no regular prices; the struck-through earlier prices of offers are the only reference and come as `earlier`.
// Sent to Penny: the market id is never sent; the selling region and the week are part of the address, the postcode never leaves the
// device (the filter runs on the downloaded list). Pure parsers; the fetch is the injected `get`. Tests: tests/chains/penny.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import { searchMarkets } from "../marketSearch";
import { offerWeek } from "./aldiNord";
import { addDays, isoWeek } from "./pennyText";
import { parseMarkets, REGION } from "./pennyMarkets";
import { parsePennyOffers, type ParsedPennyPage, type PennyOffer } from "./pennyOffers";
import { appCategories, applyTiles, parseTiles, type PennyTile } from "./pennyRest";
import type { ChainOutcome, ChainSource, FetchedProduct, Get, Market } from "./types";

export const HOST = "www.penny.de";
const ORIGIN = `https://${HOST}`;
export const MARKET_PATH = "/.rest/market";

const offersPath = (week: string, region: string): string => `/angebote/${week}/${region}`;
const categoryPath = (week: string, category: string, region: string): string =>
  `/.rest/offers/by-category/${week}/${category}?region=${region}`;

const changed = (urls: string[], note: string): ChainOutcome => ({ status: "changed", products: [], urls, note });

/** Markets near a postcode or town. Only the downloaded list is searched; a list that cannot be read gives none. Failures of `get` are thrown. */
export async function findPennyMarkets(query: { zip?: string; town?: string }, get: Get): Promise<Market[]> {
  if (!query.zip?.trim() && !query.town?.trim()) return [];
  const res = await get(`${ORIGIN}${MARKET_PATH}`);
  return res.status === 200 ? searchMarkets(parseMarkets(res.text), query) : [];
}

/** The days of the offers of a page as the offer week ranges (one range from the first start to the last end, when it is at most a week). */
function ranges(offers: PennyOffer[]): { from: string; until: string }[] {
  const from = offers
    .map((o) => o.row.from)
    .filter((d): d is string => !!d)
    .sort()[0];
  const until = offers
    .map((o) => o.row.until)
    .filter((d): d is string => !!d)
    .sort()
    .reverse()[0];
  return from && until && until >= from && addDays(from, 8) >= until ? [{ from, until }] : [];
}

/** Next week's rows: they start after this week; an id that is taken gets `-<from>`; a row whose id is still taken is dropped. */
function previewRows(rows: FetchedProduct[], taken: Set<string>, until: string | undefined): FetchedProduct[] {
  const out: FetchedProduct[] = [];
  for (const r of rows) {
    if (!r.from || (until && r.from <= until)) continue;
    const id = taken.has(r.id) ? `${r.id}-${r.from}` : r.id;
    if (taken.has(id)) continue;
    taken.add(id);
    out.push({ ...r, id });
  }
  return out;
}

interface TileRun {
  tiles: Map<string, PennyTile>;
  /** Set when a category could not be read: the run is `partial` with this note. */
  note?: string;
  /** Set when the run must end without rows (a refusal, a bug). */
  failed?: ChainOutcome;
}

/** The tiles of the categories with app-only offers, one request each; a failure ends the loop and says what is missing. */
async function readTiles(
  get: Get,
  week: string,
  region: string,
  categories: string[],
  urls: string[],
): Promise<TileRun> {
  const tiles = new Map<string, PennyTile>();
  for (const category of categories) {
    const url = `${ORIGIN}${categoryPath(week, category, region)}`;
    try {
      urls.push(url);
      const res = await get(url);
      const read = res.status === 200 ? parseTiles(res.text, category) : null;
      if (!read) return { tiles, note: "Penny: prices without the app are missing for some app offers." };
      for (const [k, v] of read) tiles.set(k, v);
    } catch (e) {
      const f = failedOutcome(e, urls);
      if (f.status === "blocked" || f.status === "error") return { tiles, failed: f };
      return { tiles, note: `Penny: prices without the app are missing for some app offers (${f.status}).` };
    }
  }
  return { tiles };
}

/**
 * The offers of the market's region: this week's page, the REST tiles of the categories with app offers, and next week's page (rows
 * marked `preview`). The market must have a valid selling region. Fewer than a plausible share of valid prices, or no offer catalogs, is `changed`.
 */
export async function fetchPennyOffers(market: Market | null, get: Get, today: string): Promise<ChainOutcome> {
  const region = market?.region ?? "";
  const week = isoWeek(today);
  if (!week || !REGION.test(region)) {
    return {
      status: "error",
      products: [],
      urls: [],
      note: "Penny: the store has no valid selling region; search for it again.",
    };
  }
  const urls: string[] = [];
  let page: ParsedPennyPage | null;
  try {
    urls.push(`${ORIGIN}${offersPath(week, region)}`);
    const res = await get(urls[0]);
    page = res.status === 200 ? parsePennyOffers(res.text, false) : null;
  } catch (e) {
    return failedOutcome(e, urls);
  }
  if (!page) return changed(urls, "Penny: the offers page has no offer data.");
  if (!page.offers.length) return changed(urls, "Penny: the offers page has no food offers.");
  const bad = implausibleShare(page.implausible, page.implausible + page.offers.length);
  if (bad) return changed(urls, `Penny: ${bad}`);

  const run = await readTiles(get, week, region, appCategories(page.offers), urls);
  if (run.failed) return run.failed;
  const current = applyTiles(page.offers, run.tiles);
  const weekDays = offerWeek(ranges(current), today);
  const products = current.map((o) => o.row);
  const notes = run.note ? [run.note] : [];
  const next = await readNextWeek(get, addDays(today, 7), region, urls);
  if (next.rows.length) products.push(...previewRows(next.rows, new Set(products.map((r) => r.id)), weekDays?.until));
  if (next.note) notes.push(next.note);
  return {
    status: notes.length ? "partial" : "ok",
    products,
    urls,
    ...(notes.length ? { note: notes.join(" ") } : {}),
    ...(weekDays ? { week: weekDays } : {}),
  };
}

/** Next week's page: its rows, or none with a note when it could not be read; a 404 is "not published yet" and no note. */
async function readNextWeek(
  get: Get,
  day: string,
  region: string,
  urls: string[],
): Promise<{ rows: FetchedProduct[]; note?: string }> {
  const week = isoWeek(day);
  if (!week) return { rows: [] };
  const url = `${ORIGIN}${offersPath(week, region)}`;
  try {
    urls.push(url);
    const res = await get(url);
    if (res.status !== 200) return { rows: [] };
    const page = parsePennyOffers(res.text, true);
    if (!page || implausibleShare(page.implausible, page.implausible + page.offers.length))
      return { rows: [], note: "Penny: the page for next week could not be read." };
    return { rows: page.offers.map((o) => o.row) };
  } catch (e) {
    return { rows: [], note: `Penny: the page for next week was not read (${failedOutcome(e, urls).status}).` };
  }
}

export const penny: ChainSource = {
  id: "penny",
  name: "Penny",
  parser: "penny@1",
  hosts: [HOST],
  needsMarket: true,
  findMarkets: findPennyMarkets,
  fetchOffers: (market, get, today) => fetchPennyOffers(market, get, today),
};
