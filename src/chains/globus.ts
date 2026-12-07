// Globus as a `ChainSource` (issue #238, ADR 0012): the pieces are in globusOffers.ts (flyer file), globusRegular.ts (product search),
// globusMarkets.ts (stores) and globusData.ts (hosts, market id, price texts). The chain remembers the offers of its last offers run in
// memory only (store code, day, rows; never written anywhere) so that the regular prices of the same store and day do not read the flyer
// file a second time: the flyer is how an offer price of the day is told from a regular price. Only rows of a file that covers the day are
// kept; last or next week's file is read again, it may have been switched since. Tests: tests/chains/globus.test.ts.

import { HOST_PRODUKTE, HOST_WWW, parseMarketId } from "./globusData";
import { findGlobusMarkets } from "./globusMarkets";
import { fetchGlobusOffers } from "./globusOffers";
import { fetchGlobusRegular } from "./globusRegular";
import type { ChainSource, FetchedProduct } from "./types";

export function createGlobus(): ChainSource {
  let recent: { code: string; today: string; rows: FetchedProduct[] } | undefined;
  return {
    id: "globus",
    name: "Globus",
    parser: "globus@1",
    hosts: [HOST_WWW, HOST_PRODUKTE],
    needsMarket: true,
    fullRange: true,
    findMarkets: (query, get) => findGlobusMarkets(query, get),
    async fetchOffers(market, get, today) {
      const out = await fetchGlobusOffers(market, get, today);
      const id = parseMarketId(market?.id);
      const covers = out.week && out.week.from <= today && today <= out.week.until;
      recent = id && out.status === "ok" && covers ? { code: id.code, today, rows: out.products } : undefined;
      return out;
    },
    fetchRegular: (market, wanted, get, today) => {
      const id = parseMarketId(market?.id);
      const same = recent && id && recent.code === id.code && recent.today === today ? recent.rows : undefined;
      return fetchGlobusRegular(market, wanted, get, today, same);
    },
  };
}

export const globus: ChainSource = createGlobus();
