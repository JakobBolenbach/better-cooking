// Lidl, find stores (issue #238, ADR 0012 "Markets"): the store sitemap lists the towns (`/s/de-DE/filialen/<town>/`), a town's page names the
// build id of its payload, and the payload holds the town's stores and the nearby ones with their offer region (lidlPayload.ts). The sitemap
// carries no postcodes, so a search needs the town (a postcode alone throws `NeedsTown` and sends nothing). A search reads the sitemap (855 KB) and
// two files per candidate town, at most three towns. What is sent is the town's slug in an address; the postcode never leaves the device.
// Pure parsers, the fetch is the injected `get`. Tests: tests/chains/lidlMarkets.test.ts.

import { searchMarkets, type MarketQuery } from "../marketSearch";
import { foldName } from "../shopPrices";
import { decodePayload, storesOfPayload } from "./lidlPayload";
import { candidatesFor, NeedsTown } from "./kauflandMarkets";
import { FetchFailure, PageChanged, type Get, type Market, type MarketSearch } from "./types";

export const HOST = "www.lidl.de";
export const ORIGIN = `https://${HOST}`;
export const SITEMAP_PATH = "/s/de-DE/filialen/sitemap.xml";
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const BUILD = /_payload\.json\?_b=([A-Za-z0-9_-]{1,60})/;
const MAX_TOWNS = 4000;
/** Most towns one search reads (two requests each). */
export const MAX_TOWN_PAGES = 3;

export const townPath = (slug: string): string => `/s/de-DE/filialen/${slug}/`;
export const payloadPath = (slug: string, build: string): string => `${townPath(slug)}_payload.json?_b=${build}`;

/** The town slugs of the sitemap: only `/filialen/<town>/`, not the street pages below them. */
export function parseSitemap(xml: string): string[] {
  const re = /<loc>https:\/\/www\.lidl\.de\/s\/de-DE\/filialen\/([a-z0-9-]{1,80})\/<\/loc>/g;
  const out: string[] = [];
  const seen = new Set<string>();
  for (let m = re.exec(xml); m && out.length < MAX_TOWNS; m = re.exec(xml)) {
    if (!SLUG.test(m[1]) || seen.has(m[1])) continue;
    seen.add(m[1]);
    out.push(m[1]);
  }
  return out;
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

/** One town: its page, then its payload. Null for a town page that is gone (404); a page without a build id or a payload that is not one is a `PageChanged`. */
export async function readLidlTown(slug: string, get: Get): Promise<Market[] | null> {
  const page = await get(`${ORIGIN}${townPath(slug)}`);
  if (page.status !== 200) return null;
  const build = buildOf(page.text);
  if (!build) throw new PageChanged("Lidl: the store page names no data file any more.");
  const data = await get(`${ORIGIN}${payloadPath(slug, build)}`);
  const stores = data.status === 200 ? parsePayload(data.text) : null;
  if (!stores) throw new PageChanged("Lidl: the store data of a town could not be read.");
  return stores;
}

/** The town slugs of the store sitemap (one request); a sitemap without a town page is a `PageChanged`. */
export async function listLidlTowns(get: Get): Promise<string[]> {
  const sitemap = await get(`${ORIGIN}${SITEMAP_PATH}`);
  const slugs = sitemap.status === 200 ? parseSitemap(sitemap.text) : [];
  if (!slugs.length) throw new PageChanged("Lidl: the list of towns has no town page.");
  return slugs;
}

/**
 * Stores for a town (and postcode): the sitemap, then the town pages of the candidates, filtered by the shared `searchMarkets`. A postcode alone
 * throws `NeedsTown`. A sitemap that has no town page is a `PageChanged`, so a broken search never looks like "no store in this town". A refusal,
 * no connection or a timeout ends the search with the failure; a limit or a cancel ends it with the stores read so far.
 */
export async function findLidlMarkets(query: MarketQuery, get: Get): Promise<MarketSearch> {
  const town = (query.town ?? "").trim();
  if (!foldName(town)) {
    if (/\d/.test(query.zip ?? "")) throw new NeedsTown("Lidl");
    return { markets: [] };
  }
  const slugs = await listLidlTowns(get);
  const found = new Map<string, Market>();
  for (const slug of townCandidates(slugs, town)) {
    try {
      for (const m of (await readLidlTown(slug, get)) ?? []) if (!found.has(m.id)) found.set(m.id, m);
    } catch (e) {
      if (e instanceof FetchFailure && (e.kind === "limit" || e.kind === "cancelled")) break;
      throw e;
    }
  }
  return searchMarkets([...found.values()], query);
}
