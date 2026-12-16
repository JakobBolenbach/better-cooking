// REWE as a `ChainSource` (ADR 0018 "REWE prices from the stationary product search"): the pickup market comes from the radius search (`findMarkets`: one request to the market selection
// of www.rewe.de for the postcode of the user's place, src/chains/reweMarkets.ts, read by src/radiusMarkets.ts) and the prices are the stationary product search of that market (src/chains/reweSearch.ts), one
// request per due list item, every due item in one run up to the general limit of 100 requests (the neediest first), on phones too, only on the user's tap or the confirmed automatic fetch. No offers page (`noOffers`: REWE's offer and shop pages answer with a
// Cloudflare challenge and are never asked), no list of all markets (`byPostcode`: the radius search asks the market selection once and keeps the markets inside the radius, owner decision 15.12.2026, #645). Only these two paths of www.rewe.de are used, with Obsidian's own request,
// no cookie header and no other header from us. A refusal (403, 429, a challenge, a web page where JSON is expected) is `blocked` and never retried or worked around.
// REWE has not agreed; the owner found no clause on automated reading in its terms of use (ADR 0018, 07.12.2026); the user is told in the note above the search while the chain is ticked (the tap on the search is the consent, owner decision 16.12.2026, #661) and in the first-run notice. Tests: tests/chains/rewe*.test.ts.

import { HOST } from "./reweData";
import { findReweMarkets } from "./reweMarkets";
import { fetchReweRegular } from "./reweSearch";
import type { ChainSource } from "./types";

export { HOST };

export const rewe: ChainSource = {
  id: "rewe",
  name: "REWE",
  parser: "rewe@1",
  hosts: [HOST],
  needsMarket: true,
  fullRange: true,
  byPostcode: true,
  noOffers: true,
  perItem: true,
  findMarkets: findReweMarkets,
  // No offers page: nothing to read (the run never calls this, the plan has no offers part for the chain).
  fetchOffers: () => Promise.resolve({ status: "ok", products: [], urls: [] }),
  fetchRegular: (market, wanted, get, today) => fetchReweRegular(market, wanted, get, today),
};
