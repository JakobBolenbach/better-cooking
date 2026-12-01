// Open import jobs against the recipes of the vault: which are done, failed or still waiting, what each device
// closes when several share the jobs (#90), and which jobs the cards show. Pure, tested in tests/importFailure.test.ts,
// tests/improveJobs.test.ts and tests/processor.test.ts. The states and times of a single job are in src/processor.ts.
import { failJob, isFailureNote } from "./importFailure";
import { jobFailed, jobTimedOut, letGo, WAIT_MIN } from "./processor";
import type { Job } from "./types";

/** A finished job of another device stays this long after its time limit, so that nothing is left behind for good. */
export const FOREIGN_KEEP_MS = 24 * 3_600_000;

/** Does the job belong to another device? Without a device ID on either side nothing is foreign (behaves as before). */
export const isForeign = (job: Job, device: string | null): boolean =>
  !!device && !!job.device && job.device !== device;

/**
 * What to do with the result of `checkJobs` when several devices share the jobs (#90): only the device that started a
 * job (`device`) closes it and announces "recipe arrived". Another device leaves a finished job of someone else alone
 * (the view hides it, `visibleJobs`) until it is older than its time limit plus `FOREIGN_KEEP_MS`. A job whose failure
 * note arrived is marked failed on every device: the result is the same everywhere (`failJob`), so merging has nothing
 * to settle. `failedNow` are those of this device (started here, or no device ID), for one notice. `pending` keeps the
 * order of `jobs`.
 */
export function settleJobs<R>(
  jobs: Job[],
  checked: { pending: Job[]; done: { job: Job; recipe: R }[]; failed?: { job: Job; recipe: unknown }[] },
  device: string | null,
  now: number,
): { pending: Job[]; announce: { job: Job; recipe: R }[]; failedNow: Job[] } {
  const next = new Map(checked.pending.map((j) => [j.id, j]));
  const announce: { job: Job; recipe: R }[] = [];
  for (const d of checked.done) {
    const foreign = isForeign(d.job, device);
    // An improvement job is closed by the improvement service once it has dealt with the proposal (it needs the job
    // for the decision); here it is only kept for a while and never announced as "recipe arrived".
    if (d.job.improve) {
      if (now - d.job.since <= WAIT_MIN * 60_000 + FOREIGN_KEEP_MS) next.set(d.job.id, d.job);
    } else if (!foreign) announce.push(d);
    else if (now - d.job.since <= WAIT_MIN * 60_000 + FOREIGN_KEEP_MS) next.set(d.job.id, d.job);
  }
  const failedNow = (checked.failed ?? []).map((f) => f.job).filter((j) => !isForeign(j, device));
  return { pending: jobs.flatMap((j) => next.get(j.id) ?? []), announce, failedNow };
}

/**
 * The jobs the cards show: a job of another device whose recipe has arrived is left out (that device closes it; until
 * then it must not turn from "fetching" to "taking longer" to "no recipe arrived"). Display only, nothing is stored.
 */
export function visibleJobs<
  R extends { path: string; job?: string; source?: string; modified: number; importState?: string },
>(
  jobs: Job[],
  recipes: R[],
  keyOf: (q?: string) => string | undefined,
  device: string | null,
  now: number,
  proposals: readonly { job?: string }[] = [],
): Job[] {
  const gone = new Set(
    checkJobs(jobs, recipes, keyOf, now, proposals)
      // An improvement job whose proposal is there is handled by the service: no card for it any more.
      .done.filter((d) => isForeign(d.job, device) || d.job.improve)
      .map((d) => d.job.id),
  );
  // A job whose note was deleted on purpose, or whose proposal was discarded, has nothing to show (#119, #160).
  return jobs.filter((j) => !gone.has(j.id) && !letGo(j) && !j.review);
}

/**
 * Check open jobs against the recipes: a job is done once a recipe carries its job ID
 * or has the same source and was changed after the job. A failure note (import state failed, job ID, no
 * content, see src/importFailure.ts) is no recipe: it closes the job with its job ID as failed (listed in `failed`
 * and, with the reason, in `pending`), unless a real recipe for the job is there. After WAIT_MIN without a result: error.
 * An improvement job (`improve`, ADR 0007) is different: its note exists from the start (`import: offen`), so neither
 * that note nor a newer one with the same source counts. Only a proposal with its job ID (`proposals`, files of
 * Verbesserungen/) closes it; without one it times out as "no improvement arrived".
 */
export function checkJobs<
  R extends {
    path: string;
    job?: string;
    source?: string;
    modified: number;
    importState?: string;
    importError?: string;
    ingredients?: { ingredients: unknown[] }[];
    steps?: unknown[];
    tips?: unknown[];
    notes?: unknown[];
    attempts?: unknown[];
  },
>(
  jobs: Job[],
  recipes: R[],
  keyOf: (q?: string) => string | undefined,
  now: number,
  proposals: readonly { job?: string }[] = [],
): { pending: Job[]; done: { job: Job; recipe: R }[]; failed: { job: Job; recipe: R }[] } {
  const pending: Job[] = [];
  const done: { job: Job; recipe: R }[] = [];
  const failed: { job: Job; recipe: R }[] = [];
  const good = recipes.filter((x) => !isFailureNote(x));
  const bad = recipes.filter(isFailureNote);
  for (const a of jobs) {
    if (a.improve) {
      // A proposal waits for review (kept in the job), or was discarded elsewhere (#160): nothing to wait for any more.
      if (a.review || a.discarded) {
        pending.push(a);
        continue;
      }
      const p = proposals.find((x) => x.job === a.id);
      // The proposal stands in for the note of the job; only its job ID matters to the callers that handle improvements.
      if (p) done.push({ job: a, recipe: p as R });
      else if (!a.starting && !jobFailed(a) && jobTimedOut(a, now))
        pending.push({ ...a, errorKey: "noImprovementArrived" });
      else pending.push(a);
      continue;
    }
    // Only a real recipe can match by source; a failure note belongs to a job by its job ID alone.
    const r =
      good.find((x) => x.job === a.id) ??
      (a.key ? good.find((x) => keyOf(x.source) === a.key && x.modified >= a.since - 60_000) : undefined);
    const f = r ? undefined : bad.find((x) => x.job === a.id);
    if (r) done.push({ job: a, recipe: r });
    else if (f) {
      const job = failJob(a, f);
      failed.push({ job, recipe: f });
      pending.push(job);
    } else if (!jobFailed(a) && jobTimedOut(a, now)) pending.push({ ...a, errorKey: "noRecipeArrived" });
    else pending.push(a);
  }
  return { pending, done, failed };
}
