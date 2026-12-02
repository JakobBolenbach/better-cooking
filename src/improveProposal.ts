// Reading an improvement proposal (ADR 0007, issue #132): the proposal file `Verbesserungen/<job id>.md`, what it says
// (`readProposal`), the data the note builder takes from it (`schemaFromRecipe`), the cards of proposals without a
// note (`Orphan`) and where its images lie. Pure, tested in tests/improve.test.ts. Used by src/improveService.ts and
// the files around it; the rules about notes and jobs are in src/improve.ts and src/improveJobs.ts.
import { dropForeignConfirmation } from "./assumptionState";
import { groupsAsData, stepsAsData, withKeptLines } from "./stepIngredients";
import { unescapeTicks } from "./lineEscape";
import { checkImportedNote, type Finding } from "./importCheck";
import { failureReason } from "./importFailure";
import { IMAGE_FOLDER, IMPROVE_FOLDER, joinPath } from "./folder";
import { isJobId } from "./processorRequest";
import { importReason } from "./recipeNote";
import { filledSteps, hasPreparation, onlyPeripheralSteps } from "./prepCheck";
import { importStateFrom, readField, type Fields, type ImportState, type NoteFormat } from "./noteFormat";
import { parseRecipe, readFrontmatter } from "./parse";
import type { SchemaRecipe } from "./schemaorg";
import type { Recipe } from "./types";

/** Is the path a proposal: a Markdown file directly in `<folder>/Verbesserungen/`? */
export function isProposalPath(path: string, folder: string): boolean {
  if (!path.toLowerCase().endsWith(".md")) return false;
  const dir = joinPath(folder, IMPROVE_FOLDER);
  const cut = path.lastIndexOf("/");
  return (cut < 0 ? "" : path.slice(0, cut)) === dir;
}

/** The job ID in the file name of a proposal (`Verbesserungen/<job id>.md`). */
export const proposalJobId = (path: string): string => (path.split("/").pop() ?? path).replace(/\.md$/i, "");

/**
 * A proposal that waits in the import area: "orphan" (no note for it, and no known improvement job)
 * can be saved as a recipe or discarded; "invalid" (file name and job ID do not match, or no valid job ID) can only be
 * discarded, and nothing else is touched. "claimed": a note carries its job ID but is no target (not "offen", job
 * unknown here): never a recipe of its own; it is checked again when the job becomes known. "waiting": no note has the
 * job ID, but one has the same source or the proposal is young: another device may not have synced the rebound note
 * yet (#156, src/improveWait.ts); it offers only "discard". "diverged" (#171): a note of the proposal exists (its job's
 * note by path, or the same source), nothing runs for it, and the job is over or the waiting time is; the note carries
 * another `auftrag` (a sync probably overwrote the rebinding), and the card offers to look at the proposal and apply it
 * (nothing is written until "Apply" in the review) or to discard it. "failed" (a proposal that reports a failure) and
 * "gone" (the recipe of a known improvement job is gone) offer only "discard". None of these is ever "save as a new recipe".
 */
export interface Orphan {
  path: string;
  job: string;
  title: string;
  kind: "orphan" | "invalid" | "claimed" | "waiting" | "diverged" | "failed" | "gone";
  /** "waiting": the job is known here and was started on this device (the card says what that means). */
  here?: true;
  /**
   * "waiting" and "diverged": the note with the same source, if there is one (the card links to it). `job`: the
   * `auftrag` it carried when the card was built (none: it carried none), what "diverged" binds by compare-and-set.
   */
  note?: { path: string; title: string; job?: string };
  /** "waiting": when this device first saw the proposal (the card says since when it waits, until when at most). */
  since?: number;
}

/** What a proposal says. `state` is what the processor reports; "offen" has no meaning in a proposal and is read as "teilweise". */
export interface Proposal {
  /** Job ID: the file name, which must also be the `auftrag` of the note and have the form `newJobId` makes. */
  job: string;
  /** False: the file name is no job ID, or `auftrag` differs from it. Such a file is never acted on (H1, ADR 0007). */
  valid: boolean;
  state: Exclude<ImportState, "offen">;
  /** The note as the plugin's parser reads it (the path is empty, the title never the file name). */
  recipe: Recipe;
  /** One line, only for "teilweise" and "fehler". */
  error?: string;
  /** Content that does not belong into a recipe (src/importCheck.ts); a proposal with findings is never applied alone. */
  findings: Finding[];
}

/** Reads the text of a proposal file. Everything in it is untrusted: it is only ever used through `schemaFromRecipe`. */
export function readProposal(raw: string, fields: Fields, path = "", format?: NoteFormat): Proposal {
  // A confirmation or fingerprint a processor wrote is dropped on arrival (ADR 0011).
  const text = dropForeignConfirmation(raw, fields.importHash);
  const recipe = parseRecipe("", text, 0, fields);
  const job = proposalJobId(path);
  const valid = isJobId(job) && recipe.job?.trim() === job;
  const given = importStateFrom(readField(readFrontmatter(text).fm, fields, "importState"));
  const lines = recipe.ingredients.flatMap((g) => g.ingredients).filter((i) => i.trim());
  const complete = lines.length > 0 && hasPreparation(recipe.steps, lines);
  const state: Proposal["state"] =
    given === "fehler" ? "fehler" : given === "teilweise" ? "teilweise" : complete ? "fertig" : "teilweise";
  // A reason the processor gave comes first; without one (also for "fertig" turned partial) the plugin names what is missing.
  const has = {
    ingredients: lines.length > 0,
    steps: filledSteps(recipe.steps).length > 0,
    peripheral: onlyPeripheralSteps(recipe.steps, lines),
  };
  const error =
    failureReason(recipe) ??
    (state === "teilweise" && format ? importReason(format, has, true) || undefined : undefined);
  return {
    job,
    valid,
    state,
    recipe,
    ...(state !== "fertig" && error ? { error } : {}),
    findings: checkImportedNote(text),
  };
}

/**
 * The proposal as data for the plugin's own note builder (`recipeNote`): the merge writes it from there, so every
 * line is defused like an import (no Templater, links, embeds, HTML; src/recipeNote.ts) whatever the file contained.
 * Source, images and the fingerprint are not taken: they belong to the note or are set by the merge. A proposal without
 * any ingredients line keeps the lines of the note `old` (a processor that does not know them must not take them away).
 */
export function schemaFromRecipe(r: Recipe, old?: Recipe): SchemaRecipe {
  const groups = groupsAsData(r.ingredients.filter((g) => g.ingredients.length));
  const text = (s: string | undefined) => (s === undefined ? undefined : unescapeTicks(s));
  return {
    title: unescapeTicks(r.title).trim() || "Rezept",
    description: text(r.description),
    author: r.author,
    category: text(r.category),
    result: text(r.result),
    timeActive: r.timeActive,
    timeTotal: r.timeTotal,
    ingredients: groups.flatMap((g) => g.ingredients),
    ...(groups.some((g) => g.title) ? { ingredientGroups: groups } : {}),
    steps: old ? withKeptLines(stepsAsData(r.steps), old.steps) : stepsAsData(r.steps),
    ...(r.tips.length ? { tips: r.tips.map(unescapeTicks) } : {}),
    images: [],
  };
}

// ------------------------------------------------------------------ Files of a proposal

const COVER_EXT = ["webp", "jpg", "jpeg", "png", "avif", "gif"];

/** Where a processor puts the images of a proposal (contract): the paths to look at, nothing the file links to. */
export function proposalImages(jobId: string, folder: string): { covers: string[]; timeline: string } {
  const dir = joinPath(folder, IMAGE_FOLDER);
  return {
    covers: COVER_EXT.map((e) => `${dir}/${jobId} Titelbild.${e}`),
    timeline: `${dir}/${jobId} Ablauf.svg`,
  };
}
