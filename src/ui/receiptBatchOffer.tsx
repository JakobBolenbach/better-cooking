// One receipt of a run of several (issue #551) that was not read here (a picture, or a PDF without readable text): the card of the file with "Skip", the
// same offer as for a single receipt (the text before the click names the provider, the choice of the AI) and the click on "Read with my AI". Where more than
// one receipt of the run waits for the AI, "Read all N with my AI" is the one main button and this receipt alone a plain one (`ReceiptAiBox` `all`, #594).
// One request per receipt in every case, only after a click (ADR 0014 route 2). Part of src/ui/receiptBatch.tsx.
import { tr } from "../i18n";
import { visionBlock } from "../receiptsAi";
import type { AiSource } from "../receiptsService";
import { useAiPick } from "./aiPicker";
import { Icon } from "./icons";
import { ReceiptAiBox } from "./receiptAiBox";
import { ChosenFile } from "./receiptChosen";
import type { ReceiptsApi } from "./receiptsUi";

export function BatchOffer(p: {
  api: ReceiptsApi;
  source: AiSource;
  /** What was said about the file: calm text when it is no error ("no reader of our own"), else a warning. */
  note: { text: string; quiet: boolean };
  /** The receipt's own request is on its way, or why the last one failed (kept by the run, so that a page shown again still tells). */
  busy: boolean;
  message: string;
  /** The click on "Read with my AI" for this receipt alone (`aiId` is the AI chosen at the click). */
  onRead: (source: AiSource, aiId: string | undefined) => void;
  onSkip: () => void;
  /** More than one receipt of the run waits for the AI (this one and later pictures): how many, and the click that asks all of them (`aiId` is the AI chosen at that click). */
  all?: { count: number; onReadAll: (source: AiSource, aiId: string | undefined) => void };
}) {
  const { busy, message } = p;
  const aiPick = useAiPick(p.api.aiChoice);
  const ai = p.api.aiInfo(aiPick.pick?.id);
  return (
    <div class="rz-bon-import">
      <ChosenFile
        chosen={{ source: p.source, pasted: false }}
        busy={busy}
        removeLabel={tr("receiptsBatchSkip")}
        onRemove={p.onSkip}
      />
      {p.note.text && (
        <p class={p.note.quiet ? "rz-leise rz-bon-gewaehlt-hinweis" : "rz-hinweis rz-hinweis-warn"}>{p.note.text}</p>
      )}
      {!visionBlock(ai) && !p.all && <p class="rz-leise">{tr("receiptsBatchAiEach")}</p>}
      {message && (
        <p class="rz-hinweis rz-hinweis-warn" role="alert">
          <Icon n="warnung" large={16} />
          {message}
        </p>
      )}
      <ReceiptAiBox
        info={ai}
        ai={aiPick}
        busy={busy}
        onRead={(aiId) => p.onRead(p.source, aiId)}
        all={p.all && { count: p.all.count, onReadAll: (aiId) => p.all?.onReadAll(p.source, aiId) }}
      />
    </div>
  );
}
