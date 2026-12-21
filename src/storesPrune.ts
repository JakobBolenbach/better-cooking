// Rows of earlier places that the Stores note does not need (#689, ADR 0012 D4 and D8, amended 21.12.2026). Every store search appends its hits as rows with Use `auto`; a row
// that is `auto`, lies outside the radius of the note's place and carries nothing of the user is of no use: the plan never uses it (`isUsed`), nobody set it. Those rows go when the
// user changes the place or the radius and when a store search the user started finishes (never on reading). What counts as the user's, so that the row stays:
//  - not in the list `stops-search`: a search did not add it (a row of the user's, also one a search later filled in with coordinates, ADR 0012 D4);
//  - Use `yes` or `no` (a choice);
//  - an id made by hand (`hand:`, a store added by address or by a tap on the map);
//  - no coordinates (kinds (a) and (b) of D4: nobody can say they lie outside; a migrated or "add chain anyway" row);
//  - a price row of the Stores note, a product choice or a "buy here" pin whose Store cell names the store (its folded name, not a chain's name: a chain-level cell keeps no row);
//  - a store section of the note with the store's name (its place, distance, tips and text are the user's).
// Without a place with coordinates nothing is removed. Pure, no Obsidian. Tested in tests/storesPrune.test.ts.

import { chainOf } from "./chains";
import { inRadius } from "./chainUse";
import { parseItemPins } from "./itemStorePins";
import { fenced, linesOf } from "./noteSections";
import { parseProductChoices } from "./productChoices";
import { foldName } from "./shopPrices";
import { cleanStoreName } from "./shopping";
import { idKey, isHandId, readStopsLines, type StopRow } from "./stops";
import { readSearchIds } from "./stopsSearchIds";
import { parseStoresNote, storeSections } from "./storesNote";
import { frontMatterOf, type Place } from "./storesPlace";

type Where = Pick<Place, "coords" | "radius">;

const nameKey = (name: string): string => foldName(cleanStoreName(name));

/** The folded names of the stores the user's lines name: price rows, product choices, pins and store sections. A name that is a chain's own name names the chain, not a store, and is left out. */
function namedStores(text: string): Set<string> {
  const lines = linesOf(text);
  const names: string[] = [
    ...parseStoresNote(text).prices.map((p) => p.fields.store),
    ...parseProductChoices(text).map((c) => c.store),
    ...parseItemPins(text).map((p) => p.store),
    ...storeSections(lines, fenced(lines)).map((s) => s.name),
  ];
  return new Set(names.filter((n) => !chainOf(n)).map(nameKey));
}

/** Is the row one a search added (`wrote`: the ids of `stops-search`) and left behind and the user never touched, outside the radius of the place (see the head)? */
function leftover(r: StopRow, place: Where, named: ReadonlySet<string>, wrote: ReadonlySet<string>): boolean {
  const s = r.stop;
  if (s.use !== "auto" || s.lat === undefined || s.lng === undefined || !s.id || isHandId(s.id)) return false;
  if (!wrote.has(idKey(s.chainId, s.id))) return false;
  if (!place.coords || inRadius(s, place)) return false;
  return !named.has(nameKey(s.name));
}

/** The rows of the stops table that go for this place: `auto`, with coordinates outside the radius, nothing of the user on them. Empty without a place. */
export function farRows(text: string, place: Where): StopRow[] {
  if (!place.coords) return [];
  const rows = readStopsLines(linesOf(text)).rows;
  if (!rows.length) return [];
  const named = namedStores(text);
  const wrote = new Set(readSearchIds(frontMatterOf(linesOf(text))));
  return rows.filter((r) => leftover(r, place, named, wrote));
}
