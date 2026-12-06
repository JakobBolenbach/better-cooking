// REWE, what the market search and the price reader share (ADR 0018 "REWE prices from the stationary product search"): the host, the market id as the
// plugin stores it, the two addresses it asks (the market selection of the pickup service for a postcode, the stationary product search of one market
// for one item) and the cap of items per run. Nothing else of www.rewe.de is ever asked: not the shop product search (robots.txt disallows it), not the
// offer or shop pages (a Cloudflare challenge), not the app interface. Pure, no Obsidian, no network. Tests: tests/chains/reweMarkets.test.ts and reweSearch.test.ts.

import { FetchFailure } from "./types";

export const HOST = "www.rewe.de";
export const ORIGIN = `https://${HOST}`;

/** The market's id (`wwIdent`) as the answer of the market selection writes it: digits only (seven in the answers read on 06.12.2026). Only this shape is ever put into an address. */
export const MARKET_ID = /^\d{4,10}$/;

/** The id if it is a market id, else undefined (the note's text is the user's and may be edited). */
export function parseMarketId(id: string | undefined): string | undefined {
  const t = id?.trim();
  return t && MARKET_ID.test(t) ? t : undefined;
}

/** At most this many items are asked per run, one request each (ADR 0018, Engineer choice 1); the others stay due for the next day. */
export const MAX_ITEMS = 40;

/** A German postcode: five digits. The market selection takes nothing else. */
export const ZIP = /^\d{5}$/;

/** The market selection for a postcode: the pickup markets around it (one request per tap on "Search REWE markets"). */
export const marketsPath = (zip: string): string => `/shop/api/marketselection/zipcodes/${zip}/services/pickup`;

/** The stationary product search of one market for one search term: the shelf range of that market (the id is checked before it is put here). */
export const searchPath = (id: string, term: string): string =>
  `/api/stationary-product-search/products?query=${encodeURIComponent(term)}&wwIdent=${id}`;

/**
 * An answer that is a web page where JSON is expected (a challenge or "access denied" page that came with status 200) is a refusal (ADR 0018, "Errors"): the chain
 * stops and nothing is tried again. Throws `FetchFailure("blocked")`; JSON passes.
 */
export function refuseHtml(text: string, url: string): void {
  if (/^\s*</.test(text)) throw new FetchFailure("blocked", "REWE: a web page came where JSON was expected.", url);
}
