// Globus, the offers (issue #238, ADR 0012): the flyer app of www.globus.de reads one JSON file per store,
// /faltblatt_online/aktuelle_woche/<code>/pageitems.json (about 1 MB): `pages[].articles[]` with article_id, title, menge (the pack), subtitle
// ("1 kg = 29.88"), dsp ("statt 2,69 € nur "), price ("2,39 €"), begin and end (ISO days). An article appears once per hotspot, so rows are
// deduplicated by article_id. Prices differ per store, so the market's code is part of the address. Facts only: positions, images and PDF
// addresses of the file are dropped. A "statt" price that carries an asterisk is the manufacturer's suggested price (the flyer's footnote)
// and is never taken as an earlier price. Articles of non-food pages (toys, drugstore, kitchenware ...) and "ab" prices (from-prices of
// variants) are dropped. The flyer for next week is shown from Thursday under a folder name that is not known, so there is no preview.
// Regular prices are in globusRegular.ts, the stores in globusMarkets.ts. Parsers are pure; the fetch is the injected `get`.
// Tests: tests/chains/globus.test.ts.

import { failedOutcome, implausibleShare } from "../fetchStatus";
import { offerWeek } from "./aldiNord";
import { asRecord, isoDay, MAX_SIZE_TEXT, MAX_TITLE, plausiblePrice } from "./common";
import { euro, flyerUnitPrice, HOST_PRODUKTE, HOST_WWW, idText, ORIGIN_WWW, parseMarketId, text } from "./globusData";
import { findGlobusMarkets } from "./globusMarkets";
import { fetchGlobusRegular } from "./globusRegular";
import type { ChainOutcome, ChainSource, FetchedProduct, Get, Market } from "./types";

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
  const days = from && until && from <= until;
  return {
    id,
    title,
    price,
    ...(menge ? { sizeText: menge } : {}),
    ...(unit ? { unitPriceText: unit } : {}),
    ...(days ? { from, until } : {}),
    ...(earlier && earlier > price ? { earlier } : {}),
    ...(category ? { category } : {}),
    kind: "offer",
  };
}

const DAY_MS = 86_400_000;
const spanDays = (r: { from: string; until: string }): number =>
  (Date.parse(`${r.until}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`)) / DAY_MS;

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
  const ranges: { from: string; until: string }[] = [];
  for (const r of products.values())
    if (r.from && r.until && spanDays({ from: r.from, until: r.until }) <= 8)
      if (!ranges.some((x) => x.from === r.from && x.until === r.until)) ranges.push({ from: r.from, until: r.until });
  return { products: [...products.values()], ranges, seen: all.size, implausible };
}

const changed = (urls: string[], note: string): ChainOutcome => ({ status: "changed", products: [], urls, note });

/** The offers of the market's store: one request. A market id of another shape is refused before any address is built. */
export async function fetchGlobusOffers(market: Market | null, get: Get, today: string): Promise<ChainOutcome> {
  const id = parseMarketId(market?.id);
  if (!id) return { status: "error", products: [], urls: [], note: "Globus: no valid store (market) was chosen." };
  const url = `${ORIGIN_WWW}${OFFERS_PATH(id.code)}`;
  let read: ParsedOffers | null;
  try {
    const res = await get(url);
    if (res.status !== 200) return changed([url], "Globus: the flyer of this store is not published.");
    read = parseOffers(res.text);
  } catch (e) {
    return failedOutcome(e, [url]);
  }
  if (!read) return changed([url], "Globus: the flyer file has no pages (pageitems.json).");
  if (!read.products.length) return changed([url], "Globus: the flyer has no food offers.");
  const bad = implausibleShare(read.implausible, read.implausible + read.products.length);
  if (bad) return changed([url], `Globus: ${bad}`);
  const week = offerWeek(read.ranges, today);
  return { status: "ok", products: read.products, urls: [url], ...(week ? { week } : {}) };
}

export const globus: ChainSource = {
  id: "globus",
  name: "Globus",
  parser: "globus@1",
  hosts: [HOST_WWW, HOST_PRODUKTE],
  needsMarket: true,
  findMarkets: (query, get) => findGlobusMarkets(query, get),
  fetchOffers: (market, get, today) => fetchGlobusOffers(market, get, today),
  fetchRegular: (market, wanted, get) => fetchGlobusRegular(market, wanted, get),
};
