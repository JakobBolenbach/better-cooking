// What the recipe page offers around improvements (#171, ADR 0007): the button "Improve with Claude" for a recipe that
// the processor did not read, and the line that keeps saying that an improvement could not be started. Pure rules,
// tested in tests/improveOffer.test.ts.
import { feedbackWays } from "./feedback";
import { bannerFor, improvementBusy, isOpenImprove, markRecipes, reviewJobOf } from "./improve";
import { tr } from "./i18n";
import { jobError, jobFailed, type Processor } from "./processor";
import { wayOfNote } from "./readWay";
import type { Job, RecipeView } from "./types";

/**
 * The processor a click on "Improve with …" goes to: the chosen one if it is set up, otherwise Claude, then GitHub;
 * null if none is set up. The own AI is no processor here: it needs a hint, which is what the feedback dialog is for.
 */
export function improveProcessor(
  chosen: Processor,
  ready: { claude: boolean; github: boolean },
): "claude" | "github" | null {
  if (chosen === "github" && ready.github) return "github";
  return ready.claude ? "claude" : ready.github ? "github" : null;
}

type Candidate = Pick<RecipeView, "path" | "source" | "translationOf" | "job" | "importHash" | "importVia"> &
  Pick<RecipeView, "importState" | "improving" | "improvement">;

/**
 * May "Improve with …" be offered for this recipe? Only for a note that the processor did not read (`import_weg` page,
 * rules or ai, or none), that is no translation, no earlier version and no failure note, and that has no improvement
 * running or waiting for a look. A failed start does not hide it: the new run replaces the failed one.
 */
export function canImprove(r: Candidate, jobs: readonly Job[], processor: "claude" | "github" | null): boolean {
  if (!processor || r.improving || r.improvement || r.importState === "offen") return false;
  if (wayOfNote(r) === "processor") return false;
  if (
    feedbackWays(r, { ownAi: false, claude: processor === "claude", github: processor === "github" }).via !==
    "processor"
  )
    return false;
  return improvementBusy(jobs, r) === undefined;
}

/**
 * The improvement of this recipe could not be started (#171): its job stays in data.json as failed, with the reason,
 * until a new run replaces it or the user closes the line. Only the job the note carries counts.
 */
export function failedStart(
  jobs: readonly Job[],
  r: { job?: string },
): { job: string; processor: "claude" | "github"; why: string } | undefined {
  const id = r.job?.trim();
  const j = id ? jobs.find((x) => x.id === id) : undefined;
  if (!j || !j.improve || j.dropped || j.review || !jobFailed(j)) return undefined;
  return { job: j.id, processor: j.processor, why: jobError(j) ?? "" };
}

/** The recipes with the line of a failed start where there is one (`failedStart`). */
export const withFailedStart = <R extends { job?: string }>(
  recipes: R[],
  jobs: readonly Job[],
): (R & { improveFailed?: NonNullable<RecipeView["improveFailed"]> })[] =>
  recipes.map((r) => {
    const improveFailed = failedStart(jobs, r);
    return improveFailed ? { ...r, improveFailed } : r;
  });

/**
 * What the page shows for recipes: the banner for the note a job's review is for (only that note: a copy that carries
 * the same `auftrag` shows none), "waiting" while another device's job has time to apply its proposal (`waiting`, by
 * path), a first version that says "offen" without an open job as "teilweise" (no one improves it any more), and the
 * line of a failed start.
 */
export function markPage<R extends RecipeView>(
  recipes: R[],
  jobs: readonly Job[],
  waiting: (path: string) => string | undefined,
) {
  const open = new Map<string, Job | undefined>(jobs.filter(isOpenImprove).map((j) => [j.id, j]));
  const banner = (r: R) => bannerFor(r.job, reviewJobOf(jobs, r.path)?.id, waiting(r.path));
  return withFailedStart(markRecipes(recipes, { banner, open, reason: tr("improveStale") }), jobs);
}
