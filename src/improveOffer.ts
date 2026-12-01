// What the recipe page offers around improvements (#171, ADR 0007): the button "Improve with Claude" for a recipe that
// the processor did not read, and the line that keeps saying that an improvement could not be started. Pure rules,
// tested in tests/improveOffer.test.ts.
import { feedbackWays } from "./feedback";
import { bannerFor, markRecipes } from "./improveJobs";
import { improvementBusy, isOpenImprove, reviewFor } from "./improveBusy";
import { tr } from "./i18n";
import type { Orphan } from "./improveProposal";
import { jobError, jobFailed, jobTimedOut, letGo } from "./processor";
import { wayOfNote } from "./readWay";
import { withoutAssumptionSentence } from "./assumptionState";
import type { Job, RecipeView } from "./types";

type Candidate = Pick<RecipeView, "path" | "source" | "translationOf" | "job" | "importHash" | "importVia"> &
  Pick<RecipeView, "importState" | "improving" | "improvement" | "improveCard">;

/**
 * May "Improve with …" be offered for this recipe? Only for a note that the processor did not read (`import_weg` page,
 * rules or ai, or none), that is no translation, no earlier version and no failure note, and that has no improvement
 * running or waiting for a look. A failed start does not hide it: the new run replaces the failed one.
 */
export function canImprove(r: Candidate, jobs: readonly Job[], processor: "claude" | "github" | null): boolean {
  if (!processor || r.improving || r.improvement || r.improveCard || r.importState === "offen") return false;
  if (wayOfNote(r) === "processor") return false;
  if (
    feedbackWays(r, { ownAi: false, claude: processor === "claude", github: processor === "github", chosen: processor })
      .via !== "processor"
  )
    return false;
  return improvementBusy(jobs, r) === undefined;
}

/**
 * The cards in the import area that hold a proposal for a note, by the note's path (#221): "waiting" (the sync may still
 * bring the rebinding) or "diverged" ("View and apply"). The card's note is the job's note by path (`Job.note`) or the
 * one of the same source. With two cards for one note, "diverged" wins, then the first.
 */
export function cardMap(orphans: Iterable<Orphan>): Map<string, Orphan> {
  const map = new Map<string, Orphan>();
  for (const o of orphans) {
    const at = o.note?.path;
    if (!at || (o.kind !== "diverged" && o.kind !== "waiting")) continue;
    const have = map.get(at);
    if (!have || (have.kind === "waiting" && o.kind === "diverged")) map.set(at, o);
  }
  return map;
}

/** The card for the note at this path (`cardMap`). */
export const cardFor = (orphans: Iterable<Orphan>, path: string): Orphan | undefined => cardMap(orphans).get(path);

/** An improvement job that ended without a result: its start failed (`error`), or no proposal came in time. */
export const improveEnded = (j: Job, now: number): "notStarted" | "timedOut" | undefined => {
  if (!j.improve || letGo(j) || j.review || j.starting) return undefined;
  // The timeout comes first: the real one carries the flag and the key (`noImprovementArrived`), and the key alone
  // would read as a failed start. `notStarted` is only a job with an error of its own.
  if (j.timedOut || j.errorKey === "noImprovementArrived") return "timedOut";
  return jobFailed(j) ? "notStarted" : jobTimedOut(j, now) ? "timedOut" : undefined;
};

/**
 * The improvement of this recipe ended without a result (#171; first version, feedback and "Improve with …" alike): the
 * start failed (`notStarted`, with the reason) or no proposal came in time (`timedOut`). The job stays in data.json
 * until a new run replaces it, the user closes the line, or 7 days pass (`FAILED_KEEP_MS`). Only the job the note carries counts.
 */
export function failedStart(
  jobs: readonly Job[],
  r: { job?: string },
  now = Date.now(),
  /** A proposal of this job was seen here (or waits on the note): the improvement has not ended without a result. */
  proposalSeen: (jobId: string) => boolean = () => false,
): NonNullable<RecipeView["improveFailed"]> | undefined {
  const id = r.job?.trim();
  const j = id ? jobs.find((x) => x.id === id) : undefined;
  const kind = j && !proposalSeen(j.id) ? improveEnded(j, now) : undefined;
  return j && kind
    ? { job: j.id, processor: j.processor, kind, why: kind === "notStarted" ? (jobError(j) ?? "") : "" }
    : undefined;
}

/**
 * The note's error line without the reason that the line "not started" or "no improvement arrived" says already
 * (`closeUnimproved` wrote it into the note): no reason twice on the page.
 */
export function shownError(r: {
  importError?: string;
  improveFailed?: RecipeView["improveFailed"];
  /** Set for a note with assumed steps: the plugin's own sentence in the line is left out, the page says it from the markers (ADR 0011). */
  assumptions?: RecipeView["assumptions"];
}): string | undefined {
  const f = r.improveFailed;
  let line = r.importError;
  if (line && r.assumptions) line = withoutAssumptionSentence(line) || undefined;
  if (!line || !f) return line;
  const said = f.kind === "timedOut" ? tr("noImprovementArrived") : tr("improveNotStarted", { why: f.why });
  return line.replace(said, "").replace(/\s+/g, " ").trim() || undefined;
}

/** The recipes with the line of an improvement that ended without a result, where there is one (`failedStart`). */
export const withFailedStart = <R extends { job?: string; improvement?: unknown }>(
  recipes: R[],
  jobs: readonly Job[],
  seen: (jobId: string) => boolean,
  now = Date.now(),
): (R & { improveFailed?: NonNullable<RecipeView["improveFailed"]> })[] =>
  recipes.map((r) => {
    // A note with a banner has a proposal that waits for a look: not an improvement that ended without a result.
    const improveFailed = r.improvement ? undefined : failedStart(jobs, r, now, seen);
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
  /** A proposal of this job was seen on this device (src/improveService.ts `proposals`). */
  seen: (jobId: string) => boolean = () => false,
  /** The card that holds a proposal for a note path (`cardFor`). */
  card: (path: string) => Orphan | undefined = () => undefined,
) {
  const open = new Map<string, Job | undefined>(jobs.filter(isOpenImprove).map((j) => [j.id, j]));
  const banner = (r: R) => bannerFor(r.job, reviewFor(jobs, r)?.id, waiting(r.path));
  // The card counts only for the note as the card saw it (same `auftrag`, none and none are equal), and not for a note
  // that has a banner of its own (#146) or an improvement running (#221).
  const cards = new Map<string, Orphan>();
  for (const r of recipes) {
    const c = card(r.path);
    const running = r.importState === "offen" && !!r.job && open.has(r.job);
    if (c && !banner(r) && !running && (c.note?.job?.trim() || undefined) === (r.job?.trim() || undefined))
      cards.set(r.path, c);
  }
  const marked = markRecipes(recipes, { banner, open, reason: tr("improveStale"), card: (r) => cards.has(r.path) });
  const withCard = marked.map((r) => {
    const c = cards.get(r.path);
    return c ? { ...r, improveCard: { proposal: c.path, viewable: c.kind === "diverged" } } : r;
  });
  return withFailedStart(withCard, jobs, seen);
}
