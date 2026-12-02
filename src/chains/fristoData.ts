// Fristo, what the parsers share (issue #238, ADR 0012): the host, the market finder and market page addresses, and the market id. A market
// id is `<uid>/<slug>` ("9001/beispielhausen-musterweg-2"): the uid is Fristo's own number, the slug the last part of the market
// page's path (`/angebote-maerkte/marktfinder/marktdetail/<slug>/`). The slug is what the address needs; the uid keeps the id short and
// stable and makes it fit the Stores note's market id (a token of up to 40 characters, then `/` and a slug). Only this shape is ever put
// into an address (the note's text is the user's and may be edited), and only the plain path: robots.txt of fristo.de disallows
// `/*?id=*`, `/*cHash` and `/*tx_maerkte_pimain`, so no address with a query is ever built. Pure. Tests: tests/chains/fristo.test.ts.

export const HOST = "www.fristo.de";
export const ORIGIN = `https://${HOST}`;
/** The market finder: one page whose inline script holds the list of all markets. */
export const MARKET_LIST_PATH = "/angebote-maerkte/marktfinder/";
const DETAIL_PREFIX = "/angebote-maerkte/marktfinder/marktdetail/";

const UID = /^\d{1,6}$/;
const SLUG = /^[a-z0-9][a-z0-9-]{1,59}$/;
const DETAIL_PATH = /^\/angebote-maerkte\/marktfinder\/marktdetail\/([a-z0-9][a-z0-9-]{1,59})\/$/;

/** The market id of a uid and a market page path as the list gives it; undefined when either has not the expected shape. */
export function marketIdOf(uid: string, path: string): string | undefined {
  const slug = DETAIL_PATH.exec(path)?.[1];
  return UID.test(uid) && slug ? `${uid}/${slug}` : undefined;
}

/** A market id as the stops table checks it (src/stops.ts): the uid, a slash and the slug; the whole id is at most 64 characters there. */
export const MARKET_ID = /^\d{1,6}\/[a-z0-9][a-z0-9-]{1,59}$/;

/** The slug of a market id, or null when the id is not one of ours. */
export function parseMarketId(id: string | undefined): { uid: string; slug: string } | null {
  const [uid, slug, ...rest] = (id ?? "").trim().split("/");
  return rest.length === 0 && uid !== undefined && slug !== undefined && UID.test(uid) && SLUG.test(slug)
    ? { uid, slug }
    : null;
}

/** The path of a market's page. */
export const detailPath = (slug: string): string => `${DETAIL_PREFIX}${slug}/`;

/**
 * The slug the page names as its own address (`<link rel="canonical">`), `MARKET_LIST_PATH` when that is exactly the market finder's address
 * (a closed market is sent on to it; no slug has a `/`), "" for any other address (another format, host or scheme: the page changed), or
 * undefined when it names none.
 */
export function canonicalSlug(html: string): string | undefined {
  const tag = /<link\s[^<>]{0,600}?rel=["']canonical["'][^<>]{0,600}>/i.exec(html)?.[0];
  const href = tag ? /href=["']([^"']{1,300})["']/i.exec(tag)?.[1] : undefined;
  if (!href) return undefined;
  const path = href.startsWith(ORIGIN) ? href.slice(ORIGIN.length) : href;
  if (path === MARKET_LIST_PATH) return MARKET_LIST_PATH;
  return DETAIL_PATH.exec(path)?.[1] ?? "";
}
