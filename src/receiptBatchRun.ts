// The run of several receipts (issues #551, #594, #601) as an object that belongs to the open view, not to the page: which receipt is its turn, what became of the
// ones before, what is shown for this one (being read, the offer of the own AI, the review, "Read all" going) and what the AI has read ahead (`pre`, without
// picture bytes). The page only shows `store` and calls the methods; leaving the page and coming back finds the same state, and the requests go on meanwhile.
// Every change of turn is counted (`turn`): an answer, a click or a stale handler of an earlier turn does nothing. Every run has a generation (`gen`, new at `start`,
// `reset` and `dispose`): what an older run started (a collect of "Read all", a single read, the lock) ends with it and cannot touch the next one. The picture
// bytes of the receipt that is open (its draft, in the review or the offer) stay in memory while the view is open, those of the others are not kept (`lean`).
// No Obsidian, no Preact. Tested in tests/receiptRun.test.tsx.
import { tr } from "./i18n";
import { aiRunFrom, endRun, type BatchResult } from "./receiptBatch";
import { collectReads, restore, type Held } from "./receiptCollect";
import type { AiSource, ReadOutcome, ReceiptDraft } from "./receiptsService";
import { Store } from "./runStore";
import type { PickedFile, ReceiptsApi } from "./ui/receiptsUi";

export type Phase =
  | { kind: "reading" }
  /** The offer of the own AI for this receipt; `busy`: its own request is on the way, `message`: why the last one failed. */
  | { kind: "offer"; source: AiSource; note: { text: string; quiet: boolean }; busy?: boolean; message?: string }
  | { kind: "review"; draft: ReceiptDraft; n: number }
  /** "Read all N with my AI" is going: receipt `at` of `of` is asked now; `stopping`: a stop was asked, the request on its way ends it. */
  | { kind: "collect"; at: number; of: number; name: string; stopping: boolean };

/** A paid request on its way, of the run `gen`. */
export interface Hold {
  readonly gen: number;
}

export interface BatchState {
  index: number;
  results: BatchResult[];
  phase: Phase;
  /** Back or Esc was asked while paid answers wait that nobody has looked at: the page asks first. */
  leaving: boolean;
  /** The receipts the AI has read and the review has not come to yet. */
  held: number;
}

const EMPTY: BatchState = { index: 0, results: [], phase: { kind: "reading" }, leaving: false, held: 0 };

export class BatchRun {
  readonly store = new Store<BatchState>(EMPTY);
  private api: ReceiptsApi | undefined;
  private fileList: PickedFile[] = [];
  /** Counts the turns; what was started in an earlier turn finds it changed. */
  private turnNo = 0;
  /** Counts the runs. */
  private gen = 0;
  /** The paid requests on their way (the own AI reads this receipt, "Read all" goes, the review's or the import step's read): none is started beside them. A run that ends leaves its holds until the request has returned. */
  private readonly holds = new Set<Hold>();
  private stopAsked = false;
  private disposed = false;
  /** A paid request of the host outside the run (the import step) is on its way. */
  constructor(private readonly elsewhere: () => boolean = () => false) {}
  /** The host's functions, given by the page on every render (the latest). */
  bind(api: ReceiptsApi): void {
    this.api = api;
  }
  get turn(): number {
    return this.turnNo;
  }
  get files(): readonly PickedFile[] {
    return this.fileList;
  }
  /** A paid request of the current run is on its way: the run does not move on meanwhile. */
  get locked(): boolean {
    return [...this.holds].some((h) => h.gen === this.gen);
  }
  /** Takes the one lock for a paid request of this view (also the review's); undefined: another one is on its way. Give the result to `unlock`. */
  lock(): Hold | undefined {
    if (this.holds.size > 0 || this.elsewhere() || this.disposed) return undefined;
    const hold = { gen: this.gen };
    this.holds.add(hold);
    return hold;
  }
  /** Releases the hold when its request has returned. */
  unlock(hold: Hold): void {
    this.holds.delete(hold);
  }
  /** What the receipts of a click on "Read all" became until their turn comes: the answer or the failure, without bytes (fetched again at the turn). */
  private readonly pre = new Map<number, Held>();

  get state(): BatchState {
    return this.store.get();
  }
  get done(): boolean {
    return this.state.index >= this.fileList.length;
  }
  private live(at: number): boolean {
    return !this.disposed && at === this.turnNo;
  }
  private syncHeld(): void {
    this.store.patch({ held: [...this.pre.values()].filter((h) => h.ok).length });
  }
  private setPhase(phase: Phase): void {
    this.store.patch({ phase });
  }

  /** A new run over `files`; the first receipt is read at once. */
  start(files: PickedFile[]): void {
    this.reset();
    this.fileList = files;
    this.load();
  }
  /** Nothing runs any more (the summary was left, or a new run starts): a collect that goes on ends, its answers are dropped. */
  reset(): void {
    this.end();
    this.fileList = [];
    this.store.patch({ ...EMPTY });
  }
  /** The view closes: the run ends, late answers are dropped, nothing is kept. */
  dispose(): void {
    this.disposed = true;
    this.end();
  }
  private end(): void {
    this.gen++;
    this.turnNo++;
    this.stopAsked = true;
    this.pre.clear();
  }

  /** The receipt of `at` is over with `r`: the next turn begins. */
  finish(r: BatchResult, at = this.turnNo): void {
    if (!this.live(at)) return;
    this.turnNo++;
    this.store.patch({
      leaving: false,
      results: [...this.state.results, r],
      index: this.state.index + 1,
      phase: { kind: "reading" },
    });
    this.load();
  }
  skip(at = this.turnNo): void {
    const file = this.fileList[this.state.index];
    if (this.live(at) && !this.locked && !this.done && file) this.finish({ name: file.name, verdict: "skipped" }, at);
  }
  /** Back and Esc: the rest is not looked at, the summary comes; with answers of the AI waiting the page asks first, and `confirmed` is its "yes". */
  stop(confirmed = false, at = this.turnNo): void {
    if (!this.live(at) || this.locked || this.done) return;
    if (!confirmed && this.state.held > 0) return this.store.patch({ leaving: true });
    const read = { has: (i: number) => !!this.pre.get(i)?.ok, message: tr("receiptsBatchReadUnsaved") };
    const results = endRun(this.state.results, this.fileList, this.state.index, tr("receiptsBatchStopped"), read);
    this.pre.clear();
    this.turnNo++;
    this.store.patch({ leaving: false, results, index: this.fileList.length, phase: { kind: "reading" }, held: 0 });
  }
  keepGoing(): void {
    this.store.patch({ leaving: false });
  }
  /** The phase the page shows moved on (a draft for the review, a replaced draft); an earlier turn's handler does nothing. */
  show(phase: Phase, at = this.turnNo): void {
    if (this.live(at)) this.setPhase(phase);
  }

  /** The file of the turn is read here and only here, one at a time; what the AI read ahead is taken from `pre`. */
  private load(): void {
    const at = this.turnNo;
    const index = this.state.index;
    const file = this.fileList[index];
    if (!file || !this.api) return;
    void (async () => {
      const held = this.pre.get(index);
      this.pre.delete(index);
      this.syncHeld();
      if (held?.ok) {
        const draft = await restore(held, file).catch(() => undefined);
        if (!this.live(at)) return;
        if (draft) this.setPhase({ kind: "review", draft, n: 0 });
        else this.finish({ name: file.name, verdict: "unreadable", message: tr("receiptsErrRead") }, at);
        return;
      }
      const out: ReadOutcome = await this.api!.readFile(file).catch(() => ({
        ok: false as const,
        message: tr("receiptsErrRead"),
      }));
      if (!this.live(at)) return;
      // A receipt whose request failed has its own offer again (a local read of its bytes, nothing is sent), with the reason of the failure.
      if (out.ok) this.setPhase({ kind: "review", draft: out.draft, n: 0 });
      else if (out.aiSource)
        this.setPhase({
          kind: "offer",
          source: out.aiSource,
          note: held ? { text: held.message, quiet: false } : { text: out.message, quiet: !!out.quiet },
        });
      else this.finish({ name: file.name, verdict: "unreadable", message: held?.message ?? out.message }, at);
    })();
  }

  /** The receipts a click on "Read all" covers now. */
  aiTurns(): number[] {
    return aiRunFrom(this.fileList, this.state.index, (i) => this.pre.has(i));
  }
  /** The click on "Read with my AI" of the receipt alone: one request; a failure keeps the offer and says why. */
  async readOne(source: AiSource, aiId: string | undefined, at = this.turnNo): Promise<void> {
    const phase = this.state.phase;
    if (!this.live(at) || phase.kind !== "offer" || !this.api) return;
    const hold = this.lock();
    if (!hold) return;
    this.setPhase({ ...phase, busy: true, message: "" });
    const out: ReadOutcome = await this.api
      .readWithAi(source, aiId)
      .catch(() => ({ ok: false as const, message: tr("receiptsErrRead") }));
    this.unlock(hold);
    if (hold.gen !== this.gen || !this.live(at)) return;
    if (out.ok) this.setPhase({ kind: "review", draft: out.draft, n: 0 });
    else this.setPhase({ ...phase, busy: false, message: out.message });
  }
  /**
   * The one click on "Read all N with my AI": the receipts the click covers are asked one after the other, each with its own request, all to `aiId`. Nothing moves
   * on meanwhile (the lock), so no answer can reach another receipt; the review starts when all are read, or after a stop. A new run or the end of the view ends it.
   */
  readAll(source: AiSource, aiId: string | undefined, at = this.turnNo): void {
    if (!this.live(at) || this.done || this.state.phase.kind !== "offer" || !this.api) return;
    const hold = this.lock();
    if (!hold) return;
    const gen = hold.gen;
    const turns = this.aiTurns();
    this.stopAsked = false;
    const mine = () => gen === this.gen && !this.stopAsked;
    void collectReads({
      api: this.api,
      files: this.fileList,
      turns,
      first: source,
      aiId,
      go: mine,
      step: (k) => {
        if (gen === this.gen)
          this.show(
            { kind: "collect", at: k, of: turns.length, name: this.fileList[turns[k]].name, stopping: this.stopAsked },
            at,
          );
      },
      done: (turn, out) => {
        if (gen !== this.gen) return;
        this.pre.set(turn, out);
        this.syncHeld();
      },
    }).finally(() => {
      this.unlock(hold);
      if (gen !== this.gen || !this.live(at)) return;
      // Back to the turn: its answer (or its offer after a failure) is taken from `pre`, the others are read as before.
      this.setPhase({ kind: "reading" });
      this.load();
    });
  }
  /** "Stop" while it goes: the request on its way ends, no further one is sent. */
  stopAll(): void {
    const phase = this.state.phase;
    if (phase.kind !== "collect" || this.stopAsked) return;
    this.stopAsked = true;
    this.setPhase({ ...phase, stopping: true });
  }
}
