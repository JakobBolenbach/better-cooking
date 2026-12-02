// Globus as a `ChainSource` (issue #238, ADR 0012): the pieces are in globusOffers.ts (flyer file), globusRegular.ts (product search),
// globusMarkets.ts (stores) and globusData.ts (hosts, market id, price texts). The chain remembers the offers of its last offers run in
// memory only (store code, day, rows; never written anywhere) so that the regular prices of the same store and day do not read the flyer
// file a second time: the flyer is how an offer price of the day is told from a regular price. Tests: tests/chains/globus.test.ts.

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
    findMarkets: (query, get) => findGlobusMarkets(query, get),
    async fetchOffers(market, get, today) {
      const out = await fetchGlobusOffers(market, get, today);
      const id = parseMarketId(market?.id);
      recent = id && out.status === "ok" ? { code: id.code, today, rows: out.products } : undefined;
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
