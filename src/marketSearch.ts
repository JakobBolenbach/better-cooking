// "Find stores" (issue #238, ADR 0012 "Markets"): from the list of markets a chain publishes to the few the user picks from, by postcode or
// town. No geocoding, no coordinates, no distance: the postcode prefix is a coarse but honest stand-in. Pure; the chain modules fetch the
// list (it is never stored in the vault). Tests: tests/marketSearch.test.ts.

import type { Market } from "./chains/types";
import { foldName } from "./shopPrices";

/** At most this many markets per chain are offered. */
export const MAX_MARKETS_PER_CHAIN = 10;

export interface MarketQuery {
  zip?: string;
  town?: string;
}

const digits = (s: string | undefined): string => (s ?? "").replace(/\D+/g, "").slice(0, 5);

/**
 * How near a market is to the query: 0 same postcode, 1 same town (folded), 2 same first 3 digits, 3 same first 2 digits; undefined when
 * it is none of them. A postcode typed only in part (2 to 4 digits) counts as the same postcode for the markets that start with it.
 */
export function marketRank(market: Pick<Market, "zip" | "town">, query: MarketQuery): 0 | 1 | 2 | 3 | undefined {
  const z = digits(query.zip);
  const mz = digits(market.zip);
  if (z.length >= 2 && mz.length === 5) {
    if (z.length === 5 ? mz === z : mz.startsWith(z)) return 0;
  }
  const town = foldName(query.town ?? "");
  if (town && market.town && foldName(market.town) === town) return 1;
  if (z.length === 5 && mz.length === 5) {
    if (mz.slice(0, 3) === z.slice(0, 3)) return 2;
    if (mz.slice(0, 2) === z.slice(0, 2)) return 3;
  }
  return undefined;
}

const byLabel = (a: Market, b: Market): number => a.label.localeCompare(b.label, "de");

/** The markets that fit the query, nearest rank first, by label within a rank, at most `max`. */
export function searchMarkets(markets: Market[], query: MarketQuery, max = MAX_MARKETS_PER_CHAIN): Market[] {
  const ranked: { market: Market; rank: number }[] = [];
  for (const market of markets) {
    const rank = marketRank(market, query);
    if (rank !== undefined) ranked.push({ market, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || byLabel(a.market, b.market));
  return ranked.slice(0, Math.max(0, max)).map((r) => r.market);
}
