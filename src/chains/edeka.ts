// EDEKA as a `ChainSource` (ADR 0012 "Amended 05.12.2026: EDEKA offers (owner decision)"): the user picks one market (`findMarkets`: one request to the
// market search of www.edeka.de for the postcode or place the user typed, src/chains/edekaMarkets.ts) and the offers are the one page of that market
// (src/chains/edekaOffers.ts), one request per market and day, only when something is due and only on the user's tap or the confirmed automatic fetch.
// No regular prices (the page has none), no list of all stores (so no radius search: `noRadius`), no big file. EDEKA's terms of use forbid automated reading
// and storing; the owner decided to offer it nonetheless, the user is told where the chain is chosen and in the first-run notice and is responsible
// (ADR 0012, "Amended 05.12.2026"). A refusal (403, 429, a challenge page) is `blocked` and never retried or worked around. Tests: tests/chains/edekaMarkets.test.ts, edekaOffers.test.ts, edekaFlow.test.ts.

import { HOST } from "./edekaData";
import { findEdekaMarkets } from "./edekaMarkets";
import { fetchEdekaOffers } from "./edekaOffers";
import type { ChainSource } from "./types";

export { HOST };

export const edeka: ChainSource = {
  id: "edeka",
  name: "EDEKA",
  parser: "edeka@1",
  hosts: [HOST],
  needsMarket: true,
  fullRange: true,
  noRadius: true,
  findMarkets: findEdekaMarkets,
  fetchOffers: (market, get, today) => fetchEdekaOffers(market, get, today),
};
