// The frame of every write to the Stores note (issue #238, ADR 0012): the text is split into lines, one change is made on them, and the
// text is joined again with the note's own line endings, or left as it was when nothing changed. Shared by src/storesEdit.ts (stores and
// price book) and src/productChoices.ts (product choices), so the rule for an empty line between blocks and for line ends lives in one
// place. Pure, no Obsidian. Tested through tests/storesEdit.test.ts and tests/productChoices.test.ts.

import { withEndings } from "./lineEndings";
import { linesOf } from "./noteSections";
import type { NoteLang } from "./noteFormat";
import { detectNoteLang } from "./storesNote";

/** written; noop (nothing to change, or refused for an invalid value); notFound (the row or store is not in the note any more); clash (a value or name is not what the page saw). */
export type EditReason = "written" | "noop" | "notFound" | "clash";
export interface EditResult {
  text: string;
  reason: EditReason;
}

/**
 * Puts a block of lines before line `at` (an empty line after it), or at the end of the note without `at` (before a trailing line
 * end, which stays); one empty line separates it from the text before. Returns the index of its first line.
 */
export function insertBlock(lines: string[], block: string[], at?: number): number {
  let pos = at ?? lines.length;
  if (at === undefined && lines[pos - 1] === "") pos--;
  const gap = pos > 0 && lines[pos - 1].trim() ? [""] : [];
  lines.splice(pos, 0, ...gap, ...block, ...(at === undefined ? [] : [""]));
  return pos + gap.length;
}

/**
 * Runs one change on the lines of the note. `run` gets the lines and the language the note shows (the device's `lang` only for a note
 * that shows none) and may return a reason when it wrote nothing. The text is returned as it was when nothing changed.
 */
export function editLines(
  text: string,
  lang: NoteLang,
  run: (lines: string[], own: NoteLang) => EditReason | undefined,
): EditResult {
  const lines = linesOf(text);
  const before = lines.join("\n");
  const reason = run(lines, detectNoteLang(lines) ?? lang);
  const next = lines.join("\n");
  if (next === before) return { text, reason: reason ?? "noop" };
  return { text: withEndings(text, next), reason: "written" };
}
