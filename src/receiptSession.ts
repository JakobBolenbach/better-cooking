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
  /** The page was given its first step (the preview's start); later shows of the page keep what the session holds. */
  seeded: boolean;
}

const IDLE: ImportState = { busy: false, message: "", note: "", pasted: false };

export class ReceiptSession extends Store<SessionState> {
  readonly run = new BatchRun();
  /** One read of the import step at a time, also between two events before the page shows that it is busy. */
  going = false;
  private closed = false;
  /** The corrections of the review of `draft` (the draft object is the key: a replaced draft is a new review). */
  private memo: { draft: ReceiptDraft; state: Partial<ReviewState> } | undefined;
  constructor() {
    super({ step: { kind: "import" }, imp: IDLE, seeded: false });
  }
  /** The first step of the page, once per session (the preview's `start` and `startFiles`). */
  seed(step: Step | undefined, api: ReceiptsApi): void {
    if (this.get().seeded) return;
    this.patch({ seeded: true });
    if (step) this.setStep(step, api);
  }
  /** The page shows `step`; leaving a run for another step ends its state. */
  setStep(step: Step, api?: ReceiptsApi): void {
    if (api) this.run.api = api;
    if (step.kind === "batch") this.run.start(step.files);
    else if (this.get().step.kind === "batch") this.run.reset();
    // What the import step had chosen is spent once another step is shown.
    this.memo = undefined;
    this.patch(step.kind === "import" ? { step } : { step, imp: IDLE });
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
    if (this.going || this.run.aiBusy || this.closed) return;
    this.going = true;
    this.run.aiBusy = true;
    this.patch({ again: { draft, busy: true, message: "" } });
    const out: ReadOutcome = await api
      .readWithAi(source, aiId)
      .catch(() => ({ ok: false as const, message: tr("receiptsErrRead") }));
    this.going = false;
    this.run.aiBusy = false;
    if (this.closed) return;
    this.patch({ again: { draft, busy: false, message: out.ok ? "" : out.message } });
    if (out.ok) take(out.draft);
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
    this.patch({ step: { kind: "import" }, imp: IDLE, again: undefined });
  }
}

/** The quiet line that tells a run is going or waits, or undefined when none does. */
export function runHint(s: ReceiptSession): string | undefined {
  const { step, imp } = s.get();
  if (step.kind === "batch") {
    const b = s.run.state;
    if (s.run.done) return undefined;
    if (b.phase.kind === "collect") return tr("receiptsBatchAllProgress", { n: b.phase.at + 1, total: b.phase.of });
    if (b.held > 0) return tr("receiptsRunHeld", { count: b.held });
    return tr("receiptsRunAt", { n: b.index + 1, total: s.run.files.length });
  }
  if (step.kind === "review") return tr("receiptsRunOne");
  if (imp.busy) return tr("receiptsRunReading");
  return undefined;
}
