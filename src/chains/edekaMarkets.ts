// EDEKA, the market search (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)"): GET /maerkte/suche/?suchbegriff=<postcode or place> is the page the
// site's own search form leads to, server-rendered HTML. One result is a `<li id="results-<uuid>">` with the market's name (in the tracking attribute of
// the box), its address (`<address>`: "Street 1, 12345 Town"), a `<map-marker lat lng>` and, for a market that has a page, a link `/maerkte/<id>/`. A market
// without that link has no id and cannot be asked for offers, and a market whose box has no link to its offer page (`/maerkte/<id>/angebote`) is not known
// to have offers to read (unverified): both are not offered, but counted (`skipped`), so the user is told how many were left out and does not take it for "not found". Only the id, name, address and the place are kept (no opening hours, no images, no phone numbers). The query
// is the postcode or place the user typed, and only on the user's tap. Pure parser; the fetch is the injected `get`. Tests: tests/chains/edekaMarkets.test.ts.

import { asRecord, cleanText, text } from "./common";
import { MARKET_ID, ORIGIN, searchPath, searchTerm } from "./edekaData";
import { marketCoords } from "./marketCoords";
import { PageChanged, type Get, type Market, type MarketSearch } from "./types";

/** More results than this are not read (the site shows about ten). */
const MAX_RESULTS = 40;
const MAX_BOX = 40_000;
const ZIP = /^\d{5}$/;

/** The market's name from the tracking attribute of its box (`select_market`, JSON in an HTML attribute); "" when it is not there or not that JSON. */
function nameOf(box: string): string {
  const raw = /data-tracking-event="([^"]{1,600})"/.exec(box)?.[1];
  if (!raw) return "";
  try {
    const data: unknown = JSON.parse(text(raw, 600));
    return cleanText(asRecord(Array.isArray(data) ? data[1] : undefined)?.market_name, 60);
  } catch {
    return "";
  }
}

/**
 * The markets of a search page, with an offer page each, and how many results were left out for lacking a page or an offer page; null when the page is no search result page (no result list and no count of results: the layout
 * changed). A page that says "0 results" gives an empty list.
 */
export function parseMarketSearch(html: string): { markets: Market[]; skipped: number } | null {
  const understood = /Anzahl der Suchergebnisse:\s*\d+/.test(html) || html.includes('id="search-results-markets-list"');
  if (!understood) return null;
  const out: Market[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const part of html.split('<li id="results-').slice(1, MAX_RESULTS + 1)) {
    const box = part.slice(0, MAX_BOX);
    const id = /href="\/maerkte\/(\d{4,8})\/"/.exec(box)?.[1];
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    if (!id || !MARKET_ID.test(id) || !box.includes(`href="/maerkte/${id}/angebote`)) {
      skipped++;
      continue;
    }
    const address = cleanText(/<address\b[^>]*>([^<]{1,200})<\/address>/.exec(box)?.[1], 120);
    const place = /^(.{1,80}?),\s*(\d{5})\s+(.{1,60})$/.exec(address);
    const name = nameOf(box) || "EDEKA";
    const marker = /<map-marker\b[^>]*\blat="([^"]{1,20})"[^>]*\blng="([^"]{1,20})"/.exec(box);
    const coords = marker ? marketCoords(marker[1], marker[2]) : undefined;
    out.push({
      chain: "edeka",
      id,
      label: [name, address].filter(Boolean).join(", "),
      name,
      ...(place ? { street: place[1] } : {}),
      ...(place && ZIP.test(place[2]) ? { zip: place[2] } : {}),
      ...(place ? { town: place[3] } : {}),
      ...(coords ?? {}),
    });
  }
  return { markets: out, skipped };
}

/** One request: the markets the site finds for the typed postcode or place. A typed text without a usable character gives no request and no market. */
export async function findEdekaMarkets(query: { zip?: string; town?: string }, get: Get): Promise<MarketSearch> {
  const term = searchTerm(query.zip ?? query.town ?? "");
  if (!term) return { markets: [] };
  const res = await get(`${ORIGIN}${searchPath(term)}`);
  const read = res.status === 200 ? parseMarketSearch(res.text) : null;
  if (!read) throw new PageChanged("EDEKA: the market search page has not the expected shape.");
  return { markets: read.markets, ...(read.skipped ? { skipped: read.skipped } : {}) };
}
