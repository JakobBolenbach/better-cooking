// Improvement proposals inside Obsidian (ADR 0007, rules: src/improve.ts). Watches `<recipe folder>/Verbesserungen/`,
// and for every proposal decides: apply it (the device that started the job, nothing edited by hand changes), ask
// (a "Review" banner on the recipe page; the job keeps the review in data.json until the user applies or discards),
// or show a card. A failed improvement leaves the first version and only writes the reason. The merge itself is
// src/improveApply.ts (writeMerged, ADR 0006); the dialog's and the cards' calls are src/improveReview.ts.
// A proposal is only acted on if its file name is a job ID and its `auftrag` is the same; its note is found only for a
// job known as an improvement job or for a note that says "offen". Anything unclear waits (a grace period for notes
// that sync later) and ends as a card in the import area, never as a change. Events are filtered (src/improveEvents.ts);
// what the service writes does not lead back into itself: a proposal that is dealt with is forgotten first.
import type { TFile } from "obsidian";
import type BetterCookingPlugin from "./main";
import { improveDecision, startedHere } from "./improve";
import { readProposal, schemaFromRecipe, type Orphan, type Proposal } from "./improveProposal";
import { replacedRun, withReview } from "./improveJobs";
import { fileAt, imagesOf, mergeProposal, planProposal, trashProposal } from "./improveApply";
import { deviceId } from "./importSyncService";
import { noticeWithAction } from "./notice";
import { jobFailed, letGo } from "./processor";
import { afterJobs, cleanupStarting, findTarget, jobOfNote, rebind, settleDiscarded } from "./improveTarget";
import { judgeNoNote } from "./improveNoNote";
import { cardMap, markPage } from "./improveOffer";
import { improveHost } from "./improveHost";
import { ARRIVED_KEY, SeenStore } from "./improveSeen";
import {
  applyReview,
  discardReview,
  failedProposal,
  orphanAction,
  undoImproved,
  previewProposal,
  type ReviewHost,
} from "./improveReview";
import { watchVault } from "./improveEvents";
import { reviewFor } from "./improveBusy";
import type { Part } from "./fingerprint";
import { tr } from "./i18n";
import type { ImproveHost, ProposalView } from "./ui/improveBanner";
import type { Job, RecipeView } from "./types";

/** A proposal may reach the vault before its images do (a pull writes files one after the other). */
const IMAGES_WAIT_MS = 60_000;
/** A note may reach the vault after its proposal (another device syncs later): no final answer before this. */
const GRACE_MS = 2 * 60_000;
/** The device that started the job needs time to apply a proposal; another device shows it as ready only after this. */
const FOREIGN_WAIT_MS = 10 * 60_000;
const SETTLE_MS = 1500;
const RETRY_MS = 5000;
const LATER_MS = 30_000;
const MAX_CONFLICTS = 3;

interface Seen {
  job: string;
  valid: boolean;
  recipe: RecipeView;
}

export class ImproveService {
  /** Proposals seen, by path: what `checkJobs` needs to close an improvement job. */
  private seen = new Map<string, Seen>();
  private orphans = new Map<string, Orphan>();
  /** Proposals of another device's job that wait for it to apply them: the note's path and the job ID. */
  private waiting = new Map<string, string>();
  /** Proposals without a final answer (no note yet, or an orphan): looked at again when notes change. */
  private unresolved = new Set<string>();
  private timers = new Map<string, number>();
  private busy = new Set<string>();
  private conflicts = new Map<string, number>();
  private firstSeen: SeenStore;
  /** When the note of a proposal that waited on a card arrived (the job is unknown here): foreign time counts from it. */
  private arrived: SeenStore;
  private stopped = false;

  constructor(private plugin: BetterCookingPlugin) {
    this.firstSeen = new SeenStore(plugin.app);
    this.arrived = new SeenStore(plugin.app, ARRIVED_KEY);
  }

  private get app() {
    return this.plugin.app;
  }

  private get jobs() {
    return this.plugin.settings.jobs;
  }

  /** Events of the vault (src/improveEvents.ts) and one scan once the layout is ready. */
  start() {
    // A first version whose job was reserved but never sent (the app closed in between, #133).
    this.plugin.app.workspace.onLayoutReady(() => void cleanupStarting(this.plugin));
    watchVault(this.plugin, {
      schedule: (path) => this.schedule(path),
      forget: (path) => this.forget(path),
      notesChanged: (kind) => this.notesChanged(kind),
      dropJob: (id) => this.dropJob(id),
    });
  }

  /**
   * A note of the recipe folder appeared, was renamed or changed its `auftrag` or `import`: proposals that found no
   * note yet look again. An orphan card only looks again for a new or renamed note (or a deleted one: a waiting card
   * or a diverged one may link to it).
   */
  private notesChanged(kind: "added" | "changed") {
    // A note that waits for a review may have lost its `auftrag` (#146): its proposal is looked at again.
    if (kind === "changed") for (const j of this.jobs) if (j.review) this.schedule(j.review.proposal, SETTLE_MS * 2);
    for (const path of this.unresolved) {
      const card = this.orphans.get(path)?.kind;
      if (kind === "changed" && (card === "orphan" || card === "failed" || card === "gone")) continue;
      // A waiting card has a long timer and a diverged one none: the note they wait for may be what just arrived.
      if (card === "waiting" || card === "diverged" || !this.timers.has(path)) this.schedule(path, SETTLE_MS * 2);
    }
  }

  /** The plugin unloads: no timer fires any more and nothing is scheduled or dealt with afterwards. */
  stop() {
    this.stopped = true;
    for (const t of this.timers.values()) window.clearTimeout(t);
    this.timers.clear();
  }

  private schedule(path: string, ms = SETTLE_MS) {
    if (this.stopped) return;
    window.clearTimeout(this.timers.get(path));
    this.timers.set(
      path,
      window.setTimeout(() => {
        this.timers.delete(path);
        void this.process(path);
      }, ms),
    );
  }

  private forget(path: string) {
    window.clearTimeout(this.timers.get(path));
    this.timers.delete(path);
    this.seen.delete(path);
    this.orphans.delete(path);
    this.unresolved.delete(path);
    this.conflicts.delete(path);
    this.firstSeen.forget(path);
    this.arrived.forget(path);
    for (const [target] of [...this.waiting].filter(([, job]) => !this.seenJob(job))) this.waiting.delete(target);
    this.changed();
  }

  private seenJob(job: string) {
    return [...this.seen.values()].some((s) => s.job === job);
  }

  private changed() {
    this.plugin.settingsViews.refresh(["improve"]);
  }

  /** The valid proposals seen so far as recipes with their job ID, for `checkJobs` (they close improvement jobs). */
  proposals(): RecipeView[] {
    return [...this.seen.values()].filter((s) => s.valid).map((s) => s.recipe);
  }

  /** What the page shows for a recipe (src/improveOffer.ts `markPage`). */
  mark(recipes: RecipeView[]): RecipeView[] {
    const cards = cardMap(this.orphans.values());
    return markPage(
      recipes,
      this.jobs,
      (path) => this.waiting.get(path),
      (id) => this.seenJob(id),
      (path) => cards.get(path),
    );
  }

  /** After the jobs were checked: discards and timeouts are written into their notes, old jobs are tidied up. */
  afterReconcile(pending: readonly Job[]) {
    return afterJobs(this.plugin, pending, (id) => this.seenJob(id));
  }

  /** Look at a proposal again soon (its job gave up the review, #146). */
  look(path: string) {
    this.schedule(path, SETTLE_MS);
  }

  /** A retry started a new run (src/improveTarget.ts). */
  rebind(from: string, to: string) {
    return rebind(this.plugin, from, to);
  }

  /**
   * The jobs changed on another device: a proposal that waited for its job (still within its waiting time, or a card
   * "claimed" by a note) is looked at again once its job is known; a job of this device discarded there is settled.
   */
  jobsChanged() {
    void settleDiscarded(this.plugin);
    const known = new Set(this.jobs.map((j) => j.id));
    for (const path of this.unresolved) {
      const card = this.orphans.get(path)?.kind;
      if (card === "orphan" || card === "invalid" || card === "failed" || card === "gone") continue;
      const wait = card === "waiting" || card === "diverged";
      if (known.has(this.seen.get(path)?.job ?? "") && (wait || !this.timers.has(path))) this.schedule(path, SETTLE_MS);
    }
  }

  /** Proposals without a recipe or invalid ones, for the import area. */
  orphanList(): Orphan[] {
    return [...this.orphans.values()];
  }

  private async dropJob(id: string) {
    if (this.jobs.some((j) => j.id === id)) await this.plugin.save({ jobs: this.jobs.filter((j) => j.id !== id) });
  }

  // ------------------------------------------------------------------ One proposal

  private async process(path: string) {
    if (this.stopped) return;
    if (this.busy.has(path)) return this.schedule(path);
    this.busy.add(path);
    try {
      await this.handle(path);
    } catch (e) {
      console.error("Better Cooking: could not deal with an improvement", path, e);
    } finally {
      this.busy.delete(path);
    }
  }

  /** Deals with one proposal file (events, the scan, and tests). */
  async handle(path: string) {
    const file = fileAt(this.plugin, path);
    if (!file) return this.forget(path);
    const p = this.plugin;
    const read = readProposal(await this.app.vault.read(file), p.noteFormat().fields, path, p.noteFormat());
    const first = this.firstSeen.first(path);
    const title = schemaFromRecipe(read.recipe).title;
    this.seen.set(path, {
      job: read.job,
      valid: read.valid,
      recipe: { ...read.recipe, job: read.job, importState: read.state, images: [], imageSrcs: [] },
    });
    if (!read.valid) {
      // Nothing is acted on and nothing is looked up: the file waits as a card until the user discards it.
      this.orphans.set(path, { path, job: read.job, title, kind: "invalid" });
      return this.changed();
    }
    const job = this.jobs.find((j) => j.id === read.job);
    if ((job && letGo(job)) || replacedRun(this.jobs, read.job)) {
      // The note was deleted on purpose, the proposal was discarded elsewhere (#160), or a retry replaced this run.
      await trashProposal(p, file, read.job);
      if (job?.dropped) await this.dropJob(read.job);
      return this.forget(path);
    }
    const target = await findTarget(p, read.job, job?.improve === true);
    if (this.stopped) return;
    if (!target) return this.noTarget(file, read, title, first, job);
    // The note came after the proposal waited: its device may still apply it (`toReview`); kept over a restart.
    if (this.unresolved.has(path)) this.arrived.first(path);
    this.orphans.delete(path);
    if (read.state === "fehler")
      return failedProposal(this.reviewHost(), file, read, target.file, startedHere(job, deviceId(this.app)));
    this.unresolved.delete(path);
    const plan = await planProposal(p, file, target.file);
    if (!plan) return this.changed();
    if (this.stopped) return;
    const decision = improveDecision({
      job,
      thisDevice: deviceId(this.app),
      editedChanged: plan.editedChanged,
      findings: read.findings,
    });
    if (decision === "apply" && this.waitingForImages(path, read, first)) return;
    if (decision === "apply") return this.autoApply(file, target.file, read);
    await this.toReview(file, target.path, read, job, first);
  }

  /**
   * The user decides: the job keeps the review (proposal and note) in data.json until it is applied or discarded. A
   * job another device started gets time first (the starting device applies it if it can); the page shows a hint.
   */
  private async toReview(file: TFile, target: string, read: Proposal, job: Job | undefined, first: number) {
    // A job unknown here whose note came late: its device gets the time first, from the note's arrival (#156).
    const arrived = this.arrived.peek(file.path);
    const late = !job && arrived !== undefined;
    const other = !!job?.improve && !job.review && !jobFailed(job) && !startedHere(job, deviceId(this.app));
    if ((late || other) && Date.now() - Math.max(first, arrived ?? 0) < FOREIGN_WAIT_MS) {
      this.waiting.set(target, read.job);
      this.schedule(file.path, LATER_MS);
      return this.changed();
    }
    this.waiting.delete(target);
    // A job this device does not know gets the processor that the settings would use.
    const chosen = this.plugin.settings.processor;
    const jobs = withReview(
      this.jobs,
      read.job,
      { proposal: file.path, target },
      Date.now(),
      chosen === "github" ? "github" : "claude",
    );
    if (jobs !== this.jobs) await this.plugin.save({ jobs });
    this.changed();
  }

  /** No note: wait (it may sync later), then show the card (src/improveNoNote.ts decides). */
  private async noTarget(file: TFile, read: Proposal, title: string, first: number, job: Job | undefined) {
    this.unresolved.add(file.path);
    if (Date.now() - first < GRACE_MS) return this.schedule(file.path, LATER_MS);
    const mine = startedHere(job, deviceId(this.app));
    const r = await judgeNoNote(this.plugin, { path: file.path, read, title, first, job, mine });
    if (this.stopped) return;
    if ("trash" in r) {
      await trashProposal(this.plugin, file, read.job);
      if (mine) await this.dropJob(read.job);
      return this.forget(file.path);
    }
    this.orphans.set(file.path, r.card);
    if (r.recheck !== undefined) this.schedule(file.path, r.recheck);
    this.changed();
  }

  /** The proposal names an image that is not in the vault yet: look again soon, for a minute. */
  private waitingForImages(path: string, read: Proposal, first: number): boolean {
    if (Date.now() - first > IMAGES_WAIT_MS) return false;
    const { cover, timeline } = imagesOf(this.plugin, read.job);
    if ((read.recipe.image && !cover) || (read.recipe.timeline && !timeline)) {
      this.schedule(path, RETRY_MS);
      return true;
    }
    return false;
  }

  private async autoApply(file: TFile, target: TFile, read: Proposal) {
    const r = await mergeProposal(this.plugin, file, target, []);
    if (r.kind === "conflict") {
      const n = (this.conflicts.get(file.path) ?? 0) + 1;
      this.conflicts.set(file.path, n);
      if (n < MAX_CONFLICTS) return this.schedule(file.path, SETTLE_MS * 2);
    }
    if (r.kind === "conflict" || r.kind === "allKept" || r.kind === "gone") {
      // The note keeps changing: leave the decision to the user.
      return this.toReview(file, target.path, read, undefined, 0);
    }
    await this.dropJob(read.job);
    this.forget(file.path);
    if (r.kind === "written") {
      const text = tr("improved", { title: r.title });
      noticeWithAction(text, { label: tr("undo"), run: () => void undoImproved(this.plugin, target, r) }, 10_000);
    }
  }

  // ------------------------------------------------------------------ What the recipe page and the import area use
  // The dialog's and the cards' calls are in src/improveReview.ts; they work on the state of this service.

  preview(targetPath: string, view?: ProposalView) {
    return previewProposal(this.reviewHost(), targetPath, view);
  }

  cancel(_path: string) {
    // Nothing runs in the background of a preview.
  }

  apply(targetPath: string, replace: Part[], view?: ProposalView, skip?: Part[]) {
    return applyReview(this.reviewHost(), targetPath, replace, view, skip);
  }

  discard(targetPath: string, view?: ProposalView) {
    return discardReview(this.reviewHost(), targetPath, view);
  }

  /** "Save as a new recipe", "Discard" or "View and apply" on a card. */
  orphan(path: string, what: "save" | "discard" | "view") {
    return orphanAction(this.reviewHost(), path, what);
  }

  private reviewHost(): ReviewHost {
    return {
      plugin: this.plugin,
      reviewOf: async (target) => {
        const note = fileAt(this.plugin, target);
        return reviewFor(this.jobs, { path: target, job: note ? await jobOfNote(this.plugin, note) : undefined });
      },
      orphanAt: (path) => this.orphans.get(path),
      forget: (path) => this.forget(path),
      dropJob: (id) => this.dropJob(id),
      recheck: (path) => this.schedule(path, SETTLE_MS),
    };
  }

  /** What the App gets (src/improveHost.ts). */
  host(notify: (message: string) => void): ImproveHost {
    return improveHost(this, notify);
  }
}
