// Globus, the stores (issue #238, ADR 0012 "Markets"): two plain GET pages, no POST and no extra header. www.globus.de/maerkte.php links the
// flyer code of each store ("rie") to a town path ("/bochum/..."); produkte.globus.de/netformic/markets/list is the product site's own store
// list (name, street, "postcode town", the store's path). The two are joined by the town path, with a fallback for the one store whose paths
// differ (www "koblenz", produkte "koblenz-bubenheim"). The site's JSON call `POST /api/open` is not used: it needs a header the guarded
// `get` does not send, and it carries phone numbers and names of managers that are not wanted. A store that cannot be joined is left out.
// Pure parsers; the fetch is the injected `get`. Tests: tests/chains/globus.test.ts.

import { foldName } from "../shopPrices";
import { ORIGIN_PRODUKTE, ORIGIN_WWW, text } from "./globusData";
import type { Get, Market } from "./types";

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
    out.push({ chain: "globus", id: `${code}/${s.slug}`, label, zip: s.zip, town: s.town });
  }
  return out;
}

/**
 * The stores for a postcode or town: a postcode matches exactly, else by its first four, three, two digits (the first level with a store);
 * a town matches as part of the town or the store's name; both given give both sets. Neither given gives all stores. No coordinates.
 */
export function filterMarkets(markets: Market[], query: { zip?: string; town?: string }): Market[] {
  const zip = (query.zip ?? "").replace(/\s/g, "");
  const town = foldName(query.town ?? "");
  if (!/^\d{2,5}$/.test(zip) && !town) return markets;
  const out: Market[] = [];
  if (/^\d{2,5}$/.test(zip))
    for (let n = zip.length; n >= 2; n--) {
      const hit = markets.filter((m) => (m.zip ?? "").startsWith(zip.slice(0, n)));
      if (hit.length) {
        out.push(...hit);
        break;
      }
    }
  if (town)
    out.push(...markets.filter((m) => !out.includes(m) && foldName(`${m.town ?? ""} ${m.label}`).includes(town)));
  return out;
}

/** Two requests: the flyer codes and the store list. An unreadable page gives no stores. */
export async function findGlobusMarkets(query: { zip?: string; town?: string }, get: Get): Promise<Market[]> {
  const codes = await get(`${ORIGIN_WWW}${MARKETS_PAGE}`);
  if (codes.status !== 200) return [];
  const list = await get(`${ORIGIN_PRODUKTE}${MARKET_LIST_PAGE}`);
  if (list.status !== 200) return [];
  return filterMarkets(joinStores(parseStoreList(list.text), parseCodes(codes.text)), query);
}
