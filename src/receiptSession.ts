// What the page "Receipts" holds for the open view (issue #601): the step it shows (import, a review, the run of several receipts, saved), what the import step has
// chosen and is reading with the own AI, and the run itself (src/receiptBatchRun.ts). The view creates one session and passes it to the page, so that leaving the page
// and coming back shows the same state while the requests go on. Closing the view ends it (`dispose`); nothing is written to disk. `runHint` is the quiet line
// for the entries of the page. No Obsidian, no Preact. Tested in tests/receiptRun.test.tsx.
import { tr } from "./i18n";
import { BatchRun } from "./receiptBatchRun";
import type { Receipt } from "./receipts/types";
import type { AiSource, ReadOutcome, ReceiptDraft, SaveOutcome } from "./receiptsService";
import { Store } from "./runStore";
import type { PickedFile, ReceiptsApi } from "./ui/receiptsUi";

export type Step =
  | { kind: "import" }
  | { kind: "review"; draft: ReceiptDraft; n: number }
  | { kind: "batch"; files: PickedFile[]; rest: PickedFile[] }
  | { kind: "saved"; saved: Extract<SaveOutcome, { ok: true }> };

/** What the import step has chosen and is doing with it. */
export interface ImportState {
  busy: boolean;
  message: string;
  /** What the AI route would read, from the file just handled; set only when the file could not be read without the AI. */
  pending?: AiSource;
  /** The request on its way is the own AI's (not a local read): the hint says so. */
  ai: boolean;
  note: string;
  /** Whether the chosen file was pasted. */
  pasted: boolean;
}

/** What the user did in the review of a draft: the corrected receipt, which line is which, the selection and the box "Keep the original". */
export interface ReviewState {
  receipt: Receipt;
  ids: number[];
  hints: string[];
  revs: number[];
  selected: ReadonlySet<number>;
  keep: boolean;
}

/** The AI read of the same file in a review (`draft` is the review it belongs to): its own request is on the way, or why the last one failed. */
export interface ReadAgain {
  draft: ReceiptDraft;
  busy: boolean;
  message: string;
}

export interface SessionState {
  step: Step;
  imp: ImportState;
  /** The AI read of the same file in the review that is open. */
  again?: ReadAgain;
  /** The review of this draft is being saved: nothing else is saved or left meanwhile, also not after the page was shown again. */
  saving?: ReceiptDraft;
  /** The page was given its first step (the preview's start); later shows of the page keep what the session holds. */
  seeded: boolean;
}

const IDLE: ImportState = { busy: false, ai: false, message: "", note: "", pasted: false };

export class ReceiptSession extends Store<SessionState> {
  readonly run = new BatchRun(() => this.going);
  /** One read of the import step at a time, also between two events before the page shows that it is busy. */
  going = false;
  private closed = false;
  /** The corrections of the review of `draft` (the draft object is the key: a replaced draft is a new review). */
  private memo: { draft: ReceiptDraft; state: Partial<ReviewState> } | undefined;
  constructor() {
    super({ step: { kind: "import" }, imp: IDLE, seeded: false });
  }
  /** Counts the changes of the step: a read of the import step that was started before one is not taken. */
  private reads = 0;
  /** The files dropped on the purchase history for the import step: it takes them once (`takeDrop`). */
  drop: PickedFile[] | undefined;
  /** Gives the dropped files once, then nothing, so that no later show of the import step opens them again. */
  takeDrop(): PickedFile[] | undefined {
    const files = this.drop;
    this.drop = undefined;
    return files;
  }
  /** The page is shown (a late result that finds it gone leaves no finished page behind). */
  shown = false;
  /** The host's functions, given by the page on every render. */
  bind(api: ReceiptsApi): void {
    this.run.bind(api);
  }
  /** The first step of the page, once per session (the preview's `start` and `startFiles`). */
  seed(step: Step | undefined): void {
    if (this.get().seeded) return;
    this.patch({ seeded: true });
    if (step) this.setStep(step);
  }
  /** A read of the import step starts: the token is given back to `takes`. */
  readToken(): number {
    return this.reads;
  }
  /** Whether the result of the read with `token` may still be shown: the page is still on the import step it was started on. */
  takes(token: number): boolean {
    return !this.closed && token === this.reads && this.get().step.kind === "import";
  }
  /** The page shows `step`; leaving a run for another step ends its state. */
  setStep(step: Step): void {
    this.reads++;
    this.drop = undefined;
    if (step.kind === "batch") this.run.start(step.files);
    else if (this.get().step.kind === "batch") this.run.reset();
    // What the import step had chosen is spent once another step is shown.
    this.memo = undefined;
    this.patch(step.kind === "import" ? { step, again: undefined } : { step, imp: IDLE, again: undefined });
  }
  /** What the user did in the review of `draft`, to show it again when the page is shown again (#601). */
  recall(draft: ReceiptDraft): Partial<ReviewState> | undefined {
    return this.memo?.draft === draft ? this.memo.state : undefined;
  }
  remember(draft: ReceiptDraft, part: Partial<ReviewState>): void {
    this.memo = { draft, state: { ...(this.memo?.draft === draft ? this.memo.state : {}), ...part } };
  }
  /**
   * The click on "Read with my AI" in a review (the same file again): one paid request at a time for the whole view, so a second click, also after the page was
   * shown again, does nothing; `take` gets the new draft.
   */
  async readAgain(
    api: ReceiptsApi,
    draft: ReceiptDraft,
    source: AiSource,
    aiId: string | undefined,
    take: (d: ReceiptDraft) => void,
  ) {
    if (this.going) return;
    const hold = this.run.lock();
    if (!hold) return;
    this.going = true;
    this.patch({ again: { draft, busy: true, message: "" } });
    let out: ReadOutcome;
    try {
      out = await api.readWithAi(source, aiId);
    } catch {
      out = { ok: false, message: tr("receiptsErrRead") };
    } finally {
      this.going = false;
      this.run.unlock(hold);
    }
    if (this.closed) return;
    // Only a failure keeps the draft (for its message); it is gone with the next step. A good answer leaves nothing behind.
    this.patch({ again: out.ok ? undefined : { draft, busy: false, message: out.message } });
    if (out.ok) take(out.draft);
  }
  /** The save of the review of `draft`: one at a time for the whole view; undefined when one is on its way already. */
  async save(save: () => Promise<SaveOutcome>, draft: ReceiptDraft): Promise<SaveOutcome | undefined> {
    if (this.get().saving || this.closed) return undefined;
    this.patch({ saving: draft });
    try {
      return await save();
    } finally {
      this.patch({ saving: undefined });
    }
  }
  setImport(part: Partial<ImportState>): void {
    this.patch({ imp: { ...this.get().imp, ...part } });
  }
  clearImport(): void {
    this.patch({ imp: IDLE });
  }
  /** Same changes as `subscribe`, also for the run. */
  watch(l: () => void): () => void {
    const stops = [this.subscribe(l), this.run.store.subscribe(l)];
    return () => stops.forEach((s) => s());
  }
  /** The view closes: the run ends and nothing stays. */
  dispose(): void {
    this.closed = true;
    this.memo = undefined;
    this.run.dispose();
    this.patch({ step: { kind: "import" }, imp: IDLE, again: undefined, saving: undefined });
  }
}

/** The quiet line that tells a run is going or waits, or undefined when none does. It says what is the case: the AI reads (a paid request is on its way), or receipts wait for the user. */
export function runHint(s: ReceiptSession): string | undefined {
  const { step, imp, again } = s.get();
  if (step.kind === "batch") {
    const b = s.run.state;
    if (s.run.done) return undefined;
    const n = b.index + 1;
    const total = s.run.files.length;
    const reading =
      b.phase.kind === "offer"
        ? b.phase.busy
        : b.phase.kind === "review" && again?.draft === b.phase.draft && again.busy;
    if (b.phase.kind === "collect") return tr("receiptsBatchAllProgress", { n: b.phase.at + 1, total: b.phase.of });
    if (reading) return tr("receiptsBatchAllProgress", { n, total });
    // The receipts read by the AI that nobody has looked at: those ahead (`held`) and the one in the review.
    const waiting = b.held + (b.phase.kind === "review" ? 1 : 0);
    if (b.held > 0) return tr("receiptsRunHeld", { count: waiting });
    return tr("receiptsRunAt", { n, total });
  }
  if (step.kind === "review")
    return again?.draft === step.draft && again.busy ? tr("receiptsRunReading") : tr("receiptsRunOne");
  if (imp.busy && imp.ai) return tr("receiptsRunReading");
  return undefined;
}
