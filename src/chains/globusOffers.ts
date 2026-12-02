// Globus, the offers (issue #238, ADR 0012): the flyer app of www.globus.de reads one JSON file per store,
// /faltblatt_online/aktuelle_woche/<code>/pageitems.json (about 1 MB): `pages[].articles[]` with article_id, title, menge (the pack), subtitle
// ("1 kg = 29.88"), dsp ("statt 2,69 € nur "), price ("2,39 €"), begin and end (ISO days). An article appears once per hotspot, so rows are
// deduplicated by article_id. Prices differ per store, so the market's code is part of the address. Facts only: positions, images and PDF
// addresses of the file are dropped. A "statt" price that carries an asterisk is the manufacturer's suggested price (the flyer's footnote)
// and is never taken as an earlier price. Articles of non-food pages (toys, drugstore, kitchenware ...) and "ab" prices (from-prices of
// variants) are dropped. A row without two real days counts as unreadable (it would be an offer that never ends). The week is only taken
// from the days of the rows, never a guessed Monday to Sunday. The flyer runs Monday to Saturday and the file is switched at some point
// around the weekend, so `flyerState` knows four states and only the last is `changed` (which would lock the fetch for 7 days): "current"
// (a row covers today), "gap" (the file ended one or two days ago: `ok` with last week's rows and a note, the offer week is last week so the
// fetch does not count as fresh and one more try is allowed), "upcoming" (the file already holds next week, switched on Saturday evening or
// Sunday: `ok`, the rows are marked `preview` and never make the offers fresh) and "stale" (older than the grace, nothing readable, or a start
// more than a week away). A 404, an empty file and too many implausible prices are `changed` too. `readFlyer` is the one read and check
// of the file for the offers and for the regular prices. The flyer for next week is shown from Thursday under a folder name that is not
// known, so there is no preview before the switch. Parsers are pure; the fetch is the injected `get`. Tests: tests/chains/globusOffers.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import { addDays, changed } from "./offerWeek";
import { asRecord, isoDay, MAX_SIZE_TEXT, MAX_TITLE, plausiblePrice, text } from "./common";
import { euro, flyerUnitPrice, idText, ORIGIN_WWW, parseMarketId } from "./globusData";
import type { ChainOutcome, FetchedProduct, Get, Market } from "./types";

export const OFFERS_PATH = (code: string): string => `/faltblatt_online/aktuelle_woche/${code}/pageitems.json`;
const MAX_PAGES = 120;
const MAX_ARTICLES = 6000;

/** Flyer pages that are not food (page names of the flyer). A page name not listed counts as food. */
const NON_FOOD_PAGES =
  /spielwaren|nonfood|drogerie|geschenk|schenken|^k(?:ü|ue)che\b|heimtex|versenden|feuerwerk|haushalt|garten|textil|elektro|werkzeug/i;

export interface ParsedOffers {
  products: FetchedProduct[];
  /** The days of the offers (each at most 8 days long), for the offer week. */
  ranges: { from: string; until: string }[];
  /** Distinct articles seen (before dropping non-food, from-prices and articles without a price). */
  seen: number;
  /** Food articles whose price text is not a plausible price. */
  implausible: number;
}

function offerRow(a: Record<string, unknown>, category: string): FetchedProduct | "implausible" | null {
  const id = idText(a.article_id);
  const title = text(a.title, MAX_TITLE);
  const priceText = typeof a.price === "string" ? a.price.trim() : "";
  const menge = text(a.menge, MAX_SIZE_TEXT);
  if (!id || !title || !priceText || /^ab$/i.test(menge)) return null;
  const price = plausiblePrice(euro(priceText));
  if (price === undefined) return "implausible";
  const dsp = typeof a.dsp === "string" ? a.dsp : "";
  const statt = dsp.includes("*") ? undefined : /^\s*statt\s+(\d{1,4}[.,]\d{2})\s*€/.exec(dsp);
  const earlier = statt ? plausiblePrice(Number(statt[1].replace(",", "."))) : undefined;
  const unit = flyerUnitPrice(text(a.subtitle, 200));
  const from = isoDay(a.begin);
  const until = isoDay(a.end);
  if (!from || !until || from > until) return "implausible";
  return {
    id,
    title,
    price,
    ...(menge ? { sizeText: menge } : {}),
    ...(unit ? { unitPriceText: unit } : {}),
    from,
    until,
    ...(earlier && earlier > price ? { earlier } : {}),
    ...(category ? { category } : {}),
    kind: "offer",
  };
}

/**
 * The offers of one store's `pageitems.json` (the text), or null when it is not the expected JSON (`pages` is missing). An article that
 * appears on several pages keeps its first food row; one that is only on non-food pages is dropped.
 */
export function parseOffers(json: string): ParsedOffers | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  const pages = asRecord(data)?.pages;
  if (!Array.isArray(pages)) return null;
  const products = new Map<string, FetchedProduct>();
  const all = new Set<string>();
  const tried = new Set<string>();
  let implausible = 0;
  let read = 0;
  for (const page of pages.slice(0, MAX_PAGES)) {
    const p = asRecord(page);
    const name = text(p?.name, 80);
    const food = !NON_FOOD_PAGES.test(name);
    for (const article of Array.isArray(p?.articles) ? p.articles : []) {
      if (++read > MAX_ARTICLES) break;
      const a = asRecord(article);
      const id = idText(a?.article_id);
      if (!a || !id) continue;
      all.add(id);
      if (!food || tried.has(id)) continue;
      tried.add(id);
      const row = offerRow(a, name);
      if (row === "implausible") implausible++;
      else if (row) products.set(row.id, row);
    }
  }
  return { products: [...products.values()], ranges: weekRanges([...products.values()]), seen: all.size, implausible };
}

/** The distinct day ranges (each at most 8 days long) of the rows. */
export function weekRanges(rows: FetchedProduct[]): { from: string; until: string }[] {
  const ranges: { from: string; until: string }[] = [];
  for (const r of rows)
    if (r.from && r.until && r.until <= addDays(r.from, 8))
      if (!ranges.some((x) => x.from === r.from && x.until === r.until)) ranges.push({ from: r.from, until: r.until });
  return ranges;
}

/**
 * The week of the offers: the earliest first and the latest last day of the rows' ranges (at most 8 days each) that cover `today`; none if no
 * range covers it. The days of single longer offers are not used (gift offers run twelve days and would widen the week).
 */
export function currentWeek(
  ranges: { from: string; until: string }[],
  today: string,
): { from: string; until: string } | undefined {
  const day = isoDay(today);
  const now = day ? ranges.filter((r) => r.from <= day && day <= r.until) : [];
  if (!now.length) return undefined;
  return {
    from: now.reduce((a, r) => (r.from < a ? r.from : a), now[0].from),
    until: now.reduce((a, r) => (r.until > a ? r.until : a), now[0].until),
  };
}

/** Days after the last day of the flyer (Monday to Saturday) for which its file still counts as last week's: Sunday and Monday morning. */
export const WEEKEND_GRACE_DAYS = 2;
/** Days ahead for which a file that starts in the future counts as next week's flyer. */
export const UPCOMING_DAYS = 7;

type Week = { from: string; until: string };

export type FlyerState =
  /** A row covers today: the file is this week's. */
  | { state: "current"; week: Week }
  /** No row covers today, but the file's last day is at most `WEEKEND_GRACE_DAYS` ago: last week's file before the new one is published. */
  | { state: "gap"; week: Week }
  /** The file starts after today (switched on Saturday evening or Sunday): next week's flyer. */
  | { state: "upcoming"; week: Week }
  /** Older than the grace, a start far ahead, or no day at all: the file is not understood as a flyer of this time. */
  | { state: "stale" };

const span = (ranges: Week[]): Week => ({
  from: ranges.reduce((a, r) => (r.from < a ? r.from : a), ranges[0].from),
  until: ranges.reduce((a, r) => (r.until > a ? r.until : a), ranges[0].until),
});

/**
 * Tells this week's file from last week's (Sunday, Monday morning), from next week's (switched before Monday) and from one that is
 * not understood. Only `stale` is a changed layout; a holiday week with a shorter range is `current` on every day it covers.
 */
export function flyerState(ranges: Week[], today: string): FlyerState {
  const week = currentWeek(ranges, today);
  if (week) return { state: "current", week };
  const day = isoDay(today);
  if (!day || !ranges.length) return { state: "stale" };
  const ahead = ranges.filter((r) => r.from > day);
  if (ahead.length) {
    const first = ahead.reduce((a, r) => (r.from < a ? r.from : a), ahead[0].from);
    return first <= addDays(day, UPCOMING_DAYS) ? { state: "upcoming", week: span(ahead) } : { state: "stale" };
  }
  const last = ranges.reduce((a, r) => (r.until > a ? r.until : a), ranges[0].until);
  if (addDays(last, WEEKEND_GRACE_DAYS) < day) return { state: "stale" };
  return { state: "gap", week: span(ranges.filter((r) => r.until === last)) };
}

export interface Flyer {
  /** The food rows of the file (all days, before the week filter). */
  rows: FetchedProduct[];
  flyer: Exclude<FlyerState, { state: "stale" }>;
}

/**
 * Reads and checks one store's flyer file, for the offers and for the regular prices alike: a file that is not there (404), has no pages,
 * no food offers, too many implausible prices or a state `stale` gives the `changed` outcome instead. A failed request throws.
 */
export async function readFlyer(code: string, get: Get, today: string, urls: string[]): Promise<Flyer | ChainOutcome> {
  const url = `${ORIGIN_WWW}${OFFERS_PATH(code)}`;
  urls.push(url);
  const res = await get(url);
  if (res.status !== 200) return changed(urls, "Globus: the flyer of this store is not published.");
  const read = parseOffers(res.text);
  if (!read) return changed(urls, "Globus: the flyer file has no pages (pageitems.json).");
  if (!read.products.length) return changed(urls, "Globus: the flyer has no food offers.");
  const bad = implausibleShare(read.implausible, read.implausible + read.products.length);
  if (bad) return changed(urls, `Globus: ${bad}`);
  const flyer = flyerState(read.ranges, today);
  if (flyer.state === "stale")
    return changed(
      urls,
      "Globus: no offer of the flyer is for this week or the next (an old file, or the dates changed).",
    );
  return { rows: read.products, flyer };
}

const flyerNote = (flyer: Flyer["flyer"]): string | undefined =>
  flyer.state === "gap"
    ? `Globus: this is last week's flyer (until ${flyer.week.until}); the new one is not published yet.`
    : flyer.state === "upcoming"
      ? `Globus: the flyer already is next week's (from ${flyer.week.from}).`
      : undefined;

/** The offers of the market's store: one request. A market id of another shape is refused before any address is built. */
export async function fetchGlobusOffers(market: Market | null, get: Get, today: string): Promise<ChainOutcome> {
  const id = parseMarketId(market?.id);
  if (!id) return { status: "error", products: [], urls: [], note: "Globus: no valid store (market) was chosen." };
  const urls: string[] = [];
  let read: Flyer | ChainOutcome;
  try {
    read = await readFlyer(id.code, get, today, urls);
  } catch (e) {
    return failedOutcome(e, urls);
  }
  if (!("flyer" in read)) return read;
  const week = read.flyer.week;
  // Every row must overlap the week (the note's invariant): a row that ended before it is not part of this week.
  const kept = read.rows.filter((r) => r.until !== undefined && r.until >= week.from && (r.from ?? "") <= week.until);
  const products = read.flyer.state === "upcoming" ? kept.map((r) => ({ ...r, preview: true })) : kept;
  const note = flyerNote(read.flyer);
  return { status: "ok", products, urls, week, ...(note ? { note } : {}) };
}
