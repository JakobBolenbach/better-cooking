// What the page "Stores & prices" gets for "Where do you shop?" (issue #330, ADR 0012 D2, D3, D5, D6): the geocoding of the place, the radius search,
// the place written to the Stores note, the notice of the first search and what the map needs for its tiles. An interface, so the page and the
// preview import no Obsidian; the plugin's implementation is src/nearService.ts, the preview has its own stand-in (dev/previewNear.ts).

import type { GeocodeResult, RadiusRequest, RadiusResult } from "./radiusService";
import type { OwnState } from "./nearOwn";
import type { GateView } from "./requestGate";
import type { ChainId } from "./chains/types";
import type { PlaceChange, PlaceField } from "./storesPlace";
import type { TileFetch } from "./tileLoader";

export interface NearApi {
  /** The shared request gate as the pages see it: while a price fetch or another search holds it, the search buttons wait and say why. Unset: never held. */
  readonly requests?: GateView;
  /** The candidates for a typed place (one tap on "Look up place"); nothing is written. */
  geocode(typed: string): Promise<GeocodeResult>;
  /** The radius search; `onStep` names the chain being asked. The stops table is written by the service. */
  search(req: RadiusRequest, onStep: (asking: ChainId) => void): Promise<RadiusResult>;
  /** The cancel button: ends the search; what the other chains found may be kept (`RadiusSearcher.cancelByUser`). */
  cancel(): void;
  /** What this device remembers of the chains with a note on the user's own responsibility (REWE, EDEKA): confirmed here, and ticked or not (src/nearOwn.ts). */
  ownState(): OwnState;
  /** The tick on such a chain was confirmed (`on`) or taken away again: kept on this device, so the question is not asked again. */
  setOwn(id: ChainId, on: boolean): void;
  /** Writes place text, place coordinates, the postcode of the place or the radius into the front matter of the Stores note (only the fields given). */
  setPlace(change: PlaceChange): Promise<{ written: boolean; invalid?: PlaceField }>;
  /** The notice of the first store search was confirmed on this device. */
  confirmed(): boolean;
  confirm(): void;
  /** For the map: the plugin's version (User-Agent of the tile requests) and the transport. */
  tiles: { version: string; fetch: TileFetch };
}
