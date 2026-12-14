// The notes per chain in the prices folder (issue #327, ADR 0012 D1 and D15): which kind of note a text is, and which chain an old note of a
// store belongs to. A note is `none` (empty), `foreign` (no plugin marker: never read as ours, never written or changed), `chain` (marker and the
// header line `format: chain`, exactly that key and that word in every note language) or `old` (marker, no such line: a note per store of the
// beta, to be migrated). The check looks at the header lines themselves and not at the parsed front matter, so a note whose front matter a
// sync merge broke (a doubled key) is still told from the new kind: a damaged note of the new kind is not taken for an old one. Pure, no
// Obsidian. Tested in tests/chainNotes.test.ts.

import { chainOf } from "./chains";
import { linesOf } from "./noteSections";
import { isCatalogText } from "./priceCatalog";
import { frontMatter, readHeader } from "./priceCatalogHeader";
import { catalogBaseName } from "./priceCatalogNames";
import { ownValue } from "./ownKeys";

export type NoteKind = "none" | "foreign" | "chain" | "old";

/** The header lines of a note (between the first two `---` lines, at most 60); empty when it has none. */
function headerOf(text: string): string[] {
  const lines = linesOf(text);
  if (lines[0]?.trim() !== "---") return [];
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  return lines.slice(1, end < 0 ? 60 : Math.min(end, 61));
}

/** The kind of note a text is (see the head). */
export function noteKind(text: string | undefined): NoteKind {
  if (!text?.trim()) return "none";
  if (!isCatalogText(text)) return "foreign";
  return headerOf(text).some((l) => /^format:\s*chain\s*$/.test(l)) ? "chain" : "old";
}

/** The file name of a chain's note (without folder and extension): the chain's display name, cleaned for a file name. */
export const chainNoteBase = (chain: { name: string }): string => catalogBaseName(chain.name);

/** The chain id an old note belongs to: its `chain:` header line, else the chain its file name names; undefined when neither tells. */
export function chainOfOldNote(text: string, basename: string): string | undefined {
  const line = headerOf(text)
    .map((l) => /^chain:\s*"?([a-z0-9][a-z0-9-]{0,31})"?\s*$/.exec(l)?.[1])
    .find(Boolean);
  return chainOf(line)?.id ?? chainOf(basename)?.id ?? chainOf(basename.split(/[\s-]+/)[0])?.id;
}

/** A note of the old kind (marker, no `format: chain`) as the prices folder holds it: its path and text. */
export interface OldNote {
  path: string;
  text: string;
}

/** The base name of a note path (no folder, no extension). */
export const baseOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");

/** The paths the chain note's header lists as left by the migration (D15); none when the header cannot be read. */
export function leftPaths(chainNote: string | undefined): string[] {
  const fm = chainNote ? frontMatter(linesOf(chainNote)) : null;
  return (fm && readHeader(fm.fm)?.header.migratedLeft) || [];
}

/**
 * The chains that still have a note per store (D15): an old note belongs to a chain (`chainOfOldNote`) and is ignored only when that chain's note
 * lists its path as left by the migration. A note whose chain cannot be told blocks no chain (the migration names it). `texts` are the chain
 * notes by chain id.
 */
export function chainsWithOldNotes(
  old: readonly OldNote[],
  texts: Readonly<Record<string, string | undefined>>,
): Set<string> {
  const out = new Set<string>();
  for (const note of old) {
    const id = chainOfOldNote(note.text, baseOf(note.path));
    if (!id || out.has(id)) continue;
    const left = leftPaths(ownValue(texts, id)).map((p) => p.toLowerCase());
    if (!left.includes(note.path.toLowerCase())) out.add(id);
  }
  return out;
}
