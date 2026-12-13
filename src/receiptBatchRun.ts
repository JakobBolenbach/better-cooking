// The run of several receipts (issues #551, #594, #601) as an object that belongs to the open view, not to the page: which receipt is its turn, what became of the
// ones before, what is shown for this one (being read, the offer of the own AI, the review, "Read all" going) and what the AI has read ahead (`pre`, without
// picture bytes). The page only shows `store` and calls the methods; leaving the page and coming back finds the same state, and the requests go on meanwhile.
// Every change of turn is counted (`turn`): an answer, a click or a stale handler of an earlier turn does nothing. `dispose` (the view closes) ends it all.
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
  /** The host's functions, set by the page on every render (the latest). */
  api: ReceiptsApi | undefined;
  files: PickedFile[] = [];
  /** Counts the turns; what was started in an earlier turn finds it changed. */
  turn = 0;
  /** The own AI is reading this receipt: the run does not move on meanwhile. */
  aiBusy = false;
  private stopAsked = false;
  private disposed = false;
  /** What the receipts of a click on "Read all" became until their turn comes: the answer or the failure, without bytes (fetched again at the turn). */
  private readonly pre = new Map<number, Held>();

  get state(): BatchState {
    return this.store.get();
  }
  get done(): boolean {
    return this.state.index >= this.files.length;
  }
  private live(at: number): boolean {
    return !this.disposed && at === this.turn;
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
    this.files = files;
    this.load();
  }
  /** Nothing runs any more (the summary was left, or a new run starts). */
  reset(): void {
    this.turn++;
    this.pre.clear();
    this.aiBusy = false;
    this.stopAsked = false;
    this.files = [];
    this.store.patch({ ...EMPTY });
  }
  /** The view closes: the run ends, late answers are dropped, nothing is kept. */
  dispose(): void {
    this.disposed = true;
    this.stopAsked = true;
    this.turn++;
    this.pre.clear();
  }

  /** The receipt of `at` is over with `r`: the next turn begins. */
  finish(r: BatchResult, at = this.turn): void {
    if (!this.live(at)) return;
    this.turn++;
    this.store.patch({
      leaving: false,
      results: [...this.state.results, r],
      index: this.state.index + 1,
      phase: { kind: "reading" },
    });
    this.load();
  }
  skip(): void {
    const file = this.files[this.state.index];
    if (!this.aiBusy && !this.done && file) this.finish({ name: file.name, verdict: "skipped" });
  }
  /** Back and Esc: the rest is not looked at, the summary comes; with answers of the AI waiting the page asks first, and `confirmed` is its "yes". */
  stop(confirmed = false, at = this.turn): void {
    if (!this.live(at) || this.aiBusy || this.done) return;
    if (!confirmed && this.state.held > 0) return this.store.patch({ leaving: true });
    const read = { has: (i: number) => !!this.pre.get(i)?.ok, message: tr("receiptsBatchReadUnsaved") };
    const results = endRun(this.state.results, this.files, this.state.index, tr("receiptsBatchStopped"), read);
    this.pre.clear();
    this.turn++;
    this.store.patch({ leaving: false, results, index: this.files.length, phase: { kind: "reading" }, held: 0 });
  }
  keepGoing(): void {
    this.store.patch({ leaving: false });
  }
  /** The phase the page shows moved on (a draft for the review, a replaced draft); an earlier turn's handler does nothing. */
  show(phase: Phase, at = this.turn): void {
    if (this.live(at)) this.setPhase(phase);
  }

  /** The file of the turn is read here and only here, one at a time; what the AI read ahead is taken from `pre`. */
  private load(): void {
    const at = this.turn;
    const index = this.state.index;
    const file = this.files[index];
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
    return aiRunFrom(this.files, this.state.index, (i) => this.pre.has(i));
  }
  /** The click on "Read with my AI" of the receipt alone: one request; a failure keeps the offer and says why. */
  async readOne(source: AiSource, aiId: string | undefined, at = this.turn): Promise<void> {
    const phase = this.state.phase;
    if (!this.live(at) || this.aiBusy || phase.kind !== "offer" || !this.api) return;
    this.aiBusy = true;
    this.setPhase({ ...phase, busy: true, message: "" });
    const out: ReadOutcome = await this.api
      .readWithAi(source, aiId)
      .catch(() => ({ ok: false as const, message: tr("receiptsErrRead") }));
    this.aiBusy = false;
    if (!this.live(at)) return;
    if (out.ok) this.setPhase({ kind: "review", draft: out.draft, n: 0 });
    else this.setPhase({ ...phase, busy: false, message: out.message });
  }
  /**
   * The one click on "Read all N with my AI": the receipts the click covers are asked one after the other, each with its own request, all to `aiId`. Nothing moves
   * on meanwhile (`aiBusy`), so no answer can reach another receipt; the review starts when all are read, or after a stop.
   */
  readAll(source: AiSource, aiId: string | undefined, at = this.turn): void {
    if (!this.live(at) || this.aiBusy || this.done || this.state.phase.kind !== "offer" || !this.api) return;
    const turns = this.aiTurns();
    this.aiBusy = true;
    this.stopAsked = false;
    void collectReads({
      api: this.api,
      files: this.files,
      turns,
      first: source,
      aiId,
      go: () => !this.disposed && !this.stopAsked,
      step: (k) =>
        this.show(
          { kind: "collect", at: k, of: turns.length, name: this.files[turns[k]].name, stopping: this.stopAsked },
          at,
        ),
      done: (turn, out) => {
        if (this.disposed) return;
        this.pre.set(turn, out);
        this.syncHeld();
      },
    }).finally(() => {
      this.aiBusy = false;
      if (!this.live(at)) return;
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
