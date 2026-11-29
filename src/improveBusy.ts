// Which improvement jobs are open, which of them holds a proposal for review of which note, and what a deleted note
// takes along (ADR 0007), pure. The one place that decides what blocks a note while an improvement is on its way.
import { jobFailed } from "./processor";
import type { Job } from "./types";

/**
 * The jobs after the note of an improvement job was deleted on purpose (#119): an open improvement job of this ID is
 * marked `dropped` (a proposal that arrives later is dropped quietly, no card shows it, the sync stops waiting); one
 * that has a proposal waiting for review is removed, and its `review` is returned so the caller can delete the proposal.
 */
export function dropImprovement(jobs: Job[], jobId: string): { jobs: Job[]; review?: Job["review"] } {
  const j = jobs.find((a) => a.id === jobId && a.improve);
  if (!j) return { jobs };
  if (j.review) return { jobs: jobs.filter((a) => a !== j), review: j.review };
  return { jobs: jobs.map((a) => (a === j ? { ...a, dropped: true as const } : a)) };
}

/** The job whose proposal waits for review on this note (by its path), if any. */
export const reviewJobOf = (jobs: readonly Job[], targetPath: string): Job | undefined =>
  jobs.find((j) => j.review?.target === targetPath);

/** Is the job an improvement job that is still open (not dropped, no error)? The one definition (`mark`, busy check). */
export const isOpenImprove = (j: Job): boolean => j.improve === true && !j.dropped && !jobFailed(j);

/**
 * Is an improvement running for this note ("running": its job is open and the proposal has not come), or does a
 * proposal wait for review ("review")? Nothing else may start for it then (feedback, #120).
 */
export function improvementBusy(
  jobs: readonly Job[],
  note: { path: string; job?: string },
): "running" | "review" | undefined {
  if (jobs.some((j) => j.review?.target === note.path)) return "review";
  const own = note.job?.trim();
  return own && jobs.some((j) => j.id === own && isOpenImprove(j) && !j.review) ? "running" : undefined;
}
