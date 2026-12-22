// Kaufland, the stores (issue #238, ADR 0012 "Markets"): the site's sitemap lists the store pages (`/service/filiale/<town>-<district>-<nr>.html`,
// the store id is "DE" and the number); a store's postcode and street come from its own `/.klstorebygeo.storeName=DE<nr>.json`. The site's
// store finder (`/.klstorefinder*`) is disallowed by its robots.txt and is never read. The postcode alone does not select a store (the pages
// carry no postcode), so a search needs the town (a postcode alone throws `NeedsTown`); it reads at most 40 store files. Pure parsers; the fetch is the injected `get`.
// Tests: tests/chains/kauflandMarkets.test.ts.

import { searchMarkets, type MarketQuery } from "../marketSearch";
import { foldName } from "../shopPrices";
import { FetchFailure, type Get, type Market, type MarketSearch } from "./types";
import { asRecord, cleanText } from "./common";
import { marketCoords } from "./marketCoords";
import { ORIGIN, pageText, STORE_ID } from "./kauflandData";
import { parseJson } from "../socialText";

/** The search needs a town: the site lists its stores by town, so a postcode alone selects nothing. The caller shows "enter the town" instead of "no store found". */
export class NeedsTown extends Error {
  constructor(readonly chain: string) {
    super(`${chain}: a search by postcode alone is not possible, the town is needed.`);
    this.name = "NeedsTown";
  }
}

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

/** Words that sit between the parts of a town's name and that the sitemap's slugs shorten ("am", "an der", "i. d. Opf.") or leave out. */
const FILLER = new Set([
  "a",
  "am",
  "an",
  "auf",
  "bei",
  "d",
  "der",
  "die",
  "dem",
  "i",
  "im",
  "in",
  "ob",
  "vor",
  "unter",
]);

/** The words of a town or slug as comparable words: `foldName` (case, accents; "ä", "ae" and "a" are one); the words in parentheses count ("Frankfurt (Oder)"). */
const townWords = (town: string | undefined): string[] =>
  foldName((town ?? "").replace(/[()]/g, " "))
    .split(" ")
    .filter(Boolean);

const wordsOf = (slug: string): string[] => townWords(slug.replace(/-/g, " "));

/**
 * The stores that may be in the town the user typed, best guess first, at most MAX_CANDIDATES. The slugs shorten and drop parts of the
 * official name ("frankfurt-am-main-2553" next to "frankfurt-main-griesheim-1483", "ludwigshafen-5453" for "Ludwigshafen am Rhein",
 * "landsberg-am-penz-feld-6450" for "Landsberg am Lech"), so the first word decides who is a candidate. When the typed name has
 * several words and some slugs share more than one of them ("Bad Windsheim" next to the 16 other "bad-*" towns, "Frankfurt (Oder)" next
 * to Frankfurt am Main), only those with the most words in common are kept; with one shared word all stay. The order puts those first
 * that start with the whole typed name, then those with the most words in common. Whether a store is in the town is then decided by
 * the postcode and town of its own file (`searchMarkets`). Slugs are never read as addresses.
 */
export function candidatesFor(stores: StoreSlug[], town: string): StoreSlug[] {
  const all = townWords(town);
  const wanted = all.filter((w) => !FILLER.has(w));
  if (!wanted.length) return [];
  const scored: { s: StoreSlug; score: number; common: number; i: number }[] = [];
  stores.forEach((s, i) => {
    const words = wordsOf(s.slug);
    if (words.find((w) => !FILLER.has(w)) !== wanted[0]) return;
    const whole = all.every((w, k) => words[k] === w);
    const common = wanted.filter((w) => words.includes(w)).length;
    scored.push({ s, score: (whole ? 100 : 0) + common, common, i });
  });
  const most = Math.max(0, ...scored.map((x) => x.common));
  return scored
    .filter((x) => most < 2 || x.common === most)
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .slice(0, MAX_CANDIDATES)
    .map((x) => x.s);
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
  return {
    chain: "kaufland",
    id: wantedId,
    label,
    ...(name ? { name } : {}),
    ...(street ? { street } : {}),
    zip,
    town,
    ...(marketCoords(s.lat, s.lng) ?? {}),
  };
}

/** The store pages of the sitemap (one request); a sitemap that is not readable or has no store page is a failure (`unexpected`: the site changed). */
export async function listKauflandStores(get: Get): Promise<StoreSlug[]> {
  const sitemap = await get(`${ORIGIN}${SITEMAP_PATH}`);
  const stores = sitemap.status === 200 ? parseSitemap(sitemap.text) : [];
  if (!stores.length)
    throw new FetchFailure("unexpected", "Kaufland: the store list has no store pages.", `${ORIGIN}${SITEMAP_PATH}`);
  return stores;
}

/**
 * The stores of these store files, one request each (a missing file is skipped). A refusal, no connection or a timeout throws; a limit or a
 * cancel ends the reading with what was read so far, and `cut` says so; `asked` are the files that were answered (found, missing or unreadable). `missing` are the files
 * the site says are gone (404, 410: a closed store); `unreadable` are the others that gave no store (another status, or a page that does not parse).
 */
export async function readKauflandStores(
  ids: readonly string[],
  get: Get,
): Promise<{ markets: Market[]; cut: boolean; asked: string[]; missing: string[]; unreadable: string[] }> {
  const markets: Market[] = [];
  const asked: string[] = [];
  const missing: string[] = [];
  const unreadable: string[] = [];
  for (const id of ids) {
    try {
      const res = await get(`${ORIGIN}${storePath(id)}`);
      asked.push(id);
      const market = res.status === 200 ? parseStore(res.text, id) : null;
      if (market) markets.push(market);
      else if (res.status === 404 || res.status === 410) missing.push(id);
      else unreadable.push(id);
    } catch (e) {
      if (e instanceof FetchFailure && (e.kind === "limit" || e.kind === "cancelled"))
        return { markets, cut: true, asked, missing, unreadable };
      throw e;
    }
  }
  return { markets, cut: false, asked, missing, unreadable };
}

/**
 * Stores for a town (and postcode): the sitemap, then the store file of each candidate, filtered by the shared `searchMarkets` (same postcode,
 * same town, same three digits, same two digits; at most 10; `ambiguous` for a town name that fits several regions). A postcode alone, whole, with spaces or in part, cannot be searched (the site lists stores by town, not by postcode):
 * that throws `NeedsTown` and sends nothing. A sitemap that is not readable or has no store page throws a failure (`offline`: the site
 * changed), so a broken search never looks like "no store in this town". A store file that is missing is skipped; a refusal, no connection
 * or a timeout ends the search with the failure (the caller shows it); a limit or a cancel ends it with the stores read so far. Takes up to
 * 41 requests, about 41 seconds with the pause per host.
 */
export async function findKauflandMarkets(query: MarketQuery, get: Get): Promise<MarketSearch> {
  const wanted = townWords(query.town).filter((w) => !FILLER.has(w));
  if (!wanted.length) {
    // The same reading of a postcode as the shared search: any digits (also "59 063" or a prefix) mean "a postcode was typed".
    if (/\d/.test(query.zip ?? "")) throw new NeedsTown("Kaufland");
    return { markets: [] };
  }
  const stores = await listKauflandStores(get);
  const candidates = candidatesFor(stores, query.town ?? "").map((c) => c.id);
  return searchMarkets((await readKauflandStores(candidates, get)).markets, query);
}
