// What the page "Purchase history" needs from the host (ADR 0014 "History view"): the two reading steps, the change signal and the opener of a note.
// Pure types; the host is src/viewProps.ts (Obsidian) or dev/previewReceiptHistory.ts (the preview).
import type { HistoryNotes } from "../receiptHistory";

export interface ReceiptHistoryApi {
  /** Month, chain and deposit from the fields; `progress` says how many notes are read; a pass whose `live` turns false stops reading and gives undefined (before the first `resolved` every head is read). */
  heads: (progress: (read: number, of: number) => void, live: () => boolean) => Promise<HistoryNotes | undefined>;
  /** The same with the tables, for the categories; `progress` says how many notes are read. */
  bodies: (progress: (read: number, of: number) => void, live: () => boolean) => Promise<HistoryNotes | undefined>;
  /** Called after a receipt note changed; returns how to stop. */
  onChange: (f: () => void) => () => void;
  openNote: (path: string) => void;
}
