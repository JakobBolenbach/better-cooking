// The jobs and cards around improvement proposals (ADR 0007, #133, #160): which jobs hold a review or were discarded,
// the banner and badges of recipes, the job cards of the overview without those of first versions. Pure, tested in
// tests/improve.test.ts, tests/improveJobs.test.ts and tests/improveDiscarded.test.ts. Used by src/viewProps.ts, src/improveReview.ts,
// src/improveOffer.ts, src/improveService.ts and the files that start jobs.
import { jobFailed, jobTimedOut } from "./processor";
import type { Job } from "./types";

/** The jobs with a proposal waiting for review of this job; a job that this device does not know becomes a hidden record. */
export function withReview(
  jobs: Job[],
  id: string,
  review: NonNullable<Job["review"]>,
  now: number,
  processor: Job["processor"] = "claude",
): Job[] {
  const j = jobs.find((a) => a.id === id);
  if (j?.review && j.review.proposal === review.proposal && j.review.target === review.target) return jobs;
  if (!j) return [...jobs, { id, input: "", kind: "improve", since: now, processor, improve: true, review }];
  return jobs.map((a) => (a === j ? { ...a, review } : a));
}

/**
 * The jobs after the proposal of job `id` was discarded on a device that did not start it (#160): the job is kept and
 * marked `discarded` (its review given up), so data.json tells the starting device. A job unknown here gets a hidden
 * record like `withReview` does. Unchanged if it is marked already.
 */
export function withDiscarded(jobs: Job[], id: string, now: number, processor: Job["processor"] = "claude"): Job[] {
  const j = jobs.find((a) => a.id === id);
  if (j?.discarded) return jobs;
  if (!j) return [...jobs, { id, input: "", kind: "improve", since: now, processor, improve: true, discarded: true }];
  const { review: _review, ...rest } = j;
  return jobs.map((a) => (a === j ? { ...rest, discarded: true as const } : a));
}

/**
 * The banner of a recipe page: "ready" when the review job is this note's job, "waiting" when another device's job of
 * this note may still apply its proposal. A note without a job ID never has one (#144: `undefined === undefined`).
 */
export function bannerFor(
  job: string | undefined,
  reviewJob: string | undefined,
  waitingJob: string | undefined,
): "ready" | "waiting" | undefined {
  const id = job?.trim();
  if (!id) return undefined;
  if (reviewJob === id) return "ready";
  return waitingJob === id ? "waiting" : undefined;
}

/** A proposal of a run that a retry replaced: some job lists its ID in `retryOf`. It is dropped without a card. */
export const replacedRun = (jobs: readonly Job[], id: string): boolean =>
  jobs.some((j) => j.retryOf?.some((o) => o.job === id));

/**
 * What the page shows for recipes: the banner state of a recipe that a proposal waits for (`banner`, by the recipe), a
 * first version that says "offen" while its improvement job is open (`open`, by job ID; the job itself if known) as
 * `improving` (#133), and one that says "offen" without an open job as "teilweise" with `reason`: no one improves it
 * any more.
 */
export function markRecipes<R extends { path: string; job?: string; importState?: string; importError?: string }>(
  recipes: R[],
  o: {
    banner: (r: R) => "ready" | "waiting" | undefined;
    open: ReadonlyMap<string, Job | undefined>;
    reason: string;
    /** A card in the import area holds a proposal for this recipe (#221): the page does not say "no longer running". */
    card?: (r: R) => boolean;
  },
): (R & { improvement?: "ready" | "waiting"; improving?: { job?: Job } })[] {
  return recipes.map((r) => {
    let out: R & { improvement?: "ready" | "waiting"; improving?: { job?: Job } } = r;
    const banner = o.banner(r);
    if (banner) out = { ...out, improvement: banner };
    if (r.importState === "offen") {
      // With a proposal waiting (or on its way to another device) the banner speaks, not "is being improved".
      if (r.job && o.open.has(r.job)) out = banner ? out : { ...out, improving: { job: o.open.get(r.job) } };
      else
        out = { ...out, importState: "teilweise", importError: r.importError ?? (o.card?.(r) ? undefined : o.reason) };
    }
    return out;
  });
}

/**
 * The cards of jobs for the overview without those of first versions (#133): an improvement job that is still running
 * and whose note exists shows on that note (badge, line on its page), not as a card of its own. One that failed or ran
 * out of time shows on its note too once a note carries its job ID (#171: the line with "Retry"); without a note it keeps
 * its card.
 */
export function withoutFirstVersions(
  jobs: Job[],
  recipes: readonly { job?: string; importState?: string }[],
  now: number,
): Job[] {
  const notes = new Set(recipes.filter((r) => r.importState === "offen" && r.job).map((r) => r.job));
  const carried = new Set(recipes.map((r) => r.job?.trim()));
  return jobs.filter(
    (j) =>
      // One that ended and whose note says so on its page (#171) has no card of its own either.
      !(
        j.improve &&
        !j.review &&
        !j.starting &&
        carried.has(j.id) &&
        (jobFailed(j) || j.timedOut || jobTimedOut(j, now))
      ) && !(j.improve && (j.starting || notes.has(j.id)) && !jobFailed(j) && !jobTimedOut(j, now)),
  );
}

/** The jobs with this one in place of the reserved job of its ID (#133), or added if there was none. */
export const upsertJob = (jobs: readonly Job[], job: Job): Job[] =>
  jobs.some((j) => j.id === job.id) ? jobs.map((j) => (j.id === job.id ? job : j)) : [...jobs, job];
