// The plugin's implementation of `NearApi` (issue #330): the geocoding and the radius search of `RadiusSearcher`, the place written through
// `StoresNotes.setPlace`, the first-run notice kept per device and the tile transport of the map. Nothing here starts by itself: every call
// comes from a tap on the page. A value of the device store that cannot be read or saved never stops anything (the notice is then shown
// again). Tested through tests/nearService.test.ts.

import type { LocalStore } from "./localStore";
import type { NearApi } from "./nearApi";
import { storedOwn, withOwn } from "./nearOwn";
import type { GateView } from "./requestGate";
import type { RadiusSearcher } from "./radiusService";
import type { StoresNotes } from "./storesService";
import { obsidianTileFetch } from "./tileTransport";
import { gatedTileFetch } from "./priceSwitch";
import type { TileFetch } from "./tileLoader";

export interface NearHost {
  searcher: Pick<RadiusSearcher, "geocode" | "search" | "cancelByUser">;
  stores: Pick<StoresNotes, "setPlace">;
  /** The request gate shared with the price fetch (`NearApi.requests`). */
  gate?: GateView;
  confirmation: LocalStore;
  /** The chains with a note on own responsibility (REWE, EDEKA) whose tick was confirmed (a JSON object, chain id to ticked). Unset: never kept, the question comes every time. */
  ownChains?: LocalStore;
  /** The price comparison is on (ADR 0020, `priceComparisonOn`): while it is not, the map's tiles are not asked for either. */
  enabled: () => boolean;
  version: string;
  /** Test seam: the transport of the tiles (the plugin's `requestUrl`). */
  fetchTile?: TileFetch;
}

export function nearApi(host: NearHost): NearApi {
  return {
    ...(host.gate ? { requests: host.gate } : {}),
    geocode: (typed) => host.searcher.geocode(typed),
    search: (req, onStep) => host.searcher.search(req, onStep),
    cancel: () => host.searcher.cancelByUser(),
    ownState: () => {
      try {
        return storedOwn(host.ownChains?.load());
      } catch {
        return {};
      }
    },
    setOwn: (id, on) => {
      try {
        host.ownChains?.save(withOwn(storedOwn(host.ownChains.load()), id, on));
      } catch {
        /* the question is asked again next time */
      }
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
    tiles: { version: host.version, fetch: gatedTileFetch(host.fetchTile ?? obsidianTileFetch, host.enabled) },
  };
}
