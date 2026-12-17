// Which rows of the stops table the list "Läden für deine Route" (Stores & prices) shows (#672, ADR 0012 D8, amended 17.12.2026). The note keeps every row; the list hides the rows
// outside the radius of the place behind one line. Shown: a row set to `yes`; a row with a `hand:` id (made by hand or by a tap on the map); a row without coordinates (nobody can say where it is);
// a row inside the radius of the place of the note, whatever its Use; a row set to `no` whose chain the user switched off with it (all rows of the chain are `no`, D8 (b)), read by
// the plan's own function (`switchedOff`, src/chainKeys.ts), so the row that keeps the chain off is not out of sight; and every row while the note has no place. Hidden: a row with
// coordinates outside the radius that is `auto`, or `no` without switching its chain off. The plan is not changed by the list: it still reads every row through `isUsed`
// (src/chainUse.ts, `yes`, or `auto` inside the radius, with the same `inRadius`), so a hidden `auto` row was never used; a chain switched off stays off (and its row shown); hand
// prices whose Store cell names a hidden store count as before (D8). Pure, no Obsidian. Tested in tests/storeScope.test.ts.

import { inRadius, stopChainId } from "./chainUse";
import { switchedOff, type ChainKeyer } from "./chainKeys";
import { isHandId, type Stop } from "./stops";
import type { Place } from "./storesPlace";

/** Is the row shown in the list without opening the hidden ones: see the head. */
export function isShown(stop: Stop, place: Pick<Place, "coords" | "radius">, keyer: ChainKeyer): boolean {
  if (stop.use === "yes" || isHandId(stop.id)) return true;
  if (stop.lat === undefined || stop.lng === undefined || !place.coords) return true;
  if (inRadius(stop, place)) return true;
  const chain = stopChainId(stop);
  return stop.use === "no" && chain !== undefined && switchedOff(keyer, chain);
}
