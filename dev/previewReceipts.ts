// Preview of the page "Receipts" (ADR 0014): ?bons=1 opens the import, ?bons=pruefen the review of an invented REWE bon (with a pack size suggested for the
// oat drink), ?bons=abweichung the review of a bon with a line missing and a duplicate, ?bons=original a file with the box "Keep the original", ?bons=penny
// the Penny bon (no stop of its chain is in use, so the price book box is off with the reason), ?bons=allgemein the review of a bon of no known chain read by the general reader (the store is asked for), ?bons=preisbuch the review of a REWE bon with lines confirmed
// as regular price (the box is on and counts them), ?bons=folge a run of five files (a picture for the AI, a file that cannot be read), ?bons=ki the review of an AI read with a matching sum and a date (green band, one neutral line), ?bons=ohnedatum the review of an AI read without a date (the field is marked). The reader is the real one (src/receipts/); nothing is written, "Save" answers with an example path.
import { buildMemory, propose } from "../src/receiptMatch";
import type { ReceiptDraft } from "../src/receiptsService";
import { readReceiptText } from "../src/receipts/readReceipt";
import type { PickedFile, ReceiptsApi } from "../src/ui/receiptsUi";
import type { AiChoiceApi } from "../src/ui/aiPicker";
import type { VisionInfo } from "../src/receiptsAi";
import { PENNY_BON, REWE_BON, REWE_BON_MISSING_LINE, UNKNOWN_STORE_BON } from "../tests/receipts/fixtures";
import { tr } from "../src/i18n";
import { toast } from "./previewToast";

const memory = buildMemory([
  {
    chain: "REWE",
    date: "2026-11-01",
    lines: [{ name: "HAFERDRINK", totalCents: 129, pack: "1 l", item: "Haferdrink", kind: "regular" }],
  },
]);

/** The lines of REWE_BON the review of the preview shows as confirmed regular prices with a pack size (what the user does in the review by hand). */
const confirmed = (r: ReceiptDraft["receipt"]): ReceiptDraft["receipt"] => ({
  ...r,
  lines: r.lines.map((l) =>
    l.name === "KIWI GOLD"
      ? { ...l, item: "Kiwi", pack: "1", kind: "regular" as const }
      : l.name === "BANANEN"
        ? { ...l, item: "Banane", kind: "regular" as const }
        : l,
  ),
});

function draftOf(text: string, original: boolean, confirm = false): ReceiptDraft {
  const r = readReceiptText(text);
  if (!r.ok) throw new Error(r.reason);
  const proposed = r.receipt.lines.map((l) => propose(memory, r.receipt.chain, l));
  return {
    receipt: (confirm ? confirmed : (x: ReceiptDraft["receipt"]) => x)({
      ...r.receipt,
      lines: r.receipt.lines.map((l, i) => ({ ...l, item: proposed[i].item })),
    }),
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
  if (mode === "allgemein") return draftOf(UNKNOWN_STORE_BON, false);
  if (mode === "preisbuch") return draftOf(REWE_BON, false, true);
  if (mode === "ki") return { ...draftOf(REWE_BON, false), source: "ai-photo" };
  if (mode === "ohnedatum") {
    const d = draftOf(REWE_BON, false);
    return { ...d, source: "ai-photo", receipt: { ...d.receipt, date: "" } };
  }
  return undefined;
}

/** The files `?bons=folge` starts a run of several receipts on: two bons, a picture (the offer of the AI), a file nobody can read and a third bon. */
export function previewReceiptFiles(mode: string | null): PickedFile[] | undefined {
  if (mode === "folgebilder")
    return ["bon-montag.png", "bon-dienstag.png", "bon-unscharf.png", "rewe-freitag.pdf", "bon-samstag.png"].map(
      (name) => ({
        name,
        size: 40_000,
        read: async () => new ArrayBuffer(4),
      }),
    );
  if (mode !== "folge") return undefined;
  return ["rewe-montag.pdf", "bon-handy.png", "notizen.txt", "rewe-freitag.pdf", "bon-samstag.pdf"].map((name) => ({
    name,
    size: 40_000,
    read: async () => new ArrayBuffer(4),
  }));
}

/** A small invented picture (a striped receipt) as PNG bytes, so that the card of the chosen file has a thumbnail to show. */
function pictureBytes(): ArrayBuffer {
  const c = activeDocument.body.createEl("canvas");
  c.width = 60;
  c.height = 90;
  const g = c.getContext("2d");
  if (!g) return new ArrayBuffer(4);
  g.fillStyle = "#faf6ee";
  g.fillRect(0, 0, 60, 90);
  g.fillStyle = "#6b5b4f";
  for (let y = 8; y < 84; y += 7) g.fillRect(6, y, 20 + ((y * 7) % 28), 2);
  c.remove();
  const bin = atob(c.toDataURL("image/png").split(",")[1]);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0)).buffer;
}

export function previewReceipts(o: {
  mode: string | null;
  priceBook?: boolean;
  mobile?: boolean;
  /** ?kis=1|2|3: the choice of the AI that reads the pictures, and what the box says of each (dev/previewAiChoice.ts). */
  ai?: { choice: AiChoiceApi; info: (id: string | undefined) => VisionInfo };
}): ReceiptsApi {
  return {
    keepOriginalPreset: false,
    priceBook: o.priceBook ?? true,
    drop: o.mobile ? undefined : { vaultFiles: () => [], pasteKey: "Ctrl+V" },
    pickFromVault: async () => ({
      name: o.mode === "bild" || o.mode === "keineki" ? "bon.png" : "bon.pdf",
      size: 4,
      read: async () => new ArrayBuffer(4),
    }),
    readFile: async (f) =>
      /\.(png|jpe?g|webp|heic)$/i.test(f.name) || o.mode === "bild"
        ? {
            ok: false,
            message: tr("receiptsImageIntro"),
            aiSource: { name: f.name, data: pictureBytes(), kind: "image", fileKind: "png" },
            quiet: true,
          }
        : /\.txt$/i.test(f.name)
          ? { ok: false, message: tr("receiptsErrType") }
          : { ok: true, draft: draftOf(REWE_BON, true) },
    aiChoice: o.ai?.choice,
    aiInfo: (id) =>
      o.ai && o.mode !== "keineki"
        ? o.ai.info(id)
        : {
            state: o.mode === "keineki" ? "none" : "ready",
            provider: "Google Gemini",
            model: "gemini-3.5-flash-lite",
            unsure: false,
          },
    readWithAi: async (source, aiId) => {
      if (aiId) toast(`KI: ${aiId}`);
      // ?bons=folgebilder: each request takes a moment, and one picture is unreadable (it stays with its own offer).
      if (o.mode === "folgebilder") {
        await new Promise((r) => window.setTimeout(r, 1500));
        if (source.name === "bon-unscharf.png") return { ok: false, message: "The AI did not answer in time." };
      }
      return { ok: true, draft: { ...draftOf(REWE_BON, false), source: "ai-photo" } };
    },
    readText: async (text) => {
      const r = readReceiptText(text);
      return r.ok ? { ok: true, draft: draftOf(text, false) } : { ok: false, message: "This layout is not known yet." };
    },
    duplicate: async () =>
      o.mode === "abweichung" ? "Better Cooking/Private/Receipts/2026/2026-12-04 REWE a1b2c3.md" : undefined,
    priceBookStop: async (chain) => (/penny/i.test(chain) ? undefined : "REWE Südstadt"),
    save: async (_draft, _receipt, _keep, feed) => ({
      ok: true,
      ...(feed ? { fed: { added: 2, updated: 0, removed: 0, skipped: 0 } } : {}),
      chain: "REWE",
      date: "2026-12-04",
      totalCents: 935,
      path: "Better Cooking/Private/Receipts/2026/2026-12-04 REWE a1b2c3.md",
      folder: "Better Cooking/Private/Receipts",
    }),
    openNote: (path) => toast(`Open ${path}`),
  };
}
