// The text edits of the assumption part (ADR 0011): bring a note's import state and reason line in line with its
// markers, and the confirmation write. Only the plugin's own sentence and `teilweise`/`fertig` are touched, "offen"
// never, other reasons stay. Pure, tested in tests/assumptionWrite.test.ts. The rules are in src/assumptionState.ts;
// the writers (merge, close, editor save, confirmation) call these, the view shows the same rule without writing.
import {
  CONFIRM_FIELDS,
  assumptionInfo,
  assumptionResult,
  confirmationFieldValue,
  dropForeignConfirmation,
} from "./assumptionState";
import { withImportState } from "./importStateText";
import { importStateFrom, readField, type ImportState, type NoteFormat } from "./noteFormat";
import { joinNote, readersAgree, setValue, splitNote } from "./noteText";
import { parseRecipe, readFrontmatter } from "./parse";
import type { Recipe } from "./types";
import { fingerprints, readStored } from "./fingerprint";
import { withEndings } from "./lineEndings";

const STATES: readonly ImportState[] = ["offen", "fertig", "teilweise", "fehler"];

/** The import state a note says (one of the four; none for a note without one or with an unknown value). */
export const noteImportState = (text: string, format: NoteFormat): ImportState | undefined =>
  settled(text, format).state;

/** The state and reason line a note has now, and what its assumption part makes of them. */
function settled(text: string, format: NoteFormat, recipe?: Recipe) {
  const fm = readFrontmatter(text).fm;
  const given = importStateFrom(readField(fm, format.fields, "importState"));
  // An unknown state is left alone like a missing one.
  const state = STATES.find((x) => x === given);
  const raw = readField(fm, format.fields, "importError");
  const error = typeof raw === "string" ? raw : "";
  const info = assumptionInfo(text, format, recipe);
  return { state, error, info, result: assumptionResult(state, error, info) };
}

/** `next` (lines joined with "\n", no byte order mark) in the form of `old`: its byte order mark and its line endings. */
const keepForm = (old: string, next: string): string =>
  (old.startsWith("\uFEFF") ? "\uFEFF" : "") +
  withEndings(old.replace(/^\uFEFF/, ""), next.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n"));

/** The note with its import state and reason line as the assumption rule gives them; the text itself if nothing changes. */
export function withAssumptionPart(text: string, format: NoteFormat): string {
  const { state, error, result } = settled(text, format);
  if (result.state === state && result.error === error) return text;
  const next = result.state ? withImportState(text, format, result.state, result.error) : null;
  return next === null ? text : keepForm(text, next);
}

/**
 * The import state and reason line as every page shows them: what the note says, with its assumption markers applied by
 * the rule of `withAssumptionPart`. Empty where that changes nothing. Nothing is written; the note gets the same with
 * the next write the user starts (ADR 0011).
 */
export const shownImportState = (text: string, format: NoteFormat) => shownOf(settled(text, format));

function shownOf({ state, error, result }: ReturnType<typeof settled>): {
  importState?: ImportState;
  importError?: string;
} {
  if (result.state === state && result.error === error) return {};
  return { importState: result.state, importError: result.error || undefined };
}

/**
 * A note from a processor arrives. Only one that carries a confirmation or fingerprint is changed: the fields are
 * dropped (the plugin trusts them only if it wrote them itself) and, as it is written anyway, the assumption part is
 * applied. Any other note stays as it is. A note that has just arrived cannot hold a confirmation the plugin wrote; the
 * rare note that was confirmed before its arrival was announced loses it and is confirmed again (ADR 0011).
 */
export function arrivedNote(text: string, format: NoteFormat): string {
  const cleaned = dropForeignConfirmation(text, format.fields.importHash);
  return cleaned === text ? text : keepForm(text, withAssumptionPart(cleaned, format));
}

/**
 * What a page reads from a note's assumption part, from one look at it: `info`, `shown` (see `shownImportState`) and
 * `offer`, the confirmation. `imported`: the note has an import state (the line and the button are only for those;
 * ADR 0011), `othersRemain`: reasons are left that keep it partial, `stepsHash`: the hash of the steps as shown.
 * `recipe`: the text already parsed, so that reading a note parses it only once.
 */
export function assumptionRead(text: string, format: NoteFormat, recipe?: Recipe) {
  const parsed = recipe ?? parseRecipe("", text, 0, format.fields);
  const s = settled(text, format, parsed);
  const after = assumptionResult(s.state, s.error, { ...s.info, pending: false });
  return {
    info: s.info,
    shown: shownOf(s),
    offer: {
      imported: s.state !== undefined,
      pending: s.info.pending,
      othersRemain: after.state !== undefined && after.state !== "fertig",
      // Only notes with assumed steps show the confirmation.
      stepsHash: s.info.present ? fingerprints(text, format.fields, parsed).steps : "",
    },
  };
}

export type Confirmed =
  | { ok: true; text: string }
  /** `nothing`: no assumptions or already confirmed; `running`: state "offen"; `changed`: the steps are not those the user saw; `foreign`: a field of another version; `format`: the frontmatter is read in two ways. */
  | { ok: false; why: "nothing" | "running" | "changed" | "foreign" | "format" };

/**
 * The note with the assumptions confirmed: the field in the note's own language (or the name it already uses) gets the
 * steps hash of the current text, then state and reason line follow the rule. Writes only if the steps still hash to
 * `seen` (what the page showed); a field of another version is never overwritten.
 */
export function confirmAssumptions(text: string, format: NoteFormat, seen: string): Confirmed {
  const info = assumptionInfo(text, format);
  const { state } = settled(text, format);
  if (!info.pending || state === undefined) return { ok: false, why: "nothing" };
  if (state === "offen") return { ok: false, why: "running" };
  if (seen !== fingerprints(text, format.fields).steps) return { ok: false, why: "changed" };
  const note = splitNote(text);
  if (!note.fm || !readersAgree(text)) return { ok: false, why: "format" };
  const fm = readFrontmatter(text).fm;
  const names = [CONFIRM_FIELDS.de, CONFIRM_FIELDS.en];
  if (names.some((k) => readStored(fm[k]).foreign)) return { ok: false, why: "foreign" };
  const key = names.find((k) => k in fm) ?? CONFIRM_FIELDS[format.lang];
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = setValue(note.fm, key, confirmationFieldValue(text, format));
  const next = withAssumptionPart(joinNote(lines, note.head, note.sections, eol), format);
  if (!assumptionInfo(next, format).confirmed) return { ok: false, why: "format" };
  return { ok: true, text: keepForm(text, next) };
}
