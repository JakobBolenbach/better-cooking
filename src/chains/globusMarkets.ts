// Globus, the stores (issue #238, ADR 0012 "Markets"): two plain GET pages, no POST and no extra header. www.globus.de/maerkte.php links the
// flyer code of each store ("rie") to a town path ("/bochum/..."); produkte.globus.de/netformic/markets/list is the product site's own store
// list (name, street, "postcode town", the store's path). The two are joined by the town path, with a fallback for the one store whose paths
// differ (www "koblenz", produkte "koblenz-bubenheim"). The stores that fit the user's postcode or town come from the shared
// `searchMarkets` (src/marketSearch.ts), as for every chain. The site's JSON call `POST /api/open` is not used: it needs a header the guarded
// `get` does not send, and it carries phone numbers and names of managers that are not wanted. A store that cannot be joined is left out.
// Pure parsers; the fetch is the injected `get`. Tests: tests/chains/globus.test.ts.

import { searchMarkets } from "../marketSearch";
import { text } from "./common";
import { ORIGIN_PRODUKTE, ORIGIN_WWW } from "./globusData";
import { PageChanged, type Get, type Market, type MarketSearch } from "./types";

export const MARKETS_PAGE = "/maerkte.php";
export const MARKET_LIST_PAGE = "/netformic/markets/list";
const MAX_STORES = 200;

/** The flyer code of each town path of maerkte.php: `slug` to `code`. */
export function parseCodes(html: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const tag of html.match(/<a\b[^>]*>/g) ?? []) {
    const code = /\sdata-available-in="([a-z-]{3})"/.exec(tag)?.[1];
    const slug = /\shref="\/([a-z0-9-]{2,60})\/aktuelles-prospekt\.php"/.exec(tag)?.[1];
    if (code && slug && !out.has(slug)) out.set(slug, code);
  }
  return out;
}

export interface ListedStore {
  slug: string;
  name: string;
  street: string;
  zip: string;
  town: string;
}

/** The stores of the product site's list. */
export function parseStoreList(html: string): ListedStore[] {
  const out: ListedStore[] = [];
  for (const part of html.split(/class="[^"]*\bmarket-entry\b[^"]*"/).slice(1, MAX_STORES + 1)) {
    const slug = /href="https:\/\/produkte\.globus\.de\/([a-z0-9-]{2,60})"/.exec(part)?.[1];
    const name = text(/text-primary">([^<]*)</.exec(part)?.[1], 60);
    const address = /<div class="col">\s*<div>([^<]*)<\/div>\s*<div>([^<]*)<\/div>/.exec(part);
    const place = /^(\d{5})\s+(.{1,60})$/.exec(text(address?.[2], 80));
    if (!slug || !name || !place) continue;
    out.push({ slug, name, street: text(address?.[1], 80).replace(/,$/, ""), zip: place[1], town: place[2] });
  }
  return out;
}

/** Two town paths of one place: one is the other plus a "-district" ("koblenz", "koblenz-bubenheim"). */
const related = (a: string, b: string): boolean => a.startsWith(`${b}-`) || b.startsWith(`${a}-`);

/** The stores with their flyer code, joined by the town path; a store without exactly one code is dropped. */
export function joinStores(listed: ListedStore[], codes: Map<string, string>): Market[] {
  const taken = new Set([...listed.map((s) => codes.get(s.slug))].filter((c): c is string => !!c));
  const out: Market[] = [];
  for (const s of listed) {
    let code = codes.get(s.slug);
    if (!code) {
      const loose = [...codes].filter(([slug, c]) => !taken.has(c) && related(slug, s.slug));
      if (loose.length === 1) {
        code = loose[0][1];
        taken.add(code);
      }
    }
    if (!code) continue;
    const label = [s.name, s.street, `${s.zip} ${s.town}`].filter(Boolean).join(", ");
    out.push({
      chain: "globus",
      id: `${code}/${s.slug}`,
      label,
      name: s.name,
      ...(s.street ? { street: s.street } : {}),
      zip: s.zip,
      town: s.town,
    });
  }
  return out;
}

/** Two requests: the flyer codes and the store list, joined; a page that is not there or has no stores (the layout changed) throws `PageChanged`. */
export async function listGlobusMarkets(get: Get): Promise<Market[]> {
  const codes = await get(`${ORIGIN_WWW}${MARKETS_PAGE}`);
  const found = codes.status === 200 ? parseCodes(codes.text) : new Map<string, string>();
  if (!found.size) throw new PageChanged("Globus: the store page has no flyer codes.");
  const list = await get(`${ORIGIN_PRODUKTE}${MARKET_LIST_PAGE}`);
  const stores = list.status === 200 ? parseStoreList(list.text) : [];
  if (!stores.length) throw new PageChanged("Globus: the store list has no stores.");
  return joinStores(stores, found);
}

/** The stores that fit the query: the whole list through the shared search (src/marketSearch.ts), which picks at most ten. */
export async function findGlobusMarkets(query: { zip?: string; town?: string }, get: Get): Promise<MarketSearch> {
  return searchMarkets(await listGlobusMarkets(get), query);
}
