// The offer to read a picture, or a PDF whose text could not be read, with the user's own AI (ADR 0014, route 2). The text before the click names the
// provider and says that the picture holds everything printed on the receipt and goes to that provider; where no AI that takes pictures is set up it says so
// instead and there is no button. Nothing is sent before the click. Part of src/ui/receiptsPage.tsx.
import { useState } from "preact/hooks";
import { tr } from "../i18n";
import { GENERIC_PARSER } from "../receipts/genericLayout";
import { difference } from "../receipts/sumCheck";
import type { ReceiptDraft } from "../receiptsService";
import { visionBlock, type VisionInfo } from "../receiptsAi";
import { Icon } from "./icons";
import type { ReceiptsApi } from "./receiptsUi";

export function ReceiptAiBox(p: { info: VisionInfo; busy: boolean; onRead: () => void }) {
  const block = visionBlock(p.info);
  if (block)
    return (
      <p class="rz-hinweis rz-hinweis-warn" role="status">
        <Icon n="warnung" large={16} />
        {block}
      </p>
    );
  return (
    <div class="rz-bon-ki">
      <p class="rz-bon-ki-frage">
        <Icon n="funken" large={16} />
        {tr("receiptsAiAsk", { provider: p.info.provider, model: p.info.model })}
      </p>
      <p class="rz-leise">{tr("receiptsAiCrop")}</p>
      {p.info.unsure && <p class="rz-leise">{tr("receiptsAiUnsure")}</p>}
      <button type="button" class="rz-knopf rz-knopf-haupt" disabled={p.busy} onClick={p.onRead}>
        {p.busy ? tr("receiptsAiReading") : tr("receiptsAiButton")}
      </button>
    </div>
  );
}

/**
 * In the review of a text PDF that the general reader read with a difference to the printed total: the same offer to read the file with the own AI instead,
 * with the same text before the click. The draft is replaced by the AI read (the review is the only way to save, as ever). Shown only where the original
 * bytes are in memory (a pasted text has none) and an AI that takes pictures is set up (`ready`).
 */
export function ReviewAiOffer(p: { draft: ReceiptDraft; api: ReceiptsApi; onReplace: (d: ReceiptDraft) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { draft } = p;
  const original = draft.original;
  if (!original || draft.source !== "pdf" || draft.receipt.parser !== GENERIC_PARSER || difference(draft.receipt) === 0)
    return null;
  const info = p.api.aiInfo();
  // Without an AI that takes pictures the review stays as it is (the page does not nag about an AI nobody asked for).
  if (info.state !== "ready") return null;
  const read = async () => {
    setBusy(true);
    setMessage("");
    try {
      const out = await p.api.readWithAi({ name: original.name, data: original.data, kind: "pdf", fileKind: "pdf" });
      if (out.ok) p.onReplace(out.draft);
      else setMessage(out.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <ReceiptAiBox info={info} busy={busy} onRead={() => void read()} />
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
    </>
  );
}
