// One click on "Read all N with my AI" (ADR 0014, owner decision 12.12.2026, #594): the receipts of the list are read one after the other, and each receipt has
// its own request to the AI chosen at the click, never one request for several receipts. A file's bytes are read only when its request is next, and what a
// finished receipt keeps for later holds no bytes (`lean`: memory on a phone; the bytes are fetched again at its turn). A stop asked for (`go` false) lets the
// request on its way finish, its answer is kept, and no further one is sent. No Obsidian, no Preact. Tested in tests/receiptsBatchAll.test.tsx.
import { tr } from "./i18n";
import type { FileKind } from "./receiptFile";
import type { AiSource, ReadOutcome, ReceiptDraft } from "./receiptsService";
import type { PickedFile, ReceiptsApi } from "./ui/receiptsUi";

/** What a receipt of a click became, without its bytes: a read receipt (`original`: what is needed to fetch its bytes again), or why it was not read. */
export type Held =
  | { ok: true; draft: Omit<ReceiptDraft, "original">; original?: { name: string; kind?: FileKind } }
  | { ok: false; message: string };

/** The outcome as it is kept until the turn of its receipt: no picture bytes, no source. */
export function lean(out: ReadOutcome): Held {
  if (!out.ok) return { ok: false, message: out.message };
  const { original, ...draft } = out.draft;
  return { ok: true, draft, original: original && { name: original.name, kind: original.kind } };
}

/** The draft of a held receipt with its bytes fetched again from the file (they are needed for "Keep the original" and for a new request). */
export async function restore(h: Extract<Held, { ok: true }>, file: PickedFile): Promise<ReceiptDraft> {
  return h.original ? { ...h.draft, original: { ...h.original, data: await file.read() } } : h.draft;
}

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
  /** What the receipt of turn `turn` became (a failure: its message; the receipt then stands with its own offer). */
  done: (turn: number, out: Held) => void;
}

const failed = (): ReadOutcome => ({ ok: false, message: tr("receiptsErrRead") });

export async function collectReads(c: Collect): Promise<void> {
  for (const [k, turn] of c.turns.entries()) {
    if (!c.go()) return;
    c.step(k);
    let source: AiSource | undefined = k === 0 ? c.first : undefined;
    if (!source) {
      // The name said picture; the bytes decide. A file that is no picture is handled here as on its own turn, without a request.
      let out: ReadOutcome;
      try {
        out = await c.api.readFile(c.files[turn]);
      } catch {
        out = failed();
      }
      if (out.ok || !out.aiSource) {
        c.done(turn, lean(out));
        continue;
      }
      source = out.aiSource;
      // The bytes took time: a stop in between holds back the request, the receipt keeps its offer.
      if (!c.go()) return;
    }
    let answer: ReadOutcome;
    try {
      answer = await c.api.readWithAi(source, c.aiId);
    } catch {
      answer = failed();
    }
    c.done(turn, lean(answer));
  }
}
