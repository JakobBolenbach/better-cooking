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

/**
 * The run ends before the receipt `from`: it and the ones after it count as skipped, with the reason that they were not looked at. A receipt the AI had read
 * already (a paid answer, `read`) is told as that instead: read by the AI, not saved.
 */
export function endRun(
  results: readonly BatchResult[],
  files: readonly { name: string }[],
  from: number,
  message: string,
  read?: { has: (i: number) => boolean; message: string },
): BatchResult[] {
  return [
    ...results,
    ...files.slice(from).map((f, i): BatchResult => ({
      name: f.name,
      verdict: "skipped",
      message: read?.has(from + i) ? read.message : message,
    })),
  ];
}

/** A name that says "picture": such a file can only be read by the own AI (the kind is decided by its bytes later, see `ReceiptsApi.readFile`). */
export const PICTURE_NAME = /\.(png|jpe?g|webp|heic|heif)$/i;

/**
 * The receipts one click on "Read all N with my AI" covers: the receipt of the turn `from` (it waits for the AI) and every later file whose name says picture.
 * A PDF is not counted: it is read here first, and only one that has no text would be a receipt for the AI, which is not known before its bytes are read.
 * A name can be wrong (a PDF named .png): such a file is then read here and nothing is sent for it, so N is the most that goes out.
 */
export function aiRunFrom(
  files: readonly { name: string }[],
  from: number,
  /** A later file that was asked already (an earlier click): it is not covered again. */
  asked: (i: number) => boolean = () => false,
): number[] {
  const out = [from];
  for (let i = from + 1; i < files.length; i++) if (PICTURE_NAME.test(files[i].name) && !asked(i)) out.push(i);
  return out;
}
