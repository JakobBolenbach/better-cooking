// Several receipts at once (ADR 0014, issue #551): the files are read one after the other, each when it is its turn (route 1, local, no request), and the
// review steps through them ("Receipt 2 of 5") with Save and Skip. A receipt that was not read here (a picture, a PDF without text) stands in the run with the
// offer of the own AI; that is its own click with the text before it, and nothing is sent for the other receipts. At the end a summary. The state of the
// run is here, what a receipt became is src/receiptBatch.ts. Part of src/ui/receiptsPage.tsx.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { endRun, type BatchResult } from "../receiptBatch";
import { withReadableTime } from "../receipts/dateForms";
import type { AiSource, ReadOutcome, ReceiptDraft } from "../receiptsService";
import { PageTitle } from "./pageTitle";
import { BatchOffer } from "./receiptBatchOffer";
import { BatchSummary } from "./receiptBatchSummary";
import { ReceiptReview } from "./receiptReview";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import { useReviewLeave } from "./useReviewLeave";

type Phase =
  | { kind: "reading" }
  | { kind: "offer"; source: AiSource; note: { text: string; quiet: boolean } }
  | { kind: "review"; draft: ReceiptDraft; n: number };

export function ReceiptBatch(p: {
  api: ReceiptsApi;
  files: PickedFile[];
  /** How many files the cap left out (told once at the top). */
  left: number;
  onAnother: () => void;
  /** Leaves the page (Back on the summary). */
  onBack: () => void;
  backLabel?: string;
  onHistory?: () => void;
  registerBack?: (back: (() => void) | null) => void;
}) {
  const total = p.files.length;
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<BatchResult[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "reading" });
  const done = index >= total;
  /** The next receipt, or the summary after the last one. */
  const finish = (r: BatchResult) => {
    setResults([...results, r]);
    setIndex(index + 1);
    setPhase({ kind: "reading" });
  };
  const file = p.files[index];
  const skip = () => file && finish({ name: file.name, verdict: "skipped" });
  /** Back and Esc: the rest is not looked at, the summary comes. */
  const stop = () => {
    setResults(endRun(results, p.files, index, tr("receiptsBatchStopped")));
    setIndex(total);
  };
  // The file of the turn is read here and only here: one at a time, the bytes of the one before are gone.
  useEffect(() => {
    if (phase.kind !== "reading" || done) return;
    let live = true;
    void (async () => {
      const out: ReadOutcome = await p.api
        .readFile(file)
        .catch(() => ({ ok: false as const, message: tr("receiptsErrRead") }));
      if (!live) return;
      if (out.ok) setPhase({ kind: "review", draft: out.draft, n: 0 });
      else if (out.aiSource)
        setPhase({ kind: "offer", source: out.aiSource, note: { text: out.message, quiet: !!out.quiet } });
      else finish({ name: file.name, verdict: "unreadable", message: out.message });
    })();
    return () => void (live = false);
  }, [index, phase.kind]);
  const review = phase.kind === "review" ? phase : undefined;
  const out = useReviewLeave({
    read: review ? withReadableTime(review.draft.receipt) : undefined,
    n: review ? review.n : -1,
    toImport: (how) => (how === "stop" ? stop() : skip()),
    back: "stop",
    register: p.registerBack,
  });
  // The progress line takes the focus when the turn moves on, so that a screen reader and the keyboard start at the new receipt.
  const head = useRef<HTMLParagraphElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (moved.current) head.current?.focus();
    moved.current = true;
  }, [index]);
  const wide = `rz-uebersicht rz-seite-schmal rz-bon-seite${review ? " rz-bon-pruefung" : ""}`;
  if (done)
    return (
      <div class={wide}>
        <PageTitle title={tr("pageReceipts")} onBack={p.onBack} backLabel={p.backLabel} />
        <BatchSummary results={results} onOpenNote={p.api.openNote} onAnother={p.onAnother} onHistory={p.onHistory} />
      </div>
    );
  const of = { n: index + 1, total };
  return (
    <div class={wide}>
      <PageTitle
        title={review ? tr("receiptsReviewTitle") : tr("pageReceipts")}
        onBack={review ? () => out.leave("stop") : stop}
        backLabel={review ? tr("pageReceipts") : p.backLabel}
      />
      <p class="rz-bon-folge" role="status" tabIndex={-1} ref={head}>
        <strong>{tr(phase.kind === "reading" ? "receiptsBatchReading" : "receiptsBatchOf", of)}</strong>
        <span class="rz-leise">{file.name}</span>
      </p>
      {index === 0 && p.left > 0 && (
        <p class="rz-leise">{tr("receiptsBatchCapped", { max: total, total: total + p.left, left: p.left })}</p>
      )}
      {phase.kind === "offer" && (
        <BatchOffer
          key={index}
          api={p.api}
          source={phase.source}
          note={phase.note}
          onDraft={(draft) => setPhase({ kind: "review", draft, n: 0 })}
          onSkip={skip}
        />
      )}
      {review && (
        <ReceiptReview
          key={`${index}-${review.n}`}
          draft={review.draft}
          api={p.api}
          discardLabel={tr("receiptsBatchSkip")}
          leave={out.leaveProps}
          onSaved={(saved) =>
            out.accept(review.n) &&
            finish({
              name: file.name,
              verdict: "saved",
              saved: { chain: saved.chain, date: saved.date, totalCents: saved.totalCents, path: saved.path },
            })
          }
          // A replaced draft (the AI read of the same file) is a new review.
          onReplace={(draft) => {
            out.reset();
            setPhase({ kind: "review", draft, n: review.n + 1 });
          }}
        />
      )}
    </div>
  );
}
