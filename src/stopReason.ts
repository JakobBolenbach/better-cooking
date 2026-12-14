// Why a row of the Stores list has no position, and what helps (issue #633, ADR 0012 D4): one short line under the mark "not on the route". Pure: it takes the
// chain and id of the row and the answers of the last store search (src/searchState.ts) and gives the key of the line, or nothing for a row that has a position.
// Tested in tests/stopReason.test.ts.

import { CHAINS } from "./chains";
import type { Key } from "./i18n";
import type { SearchState } from "./searchState";
import { ownId } from "./stops";

/** Chains whose stores the radius search can place by their own id: all but those without a store list (REWE, EDEKA); Aldi Süd is placed through OpenStreetMap by radius. */
const PLACED_BY_SEARCH: ReadonlySet<string> = new Set(CHAINS.filter((c) => !c.noRadius).map((c) => c.id as string));

export type StopReason = Extract<
  Key,
  "nearReasonNoPosition" | "nearReasonSearchFills" | "nearReasonNoSource" | "nearReasonNotFound"
>;

/**
 * The line for a row without a position, or undefined when it has one or is switched off (`no`: the user chose it, and the search skips it, #625).
 * - no id of the chain (none, or one that is no market id): nothing places it; search again, enter the store anew or remove the row;
 * - an id of a chain the search can place: "search" fills the position in, unless the last search of this place and radius read the chain completely and
 *   found no store in it (`none`): then the id was not found;
 * - an id of a chain the search cannot place (REWE, EDEKA): the chain gives no position, the route goes without the store.
 * A search that found stores of the chain keeps no answer for it, so the "not found" line is only given after a `none`.
 */
export function stopReason(
  stop: { chainId?: string; id?: string; lat?: number; use?: string },
  searches: Readonly<Record<string, SearchState>> = {},
): StopReason | undefined {
  if (stop.lat !== undefined || stop.use === "no") return undefined;
  if (!stop.chainId || !ownId(stop.id, stop.chainId)) return "nearReasonNoPosition";
  if (!PLACED_BY_SEARCH.has(stop.chainId)) return "nearReasonNoSource";
  return searches[stop.chainId] === "none" ? "nearReasonNotFound" : "nearReasonSearchFills";
}
