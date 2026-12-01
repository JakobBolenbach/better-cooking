// The note with another import state and error line (split off src/improve.ts). It depends only on leaf modules, so
// the note builder (src/recipeNote.ts, through src/assumptionWrite.ts) and src/improve.ts can both use it without an
// import cycle. Pure, tested through tests/improve.test.ts.
import { importValue, keyFor, type ImportState, type NoteFormat } from "./noteFormat";
import { joinNote, setValue, splitNote } from "./noteText";
import { readFrontmatter } from "./parse";
import { yaml } from "./yamlValue";

/** The note with another import state and error line (same line ending), or null if it has no frontmatter. */
export function withImportState(text: string, format: NoteFormat, state: ImportState, error?: string): string | null {
  const { fm, head, sections } = splitNote(text);
  if (!fm) return null;
  const parsed = readFrontmatter(text).fm;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const out = setValue(fm, keyFor(parsed, format.fields, "importState"), importValue(format, state));
  const errorKey = keyFor(parsed, format.fields, "importError");
  const lines = error ? setValue(out, errorKey, yaml(error)) : errorKey in parsed ? setValue(out, errorKey, '""') : out;
  return joinNote(lines, head, sections, eol);
}
