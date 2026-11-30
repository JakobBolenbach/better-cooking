// Which improvement jobs are open, which of them holds a proposal for review of which note, and what a deleted note
// takes along (ADR 0007), pure. The one place that decides what blocks a note while an improvement is on its way.
import { jobFailed, letGo } from "./processor";
import type { Job } from "./types";

/**
 * The jobs after the note of an improvement job was deleted on purpose (#119): an open improvement job of this ID is
 * marked `dropped` (a proposal that arrives later is dropped quietly, no card shows it, the sync stops waiting); one
 * that has a proposal waiting for review is removed, and its `review` is returned so the caller can delete the proposal.
 */
export function dropImprovement(
  jobs: Job[],
  jobId: string,
  /** The deleted note: a job that remembers another note (`Job.note`) is the one of a copy and stays (#146). */
  path?: string,
): { jobs: Job[]; review?: Job["review"] } {
  const j = jobs.find((a) => a.id === jobId && a.improve);
  if (!j) return { jobs };
  if (path && j.note && j.note !== path && !j.review) return { jobs };
  if (j.review) return { jobs: jobs.filter((a) => a !== j), review: j.review };
  return { jobs: jobs.map((a) => (a === j ? { ...a, dropped: true as const } : a)) };
}

/** The job whose proposal waits for review on this note (by its path), if any. */
export const reviewJobOf = (jobs: readonly Job[], targetPath: string): Job | undefined =>
  jobs.find((j) => j.review?.target === targetPath);

/** All jobs with a review on this path: sync can bring more than one, only the one that fits the note counts. */
export const reviewJobsOf = (jobs: readonly Job[], targetPath: string): Job[] =>
  jobs.filter((j) => j.review?.target === targetPath);

/** Is the job an improvement job that is still open (not let go, no error)? The one definition (`mark`, busy check). */
export const isOpenImprove = (j: Job): boolean => j.improve === true && !letGo(j) && !jobFailed(j);

/**
 * Is an improvement running for this note ("running": its job is open and the proposal has not come), or does a
 * proposal wait for review ("review")? Nothing else may start for it then (feedback, #120).
 */
export function improvementBusy(
  jobs: readonly Job[],
  note: { path: string; job?: string },
): "running" | "review" | undefined {
  if (reviewFor(jobs, note)) return "review";
  const own = note.job?.trim();
  return own && jobs.some((j) => j.id === own && isOpenImprove(j) && !j.review) ? "running" : undefined;
}

/**
 * The one rule for "a valid review of this note" (#146): a review belongs to the path AND the job ID it was made for. A
 * note that lost or changed its `auftrag` has none (the banner, the busy check and the dialog all ask here), so an old
 * proposal is never merged into a note that is not its own.
 */
export const reviewFor = (jobs: readonly Job[], note: { path: string; job?: string }): Job | undefined => {
  const own = note.job?.trim();
  return own ? jobs.find((j) => j.id === own && j.review?.target === note.path) : undefined;
};

/**
 * The jobs after a note was deleted: its own open improvement job as `dropImprovement` does, and a review that waits on
 * its path whatever job ID the note carried (#146). `reviews` are the proposals to delete.
 */
export function dropForNote(
  jobs: Job[],
  note: { path: string; job?: string },
): { jobs: Job[]; reviews: { proposal: string; target: string; job: string }[] } {
  const own = note.job?.trim();
  // A review goes with the note only if it is the note's: a copy with the same `auftrag` leaves the original's review alone.
  const ids = [own, ...reviewJobsOf(jobs, note.path).map((j) => j.id)].filter((x): x is string => !!x);
  let left = jobs;
  const reviews: { proposal: string; target: string; job: string }[] = [];
  for (const id of new Set(ids)) {
    const mine = left.find((j) => j.id === id);
    if (mine?.review && mine.review.target !== note.path) continue;
    const r = dropImprovement(left, id, note.path);
    left = r.jobs;
    if (r.review) reviews.push({ ...r.review, job: id });
  }
  return { jobs: left, reviews };
}
