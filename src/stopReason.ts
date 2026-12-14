// Why a row of the Stores list has no position, and what helps (issue #633, ADR 0012 D4): one short line under the mark "not on the route". Pure: it takes the
// chain, id and use of the row and what the device kept of the last store search, and gives the key of the line, or nothing. What the radius search fills is not
// modelled here but asked of `searchFill` (src/radiusOwn.ts, tested against the merge); what it looked for and did not find is what the search recorded
// (`notFound`, src/searchState.ts). Where this is not sure, it says less. Tested in tests/stopReason.test.ts.

import { CHAINS } from "./chains";
import type { Key } from "./i18n";
import { searchFill } from "./radiusOwn";
import { ownId, type Stop } from "./stops";

/** The ids a record holds for a chain: an own property only (a chain text of the note may be `constructor`), and only a list. */
function idsOf(rec: Readonly<Record<string, readonly string[]>> | undefined, chain: string): readonly string[] {
  const list: unknown = rec && Object.prototype.hasOwnProperty.call(rec, chain) ? rec[chain] : undefined;
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
}

export type StopReason = Extract<
  Key,
  | "nearReasonWholeChain"
  | "nearReasonNoIdAuto"
  | "nearReasonNeedPlace"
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
 * - no id: a row for the whole chain (on purpose: "add chain anyway", a migrated name); the trip is not counted, and an `auto` row counts only as `yes`;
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
  if (!stop.id) return stop.use === "auto" ? "nearReasonNoIdAuto" : "nearReasonWholeChain";
  if (!ownId(stop.id, stop.chainId)) return "nearReasonNoPosition";
  const chain = CHAINS.find((c) => c.id === stop.chainId);
  if (chain?.noRadius) return "nearReasonPickAgain";
  if (idsOf(kept.notFound, stop.chainId).includes(stop.id)) return "nearReasonNotFound";
  const fill = searchFill(stop);
  // Without a place the search cannot run: setting it comes first.
  if (fill !== "never" && kept.placeKnown === false) return "nearReasonNeedPlace";
  if (fill === "always") return "nearReasonSearchFills";
  if (fill === "inside") return "nearReasonSearchFillsInside";
  return chain?.id === "aldi-sued" ? "nearReasonOsmChain" : undefined;
}
