// What the page "Receipts" needs from the host (ADR 0014): the picker, the two ways to read, the duplicate question and the save. Pure types; the host is
// src/viewProps.ts (Obsidian) or dev/previewReceipts.ts (the preview).
import type { ReadOutcome, ReceiptDraft, SaveOutcome } from "../receiptsService";
import type { Receipt } from "../receipts/types";

/** A file the user picked: its name and size are known before its bytes are read. */
export interface PickedFile {
  name: string;
  size: number;
  read: () => Promise<ArrayBuffer>;
}

export interface ReceiptsApi {
  /** The preset of the box "Keep the original with this receipt" (a setting, off by default). */
  keepOriginalPreset: boolean;
  /** The price comparison is on (ADR 0020): only then the review offers to add regular prices to the price book. */
  priceBook?: boolean;
  /** Obsidian's own picker over the PDFs of the vault; resolves to the file (read only when asked), or undefined when the user closes it or there is no PDF. */
  pickFromVault: () => Promise<PickedFile | undefined>;
  /** Reads a PDF; a file over the cap is refused by its size, before its bytes are read. */
  readPdf: (file: PickedFile) => Promise<ReadOutcome>;
  readText: (text: string) => Promise<ReadOutcome>;
  /** The path of a marked note with the same dedup hash in any place; undefined when there is none. */
  duplicate: (r: Receipt) => Promise<string | undefined>;
  /** Writes the confirmed receipt (and the original only if kept, and the price book rows only if `feed`). Nothing is written before this call. */
  save: (draft: ReceiptDraft, receipt: Receipt, keepOriginal: boolean, feed: boolean) => Promise<SaveOutcome>;
  /** The stop of the Stores note whose name carries the receipt's prices (ADR 0014 "Store"); undefined when no stop of the chain is in use. */
  priceBookStop: (chain: string) => Promise<string | undefined>;
  openNote: (path: string) => void;
}
