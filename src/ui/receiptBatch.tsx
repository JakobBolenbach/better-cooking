// Several receipts at once (ADR 0014, issue #551): the files are read one after the other, each when it is its turn (route 1, local, no request), and the
// review steps through them ("Receipt 2 of 5") with Save and Skip. A receipt that was not read here (a picture, a PDF without text) stands in the run with the
// offer of the own AI: its own click with the text before it, or, where later pictures wait too, the one click "Read all N with my AI" (#594), which sends one
// request per receipt one after the other and shows "The AI is reading receipt n of N" with Stop; nothing is sent without a click. At the end a summary. The state of the
// run is src/receiptBatchRun.ts (it belongs to the open view, #601; src/ui/useBatchRun.ts reads it), what a receipt became is src/receiptBatch.ts. Part of src/ui/receiptsPage.tsx.
import { useEffect, useRef } from "preact/hooks";
import { tr } from "../i18n";
import { withReadableTime } from "../receipts/dateForms";
import { Icon } from "./icons";
import { PageTitle } from "./pageTitle";
import { BatchOffer } from "./receiptBatchOffer";
import { BatchSummary } from "./receiptBatchSummary";
import { ReceiptReview } from "./receiptReview";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";
import type { ReceiptSession } from "../receiptSession";
import { useBatchRun } from "./useBatchRun";
import { useReviewLeave } from "./useReviewLeave";

export function ReceiptBatch(p: {
  api: ReceiptsApi;
  /** The run belongs to the open view (issue #601): it goes on while the page is not shown. */
  session: ReceiptSession;
  /** The files the cap left out (named at the end, and told while the run goes on). */
  rest: PickedFile[];
  onAnother: () => void;
  /** Leaves the page (Back on the summary). */
  onBack: () => void;
  backLabel?: string;
  onHistory?: () => void;
  registerBack?: (back: (() => void) | null) => void;
  /** A warning to show (files that were dropped while this run was open are not taken). */
  notice?: string;
}) {
  const run = useBatchRun(p.session);
  const { phase, file, index, total } = run;
  const review = phase?.kind === "review" ? phase : undefined;
  const out = useReviewLeave({
    read: review ? withReadableTime(review.draft.receipt) : undefined,
    n: review ? review.n : -1,
    toImport: (how) => (how === "stop" ? run.stop() : run.skip()),
  });
  // Esc ends the run in every phase of it (with the question first after corrections in a review); on the summary it does what it does elsewhere.
  // The handler is read from the latest render (a turn or a replaced review made an older one stale), registered once per run.
  const esc = useRef(() => {});
  esc.current = () =>
    run.leaving ? run.keepGoing() : out.asking ? out.leaveProps.keep() : review ? out.leave("stop") : run.stop();
  useEffect(() => {
    p.registerBack?.(run.done ? null : () => esc.current());
    return () => p.registerBack?.(null);
  }, [run.done]);
  // The progress line takes the focus when the turn or its state moves on, the summary its heading, so that a screen reader and the keyboard start there.
  const head = useRef<HTMLParagraphElement>(null);
  const moved = useRef(false);
  const stopping = phase?.kind === "collect" && phase.stopping;
  useEffect(() => {
    if (moved.current && !run.done) head.current?.focus();
    moved.current = true;
  }, [index, phase?.kind, stopping]);
  // What one click on the offer covers (this receipt and the later pictures); the offer shows the button from two on.
  const allCount = phase?.kind === "offer" ? run.aiTurns().length : 0;
  const wide = `rz-uebersicht rz-seite-schmal rz-bon-seite${review ? " rz-bon-pruefung" : ""}`;
  if (!phase || !file)
    return (
      <div class={wide}>
        <PageTitle title={tr("pageReceipts")} onBack={p.onBack} backLabel={p.backLabel} />
        <BatchSummary
          results={run.results}
          rest={p.rest}
          onOpenNote={p.api.openNote}
          onAnother={p.onAnother}
          onHistory={p.onHistory}
        />
      </div>
    );
  return (
    <div class={wide}>
      <PageTitle
        title={review ? tr("receiptsReviewTitle") : tr("pageReceipts")}
        onBack={() => (review ? out.leave("stop") : run.stop())}
        backLabel={review ? tr("pageReceipts") : p.backLabel}
      />
      {p.notice && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {p.notice}
        </p>
      )}
      <p class="rz-bon-folge" role="status" tabIndex={-1} ref={head}>
        <strong>
          {phase.kind === "collect"
            ? tr("receiptsBatchAllProgress", { n: phase.at + 1, total: phase.of })
            : tr(phase.kind === "reading" ? "receiptsBatchReading" : "receiptsBatchOf", { n: index + 1, total })}
        </strong>
        <span class="rz-leise">{phase.kind === "collect" ? phase.name : file.name}</span>
      </p>
      {p.rest.length > 0 && (
        <p class="rz-leise">
          {tr("receiptsBatchCapped", { max: total, total: total + p.rest.length, left: p.rest.length })}
        </p>
      )}
      {run.leaving && (
        <div
          class="rz-hinweis rz-hinweis-warn"
          role="alertdialog"
          aria-label={tr("receiptsBatchLeaveAsk", { count: run.readCount })}
        >
          <p>{tr("receiptsBatchLeaveAsk", { count: run.readCount })}</p>
          <div class="rz-bon-wahl">
            <button type="button" class="rz-knopf" onClick={() => run.stop(true)}>
              {tr("receiptsBatchLeaveYes")}
            </button>
            <button type="button" class="rz-knopf rz-knopf-haupt" onClick={run.keepGoing}>
              {tr("receiptsBatchLeaveKeep")}
            </button>
          </div>
        </div>
      )}
      {phase.kind === "offer" && (
        <BatchOffer
          key={index}
          api={p.api}
          source={phase.source}
          note={phase.note}
          busy={!!phase.busy}
          message={phase.message ?? ""}
          onRead={run.readOne}
          onSkip={run.skip}
          all={allCount > 1 ? { count: allCount, onReadAll: run.guard(run.readAll) } : undefined}
        />
      )}
      {phase.kind === "collect" && (
        <div class="rz-bon-import">
          <p class="rz-leise" role="status">
            {tr(phase.stopping ? "receiptsBatchAllStopping" : "receiptsBatchAllWait")}
          </p>
          <button type="button" class="rz-knopf rz-bon-anhalten" disabled={phase.stopping} onClick={run.stopAll}>
            {tr("receiptsBatchAllStop")}
          </button>
        </div>
      )}
      {review && (
        <ReceiptReview
          key={`${index}-${review.n}`}
          draft={review.draft}
          api={p.api}
          session={p.session}
          discardLabel={tr("receiptsBatchSkip")}
          stopAsk={tr("receiptsBatchStopAsk")}
          leave={out.leaveProps}
          onSaved={(saved) =>
            out.accept(review.n) &&
            run.finish({
              name: file.name,
              verdict: "saved",
              saved: { chain: saved.chain, date: saved.date, totalCents: saved.totalCents, path: saved.path },
            })
          }
          // A replaced draft (the AI read of the same file) is a new review of the same turn.
          onReplace={run.guard((draft) => {
            out.reset();
            run.setPhase({ kind: "review", draft, n: review.n + 1 });
          })}
        />
      )}
    </div>
  );
}
