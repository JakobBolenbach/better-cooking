// Finding what an improvement proposal belongs to, and the writes into notes that go with a job (ADR 0007): the timeout
// of a job, a retry's new job ID. Depends on Obsidian; the rules are in src/improve.ts. Used by src/improveService.ts.
// Every write is checked against the text read from the cache first: nothing is written that would not change.
import { Notice, type TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import { closeUnimproved, rebindJob, startedHere, targetOf } from "./improve";
import { deviceId } from "./importSyncService";
import { parseRecipe, readFrontmatter } from "./parse";
import { recipeStubs, stubFields, stubOf } from "./recipeStubs";
import { jobFailed, jobTimedOut } from "./processor";
import { tr } from "./i18n";
import type { Job } from "./types";

/**
 * The note of a job: by frontmatter from the metadata cache, and by reading the file where the cache has no entry
 * yet. A note that says "failed" is excluded only after it was really read (`isFailureNote`, in `targetOf`).
 */
export async function findTarget(
  p: BetterCookingPlugin,
  jobId: string,
  known: boolean,
): Promise<{ path: string; file: TFile } | undefined> {
  return targetOf(jobId, await notesWithJob(p, jobId), known);
}

/** The job ID a note carries now: from the metadata cache, or by reading the file where the cache has no entry yet. */
export async function jobOfNote(p: BetterCookingPlugin, file: TFile): Promise<string | undefined> {
  const s = stubOf(p, file);
  if (!s.uncached) return s.job;
  return stubFields(readFrontmatter(await p.app.vault.cachedRead(file)).fm, p.noteFormat().fields).job;
}

/** Does any note carry this job ID? Then a proposal of it must never become a recipe of its own (ADR 0007). */
export async function carriesJob(p: BetterCookingPlugin, jobId: string): Promise<boolean> {
  return (await notesWithJob(p, jobId)).length > 0;
}

/** The notes with this job ID, as `targetOf` needs them (a note that says "failed" is read for real). */
async function notesWithJob(p: BetterCookingPlugin, jobId: string) {
  const fields = p.noteFormat().fields;
  const found: { path: string; job?: string; importState?: string; file: TFile }[] = [];
  for (const s of recipeStubs(p)) {
    let { job, importState } = s;
    if (s.uncached)
      ({ job, importState } = stubFields(readFrontmatter(await p.app.vault.cachedRead(s.file)).fm, fields));
    if (job?.trim() !== jobId) continue;
    const read = importState === "fehler" ? parseRecipe(s.path, await p.app.vault.cachedRead(s.file), 0, fields) : {};
    found.push({ ...read, path: s.path, job, importState, file: s.file });
  }
  return found;
}

/** Writes `change` into the note, but only if it would change it (read from the cache first); true if written. */
export async function writeIfChanged(
  p: BetterCookingPlugin,
  file: TFile,
  change: (text: string) => string | null,
): Promise<boolean> {
  if (change(await p.app.vault.cachedRead(file)) === null) return false;
  let written = false;
  await p.app.vault.process(file, (cur) => {
    const next = change(cur);
    written = next !== null && next !== cur;
    return next ?? cur;
  });
  return written;
}

/**
 * The timeout of improvement jobs: the device that started a job leaves the first version as "teilweise" with a reason
 * (compare-and-set on the job ID and "offen"), once per job: the job is marked `timedOut` afterwards, whether or not
 * there was a note to write.
 */
export async function markTimedOut(p: BetterCookingPlugin, jobs: readonly Job[]) {
  const thisDevice = deviceId(p.app);
  const format = p.noteFormat();
  const done = new Set<string>();
  for (const j of jobs) {
    if (j.errorKey !== "noImprovementArrived" || j.timedOut || !startedHere(j, thisDevice)) continue;
    const target = await findTarget(p, j.id, true);
    if (target)
      await writeIfChanged(p, target.file, (t) => closeUnimproved(t, j.id, tr("noImprovementArrived"), format));
    done.add(j.id);
  }
  if (done.size)
    await p.save({ jobs: p.settings.jobs.map((j) => (done.has(j.id) ? { ...j, timedOut: true as const } : j)) });
}

/**
 * Jobs of this device whose proposal was discarded on another device (#160): the first version is closed with the
 * reason (compare-and-set on the job ID and "offen"), the user is told if it was, and the job goes. Jobs of other
 * devices are left to them (or to `tidyJobs`).
 */
export async function settleDiscarded(p: BetterCookingPlugin) {
  const thisDevice = deviceId(p.app);
  const mine = p.settings.jobs.filter((j) => j.discarded && startedHere(j, thisDevice));
  if (!mine.length) return;
  const format = p.noteFormat();
  for (const j of mine) {
    const target = await findTarget(p, j.id, true);
    const close = (t: string) => closeUnimproved(t, j.id, tr("improveDiscardedElsewhere"), format);
    // Told once: a stale data.json from the other device can bring the job back, but the note is closed by then.
    if (target && (await writeIfChanged(p, target.file, close)))
      new Notice(tr("improveDiscardedNotice", { title: target.file.basename }), 8000);
  }
  const ids = new Set(mine.map((j) => j.id));
  await p.save({ jobs: p.settings.jobs.filter((j) => !ids.has(j.id)) });
}

/** A retry started a new run: the note's `auftrag` becomes the new job ID, if it still carries the old one. */
export async function rebind(p: BetterCookingPlugin, from: string, to: string) {
  const target = await findTarget(p, from, true);
  const format = p.noteFormat();
  if (target) await writeIfChanged(p, target.file, (t) => rebindJob(t, format, from, to));
}

/**
 * A failed or timed-out improvement job stays for the line on its recipe page (#171). 7 days: long enough to be seen
 * after a week away, short enough that jobs of recipes nobody looks at again do not pile up in `data.json`.
 */
export const FAILED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Jobs of a deleted note (`dropped`) whose proposal never came go once their time is over, and so do failed or
 * timed-out improvement jobs after `FAILED_KEEP_MS` unless a proposal of theirs is seen here (`hasProposal`), and
 * discarded ones (#160) that the device that started them never settled.
 */
export async function tidyJobs(p: BetterCookingPlugin, hasProposal: (id: string) => boolean) {
  const now = Date.now();
  // A job whose proposal is on a card here is not tidied up: the card needs it to say what happened.
  const stale = (j: Job) =>
    j.improve &&
    !j.review &&
    (jobFailed(j) || j.timedOut || j.discarded) &&
    now - j.since > FAILED_KEEP_MS &&
    !hasProposal(j.id);
  const jobs = p.settings.jobs.filter((j) => !(j.dropped && jobTimedOut(j, now) && !hasProposal(j.id)) && !stale(j));
  if (jobs.length !== p.settings.jobs.length) await p.save({ jobs });
}

/** After the jobs were checked (src/jobReconcile.ts): discards and timeouts go into their notes, old jobs are tidied up. */
export async function afterJobs(p: BetterCookingPlugin, pending: readonly Job[], hasProposal: (id: string) => boolean) {
  await settleDiscarded(p);
  await markTimedOut(p, pending);
  await tidyJobs(p, hasProposal);
}

/**
 * The ID of this session of the plugin: new at every start, kept in memory only. A reservation (`Job.starting`) carries
 * the one of the session that made it, so the next session knows which reservations nobody is working on any more.
 */
export const SESSION_ID = Math.random().toString(36).slice(2, 10);

/**
 * Jobs of first versions that were reserved by this device in an earlier session but never sent (#133; the app closed
 * in between): at the start every such reservation is left over. The job is removed and the note, if it was written,
 * goes back to the state it has without a job (`closeUnimproved`, compare-and-set on the job ID and "offen"). Jobs of
 * other devices are left to them.
 */
export async function cleanupStarting(p: BetterCookingPlugin) {
  const thisDevice = deviceId(p.app);
  const stale = p.settings.jobs.filter((j) => j.starting && j.starting !== SESSION_ID && startedHere(j, thisDevice));
  if (!stale.length) return;
  const format = p.noteFormat();
  const reason = tr("improveNotStarted", { why: tr("improveCrashed") });
  for (const j of stale) {
    const target = await findTarget(p, j.id, true);
    if (target) await writeIfChanged(p, target.file, (t) => closeUnimproved(t, j.id, reason, format));
  }
  const ids = new Set(stale.map((j) => j.id));
  await p.save({ jobs: p.settings.jobs.filter((j) => !ids.has(j.id)) });
}
