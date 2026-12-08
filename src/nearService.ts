// The plugin's implementation of `NearApi` (issue #330): the geocoding and the radius search of `RadiusSearcher`, the place written through
// `StoresNotes.setPlace`, the first-run notice kept per device and the tile transport of the map. Nothing here starts by itself: every call
// comes from a tap on the page. A value of the device store that cannot be read or saved never stops anything (the notice is then shown
// again). Tested through tests/nearService.test.ts.

import { edeka } from "./chains/edeka";
import { rewe } from "./chains/rewe";
import type { ChainSource } from "./chains/types";
import type { StoreFinder } from "./findStoresService";
import type { LocalStore } from "./localStore";
import type { NearApi } from "./nearApi";
import { parseQuery } from "./findStores";
import type { GateView } from "./requestGate";
import type { RadiusSearcher } from "./radiusService";
import type { StoresNotes } from "./storesService";
import { obsidianTileFetch } from "./tileTransport";
import { gatedTileFetch } from "./priceSwitch";
import type { TileFetch } from "./tileLoader";

export interface NearHost {
  searcher: Pick<RadiusSearcher, "geocode" | "search" | "cancel">;
  /** The search of one chain's markets by postcode or place (the EDEKA and REWE blocks); shares the request gate with the price fetch and the radius search. */
  finder: Pick<StoreFinder, "search" | "cancel">;
  stores: Pick<StoresNotes, "setPlace">;
  /** The request gate shared with the price fetch (`NearApi.requests`). */
  gate?: GateView;
  confirmation: LocalStore;
  /** The price comparison is on (ADR 0020, `priceComparisonOn`): while it is not, the map's tiles are not asked for either. */
  enabled: () => boolean;
  version: string;
  /** Test seam: the transport of the tiles (the plugin's `requestUrl`). */
  fetchTile?: TileFetch;
}

export function nearApi(host: NearHost): NearApi {
  const markets = async (chain: ChainSource, typed: string) => {
    const found = await host.finder.search(parseQuery(typed), [chain], () => undefined);
    return found[0] ?? { chain, status: "error" as const, markets: [] };
  };
  return {
    ...(host.gate ? { requests: host.gate } : {}),
    geocode: (typed) => host.searcher.geocode(typed),
    search: (req, onStep) => host.searcher.search(req, onStep),
    cancel: () => {
      host.searcher.cancel();
      host.finder.cancel();
    },
    findEdeka: (typed) => markets(edeka, typed),
    findRewe: (typed) => markets(rewe, typed),
    setPlace: (change) => host.stores.setPlace(change),
    confirmed: () => {
      try {
        return host.confirmation.load() === true;
      } catch {
        return false;
      }
    },
    confirm: () => {
      try {
        host.confirmation.save(true);
      } catch {
        /* the notice is shown again next time */
      }
    },
    tiles: { version: host.version, fetch: gatedTileFetch(host.fetchTile ?? obsidianTileFetch, host.enabled) },
  };
}
