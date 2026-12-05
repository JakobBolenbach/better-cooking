// The plugin's implementation of `NearApi` (issue #330): the geocoding and the radius search of `RadiusSearcher`, the place written through
// `StoresNotes.setPlace`, the first-run notice kept per device and the tile transport of the map. Nothing here starts by itself: every call
// comes from a tap on the page. A value of the device store that cannot be read or saved never stops anything (the notice is then shown
// again). Tested through tests/nearService.test.ts.

import { edeka } from "./chains/edeka";
import type { StoreFinder } from "./findStoresService";
import type { LocalStore } from "./localStore";
import type { NearApi } from "./nearApi";
import { parseQuery } from "./findStores";
import type { RadiusSearcher } from "./radiusService";
import type { StoresNotes } from "./storesService";
import { obsidianTileFetch } from "./tileTransport";
import type { TileFetch } from "./tileLoader";

export interface NearHost {
  searcher: Pick<RadiusSearcher, "geocode" | "search" | "cancel">;
  /** The search of one chain's markets by postcode or place (EDEKA's block); shares the request gate with the price fetch and the radius search. */
  finder: Pick<StoreFinder, "search" | "cancel">;
  stores: Pick<StoresNotes, "setPlace">;
  confirmation: LocalStore;
  version: string;
  /** Test seam: the transport of the tiles (the plugin's `requestUrl`). */
  fetchTile?: TileFetch;
}

export function nearApi(host: NearHost): NearApi {
  return {
    geocode: (typed) => host.searcher.geocode(typed),
    search: (req, onStep) => host.searcher.search(req, onStep),
    cancel: () => {
      host.searcher.cancel();
      host.finder.cancel();
    },
    findEdeka: async (typed) => {
      const found = await host.finder.search(parseQuery(typed), [edeka], () => undefined);
      return found[0] ?? { chain: edeka, status: "error", markets: [] };
    },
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
    tiles: { version: host.version, fetch: host.fetchTile ?? obsidianTileFetch },
  };
}
