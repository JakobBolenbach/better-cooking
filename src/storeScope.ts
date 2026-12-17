// Which stores of the Stores note the list "Läden in der Nähe" shows (#672, ADR 0012 D8, amended 17.12.2026). The note keeps every row (own prices and product choices
// stay); the list shows the stores that matter now: those inside the radius of the place of the note, and the ones the user cares for whatever the place. Shown, always:
// a row set to `yes` (the "star": the user's own choice), a row with a `hand:` id (made by hand or by a tap on the map), a row without coordinates (nobody can say where it
// is), a row that an item is pinned to by hand ("hier kaufen", #659), and every row while the note has no place (nothing to measure from). A row of an earlier place (`auto` or
// `no`, coordinates outside the radius) is hidden. The plan uses a stop only when `isUsed` (src/chainUse.ts) says so (`yes`, or `auto` inside the
// radius); every such stop is shown (the same distance and radius, a test runs both over the same rows), so a hidden store never reaches the plan, not even for its prices. Pure, no Obsidian. Tested in tests/storeScope.test.ts.

import { chainOf } from "./chains";
import type { ChainKeyer } from "./chainKeys";
import { foldName } from "./shopPrices";
import { distanceKm, type LatLng } from "./stopGeo";
import type { Stop } from "./stops";

/** The part of the note's place the rule needs. */
export interface ScopePlace {
  coords?: LatLng;
  radius: number;
}

const hasPoint = (s: Stop): s is Stop & { lat: number; lng: number } => s.lat !== undefined && s.lng !== undefined;

/** The stop's chain id as the planner reads it (a built chain by its id, else the text of the note). */
const chainIdOf = (s: Stop): string | undefined => (chainOf(s.chainId ?? "") ?? chainOf(s.chain))?.id ?? s.chainId;

/** Is the stop shown without a pin: see the head. */
export function isShown(stop: Stop, place: ScopePlace): boolean {
  if (stop.use === "yes" || stop.id?.startsWith("hand:")) return true;
  if (!hasPoint(stop) || !place.coords) return true;
  return distanceKm(place.coords, stop) <= place.radius;
}

/**
 * The stops that stay shown only because an item is pinned to their store by hand (#659). A pin names a stop, a store or a chain; it keeps at most one stop of its chain
 * (the nearest one whose name is the pin's, a chain's pin the stop named like the chain) and none when the chain has a stop shown by the other rules whose name fits.
 */
export function pinnedStops(
  stops: readonly Stop[],
  pins: readonly { store: string }[],
  keyer: ChainKeyer,
  place: ScopePlace,
): Set<Stop> {
  const out = new Set<Stop>();
  for (const pin of pins) {
    const ref = keyer.refOf(pin.store);
    const named = foldName(pin.store);
    const fits = stops.filter(
      (s) => (!ref || chainIdOf(s) === ref.id) && (foldName(s.name) === named || foldName(s.name || s.chain) === named),
    );
    if (fits.length === 0 || fits.some((s) => isShown(s, place))) continue;
    const far = (s: Stop): number => (hasPoint(s) && place.coords ? distanceKm(place.coords, s) : Infinity);
    out.add(fits.reduce((best, s) => (far(s) < far(best) ? s : best)));
  }
  return out;
}

/** The stops the list shows: the shown ones by the rule and the pinned ones (`pinned` from `pinnedStops`). */
export const shownStop = (stop: Stop, place: ScopePlace, pinned: ReadonlySet<Stop>): boolean =>
  isShown(stop, place) || pinned.has(stop);
