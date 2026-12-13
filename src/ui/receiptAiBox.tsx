// The offer to read a picture, or a PDF whose text could not be read, with the user's own AI (ADR 0014, route 2). The text before the click names the
// provider and says that the picture holds everything printed on the receipt and goes to that provider; where no AI that takes pictures is set up it says so
// instead and there is no button. Nothing is sent before the click. Part of src/ui/receiptsPage.tsx.
import { tr } from "../i18n";
import { GENERIC_PARSER } from "../receipts/genericLayout";
import { difference } from "../receipts/sumCheck";
import type { AiSource, ReceiptDraft } from "../receiptsService";
import { visionBlock, type VisionInfo } from "../receiptsAi";
import { Icon } from "./icons";
import { AiPicker, describedBy, pickHint, useAiPick, type AiPickState } from "./aiPicker";
import type { ReceiptsApi } from "./receiptsUi";

export function ReceiptAiBox(p: {
  /** The AI shown in the choice: provider and model are named in the text before the click. */
  info: VisionInfo;
  ai: AiPickState;
  busy: boolean;
  /** The click does nothing for now (a save is on its way). */
  disabled?: boolean;
  /** The click: `aiId` is the AI chosen at that moment (read at the click, undefined without a host). */
  onRead: (aiId: string | undefined) => void;
  /**
   * In a run of several receipts where more than one waits for the AI (#594): the one click for all of them is the only main button, the sentence before it
   * names how many, and this receipt alone is a plain button ("Read only this receipt"). `onRead` is that single click.
   */
  all?: { count: number; onReadAll: (aiId: string | undefined) => void };
}) {
  const block = visionBlock(p.info);
  if (block)
    return (
      <p class="rz-hinweis rz-hinweis-warn" role="status">
        <Icon n="warnung" large={16} />
        {block}
      </p>
    );
  const { all } = p;
  const hint = describedBy(pickHint(p.ai.pick, "rz-bon-ki-wahl"));
  return (
    <div class="rz-bon-ki">
      <p class="rz-bon-ki-frage">
        <Icon n="funken" large={16} />
        {all
          ? tr("receiptsBatchAllAsk", { count: all.count, provider: p.info.provider, model: p.info.model })
          : tr("receiptsAiAsk", { provider: p.info.provider, model: p.info.model })}
      </p>
      {!all && <p class="rz-leise">{tr("receiptsAiCrop")}</p>}
      {p.info.unsure && <p class="rz-leise">{tr("receiptsAiUnsure")}</p>}
      {p.busy && (
        <p class="rz-leise" role="status">
          {tr("receiptsAiWait")}
        </p>
      )}
      <div class="rz-ki-aktion">
        <AiPicker pick={p.ai.pick} choose={p.ai.choose} id="rz-bon-ki-wahl" name={tr("aiPickReceipt")} />
        {all && (
          <button
            type="button"
            class="rz-knopf rz-knopf-haupt"
            disabled={p.busy || p.disabled}
            aria-describedby={hint}
            onClick={() => p.ai.run(all.onReadAll)}
          >
            {tr("receiptsBatchAllButton", { count: all.count })}
          </button>
        )}
        <button
          type="button"
          class={all ? "rz-knopf" : "rz-knopf rz-knopf-haupt"}
          disabled={p.busy || p.disabled}
          aria-describedby={hint}
          // The choice is read at the click; a stale one (another open view changed it) is drawn again and nothing is sent.
          onClick={() => p.ai.run(p.onRead)}
        >
          {p.busy ? tr("receiptsAiReading") : all ? tr("receiptsBatchAllOnly") : tr("receiptsAiButton")}
        </button>
      </div>
    </div>
  );
}

/**
 * In the review of a text PDF that the general reader read with a difference to the printed total: the same offer to read the file with the own AI instead,
 * with the same text before the click. The draft is replaced by the AI read (the review is the only way to save, as ever). Shown only where the original
 * bytes are in memory (a pasted text has none) and an AI that takes pictures is set up (`ready`).
 */
export function ReviewAiOffer(p: {
  draft: ReceiptDraft;
  api: ReceiptsApi;
  /** The offer's own request is on its way (the session holds it, so a page shown again still says so and a second click does nothing), or why the last one failed. */
  busy: boolean;
  message: string;
  /** The click: one request for the file of the draft, to the AI chosen at the click. */
  onRead: (source: AiSource, aiId: string | undefined) => void;
  /** A save is on its way: the offer cannot be clicked. */
  disabled?: boolean;
}) {
  const { busy, message } = p;
  const ai = useAiPick(p.api.aiChoice);
  const { draft } = p;
  const original = draft.original;
  if (!original || draft.source !== "pdf" || draft.receipt.parser !== GENERIC_PARSER || difference(draft.receipt) === 0)
    return null;
  const info = p.api.aiInfo(ai.pick?.id);
  // Without an AI that takes pictures the review stays as it is (the page does not nag about an AI nobody asked for).
  if (info.state !== "ready") return null;
  const read = (aiId: string | undefined) =>
    p.onRead({ name: original.name, data: original.data, kind: "pdf", fileKind: "pdf" }, aiId);
  return (
    <>
      <ReceiptAiBox info={info} ai={ai} busy={busy} disabled={p.disabled} onRead={(aiId) => void read(aiId)} />
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
    </>
  );
}
