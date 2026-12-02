// Which chains are plan candidates and where each one goes (issue #337, ADR 0012 D8). The one candidate rule: a chain with prices is a candidate when (1) it has a
// used stop with a position within the radius, or (2) it has a stop the user set to `yes` (with or without a position), or (3) its store search could not run,
// failed or was incomplete and the region rule of D5 does not exclude it. A chain whose search ran completely and found no store in the radius is none (unless
// (2)), and a chain whose stops are all `no`, or `auto` outside the radius, is none either. An `auto` stop without a position never makes a chain a candidate
// (src/chainUse.ts `isUsed`). Each chain chooses its stop before the set search: the used stop with the shortest round trip from home, at a tie the stop of the
// price market (D1), stops without a position by table order; a candidate without a position is "not on the route". Whether a search ran completely is not
// kept in the notes yet: `searches` is what the caller knows (`none`: ran completely, found nothing); without it a chain with no stop at all counts as
// "could not run". Pure, no Obsidian. Tested in tests/chainCandidates.test.ts.

import type { LatLng } from "./geo";
import { aldiRegion } from "./chains/aldiRegion";
import { distanceKm } from "./stopGeo";
import type { Stop } from "./stops";

/** `none`: the search read the chain's list completely and found no store in the radius. Any other state, or none given, is "could not run". */
export type SearchState = "none";

/** The postcode in a place text ("50667 Köln"), for the region rule. */
export const postcodeOf = (text: string | undefined): string | undefined =>
  /(?:^|\D)(\d{5})(?!\d)/.exec(text ?? "")?.[1];

/** Does the region rule of D5 rule the chain out for the place: Aldi Nord where the table says Aldi Süd's area and no position is known (a position lets the list decide). */
export function regionExcludes(chainId: string, place: { text?: string; coords?: LatLng }): boolean {
  return chainId === "aldi-nord" && !place.coords && aldiRegion(postcodeOf(place.text)) === "sued";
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
