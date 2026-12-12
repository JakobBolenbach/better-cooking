// The state of a run of several receipts (issue #551): which receipt is its turn, what became of the ones before, and what the page shows for this one (being
// read, the offer of the own AI, the review). The file of the turn is read here and only here, one at a time. Every change of turn is counted, so that an answer
// that comes for an earlier receipt (`guard`) or a second click on the same turn is not taken. Without Obsidian.
import { useEffect, useRef, useState } from "preact/hooks";
import { tr } from "../i18n";
import { endRun, type BatchResult } from "../receiptBatch";
import type { AiSource, ReadOutcome, ReceiptDraft } from "../receiptsService";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

export type Phase =
  | { kind: "reading" }
  | { kind: "offer"; source: AiSource; note: { text: string; quiet: boolean } }
  | { kind: "review"; draft: ReceiptDraft; n: number };

export function useBatchRun(api: ReceiptsApi, files: PickedFile[]) {
  const total = files.length;
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<BatchResult[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "reading" });
  /** Counts the turns; what was started in an earlier turn (a click, a late answer) finds it changed. */
  const turn = useRef(0);
  const at = turn.current;
  /** The own AI is reading this receipt: the run does not move on meanwhile. */
  const aiBusy = useRef(false);
  const done = index >= total;
  const file = files[index];
  const live = () => at === turn.current;
  const finish = (r: BatchResult) => {
    if (!live()) return;
    turn.current++;
    setResults((prev) => [...prev, r]);
    setIndex(index + 1);
    setPhase({ kind: "reading" });
  };
  const skip = () => {
    if (!aiBusy.current && !done) finish({ name: file.name, verdict: "skipped" });
  };
  /** Back and Esc: the rest is not looked at, the summary comes. */
  const stop = () => {
    if (!live() || aiBusy.current || done) return;
    turn.current++;
    setResults((prev) => endRun(prev, files, index, tr("receiptsBatchStopped")));
    setIndex(total);
    setPhase({ kind: "reading" });
  };
  useEffect(() => {
    if (phase.kind !== "reading" || done) return;
    let on = true;
    void (async () => {
      const out: ReadOutcome = await api.readFile(file).catch(() => ({ ok: false, message: tr("receiptsErrRead") }));
      if (!on) return;
      if (out.ok) setPhase({ kind: "review", draft: out.draft, n: 0 });
      else if (out.aiSource)
        setPhase({ kind: "offer", source: out.aiSource, note: { text: out.message, quiet: !!out.quiet } });
      else finish({ name: file.name, verdict: "unreadable", message: out.message });
    })();
    return () => void (on = false);
  }, [index, phase.kind]);
  return {
    total,
    index,
    done,
    file,
    results,
    phase: done ? undefined : phase,
    setPhase,
    finish,
    skip,
    stop,
    busy: (b: boolean) => void (aiBusy.current = b),
    /** A handler that does nothing once the turn has moved on. */
    guard:
      <A extends unknown[]>(fn: (...a: A) => void) =>
      (...a: A) =>
        live() && fn(...a),
  };
}
