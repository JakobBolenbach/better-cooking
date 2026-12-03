// Which chains are plan candidates and where each one goes (issue #337, ADR 0012 D8). The one candidate rule: a chain with prices is a candidate when (1) it has a
// used stop with a position within the radius, or (2) it has a stop the user set to `yes` (with or without a position), or (3) its store search could not run,
// failed or was incomplete and the region rule of D5 does not exclude it. A chain whose search ran completely and found no store in the radius is none (unless
// (2)), and a chain whose stops are all `no` is none (so is one with `auto` stops all outside the radius, unless (3)). An `auto` stop without a position never makes a chain a candidate
// (src/chainUse.ts `isUsed`). Each chain chooses its stop before the set search: the used stop with the shortest round trip from home, at a tie the stop of the
// price market (D1), stops without a position by table order; a candidate without a position is "not on the route". Rule (3) reads the stored answer of the
// last search (src/searchState.ts: `none` ran completely and found nothing, `failed` could not run, failed or was incomplete); without an answer a chain
// with no stop is none, except Aldi Süd (found only through OpenStreetMap, best effort). A chain that needs no market (Aldi Nord, Aldi Süd) is a candidate by
// rule (3) with or without a note and is a fetch target too, for its offers only (they are chain-wide, nothing personal is sent); its regular prices need a used stop (rule (1) or (2)), as the product paths show list items: src/chainUse.ts `wide`. A chain that needs a market
// cannot be fetched without one, so there rule (3) also needs a note of a fetch of the chain proper that is not older than 14 days (an Engineer choice, D8),
// never one of the reference fetch alone. Never a chain the user switched off (all its stops are `no`).
// Pure, no Obsidian. Tested in tests/chainCandidates.test.ts.

import type { LatLng } from "./geo";
import { aldiRegion } from "./chains/aldiRegion";
import { distanceKm } from "./stopGeo";
import type { Stop } from "./stops";
import type { ChainSource } from "./chains/types";
import type { SearchState } from "./searchState";

export type { SearchState } from "./searchState";

/** The postcode in a place text ("50667 Köln"), for the region rule. */
export const postcodeOf = (text: string | undefined): string | undefined =>
  /(?:^|\D)(\d{5})(?!\d)/.exec(text ?? "")?.[1];

/** Does the region rule of D5 rule the chain out for the place: Aldi Nord where the table says Aldi Süd's area and no position is known (a position lets the list decide). */
export function regionExcludes(chainId: string, place: { text?: string; coords?: LatLng }): boolean {
  return chainId === "aldi-nord" && !place.coords && aldiRegion(postcodeOf(place.text)) === "sued";
}

/**
 * Rule (3) for a chain that needs no market: its offers are chain-wide, so it is a candidate (and a fetch target for the offers) without a note and without a stop when the
 * region rule does not exclude it and its search could not run (`failed`: the user ticked the chain in the search, which found no store or was incomplete; Aldi Süd, found
 * only through OpenStreetMap, is always incomplete). A search that ran completely and found nothing (`none`) drops it. Aldi Süd with no stored answer at all (another
 * place or radius, a device that never searched) stays while a note of a fetch of the chain proper (`note`, not the reference fetch's) exists: the user fetched it before.
 * A chain that needs a market is never one: it cannot be fetched without a stop. Without the minimum input (`input`: a place or a stop, src/nearHint.ts `needsInput`)
 * there is nothing to be a candidate for yet.
 */
export function chainWide(
  chain: ChainSource,
  state: SearchState | undefined,
  place: { text?: string; coords?: LatLng },
  input: boolean,
  note: boolean,
): boolean {
  if (!input || chain.needsMarket || regionExcludes(chain.id, place)) return false;
  return state === "failed" || (state === undefined && chain.id === "aldi-sued" && note);
}

const hasPosition = (s: Stop): s is Stop & { lat: number; lng: number } => s.lat !== undefined && s.lng !== undefined;

/**
 * The stop a chain drives to among its used stops: the nearest to home with a position (a tie within 10 m goes to the price market `market`, then the
 * table order); without a position anywhere the first one, which is then not on the route. Without a home the table order decides.
 */
export function chooseStop(used: readonly Stop[], home: LatLng | undefined, market?: string): Stop | undefined {
  const placed = used.filter(hasPosition);
  if (placed.length === 0) return used[0];
  if (!home) return placed[0];
  const far = (s: Stop & { lat: number; lng: number }): number => distanceKm(home, { lat: s.lat, lng: s.lng });
  let best = placed[0];
  for (const s of placed.slice(1)) {
    const d = far(s) - far(best);
    if (d < -0.01 || (Math.abs(d) <= 0.01 && !!market && s.id === market && best.id !== market)) best = s;
  }
  return best;
}
