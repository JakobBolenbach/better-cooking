// Improvement proposals (ADR 0007, issue #132): a processor never rewrites a note. For a job with `verbessern` it
// writes one file Verbesserungen/<job id>.md, a full recipe note, and the plugin merges it into the note that carries
// the job ID, with the rules of "Fetch again" (ADR 0006), so hand edits survive. Pure rules without Obsidian, tested in
// tests/improve.test.ts; the part that talks to Obsidian is src/improveService.ts. This file holds the rules about
// notes (target, decision, text edits, closing a first version, rebinding); reading a proposal is in
// src/improveProposal.ts, the rules about jobs and cards are in src/improveJobs.ts.
import { isFailureNote } from "./importFailure";
import { storedField } from "./fingerprint";
import { importReason, yaml } from "./recipeNote";
import { filledSteps, onlyPeripheralSteps } from "./prepCheck";
import { importStateFrom, importValue, keyFor, readField, type ImportState, type NoteFormat } from "./noteFormat";
import { joinNote, setValue, splitNote, type Section } from "./noteText";
import { parseRecipe, readFrontmatter } from "./parse";
import type { Finding } from "./importCheck";
import type { Job } from "./types";

/**
 * The note an improvement job belongs to: a note that carries the job ID (never a failure note). Only for a job that
 * is known as an improvement job (`known`), or for a note that still says "offen": any other note with the ID of a
 * proposal is not touched (a proposal named after a note's job ID must not rewrite a finished recipe). More than one
 * note (a routine that does not know `verbessern` imports normally and writes a second note with the same job ID):
 * the one with `import: offen` is the target, otherwise the first by path; the other stays a normal recipe.
 */
export function targetOf<R extends { job?: string; path: string; importState?: string }>(
  jobId: string,
  recipes: readonly R[],
  known = false,
): R | undefined {
  const same = recipes
    .filter((r) => r.job?.trim() === jobId && !isFailureNote(r as never))
    .sort((a, b) => a.path.localeCompare(b.path));
  return same.find((r) => r.importState === "offen") ?? (known ? same[0] : undefined);
}

/**
 * Is the note's fingerprint (ADR 0006) one this version can compare? Without one, or with one of another version,
 * nothing says which parts the user edited, so a merge must ask first.
 */
export const fingerprintKnown = (r: { importHash?: string }): boolean => {
  const s = storedField(r);
  return !s.foreign && Object.keys(s.hashes).length > 0;
};

/** Did this device start the improvement job? Only an improvement job counts (a normal job has nothing to apply). */
export const startedHere = (job: Pick<Job, "device" | "improve"> | undefined, device: string | null): boolean =>
  !!device && job?.improve === true && !!job.device && job.device === device;

export type ImproveDecision = "apply" | "review";

/**
 * What happens with a proposal that has a note: "apply" on the device that started the job when no part edited by hand
 * would change (or the note has no fingerprint to compare, which the caller counts as a change) and the proposal has no
 * import-check findings; otherwise "review": the user looks at it first, also on every other device and when the job
 * is not known here. A job that already holds a review stays one: the user was asked, so only Apply or Discard ends it
 * (#201). Orphans and dropped jobs are settled before (src/improveService.ts).
 */
export function improveDecision(i: {
  job: Pick<Job, "device" | "improve" | "review"> | undefined;
  thisDevice: string | null;
  editedChanged: boolean;
  findings: readonly Finding[];
}): ImproveDecision {
  if (i.job?.review) return "review";
  return startedHere(i.job, i.thisDevice) && !i.editedChanged && !i.findings.length ? "apply" : "review";
}

// ------------------------------------------------------------------ Text edits

/** The word of the `## Ablauf` heading in a note language. */
export const timelineHeading = (lang: NoteFormat["lang"]) => (lang === "de" ? "Ablauf" : "Timeline");

/** The section `## Ablauf` with the SVG embed, as the note format has it (docs/recipe-format.md). */
export const timelineSection = (lang: NoteFormat["lang"], link: string): Section => ({
  heading: `## ${timelineHeading(lang)}`,
  key: "ablauf",
  lines: [`![[${link}]]`, ""],
});

/** The note with a timeline section before the first section, unless it has one. */
export function withTimeline(text: string, lang: NoteFormat["lang"], link: string): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const { fm, head, sections } = splitNote(text);
  if (sections.some((s) => s.key === "ablauf")) return text;
  return joinNote(fm, head, [timelineSection(lang, link), ...sections], eol);
}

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

/**
 * The one way a first version ends when no improvement comes (the request failed, time ran out, the processor's proposal
 * failed, the proposal was discarded, a merge was undone; #133): the state the note would have without a job, "fertig" if it has ingredients and a preparation (steps that only set the
 * oven, prepare the tin or serve are none, #220), otherwise "teilweise" with what is missing, and `reason` ("The improvement was not started: …") appended to that. Only if the note still carries exactly
 * this job ID and says "offen" (compare-and-set); null otherwise. A complete note keeps no error line.
 */
export function closeUnimproved(text: string, jobId: string, reason: string, format: NoteFormat): string | null {
  const parsed = readFrontmatter(text).fm;
  const job = readField(parsed, format.fields, "job");
  if (typeof job !== "string" || job.trim() !== jobId) return null;
  if (importStateFrom(readField(parsed, format.fields, "importState")) !== "offen") return null;
  const r = parseRecipe("", text, 0, format.fields);
  // A note without steps has the empty placeholder "1. ", which reads as a step without text.
  const lines = r.ingredients.flatMap((g) => g.ingredients).filter((i) => i.trim());
  const has = {
    ingredients: lines.length > 0,
    steps: filledSteps(r.steps).length > 0,
    peripheral: onlyPeripheralSteps(r.steps, lines),
  };
  if (has.ingredients && has.steps && !has.peripheral) return withImportState(text, format, "fertig");
  return withImportState(
    text,
    format,
    "teilweise",
    [importReason(format, has, true), reason].filter(Boolean).join(" "),
  );
}

/**
 * May a proposal bind this note to its job (#171)? Only while the note still carries the `auftrag` it had when the card was
 * built (`from`, none for a note without one) and nothing is running for it or waits for a look (`busy`, by the `auftrag` it
 * carries now). Checked in the write itself, so nothing slips in between.
 */
export function bindable(
  text: string,
  format: NoteFormat,
  from: string | undefined,
  busy: (current: string | undefined) => boolean,
): boolean {
  const job = readField(readFrontmatter(text).fm, format.fields, "job");
  const current = typeof job === "string" && job.trim() ? job.trim() : undefined;
  return current === from?.trim() && !busy(current);
}

/**
 * The note with `auftrag` changed from the old job ID to the new one (a retry starts a new run with a new ID), only if
 * it still carries the old one (`from` undefined: only if it has none, so a finished note can take a job: feedback,
 * #120); null otherwise. The note says "offen" afterwards like a first version (a note without `import` gets the field).
 */
export function rebindJob(text: string, format: NoteFormat, from: string | undefined, to: string): string | null {
  const { fm, head, sections } = splitNote(text);
  if (!fm) return null;
  const parsed = readFrontmatter(text).fm;
  const job = readField(parsed, format.fields, "job");
  if ((typeof job === "string" && job.trim() ? job.trim() : undefined) !== from?.trim()) return null;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const rebound = joinNote(setValue(fm, keyFor(parsed, format.fields, "job"), to), head, sections, eol);
  // A new run: the note looks like a first version again ("offen", no reason of the run before).
  if (importStateFrom(readField(parsed, format.fields, "importState")) === "offen") return rebound;
  return withImportState(rebound, format, "offen") ?? rebound;
}
