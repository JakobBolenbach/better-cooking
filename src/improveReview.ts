// The calls of the review dialog and of the cards for proposals without a recipe (ADR 0007), on the state of
// src/improveService.ts: what the proposal would change, applying it, discarding it, "save as a new recipe", and the
// two ends of an improvement that the service hands over: a failed proposal and Undo of an automatic merge.
import { Notice, type TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import {
  applyFailed,
  fileAt,
  mergeProposal,
  planProposal,
  saveProposalAsRecipe,
  trashProposal,
  undoMerge,
} from "./improveApply";
import { failureReason } from "./importFailure";
import type { Orphan, Proposal } from "./improve";
import { closeUnimproved, rebindJob, withReview } from "./improve";
import { writeIfChanged } from "./improveTarget";
import type { Preview } from "./refetch";
import type { Part } from "./fingerprint";
import { tr } from "./i18n";
import type { Job } from "./types";

/** What the service gives these functions: its plugin and the little state they read or end. */
export interface ReviewHost {
  plugin: BetterCookingPlugin;
  /** The job whose proposal waits for review on this note (src/improve.ts `reviewJobOf`). */
  reviewOf: (targetPath: string) => Job | undefined;
  orphanAt: (path: string) => Orphan | undefined;
  /** The proposal is dealt with: forget it. */
  forget: (path: string) => void;
  dropJob: (id: string) => Promise<void>;
  /** Look at the proposal again soon (its note changed under a card). */
  recheck: (path: string) => void;
}

type Done = { ok: boolean; message?: string };

function proposalOf(h: ReviewHost, targetPath: string): { proposal: TFile; target: TFile; job: string } | undefined {
  const job = h.reviewOf(targetPath);
  const target = fileAt(h.plugin, targetPath);
  const proposal = job?.review ? fileAt(h.plugin, job.review.proposal) : null;
  return job && target && proposal ? { proposal, target, job: job.id } : undefined;
}

/** What the review dialog shows: the changes the proposal would make, hand edits marked. Writes nothing. */
export async function previewProposal(h: ReviewHost, targetPath: string): Promise<Preview> {
  const at = proposalOf(h, targetPath);
  const plan = at && (await planProposal(h.plugin, at.proposal, at.target));
  if (!plan) return { ok: false, message: tr("improveGone") };
  return { ok: true, changes: plan.changes, via: "proposal", edited: plan.plan.edited, details: plan.details };
}

/** Applying from the review dialog: parts edited by hand are replaced only if listed in `replace`. */
export async function applyReview(
  h: ReviewHost,
  targetPath: string,
  replace: Part[],
): Promise<Done & { stale?: boolean }> {
  const at = proposalOf(h, targetPath);
  if (!at) return { ok: false, message: tr("improveGone") };
  try {
    const r = await mergeProposal(h.plugin, at.proposal, at.target, replace);
    if (r.kind === "gone") return { ok: false, message: tr("improveGone") };
    if (r.kind === "conflict") return { ok: false, message: tr("improveChangedMeanwhile"), stale: true };
    if (r.kind === "allKept") return { ok: false, message: tr("refetchAllKept") };
    // The improvement is done on every device, whoever started the job.
    await h.dropJob(r.job);
    h.forget(at.proposal.path);
    return {
      ok: true,
      message: r.kind === "written" ? tr("refetched", { title: r.title, backup: r.backup }) : tr("refetchNothing"),
    };
  } catch (e) {
    return { ok: false, message: applyFailed(e) };
  }
}

/** "Discard" in the review dialog: the proposal and its images go to the trash, the job is closed. */
export async function discardReview(h: ReviewHost, targetPath: string): Promise<Done> {
  const at = proposalOf(h, targetPath);
  if (!at) return { ok: false, message: tr("improveGone") };
  await trashProposal(h.plugin, at.proposal, at.job);
  // The first version is not improved any more: it stays as "teilweise", like after an undo (only if it still waits).
  const format = h.plugin.noteFormat();
  await writeIfChanged(h.plugin, at.target, (t) => closeUnimproved(t, at.job, tr("improveStale"), format));
  await h.dropJob(at.job);
  h.forget(at.proposal.path);
  return { ok: true, message: tr("improveOrphanDiscarded") };
}

const withoutEnd = (j: Job): Job => {
  const { error: _error, errorKey: _errorKey, timedOut: _timedOut, ...open } = j;
  return open;
};

/**
 * "View and apply" on a "diverged" card (#171): the note of the same source gets the proposal's job ID and "offen"
 * (compare-and-set on the `auftrag` it had when the card was built, none included; if it changed, nothing is written and
 * the card is looked at again), and the proposal goes to the normal review of this device: hand edits are protected,
 * the apply makes a backup and can be undone. Cancelling the dialog keeps the review; discarding it closes the note
 * (`closeUnimproved`) in the state its content has. `review` is the note to look at.
 */
async function applyDiverged(h: ReviewHost, proposal: TFile, o: Orphan): Promise<Done & { review?: string }> {
  const target = o.note && fileAt(h.plugin, o.note.path);
  if (!o.note || !target) return { ok: false, message: tr("improveGone") };
  const p = h.plugin;
  const format = p.noteFormat();
  const bound = await writeIfChanged(p, target, (t) => rebindJob(t, format, o.note?.job, o.job));
  if (!bound) {
    h.recheck(proposal.path);
    return { ok: false, message: tr("improveApplyChanged") };
  }
  try {
    // The job of the proposal may be known here (failed, timed out): its end is not true any more, the review is.
    const jobs = p.settings.jobs.map((j) => (j.id === o.job ? withoutEnd(j) : j));
    const chosen = p.settings.processor === "github" ? "github" : "claude";
    await p.save({
      jobs: withReview(jobs, o.job, { proposal: proposal.path, target: target.path }, Date.now(), chosen),
    });
  } catch (e) {
    await writeIfChanged(p, target, (t) => closeUnimproved(t, o.job, tr("improveStale"), format));
    return { ok: false, message: applyFailed(e) };
  }
  h.forget(proposal.path);
  return { ok: true, review: target.path };
}

/** "Save as a new recipe", "Discard" or "View and apply" on a card. An invalid file is only discarded, and nothing else is touched. */
export async function orphanAction(
  h: ReviewHost,
  path: string,
  what: "save" | "discard" | "apply",
): Promise<Done & { review?: string }> {
  const file = fileAt(h.plugin, path);
  const o = h.orphanAt(path);
  if (!file || !o) return { ok: false, message: tr("improveGone") };
  try {
    // A file with a job ID of its own is cleaned up with its images; an invalid one is only discarded.
    const valid = o.kind !== "invalid";
    if (what === "apply")
      return o.kind === "diverged" ? await applyDiverged(h, file, o) : { ok: false, message: tr("improveNoSave") };
    // Only a proposal without any note is saved as a recipe: an invalid file and one whose job ID a note carries never are.
    if (what === "save" && o.kind !== "orphan")
      return {
        ok: false,
        message: tr(
          !valid
            ? "improveInvalidHint"
            : o.kind === "waiting" || o.kind === "diverged"
              ? "improveNoSave"
              : "improveClaimedHint",
        ),
      };
    let message = tr("improveOrphanDiscarded");
    if (what === "save") {
      const title = await saveProposalAsRecipe(h.plugin, file);
      if (!title) return { ok: false, message: tr("improveGone") };
      message = tr("improveOrphanSaved", { title });
    } else await trashProposal(h.plugin, file, valid ? o.job : undefined);
    if (valid) await h.dropJob(o.job);
    h.forget(path);
    return { ok: true, message };
  } catch (e) {
    return { ok: false, message: applyFailed(e) };
  }
}

/** The notice "Improved" offers Undo: the note goes back only if it is still what the merge wrote. */
export async function undoImproved(p: BetterCookingPlugin, target: TFile, r: { before: string; after: string }) {
  try {
    new Notice(tr((await undoMerge(p, target, r)) ? "improvedUndone" : "improvedUndoStale"));
  } catch (e) {
    new Notice(applyFailed(e));
  }
}

/**
 * The improvement failed: the first version stays. Every device writes the reason into a note that still carries
 * the job ID and says "offen" (compare-and-set, and only if that would change it) and deletes the proposal; the
 * device that started the job also tells the user and closes the job. A note that cannot take the reason (not
 * "offen") is no reason for a card: the proposal is deleted all the same.
 */
export async function failedProposal(h: ReviewHost, file: TFile, read: Proposal, target: TFile, mine: boolean) {
  const why = failureReason({ importError: read.error }) ?? tr("improveFailedNoReason");
  const format = h.plugin.noteFormat();
  const written = await writeIfChanged(h.plugin, target, (t) => closeUnimproved(t, read.job, why, format));
  // A note that cannot take the reason (not "offen", or another device did) needs no card: the proposal goes.
  await trashProposal(h.plugin, file, read.job);
  if (mine) await h.dropJob(read.job);
  h.forget(file.path);
  if (mine || written) new Notice(tr("improveFailedNotice", { why }), 8000);
}
