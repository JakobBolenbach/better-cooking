// Why a row of the Stores list has no position, and what helps (issue #633, ADR 0012 D4): one short line under the mark "not on the route". Pure: it takes the
// chain, id and use of the row and what the device kept of the last store search, and gives the key of the line, or nothing. What the radius search fills is not
// modelled here but asked of `searchFill` (src/radiusOwn.ts, tested against the merge); what it looked for and did not find is what the search recorded
// (`notFound`, src/searchState.ts). Where this is not sure, it says less. Tested in tests/stopReason.test.ts.

import { CHAINS } from "./chains";
import type { Key } from "./i18n";
import { searchFill } from "./radiusOwn";
import { ownValue } from "./ownKeys";
import { ownId, type Stop } from "./stops";

export type StopReason = Extract<
  Key,
  | "nearReasonWholeChain"
  | "nearReasonNoIdAuto"
  | "nearReasonNoIdMarket"
  | "nearReasonNoIdPick"
  | "nearReasonNeedPlace"
  | "nearReasonNeedPlaceInside"
  | "nearReasonNoPosition"
  | "nearReasonPickAgain"
  | "nearReasonOsmChain"
  | "nearReasonNotFound"
  | "nearReasonSearchFills"
  | "nearReasonSearchFillsInside"
>;

/**
 * The line for a row without a position, or undefined when it has one, is switched off (`no`: the user chose it and the search skips it, #625) or nothing
 * true and useful can be said.
 * - no id: on `auto` it counts only as `yes`; on `yes` a national chain (Aldi) is meant as a whole and the trip is not counted, a chain that needs a market gets no prices (the search adds stores with a number; REWE and EDEKA are picked in their block);
 * - an id that is no own market id (`hand:`, `osm:`): enter the store again or remove the row;
 * - an id of a chain without a store list (REWE, EDEKA): the block of the chain picks a market again, after the row is removed;
 * - an id of Aldi Süd: the search lists its stores through OpenStreetMap as rows of their own and never fills this one;
 * - the last search looked for the id and the chain's list does not hold it: not found;
 * - else the search fills it (always, or only for a store inside the radius).
 */
export function stopReason(
  stop: Pick<Stop, "chainId" | "id" | "use" | "lat" | "address">,
  kept: { notFound?: Readonly<Record<string, readonly string[]>>; placeKnown?: boolean } = {},
): StopReason | undefined {
  if (stop.lat !== undefined || stop.use === "no" || !stop.chainId) return undefined;
  const chain = CHAINS.find((c) => c.id === stop.chainId);
  if (!stop.id) {
    if (stop.use === "auto") return "nearReasonNoIdAuto";
    if (!chain) return undefined;
    // A chain that needs a market gets no prices from a row without a number; only a national chain (Aldi) is meant as a whole.
    if (!chain.needsMarket) return "nearReasonWholeChain";
    return chain.noRadius ? "nearReasonNoIdPick" : "nearReasonNoIdMarket";
  }
  if (!ownId(stop.id, stop.chainId)) return "nearReasonNoPosition";
  if (chain?.noRadius) return "nearReasonPickAgain";
  const gone: unknown = kept.notFound ? ownValue(kept.notFound, stop.chainId) : undefined;
  if (Array.isArray(gone) && gone.includes(stop.id)) return "nearReasonNotFound";
  const fill = searchFill(stop);
  // Without a place the search cannot run: setting it comes first, under the same condition as the line with a place.
  if (fill === "always") return kept.placeKnown === false ? "nearReasonNeedPlace" : "nearReasonSearchFills";
  if (fill === "inside") return kept.placeKnown === false ? "nearReasonNeedPlaceInside" : "nearReasonSearchFillsInside";
  return chain?.id === "aldi-sued" ? "nearReasonOsmChain" : undefined;
}
