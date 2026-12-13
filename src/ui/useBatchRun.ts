// The view of a run of several receipts for the page (issue #551, #601): the state and the doing are src/receiptBatchRun.ts, which belongs to the open view
// (`ReceiptSession`), so the page only reads it and hands its handlers over. `guard` keeps a handler of an earlier turn from doing anything. Part of src/ui/receiptBatch.tsx.
import type { ReceiptSession } from "../receiptSession";
import type { BatchResult } from "../receiptBatch";
import type { Phase } from "../receiptBatchRun";
import type { AiSource } from "../receiptsService";
import type { ReceiptsApi } from "./receiptsUi";
import { useSession } from "./useSession";

export type { Phase };

export function useBatchRun(session: ReceiptSession, api: ReceiptsApi) {
  const run = session.run;
  run.api = api;
  const b = useSession(session, () => run.state);
  /** The turn this render belongs to; what was started in an earlier turn finds it changed. */
  const at = run.turn;
  const total = run.files.length;
  const done = b.index >= total;
  return {
    total,
    index: b.index,
    done,
    file: run.files[b.index],
    results: b.results,
    phase: done ? undefined : b.phase,
    leaving: b.leaving,
    readCount: b.held,
    aiTurns: () => run.aiTurns(),
    readAll: (source: AiSource, aiId: string | undefined) => run.readAll(source, aiId, at),
    readOne: (source: AiSource, aiId: string | undefined) => void run.readOne(source, aiId, at),
    stopAll: () => run.stopAll(),
    setPhase: (p: Phase) => run.show(p, at),
    finish: (r: BatchResult) => run.finish(r, at),
    skip: () => run.skip(),
    stop: (confirmed = false) => run.stop(confirmed, at),
    keepGoing: () => run.keepGoing(),
    busy: (v: boolean) => void (run.aiBusy = v),
    /** A handler that does nothing once the turn has moved on. */
    guard:
      <A extends unknown[]>(fn: (...a: A) => void) =>
      (...a: A) =>
        at === run.turn && fn(...a),
  };
}
