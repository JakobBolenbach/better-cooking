// Rows of earlier places that the Stores note does not need (#689, ADR 0012 D4 and D8, amended 21.12.2026). Every store search appends its hits as rows with Use `auto`; a row
// that is `auto`, lies outside the radius of the note's place and carries nothing of the user is of no use: the plan never uses it (`isUsed`), nobody set it. Those rows go when the
// user changes the place (a change of the radius alone removes nothing) and when a store search the user started finishes (never on reading). Leading rule: removing rows never changes which stores the plan uses.
// A row goes only if all of these hold:
//  - Use is `auto`, it has coordinates and an id that is no `hand:` id, and the place has coordinates (without them nothing goes);
//  - the id is in the front matter list `stops-search`: a search added it (a row of the user's that a search later filled in is not in the list);
//  - it lies outside the radius (`inRadius`, the plan's measure);
//  - no cell of its row beyond the known columns is filled (the user's own column);
//  - no price row of the Stores note, product choice or "buy here" pin names the store in its Store cell, and no store section has its name (a cell with a chain's own name names the chain, not a store);
//  - the chain keeps its standing for the plan (`keepsChain`): it is not left without any row while the note names the chain itself (a chain-level price row, product choice, pin or
//    section would turn it into a candidate once its rows are gone), and it is not left with only `no` rows (that would switch the chain off, D8 (b)). Such rows stay, all of them.
// Known gap: a name or address of a search row that the user edited by hand cannot be told from the search's own text; such a row goes like the others.
// Pure, no Obsidian. Tested in tests/storesPrune.test.ts and tests/pruneInvariant.test.ts.

import { chainOf } from "./chains";
import { inRadius, stopChainId } from "./chainUse";
import { parseItemPins } from "./itemStorePins";
import { fenced, linesOf } from "./noteSections";
import { parseProductChoices } from "./productChoices";
import { foldName } from "./shopPrices";
import { cleanStoreName } from "./shopping";
import { splitRow } from "./storesCells";
import { idKey, isHandId, locateStops, readStopsLines, type StopRow, type StopsTable } from "./stops";
import { planStops } from "./stopsPlan";
import { readSearchIds } from "./stopsSearchIds";
import { parseStoresNote, storeSections } from "./storesNote";
import { frontMatterOf, type Place } from "./storesPlace";

type Where = Pick<Place, "coords" | "radius">;

/** What the plugin does with a row outside the radius: `gone` (removed at the next action), `user` (carries something the user set), `kept` (stays for another reason). */
export type FarKind = "gone" | "user" | "kept";

const nameKey = (name: string): string => foldName(cleanStoreName(name));
export const rowKey = (r: Pick<StopRow, "raw" | "nth">): string => `${r.nth}\n${r.raw}`;

interface Named {
  /** Folded names of stores the user's lines name. */
  stores: Set<string>;
  /** Built chains the user's lines name by the chain's own name. */
  chains: Set<string>;
}

/** What price rows, product choices, pins and store sections name: stores by name, and chains by their own name. */
function namedBy(text: string): Named {
  const lines = linesOf(text);
  const cells: string[] = [
    ...parseStoresNote(text).prices.map((p) => p.fields.store),
    ...parseProductChoices(text).map((c) => c.store),
    ...parseItemPins(text).map((p) => p.store),
    ...storeSections(lines, fenced(lines)).map((s) => s.name),
  ];
  const out: Named = { stores: new Set(), chains: new Set() };
  for (const n of cells) {
    const built = chainOf(n);
    if (built) out.chains.add(built.id);
    else out.stores.add(nameKey(n));
  }
  return out;
}

/** Is a cell filled that no known column holds: a column of the user's own. */
function ownCell(raw: string, table: StopsTable | undefined): boolean {
  if (!table) return false;
  const known = new Set(Object.values(table.cols));
  return splitRow(raw).some((c, n) => !known.has(n) && c.trim() !== "");
}

/** Rows of the stops table by what they are outside the radius; rows inside, without place or without coordinates are not listed. */
export function farKinds(text: string, place: Where): Map<string, FarKind> {
  const out = new Map<string, FarKind>();
  const lines = linesOf(text);
  const rows = readStopsLines(lines).rows;
  if (!place.coords || !rows.length) return out;
  const table = locateStops(lines, fenced(lines)).table;
  const named = namedBy(text);
  const wrote = new Set(readSearchIds(frontMatterOf(lines)));
  const far = rows.filter((r) => {
    const s = r.stop;
    return s.lat !== undefined && s.lng !== undefined && !inRadius(s, place);
  });
  for (const r of far) {
    const s = r.stop;
    const user = s.use !== "auto" || isHandId(s.id) || ownCell(r.raw, table) || named.stores.has(nameKey(s.name));
    out.set(rowKey(r), user ? "user" : s.id && wrote.has(idKey(s.chainId, s.id)) ? "gone" : "kept");
  }
  // The chain keeps its standing: look at what is left of it once the rows that would go are gone.
  const goneRows = far.filter((r) => out.get(rowKey(r)) === "gone");
  const legacy = planStops(text)
    .stops.filter((p) => p.source === "legacy")
    .map((p) => p.stop);
  const all = [...rows.filter((r) => !goneRows.includes(r)).map((r) => r.stop), ...legacy];
  const chains = new Set(goneRows.map((r) => stopChainId(r.stop) ?? ""));
  for (const id of chains) {
    const mine = (s: { chain: string; chainId?: string }): boolean => (stopChainId(s) ?? "") === id;
    const left = all.filter(mine);
    const bare = left.length === 0 && named.chains.has(id);
    const off = left.length > 0 && left.every((s) => s.use === "no");
    if (bare || off) for (const r of goneRows) if (mine(r.stop)) out.set(rowKey(r), "kept");
  }
  return out;
}

/** The rows of the stops table that go for this place (see the head). Empty without a place. */
export function farRows(text: string, place: Where): StopRow[] {
  const kinds = farKinds(text, place);
  if (![...kinds.values()].includes("gone")) return [];
  return readStopsLines(linesOf(text)).rows.filter((r) => kinds.get(rowKey(r)) === "gone");
}
