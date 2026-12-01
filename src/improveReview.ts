// The calls of the review dialog and of the cards for proposals without a recipe (ADR 0007), on the state of
// src/improveService.ts: what the proposal would change, applying it, discarding it, "save as a new recipe", and the
// two ends of an improvement that the service hands over: a failed proposal and Undo of an automatic merge.
import { Notice, type TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import {
  applyFailed,
  type Bind,
  fileAt,
  mergeProposal,
  planProposal,
  saveProposalAsRecipe,
  trashProposal,
  undoMerge,
} from "./improveApply";
import { failureReason } from "./importFailure";
import type { Orphan, Proposal } from "./improveProposal";
import { bindable, closeUnimproved, startedHere } from "./improve";
import { withDiscarded } from "./improveJobs";
import { deviceId } from "./importSyncService";
import { improvementBusy } from "./improveBusy";
import { writeIfChanged } from "./improveTarget";
import type { Preview } from "./refetch";
import { noticeWithAction } from "./notice";
import type { ProposalView, ReviewTarget } from "./ui/improveBanner";
import type { Part } from "./fingerprint";
import { tr } from "./i18n";
import type { Job } from "./types";

/** What the service gives these functions: its plugin and the little state they read or end. */
export interface ReviewHost {
  plugin: BetterCookingPlugin;
  /** The job whose proposal waits for review on this note (src/improveBusy.ts `reviewFor`: its path and the job ID the note carries). */
  reviewOf: (targetPath: string) => Promise<Job | undefined>;
  orphanAt: (path: string) => Orphan | undefined;
  /** The proposal is dealt with: forget it. */
  forget: (path: string) => void;
  dropJob: (id: string) => Promise<void>;
  /** Look at the proposal again soon (its note changed under a card). */
  recheck: (path: string) => void;
}

type Done = { ok: boolean; message?: string };

/**
 * The proposal for a note: the one a job holds for review or, without a review, the one on a "diverged" card (#171).
 * `bind` is set for the latter: applying it also binds the note to the proposal's job.
 */
async function proposalOf(
  h: ReviewHost,
  targetPath: string,
  view?: ProposalView,
): Promise<{ proposal: TFile; target: TFile; job: string; bind?: Bind } | undefined> {
  const target = fileAt(h.plugin, targetPath);
  if (view) {
    // Opened from a card: exactly that proposal for that note, with the `auftrag` the note had when it was looked at.
    const card = h.orphanAt(view.proposal);
    const proposal = card && fileAt(h.plugin, card.path);
    if (!card || card.kind !== "diverged" || card.note?.path !== targetPath || !target || !proposal) return undefined;
    return { proposal, target, job: card.job, bind: { from: view.from, busy: busyOn(h) } };
  }
  const job = await h.reviewOf(targetPath);
  const proposal = job?.review ? fileAt(h.plugin, job.review.proposal) : null;
  return job && target && proposal ? { proposal, target, job: job.id } : undefined;
}

/** What the review dialog shows: the changes the proposal would make, hand edits marked. Writes nothing. */
export async function previewProposal(h: ReviewHost, targetPath: string, view?: ProposalView): Promise<Preview> {
  const at = await proposalOf(h, targetPath, view);
  const plan = at && (await planProposal(h.plugin, at.proposal, at.target));
  if (!plan) return { ok: false, message: tr("improveGone") };
  const { changes, compare, unknown, read } = plan;
  const processor = h.plugin.settings.jobs.find((j) => j.id === read.job)?.processor;
  return { ok: true, changes, via: "proposal", edited: plan.plan.edited, unknown, processor, compare };
}

/** Applying from the review dialog: parts edited by hand are replaced only if listed in `replace`. */
export async function applyReview(
  h: ReviewHost,
  targetPath: string,
  replace: Part[],
  view?: ProposalView,
  skip: Part[] = [],
): Promise<Done & { stale?: boolean }> {
  const at = await proposalOf(h, targetPath, view);
  if (!at) return { ok: false, message: tr("improveGone") };
  try {
    const r = await mergeProposal(h.plugin, at.proposal, at.target, replace, at.bind, skip);
    if (r.kind === "gone") return { ok: false, message: tr("improveGone") };
    if (r.kind === "conflict" && at.bind) {
      // The note changed or is taken now: nothing was written, the card is looked at again.
      h.recheck(at.proposal.path);
      return { ok: false, message: tr("improveApplyChanged") };
    }
    if (r.kind === "conflict") return { ok: false, message: tr("improveChangedMeanwhile"), stale: true };
    if (r.kind === "allKept") return { ok: false, message: tr(r.noneChosen ? "refetchAllKept" : "refetchAllEdited") };
    // The improvement is done on every device, whoever started the job.
    await h.dropJob(r.job);
    h.forget(at.proposal.path);
    if (r.kind === "written") {
      // Every way of applying offers Undo, like the automatic merge (#176). From a card (#171) the note also got the
      // proposal's job ID and state with the merge; Undo puts the note back as it was, `auftrag` and state included.
      const { target } = at;
      noticeWithAction(
        tr("improved", { title: r.title }),
        { label: tr("undo"), run: () => void undoImproved(h.plugin, target, r) },
        10_000,
      );
      return { ok: true };
    }
    return { ok: true, message: tr("refetchNothing") };
  } catch (e) {
    return { ok: false, message: applyFailed(e) };
  }
}

/** "Discard" in the review dialog: the proposal and its images go to the trash, the job is closed. */
export async function discardReview(h: ReviewHost, targetPath: string, view?: ProposalView): Promise<Done> {
  const at = await proposalOf(h, targetPath, view);
  if (!at) return { ok: false, message: tr("improveGone") };
  await trashProposal(h.plugin, at.proposal, at.job);
  // The first version is not improved any more: it stays as "teilweise", like after an undo (only if it still waits).
  const format = h.plugin.noteFormat();
  await writeIfChanged(h.plugin, at.target, (t) => closeUnimproved(t, at.job, tr("improveStale"), format));
  await h.dropJob(at.job);
  h.forget(at.proposal.path);
  return { ok: true, message: tr("improveOrphanDiscarded") };
}

/**
 * "View and apply" on a "diverged" card (#171): nothing is written. It checks that the card still holds (the note carries
 * the `auftrag` the card saw and nothing is running for it) and hands the note over to the review dialog, which shows the
 * proposal against the note like any other review. Only "Apply" in the dialog writes (`applyReview`, one merge that binds
 * the note to the proposal's job with a compare-and-set in the same write); cancelling changes nothing.
 */
async function viewDiverged(h: ReviewHost, proposal: TFile, o: Orphan): Promise<Done & Partial<ReviewTarget>> {
  const note = o.note && fileAt(h.plugin, o.note.path);
  if (!o.note || !note) return { ok: false, message: tr("improveGone") };
  const text = await h.plugin.app.vault.cachedRead(note);
  if (!bindable(text, h.plugin.noteFormat(), o.note.job, (current) => busyOn(h)(note.path, current))) {
    h.recheck(proposal.path);
    return { ok: false, message: tr("improveApplyChanged") };
  }
  return { ok: true, review: note.path, view: { proposal: proposal.path, from: o.note.job } };
}

/** Is something running for the note, or does a valid review wait on it (`improvementBusy`, by the `auftrag` it carries)? */
const busyOn = (h: ReviewHost) => (path: string, current?: string) =>
  improvementBusy(h.plugin.settings.jobs, { path, job: current }) !== undefined;

/**
 * The job of a card that was dealt with: closed here if this device started it; a proposal discarded on another device
 * marks the job instead (#160), so data.json tells the device that waits for it.
 */
async function endJob(h: ReviewHost, id: string, discarded: boolean) {
  const p = h.plugin;
  const job = p.settings.jobs.find((j) => j.id === id);
  if (!discarded || startedHere(job, deviceId(p.app))) return h.dropJob(id);
  await p.save({
    jobs: withDiscarded(p.settings.jobs, id, Date.now(), p.settings.processor === "github" ? "github" : "claude"),
  });
}

/** "Save as a new recipe", "Discard" or "View and apply" on a card. An invalid file is only discarded, and nothing else is touched. */
export async function orphanAction(
  h: ReviewHost,
  path: string,
  what: "save" | "discard" | "view",
): Promise<Done & Partial<ReviewTarget>> {
  const file = fileAt(h.plugin, path);
  const o = h.orphanAt(path);
  if (!file || !o) return { ok: false, message: tr("improveGone") };
  try {
    // A file with a job ID of its own is cleaned up with its images; an invalid one is only discarded.
    const valid = o.kind !== "invalid";
    if (what === "view")
      return o.kind === "diverged" ? await viewDiverged(h, file, o) : { ok: false, message: tr("improveNoSave") };
    // Only a proposal without any note is saved as a recipe: an invalid file and one whose job ID a note carries never are.
    const ownJob = h.plugin.settings.jobs.some((j) => j.id === o.job && j.improve);
    if (what === "save" && (o.kind !== "orphan" || ownJob))
      return {
        ok: false,
        message: tr(!valid ? "improveInvalidHint" : o.kind === "claimed" ? "improveClaimedHint" : "improveNoSave"),
      };
    let message = tr("improveOrphanDiscarded");
    if (what === "save") {
      const title = await saveProposalAsRecipe(h.plugin, file);
      if (!title) return { ok: false, message: tr("improveGone") };
      message = tr("improveOrphanSaved", { title });
    } else await trashProposal(h.plugin, file, valid ? o.job : undefined);
    if (valid) await endJob(h, o.job, what === "discard");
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
