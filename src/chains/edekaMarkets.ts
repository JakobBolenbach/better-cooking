// EDEKA, the market search (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)"): GET /maerkte/suche/?suchbegriff=<postcode or place> is the page the
// site's own search form leads to, server-rendered HTML. One result is a part that starts at `<li id="results-<uuid>">` and ends at its own panel (the first `</disclosure-panel>`; else at the next result, at most `MAX_BOX` characters), so the last result takes no link from what follows the list. It has the market's
// name (in the tracking attribute of the box) and its address (`<address>`: "Street 1, 12345 Town"). Shape of 15.12.2026: the link to the market's page
// `/maerkte/<id>/` is gone; the id is only in the link to the offer page, `href="/maerkte/<id>/angebote"` (no trailing slash), which sits in the detail part of the
// same result (after its `<select-as-favorite id="favorite-market-<uuid>">`, about 20 to 25 KB after the start of the part), followed by the `<map-marker lat lng>`.
// The id is read from the offer link (with or without a trailing slash); the old market link is no longer needed. A result without an offer link has no id that
// is known to have offers to read (unverified): it is not offered but counted (`skipped`), so the user is told how many were left out and does not take it for
// "not found". Only the id, name, address and the place are kept (no opening hours, no images, no phone numbers). The query
// is the postcode or place the user typed, and only on the user's tap. Pure parser; the fetch is the injected `get`. Tests: tests/chains/edekaMarkets.test.ts.

import { asRecord, cleanText, text } from "./common";
import { MARKET_ID, ORIGIN, searchPath, searchTerm } from "./edekaData";
import { marketCoords } from "./marketCoords";
import { PageChanged, type Get, type Market, type MarketSearch } from "./types";

/** More results than this are not read (the site shows about ten). */
const MAX_RESULTS = 40;
/** A result part is read up to here (the offer link lies about 20 to 25 KB behind its start, inside its panel); the bound keeps a hostile page cheap. */
const MAX_BOX = 80_000;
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
 * The markets of a search page, each with the id from its link to the offer page (since 15.12.2026 the market page link is not in every result), and how many results were left out for lacking that link; null when the page is no search result page (no result list and no count of results: the layout
 * changed). A page that says "0 results" gives an empty list.
 */
export function parseMarketSearch(html: string): { markets: Market[]; skipped: number } | null {
  const understood = /Anzahl der Suchergebnisse:\s*\d+/.test(html) || html.includes('id="search-results-markets-list"');
  if (!understood) return null;
  const out: Market[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const part of html.split('<li id="results-').slice(1, MAX_RESULTS + 1)) {
    const cut = part.indexOf("</disclosure-panel>");
    const box = part.slice(0, cut >= 0 ? Math.min(cut, MAX_BOX) : MAX_BOX);
    // The id comes from the offer link; the market link `/maerkte/<id>/` of the earlier shape is still accepted for the id, but without an offer link the result is skipped.
    // Only listed markets are remembered, so a skipped result never swallows a later one with the same id.
    const offerId = /href="\/maerkte\/(\d{4,8})\/angebote(?=["/])/.exec(box)?.[1];
    if (!offerId || !MARKET_ID.test(offerId)) {
      skipped++;
      continue;
    }
    const id = offerId;
    if (seen.has(id)) continue;
    seen.add(id);
    const address = cleanText(/<address\b[^<>]{0,400}>([^<]{1,200})<\/address>/.exec(box)?.[1], 120);
    const place = /^(.{1,80}?),\s*(\d{5})\s+(.{1,60})$/.exec(address);
    const name = nameOf(box) || "EDEKA";
    const marker = /<map-marker\b[^<>]{0,400}?\blat="([^"]{1,20})"[^<>]{0,400}?\blng="([^"]{1,20})"/.exec(box);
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
