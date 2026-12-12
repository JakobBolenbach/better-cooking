// One click on "Read all N with my AI" (ADR 0014, owner decision 12.12.2026, #594): the receipts of the list are read one after the other, and each receipt has its
// own request goes out to the AI chosen at the click, never one request for several receipts. A file's bytes are read only when its request is next (memory on a
// phone). A stop asked for (`stopped`) lets the request that is on its way finish, its answer is kept, and no further one is sent. Without Obsidian and Preact.
import { tr } from "../i18n";
import type { AiSource, ReadOutcome } from "../receiptsService";
import type { PickedFile, ReceiptsApi } from "./receiptsUi";

export interface Collect {
  api: Pick<ReceiptsApi, "readFile" | "readWithAi">;
  files: readonly PickedFile[];
  /** The turns to read, in order; the first has its source already (it waits for the AI on the page). */
  turns: readonly number[];
  first: AiSource;
  /** The AI chosen at the click: every request of this run goes to it. */
  aiId: string | undefined;
  /** Asked before every request: false ends the run of requests (a stop, or the page is gone). */
  go: () => boolean;
  /** About to read the receipt at position `k` of `turns` (0-based). */
  step: (k: number) => void;
  /** What the receipt of turn `turn` became; a failure keeps its source, so that it stays offered. */
  done: (turn: number, out: ReadOutcome) => void;
}

export async function collectReads(c: Collect): Promise<void> {
  for (const [k, turn] of c.turns.entries()) {
    if (!c.go()) return;
    c.step(k);
    let source: AiSource | undefined = k === 0 ? c.first : undefined;
    if (!source) {
      // The name said picture; the bytes decide. A file that is no picture is handled here as on its own turn, without a request.
      const out = await c.api
        .readFile(c.files[turn])
        .catch((): ReadOutcome => ({ ok: false, message: tr("receiptsErrRead") }));
      if (out.ok || !out.aiSource) {
        c.done(turn, out);
        continue;
      }
      source = out.aiSource;
      // The bytes took time: a stop in between holds back the request, the receipt keeps its offer.
      if (!c.go()) {
        c.done(turn, out);
        return;
      }
    }
    const answer = await c.api
      .readWithAi(source, c.aiId)
      .catch((): ReadOutcome => ({ ok: false, message: tr("receiptsErrRead") }));
    c.done(turn, answer.ok ? answer : { ok: false, message: answer.message, aiSource: source });
  }
}
