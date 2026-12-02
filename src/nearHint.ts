// The minimum input of the shopping plan (issue #330, ADR 0012 owner input 6): without a place, without a used stop and without a store the user
// prices by hand, the plan has nothing to work from. The pages ask for "your place or a store" in that case. A pure check over the text of the
// Stores note; it reads, it never writes. Tested in tests/nearHint.test.ts.

import { linesOf } from "./noteSections";
import { parseStoresNote } from "./storesNote";
import { frontMatterOf, readPlace, type Place } from "./storesPlace";
import { planStops } from "./stopsPlan";

/** The place of a Stores note's text: text, coordinates and radius from its front matter (the defaults without a note). */
export const placeOfText = (text: string): Place => readPlace(frontMatterOf(linesOf(text)));

/**
 * True when the plan has no way to know where to shop: no place with coordinates, no stop of the stops table or of a store section with a
 * chain that is not switched off (`Use` no), and no store without a chain (one the user prices by hand, also one named only in the price book).
 */
export function needsInput(text: string): boolean {
  if (placeOfText(text).coords) return false;
  if (planStops(text).stops.some((s) => s.stop.use !== "no")) return false;
  return !parseStoresNote(text).stores.some((s) => !s.chain && !s.market);
}
