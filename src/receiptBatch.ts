// Several receipts at once (ADR 0014, issue #551): the cap on the files of one run, what became of each receipt, and the summary. Pure; the run itself is
// src/ui/receiptBatch.tsx. Files are only handles here: their bytes are read one at a time, when the receipt is its turn (memory on a phone). Tested in tests/receiptBatch.test.ts.
import { isGenericPastedName } from "./receiptPaste";
import type { PickedFile } from "./ui/receiptsUi";

/** The most files one run takes: every receipt is looked at by the user, so a longer run is split. */
export const BATCH_MAX = 20;

/** The files a run takes and the ones left out (the page names them at the end). */
export function limitFiles(files: PickedFile[], max = BATCH_MAX): { take: PickedFile[]; rest: PickedFile[] } {
  return { take: files.slice(0, max), rest: files.slice(max) };
}

/** Several pasted pictures all come as "image.png": they get a number (`label` is "Pasted picture"), so that the run and the summary tell them apart. Other names stay. */
export function numberPasted(files: PickedFile[], label: string): PickedFile[] {
  return files.map((f, i) =>
    isGenericPastedName(f.name) ? { ...f, name: `${label} ${i + 1}${/\.[a-z0-9]{2,5}$/i.exec(f.name)?.[0] ?? ""}` } : f,
  );
}

/** What became of one receipt of the run. `saved` carries what Save wrote; `message` the reason of a receipt that was not read or not looked at. */
export type BatchResult =
  | { name: string; verdict: "saved"; saved: { chain: string; date: string; totalCents: number; path: string } }
  | { name: string; verdict: "skipped" | "unreadable"; message?: string };

export interface BatchCounts {
  saved: number;
  skipped: number;
  unreadable: number;
}

export function countResults(results: readonly BatchResult[]): BatchCounts {
  const out: BatchCounts = { saved: 0, skipped: 0, unreadable: 0 };
  for (const r of results) out[r.verdict]++;
  return out;
}

/** The run ends before the receipt `from`: it and the ones after it count as skipped, with the reason that they were not looked at. */
export function endRun(
  results: readonly BatchResult[],
  files: readonly { name: string }[],
  from: number,
  message: string,
): BatchResult[] {
  return [...results, ...files.slice(from).map((f): BatchResult => ({ name: f.name, verdict: "skipped", message }))];
}
