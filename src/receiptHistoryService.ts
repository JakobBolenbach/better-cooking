// Reads the receipts for the history page (ADR 0014 "History view"): the notes of every place of the set (ADR 0014 "Reading more than one place"), by
// the marker, through the in-memory index (src/receiptIndex.ts). Two steps so the page can show month and chain at once: `heads` takes the fields where
// the metadata cache counts as current, `bodies` reads the tables (once per change time). Read only, nothing is cached in a file. The sums are
// src/receiptHistory.ts. Tested in tests/receiptHistoryService.test.ts.
import type { TFile } from "obsidian";
import { readHistory, type HistoryNotes } from "./receiptHistory";
import type { ReceiptEntry, ReceiptIndex } from "./receiptIndex";

/** What the service needs of the receipts service. */
export interface HistoryHost {
  index: Pick<ReceiptIndex, "head" | "body" | "onChange">;
  placeFiles: () => Promise<TFile[]>;
}

/** The notes read so far; `read` and `of` say how far a step is (for "reading N receipts"). */
export type Progress = (read: number, of: number) => void;

export class ReceiptHistoryService {
  constructor(private host: HistoryHost) {}

  private async load(
    read: (f: TFile) => Promise<ReceiptEntry | undefined>,
    progress?: Progress,
  ): Promise<HistoryNotes> {
    const files = await this.host.placeFiles();
    const entries: ReceiptEntry[] = [];
    for (const [i, f] of files.entries()) {
      try {
        const e = await read(f);
        if (e) entries.push(e);
      } catch {
        // A note that cannot be read now is left out; the next open tries again.
      }
      if (progress && (i % 20 === 19 || i === files.length - 1)) progress(i + 1, files.length);
    }
    return readHistory(entries);
  }

  /** Month, chain and deposit from the fields alone. */
  heads(progress?: Progress): Promise<HistoryNotes> {
    return this.load((f) => this.host.index.head(f), progress);
  }

  /** The same with the tables, for the categories. */
  bodies(progress?: Progress): Promise<HistoryNotes> {
    return this.load((f) => this.host.index.body(f), progress);
  }

  /** The page asks to be told after a note changed, so it shows the new values. */
  onChange(f: () => void): () => void {
    return this.host.index.onChange(f);
  }
}
