// Lidl, find stores (issue #238, ADR 0012 "Markets"): the store sitemap lists the town pages (`/s/de-DE/filialen/<town>/`, only for a town with two
// or more stores) and the street pages (`.../<town>/<street>/`, the only page of a town without a town page of its own, nearly always a town with
// one store; issue #618). A page names the build id of its payload, and the payload holds the stores of its page and the nearby ones with their
// offer region (lidlPayload.ts). The sitemap carries no postcodes, so a search needs the town (a postcode alone throws `NeedsTown` and sends nothing).
// A search reads the sitemap (855 KB) and two files per page, at most three pages (a town page or a street page, ADR 0012 D5). What is sent is the
// town's slug, and for a town with only street pages also its street slug, in an address; the postcode never leaves the device.
// Pure parsers, the fetch is the injected `get`. Tests: tests/chains/lidlMarkets.test.ts.

import { searchMarkets, type MarketQuery } from "../marketSearch";
import { foldName } from "../shopPrices";
import { decodePayload, mergeStore, storesOfPayload } from "./lidlPayload";
import { candidatesFor, NeedsTown } from "./kauflandMarkets";
import { FetchFailure, PageChanged, type Get, type Market, type MarketSearch } from "./types";

export const HOST = "www.lidl.de";
export const ORIGIN = `https://${HOST}`;
export const SITEMAP_PATH = "/s/de-DE/filialen/sitemap.xml";
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const BUILD = /_payload\.json\?_b=([A-Za-z0-9_-]{1,60})/;
const MAX_TOWNS = 4000;
/** The page budget of one search (ADR 0012 D5): a town page or a street page costs one page, two requests; so at most six requests. */
export const MAX_TOWN_PAGES = 3;
/** Street pages kept per town when parsing: one more than the budget, so that a town with more pages than the budget is known as cut. */
const KEEP_STREETS = MAX_TOWN_PAGES + 1;

/** One town of the sitemap and the pages to read for it: its own page when it has one (it places all its stores), else its street pages (each places its own store). */
export interface LidlTown {
  slug: string;
  /** Page paths (`/s/de-DE/filialen/<town>/` or `.../<town>/<street>/`), a town without a page keeps at most KEEP_STREETS of them. */
  pages: string[];
}

export const townPath = (slug: string): string => `/s/de-DE/filialen/${slug}/`;
/** The payload of a page: the page's path plus `_payload.json?_b=<build>`. */
export const payloadPath = (pagePath: string, build: string): string => `${pagePath}_payload.json?_b=${build}`;

/**
 * The towns of the sitemap with their pages. A town page `/filialen/<town>/` exists only for a town with two or more stores; a town without one (nearly always a town with
 * one store) has only a street page `/filialen/<town>/<street>/`. A town with a page reads only that page; one without reads its street pages (the first KEEP_STREETS).
 */
export function parseSitemap(xml: string): LidlTown[] {
  const re = /<loc>https:\/\/www\.lidl\.de\/s\/de-DE\/filialen\/([a-z0-9-]{1,80})\/(?:([a-z0-9-]{1,80})\/)?<\/loc>/g;
  const towns = new Map<string, { page: boolean; streets: string[] }>();
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    const [, slug, street] = m;
    if (!SLUG.test(slug) || (street !== undefined && !SLUG.test(street))) continue;
    let t = towns.get(slug);
    if (!t) {
      if (towns.size >= MAX_TOWNS) continue;
      t = { page: false, streets: [] };
      towns.set(slug, t);
    }
    if (street === undefined) t.page = true;
    else if (t.streets.length < KEEP_STREETS && !t.streets.includes(street)) t.streets.push(street);
  }
  return [...towns].map(([slug, t]) => ({
    slug,
    pages: t.page ? [townPath(slug)] : t.streets.map((st) => `${townPath(slug)}${st}/`),
  }));
}

/** The build id the town page names for its payload, or undefined. */
export const buildOf = (html: string): string | undefined => BUILD.exec(html)?.[1];

/** The stores of one town's payload text; null when it is not a payload with at least one valid store (the site changed). */
export function parsePayload(text: string): Market[] | null {
  const stores = storesOfPayload(decodePayload(text));
  return stores.length ? stores : null;
}

/** The towns that may be the one typed: a slug that is the typed name, else slugs that start with it; at most MAX_TOWN_PAGES. */
export function townCandidates(slugs: string[], town: string): string[] {
  const words = foldName(town)
    .split(" ")
    .filter(Boolean)
    .map((w) => w.replace(/[^a-z0-9]/g, ""));
  const exact = words.join("-");
  const all = candidatesFor(
    slugs.map((slug) => ({ id: slug, slug })),
    town,
  ).map((c) => c.slug);
  const ordered = all.includes(exact) ? [exact, ...all.filter((s) => s !== exact)] : all;
  return ordered.slice(0, MAX_TOWN_PAGES);
}

/** One page and its payload. Null for a page that is gone (404); a page without a build id or a payload that is not one is a `PageChanged`. */
async function readPage(path: string, get: Get): Promise<Market[] | null> {
  const page = await get(`${ORIGIN}${path}`);
  if (page.status !== 200) return null;
  const build = buildOf(page.text);
  if (!build) throw new PageChanged("Lidl: the store page names no data file any more.");
  const data = await get(`${ORIGIN}${payloadPath(path, build)}`);
  const stores = data.status === 200 ? parsePayload(data.text) : null;
  if (!stores) throw new PageChanged("Lidl: the store data of a town could not be read.");
  return stores;
}

/**
 * One town: each of its pages, then its payload (two requests per page; a town with a page of its own costs two, a town with only street pages two per street).
 * The stores are merged by id, the one with coordinates wins. Null when no page of the town exists (404). `maxPages` is the part of the page budget left for this town.
 */
export async function readLidlTown(town: LidlTown, get: Get, maxPages: number): Promise<Market[] | null> {
  const found = new Map<string, Market>();
  let any = false;
  for (const path of town.pages.slice(0, maxPages)) {
    const stores = await readPage(path, get);
    if (!stores) continue;
    any = true;
    for (const m of stores) mergeStore(found, m);
  }
  return any ? [...found.values()] : null;
}

/** The towns of the store sitemap (one request); a sitemap without a town is a `PageChanged`. */
export async function listLidlTowns(get: Get): Promise<LidlTown[]> {
  const sitemap = await get(`${ORIGIN}${SITEMAP_PATH}`);
  const towns = sitemap.status === 200 ? parseSitemap(sitemap.text) : [];
  if (!towns.length) throw new PageChanged("Lidl: the list of towns has no town page.");
  return towns;
}

/**
 * Stores for a town (and postcode): the sitemap, then the pages of the candidates (three pages at most, town or street, two requests each), filtered by the shared `searchMarkets`. A postcode alone
 * throws `NeedsTown`. A sitemap that has no town page is a `PageChanged`, so a broken search never looks like "no store in this town". A refusal,
 * no connection or a timeout ends the search with the failure; a limit or a cancel ends it with the stores read so far.
 */
export async function findLidlMarkets(query: MarketQuery, get: Get): Promise<MarketSearch> {
  const town = (query.town ?? "").trim();
  if (!foldName(town)) {
    if (/\d/.test(query.zip ?? "")) throw new NeedsTown("Lidl");
    return { markets: [] };
  }
  const towns = await listLidlTowns(get);
  const bySlug = new Map(towns.map((t) => [t.slug, t]));
  const found = new Map<string, Market>();
  let left = MAX_TOWN_PAGES;
  for (const slug of townCandidates([...bySlug.keys()], town)) {
    if (left <= 0) break;
    const t = bySlug.get(slug)!;
    const budget = left;
    left -= Math.min(left, t.pages.length);
    try {
      for (const m of (await readLidlTown(t, get, budget)) ?? []) mergeStore(found, m);
    } catch (e) {
      if (e instanceof FetchFailure && (e.kind === "limit" || e.kind === "cancelled")) break;
      throw e;
    }
  }
  return searchMarkets([...found.values()], query);
}
