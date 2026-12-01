// What the improvement service does with a proposal once it is read and its target is known (ADR 0007): merge it
// by itself, leave it to the user (the job keeps the review), wait for images, or wait and then show a card when
// there is no note. The service (src/improveService.ts) owns the state and the timers; the functions here get it
// through `DealHost`, which reads the live values at call time. Depends on Obsidian; tested through
// tests/improveService.test.ts with a fake vault.
import type { TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import { startedHere } from "./improve";
import type { Orphan, Proposal } from "./improveProposal";
import { withReview } from "./improveJobs";
import { imagesOf, mergeProposal, trashProposal } from "./improveApply";
import { deviceId } from "./importSyncService";
import { noticeWithAction } from "./notice";
import { jobFailed } from "./processor";
import { judgeNoNote } from "./improveNoNote";
import type { SeenStore } from "./improveSeen";
import { undoImproved } from "./improveReview";
import { tr } from "./i18n";
import type { Job } from "./types";

/** A proposal may reach the vault before its images do (a pull writes files one after the other). */
const IMAGES_WAIT_MS = 60_000;
/** A note may reach the vault after its proposal (another device syncs later): no final answer before this. */
const GRACE_MS = 2 * 60_000;
/** The device that started the job needs time to apply a proposal; another device shows it as ready only after this. */
const FOREIGN_WAIT_MS = 10 * 60_000;
export const SETTLE_MS = 1500;
const RETRY_MS = 5000;
const LATER_MS = 30_000;
const MAX_CONFLICTS = 3;

/** The state and calls of the service that the decisions need. `jobs` and `stopped` are read when called. */
export interface DealHost {
  plugin: BetterCookingPlugin;
  waiting: Map<string, string>;
  orphans: Map<string, Orphan>;
  unresolved: Set<string>;
  conflicts: Map<string, number>;
  arrived: SeenStore;
  jobs(): Job[];
  stopped(): boolean;
  schedule(path: string, ms?: number): void;
  changed(): void;
  forget(path: string): void;
  dropJob(id: string): Promise<void>;
}

/**
 * The user decides: the job keeps the review (proposal and note) in data.json until it is applied or discarded. A
 * job another device started gets time first (the starting device applies it if it can); the page shows a hint.
 */
export async function toReview(
  h: DealHost,
  file: TFile,
  target: string,
  read: Proposal,
  job: Job | undefined,
  first: number,
) {
  // A job unknown here whose note came late: its device gets the time first, from the note's arrival (#156).
  const arrived = h.arrived.peek(file.path);
  const late = !job && arrived !== undefined;
  const other = !!job?.improve && !job.review && !jobFailed(job) && !startedHere(job, deviceId(h.plugin.app));
  if ((late || other) && Date.now() - Math.max(first, arrived ?? 0) < FOREIGN_WAIT_MS) {
    h.waiting.set(target, read.job);
    h.schedule(file.path, LATER_MS);
    return h.changed();
  }
  h.waiting.delete(target);
  // A job this device does not know gets the processor that the settings would use.
  const chosen = h.plugin.settings.processor;
  const jobs = withReview(
    h.jobs(),
    read.job,
    { proposal: file.path, target },
    Date.now(),
    chosen === "github" ? "github" : "claude",
  );
  if (jobs !== h.jobs()) await h.plugin.save({ jobs });
  h.changed();
}

/** No note: wait (it may sync later), then show the card (src/improveNoNote.ts decides). */
export async function noTarget(
  h: DealHost,
  file: TFile,
  read: Proposal,
  title: string,
  first: number,
  job: Job | undefined,
) {
  h.unresolved.add(file.path);
  if (Date.now() - first < GRACE_MS) return h.schedule(file.path, LATER_MS);
  const mine = startedHere(job, deviceId(h.plugin.app));
  const r = await judgeNoNote(h.plugin, { path: file.path, read, title, first, job, mine });
  if (h.stopped()) return;
  if ("trash" in r) {
    await trashProposal(h.plugin, file, read.job);
    if (mine) await h.dropJob(read.job);
    return h.forget(file.path);
  }
  h.orphans.set(file.path, r.card);
  if (r.recheck !== undefined) h.schedule(file.path, r.recheck);
  h.changed();
}

/** The proposal names an image that is not in the vault yet: look again soon, for a minute. */
export function waitingForImages(h: DealHost, path: string, read: Proposal, first: number): boolean {
  if (Date.now() - first > IMAGES_WAIT_MS) return false;
  const { cover, timeline } = imagesOf(h.plugin, read.job);
  if ((read.recipe.image && !cover) || (read.recipe.timeline && !timeline)) {
    h.schedule(path, RETRY_MS);
    return true;
  }
  return false;
}

export async function autoApply(h: DealHost, file: TFile, target: TFile, read: Proposal) {
  const r = await mergeProposal(h.plugin, file, target, []);
  if (r.kind === "conflict") {
    const n = (h.conflicts.get(file.path) ?? 0) + 1;
    h.conflicts.set(file.path, n);
    if (n < MAX_CONFLICTS) return h.schedule(file.path, SETTLE_MS * 2);
  }
  if (r.kind === "conflict" || r.kind === "allKept" || r.kind === "gone") {
    // The note keeps changing: leave the decision to the user.
    return toReview(h, file, target.path, read, undefined, 0);
  }
  await h.dropJob(read.job);
  h.forget(file.path);
  if (r.kind === "written") {
    const text = tr("improved", { title: r.title });
    noticeWithAction(text, { label: tr("undo"), run: () => void undoImproved(h.plugin, target, r) }, 10_000);
  }
}
