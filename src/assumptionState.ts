// The assumption part of a note's import state (ADR 0011, amends ADR 0007 narrowly). The steps carry markers
// (src/evidenceMarkers.ts); from them this module derives how many steps are assumed, whether the owner confirmed the
// assumptions (field `annahmen_bestaetigt` / `assumptions_confirmed`) and what the import state and the reason line
// `import_fehler` become. Only the plugin's own fixed sentence is ever added or removed (a template match on text it
// generated, in both languages); reasons of a processor stay. "offen" is never touched. No vault access here: the
// writers (merge, close, undo, editor save, recipe page) call these functions. Pure, tested in
// tests/assumptionState.test.ts.
import { fingerprints, formatHash, readStored } from "./fingerprint";
import { readMarkers } from "./evidenceMarkers";
import { readField, type ImportState, type NoteFormat, type NoteLang } from "./noteFormat";
import { filledSteps } from "./prepCheck";
import { parseRecipe, readFrontmatter } from "./parse";
import { joinNote, splitNote } from "./noteText";

/** Names of the confirmation field; the value format is the one of `import_hash` (ADR 0006), only the `steps` entry. */
export const CONFIRM_FIELDS = { de: "annahmen_bestaetigt", en: "assumptions_confirmed" } as const;

const SENTENCE: Record<NoteLang, (n: number, m: number) => string> = {
  de: (n, m) => `${n} von ${m} Schritten angenommen.`,
  en: (n, m) => `${n} of ${m} steps assumed.`,
};

/** The plugin's sentence, in the note's language. */
export const assumptionSentence = (lang: NoteLang, assumed: number, total: number): string =>
  SENTENCE[lang](assumed, total);

/**
 * Exactly the sentences above, with their period, any numbers, either language: bounded by the start or white space in
 * front and white space or the end behind, so "about 2 of 5 steps assumed later" or "x2 von 5 Schritten angenommen."
 * stay.
 */
const OWN_SENTENCE = /(^|\s)\d{1,4} (?:von \d{1,4} Schritten angenommen|of \d{1,4} steps assumed)\.(?=\s|$)/g;

export const hasAssumptionSentence = (error: string): boolean => new RegExp(OWN_SENTENCE).test(error);

/** The reason line without the plugin's sentence: the reasons that remain are not the plugin's. */
export const withoutAssumptionSentence = (error: string): string =>
  error
    .replace(OWN_SENTENCE, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();

/** The reason line with the plugin's sentence last, after the reasons that are not the plugin's. */
export const withAssumptionSentence = (error: string, sentence: string): string =>
  `${withoutAssumptionSentence(error)} ${sentence}`.trim();

export interface AssumptionInfo {
  /** Steps with a text. */
  total: number;
  /** Steps with an assumption marker. */
  assumed: number;
  /** At least one step is assumed. */
  present: boolean;
  /** A valid confirmation exists (read rule of ADR 0011). */
  confirmed: boolean;
  /** Assumptions present and not confirmed: the state is at least "teilweise", the button is offered. */
  pending: boolean;
  /** The plugin's sentence for these numbers; empty without assumptions. */
  sentence: string;
}

/** The raw value of the confirmation field, in the name the note uses (either language). */
function confirmationValue(fm: Record<string, unknown>): unknown {
  for (const k of [CONFIRM_FIELDS.de, CONFIRM_FIELDS.en]) {
    const v = fm[k];
    if (typeof v === "string" && v.trim()) return v;
  }
  return undefined;
}

/**
 * Valid if and only if the stored steps hash equals the steps hash of the current text or the `steps` entry of
 * `import_hash`. An unknown version or a broken value is invalid. A stale field is harmless and left alone.
 */
function isConfirmed(
  text: string,
  format: NoteFormat,
  fm: Record<string, unknown>,
  recipe: ReturnType<typeof parseRecipe>,
) {
  const stored = readStored(confirmationValue(fm));
  const steps = stored.foreign ? undefined : stored.hashes.steps;
  if (steps === undefined) return false;
  return (
    steps === fingerprints(text, format.fields, recipe).steps ||
    steps === readStored(readField(fm, format.fields, "importHash")).hashes.steps
  );
}

/** The assumption part of a note. */
export function assumptionInfo(text: string, format: NoteFormat): AssumptionInfo {
  const recipe = parseRecipe("", text, 0, format.fields);
  const steps = filledSteps(recipe.steps);
  const assumed = steps.filter((s) => readMarkers(s.text).assumed).length;
  const present = assumed > 0;
  const fm = readFrontmatter(text).fm;
  const confirmed = present && isConfirmed(text, format, fm, recipe);
  return {
    total: steps.length,
    assumed,
    present,
    confirmed,
    pending: present && !confirmed,
    sentence: present ? assumptionSentence(format.lang, assumed, steps.length) : "",
  };
}

/** The value a confirmation writes: the steps hash of the current text, `"v1;steps:0p7a"`. */
export const confirmationFieldValue = (text: string, format: NoteFormat): string =>
  formatHash({ steps: fingerprints(text, format.fields).steps });

/**
 * The import state and reason line a note gets for its assumption part. `state` and `error` are what the note has now.
 * - "offen" is never touched, an unknown state neither.
 * - Pending assumptions: "fertig" becomes "teilweise" ("fehler" stays), the plugin's sentence is last in the line.
 * - Otherwise the plugin's sentence goes; "teilweise" becomes "fertig" if no other reason remains and either the
 *   sentence was there or the assumptions are confirmed (a processor's "teilweise" without text came from them).
 */
export function assumptionResult(
  state: ImportState | undefined,
  error: string,
  info: AssumptionInfo,
): { state: ImportState | undefined; error: string } {
  if (state === undefined || state === "offen") return { state, error };
  if (info.pending) {
    return { state: state === "fehler" ? "fehler" : "teilweise", error: withAssumptionSentence(error, info.sentence) };
  }
  const rest = withoutAssumptionSentence(error);
  // A "teilweise" of a processor always carries a reason (import contract): one without text has no other cause than
  // the assumptions, so a confirmation lifts it like the plugin's own sentence.
  const lifted = state === "teilweise" && rest === "" && (info.confirmed || hasAssumptionSentence(error));
  return { state: lifted ? "fertig" : state, error: hasAssumptionSentence(error) ? rest : error };
}

/**
 * A note or proposal that a processor wrote never carries a valid confirmation or fingerprint: the plugin trusts those
 * two fields only if it wrote them itself. Returns the text without the confirmation field (either name) and without
 * the fingerprint field (`importHashField`, the name in the settings, and `import_hash`), with their continuation
 * lines; the text itself if there is nothing to drop. Part B calls it when such a note arrives.
 */
export function dropForeignConfirmation(text: string, importHashField = "import_hash"): string {
  const { fm, head, sections } = splitNote(text);
  if (!fm) return text;
  const keys = new Set([CONFIRM_FIELDS.de, CONFIRM_FIELDS.en, importHashField, "import_hash"]);
  const out: string[] = [];
  let skipping = false;
  for (const line of fm) {
    const key = /^([A-Za-z_][\w-]*):/.exec(line)?.[1];
    if (key !== undefined) skipping = keys.has(key);
    else if (skipping && !/^(\s+\S|-\s)/.test(line)) skipping = false;
    if (!skipping) out.push(line);
  }
  return out.length === fm.length ? text : joinNote(out, head, sections, text.includes("\r\n") ? "\r\n" : "\n");
}
