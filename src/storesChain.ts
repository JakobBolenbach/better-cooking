// The lines of a store section that the plugin owns (issue #238, ADR 0012): place and distance. A section of the beta may also hold chain, market,
// region and prices-link lines; they are read (until the migration, src/migrateStores.ts) and never written any more (issue #327, ADR 0012 D1).
// Finding one in a section and setting, changing or removing it, with a new line placed after the lines that come before it in this order.
// Pure, no Obsidian. Used by src/storesEdit.ts. Tested in tests/storesEdit.test.ts.

import { sectionEnd } from "./noteSections";
import { readLabel } from "./storesCells";
import { fenced } from "./storesNote";

export type OwnedKind = "place" | "distance" | "chain" | "market" | "region" | "nextRegion" | "prices";

/** The order of the owned lines in a section. */
const ORDER: readonly OwnedKind[] = ["place", "distance", "chain", "market", "region", "nextRegion", "prices"];

/** The form `readLabel` accepts for a chain line: the chain's slug. */
export const CHAIN_SLUG = /^[a-z0-9][a-z0-9-]{0,31}$/;

/** Index of the first line of a kind in a section, outside code; -1 if there is none. */
export function labelAt(lines: string[], start: number, kind: OwnedKind): number {
  const skip = fenced(lines);
  const end = sectionEnd(lines, start);
  return lines.findIndex((l, i) => i > start && i <= end && !skip[i] && readLabel(l)?.kind === kind);
}

/** Sets, changes or removes (`text` undefined) the first owned line of a kind in a section; a new line follows the lines that come before it. */
export function setLine(lines: string[], start: number, kind: OwnedKind, text: string | undefined): void {
  const at = labelAt(lines, start, kind);
  if (at >= 0) {
    if (text === undefined) lines.splice(at, 1);
    else lines[at] = text;
    return;
  }
  if (text === undefined) return;
  const before = ORDER.slice(0, ORDER.indexOf(kind))
    .map((k) => labelAt(lines, start, k))
    .filter((i) => i >= 0);
  lines.splice(Math.max(start, ...before) + 1, 0, text);
}
