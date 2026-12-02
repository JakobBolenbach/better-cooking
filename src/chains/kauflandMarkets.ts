// Kaufland, the stores (issue #238, ADR 0012 "Markets"): the site's sitemap lists the store pages (`/service/filiale/<town>-<district>-<nr>.html`,
// the store id is "DE" and the number); a store's postcode and street come from its own `/.klstorebygeo.storeName=DE<nr>.json`. The site's
// store finder (`/.klstorefinder*`) is disallowed by its robots.txt and is never read. The postcode alone does not select a store (the pages
// carry no postcode), so a search needs the town; it reads at most 40 store files. Pure parsers; the fetch is the injected `get`.
// Tests: tests/chains/kauflandMarkets.test.ts.

import { filterMarkets, townKey, type MarketQuery } from "../marketSearch";
import { FetchFailure, type Get, type Market } from "./types";
import { asRecord, cleanText } from "./common";
import { ORIGIN, pageText, STORE_ID } from "./kauflandData";
import { parseJson } from "../socialText";

export const SITEMAP_PATH = "/.sitemap.xml";
export const storePath = (id: string): string => `/.klstorebygeo.storeName=${id}.json`;
/** Most store files one search reads (each is one request, one second apart). */
export const MAX_CANDIDATES = 40;
const MAX_STORES = 3000;

export interface StoreSlug {
  id: string;
  slug: string;
}

/** The store pages of the sitemap: slug and id. The address must be a store page of this host, nothing else is followed. */
export function parseSitemap(xml: string): StoreSlug[] {
  const re = /<loc>https:\/\/filiale\.kaufland\.de\/service\/filiale\/([a-z0-9-]{1,80})-(\d{3,5})\.html<\/loc>/g;
  const out: StoreSlug[] = [];
  const seen = new Set<string>();
  for (let m = re.exec(xml); m && out.length < MAX_STORES; m = re.exec(xml)) {
    const id = `DE${m[2]}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, slug: m[1] });
  }
  return out;
}

/** The stores whose slug starts with the town ("hamm" fits "hamm-mitte" and "hamm", not "hammelburg"), at most MAX_CANDIDATES. */
export function candidatesFor(stores: StoreSlug[], town: string): StoreSlug[] {
  const key = townKey(town);
  if (!key) return [];
  return stores.filter((s) => s.slug === key || s.slug.startsWith(`${key}-`)).slice(0, MAX_CANDIDATES);
}

/** A store of `/.klstorebygeo.storeName=<id>.json` as a market; null if it is not that store or has no valid postcode. */
export function parseStore(json: string, wantedId: string): Market | null {
  const s = asRecord(parseJson(json));
  if (!s || s.n !== wantedId || !STORE_ID.test(wantedId)) return null;
  const zip = typeof s.pc === "string" && /^\d{5}$/.test(s.pc.trim()) ? s.pc.trim() : "";
  const town = pageText(s.t, 60);
  const name = pageText(s.cn, 60);
  if (!zip || !town) return null;
  const street = pageText(s.sn, 60);
  const label = cleanText([name || "Kaufland", street, `${zip} ${town}`].filter(Boolean).join(", "), 160);
  return { chain: "kaufland", id: wantedId, label, zip, town };
}

/**
 * Stores for a town (and postcode): the sitemap, then the store file of each candidate, filtered like every chain's (same postcode, same town,
 * same three digits, same two digits; at most 10). Without a town nothing is found. A store file that is missing is skipped; a refusal, no
 * connection or a timeout ends the search with the failure (the caller shows it); a limit or a cancel ends it with the stores read so far.
 */
export async function findKauflandMarkets(query: MarketQuery, get: Get): Promise<Market[]> {
  if (!townKey(query.town)) return [];
  const sitemap = await get(`${ORIGIN}${SITEMAP_PATH}`);
  if (sitemap.status !== 200) return [];
  const found: Market[] = [];
  for (const c of candidatesFor(parseSitemap(sitemap.text), query.town ?? "")) {
    try {
      const res = await get(`${ORIGIN}${storePath(c.id)}`);
      const market = res.status === 200 ? parseStore(res.text, c.id) : null;
      if (market) found.push(market);
    } catch (e) {
      if (e instanceof FetchFailure && (e.kind === "limit" || e.kind === "cancelled")) break;
      throw e;
    }
  }
  return filterMarkets(found, query);
}
