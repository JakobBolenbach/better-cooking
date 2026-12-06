// What the page "Stores & prices" gets for "Where do you shop?" (issue #330, ADR 0012 D2, D3, D5, D6): the geocoding of the place, the radius search,
// the place written to the Stores note, the notice of the first search and what the map needs for its tiles. An interface, so the page and the
// preview import no Obsidian; the plugin's implementation is src/nearService.ts, the preview has its own stand-in (dev/previewNear.ts).

import type { ChainSearch } from "./findStores";
import type { GeocodeResult, RadiusRequest, RadiusResult } from "./radiusService";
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
  cancel(): void;
  /**
   * EDEKA's markets for a typed postcode or place: one request to the market search of www.edeka.de, on the tap of the button of the EDEKA block
   * (ADR 0012 "Amended 05.12.2026"). Nothing is written; the market the user picks is added by the Stores note's edit `addFoundStore`.
   */
  findEdeka(typed: string): Promise<ChainSearch>;
  /**
   * REWE's pickup markets for a typed postcode: one request to the market selection of www.rewe.de, on the tap of the button of the REWE block (ADR 0018). Nothing is
   * written; the market the user picks is added by the Stores note's edit `addFoundStore`. A text without a postcode sends nothing (status `ambiguous`).
   */
  findRewe(typed: string): Promise<ChainSearch>;
  /** REWE is offered on this device (desktop only until the cookie check has passed on a phone, ADR 0018 choice 7): on a phone the REWE block says so and offers no search. */
  reweOffered(): boolean;
  /** Writes place text, place coordinates or radius into the front matter of the Stores note (only the fields given). */
  setPlace(change: PlaceChange): Promise<{ written: boolean; invalid?: PlaceField }>;
  /** The notice of the first store search was confirmed on this device. */
  confirmed(): boolean;
  confirm(): void;
  /** For the map: the plugin's version (User-Agent of the tile requests) and the transport. */
  tiles: { version: string; fetch: TileFetch };
}
