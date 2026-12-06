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
  placeFiles: () => TFile[];
}

/** The notes read so far; `read` and `of` say how far a step is (for "reading N receipts"). */
export type Progress = (read: number, of: number) => void;

/** Says whether the pass that asked is still wanted (the page is open and no newer pass started); a pass that is not stops reading. */
export type Live = () => boolean;

export class ReceiptHistoryService {
  constructor(private host: HistoryHost) {}

  private async load(
    read: (f: TFile) => Promise<ReceiptEntry | undefined>,
    progress?: Progress,
    live?: Live,
  ): Promise<HistoryNotes | undefined> {
    const files = this.host.placeFiles();
    const entries: ReceiptEntry[] = [];
    for (const [i, f] of files.entries()) {
      if (live && !live()) return undefined;
      try {
        const e = await read(f);
        if (e) entries.push(e);
      } catch {
        // A note that cannot be read now is left out; the next open tries again.
      }
      if (progress && (i % 20 === 19 || i === files.length - 1)) progress(i + 1, files.length);
    }
    return live && !live() ? undefined : readHistory(entries);
  }

  /** Month, chain and deposit from the fields alone; with `live`, undefined when it said the pass is not wanted any more. */
  heads(progress?: Progress): Promise<HistoryNotes>;
  heads(progress: Progress | undefined, live: Live): Promise<HistoryNotes | undefined>;
  heads(progress?: Progress, live?: Live): Promise<HistoryNotes | undefined> {
    return this.load((f) => this.host.index.head(f), progress, live);
  }

  /** The same with the tables, for the categories. */
  bodies(progress?: Progress): Promise<HistoryNotes>;
  bodies(progress: Progress | undefined, live: Live): Promise<HistoryNotes | undefined>;
  bodies(progress?: Progress, live?: Live): Promise<HistoryNotes | undefined> {
    return this.load((f) => this.host.index.body(f), progress, live);
  }

  /** The page asks to be told after a note changed, so it shows the new values. */
  onChange(f: () => void): () => void {
    return this.host.index.onChange(f);
  }
}
