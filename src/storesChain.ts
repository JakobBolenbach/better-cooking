// The lines of a store section that the plugin owns (issue #238, ADR 0012): place, distance, and for a store with fetched prices chain, market,
// region and the link to its prices note. Finding one in a section and setting, changing or removing it, with a new line placed after the
// lines that come before it in this order. The form of a store sets and removes the `- Chain:` line through `setChain`. Pure, no Obsidian.
// Used by src/storesEdit.ts. Tested in tests/storesEdit.test.ts.

import type { NoteLang } from "./noteFormat";
import { sectionEnd } from "./noteSections";
import { FOLDER_NAMES } from "./priceCatalogCells";
import { catalogLink } from "./priceCatalogNames";
import { LABELS, readLabel } from "./storesCells";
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

/**
 * Gives a store a chain (its slug) or takes it away (empty). Taking it away also removes the market and region lines, which mean nothing
 * without it; the prices note and its link stay. A chain that is set gets the `- Prices:` link to its note when it has none (`base` is the
 * name of the note).
 */
export function setChain(lines: string[], start: number, slug: string, base: string, lang: NoteLang): void {
  const label = (k: "chain" | "prices", value: string) => `- ${LABELS[lang][k]}: ${value}`;
  if (!slug) {
    for (const k of ["nextRegion", "region", "market", "chain"] as const) setLine(lines, start, k, undefined);
    return;
  }
  setLine(lines, start, "chain", label("chain", slug));
  if (labelAt(lines, start, "prices") < 0)
    setLine(lines, start, "prices", label("prices", catalogLink(base, FOLDER_NAMES[lang])));
}
