// The text edits of the assumption part (ADR 0011): bring a note's import state and reason line in line with its
// markers, and the confirmation write. Only the plugin's own sentence and `teilweise`/`fertig` are touched, "offen"
// never, other reasons stay. Pure, tested in tests/assumptionWrite.test.ts. The rules are in src/assumptionState.ts;
// the writers (merge, close, editor save, arrival of a processor note, the recipe page) call these.
import {
  CONFIRM_FIELDS,
  assumptionInfo,
  assumptionResult,
  confirmationFieldValue,
  dropForeignConfirmation,
} from "./assumptionState";
import { withImportState } from "./importStateText";
import { importStateFrom, readField, type ImportState, type NoteFormat } from "./noteFormat";
import { joinNote, setValue, splitNote } from "./noteText";
import { readFrontmatter } from "./parse";

const STATES: readonly ImportState[] = ["offen", "fertig", "teilweise", "fehler"];

/** The state and reason line a note has now, and what its assumption part makes of them. */
function settled(text: string, format: NoteFormat) {
  const fm = readFrontmatter(text).fm;
  const given = importStateFrom(readField(fm, format.fields, "importState"));
  // An unknown state is left alone like a missing one.
  const state = STATES.find((x) => x === given);
  const raw = readField(fm, format.fields, "importError");
  const error = typeof raw === "string" ? raw : "";
  const info = assumptionInfo(text, format);
  return { state, error, info, result: assumptionResult(state, error, info) };
}

/** The note with its import state and reason line as the assumption rule gives them; the text itself if nothing changes. */
export function withAssumptionPart(text: string, format: NoteFormat): string {
  const { state, error, result } = settled(text, format);
  if (result.state === state && result.error === error) return text;
  return result.state ? (withImportState(text, format, result.state, result.error) ?? text) : text;
}

/**
 * A note from a processor arrives: a confirmation or fingerprint it carries is dropped (the plugin trusts them only
 * if it wrote them itself), then the assumption part is applied.
 */
export const arrivedNote = (text: string, format: NoteFormat): string =>
  withAssumptionPart(dropForeignConfirmation(text, format.fields.importHash), format);

/** Does the note offer the confirmation, and are other reasons left that keep it partial? */
export function confirmOffer(text: string, format: NoteFormat): { pending: boolean; othersRemain: boolean } {
  const { state, error, info } = settled(text, format);
  const after = assumptionResult(state, error, { ...info, pending: false });
  return { pending: info.pending, othersRemain: after.state !== undefined && after.state !== "fertig" };
}

/**
 * The note with the assumptions confirmed: the field in the note's own language (or the name it already uses) gets the
 * steps hash of the current text, then state and reason line follow the rule. Null if there is nothing to confirm, the
 * note is running ("offen") or has no frontmatter.
 */
export function confirmAssumptions(text: string, format: NoteFormat): string | null {
  const info = assumptionInfo(text, format);
  const note = splitNote(text);
  if (!info.pending || !note.fm || settled(text, format).state === "offen") return null;
  const fm = readFrontmatter(text).fm;
  const used = [CONFIRM_FIELDS.de, CONFIRM_FIELDS.en].find((k) => k in fm);
  const key = used ?? CONFIRM_FIELDS[format.lang];
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = setValue(note.fm, key, confirmationFieldValue(text, format));
  const next = withAssumptionPart(joinNote(lines, note.head, note.sections, eol), format);
  return assumptionInfo(next, format).confirmed ? next : null;
}
