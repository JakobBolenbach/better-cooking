// Kaufland, the stores (issue #238, ADR 0012 "Markets"): the site's sitemap lists the store pages (`/service/filiale/<town>-<district>-<nr>.html`,
// the store id is "DE" and the number); a store's postcode and street come from its own `/.klstorebygeo.storeName=DE<nr>.json`. The site's
// store finder (`/.klstorefinder*`) is disallowed by its robots.txt and is never read. The postcode alone does not select a store (the pages
// carry no postcode), so a search needs the town (a postcode alone throws `NeedsTown`); it reads at most 40 store files. Pure parsers; the fetch is the injected `get`.
// Tests: tests/chains/kauflandMarkets.test.ts.

import { cleanZip, filterMarkets, NeedsTown, townKey, type MarketQuery } from "../marketSearch";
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

const wordsOf = (key: string): string[] => key.split("-").filter(Boolean);

/**
 * The stores that may be in the town the user typed, best guess first, at most MAX_CANDIDATES. The slugs shorten and drop parts of the
 * official name ("frankfurt-am-main-2553" next to "frankfurt-main-griesheim-1483", "ludwigshafen-5453" for "Ludwigshafen am Rhein",
 * "landsberg-am-penz-feld-6450" for "Landsberg am Lech"), so the first word decides who is a candidate; the order puts those first that
 * start with the whole typed name, then those with the most words in common. The postcode and town in the store's own file then decide
 * (`filterMarkets`). Slugs are never read as addresses.
 */
export function candidatesFor(stores: StoreSlug[], town: string): StoreSlug[] {
  const key = townKey(town);
  const wanted = wordsOf(key).filter((w) => !FILLER.has(w));
  if (!wanted.length) return [];
  const scored: { s: StoreSlug; score: number; i: number }[] = [];
  stores.forEach((s, i) => {
    const words = wordsOf(s.slug);
    if (words.find((w) => !FILLER.has(w)) !== wanted[0]) return;
    const whole = s.slug === key || s.slug.startsWith(`${key}-`);
    const common = wanted.filter((w) => words.includes(w)).length;
    scored.push({ s, score: (whole ? 100 : 0) + common, i });
  });
  scored.sort((x, y) => y.score - x.score || x.i - y.i);
  return scored.slice(0, MAX_CANDIDATES).map((x) => x.s);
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
 * same three digits, same two digits; at most 10). A postcode alone cannot be searched (the site lists stores by town, not by postcode):
 * that throws `NeedsTown` and sends nothing. A sitemap that is not readable or has no store page throws a failure (`offline`: the site
 * changed), so a broken search never looks like "no store in this town". A store file that is missing is skipped; a refusal, no connection
 * or a timeout ends the search with the failure (the caller shows it); a limit or a cancel ends it with the stores read so far. Takes up to
 * 41 requests, about 41 seconds with the pause per host.
 */
export async function findKauflandMarkets(query: MarketQuery, get: Get): Promise<Market[]> {
  if (!wordsOf(townKey(query.town)).some((w) => !FILLER.has(w))) {
    if (cleanZip(query.zip)) throw new NeedsTown("Kaufland");
    return [];
  }
  const sitemap = await get(`${ORIGIN}${SITEMAP_PATH}`);
  const stores = sitemap.status === 200 ? parseSitemap(sitemap.text) : [];
  if (!stores.length)
    throw new FetchFailure("offline", "Kaufland: the store list has no store pages.", `${ORIGIN}${SITEMAP_PATH}`);
  const found: Market[] = [];
  for (const c of candidatesFor(stores, query.town ?? "")) {
    try {
      const res = await get(`${ORIGIN}${storePath(c.id)}`);
      const market = res.status === 200 ? parseStore(res.text, c.id) : null;
      if (market) found.push(market);
    } catch (e) {
      if (e instanceof FetchFailure && (e.kind === "limit" || e.kind === "cancelled")) break;
      throw e;
    }
  }
  // A store's town ("Ludwigshafen") and the typed official name ("Ludwigshafen am Rhein") share the first word: count that as the same town.
  const first = wordsOf(townKey(query.town)).find((w) => !FILLER.has(w));
  const sameTown = (m: Market): boolean => wordsOf(townKey(m.town)).find((w) => !FILLER.has(w)) === first;
  return filterMarkets(
    found.map((m) => ({ m, zip: m.zip, town: sameTown(m) ? query.town : m.town })),
    query,
  ).map((x) => x.m);
}
