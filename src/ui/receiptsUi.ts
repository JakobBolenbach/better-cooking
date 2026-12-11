// What the page "Receipts" needs from the host (ADR 0014): the picker, the two ways to read, the duplicate question and the save. Pure types; the host is
// src/viewProps.ts (Obsidian) or dev/previewReceipts.ts (the preview).
import type { VisionInfo } from "../receiptsAi";
import type { AiSource, ReadOutcome, ReceiptDraft, SaveOutcome } from "../receiptsService";
import type { Receipt } from "../receipts/types";
import type { AiChoiceApi } from "./aiPicker";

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
  /** Obsidian's own picker over the PDFs and pictures of the vault; resolves to the file (read only when asked), or undefined when the user closes it or there is none. */
  pickFromVault: () => Promise<PickedFile | undefined>;
  /** Handles a picked file (from the vault, the device or a drop): a PDF is read; a picture, or a PDF whose text cannot be read, comes back with `aiSource`. A file over the cap is refused by its size, before its bytes are read. Sends nothing. */
  readFile: (file: PickedFile) => Promise<ReadOutcome>;
  /** Present on a desktop only: a receipt file dropped onto the page is handled like a picked one (issue #495). `vaultFiles` are the vault files Obsidian's explorer is dragging, if any. */
  drop?: {
    vaultFiles: () => PickedFile[];
    /** The key of a paste on this system (Cmd+V or Ctrl+V), named in the zone. */ pasteKey: string;
  };
  /** The own AI `aiId` (the one shown in the choice) as the page names it before the click: provider, model, and whether the click can do anything. */
  aiInfo: (aiId: string | undefined) => VisionInfo;
  /** The choice of the AI that reads the pictures (ADR 0022, kind `receipt`); unset without a plugin (then the plugin's own rule applies). */
  aiChoice?: AiChoiceApi;
  /** The AI route, only on the user's click: one request to the AI the user chose (`aiId`, read at the click), the answer checked, a draft for the review. */
  readWithAi: (source: AiSource, aiId: string | undefined) => Promise<ReadOutcome>;
  readText: (text: string) => Promise<ReadOutcome>;
  /** The path of a marked note with the same dedup hash in any place; undefined when there is none. */
  duplicate: (r: Receipt) => Promise<string | undefined>;
  /** Writes the confirmed receipt (and the original only if kept, and the price book rows only if `feed`). Nothing is written before this call. */
  save: (draft: ReceiptDraft, receipt: Receipt, keepOriginal: boolean, feed: boolean) => Promise<SaveOutcome>;
  /** The stop of the Stores note whose name carries the receipt's prices (ADR 0014 "Store"); undefined when no stop of the chain is in use. */
  priceBookStop: (chain: string) => Promise<string | undefined>;
  openNote: (path: string) => void;
}
