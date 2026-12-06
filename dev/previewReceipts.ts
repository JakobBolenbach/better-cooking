// Preview of the page "Receipts" (ADR 0014): ?bons=1 opens the import, ?bons=pruefen the review of an invented REWE bon (with a pack size suggested for the
// oat drink), ?bons=abweichung the review of a bon with a line missing and a duplicate, ?bons=original a file with the box "Keep the original", ?bons=penny
// the Penny bon. The reader is the real one (src/receipts/); nothing is written, "Save" answers with an example path.
import { buildMemory, propose } from "../src/receiptMatch";
import type { ReceiptDraft } from "../src/receiptsService";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { ReceiptsApi } from "../src/ui/receiptsUi";
import { PENNY_BON, REWE_BON, REWE_BON_MISSING_LINE } from "../tests/receipts/fixtures";
import { toast } from "./previewToast";

const memory = buildMemory([
  {
    chain: "REWE",
    date: "2026-11-01",
    lines: [{ name: "HAFERDRINK", totalCents: 129, pack: "1 l", item: "Haferdrink", kind: "regular" }],
  },
]);

function draftOf(text: string, original: boolean): ReceiptDraft {
  const r = readReceiptText(text);
  if (!r.ok) throw new Error(r.reason);
  const proposed = r.receipt.lines.map((l) => propose(memory, r.receipt.chain, l));
  return {
    receipt: { ...r.receipt, lines: r.receipt.lines.map((l, i) => ({ ...l, item: proposed[i].item })) },
    source: original ? "pdf" : "text",
    packHints: proposed.map((x) => x.packHint),
    ...(original ? { original: { name: "bon.pdf", data: new ArrayBuffer(4) } } : {}),
  };
}

/** The draft the page starts on for `?bons=<mode>`; none for the import step. */
export function previewReceiptStart(mode: string | null): ReceiptDraft | undefined {
  if (mode === "pruefen") return draftOf(REWE_BON, false);
  if (mode === "abweichung") return draftOf(REWE_BON_MISSING_LINE, false);
  if (mode === "original") return draftOf(REWE_BON, true);
  if (mode === "penny") return draftOf(PENNY_BON, false);
  return undefined;
}

export function previewReceipts(o: { mode: string | null }): ReceiptsApi {
  return {
    keepOriginalPreset: false,
    pickFromVault: async () => ({ name: "bon.pdf", size: 4, read: async () => new ArrayBuffer(4) }),
    readPdf: async () => ({ ok: true, draft: draftOf(REWE_BON, true) }),
    readText: async (text) => {
      const r = readReceiptText(text);
      return r.ok ? { ok: true, draft: draftOf(text, false) } : { ok: false, message: "This layout is not known yet." };
    },
    duplicate: async () =>
      o.mode === "abweichung" ? "Better Cooking/Private/Receipts/2026/2026-12-04 REWE a1b2c3.md" : undefined,
    save: async () => ({
      ok: true,
      path: "Better Cooking/Private/Receipts/2026/2026-12-04 REWE a1b2c3.md",
      folder: "Better Cooking/Private/Receipts",
    }),
    openNote: (path) => toast(`Open ${path}`),
  };
}
