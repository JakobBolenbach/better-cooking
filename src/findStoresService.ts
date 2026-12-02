// "Find stores" in the app (issue #238, ADR 0012 "Markets"): one search per ticked chain, one after the other, each with the guarded fetch
// of the chain (host list, pause of one second per host, size cap, byte budget, cancel) and the device's request function. The query is sent only
// here, only on the user's "Search", only to the chains that were ticked, and only as far as the chain's own search needs it (README "Network
// use"). Nothing is stored: the results go to the page, and a market the user taps is written by the Stores note's edit. Tested in
// tests/findStoresService.test.ts.

import { chainGet } from "./fetchStoreRun";
import { failedOf, foundOf, type ChainSearch, type FindQuery } from "./findStores";
import type { ChainSource } from "./chains/types";
import { todayIso } from "./parse";
import type { PriceGet, Transport } from "./priceFetch";
import type { RegionConfirmations } from "./regionConfirmed";

export interface FindProgress {
  /** The chain that is being asked now (its id), "" when none is. */
  asking: string;
  /** What has come back so far, in the order of the chains. */
  done: ChainSearch[];
}

/** What the page "Stores & prices" gets to search for stores. */
export interface FindStoresApi {
  search(
    query: FindQuery,
    chains: readonly ChainSource[],
    onProgress: (p: FindProgress) => void,
  ): Promise<ChainSearch[]>;
  cancel(): void;
}

export class StoreFinder implements FindStoresApi {
  private gets = new Set<PriceGet>();
  private stopped = false;

  /** `confirmed`: the markets found here have their region from the chain's list, so the first fetch needs no second download of it. */
  constructor(
    private transport?: Transport,
    private confirmed?: RegionConfirmations,
  ) {}

  /** Ends the search that is on: no further request is sent. */
  cancel(): void {
    this.stopped = true;
    for (const g of this.gets) g.cancel();
  }

  /**
   * Asks the chains in order. A chain without markets (Aldi Nord) is never asked: it is one national entry. A failure of one chain is that
   * chain's result, never the end of the others (a refusal ends only that chain's host).
   */
  async search(
    query: FindQuery,
    chains: readonly ChainSource[],
    onProgress: (p: FindProgress) => void,
  ): Promise<ChainSearch[]> {
    this.stopped = false;
    const done: ChainSearch[] = [];
    for (const chain of chains) {
      if (!chain.findMarkets) continue;
      if (this.stopped) {
        done.push({ chain, status: "cancelled", markets: [] });
        continue;
      }
      onProgress({ asking: chain.id, done: [...done] });
      const get = chainGet(chain, this.transport);
      this.gets.add(get);
      try {
        const found = foundOf(chain, await chain.findMarkets(query, get.get));
        const day = todayIso(new Date());
        for (const m of found.markets) this.confirmed?.mark(m, day);
        done.push(found);
      } catch (e) {
        done.push(failedOf(chain, e));
      } finally {
        this.gets.delete(get);
      }
    }
    onProgress({ asking: "", done: [...done] });
    return done;
  }
}
